/*app.js
/* Talabi student app — hash-router SPA (canonical API) */
let S = { settings: null, me: null, tree: null, unread: 0 };
const root = document.getElementById('root');

function layout(active, content) {
  root.innerHTML = '';
  const bar = el('header', { class: 'topbar' });
  bar.innerHTML = `<a class="brand" href="#/home">${brandHtml(S.settings)}</a><div class="spacer"></div>
    <a href="#/notifications" class="btn ghost small"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>${S.unread ? ` (${S.unread})` : ''}</a>
    <a href="#/profile" class="btn ghost small">${esc(S.me ? S.me.name.split(' ')[0] : 'حسابي')}</a>`;
  root.append(bar);
  const tabs = el('nav', { class: 'tabs wrap', style: 'padding-bottom:0' });
  const T = [['home', 'الرئيسية'], ['browse', 'المحتوى'], ['plans', 'الباقات'], ['subs', 'اشتراكاتي'], ['progress', 'مستواي'], ['schedule', 'جدولي'], ['certs', 'شهاداتي'], ['teachers', 'المدرسين']];
  for (const [k, label] of T) tabs.append(el('a', { href: '#/' + k, class: k === active ? 'on' : '' }, esc(label)));
  root.append(tabs);
  const main = el('main', { class: 'wrap fadein' });
  main.append(content);
  root.append(main);
  window.scrollTo(0, 0);
}
function modal(inner) {
  const back = el('div', { class: 'modal-back' });
  const m = el('div', { class: 'modal' }); m.innerHTML = inner;
  back.append(m);
  back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
  document.body.append(back);
  m.close = () => back.remove();
  return m;
}

/* ---------- auth views ---------- */
function viewLogin() {
  root.innerHTML = '';
  const c = el('div', { class: 'wrap fadein', style: 'max-width:420px;padding-top:60px' });
  c.innerHTML = `<div class="card"><h2>تسجيل الدخول</h2>
    <div class="field"><label>الإيميل</label><input type="email" id="em" dir="ltr" autocomplete="email"></div>
    <div class="field"><label>كلمة السر</label><input type="password" id="pw" autocomplete="current-password"></div>
    <button class="btn" id="go" style="width:100%">دخول</button>
    <p class="mt muted"><a href="#/forgot">نسيت كلمة السر؟</a> · <a href="#/signup">حساب جديد</a></p></div>`;
  root.append(c);
  $('#go', c).addEventListener('click', async () => {
    try { await API.post('/api/auth/login', { email: $('#em', c).value, password: $('#pw', c).value }); S.me = null; location.hash = '#/home'; boot(); }
    catch (e) { showMsg(c, e.message, 'err'); }
  });
}
async function viewSignup() {
  const { grades } = await API.get('/api/public/grades');
  root.innerHTML = '';
  const c = el('div', { class: 'wrap fadein', style: 'max-width:420px;padding-top:40px' });
  c.innerHTML = `<div class="card"><h2>حساب جديد</h2>
    <div class="field"><label>الاسم بالكامل</label><input id="nm"></div>
    <div class="field"><label>الإيميل</label><input type="email" id="em" dir="ltr" autocomplete="email"></div>
    <div class="field"><label>رقم الهاتف</label><input id="ph" dir="ltr" inputmode="tel"></div>
    <div class="field"><label>الصف الدراسي</label><select id="gr"><option value="">اختار صفك</option>${grades.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select></div>
    <div class="field"><label>كلمة السر (٨ أحرف على الأقل)</label><input type="password" id="pw" autocomplete="new-password"></div>
    <button class="btn" id="go" style="width:100%">إنشاء الحساب</button>
    <p class="mt muted"><a href="#/login">عندك حساب؟ سجل دخولك</a></p></div>`;
  root.append(c);
  $('#go', c).addEventListener('click', async () => {
    try {
      await API.post('/api/auth/signup', { name: $('#nm', c).value, email: $('#em', c).value, phone: $('#ph', c).value, grade_id: $('#gr', c).value || null, password: $('#pw', c).value });
      S.me = null; location.hash = '#/home'; boot();
    } catch (e) { showMsg(c, e.message, 'err'); }
  });
}
function viewForgot() {
  root.innerHTML = '';
  const c = el('div', { class: 'wrap fadein', style: 'max-width:420px;padding-top:60px' });
  c.innerHTML = `<div class="card"><h2>نسيت كلمة السر</h2>
    <div class="field"><label>الإيميل</label><input type="email" id="em" dir="ltr"></div>
    <button class="btn" id="go" style="width:100%">ابعتلي الكود</button>
    <div id="step2" style="display:none">
      <div class="field mt"><label>الكود</label><input id="tk" dir="ltr"></div>
      <div class="field"><label>كلمة السر الجديدة</label><input type="password" id="np"></div>
      <button class="btn" id="go2" style="width:100%">تغيير كلمة السر</button>
    </div>
    <p class="mt muted"><a href="#/login">رجوع</a></p></div>`;
  root.append(c);
  $('#go', c).addEventListener('click', async () => {
    try {
      const r = await API.post('/api/auth/forgot', { email: $('#em', c).value });
      showMsg(c, r.message || 'لو الإيميل مسجل، هيوصلك الكود', 'ok');
      $('#step2', c).style.display = '';
    } catch (e) { showMsg(c, e.message, 'err'); }
  });
  $('#go2', c).addEventListener('click', async () => {
    try {
      await API.post('/api/auth/reset', { token: $('#tk', c).value.trim(), password: $('#np', c).value });
      showMsg(c, 'اتغيرت، سجل دخولك', 'ok'); setTimeout(() => { location.hash = '#/login'; }, 900);
    } catch (e) { showMsg(c, e.message, 'err'); }
  });
}

