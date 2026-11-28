/* Talabi exam platform — single Worker: API + static assets + SEO.
   D1 binding: env.DB. Assets binding: env.ASSETS. No external deps. */

const JSONH = { 'content-type': 'application/json; charset=utf-8' };
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { ...JSONH, ...h } });
const bad = (m, s = 400) => json({ error: m }, s);
const nowIso = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

function b64(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))); }
function unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
async function sha256hex(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, '0')).join('');
}
function randToken(bytes = 32) {
  const a = new Uint8Array(bytes); crypto.getRandomValues(a);
  return [...a].map(x => x.toString(16).padStart(2, '0')).join('');
}

const PBKDF2_ITER_DEFAULT = 50000;
async function hashPassword(pw, iters) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iters }, key, 256);
  return `${iters}$${b64(salt)}$${b64(bits)}`;
}
async function verifyPassword(pw, stored) {
  const [itS, saltB, hashB] = String(stored).split('$');
  const iters = parseInt(itS, 10);
  if (!iters || !saltB || !hashB) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(saltB), iterations: iters }, key, 256);
  return b64(bits) === hashB;
}

function parseCookies(req) {
  const out = {};
  const c = req.headers.get('cookie') || '';
  for (const part of c.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function cookie(name, value, maxAgeSec) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}
const clearCookie = (name) => `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

async function getSession(req, env, kind) {
  const tok = parseCookies(req)[kind === 'admin' ? 'talabi_a' : 'talabi_s'];
  if (!tok) return null;
  const th = await sha256hex(tok);
  const row = await env.DB.prepare(
    `SELECT s.ref_id, s.expires_at, ${kind === 'admin' ? 'a.email, a.name, a.role' : 'u.name, u.email, u.status'}
     FROM sessions s JOIN ${kind === 'admin' ? 'admins a ON a.id' : 'users u ON u.id'} = s.ref_id
     WHERE s.token_hash = ? AND s.kind = ?`).bind(th, kind).first();
  if (!row) return null;
  if (row.expires_at < nowIso()) return null;
  if (kind === 'user' && row.status !== 'active') return null;
  return row;
}

async function newSession(env, kind, refId) {
  const tok = randToken(32);
  const th = await sha256hex(tok);
  const exp = new Date(Date.now() + 30 * 86400e3).toISOString().replace('T', ' ').slice(0, 19);
  await env.DB.prepare('INSERT INTO sessions (kind, ref_id, token_hash, expires_at) VALUES (?,?,?,?)')
    .bind(kind, refId, th, exp).run();
  return tok;
}

async function checkRate(env, key, limit, windowSec) {
  const now = nowIso();
  await env.DB.prepare('DELETE FROM rate_limits WHERE reset_at < ?').bind(now).run();
  const row = await env.DB.prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?').bind(key).first();
  if (!row) {
    const reset = new Date(Date.now() + windowSec * 1000).toISOString().replace('T', ' ').slice(0, 19);
    await env.DB.prepare('INSERT INTO rate_limits (key, count, reset_at) VALUES (?,1,?)').bind(key, reset).run();
    return true;
  }
  if (row.count >= limit) return false;
  await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run();
  return true;
}

const SETTINGS_DEFAULTS = {
  site_name: 'طلابي',
  primary: '#6d28d9',
  accent: '#a78bfa',
  logo_url: '',
  seo_description: 'منصة طلابي للاختبارات التعليمية: اختبارات لكل درس، تصحيح فوري، وشرح للإجابات.',
  gsc_meta: '',
  support_whatsapp: '',
  support_phone: '',
  payment_methods: '[]',
  payment_instructions: '',
  hero_text: 'اختبر نفسك في كل درس، اعرف غلطك، وذاكر أذكى.',
  show_admin_link: '1',
};
let settingsCache = { at: 0, data: null };
async function getSettings(env) {
  const now = Date.now();
  if (settingsCache.data && now - settingsCache.at < 60000) return settingsCache.data;
  const rows = await env.DB.prepare('SELECT key, value FROM settings').all();
  const s = { ...SETTINGS_DEFAULTS };
  for (const r of rows.results || []) s[r.key] = r.value;
  settingsCache = { at: now, data: s };
  return s;
}

async function audit(env, actor, action, meta = '') {
  await env.DB.prepare('INSERT INTO audit_logs (actor, action, meta) VALUES (?,?,?)')
    .bind(actor, action, String(meta).slice(0, 500)).run();
}
async function notify(env, userId, toAdmin, kind, title, body = '') {
  await env.DB.prepare('INSERT INTO notifications (user_id, to_admin, kind, title, body) VALUES (?,?,?,?,?)')
    .bind(userId, toAdmin ? 1 : 0, kind, title, body).run();
}

async function readBody(req) {
  try { return await req.json(); } catch { return null; }
}
function normText(s) {
  return String(s || '').trim().toLowerCase()
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[ً-ْٰ]/g, '').replace(/[.,!?؟;:\s]+/g, ' ').trim();
}

/* ---------------- auth ---------------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function handleSignup(req, env) {
  const b = await readBody(req);
  if (!b) return bad('بيانات غير صالحة');
  const name = String(b.name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const phone = String(b.phone || '').trim();
  const stage = String(b.stage || '').trim();
  const gradeId = b.grade_id ? parseInt(b.grade_id, 10) : null;
  const password = String(b.password || '');
  if (name.length < 2) return bad('اكتب الاسم بالكامل');
  if (!EMAIL_RE.test(email)) return bad('البريد الإلكتروني غير صحيح');
  if (phone.length < 8) return bad('رقم الهاتف غير صحيح');
  if (password.length < 8) return bad('كلمة السر لازم ٨ أحرف على الأقل');
  if (!await checkRate(env, 'signup:' + email, 5, 3600)) return bad('محاولات كتير، جرب بعد ساعة', 429);
  let gradeName = '';
  if (gradeId) {
    const g = await env.DB.prepare('SELECT name FROM grades WHERE id = ? AND visible = 1').bind(gradeId).first();
    if (g) gradeName = g.name;
  }
  const iters = parseInt(env.PASSWORD_ITERATIONS || '', 10) || PBKDF2_ITER_DEFAULT;
  const hash = await hashPassword(password, iters);
  try {
    const r = await env.DB.prepare(
      'INSERT INTO users (name, email, phone, stage, grade_id, grade_name, password_hash) VALUES (?,?,?,?,?,?,?)')
      .bind(name, email, phone, stage, gradeId, gradeName, hash).run();
    const tok = await newSession(env, 'user', r.meta.last_row_id);
    return json({ ok: true, name }, 200, { 'set-cookie': cookie('talabi_s', tok, 30 * 86400) });
  } catch (e) {
    if (String(e).includes('UNIQUE')) return bad('الإيميل أو رقم الهاتف مسجل قبل كده، جرب تسجيل الدخول', 409);
    throw e;
  }
}

async function handleLogin(req, env) {
  const b = await readBody(req);
  if (!b) return bad('بيانات غير صالحة');
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  if (!await checkRate(env, `login:${email}:${ip}`, 10, 600)) return bad('محاولات دخول كتير، جرب بعد ١٠ دقائق', 429);
  const u = await env.DB.prepare('SELECT id, name, password_hash, status FROM users WHERE email = ?').bind(email).first();
  if (!u || !await verifyPassword(password, u.password_hash)) return bad('الإيميل أو كلمة السر غلط', 401);
  if (u.status !== 'active') return bad('الحساب موقوف، كلم الإدارة', 403);
  const tok = await newSession(env, 'user', u.id);
  return json({ ok: true, name: u.name }, 200, { 'set-cookie': cookie('talabi_s', tok, 30 * 86400) });
}

async function handleLogout(req, env, kind) {
  const tok = parseCookies(req)[kind === 'admin' ? 'talabi_a' : 'talabi_s'];
  if (tok) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256hex(tok)).run();
  return json({ ok: true }, 200, { 'set-cookie': clearCookie(kind === 'admin' ? 'talabi_a' : 'talabi_s') });
}

async function handleForgot(req, env) {
  const b = await readBody(req);
  const email = String((b && b.email) || '').trim().toLowerCase();
  if (!await checkRate(env, 'forgot:' + email, 5, 3600)) return bad('محاولات كتير، جرب بعد ساعة', 429);
  const u = await env.DB.prepare('SELECT id, name FROM users WHERE email = ?').bind(email).first();
  if (u) {
    const token = randToken(16);
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind('reset:' + token, JSON.stringify({ user_id: u.id, exp: Date.now() + 3600e3 })).run();
    let emailed = false;
    if (env.BREVO_API_KEY && env.BREVO_SENDER) {
      try {
        const r = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json' },
          body: JSON.stringify({
            sender: { email: env.BREVO_SENDER },
            to: [{ email }],
            subject: 'استعادة كلمة السر - طلابي',
            textContent: `كود استعادة كلمة السر: ${token}\nالكود صالح لمدة ساعة.`,
          }),
        });
        emailed = r.ok;
      } catch { emailed = false; }
    }
    if (!emailed) await notify(env, null, true, 'reset', 'طلب استعادة كلمة سر', `${u.name} (${email}) — الكود: ${token}`);
  }
  return json({ ok: true, message: 'لو الإيميل مسجل، هيوصلك كود الاستعادة' });
}

async function handleReset(req, env) {
  const b = await readBody(req);
  const token = String((b && b.token) || '').trim();
  const password = String((b && b.password) || '');
  if (password.length < 8) return bad('كلمة السر لازم ٨ أحرف على الأقل');
  const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind('reset:' + token).first();
  if (!row) return bad('الكود غير صحيح أو منتهي', 400);
  const data = JSON.parse(row.value);
  if (data.exp < Date.now()) return bad('الكود منتهي، اطلب كود جديد', 400);
  const iters = parseInt(env.PASSWORD_ITERATIONS || '', 10) || PBKDF2_ITER_DEFAULT;
  const hash = await hashPassword(password, iters);
  await env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(hash, data.user_id).run();
  await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind('reset:' + token).run();
  await env.DB.prepare("DELETE FROM sessions WHERE kind = 'user' AND ref_id = ?").bind(data.user_id).run();
  return json({ ok: true });
}

async function handleAdminSetup(req, env) {
  const cnt = await env.DB.prepare('SELECT COUNT(*) c FROM admins').first();
  if (cnt.c > 0) return bad('الإعداد الأولي اتعمل قبل كده', 403);
  const b = await readBody(req);
  const email = String((b && b.email) || '').trim().toLowerCase();
  const password = String((b && b.password) || '');
  const name = String((b && b.name) || 'الإدارة').trim();
  if (!EMAIL_RE.test(email)) return bad('البريد الإلكتروني غير صحيح');
  if (password.length < 10) return bad('كلمة سر الإدارة لازم ١٠ أحرف على الأقل');
  const iters = parseInt(env.PASSWORD_ITERATIONS || '', 10) || PBKDF2_ITER_DEFAULT;
  const hash = await hashPassword(password, iters);
  await env.DB.prepare('INSERT INTO admins (email, name, password_hash) VALUES (?,?,?)').bind(email, name, hash).run();
  await audit(env, email, 'admin_setup', 'first admin created');
  return json({ ok: true });
}

async function handleAdminLogin(req, env) {
  const b = await readBody(req);
  if (!b) return bad('بيانات غير صالحة');
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  if (!await checkRate(env, `alogin:${email}:${ip}`, 10, 600)) return bad('محاولات كتير، جرب بعد ١٠ دقائق', 429);
  let a = await env.DB.prepare('SELECT id, name, password_hash FROM admins WHERE email = ?').bind(email).first();
  if (!a) {
    const cnt = await env.DB.prepare('SELECT COUNT(*) c FROM admins').first();
    if (cnt.c === 0 && env.ADMIN_EMAIL && env.ADMIN_PASSWORD &&
        email === String(env.ADMIN_EMAIL).toLowerCase() && password === env.ADMIN_PASSWORD) {
      const iters = parseInt(env.PASSWORD_ITERATIONS || '', 10) || PBKDF2_ITER_DEFAULT;
      const hash = await hashPassword(password, iters);
      const r = await env.DB.prepare('INSERT INTO admins (email, name, password_hash, must_change) VALUES (?,?,?,1)')
        .bind(email, 'الإدارة', hash).run();
      a = { id: r.meta.last_row_id, name: 'الإدارة' };
      await audit(env, email, 'admin_seed', 'seeded from env secret');
    }
  }
  if (!a) return bad('الإيميل أو كلمة السر غلط', 401);
  const full = await env.DB.prepare('SELECT id, name, password_hash FROM admins WHERE id = ?').bind(a.id).first();
  if (!await verifyPassword(password, full.password_hash)) return bad('الإيميل أو كلمة السر غلط', 401);
  const tok = await newSession(env, 'admin', full.id);
  return json({ ok: true, name: full.name }, 200, { 'set-cookie': cookie('talabi_a', tok, 7 * 86400) });
}

/* ---------------- content + access ---------------- */
async function expireSubs(env) {
  await env.DB.prepare("UPDATE subscriptions SET status='expired' WHERE status='active' AND ends_at < ?").bind(nowIso()).run();
}

async function userCanAccessExam(env, userId, exam, lesson) {
  if (exam.is_free) return { ok: true, via: 'free' };
  if (!userId) return { ok: false };
  await expireSubs(env);
  const subs = await env.DB.prepare(
    "SELECT scope_type, scope_id FROM subscriptions WHERE user_id = ? AND status='active' AND ends_at >= ?")
    .bind(userId, nowIso()).all();
  for (const s of subs.results || []) {
    if (s.scope_type === 'all' || s.scope_type === 'level') return { ok: true, via: 'sub' };
    if (s.scope_type === 'exam' && s.scope_id === exam.id) return { ok: true, via: 'sub' };
    if (s.scope_type === 'lesson' && s.scope_id === exam.lesson_id) return { ok: true, via: 'sub' };
    if (lesson) {
      if (s.scope_type === 'subject' && s.scope_id === lesson.subject_id) return { ok: true, via: 'sub' };
      if (s.scope_type === 'grade' && s.scope_id === lesson.grade_id) return { ok: true, via: 'sub' };
    }
  }
  return { ok: false };
}

async function lessonContext(env, lessonId) {
  return env.DB.prepare(
    `SELECT l.id, l.unit_id, u.subject_id, s.grade_id
     FROM lessons l JOIN units u ON u.id = l.unit_id JOIN subjects s ON s.id = u.subject_id
     WHERE l.id = ?`).bind(lessonId).first();
}

async function publicContent(env, userId) {
  const grades = (await env.DB.prepare('SELECT id, name, stage FROM grades WHERE visible = 1 ORDER BY position, id').all()).results || [];
  const subjects = (await env.DB.prepare('SELECT id, grade_id, name FROM subjects WHERE visible = 1 ORDER BY position, id').all()).results || [];
  const units = (await env.DB.prepare('SELECT id, subject_id, name FROM units ORDER BY position, id').all()).results || [];
  const lessons = (await env.DB.prepare('SELECT id, unit_id, name, description FROM lessons ORDER BY position, id').all()).results || [];
  const videos = (await env.DB.prepare('SELECT id, lesson_id, title, url, teacher FROM lesson_videos ORDER BY position, id').all()).results || [];
  const exams = (await env.DB.prepare(
    `SELECT e.id, e.lesson_id, e.title, e.description, e.duration_minutes, e.is_free, e.attempts_allowed,
            (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id AND q.parent_id IS NULL) AS qcount
     FROM exams e WHERE e.status = 'published'
       AND (e.available_from IS NULL OR e.available_from <= ?) ORDER BY e.id`).bind(nowIso()).all()).results || [];
  await expireSubs(env);
  const subs = userId
    ? (await env.DB.prepare("SELECT scope_type, scope_id FROM subscriptions WHERE user_id = ? AND status='active' AND ends_at >= ?").bind(userId, nowIso()).all()).results || []
    : [];
  const lessonMap = {};
  for (const l of lessons) {
    const u = units.find(x => x.id === l.unit_id);
    lessonMap[l.id] = { subject_id: u ? u.subject_id : 0, grade_id: u ? (subjects.find(s => s.id === u.subject_id) || {}).grade_id : 0 };
  }
  const access = (e) => {
    if (e.is_free) return true;
    for (const s of subs) {
      if (s.scope_type === 'all' || s.scope_type === 'level') return true;
      if (s.scope_type === 'exam' && s.scope_id === e.id) return true;
      if (s.scope_type === 'lesson' && s.scope_id === e.lesson_id) return true;
      const lc = lessonMap[e.lesson_id] || {};
      if (s.scope_type === 'subject' && s.scope_id === lc.subject_id) return true;
      if (s.scope_type === 'grade' && s.scope_id === lc.grade_id) return true;
    }
    return false;
  };
  const tree = grades.map(g => ({
    ...g,
    subjects: subjects.filter(s => s.grade_id === g.id).map(s => ({
      ...s,
      units: units.filter(u => u.subject_id === s.id).map(u => ({
        ...u,
        lessons: lessons.filter(l => l.unit_id === u.id).map(l => ({
          ...l,
          videos: videos.filter(v => v.lesson_id === l.id),
          exams: exams.filter(e => e.lesson_id === l.id).map(e => ({ ...e, access: access(e) })),
        })),
      })),
    })),
  }));
  return tree;
}

/* ---------------- exams engine ---------------- */
function gradeOne(q, ans) {
  const meta = JSON.parse(q.meta || '{}');
  switch (q.type) {
    case 'mcq': return { correct: typeof ans === 'number' && ans === meta.correct };
    case 'tf': return { correct: typeof ans === 'boolean' && ans === !!meta.correct };
    case 'complete':
    case 'short': {
      const accepted = (meta.answers || []).map(normText);
      return { correct: accepted.includes(normText(ans)) };
    }
    case 'match': {
      const pairs = meta.pairs || [];
      if (!ans || typeof ans !== 'object') return { correct: false };
      let ok = true;
      pairs.forEach((p, i) => { if (normText(ans[i]) !== normText(p.b)) ok = false; });
      return { correct: ok };
    }
    case 'order': {
      const words = meta.words || [];
      if (!Array.isArray(ans)) return { correct: false };
      return { correct: ans.length === words.length && ans.every((w, i) => normText(w) === normText(words[i])) };
    }
    default: return { correct: false };
  }
}

async function handleExamStart(req, env, user, examId) {
  const exam = await env.DB.prepare('SELECT * FROM exams WHERE id = ?').bind(examId).first();
  if (!exam || exam.status !== 'published') return bad('الاختبار غير متاح', 404);
  if (exam.available_from && exam.available_from > nowIso()) return bad('الاختبار لسه مش متاح', 403);
  const lesson = await lessonContext(env, exam.lesson_id);
  const acc = await userCanAccessExam(env, user.ref_id, exam, lesson);
  if (!acc.ok) return bad('الاختبار ده محتاج اشتراك', 403);
  const open = await env.DB.prepare(
    "SELECT id FROM exam_attempts WHERE exam_id = ? AND user_id = ? AND status = 'in_progress' ORDER BY id DESC LIMIT 1")
    .bind(examId, user.ref_id).first();
  if (open) return json({ attempt_id: open.id, resumed: true });
  if (exam.attempts_allowed != null) {
    const c = await env.DB.prepare(
      "SELECT COUNT(*) c FROM exam_attempts WHERE exam_id = ? AND user_id = ? AND status = 'submitted'")
      .bind(examId, user.ref_id).first();
    if (c.c >= exam.attempts_allowed) return bad('استهلكت كل المحاولات المتاحة للاختبار ده', 403);
  }
  const r = await env.DB.prepare('INSERT INTO exam_attempts (exam_id, user_id) VALUES (?,?)').bind(examId, user.ref_id).run();
  return json({ attempt_id: r.meta.last_row_id, resumed: false });
}

async function attemptState(env, user, attemptId, withAnswers) {
  const a = await env.DB.prepare('SELECT * FROM exam_attempts WHERE id = ? AND user_id = ?').bind(attemptId, user.ref_id).first();
  if (!a) return null;
  const exam = await env.DB.prepare('SELECT id, title, duration_minutes, show_answers, pass_percent, cert_enabled FROM exams WHERE id = ?').bind(a.exam_id).first();
  const qs = (await env.DB.prepare('SELECT * FROM questions WHERE exam_id = ? ORDER BY position, id').bind(a.exam_id).all()).results || [];
  const seedShuffle = (arr, seed) => {
    const a2 = arr.slice();
    let s = seed >>> 0;
    for (let i = a2.length - 1; i > 0; i--) {
      s = (s * 1664525 + 1013904223) >>> 0;
      const j = s % (i + 1);
      [a2[i], a2[j]] = [a2[j], a2[i]];
    }
    return a2;
  };
  const strip = (q) => ({
    id: q.id, parent_id: q.parent_id, type: q.type, text: q.text, passage: q.passage,
    image_urls: JSON.parse(q.image_urls || '[]'), marks: q.marks,
    meta: (() => { const m = JSON.parse(q.meta || '{}'); delete m.correct; delete m.answers;
      if (q.type === 'match') { m.pairs = (m.pairs || []).map(p => ({ a: p.a })); m.options = seedShuffle(JSON.parse(q.meta).pairs.map(p => p.b), a.id * 31 + q.id); }
      if (q.type === 'order') m.words = seedShuffle(m.words || [], a.id * 31 + q.id);
      return m; })(),
  });
  const out = { id: a.id, exam, status: a.status, started_at: a.started_at, submitted_at: a.submitted_at,
    score: a.score, max_score: a.max_score, questions: qs.filter(q => true).map(strip) };
  if (withAnswers || a.status === 'submitted') out.answers = JSON.parse(a.answers || '{}');
  return out;
}

async function handleAttemptAnswers(req, env, user, attemptId) {
  const b = await readBody(req);
  if (!b || typeof b.answers !== 'object') return bad('بيانات غير صالحة');
  const a = await env.DB.prepare('SELECT status, answers FROM exam_attempts WHERE id = ? AND user_id = ?').bind(attemptId, user.ref_id).first();
  if (!a) return bad('المحاولة غير موجودة', 404);
  if (a.status !== 'in_progress') return bad('المحاولة اتسلمت خلاص', 409);
  const merged = { ...JSON.parse(a.answers || '{}'), ...b.answers };
  await env.DB.prepare('UPDATE exam_attempts SET answers = ? WHERE id = ?').bind(JSON.stringify(merged), attemptId).run();
  return json({ ok: true });
}

async function handleAttemptSubmit(req, env, user, attemptId) {
  const b = await readBody(req);
  const a = await env.DB.prepare('SELECT * FROM exam_attempts WHERE id = ? AND user_id = ?').bind(attemptId, user.ref_id).first();
  if (!a) return bad('المحاولة غير موجودة', 404);
  if (a.status !== 'in_progress') return json({ ok: true, already: true, score: a.score, max_score: a.max_score });
  const exam = await env.DB.prepare('SELECT * FROM exams WHERE id = ?').bind(a.exam_id).first();
  if (exam.duration_minutes != null) {
    const started = new Date(a.started_at.replace(' ', 'T') + 'Z').getTime();
    if (Date.now() - started > (exam.duration_minutes * 60 + 90) * 1000) return bad('وقت الاختبار خلص', 403);
  }
  const answers = { ...JSON.parse(a.answers || '{}'), ...((b && b.answers) || {}) };
  const qs = (await env.DB.prepare('SELECT * FROM questions WHERE exam_id = ?').bind(a.exam_id).all()).results || [];
  let score = 0, max = 0; const detail = {};
  for (const q of qs) {
    if (q.type === 'passage') continue;
    max += q.marks;
    const g = gradeOne(q, answers[q.id]);
    detail[q.id] = g.correct;
    if (g.correct) score += q.marks;
  }
  await env.DB.prepare(
    "UPDATE exam_attempts SET status='submitted', submitted_at = ?, answers = ?, score = ?, max_score = ?, detail = ? WHERE id = ?")
    .bind(nowIso(), JSON.stringify(answers), score, max, JSON.stringify(detail), attemptId).run();
  let cert = null;
  if (exam.cert_enabled && max > 0 && (score / max) * 100 >= exam.pass_percent) {
    const exist = await env.DB.prepare('SELECT serial FROM certificates WHERE user_id = ? AND exam_id = ?').bind(user.ref_id, a.exam_id).first();
    if (!exist) {
      const serial = 'TLB-' + randToken(3).toUpperCase() + '-' + randToken(3).toUpperCase();
      await env.DB.prepare(
        'INSERT INTO certificates (serial, user_id, exam_id, exam_title, student_name, score, max_score, percent) VALUES (?,?,?,?,?,?,?,?)')
        .bind(serial, user.ref_id, a.exam_id, exam.title, user.name, score, max, Math.round((score / max) * 1000) / 10).run();
      cert = serial;
      await notify(env, user.ref_id, false, 'cert', 'شهادة جديدة', `مبروك! شهادة اجتياز «${exam.title}» جاهزة في صفحة شهاداتك.`);
    } else cert = exist.serial;
  }
  return json({ ok: true, score, max_score: max, cert });
}

async function handleAttemptReview(env, user, attemptId) {
  const a = await env.DB.prepare('SELECT * FROM exam_attempts WHERE id = ? AND user_id = ?').bind(attemptId, user.ref_id).first();
  if (!a) return bad('المحاولة غير موجودة', 404);
  if (a.status !== 'submitted') return bad('سلّم الاختبار الأول', 409);
  const exam = await env.DB.prepare('SELECT show_answers FROM exams WHERE id = ?').bind(a.exam_id).first();
  if (!exam.show_answers) return bad('عرض الإجابات غير متاح للاختبار ده', 403);
  const qs = (await env.DB.prepare('SELECT * FROM questions WHERE exam_id = ? ORDER BY position, id').bind(a.exam_id).all()).results || [];
  return json({
    answers: JSON.parse(a.answers || '{}'), detail: JSON.parse(a.detail || '{}'),
    questions: qs.map(q => ({ id: q.id, parent_id: q.parent_id, type: q.type, text: q.text, passage: q.passage,
      image_urls: JSON.parse(q.image_urls || '[]'), marks: q.marks, explanation: q.explanation, meta: JSON.parse(q.meta || '{}') })),
  });
}

/* ---------------- plans / subscriptions ---------------- */
async function handlePlans(env, user) {
  const plans = (await env.DB.prepare('SELECT * FROM plans WHERE active = 1 ORDER BY price_egp, id').all()).results || [];
  let myReqs = [];
  if (user) myReqs = (await env.DB.prepare(
    'SELECT id, plan_id, status FROM sub_requests WHERE user_id = ? AND status IN (\'pending\',\'needs_fix\')')
    .bind(user.ref_id).all()).results || [];
  return json({ plans: plans.map(p => ({ ...p, pending: myReqs.some(r => r.plan_id === p.id) })) });
}

async function handleNewRequest(req, env, user) {
  const b = await readBody(req);
  if (!b) return bad('بيانات غير صالحة');
  const plan = await env.DB.prepare('SELECT * FROM plans WHERE id = ? AND active = 1').bind(parseInt(b.plan_id, 10)).first();
  if (!plan) return bad('الباقة غير موجودة', 404);
  const dup = await env.DB.prepare(
    "SELECT id FROM sub_requests WHERE user_id = ? AND plan_id = ? AND status IN ('pending','needs_fix')")
    .bind(user.ref_id, plan.id).first();
  if (dup) return bad('عندك طلب لنفس الباقة مستني المراجعة', 409);
  const me = await env.DB.prepare('SELECT name, email, phone, grade_name FROM users WHERE id = ?').bind(user.ref_id).first();
  const code = 'REQ-' + Date.now().toString(36).toUpperCase().slice(-6);
  const r = await env.DB.prepare(
    `INSERT INTO sub_requests (code, user_id, plan_id, name, phone, whatsapp, email, grade_name, notes, amount, method, txn_ref)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
    .bind(code, user.ref_id, plan.id,
      String(b.name || me.name).trim(), String(b.phone || me.phone).trim(), String(b.whatsapp || '').trim(),
      String(b.email || me.email).trim(), String(b.grade_name || me.grade_name).trim(), String(b.notes || '').trim(),
      plan.price_egp, String(b.method || '').trim(), String(b.txn_ref || '').trim()).run();
  await notify(env, null, true, 'request', 'طلب اشتراك جديد', `${me.name} — ${plan.name} — ${code}`);
  const settings = await getSettings(env);
  const wa = String(settings.support_whatsapp || '').replace(/\D/g, '');
  const text = `طلب اشتراك ${code}\nالاسم: ${me.name}\nالباقة: ${plan.name}\nالمبلغ: ${plan.price_egp} جنيه\nوسيلة الدفع: ${b.method || ''}\nرقم العملية: ${b.txn_ref || ''}`;
  return json({ ok: true, code, whatsapp_url: wa ? `https://wa.me/${wa}?text=${encodeURIComponent(text)}` : '' });
}

