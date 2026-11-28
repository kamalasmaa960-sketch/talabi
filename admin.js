/*admin.js
/* Talabi admin panel — hash-router SPA (canonical API) */
let A = { settings: null, me: null };
const root = document.getElementById('root');

function alayout(active, content) {
  root.innerHTML = '';
  const bar = el('header', { class: 'topbar' });
  bar.innerHTML = `<a class="brand" href="#/dash">${brandHtml(A.settings, ' — الكونترول')}</a><div class="spacer"></div>
    <button class="btn ghost small" id="logout">خروج</button>`;
  root.append(bar);
  const tabs = el('nav', { class: 'tabs wrap', style: 'padding-bottom:0' });
  const T = [['dash', 'الرئيسية'], ['requests', 'طلبات الاشتراك'], ['students', 'الطلاب'], ['content', 'المحتوى'], ['exams', 'الاختبارات'], ['plans', 'الباقات'], ['teachers', 'المدرسين'], ['settings', 'الإعدادات'], ['audit', 'السجل']];
  for (const [k, label] of T) tabs.append(el('a', { href: '#/' + k, class: k === active ? 'on' : '' }, esc(label)));
  root.append(tabs);
  const main = el('main', { class: 'wrap fadein' });
  main.append(content);
  root.append(main);
  $('#logout', bar).addEventListener('click', async () => { await API.post('/api/admin/logout'); location.hash = '#/login'; location.reload(); });
  window.scrollTo(0, 0);
}
function amodal(inner) {
  const back = el('div', { class: 'modal-back' });
  const m = el('div', { class: 'modal' }); m.innerHTML = inner;
  back.append(m);
  back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
  document.body.append(back);
  m.close = () => back.remove();
  return m;
}

/* ---------- login / setup ---------- */
function viewALogin() {
  root.innerHTML = '';
  const c = el('div', { class: 'wrap fadein', style: 'max-width:420px;padding-top:60px' });
  c.innerHTML = `<div class="card"><h2>لوحة التحكم</h2>
    <div class="field"><label>الإيميل</label><input type="email" id="em" dir="ltr"></div>
    <div class="field"><label>كلمة السر</label><input type="password" id="pw"></div>
    <button class="btn" id="go" style="width:100%">دخول</button>
    <p class="mt muted"><a href="#/setup">أول مرة؟ اعمل حساب الإدارة</a></p></div>`;
  root.append(c);
  $('#go', c).addEventListener('click', async () => {
    try { await API.post('/api/admin-auth/login', { email: $('#em', c).value, password: $('#pw', c).value }); location.hash = '#/dash'; bootA(); }
    catch (e) { showMsg(c, e.message, 'err'); }
  });
}
function viewASetup() {
  root.innerHTML = '';
  const c = el('div', { class: 'wrap fadein', style: 'max-width:420px;padding-top:60px' });
  c.innerHTML = `<div class="card"><h2>إعداد أول مسؤول</h2>
    <p class="muted mb">الصفحة دي بتشتغل مرة واحدة بس، لما ميكونش فيه أي مسؤول متسجل.</p>
    <div class="field"><label>الاسم</label><input id="nm"></div>
    <div class="field"><label>الإيميل</label><input type="email" id="em" dir="ltr"></div>
    <div class="field"><label>كلمة السر (١٠ أحرف على الأقل)</label><input type="password" id="pw"></div>
    <button class="btn" id="go" style="width:100%">إنشاء</button></div>`;
  root.append(c);
  $('#go', c).addEventListener('click', async () => {
    try {
      await API.post('/api/admin-auth/setup', { name: $('#nm', c).value, email: $('#em', c).value, password: $('#pw', c).value });
      showMsg(c, 'اتعمل، سجل دخولك', 'ok'); setTimeout(() => { location.hash = '#/login'; viewALogin(); }, 900);
    } catch (e) { showMsg(c, e.message, 'err'); }
  });
}

/* ---------- dashboard ---------- */
async function viewDash() {
  const c = el('div');
  c.innerHTML = '<p class="muted">بيحمّل…</p>';
  alayout('dash', c);
  const [st, rev, notif] = await Promise.all([API.get('/api/admin/stats'), API.get('/api/admin/revenue'), API.get('/api/admin/notifications')]);
  c.innerHTML = `<div class="stat-grid">
    <div class="stat"><div class="n">${st.students}</div><div class="l">طالب</div></div>
    <div class="stat"><div class="n">${st.pending}</div><div class="l">طلب مستني</div></div>
    <div class="stat"><div class="n">${st.activeSubs}</div><div class="l">اشتراك شغال</div></div>
    <div class="stat"><div class="n">${st.examsPub}</div><div class="l">اختبار منشور</div></div>
    <div class="stat"><div class="n">${st.revenue}</div><div class="l">إجمالي الإيرادات (ج)</div></div>
    <div class="stat"><div class="n">${st.revenueMonth}</div><div class="l">إيراد الشهر ده (ج)</div></div></div>
    <div class="grid c2 mt">
    <div class="card"><h3>الإيرادات حسب الشهر</h3><div class="tblwrap"><table class="data"><tr><th>الشهر</th><th>عدد</th><th>إجمالي</th></tr>
      ${rev.byMonth.map(r => `<tr><td dir="ltr">${esc(r.m)}</td><td>${r.n}</td><td>${r.total} ج</td></tr>`).join('') || '<tr><td colspan=3 class="muted">مفيش لسه</td></tr>'}</table></div>
      <p class="mt muted">معلق: ${rev.pending.n} طلب (${rev.pending.total} ج) — مرفوض: ${rev.rejected}</p></div>
    <div class="card"><h3>الإيرادات حسب الباقة</h3><div class="tblwrap"><table class="data"><tr><th>الباقة</th><th>عدد</th><th>إجمالي</th></tr>
      ${rev.byPlan.map(r => `<tr><td>${esc(r.name)}</td><td>${r.n}</td><td>${r.total} ج</td></tr>`).join('') || '<tr><td colspan=3 class="muted">مفيش لسه</td></tr>'}</table></div></div></div>
    <div class="card mt"><h3>آخر الإشعارات ${notif.unread ? `<span class="pill warn">${notif.unread} جديد</span>` : ''}</h3>
      ${notif.notifications.slice(0, 8).map(n => `<div class="notif"><div><div class="t">${esc(n.title)}</div><div class="b">${esc(n.body)}</div></div></div>`).join('') || '<p class="muted">مفيش</p>'}</div>`;
  await API.post('/api/admin/notifications');
}