/* ---------- home ---------- */
async function viewHome() {
  const c = el('div');
  const t = await ensureTree();
  let nEx = 0, nVid = 0, nLes = 0;
  for (const g of t) for (const s of g.subjects) for (const u of s.units) for (const l of u.lessons) { nLes++; nVid += l.videos.length; nEx += l.exams.length; }
  c.innerHTML = `<div class="card" style="text-align:center">
      <h1 style="margin:0">أهلًا ${esc(S.me.name.split(' ')[0])}</h1>
      <p class="muted">${esc(S.settings.hero_text || '')}</p>
      <div class="row" style="justify-content:center"><a class="btn" href="#/browse">ابدأ المذاكرة</a><a class="btn accent" href="#/plans">شوف الباقات</a></div></div>
    <div class="stat-grid mt"><div class="stat"><div class="n">${nLes}</div><div class="l">درس</div></div>
    <div class="stat"><div class="n">${nEx}</div><div class="l">اختبار</div></div>
    <div class="stat"><div class="n">${nVid}</div><div class="l">فيديو</div></div></div>`;
  try {
    const p = await API.get('/api/me/progress');
    c.insertAdjacentHTML('beforeend', `<div class="stat-grid mt">
      <div class="stat"><div class="n">${p.done}</div><div class="l">اختبار خلّصته</div></div>
      <div class="stat"><div class="n">${p.avg}%</div><div class="l">متوسط درجاتك</div></div>
      <div class="stat"><div class="n">${p.weekly}</div><div class="l">اختبار الأسبوع ده</div></div></div>`);
  } catch (e) { }
  layout('home', c);
}

/* ---------- browse ---------- */
async function ensureTree() { if (!S.tree) S.tree = (await API.get('/api/public/content')).tree; return S.tree; }
async function viewBrowse() {
  const t = await ensureTree();
  const c = el('div');
  if (!t.length) c.innerHTML = '<div class="card"><p class="muted">المحتوى بيتجهز، ارجع بعد شوية.</p></div>';
  for (const g of t) {
    const gc = el('div', { class: 'card' });
    gc.innerHTML = `<h2 style="margin-top:0">${esc(g.name)}</h2>`;
    for (const s of g.subjects) {
      const sc = el('div', { class: 'tree-item open' });
      sc.innerHTML = `<div class="head"><span class="arrow">‹</span><span>${esc(s.name)}</span></div><div class="kids"></div>`;
      const kids = $('.kids', sc);
      for (const u of s.units) {
        const uc = el('div', { class: 'tree-item open' });
        uc.innerHTML = `<div class="head"><span class="arrow">‹</span><span>${esc(u.name)}</span></div><div class="kids"></div>`;
        const uk = $('.kids', uc);
        for (const l of u.lessons) {
          const lc = el('div', { class: 'tree-item open' });
          lc.innerHTML = `<div class="head"><span class="arrow">‹</span><span>${esc(l.name)}</span></div><div class="kids"></div>`;
          const lk = $('.kids', lc);
          for (const v of l.videos) {
            lk.insertAdjacentHTML('beforeend', `<div class="row between" style="padding:7px 0;border-bottom:1px dashed var(--line)">
              <span style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle"><circle cx="12" cy="12" r="9"/><path d="M10 8l6 4-6 4z" fill="currentColor" stroke="none"/></svg> ${esc(v.title)}${v.teacher ? ` <span class="muted">(${esc(v.teacher)})</span>` : ''}</span>
              <a class="btn ghost small" href="${esc(v.url)}" target="_blank" rel="noopener">اتفرج</a></div>`);
          }
          for (const ex of l.exams) {
            const row = el('div', { class: 'row between', style: 'padding:7px 0;border-bottom:1px dashed var(--line)' });
            row.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle"><path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path d="M14 2v6h6"/></svg> ${esc(ex.title)} <span class="muted">${ex.qcount} سؤال${ex.duration_minutes ? ' · ' + ex.duration_minutes + ' دقيقة' : ''}</span></span>`;
            const b = ex.access
              ? el('button', { class: 'btn small' }, 'ابدأ')
              : el('a', { class: 'btn lock small', href: '#/plans' }, 'اشتراك');
            if (ex.access) b.addEventListener('click', () => { location.hash = '#/exam/' + ex.id; });
            row.append(b);
            lk.append(row);
          }
          if (!l.videos.length && !l.exams.length) lk.innerHTML = '<p class="muted">لسه مفيش محتوى هنا.</p>';
          $('.head', lc).addEventListener('click', () => lc.classList.toggle('open'));
          uk.append(lc);
        }
        $('.head', uc).addEventListener('click', () => uc.classList.toggle('open'));
        kids.append(uc);
      }
      $('.head', sc).addEventListener('click', () => sc.classList.toggle('open'));
      gc.append(sc);
    }
    c.append(gc);
  }
  layout('browse', c);
}