async function handleMySubs(env, user) {
  await expireSubs(env);
  const subs = (await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC').bind(user.ref_id).all()).results || [];
  const reqs = (await env.DB.prepare(
    `SELECT r.id, r.code, r.status, r.amount, r.method, r.admin_note, r.created_at, r.decided_at, p.name AS plan_name
     FROM sub_requests r JOIN plans p ON p.id = r.plan_id WHERE r.user_id = ? ORDER BY r.id DESC`).bind(user.ref_id).all()).results || [];
  return json({ subscriptions: subs, requests: reqs });
}

/* ---------------- student misc ---------------- */
async function handleMe(env, user) {
  const u = await env.DB.prepare('SELECT id, name, email, phone, stage, grade_id, grade_name, created_at FROM users WHERE id = ?').bind(user.ref_id).first();
  return json({ user: u });
}

async function handleMeUpdate(req, env, user) {
  const b = await readBody(req);
  if (!b) return bad('بيانات غير صالحة');
  const name = String(b.name || '').trim();
  const phone = String(b.phone || '').trim();
  if (name.length < 2) return bad('اكتب الاسم بالكامل');
  if (phone.length < 8) return bad('رقم الهاتف غير صحيح');
  let gradeName = '', gradeId = b.grade_id ? parseInt(b.grade_id, 10) : null;
  if (gradeId) {
    const g = await env.DB.prepare('SELECT name FROM grades WHERE id = ? AND visible = 1').bind(gradeId).first();
    gradeName = g ? g.name : '';
  }
  try {
    await env.DB.prepare('UPDATE users SET name = ?, phone = ?, grade_id = COALESCE(?, grade_id), grade_name = COALESCE(NULLIF(?, \'\'), grade_name) WHERE id = ?')
      .bind(name, phone, gradeId, gradeName, user.ref_id).run();
  } catch (e) {
    if (String(e).includes('UNIQUE')) return bad('رقم الهاتف مسجل لحساب تاني', 409);
    throw e;
  }
  return json({ ok: true });
}

async function handleChangePassword(req, env, user) {
  const b = await readBody(req);
  const oldP = String((b && b.old_password) || '');
  const newP = String((b && b.new_password) || '');
  if (newP.length < 8) return bad('كلمة السر الجديدة لازم ٨ أحرف على الأقل');
  const u = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.ref_id).first();
  if (!await verifyPassword(oldP, u.password_hash)) return bad('كلمة السر الحالية غلط', 401);
  const iters = parseInt(env.PASSWORD_ITERATIONS || '', 10) || PBKDF2_ITER_DEFAULT;
  await env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(newP, iters), user.ref_id).run();
  return json({ ok: true });
}