/* ---------- requests ---------- */
async function viewRequests(status) {
  status = status || 'pending';
  const c = el('div');
  c.innerHTML = `<div class="card"><div class="row between"><h2>طلبات الاشتراك</h2>
    <div class="row">${[['pending', 'مستنية'], ['approved', 'مقبولة'], ['rejected', 'مرفوضة'], ['all', 'الكل']].map(([s, l]) => `<a class="pill" style="cursor:pointer;${s === status ? 'background:var(--p);color:#fff' : ''}" href="#/requests/${s}">${l}</a>`).join('')}</div></div></div>
    <div id="d"><p class="muted">بيحمّل…</p></div>`;
  alayout('requests', c);
  const { requests } = await API.get('/api/admin/requests?status=' + status);
  const box = $('#d', c); box.innerHTML = '';
  if (!requests.length) box.innerHTML = '<div class="card"><p class="muted">مفيش طلبات هنا.</p></div>';
  for (const r of requests) {
    const stMap = { pending: ['warn', 'مستني'], approved: ['ok', 'مقبول'], rejected: ['bad', 'مرفوض'], needs_fix: ['warn', 'محتاج تعديل'] };
    const [cls, lbl] = stMap[r.status] || ['warn', r.status];
    const card = el('div', { class: 'card' });
    card.innerHTML = `<div class="row between"><b>${esc(r.name)} — ${esc(r.plan_name)}</b><span class="pill ${cls}">${lbl}</span></div>
      <p class="muted">كود: <b dir="ltr">${esc(r.code)}</b> · المبلغ: ${r.amount} ج · ${esc(r.method || '—')} · رقم العملية: <b dir="ltr">${esc(r.txn_ref || '—')}</b></p>
      <p class="muted">هاتف: <b dir="ltr">${esc(r.phone)}</b> · واتساب: <b dir="ltr">${esc(r.whatsapp || '—')}</b> · ${esc(r.grade_name || '')} · ${fmtDate(r.created_at)}</p>
      ${r.notes ? `<p class="muted">ملاحظات الطالب: ${esc(r.notes)}</p>` : ''}
      ${r.admin_note ? `<p class="msg info">ملاحظتك: ${esc(r.admin_note)}</p>` : ''}
      <div class="row mt acts"></div>`;
    const acts = $('.acts', card);
    if (r.status === 'pending' || r.status === 'needs_fix') {
      const ap = el('button', { class: 'btn ok small' }, 'موافقة وتفعيل');
      const fx = el('button', { class: 'btn ghost small' }, 'اطلب تعديل');
      const rj = el('button', { class: 'btn danger small' }, 'رفض');
      ap.addEventListener('click', () => decide(r.id, 'approve', 'هيتفعل الاشتراك فورًا. متأكد؟'));
      fx.addEventListener('click', () => decide(r.id, 'needs_fix', null));
      rj.addEventListener('click', () => decide(r.id, 'reject', 'متأكد من الرفض؟'));
      acts.append(ap, fx, rj);
    }
    box.append(card);
  }
}
function decide(id, action, confirmTxt) {
  const m = amodal(`<h3>ملاحظة للطالب (اختياري)</h3>
    <div class="field"><input id="note"></div>
    <button class="btn ${action === 'reject' ? 'danger' : 'ok'}" id="ok" style="width:100%">تأكيد</button>`);
  $('#ok', m).addEventListener('click', async () => {
    if (confirmTxt && !confirm(confirmTxt)) return;
    await API.post(`/api/admin/requests/${id}/${action}`, { note: $('#note', m).value });
    m.close(); routeA();
  });
}