/* ---------- exam runner ---------- */
let EX = null;
async function viewExam(examId) {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('browse', c);
  let start;
  try { start = await API.post(`/api/exams/${examId}/start`); }
  catch (e) { c.innerHTML = `<div class="card"><p class="msg err">${esc(e.message)}</p><a class="btn ghost" href="#/browse">رجوع</a></div>`; return; }
  const st = await API.get(`/api/attempts/${start.attempt_id}`);
  if (st.status === 'submitted') { location.hash = '#/result/' + start.attempt_id; return; }
  EX = {
    attemptId: start.attempt_id, exam: st.exam, answers: st.answers || {},
    questions: st.questions.filter(q => q.type !== 'passage' || true),
    idx: 0, saveT: null, timerInt: null,
  };
  if (EX.exam.duration_minutes) {
    const started = new Date(String(st.started_at).replace(' ', 'T') + 'Z').getTime();
    EX.deadline = started + EX.exam.duration_minutes * 60000;
  }
  drawQuestion(c);
}
function drawQuestion(c) {
  const list = EX.questions.filter(q => q.type !== 'passage');
  const q = list[EX.idx];
  if (!q) return drawSubmit(c);
  const passage = EX.questions.find(p => p.type === 'passage' && p.id === q.parent_id);
  c.innerHTML = '';
  const head = el('div', { class: 'card' });
  head.innerHTML = `<div class="row between">
      <b>${esc(EX.exam.title)}</b>
      <span class="pill" id="timer">${EX.deadline ? '' : 'من غير مؤقت'}</span></div>
    <div class="qnav mt">${list.map((x, i) => `<button data-i="${i}" class="${i === EX.idx ? 'on' : ''} ${EX.answers[x.id] !== undefined ? 'done' : ''}">${i + 1}</button>`).join('')}</div>`;
  c.append(head);
  $$('.qnav button', head).forEach(b => b.addEventListener('click', () => { EX.idx = +b.dataset.i; drawQuestion(c); }));
  const body = el('div', { class: 'card' });
  if (passage) body.insertAdjacentHTML('beforeend', `<div class="passage" dir="auto">${esc(passage.passage || passage.text).replace(/\n/g, '<br>')}</div>`);
  body.insertAdjacentHTML('beforeend', `<p style="font-weight:700" dir="auto">${esc(q.text)}</p>`);
  for (const u of (q.image_urls || [])) body.insertAdjacentHTML('beforeend', `<img src="${esc(u)}" style="max-width:100%;border-radius:10px" alt="">`);
  const ansArea = el('div'); body.append(ansArea);
  const cur = EX.answers[q.id];
  if (q.type === 'mcq') {
    (q.meta.options || []).forEach((opt, i) => {
      const b = el('button', { class: 'opt' + (cur === i ? ' sel' : ''), dir: 'auto' }, esc(opt));
      b.addEventListener('click', () => { setAnswer(q.id, i); drawQuestion(c); });
      ansArea.append(b);
    });
  } else if (q.type === 'tf') {
    [[true, 'صح ✓'], [false, 'خطأ ✗']].forEach(([v, l]) => {
      const b = el('button', { class: 'opt' + (cur === v ? ' sel' : '') }, l);
      b.addEventListener('click', () => { setAnswer(q.id, v); drawQuestion(c); });
      ansArea.append(b);
    });
  } else if (q.type === 'complete' || q.type === 'short') {
    const i = el('input', { dir: 'auto', value: cur || '', placeholder: 'اكتب إجابتك هنا' });
    i.addEventListener('input', () => setAnswer(q.id, i.value));
    ansArea.append(i);
  } else if (q.type === 'match') {
    const opts = q.meta.options || [];
    (q.meta.pairs || []).forEach((p, i) => {
      const row = el('div', { class: 'row mb' });
      row.insertAdjacentHTML('beforeend', `<b dir="auto">${esc(p.a)}</b>`);
      const sel = el('select');
      sel.innerHTML = `<option value="">— اختار —</option>` + opts.map(o => `<option ${cur && cur[i] === o ? 'selected' : ''} dir="auto">${esc(o)}</option>`).join('');
      sel.addEventListener('change', () => { const a = { ...(EX.answers[q.id] || {}) }; a[i] = sel.value; setAnswer(q.id, a); });
      row.append(sel);
      ansArea.append(row);
    });
  } else if (q.type === 'order') {
    const picked = Array.isArray(cur) ? cur.slice() : [];
    const pool = el('div', { class: 'row wrap mb' });
    const chosen = el('div', { class: 'row wrap mb', style: 'min-height:44px;border:1.5px dashed var(--line);border-radius:10px;padding:6px' });
    const draw = () => {
      pool.innerHTML = ''; chosen.innerHTML = '';
      picked.forEach((w, i) => {
        const b = el('button', { class: 'pill', dir: 'auto' }, esc(w));
        b.addEventListener('click', () => { picked.splice(i, 1); setAnswer(q.id, picked.slice()); draw(); });
        chosen.append(b);
      });
      const remaining = (q.meta.words || []).slice();
      for (const w of picked) remaining.splice(remaining.indexOf(w), 1);
      remaining.forEach(w => {
        const b = el('button', { class: 'pill ghost', dir: 'auto' }, esc(w));
        b.addEventListener('click', () => { picked.push(w); setAnswer(q.id, picked.slice()); draw(); });
        pool.append(b);
      });
      chosen.insertAdjacentHTML('beforeend', picked.length ? '' : '<span class="muted">اضغط الكلمات بالترتيب الصح</span>');
    };
    draw();
    ansArea.append(chosen, pool);
  } else {
    ansArea.innerHTML = '<p class="muted">نوع سؤال غير مدعوم في العرض.</p>';
  }
  c.append(body);
  const nav = el('div', { class: 'row between card' });
  const prev = el('button', { class: 'btn ghost' }, '‹ اللي قبله');
  const next = el('button', { class: 'btn' }, EX.idx === list.length - 1 ? 'مراجعة وتسليم' : 'اللي بعده ›');
  prev.disabled = EX.idx === 0;
  prev.addEventListener('click', () => { EX.idx--; drawQuestion(c); });
  next.addEventListener('click', () => { EX.idx++; drawQuestion(c); });
  nav.append(prev, el('span', { class: 'muted' }, `${EX.idx + 1} / ${list.length}`), next);
  c.append(nav);
  if (EX.deadline) {
    clearInterval(EX.timerInt);
    const tick = () => {
      const left = EX.deadline - Date.now();
      const tEl = $('#timer', head);
      if (left <= 0) { clearInterval(EX.timerInt); doSubmit(c, true); return; }
      const m2 = Math.floor(left / 60000), s2 = Math.floor((left % 60000) / 1000);
      if (tEl) { tEl.textContent = `${m2}:${String(s2).padStart(2, '0')}`; tEl.className = 'pill' + (left < 60000 ? ' bad' : ' warn'); }
    };
    tick(); EX.timerInt = setInterval(tick, 1000);
  }
}
function setAnswer(qid, val) {
  EX.answers[qid] = val;
  clearTimeout(EX.saveT);
  EX.saveT = setTimeout(() => {
    API.put(`/api/attempts/${EX.attemptId}/answers`, { answers: EX.answers }).catch(() => { });
  }, 600);
}
function drawSubmit(c) {
  const list = EX.questions.filter(q => q.type !== 'passage');
  const unanswered = list.filter(q => EX.answers[q.id] === undefined || EX.answers[q.id] === '').length;
  c.innerHTML = `<div class="card" style="text-align:center"><h2>جاهز تسلّم؟</h2>
    <p class="muted">جاوبت على ${list.length - unanswered} من ${list.length} سؤال${unanswered ? ` — فاضل ${unanswered} من غير إجابة` : ''}.</p>
    <div class="row" style="justify-content:center">
      <button class="btn" id="fin">تسليم الاختبار</button>
      <button class="btn ghost" id="back">ارجع للأسئلة</button></div></div>`;
  $('#back', c).addEventListener('click', () => { EX.idx = 0; drawQuestion(c); });
  $('#fin', c).addEventListener('click', () => doSubmit(c, false));
}
async function doSubmit(c, auto) {
  clearInterval(EX.timerInt);
  clearTimeout(EX.saveT);
  if (!auto && !confirm('متأكد من التسليم؟ مش هتقدر تعدل بعدها.')) return;
  try {
    const r = await API.post(`/api/attempts/${EX.attemptId}/submit`, { answers: EX.answers });
    location.hash = '#/result/' + EX.attemptId;
  } catch (e) { showMsg(c, e.message, 'err'); }
}