async function handleProgress(env, user) {
  const attempts = (await env.DB.prepare(
    `SELECT a.id, a.exam_id, a.score, a.max_score, a.submitted_at, e.title, e.lesson_id
     FROM exam_attempts a JOIN exams e ON e.id = a.exam_id
     WHERE a.user_id = ? AND a.status = 'submitted' ORDER BY a.id DESC`).bind(user.ref_id).all()).results || [];
  const done = attempts.length;
  const avg = done ? Math.round(attempts.reduce((s, a) => s + (a.max_score ? (a.score / a.max_score) * 100 : 0), 0) / done) : 0;
  const byLesson = {};
  for (const a of attempts) {
    const p = a.max_score ? (a.score / a.max_score) * 100 : 0;
    if (!byLesson[a.lesson_id] || byLesson[a.lesson_id].percent < p) byLesson[a.lesson_id] = { percent: p, title: a.title };
  }
  const weak = Object.entries(byLesson).filter(([, v]) => v.percent < 60).map(([k, v]) => ({ lesson_id: +k, ...v }));
  const weekAgo = new Date(Date.now() - 7 * 86400e3).toISOString().replace('T', ' ').slice(0, 19);
  const weekly = attempts.filter(a => a.submitted_at >= weekAgo).length;
  const certs = (await env.DB.prepare('SELECT COUNT(*) c FROM certificates WHERE user_id = ?').bind(user.ref_id).first()).c;
  return json({ done, avg, weekly, certs, weak, attempts: attempts.slice(0, 30) });
}