/* ---------- students ---------- */
async function viewStudents() {
  const c = el('div');
  c.innerHTML = `<div class="card"><div class="row between"><h2>الطلاب</h2>
    <div class="row"><input id="q" placeholder="بحث بالاسم أو الإيميل أو الهاتف" style="padding:10px;border:1.5px solid var(--line);border-radius:10px"><button class="btn small" id="s">بحث</button></div></div></div>
    <div id="d"><p class="muted">بيحمّل…</p></div>`;
  alayout('students', c);
  const draw = async (q) => {
    const { students } = await API.get('/api/admin/students' + (q ? '?q=' + encodeURIComponent(q) : ''));
    const box = $('#d', c); box.innerHTML = '';
    const wrap = el('div', { class: 'tblwrap' });
    wrap.innerHTML = `<table class="data"><tr><th>#</th><th>الاسم</th><th>الإيميل</th><th>الهاتف</th><th>الصف</th><th>الحالة</th><th></th></tr>
      ${students.map(u => `<tr><td>${u.id}</td><td>${esc(u.name)}</td><td dir="ltr">${esc(u.email)}</td><td dir="ltr">${esc(u.phone)}</td>
        <td>${esc(u.grade_name || '—')}</td><td><span class="pill ${u.status === 'active' ? 'ok' : 'bad'}">${u.status === 'active' ? 'نشط' : 'موقوف'}</span></td>
        <td><button class="btn ghost small" data-id="${u.id}">إدارة</button></td></tr>`).join('')}</table>`;
    box.append(wrap);
    $$('button[data-id]', wrap).forEach(b => b.addEventListener('click', () => studentDetail(b.dataset.id)));
  };
  await draw();
  $('#s', c).addEventListener('click', () => draw($('#q', c).value));
}
async function studentDetail(id) {
  const d = await API.get(`/api/admin/students/${id}/detail`);
  const m = amodal(`<h3>طالب #${id}</h3>
    <h4 class="mb">الاشتراكات</h4>
    ${(d.subscriptions || []).map(s => `<p class="muted">${esc(s.plan_name)} — لحد ${fmtDate(s.ends_at)} — ${s.status}</p>`).join('') || '<p class="muted">مفيش</p>'}
    <h4 class="mt mb">آخر الاختبارات</h4>
    ${(d.attempts || []).map(a => `<p class="muted">${esc(a.title)}: ${a.score}/${a.max_score} — ${fmtDate(a.submitted_at)}</p>`).join('') || '<p class="muted">مفيش</p>'}
    <div class="row mt">
      <button class="btn ghost small" id="sus">إيقاف الحساب</button>
      <button class="btn ghost small" id="act">تفعيل</button>
      <button class="btn ghost small" id="rst">تصفير كلمة السر</button>
    </div><div id="out" class="mt"></div>`);
  $('#sus', m).addEventListener('click', async () => { await API.patch('/api/admin/students/' + id, { status: 'suspended' }); m.close(); routeA(); });
  $('#act', m).addEventListener('click', async () => { await API.patch('/api/admin/students/' + id, { status: 'active' }); m.close(); routeA(); });
  $('#rst', m).addEventListener('click', async () => {
    const r = await API.patch('/api/admin/students/' + id, { reset_password: true });
    $('#out', m).innerHTML = `<div class="msg ok">كود التصفير (ابعته للطالب): <b dir="ltr">${esc(r.reset_token || r.token || '')}</b></div>`;
  });
}