/* ---------- result + review ---------- */
async function viewResult(attemptId) {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('browse', c);
  let st;
  try { st = await API.get(`/api/attempts/${attemptId}`); }
  catch (e) { c.innerHTML = `<div class="card"><p class="msg err">${esc(e.message)}</p></div>`; return; }
  if (st.status !== 'submitted') { location.hash = '#/exam/' + st.exam.id; return; }
  const pct = st.max_score ? Math.round((st.score / st.max_score) * 100) : 0;
  const passed = pct >= (st.exam.pass_percent || 50);
  c.innerHTML = `<div class="card" style="text-align:center">
    <h1 style="font-size:48px;margin:8px 0;color:${passed ? 'var(--ok)' : 'var(--bad)'}">${pct}%</h1>
    <h2 style="margin:0">${passed ? 'برافو عليك!' : 'محتاج تراجع تاني'}</h2>
    <p class="muted">${esc(st.exam.title)} — درجتك ${st.score} من ${st.max_score} (النجاح من ${st.exam.pass_percent || 50}%)</p>
    <div class="row" style="justify-content:center" id="acts"></div></div>`;
  const acts = $('#acts', c);
  if (st.exam.show_answers) {
    const rv = el('button', { class: 'btn' }, 'شوف الإجابات');
    rv.addEventListener('click', () => viewReview(attemptId));
    acts.append(rv);
  }
  acts.append(el('a', { class: 'btn ghost', href: '#/browse' }, 'ارجع للمحتوى'));
  if (passed && st.exam.cert_enabled) acts.append(el('a', { class: 'btn accent', href: '#/certs' }, 'شهادتك'));
}
async function viewReview(attemptId) {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('browse', c);
  const rev = await API.get(`/api/attempts/${attemptId}/review`).catch(e => null);
  if (!rev) { c.innerHTML = '<div class="card"><p class="msg err">عرض الإجابات غير متاح.</p></div>'; return; }
  c.innerHTML = `<div class="card"><h2>مراجعة الإجابات</h2><a class="btn ghost small" href="#/result/${attemptId}">‹ رجوع للنتيجة</a></div>`;
  const passages = {};
  for (const q of rev.questions) if (q.type === 'passage') passages[q.id] = q;
  let n = 0;
  for (const q of rev.questions) {
    if (q.type === 'passage') continue;
    n++;
    const mine = rev.answers[q.id];
    const ok = rev.detail[q.id];
    const card = el('div', { class: 'card' });
    const psg = q.parent_id && passages[q.parent_id];
    let correctTxt = '';
    const m = q.meta || {};
    if (q.type === 'mcq') correctTxt = (m.options || [])[m.correct] || '';
    else if (q.type === 'tf') correctTxt = m.correct ? 'صح' : 'خطأ';
    else if (q.type === 'complete' || q.type === 'short') correctTxt = (m.answers || []).join(' / ');
    else if (q.type === 'match') correctTxt = (m.pairs || []).map(p => `${p.a} ← ${p.b}`).join(' ، ');
    else if (q.type === 'order') correctTxt = (m.words || []).join(' ');
    let mineTxt = '';
    if (q.type === 'mcq') mineTxt = typeof mine === 'number' ? (m.options || [])[mine] : '—';
    else if (q.type === 'tf') mineTxt = mine === true ? 'صح' : mine === false ? 'خطأ' : '—';
    else if (q.type === 'match') mineTxt = mine ? Object.entries(mine).map(([i, v]) => `${(m.pairs || [])[i] ? (m.pairs || [])[i].a : i} ← ${v}`).join(' ، ') : '—';
    else if (q.type === 'order') mineTxt = Array.isArray(mine) ? mine.join(' ') : '—';
    else mineTxt = mine || '—';
    card.innerHTML = `${psg ? `<div class="passage" dir="auto">${esc(psg.passage || psg.text).replace(/\n/g, '<br>')}</div>` : ''}
      <p style="font-weight:700" dir="auto">${n}. ${esc(q.text)} <span class="muted">(${q.marks} درجة)</span></p>
      <p>إجابتك: <b dir="auto" style="color:${ok ? 'var(--ok)' : 'var(--bad)'}">${esc(mineTxt) || '—'}</b> ${ok ? '<span style="color:var(--ok)">✓</span>' : '<span style="color:var(--bad)">✗</span>'}</p>
      ${ok ? '' : `<p>الإجابة الصح: <b dir="auto" style="color:var(--ok)">${esc(correctTxt)}</b></p>`}
      ${q.explanation ? `<div class="msg info" dir="auto"><b>الشرح:</b> ${esc(q.explanation)}</div>` : ''}`;
    c.append(card);
  }
}