async function handleSchedule(req, env, user, method, id) {
  if (method === 'GET') {
    const tasks = (await env.DB.prepare('SELECT * FROM study_tasks WHERE user_id = ? ORDER BY date, start_time').bind(user.ref_id).all()).results || [];
    return json({ tasks });
  }
  if (method === 'POST' && !id) {
    const b = await readBody(req);
    if (!b) return bad('بيانات غير صالحة');
    if (Array.isArray(b.auto)) {
      await env.DB.prepare('DELETE FROM study_tasks WHERE user_id = ? AND done = 0').bind(user.ref_id).run();
      const items = b.auto; // [{subject_name, lesson_name, date, start_time, end_time}]
      for (const t of items.slice(0, 200)) {
        await env.DB.prepare('INSERT INTO study_tasks (user_id, subject_name, lesson_name, date, start_time, end_time, notes) VALUES (?,?,?,?,?,?,?)')
          .bind(user.ref_id, String(t.subject_name || ''), String(t.lesson_name || ''), String(t.date || ''), String(t.start_time || ''), String(t.end_time || ''), String(t.notes || '')).run();
      }
      return json({ ok: true, count: Math.min(items.length, 200) });
    }
    const r = await env.DB.prepare('INSERT INTO study_tasks (user_id, subject_name, lesson_name, date, start_time, end_time, notes) VALUES (?,?,?,?,?,?,?)')
      .bind(user.ref_id, String(b.subject_name || ''), String(b.lesson_name || ''), String(b.date || ''), String(b.start_time || ''), String(b.end_time || ''), String(b.notes || '')).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  if (method === 'PATCH' && id) {
    const b = await readBody(req);
    const t = await env.DB.prepare('SELECT id FROM study_tasks WHERE id = ? AND user_id = ?').bind(id, user.ref_id).first();
    if (!t) return bad('المهمة غير موجودة', 404);
    if (b && typeof b.done !== 'undefined') {
      await env.DB.prepare('UPDATE study_tasks SET done = ? WHERE id = ?').bind(b.done ? 1 : 0, id).run();
    } else if (b) {
      await env.DB.prepare('UPDATE study_tasks SET subject_name = ?, lesson_name = ?, date = ?, start_time = ?, end_time = ?, notes = ? WHERE id = ?')
        .bind(String(b.subject_name || ''), String(b.lesson_name || ''), String(b.date || ''), String(b.start_time || ''), String(b.end_time || ''), String(b.notes || ''), id).run();
    }
    return json({ ok: true });
  }
  if (method === 'DELETE' && id) {
    await env.DB.prepare('DELETE FROM study_tasks WHERE id = ? AND user_id = ?').bind(id, user.ref_id).run();
    return json({ ok: true });
  }
  return bad('طلب غير معروف', 404);
}

async function handleMyCerts(env, user) {
  const certs = (await env.DB.prepare('SELECT * FROM certificates WHERE user_id = ? ORDER BY id DESC').bind(user.ref_id).all()).results || [];
  return json({ certificates: certs });
}

async function handleVerify(env, serial) {
  const c = await env.DB.prepare('SELECT serial, exam_title, student_name, percent, issued_at FROM certificates WHERE serial = ?').bind(serial).first();
  if (!c) return bad('الشهادة غير موجودة', 404);
  const s = await getSettings(env);
  return json({ ...c, site_name: s.site_name, official: false });
}

async function handleNotifications(req, env, user, method) {
  if (method === 'POST') {
    await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').bind(nowIso(), user.ref_id).run();
    return json({ ok: true });
  }
  const rows = (await env.DB.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50').bind(user.ref_id).all()).results || [];
  return json({ notifications: rows, unread: rows.filter(n => !n.read_at).length });
}

async function handleTeachers(env) {
  const rows = (await env.DB.prepare(
    `SELECT t.*, s.name AS subject_name, g.name AS grade_name
     FROM teachers t LEFT JOIN subjects s ON s.id = t.subject_id LEFT JOIN grades g ON g.id = s.grade_id
     ORDER BY t.position, t.id`).all()).results || [];
  return json({ teachers: rows });
}

/* ---------------- admin ---------------- */
const VALID_QTYPES = ['mcq', 'tf', 'complete', 'match', 'order', 'short', 'passage'];
function cleanQuestion(q, position) {
  if (!VALID_QTYPES.includes(q.type)) throw new Error('نوع سؤال غير معروف: ' + q.type);
  const meta = q.meta && typeof q.meta === 'object' ? q.meta : {};
  if (q.type === 'mcq') {
    if (!Array.isArray(meta.options) || meta.options.length < 2) throw new Error('سؤال اختياري بدون اختيارات');
    if (typeof meta.correct !== 'number' || meta.correct < 0 || meta.correct >= meta.options.length) throw new Error('الإجابة الصحيحة خارج الاختيارات');
  }
  if (q.type === 'tf' && typeof meta.correct !== 'boolean') throw new Error('سؤال صح/خطأ بدون إجابة');
  if ((q.type === 'complete' || q.type === 'short') && (!Array.isArray(meta.answers) || !meta.answers.length)) throw new Error('سؤال إكمال بدون إجابات مقبولة');
  if (q.type === 'match' && (!Array.isArray(meta.pairs) || meta.pairs.length < 2)) throw new Error('سؤال توصيل بدون أزواج');
  if (q.type === 'order' && (!Array.isArray(meta.words) || meta.words.length < 2)) throw new Error('سؤال ترتيب بدون كلمات');
  return {
    type: q.type, text: String(q.text || ''), passage: String(q.passage || ''),
    image_urls: JSON.stringify(Array.isArray(q.image_urls) ? q.image_urls.slice(0, 5).map(String) : []),
    explanation: String(q.explanation || ''), marks: Number(q.marks) > 0 ? Number(q.marks) : 1,
    position, meta: JSON.stringify(meta),
  };
}

async function adminStats(env) {
  const q = async (sql) => (await env.DB.prepare(sql).first()).c;
  const students = await q('SELECT COUNT(*) c FROM users');
  const pending = await q("SELECT COUNT(*) c FROM sub_requests WHERE status IN ('pending','needs_fix')");
  const activeSubs = await q("SELECT COUNT(*) c FROM subscriptions WHERE status='active' AND ends_at >= datetime('now')");
  const examsPub = await q("SELECT COUNT(*) c FROM exams WHERE status='published'");
  const revenue = (await env.DB.prepare("SELECT COALESCE(SUM(amount),0) c FROM sub_requests WHERE status='approved'").first()).c;
  const month = nowIso().slice(0, 7);
  const revenueMonth = (await env.DB.prepare(
    "SELECT COALESCE(SUM(amount),0) c FROM sub_requests WHERE status='approved' AND decided_at LIKE ?").bind(month + '%').first()).c;
  return json({ students, pending, activeSubs, examsPub, revenue, revenueMonth });
}

async function adminStudents(req, env, method, id, admin) {
  const url = new URL(req.url);
  if (method === 'GET') {
    const q = (url.searchParams.get('q') || '').trim();
    const rows = q
      ? (await env.DB.prepare('SELECT id, name, email, phone, stage, grade_name, status, created_at FROM users WHERE name LIKE ? OR email LIKE ? OR phone LIKE ? ORDER BY id DESC LIMIT 100')
          .bind(`%${q}%`, `%${q}%`, `%${q}%`).all()).results || []
      : (await env.DB.prepare('SELECT id, name, email, phone, stage, grade_name, status, created_at FROM users ORDER BY id DESC LIMIT 100').all()).results || [];
    return json({ students: rows });
  }
  if (method === 'PATCH' && id) {
    const b = await readBody(req);
    const u = await env.DB.prepare('SELECT id, status FROM users WHERE id = ?').bind(id).first();
    if (!u) return bad('الطالب غير موجود', 404);
    if (b && b.status) {
      if (!['active', 'suspended'].includes(b.status)) return bad('حالة غير معروفة');
      await env.DB.prepare('UPDATE users SET status = ? WHERE id = ?').bind(b.status, id).run();
      if (b.status === 'suspended') await env.DB.prepare("DELETE FROM sessions WHERE kind='user' AND ref_id = ?").bind(id).run();
      await audit(env, admin.email, 'student_status', `user ${id} -> ${b.status}`);
    }
    if (b && b.reset_password) {
      const token = randToken(16);
      await env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
        .bind('reset:' + token, JSON.stringify({ user_id: +id, exp: Date.now() + 86400e3 })).run();
      await audit(env, admin.email, 'student_reset', `user ${id}`);
      return json({ ok: true, reset_token: token });
    }
    if (b && (b.name || b.grade_name !== undefined || b.phone)) {
      await env.DB.prepare('UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone), grade_name = COALESCE(?, grade_name) WHERE id = ?')
        .bind(b.name || null, b.phone || null, b.grade_name !== undefined ? b.grade_name : null, id).run();
      await audit(env, admin.email, 'student_edit', `user ${id}`);
    }
    return json({ ok: true });
  }
  if (method === 'GET_SUBS') {
    const subs = (await env.DB.prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC').bind(id).all()).results || [];
    const attempts = (await env.DB.prepare(
      `SELECT a.id, a.score, a.max_score, a.submitted_at, e.title FROM exam_attempts a JOIN exams e ON e.id = a.exam_id
       WHERE a.user_id = ? AND a.status='submitted' ORDER BY a.id DESC LIMIT 50`).bind(id).all()).results || [];
    return json({ subscriptions: subs, attempts });
  }
  return bad('طلب غير معروف', 404);
}

async function adminRequests(req, env, method, id, action, admin) {
  if (method === 'GET') {
    const url = new URL(req.url);
    const st = url.searchParams.get('status') || 'pending';
    let rows;
    const base = `SELECT r.*, p.name AS plan_name, p.duration_days, p.scope_type, p.scope_id
       FROM sub_requests r JOIN plans p ON p.id = r.plan_id`;
    if (st === 'all') rows = (await env.DB.prepare(base + ' ORDER BY r.id DESC LIMIT 200').all()).results || [];
    else if (st === 'approved' || st === 'rejected') rows = (await env.DB.prepare(base + ' WHERE r.status = ? ORDER BY r.id DESC LIMIT 200').bind(st).all()).results || [];
    else rows = (await env.DB.prepare(base + " WHERE r.status IN ('pending','needs_fix') ORDER BY r.id DESC LIMIT 200").all()).results || [];
    return json({ requests: rows });
  }
  if (method === 'POST' && id && action) {
    const r = await env.DB.prepare('SELECT r.*, p.duration_days, p.scope_type, p.scope_id, p.name AS plan_name FROM sub_requests r JOIN plans p ON p.id = r.plan_id WHERE r.id = ?').bind(id).first();
    if (!r) return bad('الطلب غير موجود', 404);
    if (r.status === 'approved' || r.status === 'rejected') return bad('الطلب ده اتحسم قبل كده', 409);
    const note = String((await readBody(req))?.note || '');
    if (action === 'approve') {
      const days = r.duration_days || 30;
      const ends = new Date(Date.now() + days * 86400e3).toISOString().replace('T', ' ').slice(0, 19);
      await env.DB.prepare('INSERT INTO subscriptions (user_id, plan_id, plan_name, scope_type, scope_id, ends_at) VALUES (?,?,?,?,?,?)')
        .bind(r.user_id, r.plan_id, r.plan_name, r.scope_type, r.scope_id, ends).run();
      await env.DB.prepare("UPDATE sub_requests SET status='approved', admin_note = ?, decided_at = ?, decided_by = ? WHERE id = ?")
        .bind(note, nowIso(), admin.ref_id, id).run();
      await notify(env, r.user_id, false, 'approved', 'تم تفعيل اشتراكك', `باقة «${r.plan_name}» شغالة لحد ${ends.slice(0, 10)}.`);
      await audit(env, admin.email, 'request_approve', `${r.code} -> sub user ${r.user_id}`);
      return json({ ok: true });
    }
    if (action === 'reject' || action === 'needs_fix') {
      const st = action === 'reject' ? 'rejected' : 'needs_fix';
      await env.DB.prepare('UPDATE sub_requests SET status = ?, admin_note = ?, decided_at = ?, decided_by = ? WHERE id = ?')
        .bind(st, note, nowIso(), admin.ref_id, id).run();
      await notify(env, r.user_id, false, st, action === 'reject' ? 'طلب الاشتراك اترفض' : 'طلبك محتاج تعديل', note || `طلب ${r.code}`);
      await audit(env, admin.email, 'request_' + st, r.code);
      return json({ ok: true });
    }
  }
  return bad('طلب غير معروف', 404);
}

async function adminContent(req, env, method, kind, id) {
  const TABLES = { grades: 'grades', subjects: 'subjects', units: 'units', lessons: 'lessons', videos: 'lesson_videos', teachers: 'teachers', plans: 'plans' };
  const table = TABLES[kind];
  if (!table) return bad('نوع غير معروف', 404);
  if (method === 'GET') {
    const rows = (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY position, id`).all().catch(() => env.DB.prepare(`SELECT * FROM ${table} ORDER BY id`).all())).results || [];
    return json({ rows });
  }
  const b = await readBody(req);
  if (!b) return bad('بيانات غير صالحة');
  if (method === 'POST') {
    const cols = Object.keys(b).filter(k => typeof b[k] !== 'object');
    const vals = cols.map(k => b[k]);
    const r = await env.DB.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...vals).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  if (method === 'PATCH' && id) {
    const cols = Object.keys(b).filter(k => typeof b[k] !== 'object');
    if (!cols.length) return bad('مفيش تعديلات');
    await env.DB.prepare(`UPDATE ${table} SET ${cols.map(c => `${c} = ?`).join(', ')} WHERE id = ?`).bind(...cols.map(k => b[k]), id).run();
    return json({ ok: true });
  }
  if (method === 'DELETE' && id) {
    if (kind === 'grades' && !b.confirm) {
      const c = await env.DB.prepare('SELECT COUNT(*) c FROM subjects WHERE grade_id = ?').bind(id).first();
      if (c.c > 0) return json({ need_confirm: true, children: c.c }, 409);
    }
    await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id).run();
    return json({ ok: true });
  }
  return bad('طلب غير معروف', 404);
}

async function adminExams(req, env, method, id, sub) {
  if (method === 'GET' && !id) {
    const rows = (await env.DB.prepare(
      `SELECT e.*, l.name AS lesson_name,
              (SELECT COUNT(*) FROM questions q WHERE q.exam_id = e.id AND q.parent_id IS NULL) AS qcount,
              (SELECT COUNT(*) FROM exam_attempts a WHERE a.exam_id = e.id AND a.status='submitted') AS attempts
       FROM exams e JOIN lessons l ON l.id = e.lesson_id ORDER BY e.id DESC LIMIT 300`).all()).results || [];
    return json({ exams: rows });
  }
  if (method === 'POST' && !id) {
    const b = await readBody(req);
    if (!b || !b.lesson_id || !String(b.title || '').trim()) return bad('الاختبار محتاج درس وعنوان');
    const l = await env.DB.prepare('SELECT id FROM lessons WHERE id = ?').bind(parseInt(b.lesson_id, 10)).first();
    if (!l) return bad('الدرس غير موجود', 404);
    const r = await env.DB.prepare(
      `INSERT INTO exams (lesson_id, title, description, duration_minutes, attempts_allowed, available_from, status, is_free, cert_enabled, pass_percent, show_answers)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(l.id, String(b.title).trim(), String(b.description || ''),
        b.duration_minutes ? parseInt(b.duration_minutes, 10) : null,
        b.attempts_allowed ? parseInt(b.attempts_allowed, 10) : null,
        b.available_from || null, 'draft', b.is_free ? 1 : 0, b.cert_enabled ? 1 : 0,
        parseInt(b.pass_percent, 10) || 50, b.show_answers === false ? 0 : 1).run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  const exam = await env.DB.prepare('SELECT * FROM exams WHERE id = ?').bind(id).first();
  if (!exam) return bad('الاختبار غير موجود', 404);
  if (method === 'GET' && sub === 'questions') {
    const qs = (await env.DB.prepare('SELECT * FROM questions WHERE exam_id = ? ORDER BY position, id').bind(id).all()).results || [];
    return json({ exam, questions: qs.map(q => ({ ...q, image_urls: JSON.parse(q.image_urls || '[]'), meta: JSON.parse(q.meta || '{}') })) });
  }
  if (method === 'PATCH') {
    const b = await readBody(req);
    const allowed = ['title', 'description', 'duration_minutes', 'attempts_allowed', 'available_from', 'status', 'is_free', 'cert_enabled', 'pass_percent', 'show_answers'];
    const sets = [], vals = [];
    for (const k of allowed) {
      if (b && b[k] !== undefined) {
        if (k === 'status' && !['draft', 'review', 'approved', 'published', 'paused', 'archived'].includes(b[k])) return bad('حالة غير معروفة');
        sets.push(`${k} = ?`); vals.push(b[k]);
      }
    }
    if (!sets.length) return bad('مفيش تعديلات');
    if (b.status === 'published' && exam.status !== 'published') {
      const qc = await env.DB.prepare('SELECT COUNT(*) c FROM questions WHERE exam_id = ? AND parent_id IS NULL').bind(id).first();
      if (qc.c === 0) return bad('مينفعش تنشر اختبار من غير أسئلة', 400);
    }
    vals.push(id);
    await env.DB.prepare(`UPDATE exams SET ${sets.join(', ')} WHERE id = ?`).bind(...vals).run();
    if (b.status === 'published' && exam.status !== 'published') {
      const lesson = await lessonContext(env, exam.lesson_id);
      const subs = (await env.DB.prepare(
        `SELECT DISTINCT user_id FROM subscriptions WHERE status='active' AND ends_at >= ?
         AND (scope_type IN ('all','level') OR (scope_type='exam' AND scope_id=?) OR (scope_type='lesson' AND scope_id=?)
              OR (scope_type='subject' AND scope_id=?) OR (scope_type='grade' AND scope_id=?))`)
        .bind(nowIso(), exam.id, exam.lesson_id, lesson ? lesson.subject_id : -1, lesson ? lesson.grade_id : -1).all()).results || [];
      for (const s of subs.slice(0, 500)) {
        await notify(env, s.user_id, false, 'exam', 'اختبار جديد متاح', `«${exam.title}» اتنشر، تقدر تدخله دلوقتي.`);
      }
    }
    return json({ ok: true });
  }
  if (method === 'DELETE') {
    await env.DB.prepare('DELETE FROM exams WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }
  if (method === 'POST' && sub === 'questions') {
    const b = await readBody(req);
    if (!b || !Array.isArray(b.questions)) return bad('أرسل مصفوفة questions');
    let pos = (await env.DB.prepare('SELECT COALESCE(MAX(position),0) p FROM questions WHERE exam_id = ?').bind(id).first()).p;
    const errs = []; const cleaned = [];
    b.questions.forEach((q, i) => {
      try { cleaned.push(cleanQuestion(q, pos + i + 1)); } catch (e) { errs.push(`سؤال ${i + 1}: ${e.message}`); }
    });
    if (errs.length) return bad('أخطاء في الأسئلة: ' + errs.join(' | '), 422);
    let lastParentId = null;
    for (const q of cleaned) {
      const parentId = q.type === 'passage' ? null : (q.passage && lastParentId ? lastParentId : null);
      const r = await env.DB.prepare(
        'INSERT INTO questions (exam_id, parent_id, type, text, passage, image_urls, explanation, marks, position, meta) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .bind(id, parentId, q.type, q.text, q.type === 'passage' ? q.passage : '', q.image_urls, q.explanation, q.marks, q.position, q.meta).run();
      if (q.type === 'passage') lastParentId = r.meta.last_row_id;
      else if (!q.passage) lastParentId = null;
    }
    return json({ ok: true, inserted: cleaned.length });
  }
  if (method === 'DELETE' && sub === 'questions') {
    await env.DB.prepare('DELETE FROM questions WHERE exam_id = ?').bind(id).run();
    return json({ ok: true });
  }
  return bad('طلب غير معروف', 404);
}

async function adminQuestionDelete(env, examId, qid) {
  await env.DB.prepare('DELETE FROM questions WHERE id = ? AND exam_id = ?').bind(qid, examId).run();
  return json({ ok: true });
}

async function adminSettings(req, env, method, admin) {
  if (method === 'GET') return json({ settings: await getSettings(env) });
  const b = await readBody(req);
  if (!b || typeof b !== 'object') return bad('بيانات غير صالحة');
  const allowed = Object.keys(SETTINGS_DEFAULTS);
  for (const k of allowed) {
    if (b[k] !== undefined) {
      await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
        .bind(k, typeof b[k] === 'string' ? b[k] : JSON.stringify(b[k])).run();
    }
  }
  await audit(env, admin.email, 'settings_update', allowed.filter(k => b[k] !== undefined).join(','));
  settingsCache = { at: 0, data: null };
  return json({ ok: true });
}

async function adminAudit(env) {
  const rows = (await env.DB.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 200').all()).results || [];
  return json({ logs: rows });
}

async function adminCerts(env) {
  const rows = (await env.DB.prepare('SELECT * FROM certificates ORDER BY id DESC LIMIT 200').all()).results || [];
  return json({ certificates: rows });
}

async function adminExpiryReminders(req, env, admin) {
  const b = await readBody(req);
  const days = Math.max(1, Math.min(60, parseInt((b && b.days) || 3, 10) || 3));
  await expireSubs(env);
  const rows = (await env.DB.prepare(
    "SELECT id, user_id, plan_name, ends_at FROM subscriptions WHERE status='active' AND ends_at >= ? AND ends_at <= ?")
    .bind(nowIso(), new Date(Date.now() + days * 86400e3).toISOString().replace('T', ' ').slice(0, 19)).all()).results || [];
  let reminded = 0;
  for (const s of rows) {
    const exists = await env.DB.prepare(
      "SELECT id FROM notifications WHERE user_id = ? AND kind = 'expiry' AND title LIKE ? AND created_at >= ?")
      .bind(s.user_id, '%' + s.ends_at.slice(0, 10) + '%', new Date(Date.now() - 86400e3).toISOString().replace('T', ' ').slice(0, 19)).first();
    if (exists) continue;
    await notify(env, s.user_id, false, 'expiry', `اشتراكك بيخلص ${s.ends_at.slice(0, 10)}`, `باقة «${s.plan_name}» هتنتهي قريب. جدد من صفحة الباقات.`);
    reminded++;
  }
  await audit(env, admin.email, 'expiry_reminders', `days=${days} reminded=${reminded}`);
  return json({ ok: true, reminded });
}

async function adminRevenue(env) {
  const byMonth = (await env.DB.prepare(
    "SELECT substr(decided_at,1,7) m, COUNT(*) n, SUM(amount) total FROM sub_requests WHERE status='approved' GROUP BY m ORDER BY m DESC LIMIT 12").all()).results || [];
  const byPlan = (await env.DB.prepare(
    "SELECT p.name, COUNT(*) n, SUM(r.amount) total FROM sub_requests r JOIN plans p ON p.id = r.plan_id WHERE r.status='approved' GROUP BY p.name").all()).results || [];
  const pending = (await env.DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount),0) total FROM sub_requests WHERE status IN ('pending','needs_fix')").first());
  const rejected = (await env.DB.prepare("SELECT COUNT(*) n FROM sub_requests WHERE status='rejected'").first()).n;
  return json({ byMonth, byPlan, pending, rejected });
}

/* ---------------- SEO / HTML ---------------- */
async function serveHome(env, req) {
  let res = await env.ASSETS.fetch(new Request(new URL('/index.html', req.url), req));
  for (let i = 0; i < 3 && res.status >= 300 && res.status < 400; i++) {
    const loc = res.headers.get('location');
    if (!loc) break;
    res = await env.ASSETS.fetch(new Request(new URL(loc, req.url), req));
  }
  let html = await res.text();
  const s = await getSettings(env);
  html = html
    .replaceAll('__SITE_NAME__', String(s.site_name).replace(/</g, ''))
    .replace('__SEO_DESC__', String(s.seo_description).replace(/"/g, ''))
    .replace('__GSC_META__', s.gsc_meta ? String(s.gsc_meta) : '')
    .replaceAll('__PRIMARY__', String(s.primary || SETTINGS_DEFAULTS.primary).replace(/[^#0-9a-fA-F]/g, ''))
    .replaceAll('__ACCENT__', String(s.accent || SETTINGS_DEFAULTS.accent).replace(/[^#0-9a-fA-F]/g, ''))
    .replace('__ADMIN_LINK__', String(s.show_admin_link) === '0' ? '' :
      '<p style="margin-top:10px"><a href="/admin" style="display:inline-block;padding:8px 22px;border-radius:999px;border:1px solid currentColor;opacity:.75;font-size:14px;text-decoration:none;color:inherit">دخول لوحة التحكم</a></p>');
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

function sitemapXml(env, req) {
  const base = new URL(req.url).origin;
  const urls = ['/', '/app', '/verify'].map(p =>
    `  <url><loc>${base}${p}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`,
    { headers: { 'content-type': 'application/xml; charset=utf-8' } });
}
const ROBOTS = `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin.html\nDisallow: /exam\nSitemap: /sitemap.xml\n`;

/* ---------------- setup diagnostics (friendly Arabic pages instead of bare errors) ---------------- */
const HTMLH = { 'content-type': 'text/html; charset=utf-8' };
function escHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function diagPage(title, lines, detail) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>طلابي — إعداد ناقص</title>
<style>body{font-family:Tahoma,Arial,sans-serif;background:#f6f7fb;color:#1f2430;margin:0;display:flex;justify-content:center;padding:24px}.card{background:#fff;max-width:640px;width:100%;border-radius:16px;padding:28px;box-shadow:0 4px 24px rgba(0,0,0,.08)}h1{font-size:20px;margin:0 0 6px}.sub{color:#6b7280;font-size:14px;margin:0 0 18px;line-height:1.8}ol{margin:0;padding-inline-start:22px;line-height:2;font-size:15px}code{background:#eef1f6;border-radius:6px;padding:1px 6px;direction:ltr;display:inline-block}.tech{margin-top:20px;background:#fff7ed;border:1px solid #fed7aa;color:#9a3412;border-radius:10px;padding:10px 14px;font-size:12px;direction:ltr;text-align:left;word-break:break-all}.hint{margin-top:18px;font-size:13px;color:#6b7280;line-height:1.8}</style></head>
<body><div class="card"><h1>🌸 طلابي — ${escHtml(title)}</h1><p class="sub">الموقع نفسه شغال، بس في خطوة إعداد لسه ناقصة. نفذي الخطوات دي وهيشتغل لوحده:</p><ol>${lines.map(l => `<li>${l}</li>`).join('')}</ol>${detail ? `<div class="tech">${escHtml(detail)}</div>` : ''}<p class="hint">بعد أي تعديل استني دقيقة وحدثي الصفحة. لو المشكلة فضلت موجودة، خدي سكرين شوت للصفحة دي كلها وابعتيهالنا.</p></div></body></html>`;
}
const DIAG_STEPS = {
  binding: ['افتحي <code>dash.cloudflare.com</code> ← Workers &amp; Pages ← اختاري الـ Worker اللي اسمه <code>talabi</code>.',
    'ادخلي على <b>Settings ← Bindings</b>.',
    'لازم يكون فيه Binding نوعه <b>D1</b> واسم المتغير (Variable name) مكتوب بالظبط: <code>DB</code> بحروف كبيرة. لو مش موجود: اضغطي <b>Add ← D1 database</b> وسميه <code>DB</code> واختاري قاعدة <code>talabi-db</code>. لو موجود بأي اسم تاني، امسحيه واعمليه من جديد بالاسم DB.',
    'وكمان افتحي ملف <code>wrangler.toml</code> على GitHub وتأكدي إن سطر <code>database_id</code> فيه الرقم الطويل الحقيقي بتاع القاعدة (مش <code>PUT-D1-DATABASE-ID-HERE</code>)، وبعد التعديل اضغطي Commit changes.'],
  schema: ['افتحي <code>dash.cloudflare.com</code> ← Workers &amp; Pages ← <b>D1</b> ← اختاري قاعدة <code>talabi-db</code>.',
    'ادخلي تبويب <b>Console</b>.',
    'افتحي ملف <code>schema.sql</code> اللي وصلك في الإيميل، وانسخي <b>كل</b> اللي فيه.',
    'الصقيه في الـ Console واضغطي <b>Execute</b> — ده بيعمل الجداول كلها مرة واحدة.',
    'استني دقيقة وحدثي صفحة الموقع.'],
  dbid: ['غالبًا سطر <code>database_id</code> في ملف <code>wrangler.toml</code> لسه فيه الكلام المؤقت أو رقم غلط.',
    'افتحي <code>dash.cloudflare.com</code> ← D1 ← <code>talabi-db</code> وانسخي الـ <b>Database ID</b> (رقم طويل حروف وأرقام).',
    'روحي GitHub ← مستودع talabi ← افتحي <code>wrangler.toml</code> ← اضغطي علامة القلم (Edit).',
    'امسحي <code>PUT-D1-DATABASE-ID-HERE</code> وحطي مكانه الرقم اللي نسختيه ← <b>Commit changes</b>.',
    'استني دقيقة وحدثي صفحة الموقع.'],
  generic: ['حدثي الصفحة الأول — ممكن تكون لحظة تحديث مؤقتة.',
    'لو الخطأ فضل موجود، خدي سكرين شوت للصفحة دي كلها وابعتيهالنا — الرسالة اللي في المربع تحت هتساعدنا نصلح المشكلة بسرعة.'],
};
async function diagnose(env) {
  if (!env.DB) return diagPage('قاعدة البيانات مش متوصلة بالموقع', DIAG_STEPS.binding, 'env.DB is undefined — D1 binding missing or variable name is not DB');
  try {
    const row = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='settings'").first();
    if (!row) return diagPage('الجداول لسه مش متعملة في قاعدة البيانات', DIAG_STEPS.schema, 'settings table not found — schema.sql was not executed in the D1 console yet');
  } catch (e) {
    return diagPage('قاعدة البيانات مش بترد', DIAG_STEPS.dbid, String((e && e.message) || e));
  }
  return null;
}
let diagCache = { at: 0, html: undefined };
async function diagnoseCached(env) {
  const now = Date.now();
  if (diagCache.html !== undefined && now - diagCache.at < 60000) return diagCache.html;
  const html = await diagnose(env);
  diagCache = { at: now, html };
  return html;
}

/* ---------------- router ---------------- */
export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const p = url.pathname;
      const m = request.method;

      if (p === '/sitemap.xml') return sitemapXml(env, request);
      if (p === '/robots.txt') return new Response(ROBOTS, { headers: { 'content-type': 'text/plain; charset=utf-8' } });

      const isPage = (m === 'GET' || m === 'HEAD') &&
        (p === '/' || !p.slice(p.lastIndexOf('/') + 1).includes('.'));
      if (!p.startsWith('/api/')) {
        if (isPage) {
          const d = await diagnoseCached(env);
          if (d) return new Response(d, { status: 503, headers: HTMLH });
        }
      } else if (!env.DB) {
        return json({ error: 'قاعدة البيانات مش متوصلة — راجعي إعدادات الـ Bindings' }, 503);
      }

      if (p.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(m) && request.headers.get('x-requested-with') !== 'fetch') {
          return bad('طلب غير مقبول', 403);
        }
        const seg = p.slice(5).split('/').filter(Boolean);
        const user = await getSession(request, env, 'user');
        const admin = await getSession(request, env, 'admin');
        const needUser = () => user || bad('سجل دخولك الأول', 401);
        const needAdmin = () => admin || bad('غير مصرح', 401);
        const fail = (r) => { if (r instanceof Response) throw r; return r; };

        // public
        if (seg[0] === 'auth' && seg[1] === 'signup' && m === 'POST') return handleSignup(request, env);
        if (seg[0] === 'auth' && seg[1] === 'login' && m === 'POST') return handleLogin(request, env);
        if (seg[0] === 'auth' && seg[1] === 'forgot' && m === 'POST') return handleForgot(request, env);
        if (seg[0] === 'auth' && seg[1] === 'reset' && m === 'POST') return handleReset(request, env);
        if (seg[0] === 'admin-auth' && seg[1] === 'setup' && m === 'POST') return handleAdminSetup(request, env);
        if (seg[0] === 'admin-auth' && seg[1] === 'login' && m === 'POST') return handleAdminLogin(request, env);
        if (seg[0] === 'public' && seg[1] === 'settings' && m === 'GET') {
          const s = await getSettings(env);
          return json({ settings: { site_name: s.site_name, primary: s.primary, accent: s.accent, logo_url: s.logo_url,
            support_whatsapp: s.support_whatsapp, seo_description: s.seo_description, hero_text: s.hero_text,
            payment_methods: s.payment_methods, payment_instructions: s.payment_instructions } });
        }
        if (seg[0] === 'public' && seg[1] === 'content' && m === 'GET') return json({ tree: await publicContent(env, user ? user.ref_id : null) });
        if (seg[0] === 'public' && seg[1] === 'grades' && m === 'GET') {
          const rows = (await env.DB.prepare('SELECT id, name, stage FROM grades WHERE visible = 1 ORDER BY position, id').all()).results || [];
          return json({ grades: rows });
        }
        if (seg[0] === 'verify' && seg[1] && m === 'GET') return handleVerify(env, seg[1]);
        if (seg[0] === 'teachers' && m === 'GET') return handleTeachers(env);
        if (seg[0] === 'plans' && m === 'GET') return handlePlans(env, user);

        // student
        if (seg[0] === 'logout' && m === 'POST') return handleLogout(request, env, 'user');
        if (seg[0] === 'me' && !seg[1] && m === 'GET') return handleMe(env, fail(needUser()));
        if (seg[0] === 'me' && !seg[1] && m === 'PATCH') return handleMeUpdate(request, env, fail(needUser()));
        if (seg[0] === 'me' && seg[1] === 'password' && m === 'POST') return handleChangePassword(request, env, fail(needUser()));
        if (seg[0] === 'me' && seg[1] === 'progress' && m === 'GET') return handleProgress(env, fail(needUser()));
        if (seg[0] === 'me' && seg[1] === 'subscriptions' && m === 'GET') return handleMySubs(env, fail(needUser()));
        if (seg[0] === 'me' && seg[1] === 'certificates' && m === 'GET') return handleMyCerts(env, fail(needUser()));
        if (seg[0] === 'requests' && m === 'POST') return handleNewRequest(request, env, fail(needUser()));
        if (seg[0] === 'notifications' && (m === 'GET' || m === 'POST')) return handleNotifications(request, env, fail(needUser()), m);
        if (seg[0] === 'schedule') return handleSchedule(request, env, fail(needUser()), m, seg[1] ? parseInt(seg[1], 10) : null);
        if (seg[0] === 'exams' && seg[1] && seg[2] === 'start' && m === 'POST') return handleExamStart(request, env, fail(needUser()), parseInt(seg[1], 10));
        if (seg[0] === 'attempts' && seg[1] && !seg[2] && m === 'GET') {
          const st = await attemptState(env, fail(needUser()), parseInt(seg[1], 10), false);
          return st ? json(st) : bad('المحاولة غير موجودة', 404);
        }
        if (seg[0] === 'attempts' && seg[1] && seg[2] === 'answers' && m === 'PUT') return handleAttemptAnswers(request, env, fail(needUser()), parseInt(seg[1], 10));
        if (seg[0] === 'attempts' && seg[1] && seg[2] === 'submit' && m === 'POST') return handleAttemptSubmit(request, env, fail(needUser()), parseInt(seg[1], 10));
        if (seg[0] === 'attempts' && seg[1] && seg[2] === 'review' && m === 'GET') return handleAttemptReview(env, fail(needUser()), parseInt(seg[1], 10));

        // admin
        if (seg[0] === 'admin' && seg[1] === 'me' && m === 'GET') { const a2 = fail(needAdmin()); return json({ admin: { id: a2.ref_id, name: a2.name, email: a2.email } }); }
        if (seg[0] === 'admin' && seg[1] === 'logout' && m === 'POST') return handleLogout(request, env, 'admin');
        if (seg[0] === 'admin' && seg[1] === 'expiry-reminders' && seg[2] === 'run' && m === 'POST') { fail(needAdmin()); return adminExpiryReminders(request, env, admin); }
        if (seg[0] === 'admin' && seg[1] === 'stats' && m === 'GET') { fail(needAdmin()); return adminStats(env); }
        if (seg[0] === 'admin' && seg[1] === 'students' && !seg[2] && m === 'GET') { fail(needAdmin()); return adminStudents(request, env, 'GET', null, admin); }
        if (seg[0] === 'admin' && seg[1] === 'students' && seg[2] && !seg[3] && m === 'PATCH') { fail(needAdmin()); return adminStudents(request, env, 'PATCH', seg[2], admin); }
        if (seg[0] === 'admin' && seg[1] === 'students' && seg[2] && seg[3] === 'detail' && m === 'GET') { fail(needAdmin()); return adminStudents(request, env, 'GET_SUBS', seg[2], admin); }
        if (seg[0] === 'admin' && seg[1] === 'requests' && !seg[2] && m === 'GET') { fail(needAdmin()); return adminRequests(request, env, 'GET', null, null, admin); }
        if (seg[0] === 'admin' && seg[1] === 'requests' && seg[2] && seg[3] && m === 'POST') { fail(needAdmin()); return adminRequests(request, env, 'POST', seg[2], seg[3], admin); }
        if (seg[0] === 'admin' && seg[1] === 'content') { fail(needAdmin()); return adminContent(request, env, m, seg[2], seg[3] ? parseInt(seg[3], 10) : null); }
        if (seg[0] === 'admin' && seg[1] === 'exams' && !seg[2]) { fail(needAdmin()); return adminExams(request, env, m, null, null); }
        if (seg[0] === 'admin' && seg[1] === 'exams' && seg[2] && seg[3] === 'questions' && seg[4]) { fail(needAdmin()); return adminQuestionDelete(env, seg[2], seg[4]); }
        if (seg[0] === 'admin' && seg[1] === 'exams' && seg[2]) { fail(needAdmin()); return adminExams(request, env, m, parseInt(seg[2], 10), seg[3] || null); }
        if (seg[0] === 'admin' && seg[1] === 'settings') { fail(needAdmin()); return adminSettings(request, env, m, admin); }
        if (seg[0] === 'admin' && seg[1] === 'audit' && m === 'GET') { fail(needAdmin()); return adminAudit(env); }
        if (seg[0] === 'admin' && seg[1] === 'certificates' && m === 'GET') { fail(needAdmin()); return adminCerts(env); }
        if (seg[0] === 'admin' && seg[1] === 'revenue' && m === 'GET') { fail(needAdmin()); return adminRevenue(env); }
        if (seg[0] === 'admin' && seg[1] === 'notifications' && m === 'GET') {
          fail(needAdmin());
          const rows = (await env.DB.prepare('SELECT * FROM notifications WHERE to_admin = 1 ORDER BY id DESC LIMIT 100').all()).results || [];
          return json({ notifications: rows, unread: rows.filter(n => !n.read_at).length });
        }
        if (seg[0] === 'admin' && seg[1] === 'notifications' && m === 'POST') {
          fail(needAdmin());
          await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE to_admin = 1 AND read_at IS NULL').bind(nowIso()).run();
          return json({ ok: true });
        }
        return bad('مسار غير معروف', 404);
      }

      if (p === '/' || p === '/index.html') return serveHome(env, request);
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.status === 200) {
        const ext = p.includes('.') ? p.slice(p.lastIndexOf('.') + 1).toLowerCase() : '';
        if (['css', 'js', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'woff2', 'gif', 'ico'].includes(ext)) {
          const r = new Response(assetRes.body, assetRes);
          r.headers.set('cache-control', 'public, max-age=3600, stale-while-revalidate=86400');
          return r;
        }
        if (ext === 'html') {
          const r = new Response(assetRes.body, assetRes);
          r.headers.set('cache-control', 'no-cache');
          return r;
        }
      }
      return assetRes;
    } catch (e) {
      if (e instanceof Response) return e;
      const msg = String((e && e.message) || e);
      let isApi = false;
      try { isApi = new URL(request.url).pathname.startsWith('/api/'); } catch (_) {}
      if (isApi) return json({ error: 'خطأ في الخادم', detail: msg }, 500);
      return new Response(diagPage('حصل خطأ غير متوقع', DIAG_STEPS.generic, msg), { status: 500, headers: HTMLH });
    }
  },
};