/* ---------- content (generic kinds) ---------- */
const KINDS = {
  grades: { label: 'الصفوف', fields: [['name', 'الاسم'], ['stage', 'المرحلة', 'select', ['ثانوي', 'إعدادي', 'ابتدائي', 'مستويات إنجليزي']], ['position', 'الترتيب', 'number'], ['visible', 'ظاهر', 'bool']], cols: (r, P) => `<td>${r.id}</td><td>${esc(r.name)}</td><td>${esc(r.stage)}</td><td>${r.visible ? '✓' : '✗'}</td>`, head: '<th>#</th><th>الاسم</th><th>المرحلة</th><th>ظاهر</th>' },
  subjects: { label: 'المواد', fields: [['name', 'الاسم'], ['grade_id', 'الصف', 'parent', 'grades'], ['position', 'الترتيب', 'number'], ['visible', 'ظاهر', 'bool']], cols: (r, P) => `<td>${r.id}</td><td>${esc(r.name)}</td><td>${P.grades[r.grade_id] || '—'}</td><td>${r.visible ? '✓' : '✗'}</td>`, head: '<th>#</th><th>الاسم</th><th>الصف</th><th>ظاهر</th>' },
  units: { label: 'الوحدات', fields: [['name', 'الاسم'], ['subject_id', 'المادة', 'parent', 'subjects'], ['position', 'الترتيب', 'number']], cols: (r, P) => `<td>${r.id}</td><td>${esc(r.name)}</td><td>${P.subjects[r.subject_id] || '—'}</td>`, head: '<th>#</th><th>الاسم</th><th>المادة</th>' },
  lessons: { label: 'الدروس', fields: [['name', 'الاسم'], ['unit_id', 'الوحدة', 'parent', 'units'], ['description', 'وصف قصير'], ['position', 'الترتيب', 'number']], cols: (r, P) => `<td>${r.id}</td><td>${esc(r.name)}</td><td>${P.units[r.unit_id] || '—'}</td>`, head: '<th>#</th><th>الاسم</th><th>الوحدة</th>' },
  videos: { label: 'الفيديوهات', fields: [['title', 'العنوان'], ['lesson_id', 'الدرس', 'parent', 'lessons'], ['url', 'رابط يوتيوب', 'url'], ['teacher', 'المدرس'], ['position', 'الترتيب', 'number']], cols: (r, P) => `<td>${r.id}</td><td>${esc(r.title)}</td><td>${P.lessons[r.lesson_id] || '—'}</td><td dir="ltr"><a href="${esc(r.url)}" target="_blank" rel="noopener">رابط</a></td>`, head: '<th>#</th><th>العنوان</th><th>الدرس</th><th>الرابط</th>' },
  teachers: { label: 'المدرسين', fields: [['name', 'الاسم'], ['subject_id', 'المادة', 'parent', 'subjects'], ['whatsapp', 'رقم الواتساب (بكود الدولة)', 'tel'], ['bio', 'نبذة', 'textarea'], ['photo_url', 'رابط الصورة', 'url'], ['position', 'الترتيب', 'number']], cols: (r, P) => `<td>${r.id}</td><td>${esc(r.name)}</td><td>${P.subjects[r.subject_id] || '—'}</td><td dir="ltr">${esc(r.whatsapp || '—')}</td>`, head: '<th>#</th><th>الاسم</th><th>المادة</th><th>واتساب</th>' },
  plans: { label: 'الباقات', fields: [['name', 'الاسم'], ['price_egp', 'السعر (ج)', 'number'], ['duration_days', 'المدة (يوم)', 'number'], ['description', 'الوصف', 'textarea'], ['scope_type', 'نطاق الوصول', 'select', ['all', 'grade', 'subject', 'lesson', 'exam']], ['active', 'شغالة', 'bool']], cols: (r) => `<td>${r.id}</td><td>${esc(r.name)}</td><td>${r.price_egp} ج</td><td>${r.duration_days} يوم</td><td>${esc(r.scope_type)}</td><td>${r.active ? '✓' : '✗'}</td>`, head: '<th>#</th><th>الاسم</th><th>السعر</th><th>المدة</th><th>النطاق</th><th>شغالة</th>' },
};
async function loadParentMaps() {
  const P = { grades: {}, subjects: {}, units: {}, lessons: {} };
  for (const k of Object.keys(P)) {
    const { rows } = await API.get('/api/admin/content/' + k);
    for (const r of rows) P[k][r.id] = r.name;
  }
  return P;
}
async function contentView(kind, activeTab) {
  const K = KINDS[kind];
  const c = el('div');
  c.innerHTML = `<div class="card"><h2>إدارة المحتوى</h2>
    <div class="tabs" id="kt">${Object.entries(KINDS).map(([k, v]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${v.label}</button>`).join('')}</div>
    <button class="btn small" id="add">+ إضافة ${K.label}</button></div>
    <div id="d"><p class="muted">بيحمّل…</p></div>`;
  alayout(activeTab || 'content', c);
  $$('#kt button', c).forEach(b => b.addEventListener('click', () => contentView(b.dataset.k, activeTab)));
  const [P, { rows }] = await Promise.all([loadParentMaps(), API.get('/api/admin/content/' + kind)]);
  const box = $('#d', c); box.innerHTML = '';
  const wrap = el('div', { class: 'tblwrap' });
  wrap.innerHTML = `<table class="data"><tr>${K.head}<th></th></tr>
    ${rows.map(r => `<tr>${K.cols(r, P)}<td>
      <button class="btn ghost small" data-e="${r.id}">تعديل</button>
      <button class="btn danger small" data-d="${r.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan=7 class="muted">مفيش حاجة هنا لسه</td></tr>'}</table>`;
  box.append(wrap);
  $$('button[data-e]', wrap).forEach(b => b.addEventListener('click', () => editRow(kind, rows.find(x => x.id == b.dataset.e), P, () => contentView(kind, activeTab))));
  $$('button[data-d]', wrap).forEach(b => b.addEventListener('click', async () => {
    if (!confirm('متأكد من الحذف؟ المحتوى اللي جواه هيتحذف معاه ومش بيتراجع.')) return;
    try { await API.call('DELETE', '/api/admin/content/' + kind + '/' + b.dataset.d, { confirm: true }); contentView(kind, activeTab); }
    catch (e) { showMsg(box, e.message, 'err'); }
  }));
  $('#add', c).addEventListener('click', () => editRow(kind, null, P, () => contentView(kind, activeTab)));
}
function editRow(kind, row, P, redraw) {
  const K = KINDS[kind];
  row = row || {};
  const fieldHtml = ([key, label, type, opts]) => {
    if (type === 'select') return `<div class="field"><label>${label}</label><select data-k="${key}">${opts.map(o => `<option value="${o}" ${String(row[key] ?? '') === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
    if (type === 'parent') {
      const entries = Object.entries(P[opts] || {});
      return `<div class="field"><label>${label}</label><select data-k="${key}"><option value="">— اختار —</option>${entries.map(([id, name]) => `<option value="${id}" ${row[key] == id ? 'selected' : ''}>${esc(name)}</option>`).join('')}</select></div>`;
    }
    if (type === 'bool') return `<div class="field"><label>${label}</label><select data-k="${key}"><option value="1" ${row[key] !== 0 ? 'selected' : ''}>أيوه</option><option value="0" ${row[key] === 0 ? 'selected' : ''}>لأ</option></select></div>`;
    if (type === 'number') return `<div class="field"><label>${label}</label><input type="number" data-k="${key}" value="${row[key] ?? (key === 'duration_days' ? 30 : 0)}"></div>`;
    if (type === 'textarea') return `<div class="field"><label>${label}</label><textarea data-k="${key}" rows="2">${esc(row[key] || '')}</textarea></div>`;
    if (type === 'url' || type === 'tel') return `<div class="field"><label>${label}</label><input data-k="${key}" dir="ltr" value="${esc(row[key] || '')}"></div>`;
    return `<div class="field"><label>${label}</label><input data-k="${key}" value="${esc(row[key] || '')}"></div>`;
  };
  const m = amodal(`<h3>${row.id ? 'تعديل' : 'إضافة'} — ${K.label}</h3>${K.fields.map(fieldHtml).join('')}
    <button class="btn" id="save" style="width:100%">حفظ</button>`);
  $('#save', m).addEventListener('click', async () => {
    const body = {};
    $$('[data-k]', m).forEach(i => {
      const k = i.dataset.k;
      const def = K.fields.find(f => f[0] === k);
      if (['number'].includes(def[2]) || def[2] === 'parent' || def[2] === 'bool') body[k] = i.value === '' ? null : +i.value;
      else body[k] = i.value;
    });
    if (kind === 'plans' && body.scope_type === 'all') body.scope_id = null;
    try {
      if (row.id) await API.patch(`/api/admin/content/${kind}/${row.id}`, body);
      else await API.post(`/api/admin/content/${kind}`, body);
      m.close(); redraw();
    } catch (e) { showMsg(m, e.message, 'err'); }
  });
}

/* ---------- exams ---------- */
async function viewExams() {
  const c = el('div');
  c.innerHTML = `<div class="card"><div class="row between"><h2>الاختبارات</h2><button class="btn small" id="add">+ اختبار جديد</button></div></div>
    <div id="d"><p class="muted">بيحمّل…</p></div>`;
  alayout('exams', c);
  const [ex, les] = await Promise.all([API.get('/api/admin/exams'), API.get('/api/admin/content/lessons')]);
  const lessons = les.rows;
  const box = $('#d', c); box.innerHTML = '';
  const wrap = el('div', { class: 'tblwrap' });
  wrap.innerHTML = `<table class="data"><tr><th>#</th><th>العنوان</th><th>الدرس</th><th>أسئلة</th><th>محاولات</th><th>الحالة</th><th>وصول</th><th></th></tr>
    ${ex.exams.map(e => `<tr><td>${e.id}</td><td>${esc(e.title)}</td><td>${esc(e.lesson_name)}</td><td>${e.qcount}</td><td>${e.attempts}</td>
      <td>${e.status === 'published' ? '<span class="pill ok">منشور</span>' : `<span class="pill warn">${esc(e.status)}</span>`}</td>
      <td>${e.is_free ? 'مجاني' : 'للمشتركين'}</td>
      <td><button class="btn ghost small" data-e="${e.id}">فتح</button>
          <button class="btn danger small" data-d="${e.id}">حذف</button></td></tr>`).join('') || '<tr><td colspan=8 class="muted">مفيش اختبارات لسه</td></tr>'}</table>`;
  box.append(wrap);
  $$('button[data-e]', wrap).forEach(b => b.addEventListener('click', () => examDetail(b.dataset.e)));
  $$('button[data-d]', wrap).forEach(b => b.addEventListener('click', async () => {
    if (!confirm('حذف الاختبار وكل أسئلته ومحاولات الطلاب عليه؟ مش بيتراجع.')) return;
    await API.call('DELETE', '/api/admin/exams/' + b.dataset.d, {}); viewExams();
  }));
  $('#add', c).addEventListener('click', () => examForm(null, lessons));
}
function examForm(e2, lessons) {
  e2 = e2 || { pass_percent: 50, is_free: 0, show_answers: 1, cert_enabled: 0 };
  const m = amodal(`<h3>${e2.id ? 'تعديل اختبار' : 'اختبار جديد'}</h3>
    <div class="field"><label>العنوان</label><input id="f_title" value="${esc(e2.title || '')}"></div>
    <div class="field"><label>الدرس</label><select id="f_lesson_id">${lessons.map(l => `<option value="${l.id}" ${l.id === e2.lesson_id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div>
    <div class="field"><label>وصف قصير</label><input id="f_description" value="${esc(e2.description || '')}"></div>
    <div class="row">
      <div class="field"><label>الوقت بالدقايق (فاضي = مفتوح)</label><input type="number" id="f_duration_minutes" value="${e2.duration_minutes ?? ''}"></div>
      <div class="field"><label>عدد المحاولات (فاضي = مفتوح)</label><input type="number" id="f_attempts_allowed" value="${e2.attempts_allowed ?? ''}"></div>
      <div class="field"><label>نسبة النجاح %</label><input type="number" id="f_pass_percent" value="${e2.pass_percent}"></div></div>
    <div class="row">
      <div class="field"><label>الوصول</label><select id="f_is_free"><option value="1" ${e2.is_free ? 'selected' : ''}>مجاني للكل</option><option value="0" ${!e2.is_free ? 'selected' : ''}>للمشتركين بس</option></select></div>
      <div class="field"><label>شهادة عند النجاح</label><select id="f_cert_enabled"><option value="0" ${!e2.cert_enabled ? 'selected' : ''}>لأ</option><option value="1" ${e2.cert_enabled ? 'selected' : ''}>أيوه</option></select></div>
      <div class="field"><label>عرض الإجابات بعد التسليم</label><select id="f_show_answers"><option value="1" ${e2.show_answers !== 0 ? 'selected' : ''}>أيوه</option><option value="0" ${e2.show_answers === 0 ? 'selected' : ''}>لأ</option></select></div></div>
    <button class="btn" id="save" style="width:100%">حفظ</button>`);
  $('#save', m).addEventListener('click', async () => {
    const body = {
      title: $('#f_title', m).value, description: $('#f_description', m).value,
      duration_minutes: $('#f_duration_minutes', m).value ? +$('#f_duration_minutes', m).value : null,
      attempts_allowed: $('#f_attempts_allowed', m).value ? +$('#f_attempts_allowed', m).value : null,
      pass_percent: +$('#f_pass_percent', m).value || 50,
      is_free: +$('#f_is_free', m).value, cert_enabled: +$('#f_cert_enabled', m).value, show_answers: +$('#f_show_answers', m).value,
    };
    try {
      if (e2.id) await API.patch('/api/admin/exams/' + e2.id, body);
      else { body.lesson_id = +$('#f_lesson_id', m).value; await API.post('/api/admin/exams', body); }
      m.close(); viewExams();
    } catch (err) { showMsg(m, err.message, 'err'); }
  });
}

const QTYPE_LABELS = { mcq: 'اختيار من متعدد', tf: 'صح أو خطأ', complete: 'أكمل الفراغ', short: 'إجابة قصيرة', match: 'توصيل', order: 'ترتيب كلمات', passage: 'قطعة قراءة (عنوان لمجموعة أسئلة)' };
async function examDetail(id) {
  const c = el('div');
  c.innerHTML = '<p class="muted">بيحمّل…</p>';
  alayout('exams', c);
  const { exam, questions } = await API.get(`/api/admin/exams/${id}/questions`);
  const [les] = await Promise.all([API.get('/api/admin/content/lessons')]);
  c.innerHTML = `<div class="card"><div class="row between"><h2>${esc(exam.title)}</h2>
    <div class="row">
      <button class="btn ghost small" id="edit">تعديل الإعدادات</button>
      ${exam.status === 'published'
        ? `<button class="btn warn small" id="unpub">سحب النشر</button>`
        : `<button class="btn ok small" id="pub">نشر + إشعار المشتركين</button>`}
      <a class="btn ghost small" href="#/exams">رجوع</a></div></div>
    <p class="muted">الأسئلة: ${questions.filter(q => q.type !== 'passage').length}${questions.some(q => q.type === 'passage') ? ` (+ ${questions.filter(q => q.type === 'passage').length} قطعة)` : ''}
      · ${exam.is_free ? 'مجاني' : 'للمشتركين'} · النجاح من ${exam.pass_percent}%${exam.cert_enabled ? ' · فيه شهادة' : ''}${exam.duration_minutes ? ' · ' + exam.duration_minutes + ' دقيقة' : ''}</p></div>
    <div class="card"><h3>الأسئلة</h3>
      ${questions.map((q, i) => `<div class="notif"><div>
        <b>${i + 1}.</b> <span class="pill">${QTYPE_LABELS[q.type] || q.type}</span> <span dir="auto">${esc(q.type === 'passage' ? (q.passage || '').slice(0, 80) + '…' : q.text)}</span>
        <div class="b">درجة: ${q.marks} <button class="btn danger small" data-q="${q.id}">حذف</button></div>
      </div></div>`).join('') || '<p class="muted">مفيش أسئلة لسه</p>'}</div>
    <div class="card"><h3>إضافة سؤال</h3><div id="qf"></div></div>
    <div class="card"><h3>استيراد أسئلة كاملة (JSON)</h3>
      <p class="muted mb">مصفوفة من الأسئلة. مثال:<br>
      <code dir="ltr" style="display:block;font-size:12px">[{"type":"mcq","text":"Choose: I ___ a boy.","meta":{"options":["is","am","are"],"correct":1},"marks":1,"explanation":"I takes am"},
{"type":"tf","text":"Cats can fly.","meta":{"correct":false}},
{"type":"complete","text":"The capital of Egypt is ___","meta":{"answers":["Cairo","القاهرة"]}},
{"type":"match","text":"Match","meta":{"pairs":[{"a":"cat","b":"قط"},{"a":"dog","b":"كلب"}]}},
{"type":"order","text":"Make a sentence","meta":{"words":["I","love","English"]}},
{"type":"passage","passage":"نص القطعة هنا..."}]</code>
      بعد سؤال passage حط الأسئلة اللي عليه بشكل عادي (هتترابط لو السؤال فيه "passage": "1" — أو ببساطة حط passage قبل أسئلته على طول).</p>
      <textarea id="jimp" rows="6" dir="ltr"></textarea>
      <button class="btn mt" id="imp">استيراد</button></div>`;
  $('#edit', c).addEventListener('click', () => examForm(exam, les.rows));
  const pub = $('#pub', c), unpub = $('#unpub', c);
  if (pub) pub.addEventListener('click', async () => {
    try { await API.patch(`/api/admin/exams/${id}`, { status: 'published' }); showMsg(c, 'اتنشر والمشتركين وصلهم إشعار.', 'ok'); setTimeout(() => examDetail(id), 900); }
    catch (e) { showMsg(c, e.message, 'err'); }
  });
  if (unpub) unpub.addEventListener('click', async () => { await API.patch(`/api/admin/exams/${id}`, { status: 'draft' }); examDetail(id); });
  $$('button[data-q]', c).forEach(b => b.addEventListener('click', async () => {
    if (!confirm('حذف السؤال؟')) return;
    await API.call('DELETE', `/api/admin/exams/${id}/questions/${b.dataset.q}`, {}); examDetail(id);
  }));
  $('#imp', c).addEventListener('click', async () => {
    let arr; try { arr = JSON.parse($('#jimp', c).value); } catch (e) { showMsg(c, 'JSON غلط: ' + e.message, 'err'); return; }
    if (!Array.isArray(arr)) return showMsg(c, 'لازم مصفوفة [ ... ]', 'err');
    try { const r = await API.post(`/api/admin/exams/${id}/questions`, { questions: arr }); showMsg(c, `اتضاف ${r.inserted} سؤال`, 'ok'); setTimeout(() => examDetail(id), 800); }
    catch (e) { showMsg(c, e.message, 'err'); }
  });
  // single-question form
  const qf = $('#qf', c);
  const typeFields = () => {
    const t = $('#q_type', qf).value;
    const box = $('#q_meta', qf);
    if (t === 'mcq') box.innerHTML = `<div class="field"><label>الاختيارات (واحد في كل سطر)</label><textarea id="q_opts" rows="4" dir="auto"></textarea></div>
      <div class="field"><label>رقم الإجابة الصح (الأول = ٠)</label><input type="number" id="q_correct" value="0"></div>`;
    else if (t === 'tf') box.innerHTML = `<div class="field"><label>الإجابة</label><select id="q_correct"><option value="true">صح</option><option value="false">خطأ</option></select></div>`;
    else if (t === 'complete' || t === 'short') box.innerHTML = `<div class="field"><label>الإجابات المقبولة (واحدة في كل سطر)</label><textarea id="q_answers" rows="2" dir="auto"></textarea></div>`;
    else if (t === 'match') box.innerHTML = `<div class="field"><label>الأزواج (كل سطر: كلمة = معناها)</label><textarea id="q_pairs" rows="4" dir="auto" placeholder="cat = قطة"></textarea></div>`;
    else if (t === 'order') box.innerHTML = `<div class="field"><label>الكلمات بالترتيب الصح (مسافة بين كل كلمة)</label><input id="q_words" dir="auto"></div>`;
    else if (t === 'passage') box.innerHTML = `<div class="field"><label>نص القطعة</label><textarea id="q_passage" rows="5" dir="auto"></textarea></div>`;
    else box.innerHTML = '';
  };
  qf.innerHTML = `<div class="row">
      <div class="field"><label>النوع</label><select id="q_type">${Object.entries(QTYPE_LABELS).map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></div>
      <div class="field"><label>الدرجة</label><input type="number" id="q_marks" value="1"></div></div>
    <div id="qtextwrap" class="field"><label>نص السؤال</label><textarea id="q_text" rows="2" dir="auto"></textarea></div>
    <div id="q_meta"></div>
    <div class="field"><label>شرح يظهر مع عرض الإجابة (اختياري)</label><textarea id="q_expl" rows="2" dir="auto"></textarea></div>
    <button class="btn" id="qadd" style="width:100%">أضف السؤال</button>`;
  $('#q_type', qf).addEventListener('change', typeFields);
  typeFields();
  $('#qadd', qf).addEventListener('click', async () => {
    const t = $('#q_type', qf).value;
    const q = { type: t, text: $('#q_text', qf).value, marks: +$('#q_marks', qf).value || 1, explanation: $('#q_expl', qf).value, meta: {} };
    if (t === 'mcq') {
      q.meta.options = $('#q_opts', qf).value.split('\n').map(s => s.trim()).filter(Boolean);
      q.meta.correct = +$('#q_correct', qf).value;
    } else if (t === 'tf') q.meta.correct = $('#q_correct', qf).value === 'true';
    else if (t === 'complete' || t === 'short') q.meta.answers = $('#q_answers', qf).value.split('\n').map(s => s.trim()).filter(Boolean);
    else if (t === 'match') q.meta.pairs = $('#q_pairs', qf).value.split('\n').map(s => s.split('=').map(x => x.trim())).filter(p => p.length === 2 && p[0] && p[1]).map(p => ({ a: p[0], b: p[1] }));
    else if (t === 'order') q.meta.words = $('#q_words', qf).value.split(/\s+/).filter(Boolean);
    else if (t === 'passage') q.passage = $('#q_passage', qf).value;
    try { await API.post(`/api/admin/exams/${id}/questions`, { questions: [q] }); examDetail(id); }
    catch (e) { showMsg(qf, e.message, 'err'); }
  });
}

/* ---------- settings ---------- */
async function viewSettings() {
  const c = el('div');
  c.innerHTML = '<p class="muted">بيحمّل…</p>';
  alayout('settings', c);
  const { settings } = await API.get('/api/admin/settings');
  const methods = JSON.parse(settings.payment_methods || '[]');
  const F = [['site_name', 'اسم الموقع'], ['hero_text', 'جملة الترحيب الرئيسية'], ['seo_description', 'وصف SEO (حوالي ١٦٠ حرف)'], ['gsc_meta', 'كود التحقق من Search Console (تاج الـ meta كامل)'], ['primary', 'اللون الأساسي'], ['accent', 'اللون الثانوي'], ['logo_url', 'رابط اللوجو (اختياري)'], ['support_whatsapp', 'رقم واتساب الدعم (بكود الدولة من غير +)'], ['support_phone', 'رقم هاتف للدعم (اختياري)'], ['payment_instructions', 'تعليمات الدفع (تظهر في صفحة الاشتراك)']];
  c.innerHTML = `<div class="card"><h2>إعدادات الموقع</h2>
    ${F.map(([k, l]) => `<div class="field"><label>${l}</label>${k === 'payment_instructions' || k === 'seo_description' || k === 'hero_text'
      ? `<textarea data-k="${k}" rows="2">${esc(settings[k] || '')}</textarea>`
      : `<input data-k="${k}" value="${esc(settings[k] || '')}" ${['primary', 'accent', 'logo_url', 'support_whatsapp', 'support_phone'].includes(k) ? 'dir="ltr"' : ''}>`}</div>`).join('')}
    <div class="field"><label style="display:flex;gap:8px;align-items:center;cursor:pointer"><input type="checkbox" data-k="show_admin_link" ${String(settings.show_admin_link) !== '0' ? 'checked' : ''} style="width:auto"> إظهار زر «دخول لوحة التحكم» أسفل الصفحة الرئيسية</label>
    <p class="muted">شيلي العلامة لو عايزة تخفي الزر من الصفحة الرئيسية (لوحة التحكم هتفضل شغالة على رابطها /admin).</p></div>
    <h3 class="mt">وسائل الدفع</h3>
    <p class="muted mb">كل وسيلة: الاسم — الرقم/الحساب — اسم صاحب الحساب.</p>
    <div id="mth"></div>
    <button class="btn ghost small" id="addm">+ وسيلة دفع</button>
    <button class="btn mt" id="save" style="width:100%">حفظ الكل</button>
    <p class="mt muted">كود Search Console بيتحط في كل صفحات الموقع تلقائيًا. وسائل الدفع بتظهر للطالب لما يطلب اشتراك.</p></div>
    <div class="card"><h3>تنبيهات انتهاء الاشتراك</h3>
      <div class="row"><div class="field"><label>اللي اشتراكهم بيخلص خلال (يوم)</label><input type="number" id="nd" value="3"></div>
      <button class="btn small" id="expbtn" style="align-self:end">ابعت التنبيهات دلوقتي</button></div></div>
    <div class="card"><h3>الشهادات الصادرة</h3>
      <div class="tblwrap"><table class="data" id="certs"><tr><th>الكود</th><th>الطالب</th><th>الاختبار</th><th>النسبة</th><th>التاريخ</th></tr></table></div></div>`;
  const mthBox = $('#mth', c);
  const drawM = () => {
    mthBox.innerHTML = '';
    methods.forEach((mm, i) => {
      const row = el('div', { class: 'row mb' });
      row.innerHTML = `<input data-f="label" value="${esc(mm.label || '')}" placeholder="فودافون كاش">
        <input data-f="number" dir="ltr" value="${esc(mm.number || '')}" placeholder="010xxxxxxxx">
        <input data-f="holder" value="${esc(mm.holder || '')}" placeholder="الاسم">
        <button class="btn danger small">×</button>`;
      $('button', row).addEventListener('click', () => { methods.splice(i, 1); drawM(); });
      $$('input', row).forEach(inp => inp.addEventListener('input', () => { mm[inp.dataset.f] = inp.value; }));
      mthBox.append(row);
    });
  };
  drawM();
  $('#addm', c).addEventListener('click', () => { methods.push({ label: '', number: '', holder: '' }); drawM(); });
  const { certificates } = await API.get('/api/admin/certificates');
  $('#certs', c).innerHTML += certificates.map(x => `<tr><td dir="ltr">${esc(x.serial)}</td><td>${esc(x.student_name)}</td><td>${esc(x.exam_title)}</td><td>${x.percent}%</td><td>${fmtDate(x.issued_at)}</td></tr>`).join('') || '<tr><td colspan=5 class="muted">مفيش</td></tr>';
  $('#save', c).addEventListener('click', async () => {
    const body = {};
    $$('[data-k]', c).forEach(i => body[i.dataset.k] = i.type === 'checkbox' ? (i.checked ? '1' : '0') : i.value);
    body.payment_methods = JSON.stringify(methods.filter(mm => mm.label && mm.number));
    try { await API.put('/api/admin/settings', body); showMsg(c, 'اتحفظت. لو غيرت اللون حدّث الصفحة.', 'ok'); }
    catch (e) { showMsg(c, e.message, 'err'); }
  });
  $('#expbtn', c).addEventListener('click', async () => {
    const r = await API.post('/api/admin/expiry-reminders/run', { days: +$('#nd', c).value });
    showMsg(c, `اتبعت ${r.reminded} تنبيه`, 'ok');
  });
}

/* ---------- audit ---------- */
async function viewAudit() {
  const c = el('div');
  c.innerHTML = `<div class="card"><h2>سجل العمليات</h2><div class="tblwrap"><table class="data" id="t"><tr><th>التاريخ</th><th>مين</th><th>الإجراء</th><th>التفاصيل</th></tr></table></div></div>`;
  alayout('audit', c);
  const { logs } = await API.get('/api/admin/audit');
  $('#t', c).innerHTML += logs.map(l => `<tr><td>${fmtDate(l.created_at || l.ts)}</td><td dir="ltr">${esc(l.actor || '')}</td><td>${esc(l.action)}</td><td dir="auto">${esc(l.meta || l.detail || '')}</td></tr>`).join('') || '<tr><td colspan=4 class="muted">فاضي</td></tr>';
}

/* ---------- router + boot ---------- */
const AR = { dash: viewDash, requests: viewRequests, students: viewStudents, exams: viewExams, settings: viewSettings, audit: viewAudit };
function routeA() {
  const h = location.hash.replace(/^#\//, '') || 'dash';
  const [name, arg] = h.split('/');
  if (!A.me) {
    if (name === 'setup') return viewASetup();
    return viewALogin();
  }
  if (name === 'content') return contentView(arg || 'grades', 'content');
  if (name === 'plans') return contentView('plans', 'plans');
  if (name === 'teachers') return contentView('teachers', 'teachers');
  (AR[name] || viewDash)(arg);
}
window.addEventListener('hashchange', routeA);
async function bootA() {
  A.settings = await loadPublicSettings();
  try { A.me = (await API.get('/api/admin/me')).admin; } catch (e) { A.me = null; }
  routeA();
}
bootA();