/* ---------- plans ---------- */
async function viewPlans() {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('plans', c);
  const [{ plans }, settings] = await Promise.all([API.get('/api/plans'), Promise.resolve(S.settings)]);
  const methods = JSON.parse(settings.payment_methods || '[]');
  c.innerHTML = '';
  if (!plans.length) c.innerHTML = '<div class="card"><p class="muted">الباقات بتتجهز.</p></div>';
  const grid = el('div', { class: 'grid c2' });
  for (const p of plans) {
    const card = el('div', { class: 'card' });
    card.innerHTML = `<h3 style="margin-top:0">${esc(p.name)}</h3>
      <p style="font-size:26px;font-weight:800;color:var(--p);margin:4px 0">${p.price_egp} جنيه <span class="muted" style="font-size:13px;font-weight:400">/ ${p.duration_days} يوم</span></p>
      <p class="muted">${esc(p.description)}</p>`;
    if (p.pending) card.insertAdjacentHTML('beforeend', '<div class="msg info">عندك طلب للباقة دي مستني المراجعة.</div>');
    else {
      const b = el('button', { class: 'btn', style: 'width:100%' }, 'اطلب الاشتراك');
      b.addEventListener('click', () => requestForm(p, methods, settings));
      card.append(b);
    }
    grid.append(card);
  }
  c.append(grid);
}
function requestForm(p, methods, settings) {
  const m = modal(`<h3>طلب اشتراك: ${esc(p.name)}</h3>
    <p class="muted">السعر: <b>${p.price_egp} جنيه</b> لمدة ${p.duration_days} يوم.</p>
    ${methods.length ? `<div class="msg info">${methods.map(mm => `${esc(mm.label || '')}: <b dir="ltr">${esc(mm.number || '')}</b> ${esc(mm.holder || '')}`).join('<br>')}${settings.payment_instructions ? '<br>' + esc(settings.payment_instructions) : ''}</div>` : ''}
    <div class="field"><label>دفعت بإيه؟</label><select id="mtd"><option value="">اختار وسيلة الدفع</option>${methods.map(mm => `<option>${esc(mm.label || '')}</option>`).join('')}<option>أخرى</option></select></div>
    <div class="field"><label>رقم العملية / التحويل</label><input id="txn" dir="ltr"></div>
    <div class="field"><label>رقم الواتساب بتاعك (عشان نأكد معاك)</label><input id="wa" dir="ltr" inputmode="tel"></div>
    <div class="field"><label>ملاحظات (اختياري)</label><input id="nt"></div>
    <button class="btn" id="send" style="width:100%">إرسال الطلب</button>`);
  $('#send', m).addEventListener('click', async () => {
    try {
      const r = await API.post('/api/requests', { plan_id: p.id, method: $('#mtd', m).value, txn_ref: $('#txn', m).value, whatsapp: $('#wa', m).value, notes: $('#nt', m).value });
      m.innerHTML = `<h3>طلبك اتسجل ✓</h3>
        <p>كود الطلب: <b dir="ltr">${esc(r.code)}</b></p>
        <p class="muted">ابعت إيصال الدفع على الواتساب مع كود الطلب، وأول ما نتأكد هنفعل اشتراكك ويوصلك إشعار.</p>
        ${r.whatsapp_url ? `<a class="btn line" style="width:100%" href="${esc(r.whatsapp_url)}" target="_blank" rel="noopener">ابعت الإيصال على الواتساب</a>` : ''}
        <button class="btn ghost mt" style="width:100%" onclick="this.closest('.modal-back').remove()">تمام</button>`;
    } catch (e) { showMsg(m, e.message, 'err'); }
  });
}

