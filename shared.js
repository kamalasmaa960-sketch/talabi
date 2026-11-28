/*shared.js
/* Talabi shared: API client + DOM helpers */
const API = {
  async call(method, path, body) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 20000);
    let res;
    try {
      res = await fetch(path, {
        method,
        headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
        signal: ctrl.signal,
      });
    } catch (e) {
      clearTimeout(to);
      throw new Error(e && e.name === 'AbortError' ? 'التحميل طوّل — الشبكة بطيئة، جربي تاني' : 'مفيش اتصال بالشبكة — تأكدي من النت وجربي تاني');
    }
    clearTimeout(to);
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (!res.ok) { const err = new Error(data.error || ('خطأ ' + res.status)); err.status = res.status; err.data = data; throw err; }
    return data;
  },
  get: (p) => API.call('GET', p),
  post: (p, b) => API.call('POST', p, b ?? {}),
  put: (p, b) => API.call('PUT', p, b ?? {}),
  patch: (p, b) => API.call('PATCH', p, b ?? {}),
  del: (p) => API.call('DELETE', p),
};

/* أي تحميل يفشل أو يعلّق: بدل ما يسيب الصفحة على «بيحمّل…» للأبد،
   بيعرض رسالة الخطأ ومعاها زر إعادة المحاولة. */
window.addEventListener('unhandledrejection', (e) => {
  const msg = (e.reason && e.reason.message) || 'حصل خطأ في التحميل';
  document.querySelectorAll('p.muted').forEach((p) => {
    if (p.textContent.trim() === 'بيحمّل…') {
      const d = document.createElement('div');
      d.className = 'card';
      d.innerHTML = '<p class="msg err"></p><button class="btn small" type="button">حاول تاني</button>';
      d.querySelector('.msg').textContent = msg;
      d.querySelector('button').addEventListener('click', () => location.reload());
      p.replaceWith(d);
    }
  });
});

const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function el(tag, attrs, html) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  if (html !== undefined) e.innerHTML = html;
  return e;
}

function showMsg(root, text, kind = 'info') {
  const m = el('div', { class: 'msg ' + kind, role: 'status' }, esc(text));
  root.prepend(m);
  setTimeout(() => m.remove(), 6000);
  return m;
}

function fmtDate(s) {
  if (!s) return '';
  const d = new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z'));
  if (isNaN(d)) return s;
  return d.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
}

function waLink(number, text) {
  const n = String(number || '').replace(/\D/g, '');
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : '#';
}

async function loadPublicSettings() {
  const { settings } = await API.get('/api/public/settings');
  if (settings.primary) document.documentElement.style.setProperty('--p', settings.primary);
  if (settings.accent) { document.documentElement.style.setProperty('--p2', settings.accent); document.documentElement.style.setProperty('--lav', settings.accent + '33'); }
  if (settings.site_name) document.title = document.title.replace(/طلابي/g, settings.site_name);
  return settings;
}

function brandHtml(settings, extra = '') {
  const name = esc(settings.site_name || 'طلابي');
  return settings.logo_url
    ? `<img src="${esc(settings.logo_url)}" alt="${name}">`
    : `<span class="dot">ط</span><span>${name}${extra}</span>`;
}