/* ---------- my subscriptions ---------- */
async function viewSubs() {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('subs', c);
  const { subscriptions, requests } = await API.get('/api/me/subscriptions');
  c.innerHTML = '<div class="card"><h2>اشتراكاتي</h2></div>';
  if (!subscriptions.length && !requests.length) c.insertAdjacentHTML('beforeend', '<div class="card"><p class="muted">لسه ماعملتش اشتراك. <a href="#/plans">شوف الباقات</a></p></div>');
  for (const s of subscriptions) {
    const active = s.status === 'active';
    c.insertAdjacentHTML('beforeend', `<div class="card"><div class="row between">
      <b>${esc(s.plan_name)}</b><span class="pill ${active ? 'ok' : 'bad'}">${active ? 'شغال' : s.status === 'expired' ? 'انتهى' : 'موقوف'}</span></div>
      <p class="muted">من ${fmtDate(s.starts_at)} لحد ${fmtDate(s.ends_at)}</p></div>`);
  }
  for (const r of requests) {
    const stMap = { pending: ['warn', 'مستني المراجعة'], needs_fix: ['warn', 'محتاج تعديل'], approved: ['ok', 'اتقبل'], rejected: ['bad', 'اترفض'] };
    const [cls, lbl] = stMap[r.status] || ['warn', r.status];
    c.insertAdjacentHTML('beforeend', `<div class="card"><div class="row between">
      <b>طلب ${esc(r.code)} — ${esc(r.plan_name)}</b><span class="pill ${cls}">${lbl}</span></div>
      <p class="muted">${r.amount} جنيه · ${fmtDate(r.created_at)}</p>
      ${r.admin_note ? `<div class="msg info">رد الإدارة: ${esc(r.admin_note)}</div>` : ''}</div>`);
  }
}

/* ---------- progress ---------- */
async function viewProgress() {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('progress', c);
  const p = await API.get('/api/me/progress');
  c.innerHTML = `<div class="stat-grid">
    <div class="stat"><div class="n">${p.done}</div><div class="l">اختبار مكتمل</div></div>
    <div class="stat"><div class="n">${p.avg}%</div><div class="l">متوسط الدرجات</div></div>
    <div class="stat"><div class="n">${p.weekly}</div><div class="l">هالأسبوع</div></div>
    <div class="stat"><div class="n">${p.certs}</div><div class="l">شهادة</div></div></div>
    ${p.weak.length ? `<div class="card mt"><h3>دروس محتاجة مراجعة (أقل من ٦٠٪)</h3>${p.weak.map(w => `<p>! ${esc(w.title)} — ${Math.round(w.percent)}%</p>`).join('')}</div>` : ''}
    <div class="card mt"><h3>آخر محاولاتك</h3>
      ${p.attempts.length ? `<div class="tblwrap"><table class="data"><tr><th>الاختبار</th><th>الدرجة</th><th>التاريخ</th><th></th></tr>
      ${p.attempts.map(a => `<tr><td>${esc(a.title)}</td><td>${a.score}/${a.max_score}</td><td>${fmtDate(a.submitted_at)}</td>
        <td><a class="btn ghost small" href="#/result/${a.id}">التفاصيل</a></td></tr>`).join('')}</table></div>`
      : '<p class="muted">لسه ماخلّصتش اختبارات. <a href="#/browse">ابدأ دلوقتي</a></p>'}</div>`;
}

/* ---------- schedule ---------- */
async function viewSchedule() {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('schedule', c);
  const draw = async () => {
    const { tasks } = await API.get('/api/schedule');
    c.innerHTML = `<div class="card"><div class="row between"><h2>جدول المذاكرة</h2>
      <div class="row"><button class="btn small" id="add">+ مهمة</button><button class="btn accent small" id="auto">اعملي جدول تلقائي</button></div></div>
      <div id="list"></div></div>`;
    const list = $('#list', c);
    if (!tasks.length) list.innerHTML = '<p class="muted">مفيش مهام. ضيف بنفسك أو اعمل جدول تلقائي من الدروس اللي محتاجة مراجعة.</p>';
    const byDate = {};
    for (const t of tasks) (byDate[t.date] = byDate[t.date] || []).push(t);
    for (const d of Object.keys(byDate).sort()) {
      list.insertAdjacentHTML('beforeend', `<h4 class="mt mb">${esc(d)}</h4>`);
      for (const t of byDate[d]) {
        const row = el('div', { class: 'row between', style: 'padding:8px 0;border-bottom:1px dashed var(--line)' });
        row.innerHTML = `<label class="row" style="gap:8px;cursor:pointer">
          <input type="checkbox" ${t.done ? 'checked' : ''}>
          <span style="${t.done ? 'text-decoration:line-through;opacity:.6' : ''}">${esc(t.subject_name)}${t.lesson_name ? ' — ' + esc(t.lesson_name) : ''}
          <span class="muted">${esc(t.start_time || '')}${t.end_time ? ' - ' + esc(t.end_time) : ''}</span></span></label>`;
        const del = el('button', { class: 'btn danger small' }, 'حذف');
        $('input', row).addEventListener('change', async (e) => { await API.patch('/api/schedule/' + t.id, { done: e.target.checked }); draw(); });
        del.addEventListener('click', async () => { if (confirm('تحذف المهمة؟')) { await API.del('/api/schedule/' + t.id); draw(); } });
        row.append(del);
        list.append(row);
      }
    }
    $('#add', c).addEventListener('click', () => {
      const m = modal(`<h3>مهمة مذاكرة</h3>
        <div class="field"><label>المادة</label><input id="s"></div>
        <div class="field"><label>الدرس</label><input id="l"></div>
        <div class="row"><div class="field"><label>اليوم</label><input type="date" id="d"></div>
        <div class="field"><label>من</label><input type="time" id="f"></div>
        <div class="field"><label>لحد</label><input type="time" id="t"></div></div>
        <div class="field"><label>ملاحظات</label><input id="n"></div>
        <button class="btn" id="save" style="width:100%">حفظ</button>`);
      $('#save', m).addEventListener('click', async () => {
        await API.post('/api/schedule', { subject_name: $('#s', m).value, lesson_name: $('#l', m).value, date: $('#d', m).value, start_time: $('#f', m).value, end_time: $('#t', m).value, notes: $('#n', m).value });
        m.close(); draw();
      });
    });
    $('#auto', c).addEventListener('click', async () => {
      const t = await ensureTree();
      const prog = await API.get('/api/me/progress').catch(() => ({ weak: [] }));
      const all = [];
      for (const g of t) for (const s of g.subjects) for (const u of s.units) for (const l of u.lessons)
        if (l.exams.length || l.videos.length) all.push({ subject_name: s.name, lesson_name: l.name, lesson_id: l.id });
      if (!all.length) return showMsg(c, 'مفيش دروس متاحة لسه', 'err');
      const weakIds = new Set(prog.weak.map(w => w.lesson_id));
      all.sort((a, b) => (weakIds.has(b.lesson_id) ? 1 : 0) - (weakIds.has(a.lesson_id) ? 1 : 0));
      const items = [];
      const startD = new Date();
      for (let i = 0; i < Math.min(all.length, 14); i++) {
        const d = new Date(startD.getTime() + Math.floor(i / 2) * 86400e3);
        items.push({ subject_name: all[i].subject_name, lesson_name: all[i].lesson_name, date: d.toISOString().slice(0, 10), start_time: i % 2 ? '19:00' : '17:00', end_time: i % 2 ? '20:00' : '18:00', notes: weakIds.has(all[i].lesson_id) ? 'مراجعة (درجتك فيه قليلة)' : '' });
      }
      await API.post('/api/schedule', { auto: items });
      showMsg(c, 'اتعمل جدول لأسبوع، الدروس اللي محتاجة مراجعة في الأول.', 'ok');
      draw();
    });
  };
  await draw();
}

/* ---------- certificates ---------- */
async function viewCerts() {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('certs', c);
  const { certificates } = await API.get('/api/me/certificates');
  c.innerHTML = '<div class="card"><h2>شهاداتي</h2></div>';
  if (!certificates.length) c.insertAdjacentHTML('beforeend', '<div class="card"><p class="muted">لسه مفيش شهادات. اجتز اختبار فيه شهادة وهتلاقيها هنا.</p></div>');
  for (const ct of certificates) {
    const card = el('div', { class: 'card' });
    card.innerHTML = `<div class="row between"><b style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle"><circle cx="12" cy="9" r="6"/><path d="M9 14l-2 7 5-3 5 3-2-7"/></svg> ${esc(ct.exam_title)}</b><span class="pill ok">${ct.percent}%</span></div>
      <p class="muted">كود الشهادة: <b dir="ltr">${esc(ct.serial)}</b> · ${fmtDate(ct.issued_at)}</p>
      <div class="row"><button class="btn small" data-dl>تحميل PDF</button>
      <a class="btn ghost small" href="/verify?serial=${encodeURIComponent(ct.serial)}" target="_blank" rel="noopener">رابط التحقق</a></div>`;
    $('[data-dl]', card).addEventListener('click', () => downloadCert(ct));
    c.append(card);
  }
}
const libCache = {};
function loadLib(src) {
  if (!libCache[src]) libCache[src] = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('تعذر تحميل ' + src));
    document.head.append(s);
  });
  return libCache[src];
}
async function downloadCert(ct) {
  await Promise.all([loadLib('/qrcode.min.js'), loadLib('/jspdf.umd.min.js')]);
  const cv = document.createElement('canvas');
  cv.width = 1123; cv.height = 794;
  const x = cv.getContext('2d');
  const grad = x.createLinearGradient(0, 0, 1123, 794);
  grad.addColorStop(0, '#6d28d9'); grad.addColorStop(1, '#a78bfa');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 1123, 794);
  x.strokeStyle = '#6d28d9'; x.lineWidth = 10; x.strokeRect(30, 30, 1063, 734);
  x.strokeStyle = '#a78bfa'; x.lineWidth = 3; x.strokeRect(48, 48, 1027, 698);
  x.fillStyle = grad; x.fillRect(48, 48, 1027, 90);
  x.fillStyle = '#fff'; x.font = 'bold 44px Cairo, sans-serif'; x.textAlign = 'center';
  x.fillText(S.settings.site_name || 'طلابي', 561, 105);
  x.fillStyle = '#333'; x.font = 'bold 38px Cairo, sans-serif';
  x.fillText('شهادة اجتياز', 561, 240);
  x.font = '24px Cairo, sans-serif'; x.fillText('تشهد إدارة المنصة بأن الطالب/ة', 561, 300);
  x.fillStyle = '#6d28d9'; x.font = 'bold 40px Cairo, sans-serif'; x.fillText(ct.student_name, 561, 360);
  x.fillStyle = '#333'; x.font = '24px Cairo, sans-serif';
  x.fillText('قد اجتاز بنجاح اختبار', 561, 415);
  x.font = 'bold 30px Cairo, sans-serif'; x.fillText('«' + ct.exam_title + '»', 561, 465);
  x.fillText(`بنسبة ${ct.percent}% — بتاريخ ${fmtDate(ct.issued_at)}`, 561, 515);
  x.font = '18px Cairo, sans-serif'; x.fillStyle = '#666';
  x.fillText('كود التحقق: ' + ct.serial, 561, 640);
  const qrBox = document.createElement('div');
  new QRCode(qrBox, { text: location.origin + '/verify?serial=' + ct.serial, width: 110, height: 110 });
  const qrImg = qrBox.querySelector('img') || qrBox.querySelector('canvas');
  const draw = () => {
    if (qrImg.tagName === 'IMG') x.drawImage(qrImg, 900, 590, 110, 110);
    else x.drawImage(qrImg, 900, 590, 110, 110);
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [1123, 794] });
    pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 1123, 794);
    pdf.save('certificate-' + ct.serial + '.pdf');
  };
  if (qrImg.tagName === 'IMG' && !qrImg.complete) qrImg.onload = draw; else draw();
}

/* ---------- teachers / notifications / profile ---------- */
async function viewTeachers() {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('teachers', c);
  const { teachers } = await API.get('/api/teachers');
  c.innerHTML = '<div class="card"><h2>المدرسين</h2></div>';
  if (!teachers.length) c.insertAdjacentHTML('beforeend', '<div class="card"><p class="muted">لسه مفيش مدرسين متسجلين.</p></div>');
  const grid = el('div', { class: 'grid c2' });
  for (const t of teachers) {
    grid.insertAdjacentHTML('beforeend', `<div class="card">
      ${t.photo_url ? `<img src="${esc(t.photo_url)}" style="width:72px;height:72px;border-radius:50%;object-fit:cover" alt="">` : ''}
      <h3>${esc(t.name)}</h3>
      <p class="muted">${esc(t.subject_name || '')}${t.grade_name ? ' — ' + esc(t.grade_name) : ''}</p>
      <p>${esc(t.bio)}</p>
      ${t.whatsapp ? `<a class="btn line small" href="${waLink(t.whatsapp, 'السلام عليكم، عندي سؤال في ' + (t.subject_name || 'المادة'))}" target="_blank" rel="noopener">تواصل واتساب</a>` : ''}</div>`);
  }
  c.append(grid);
}
async function viewNotifs() {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('home', c);
  const { notifications } = await API.get('/api/notifications');
  c.innerHTML = '<div class="card"><h2>الإشعارات</h2></div>';
  if (!notifications.length) c.insertAdjacentHTML('beforeend', '<div class="card"><p class="muted">مفيش إشعارات.</p></div>');
  for (const n of notifications) {
    c.insertAdjacentHTML('beforeend', `<div class="card" style="${n.read_at ? '' : 'border-right:4px solid var(--p)'}">
      <b>${esc(n.title)}</b><p class="muted" style="margin:4px 0">${esc(n.body)}</p>
      <p class="muted" style="font-size:12px">${fmtDate(n.created_at)}</p></div>`);
  }
  await API.post('/api/notifications');
  S.unread = 0;
}
async function viewProfile() {
  const c = el('div'); c.innerHTML = '<p class="muted">بيحمّل…</p>';
  layout('home', c);
  const [{ user }, { grades }] = await Promise.all([API.get('/api/me'), API.get('/api/public/grades')]);
  c.innerHTML = `<div class="card"><h2>بياناتي</h2>
    <div class="field"><label>الاسم</label><input id="nm" value="${esc(user.name)}"></div>
    <div class="field"><label>الإيميل</label><input value="${esc(user.email)}" disabled dir="ltr"></div>
    <div class="field"><label>رقم الهاتف</label><input id="ph" value="${esc(user.phone)}" dir="ltr"></div>
    <div class="field"><label>الصف</label><select id="gr">${grades.map(g => `<option value="${g.id}" ${g.id === user.grade_id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></div>
    <button class="btn" id="save" style="width:100%">حفظ</button></div>
    <div class="card"><h3>تغيير كلمة السر</h3>
    <div class="field"><label>كلمة السر الحالية</label><input type="password" id="op"></div>
    <div class="field"><label>الجديدة (٨ أحرف على الأقل)</label><input type="password" id="np"></div>
    <button class="btn" id="chpw" style="width:100%">تغيير</button></div>
    <button class="btn danger" id="out" style="width:100%">تسجيل الخروج</button>`;
  $('#save', c).addEventListener('click', async () => {
    try { await API.patch('/api/me', { name: $('#nm', c).value, phone: $('#ph', c).value, grade_id: $('#gr', c).value || null }); S.me = null; showMsg(c, 'اتحفظت البيانات', 'ok'); }
    catch (e) { showMsg(c, e.message, 'err'); }
  });
  $('#chpw', c).addEventListener('click', async () => {
    try { await API.post('/api/me/password', { old_password: $('#op', c).value, new_password: $('#np', c).value }); showMsg(c, 'كلمة السر اتغيرت', 'ok'); }
    catch (e) { showMsg(c, e.message, 'err'); }
  });
  $('#out', c).addEventListener('click', async () => { await API.post('/api/logout'); location.reload(); });
}

/* ---------- router + boot ---------- */
const ROUTES = { home: viewHome, browse: viewBrowse, plans: viewPlans, subs: viewSubs, progress: viewProgress, schedule: viewSchedule, certs: viewCerts, teachers: viewTeachers, notifications: viewNotifs, profile: viewProfile, exam: viewExam, result: viewResult };
function route() {
  const h = location.hash.replace(/^#\//, '') || 'home';
  const [name, arg] = h.split('/');
  if (!S.me) {
    if (name === 'signup') return viewSignup();
    if (name === 'forgot') return viewForgot();
    return viewLogin();
  }
  (ROUTES[name] || viewHome)(arg);
}
window.addEventListener('hashchange', route);
async function boot() {
  S.settings = await loadPublicSettings();
  try {
    S.me = (await API.get('/api/me')).user;
    try { S.unread = (await API.get('/api/notifications')).unread; } catch (e) { }
  } catch (e) { S.me = null; }
  route();
}
boot();
