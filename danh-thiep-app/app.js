/* Danh thiếp bạn bè – ứng dụng web (PWA) quản lý danh thiếp, chia sẻ bằng QR/NFC.
   Dữ liệu được lưu trong localStorage của trình duyệt (bản demo phục vụ môn Thiết kế giao diện). */
'use strict';
{
/* ---------- Tiện ích ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 16);
const now = () => Date.now();
const fmt = t => new Date(t).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
const initials = n => { const w = String(n || '?').trim().split(/\s+/); return ((w.length > 1 ? w[0][0] : '') + w[w.length - 1][0]).toUpperCase(); };
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const icon = {
  qr: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M17 20h4v-3M14 20h.01"/></svg>',
  scan: '<svg viewBox="0 0 24 24"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10"/></svg>',
  nfc: '<svg viewBox="0 0 24 24"><path d="M6 8.5a6 6 0 0 1 0 7M9.5 6a10 10 0 0 1 0 12M13 3.5a14 14 0 0 1 0 17"/><circle cx="3.5" cy="12" r="1"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.6.8 2.6 2.6 3 5.2"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  card: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="11" r="2.2"/><path d="M5.5 16c.6-1.4 1.7-2.1 3-2.1s2.4.7 3 2.1M14 10h4.5M14 13.5h3"/></svg>',
  img: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>'
};

/* ---------- Lưu trữ (mô hình dữ liệu mục 1.8) ---------- */
const KEY = 'dt.v1';
const blank = () => ({ v: 1, users: [], cards: [], contacts: [], tokens: [], groups: [], scans: [], session: null });
let db = (() => { try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && j.v === 1) return Object.assign(blank(), j); } catch {} return blank(); })();
let storageOk = true;
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { if (storageOk) toast('Trình duyệt không cho lưu dữ liệu; thay đổi sẽ mất khi tải lại trang.', 'err'); storageOk = false; } }
const me = () => db.users.find(u => u.id === db.session);
const myCard = () => db.cards.find(c => c.user_id === db.session);
const myContacts = () => db.contacts.filter(c => c.owner_user_id === db.session);
const myGroups = () => db.groups.filter(g => g.owner_user_id === db.session);
const DEFAULT_SHARE = { title: true, company: true, phone: true, email: true, address: false, website: true, links: true };
const settings = () => (me().settings ||= { expiryDays: 30, theme: 'system', share: { ...DEFAULT_SHARE } });

async function hash(pw, salt) {
  const data = new TextEncoder().encode(salt + ':' + pw);
  if (crypto.subtle) { const b = await crypto.subtle.digest('SHA-256', data); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
  let h = 2166136261; for (const x of data) { h ^= x; h = Math.imul(h, 16777619); } return 'f' + (h >>> 0).toString(16);
}

/* ---------- Mã chia sẻ (ShareToken) ---------- */
const b64e = s => { const b = new TextEncoder().encode(s); let t = ''; b.forEach(x => t += String.fromCharCode(x)); return btoa(t).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const b64d = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const t = atob(s); return new TextDecoder().decode(Uint8Array.from(t, c => c.charCodeAt(0))); };
const BASE = /^https?:/.test(location.href) ? location.href.split('#')[0] : 'https://danhthiep.local/';

function activeToken(create = true) {
  const card = myCard(); if (!card) return null;
  let t = db.tokens.find(x => x.card_id === card.card_id && !x.revoked_at && (!x.expires_at || x.expires_at > now()));
  if (!t && create) { const d = settings().expiryDays; t = { token_id: uid(), card_id: card.card_id, token_value: uid().slice(0, 10), created_at: now(), expires_at: d ? now() + d * 864e5 : 0, revoked_at: null }; db.tokens.push(t); save(); }
  return t;
}
function cardPayload(card, token, share = settings().share) {
  const c = { i: card.card_id, n: card.full_name };
  if (share.title && card.title) c.ti = card.title;
  if (share.company && card.company) c.co = card.company;
  if (share.phone && card.phone) c.ph = card.phone;
  if (share.email && card.email) c.em = card.email;
  if (share.address && card.address) c.ad = card.address;
  if (share.website && card.website) c.w = card.website;
  if (share.links && card.links?.length) c.l = card.links;
  return { k: 'dt', v: 1, t: token.token_value, e: token.expires_at || 0, c };
}
const shareUrl = p => BASE + '#share-' + b64e(JSON.stringify(p));

/* Kiểm tra nội dung đọc được từ QR/NFC/liên kết → trạng thái hợp lệ (quy tắc mục 1.9) */
function inspect(text) {
  const raw = String(text || '').trim();
  if (!raw) return { status: 'empty' };
  const i = raw.indexOf('#share-');
  if (i < 0) return { status: 'foreign', raw };
  let p; try { p = JSON.parse(b64d(raw.slice(i + 7).split(/[?&\s]/)[0])); } catch { return { status: 'foreign', raw }; }
  if (!p || p.k !== 'dt' || !p.c || !p.c.n) return { status: 'foreign', raw };
  const tok = db.tokens.find(t => t.token_value === p.t);
  if (tok?.revoked_at) return { status: 'revoked', p };
  if (p.e && p.e < now()) return { status: 'expired', p };
  if (myCard() && p.c.i === myCard().card_id) return { status: 'self', p };
  return { status: 'valid', p };
}
const fromPayload = c => ({ full_name: c.n, title: c.ti || '', company: c.co || '', phone: c.ph || '', email: c.em || '', address: c.ad || '', website: c.w || '', links: c.l || [] });

function logScan(method, result, ms) {
  db.scans.unshift({ event_id: uid(), user_id: db.session, method, result, ms: ms == null ? null : Math.round(ms), created_at: now() });
  db.scans = db.scans.slice(0, 200); save();
}

/* ---------- Thông báo & hộp thoại ---------- */
function toast(msg, kind = '', action) {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.innerHTML = `<span>${esc(msg)}</span>${action ? `<a href="${esc(action.href)}">${esc(action.label)}</a>` : ''}`;
  $('#toasts').append(el); setTimeout(() => el.remove(), 4200);
}
function modal(html, bind) {
  const m = $('#modal'), box = $('.modal-box', m), prev = document.activeElement;
  box.innerHTML = html; m.hidden = false;
  const close = () => { m.hidden = true; box.innerHTML = ''; prev?.focus?.(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  m.onclick = e => { if (e.target === m) close(); };
  $$('[data-close]', box).forEach(b => b.onclick = close);
  bind?.(box, close);
  ($('[autofocus]', box) || $('button', box))?.focus();
}
function confirmBox(title, text, okLabel, onOk, danger = true) {
  modal(`<h2 id="modal-title">${esc(title)}</h2><p>${text}</p><div class="row"><button class="btn ghost" data-close>Hủy</button><button class="btn ${danger ? 'danger' : ''}" id="m-ok">${esc(okLabel)}</button></div>`,
    (box, close) => $('#m-ok', box).onclick = () => { close(); onOk(); });
}

/* ---------- Thành phần dùng chung ---------- */
const avatar = (name, src, cls = '') => `<span class="avatar ${cls}" aria-hidden="true">${src ? `<img src="${esc(src)}" alt="">` : esc(initials(name))}</span>`;
function bcard(d, src) {
  const lines = [d.phone, d.email, d.website, d.address].filter(Boolean);
  return `<div class="bcard" role="img" aria-label="Danh thiếp của ${esc(d.full_name)}">
    <div class="top">${avatar(d.full_name, src)}<div><div class="nm">${esc(d.full_name)}</div><div class="tt">${esc([d.title, d.company].filter(Boolean).join(' · ') || 'Danh thiếp điện tử')}</div></div></div>
    <ul>${lines.map(l => `<li>${esc(l)}</li>`).join('') || '<li>Chưa có thông tin liên hệ</li>'}</ul></div>`;
}
function infoList(d) {
  const rows = [];
  if (d.title) rows.push(['Chức danh', esc(d.title)]);
  if (d.company) rows.push(['Đơn vị', esc(d.company)]);
  if (d.phone) rows.push(['Điện thoại', `<a href="tel:${esc(d.phone.replace(/[^\d+]/g, ''))}">${esc(d.phone)}</a>`]);
  if (d.email) rows.push(['Email', `<a href="mailto:${esc(d.email)}">${esc(d.email)}</a>`]);
  if (d.website) rows.push(['Website', /^https?:\/\//i.test(d.website) ? `<a href="${esc(d.website)}" target="_blank" rel="noopener">${esc(d.website)}</a>` : esc(d.website)]);
  if (d.address) rows.push(['Địa chỉ', esc(d.address)]);
  (d.links || []).forEach(l => rows.push(['Liên kết', /^https?:\/\//i.test(l) ? `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(l)}</a>` : esc(l)]));
  return rows.length ? `<dl class="info">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>` : '<p class="muted">Chủ danh thiếp chưa chia sẻ thông tin liên hệ nào khác.</p>';
}
function qrSvg(text) {
  if (!window.qrcode) return '<p class="muted">Đang tải bộ tạo mã…</p>';
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true, alt: 'Mã QR danh thiếp' });
}
let jsQRp;
const loadJsQR = () => jsQRp ||= new Promise((ok, no) => { if (window.jsQR) return ok(window.jsQR); const s = document.createElement('script'); s.src = 'vendor/jsQR.min.js'; s.onload = () => ok(window.jsQR); s.onerror = () => { jsQRp = null; no(new Error('load')); }; document.head.append(s); });
let detector;
async function getDetector() {
  if (detector !== undefined) return detector;
  try { detector = ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) ? new BarcodeDetector({ formats: ['qr_code'] }) : null; } catch { detector = null; }
  return detector;
}

/* ---------- Điều hướng ---------- */
let pending = null;      // bản xem trước đang chờ xác nhận
let cleanup = [];        // dọn camera/NFC khi rời màn
const PUBLIC = ['login', 'register'];
function go(h) { if (location.hash === '#' + h) route(); else location.hash = h; }
function route() {
  cleanup.forEach(f => { try { f(); } catch {} }); cleanup = [];
  let h = decodeURIComponent(location.hash.slice(1)) || 'home';
  if (h.startsWith('share-')) {
    const r = inspect('#' + h);
    pending = { ...r, source: 'Liên kết', at: now() };
    history.replaceState(null, '', '#preview'); h = 'preview';
  }
  const user = me();
  if (!user && !PUBLIC.includes(h)) h = 'login';
  if (user && PUBLIC.includes(h)) h = 'home';
  document.documentElement.classList.toggle('auth', !user);
  const [page, arg] = h.includes('-') && !h.startsWith('connect') ? [h.slice(0, h.indexOf('-')), h.slice(h.indexOf('-') + 1)] : [h, null];
  const view = VIEWS[page] || VIEWS[h.split('-')[0]] || VIEWS.home;
  const navKey = { contact: 'contacts', preview: 'connect', edit: 'mycard' }[page] || h.split('-')[0];
  $$('#nav [data-nav]').forEach(a => a.dataset.nav === navKey ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  const main = $('#main');
  main.innerHTML = view.html(arg, h);
  document.title = (view.title?.(arg) || 'Danh thiếp bạn bè') + ' – Danh thiếp bạn bè';
  view.bind?.(main, arg, h);
  if (!routeFirst) main.focus({ preventScroll: true });
  routeFirst = false;
  window.scrollTo(0, 0);
}
let routeFirst = true;

/* ---------- Kiểm tra biểu mẫu ---------- */
const RX = { email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, phone: /^\+?[\d\s().-]{8,20}$/ };
function fieldErr(input, msg) {
  const id = input.id + '-err'; $('#' + id)?.remove();
  input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby');
  if (msg) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', id); input.insertAdjacentHTML('afterend', `<span class="err" id="${id}">${esc(msg)}</span>`); }
  return !msg;
}
function validate(form, rules) {
  let first = null;
  for (const [id, fn] of Object.entries(rules)) { const el = $('#' + id, form); const m = fn(el.value.trim()); if (!fieldErr(el, m) && !first) first = el; }
  first?.focus(); return !first;
}

/* ======================= Các màn hình ======================= */
const VIEWS = {};

/* --- Đăng nhập / đăng ký --- */
const authArt = `<div class="auth-art"><h1>Trao danh thiếp chỉ bằng một lần quét</h1><p class="muted">Tạo danh thiếp điện tử, chia sẻ bằng mã QR hoặc chạm thẻ NFC, rồi lưu bạn bè vào danh bạ sau khi xem trước.</p>
${bcard({ full_name: 'Trần Minh Anh', title: 'Thiết kế UI/UX', company: 'Studio Sao Mai', phone: '0912 345 678', email: 'minhanh@example.com', website: 'https://example.com' })}<p class="small muted" style="margin-top:14px">Danh thiếp minh họa</p></div>`;
function authView(mode) {
  const reg = mode === 'register';
  return `<div class="auth-wrap">${authArt}<section class="card" aria-labelledby="auth-title">
  <div class="seg" role="tablist"><button role="tab" aria-selected="${!reg}" data-go="login">Đăng nhập</button><button role="tab" aria-selected="${reg}" data-go="register">Đăng ký</button></div>
  <h2 id="auth-title">${reg ? 'Tạo tài khoản mới' : 'Chào mừng trở lại'}</h2>
  ${pending ? '<div class="notice info"><p>Đăng nhập để lưu danh thiếp vừa nhận vào danh bạ.</p></div>' : ''}
  <form id="auth" novalidate>
    ${reg ? '<label class="f"><span>Họ và tên</span><input class="in" id="a-name" autocomplete="name"></label>' : ''}
    <label class="f"><span>Email</span><input class="in" id="a-email" type="email" autocomplete="email" inputmode="email"></label>
    <label class="f"><span>Mật khẩu</span><input class="in" id="a-pw" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}">${reg ? '<span class="hint">Ít nhất 6 ký tự.</span>' : ''}</label>
    ${reg ? '<label class="f"><span>Nhập lại mật khẩu</span><input class="in" id="a-pw2" type="password" autocomplete="new-password"></label>' : ''}
    <button class="btn block" type="submit">${reg ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
  </form>
  <hr><button class="btn ghost block" id="demo">Dùng thử với tài khoản mẫu</button>
  <p class="small muted" style="margin-top:12px">Bản demo lưu tài khoản và danh bạ ngay trên trình duyệt này, không gửi lên máy chủ.</p>
  </section></div>`;
}
function authBind(main, mode) {
  const reg = mode === 'register';
  $$('[data-go]', main).forEach(b => b.onclick = () => go(b.dataset.go));
  $('#auth', main).onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    const ok = validate(f, {
      ...(reg ? { 'a-name': v => v.length < 2 ? 'Vui lòng nhập họ và tên.' : '' } : {}),
      'a-email': v => !v ? 'Vui lòng nhập email.' : !RX.email.test(v) ? 'Email chưa đúng định dạng, ví dụ: ten@gmail.com.' : '',
      'a-pw': v => !v ? 'Vui lòng nhập mật khẩu.' : reg && v.length < 6 ? 'Mật khẩu cần ít nhất 6 ký tự.' : '',
      ...(reg ? { 'a-pw2': v => v !== $('#a-pw', f).value ? 'Mật khẩu nhập lại không khớp.' : '' } : {})
    });
    if (!ok) return;
    const email = $('#a-email', f).value.trim().toLowerCase(), pw = $('#a-pw', f).value;
    const btn = $('button[type=submit]', f); btn.disabled = true; btn.textContent = 'Đang xử lý…';
    let u = db.users.find(x => x.email === email);
    if (reg) {
      if (u) { btn.disabled = false; btn.textContent = 'Tạo tài khoản'; return fieldErr($('#a-email', f), 'Email này đã có tài khoản. Hãy đăng nhập.'); }
      const salt = uid(); u = { id: uid(), full_name: $('#a-name', f).value.trim(), email, salt, pw: await hash(pw, salt), created_at: now() };
      db.users.push(u);
    } else if (!u || u.pw !== await hash(pw, u.salt)) {
      btn.disabled = false; btn.textContent = 'Đăng nhập';
      return fieldErr($('#a-pw', f), 'Email hoặc mật khẩu không đúng.');
    }
    db.session = u.id; save(); applyTheme();
    toast(reg ? 'Đã tạo tài khoản. Hãy tạo danh thiếp của bạn.' : 'Đăng nhập thành công.', 'ok');
    go(pending ? 'preview' : reg ? 'edit' : 'home');
  };
  $('#demo', main).onclick = async () => {
    let u = db.users.find(x => x.email === 'demo@danhthiep.vn');
    if (!u) {
      const salt = uid(); u = { id: uid(), full_name: 'Hoàng Thế Mạnh', email: 'demo@danhthiep.vn', salt, pw: await hash('123456', salt), created_at: now() };
      db.users.push(u); db.session = u.id;
      db.cards.push({ card_id: uid(), user_id: u.id, full_name: u.full_name, title: 'Sinh viên An toàn thông tin', company: 'Học viện Kỹ thuật Mật mã', phone: '0987 654 321', email: 'demo@danhthiep.vn', address: 'Hà Nội', website: 'https://github.com', links: [], avatar: '', updated_at: now() });
      seed(12);
    }
    db.session = u.id; save(); applyTheme(); toast('Đang dùng tài khoản mẫu (mật khẩu 123456).', 'ok'); go(pending ? 'preview' : 'home');
  };
}
VIEWS.login = { title: () => 'Đăng nhập', html: () => authView('login'), bind: m => authBind(m, 'login') };
VIEWS.register = { title: () => 'Đăng ký', html: () => authView('register'), bind: m => authBind(m, 'register') };

/* --- Tổng quan --- */
VIEWS.home = {
  title: () => 'Tổng quan',
  html() {
    cur = null;
    const u = me(), c = myCard(), cs = myContacts();
    const recent = [...cs].sort((a, b) => b.saved_at - a.saved_at).slice(0, 5);
    return `<div class="head"><div><p class="muted" style="margin:0">Xin chào,</p><h1>${esc(u.full_name)}</h1></div></div>
    <div class="hero"><div>
      <div class="quick">
        <a class="qa primary" href="#connect-scan">${icon.scan}<span>Quét mã QR<br><small>Nhận danh thiếp của bạn bè</small></span></a>
        <a class="qa" href="#connect-share">${icon.qr}<span>Mã QR của tôi<br><small>Cho người khác quét</small></span></a>
        <a class="qa" href="#connect-nfc">${icon.nfc}<span>Chạm NFC<br><small>Đọc hoặc ghi thẻ</small></span></a>
      </div>
      <div class="stats"><div class="stat"><b>${cs.length}</b><span>Liên hệ</span></div><div class="stat"><b>${cs.filter(x => x.is_favorite).length}</b><span>Yêu thích</span></div><div class="stat"><b>${myGroups().length}</b><span>Nhóm</span></div></div>
    </div><div>${c ? `<a href="#mycard" style="text-decoration:none">${bcard(c, c.avatar)}</a>` : `<div class="card empty">${icon.card}<h2>Bạn chưa có danh thiếp</h2><p>Tạo danh thiếp để bạn bè có thể quét và lưu thông tin của bạn.</p><a class="btn" href="#edit">Tạo danh thiếp</a></div>`}</div></div>
    <section class="card"><div class="head" style="margin-bottom:8px"><h2 style="margin:0">Mới lưu gần đây</h2><a class="btn link" href="#contacts">Xem danh bạ</a></div>
    ${recent.length ? `<ul class="list">${recent.map(itemHtml).join('')}</ul>` : `<div class="empty">${icon.people}<p>Danh bạ đang trống. Quét mã QR của bạn bè để thêm liên hệ đầu tiên.</p><a class="btn accent" href="#connect-scan">Quét mã QR</a></div>`}</section>`;
  }
};
const itemHtml = c => `<li><a class="item" href="#contact-${esc(c.contact_id)}" ${cur === c.contact_id ? 'aria-current="true"' : ''}>${avatar(c.display_name)}<span class="meta"><span class="nm">${esc(c.display_name)}</span><span class="sub">${esc([c.data.title, c.data.company].filter(Boolean).join(' · ') || c.data.phone || c.data.email || '—')}</span></span>${c.is_favorite ? '<span class="star" aria-label="Yêu thích">★</span>' : ''}</a></li>`;
let cur = null;

/* --- Danh bạ & chi tiết --- */
let q = '', filt = 'all';
function filtered() {
  const k = norm(q);
  return myContacts().filter(c => (filt === 'all' || (filt === 'fav' ? c.is_favorite : c.group_id === filt)) &&
    (!k || norm([c.display_name, c.data.company, c.data.title, c.data.email, c.data.phone, c.note].join(' ')).includes(k)))
    .sort((a, b) => a.display_name.split(' ').pop().localeCompare(b.display_name.split(' ').pop(), 'vi') || a.display_name.localeCompare(b.display_name, 'vi'));
}
function listInner() {
  const all = myContacts(), rows = filtered();
  if (!all.length) return `<div class="empty">${icon.people}<h2>Chưa có liên hệ nào</h2><p>Quét mã QR hoặc chạm thẻ NFC để nhận danh thiếp đầu tiên.</p><a class="btn accent" href="#connect-scan">Quét mã QR</a></div>`;
  if (!rows.length) return `<div class="empty">${icon.search}<h2>Không tìm thấy kết quả</h2><p>Không có liên hệ nào khớp “${esc(q)}”${filt !== 'all' ? ' trong bộ lọc đang chọn' : ''}.</p><button class="btn ghost" id="clear">Xóa bộ lọc</button></div>`;
  return `<p class="small muted" style="margin:4px 0 8px">${rows.length} liên hệ</p><ul class="list">${rows.map(itemHtml).join('')}</ul>`;
}
function contactsView(id) {
  cur = id || null;
  const c = id && myContacts().find(x => x.contact_id === id);
  const chips = [['all', 'Tất cả'], ['fav', '★ Yêu thích'], ...myGroups().map(g => [g.group_id, g.group_name])];
  return `<div class="head"><h1>Danh bạ</h1><a class="btn accent" href="#connect-scan">${icon.scan}Thêm liên hệ</a></div>
  <div class="split ${c ? 'has-detail' : ''}">
    <section class="card list-pane" aria-label="Danh sách liên hệ">
      <label class="sr" for="q">Tìm kiếm liên hệ</label>
      <input class="in" id="q" type="search" placeholder="Tìm theo tên, công ty, chức danh…" value="${esc(q)}" autocomplete="off">
      <div class="chips" role="group" aria-label="Lọc" style="margin-top:12px">${chips.map(([k, l]) => `<button class="chip" data-f="${esc(k)}" aria-pressed="${filt === k}">${esc(l)}</button>`).join('')}</div>
      <div id="rows">${listInner()}</div>
    </section>
    <section class="detail-pane" aria-live="polite">${c ? detailHtml(c) : id ? `<div class="card empty"><h2>Không tìm thấy liên hệ</h2><p>Liên hệ này có thể đã bị xóa.</p><a class="btn ghost" href="#contacts">Về danh bạ</a></div>` : `<div class="card empty only-wide">${icon.card}<p>Chọn một liên hệ để xem chi tiết.</p></div>`}</section>
  </div>
  <style>@media(max-width:1023px){.split.has-detail .list-pane{display:none}.split:not(.has-detail) .detail-pane{display:none}}</style>`;
}
function detailHtml(c) {
  const gs = myGroups();
  return `<article class="card">
    <a class="btn link back-narrow" href="#contacts">${icon.back}Danh bạ</a>
    <div class="row" style="gap:16px;margin:8px 0 20px">${avatar(c.display_name, '', 'lg')}<div><h2 style="margin:0">${esc(c.display_name)}</h2><p class="muted" style="margin:0">${esc([c.data.title, c.data.company].filter(Boolean).join(' · '))}</p></div></div>
    <div class="row" style="margin-bottom:20px">
      <button class="btn ${c.is_favorite ? 'accent' : 'ghost'}" id="fav" aria-pressed="${c.is_favorite}">${c.is_favorite ? '★ Đã yêu thích' : '☆ Yêu thích'}</button>
      ${c.data.phone ? `<a class="btn ghost" href="tel:${esc(c.data.phone.replace(/[^\d+]/g, ''))}">Gọi</a>` : ''}
      ${c.data.email ? `<a class="btn ghost" href="mailto:${esc(c.data.email)}">Gửi email</a>` : ''}
    </div>
    ${infoList(c.data)}
    <hr>
    <label class="f"><span>Nhóm</span><select class="in" id="grp"><option value="">Không thuộc nhóm</option>${gs.map(g => `<option value="${esc(g.group_id)}" ${c.group_id === g.group_id ? 'selected' : ''}>${esc(g.group_name)}</option>`).join('')}<option value="__new">+ Tạo nhóm mới…</option></select></label>
    <label class="f"><span>Ghi chú riêng</span><textarea class="in" id="note" placeholder="Ví dụ: gặp ở hội thảo UI/UX tháng 12">${esc(c.note)}</textarea><span class="hint">Ghi chú chỉ hiển thị với bạn, không thay đổi danh thiếp gốc.</span></label>
    <div class="row" style="justify-content:space-between"><button class="btn" id="save-note">Lưu ghi chú</button><button class="btn link" id="del" style="color:var(--err)">Xóa khỏi danh bạ</button></div>
    <p class="small muted" style="margin-top:16px">Lưu lúc ${fmt(c.saved_at)} · qua ${esc(c.source || 'QR')}</p>
  </article><style>@media(min-width:1024px){.back-narrow{display:none}}</style>`;
}
VIEWS.contacts = { title: () => 'Danh bạ', html: () => contactsView(null), bind: m => contactsBind(m, null) };
VIEWS.contact = { title: () => 'Chi tiết liên hệ', html: id => contactsView(id), bind: (m, id) => contactsBind(m, id) };
function contactsBind(main, id) {
  const rows = $('#rows', main); let t;
  const redraw = () => { rows.innerHTML = listInner(); $('#clear', rows) && ($('#clear', rows).onclick = () => { q = ''; filt = 'all'; route(); }); };
  $('#q', main).oninput = e => { clearTimeout(t); t = setTimeout(() => { q = e.target.value; redraw(); }, 120); };
  $$('[data-f]', main).forEach(b => b.onclick = () => { filt = b.dataset.f; $$('[data-f]', main).forEach(x => x.setAttribute('aria-pressed', x === b)); redraw(); });
  redraw();
  const c = id && myContacts().find(x => x.contact_id === id); if (!c) return;
  $('#fav', main).onclick = () => { c.is_favorite = !c.is_favorite; save(); toast(c.is_favorite ? 'Đã thêm vào Yêu thích.' : 'Đã bỏ khỏi Yêu thích.', 'ok'); route(); };
  $('#grp', main).onchange = e => {
    if (e.target.value === '__new') return newGroup(g => { c.group_id = g.group_id; save(); route(); }, () => { e.target.value = c.group_id || ''; });
    c.group_id = e.target.value || null; save(); toast('Đã chuyển nhóm.', 'ok'); redraw();
  };
  $('#save-note', main).onclick = () => { c.note = $('#note', main).value.trim(); save(); toast('Đã lưu ghi chú.', 'ok'); };
  $('#del', main).onclick = () => confirmBox('Xóa liên hệ?', `<b>${esc(c.display_name)}</b> sẽ bị xóa khỏi danh bạ của bạn. Danh thiếp gốc của người này không bị ảnh hưởng.`, 'Xóa liên hệ', () => {
    db.contacts = db.contacts.filter(x => x !== c); save(); toast('Đã xóa liên hệ khỏi danh bạ.', 'ok'); go('contacts');
  });
}
function newGroup(done, cancel) {
  modal(`<h2 id="modal-title">Tạo nhóm mới</h2><form id="gf" novalidate><label class="f"><span>Tên nhóm</span><input class="in" id="g-name" autofocus placeholder="Ví dụ: Đồng nghiệp"></label><div class="row"><button type="button" class="btn ghost" data-close>Hủy</button><button class="btn">Tạo nhóm</button></div></form>`, (box, close) => {
    $$('[data-close]', box).forEach(b => b.addEventListener('click', () => cancel?.()));
    $('#gf', box).onsubmit = e => {
      e.preventDefault(); const n = $('#g-name', box).value.trim();
      if (!fieldErr($('#g-name', box), !n ? 'Vui lòng nhập tên nhóm.' : myGroups().some(g => norm(g.group_name) === norm(n)) ? 'Nhóm này đã tồn tại.' : '')) return;
      const g = { group_id: uid(), owner_user_id: db.session, group_name: n, created_at: now() }; db.groups.push(g); save(); close(); toast('Đã tạo nhóm “' + n + '”.', 'ok'); done(g);
    };
  });
}

/* --- Danh thiếp của tôi --- */
VIEWS.mycard = {
  title: () => 'Danh thiếp của tôi',
  html() {
    const c = myCard(), s = settings().share;
    if (!c) return `<div class="head"><h1>Danh thiếp của tôi</h1></div><div class="card empty">${icon.card}<h2>Bạn chưa có danh thiếp</h2><p>Danh thiếp gồm họ tên, chức danh, đơn vị và các thông tin liên hệ bạn muốn chia sẻ.</p><a class="btn" href="#edit">Tạo danh thiếp</a></div>`;
    const labels = { title: 'Chức danh', company: 'Đơn vị', phone: 'Điện thoại', email: 'Email', address: 'Địa chỉ', website: 'Website', links: 'Liên kết' };
    return `<div class="head"><h1>Danh thiếp của tôi</h1><div class="row"><a class="btn ghost" href="#edit">Chỉnh sửa</a><a class="btn accent" href="#connect-share">${icon.share}Chia sẻ</a></div></div>
    <div class="grid g2"><div>${bcard(c, c.avatar)}<p class="small muted" style="margin-top:12px">Cập nhật lúc ${fmt(c.updated_at)}</p></div>
    <section class="card"><h2>Thông tin đầy đủ</h2>${infoList(c)}<hr><h3>Được chia sẻ khi người khác quét</h3>
    <p class="small">${Object.entries(labels).map(([k, l]) => `<span class="badge ${s[k] ? 'ok' : ''}" style="margin:0 6px 6px 0">${l}${s[k] ? '' : ' (ẩn)'}</span>`).join('')}</p>
    <a class="btn link" href="#settings" style="padding:0">Thay đổi quyền chia sẻ</a></section></div>`;
  }
};
VIEWS.edit = {
  title: () => myCard() ? 'Chỉnh sửa danh thiếp' : 'Tạo danh thiếp',
  html() {
    const c = myCard() || { full_name: me().full_name, email: me().email, links: [] };
    const f = (id, label, val, attrs = '', hint = '') => `<label class="f"><span>${label}</span><input class="in" id="${id}" value="${esc(val)}" ${attrs}>${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
    return `<div class="head"><div><a class="btn link" href="#mycard" style="padding:0">${icon.back}Danh thiếp</a><h1>${myCard() ? 'Chỉnh sửa danh thiếp' : 'Tạo danh thiếp'}</h1></div></div>
    <div class="grid g2"><form class="card" id="cf" novalidate>
      <h2>Thông tin cơ bản</h2>
      <div class="row" style="margin-bottom:16px"><span id="av-prev">${avatar(c.full_name, c.avatar, 'lg')}</span><div><label class="btn ghost" for="av">${icon.img}Chọn ảnh đại diện</label><input id="av" type="file" accept="image/*" class="sr">${c.avatar ? '<button type="button" class="btn link" id="av-del">Xóa ảnh</button>' : ''}<span class="hint">Ảnh được thu nhỏ về 160 px để tải nhanh.</span></div></div>
      ${f('c-name', 'Họ và tên *', c.full_name, 'autocomplete="name" required')}
      ${f('c-title', 'Chức danh', c.title || '', 'autocomplete="organization-title"')}
      ${f('c-company', 'Đơn vị / công ty', c.company || '', 'autocomplete="organization"')}
      <h2 style="margin-top:8px">Liên hệ</h2>
      ${f('c-phone', 'Số điện thoại', c.phone || '', 'type="tel" inputmode="tel" autocomplete="tel"', 'Ví dụ: 0912 345 678 hoặc +84 912 345 678')}
      ${f('c-email', 'Email', c.email || '', 'type="email" inputmode="email" autocomplete="email"')}
      ${f('c-web', 'Website', c.website || '', 'type="url" inputmode="url" placeholder="https://"')}
      ${f('c-addr', 'Địa chỉ', c.address || '', 'autocomplete="street-address"')}
      <label class="f"><span>Liên kết khác</span><textarea class="in" id="c-links" placeholder="Mỗi dòng một liên kết, ví dụ trang Facebook, LinkedIn, GitHub">${esc((c.links || []).join('\n'))}</textarea></label>
      <div class="row"><button class="btn" id="c-save">Lưu danh thiếp</button><a class="btn ghost" href="#mycard">Hủy</a></div>
    </form><div><h2>Xem trước</h2><div id="live"></div><p class="small muted" style="margin-top:12px">Bản xem trước cập nhật khi bạn nhập.</p></div></div>`;
  },
  bind(main) {
    const form = $('#cf', main); let av = myCard()?.avatar || '';
    const data = () => ({ full_name: $('#c-name').value.trim() || 'Họ và tên', title: $('#c-title').value.trim(), company: $('#c-company').value.trim(), phone: $('#c-phone').value.trim(), email: $('#c-email').value.trim(), website: $('#c-web').value.trim(), address: $('#c-addr').value.trim() });
    const live = () => $('#live', main).innerHTML = bcard(data(), av);
    form.oninput = live; live();
    $('#av', main).onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      if (!file.type.startsWith('image/')) return toast('Vui lòng chọn tệp ảnh.', 'err');
      try { av = await shrink(file, 160); $('#av-prev').innerHTML = avatar('', av, 'lg'); live(); } catch { toast('Không đọc được ảnh này.', 'err'); }
    };
    $('#av-del', main) && ($('#av-del', main).onclick = () => { av = ''; $('#av-prev').innerHTML = avatar(data().full_name, '', 'lg'); live(); });
    form.onsubmit = e => {
      e.preventDefault();
      const ok = validate(form, {
        'c-name': v => v.length < 2 ? 'Vui lòng nhập họ và tên (ít nhất 2 ký tự).' : v.length > 60 ? 'Họ tên tối đa 60 ký tự.' : '',
        'c-phone': v => v && (!RX.phone.test(v) || v.replace(/\D/g, '').length < 9) ? 'Số điện thoại chưa hợp lệ.' : '',
        'c-email': v => v && !RX.email.test(v) ? 'Email chưa đúng định dạng, ví dụ: ten@gmail.com.' : '',
        'c-web': v => v && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+\S*$/i.test(v) ? 'Website chưa hợp lệ, ví dụ: https://ten-cua-ban.vn' : ''
      });
      if (!ok) return toast('Vui lòng kiểm tra các trường được đánh dấu.', 'err');
      const btn = $('#c-save', main); btn.disabled = true; btn.textContent = 'Đang lưu…';
      const d = data(); if (d.website && !/^https?:\/\//i.test(d.website)) d.website = 'https://' + d.website;
      let c = myCard(); const isNew = !c;
      if (!c) { c = { card_id: uid(), user_id: db.session }; db.cards.push(c); }
      Object.assign(c, d, { links: $('#c-links').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 5), avatar: av, updated_at: now() });
      save(); toast(isNew ? 'Đã tạo danh thiếp.' : 'Đã cập nhật danh thiếp.', 'ok'); go('mycard');
    };
  }
};
function shrink(file, size) {
  return new Promise((ok, no) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => { const s = Math.min(img.width, img.height), cv = document.createElement('canvas'); cv.width = cv.height = size; cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size); URL.revokeObjectURL(url); ok(cv.toDataURL('image/jpeg', .82)); };
    img.onerror = () => { URL.revokeObjectURL(url); no(); }; img.src = url;
  });
}

/* --- Kết nối: Quét QR / Mã của tôi / NFC --- */
const TABS = [['connect-scan', 'Quét QR'], ['connect-share', 'Mã của tôi'], ['connect-nfc', 'NFC']];
function connectShell(h, body) {
  return `<div class="head"><h1>Kết nối bạn bè</h1></div>
  <div class="seg" role="tablist" aria-label="Phương thức kết nối">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${h === k}" data-go="${k}">${l}</button>`).join('')}</div>${body}`;
}
VIEWS.connect = {
  title: () => 'Kết nối',
  html(_, h) {
    if (h === 'connect') h = 'connect-scan';
    if (h === 'connect-share') return connectShell(h, shareHtml());
    if (h === 'connect-nfc') return connectShell(h, nfcHtml());
    return connectShell('connect-scan', scanHtml());
  },
  bind(main, _, h) {
    $$('[data-go]', main).forEach(b => b.onclick = () => go(b.dataset.go));
    if (h === 'connect-share') shareBind(main); else if (h === 'connect-nfc') nfcBind(main); else scanBind(main);
  }
};

function scanHtml() {
  return `<div class="grid g2"><div>
    <div class="scanner" id="scanner"><div class="msg" id="scan-msg"><p>Camera chưa bật.</p><button class="btn accent" id="cam">${icon.scan}Bật camera để quét</button><p class="small" style="margin-top:12px;opacity:.8">Ứng dụng chỉ dùng camera để đọc mã QR, không lưu hình ảnh.</p></div></div>
  </div><div>
    <section class="card"><h2>Cách khác</h2>
      <p class="muted">Nếu không dùng được camera, hãy chọn ảnh chụp mã QR hoặc dán liên kết danh thiếp.</p>
      <label class="btn ghost block" for="qr-img">${icon.img}Chọn ảnh mã QR</label><input id="qr-img" type="file" accept="image/*" class="sr">
      <form id="paste" novalidate style="margin-top:16px"><label class="f"><span>Dán liên kết danh thiếp</span><input class="in" id="p-url" placeholder="https://…#share-…" autocomplete="off"></label><button class="btn ghost block">Mở liên kết</button></form>
    </section>
    <div class="notice info" style="margin-top:16px"><p>Quét mã chỉ hiển thị <b>bản xem trước</b>. Danh thiếp chỉ được thêm vào danh bạ khi bạn chọn “Lưu vào danh bạ”.</p></div>
  </div></div>`;
}
function handleText(text, source, ms) {
  const r = inspect(text);
  logScan(source, r.status, ms);
  pending = { ...r, source, at: now(), ms };
  go('preview');
}
async function decodeImage(src) {
  const d = await getDetector();
  if (d) { try { const r = await d.detect(src); if (r[0]) return r[0].rawValue; } catch {} }
  const jsQR = await loadJsQR();
  const w = src.videoWidth || src.width, hh = src.videoHeight || src.height, k = Math.min(1, 900 / Math.max(w, hh));
  const cv = decodeImage.cv ||= document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(hh * k);
  const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(src, 0, 0, cv.width, cv.height);
  const id = ctx.getImageData(0, 0, cv.width, cv.height);
  const opt = { inversionAttempts: src.videoWidth ? 'dontInvert' : 'attemptBoth' };
  return jsQR(id.data, id.width, id.height, opt)?.data || jsQR(stretch(id.data), id.width, id.height, opt)?.data || null;
}
/* Tăng tương phản (kéo giãn mức xám 1%–99%) giúp đọc mã khi thiếu sáng hoặc màn hình hiển thị mã quá tối. */
function stretch(d) {
  const n = d.length / 4, g = new Uint8Array(n), h = new Uint32Array(256);
  for (let i = 0; i < n; i++) { const v = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8; g[i] = v; h[v]++; }
  let lo = 0, hi = 255, c = 0;
  for (let v = 0; v < 256; v++) { c += h[v]; if (c > n * .01) { lo = v; break; } }
  c = 0; for (let v = 255; v >= 0; v--) { c += h[v]; if (c > n * .01) { hi = v; break; } }
  const k = 255 / Math.max(1, hi - lo), o = new Uint8ClampedArray(d.length);
  for (let i = 0; i < n; i++) { const v = (g[i] - lo) * k; o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v; o[i * 4 + 3] = 255; }
  return o;
}
function scanBind(main) {
  const box = $('#scanner', main), msg = $('#scan-msg', main);
  let stream, timer, alive = true;
  const stop = () => { alive = false; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()); stream = null; };
  cleanup.push(stop);
  const fail = (title, text, retry = true) => { stop(); alive = true; $$('video,.frame,.line', box).forEach(x => x.remove()); msg.hidden = false; msg.innerHTML = `<p><b>${title}</b></p><p class="small">${text}</p>${retry ? `<button class="btn accent" id="cam">Thử lại</button>` : ''}`; $('#cam', msg) && ($('#cam', msg).onclick = start); };
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) return fail('Không thể mở camera', window.isSecureContext ? 'Trình duyệt hoặc khung xem này không cho phép dùng camera. Hãy mở ứng dụng trực tiếp trên trình duyệt, hoặc chọn ảnh mã QR ở bên cạnh.' : 'Camera chỉ hoạt động khi trang chạy qua HTTPS. Hãy chọn ảnh mã QR ở bên cạnh.', false);
    msg.innerHTML = '<div class="skel" style="width:180px"></div><p class="small">Đang mở camera…</p>';
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }); }
    catch (e) {
      const n = e?.name;
      if (n === 'NotAllowedError' || n === 'SecurityError') return fail('Quyền camera bị từ chối', 'Mở cài đặt trang của trình duyệt (biểu tượng ổ khóa cạnh thanh địa chỉ) → Camera → Cho phép, rồi bấm Thử lại. Bạn cũng có thể chọn ảnh mã QR.');
      if (n === 'NotFoundError' || n === 'OverconstrainedError') return fail('Không tìm thấy camera', 'Thiết bị này không có camera khả dụng. Hãy chọn ảnh mã QR ở bên cạnh.', false);
      if (n === 'NotReadableError') return fail('Camera đang bận', 'Một ứng dụng khác đang dùng camera. Hãy đóng ứng dụng đó rồi thử lại.');
      return fail('Không thể mở camera', 'Đã xảy ra lỗi khi bật camera. Hãy thử lại hoặc chọn ảnh mã QR.');
    }
    if (!alive) return stop();
    msg.hidden = true;
    box.insertAdjacentHTML('afterbegin', '<video playsinline muted aria-label="Hình ảnh camera"></video><div class="frame" aria-hidden="true"></div><div class="line" aria-hidden="true"></div>');
    const v = $('video', box); v.srcObject = stream; await v.play().catch(() => {});
    const t0 = performance.now();
    const tick = async () => {
      if (!alive || !stream) return;
      if (v.readyState >= 2) {
        let text = null; try { text = await decodeImage(v); } catch { return fail('Không tải được bộ đọc mã', 'Kiểm tra kết nối mạng rồi thử lại.'); }
        if (text && alive) { const ms = performance.now() - t0; navigator.vibrate?.(60); stop(); console.info('[Thực nghiệm] Thời gian nhận mã QR:', Math.round(ms), 'ms'); return handleText(text, 'QR (camera)', ms); }
      }
      timer = setTimeout(tick, 180);
    };
    tick();
  }
  $('#cam', main).onclick = start;
  $('#qr-img', main).onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const t0 = performance.now();
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(f); });
      const text = await decodeImage(img);
      if (!text) { logScan('QR (ảnh)', 'no_code', performance.now() - t0); return toast('Không tìm thấy mã QR trong ảnh. Hãy chọn ảnh rõ nét hơn.', 'err'); }
      handleText(text, 'QR (ảnh)', performance.now() - t0);
    } catch { toast('Không đọc được ảnh này.', 'err'); }
  };
  $('#paste', main).onsubmit = e => { e.preventDefault(); const v = $('#p-url', main).value.trim(); if (!fieldErr($('#p-url', main), v ? '' : 'Vui lòng dán liên kết danh thiếp.')) return; handleText(v, 'Liên kết'); };
}

function shareHtml() {
  const c = myCard();
  if (!c) return `<div class="card empty">${icon.card}<h2>Bạn chưa có danh thiếp</h2><p>Tạo danh thiếp trước khi chia sẻ mã QR.</p><a class="btn" href="#edit">Tạo danh thiếp</a></div>`;
  const t = activeToken(), url = shareUrl(cardPayload(c, t));
  return `<div class="grid g2"><div class="card" style="text-align:center">
    <div class="qrbox" id="qr">${qrSvg(url)}</div>
    <h2 style="margin:16px 0 4px">${esc(c.full_name)}</h2><p class="muted small">Đưa mã này cho bạn bè quét bằng ứng dụng</p>
    <div class="row" style="justify-content:center"><button class="btn" id="copy">Sao chép liên kết</button>${navigator.share ? '<button class="btn ghost" id="wshare">' + icon.share + 'Chia sẻ</button>' : ''}<button class="btn ghost" id="dl">Tải ảnh QR</button></div>
  </div><section class="card"><h2>Thông tin mã chia sẻ</h2>
    <dl class="info"><dt>Tạo lúc</dt><dd>${fmt(t.created_at)}</dd><dt>Hiệu lực</dt><dd>${t.expires_at ? 'Đến ' + fmt(t.expires_at) : 'Không giới hạn'}</dd><dt>Mã</dt><dd><code>${esc(t.token_value)}</code></dd></dl>
    <hr><p class="small muted">Thu hồi khi bạn không muốn mã cũ tiếp tục được dùng. Một mã mới sẽ được tạo ngay.</p>
    <div class="row"><button class="btn ghost" id="renew">Tạo mã mới</button><button class="btn link" id="revoke" style="color:var(--err)">Thu hồi mã này</button></div>
    <p class="small muted" style="margin-top:12px">Bản demo không có máy chủ nên việc thu hồi được ghi nhận trên trình duyệt này.</p>
  </section></div>`;
}
function shareBind(main) {
  const c = myCard(); if (!c) return;
  const url = () => shareUrl(cardPayload(c, activeToken()));
  $('#copy', main).onclick = async () => { try { await navigator.clipboard.writeText(url()); toast('Đã sao chép liên kết danh thiếp.', 'ok'); } catch { modal(`<h2 id="modal-title">Liên kết danh thiếp</h2><p class="small">Trình duyệt không cho sao chép tự động. Hãy chọn và sao chép:</p><textarea class="in" readonly autofocus>${esc(url())}</textarea><div class="row"><button class="btn" data-close>Đóng</button></div>`); } };
  $('#wshare', main) && ($('#wshare', main).onclick = () => navigator.share({ title: 'Danh thiếp ' + c.full_name, url: url() }).catch(() => {}));
  $('#dl', main).onclick = () => {
    const svg = $('#qr svg', main); if (!svg) return;
    const img = new Image(), s = new XMLSerializer().serializeToString(svg);
    img.onload = () => { const cv = document.createElement('canvas'); cv.width = cv.height = 720; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 720, 720); x.drawImage(img, 0, 0, 720, 720);
      try { const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'ma-qr-danh-thiep.png'; document.body.append(a); a.click(); a.remove(); toast('Đã tải ảnh mã QR.', 'ok'); } catch { toast('Trình duyệt không cho tải tệp. Hãy chụp màn hình mã QR.', 'err'); } };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  };
  const revoke = renew => { const t = activeToken(false); if (t) t.revoked_at = now(); save(); activeToken(); toast(renew ? 'Đã tạo mã mới; mã cũ không còn hiệu lực.' : 'Đã thu hồi mã cũ và tạo mã mới.', 'ok'); route(); };
  $('#renew', main).onclick = () => revoke(true);
  $('#revoke', main).onclick = () => confirmBox('Thu hồi mã chia sẻ?', 'Những người quét mã hoặc mở liên kết cũ sẽ nhận thông báo mã đã bị thu hồi.', 'Thu hồi', () => revoke(false));
}

const NFC_OK = 'NDEFReader' in window;
function nfcHtml() {
  if (!NFC_OK) return `<div class="card" style="text-align:center"><div class="nfc-ring">${icon.nfc}</div><h2>Thiết bị hoặc trình duyệt chưa hỗ trợ NFC</h2>
    <p class="muted">Web NFC chỉ hoạt động trên Chrome cho Android, khi trang chạy qua HTTPS và điện thoại có NFC. Trên iPhone và máy tính, hãy dùng mã QR.</p>
    <div class="row" style="justify-content:center"><button class="btn accent" data-go="connect-scan">${icon.scan}Quét mã QR</button><button class="btn ghost" data-go="connect-share">Mã QR của tôi</button></div>
    <div class="row" style="justify-content:center;margin-top:16px"><button class="btn ghost" disabled>Đọc thẻ NFC</button><button class="btn ghost" disabled>Ghi thẻ NFC</button></div></div>`;
  return `<div class="grid g2"><div class="card" style="text-align:center"><div class="nfc-ring" id="ring">${icon.nfc}</div><h2 id="nfc-t">Sẵn sàng</h2><p class="muted" id="nfc-d">Chọn đọc thẻ để nhận danh thiếp, hoặc ghi liên kết danh thiếp của bạn vào một thẻ NFC trống.</p>
    <div class="row" style="justify-content:center"><button class="btn accent" id="n-read">${icon.nfc}Đọc thẻ NFC</button><button class="btn ghost" id="n-write" ${myCard() ? '' : 'disabled'}>Ghi danh thiếp vào thẻ</button><button class="btn link" id="n-stop" hidden>Dừng</button></div></div>
    <section class="card"><h2>Lưu ý khi dùng NFC</h2><p>Bật NFC trong Cài đặt Android, mở khóa màn hình và giữ trang này đang hiển thị.</p><p>Chạm thẻ vào mặt lưng điện thoại, gần vị trí camera, giữ yên khoảng 1–2 giây.</p><p class="muted small">Thẻ NFC chỉ chứa liên kết chia sẻ, không chứa trực tiếp thông tin cá nhân. Web NFC không truyền dữ liệu trực tiếp giữa hai điện thoại.</p></section></div>`;
}
function nfcBind(main) {
  if (!NFC_OK) return;
  let ac = null;
  const ui = (on, title, desc) => { $('#ring', main).classList.toggle('on', on); $('#nfc-t', main).textContent = title; $('#nfc-d', main).textContent = desc; $('#n-stop', main).hidden = !on; $('#n-read', main).disabled = on; $('#n-write', main).disabled = on || !myCard(); };
  const stop = () => { ac?.abort(); ac = null; };
  cleanup.push(stop);
  const err = e => {
    stop(); const n = e?.name;
    if (n === 'NotAllowedError') ui(false, 'Quyền NFC bị từ chối', 'Cho phép trang dùng NFC trong cài đặt trang của Chrome, hoặc dùng mã QR thay thế.');
    else if (n === 'NotSupportedError') ui(false, 'Không dùng được NFC', 'Điện thoại không có NFC hoặc NFC đang tắt. Hãy bật NFC trong Cài đặt Android rồi thử lại.');
    else if (n === 'NotReadableError') ui(false, 'NFC đang bận hoặc đã tắt', 'Bật NFC trong Cài đặt Android, đóng ứng dụng khác đang dùng NFC rồi thử lại.');
    else if (n !== 'AbortError') ui(false, 'Không thể dùng NFC', 'Đã xảy ra lỗi. Hãy thử lại hoặc dùng mã QR.');
  };
  $('#n-stop', main).onclick = () => { stop(); ui(false, 'Đã dừng', 'Chọn đọc hoặc ghi thẻ để tiếp tục.'); };
  $('#n-read', main).onclick = async () => {
    stop(); ac = new AbortController(); const r = new NDEFReader(); const t0 = performance.now();
    try {
      await r.scan({ signal: ac.signal });
      ui(true, 'Đang chờ chạm thẻ…', 'Đưa thẻ NFC lại gần mặt lưng điện thoại.');
      r.onreadingerror = () => ui(true, 'Chưa đọc được thẻ', 'Giữ thẻ yên hơn hoặc thử chạm lại.');
      r.onreading = e => {
        let text = '';
        for (const rec of e.message.records) {
          try { if (rec.recordType === 'url' || rec.recordType === 'absolute-url' || rec.recordType === 'text') { text = new TextDecoder(rec.encoding || 'utf-8').decode(rec.data); if (text) break; } } catch {}
        }
        const ms = performance.now() - t0; stop(); navigator.vibrate?.(60);
        if (!text) { logScan('NFC', 'empty', ms); return ui(false, 'Thẻ không chứa danh thiếp', 'Thẻ này trống hoặc không chứa liên kết danh thiếp. Hãy thử thẻ khác hoặc dùng mã QR.'); }
        handleText(text, 'NFC', ms);
      };
    } catch (e) { err(e); }
  };
  $('#n-write', main).onclick = async () => {
    stop(); ac = new AbortController(); const r = new NDEFReader();
    ui(true, 'Chạm thẻ trống để ghi…', 'Giữ thẻ NFC trống sát mặt lưng điện thoại cho đến khi có thông báo.');
    try { await r.write({ records: [{ recordType: 'url', data: shareUrl(cardPayload(myCard(), activeToken())) }] }, { signal: ac.signal }); ac = null; navigator.vibrate?.(60); ui(false, 'Đã ghi thẻ thành công', 'Người khác có thể chạm thẻ này để nhận danh thiếp của bạn.'); toast('Đã ghi danh thiếp vào thẻ NFC.', 'ok'); }
    catch (e) { err(e); }
  };
}

/* --- Xem trước & xác nhận lưu --- */
const STATUS = {
  valid: ['ok', 'Mã hợp lệ'], self: ['warn', 'Danh thiếp của bạn'], expired: ['err', 'Mã đã hết hạn'], revoked: ['err', 'Mã đã bị thu hồi'],
  foreign: ['err', 'Mã không hợp lệ'], empty: ['err', 'Không có dữ liệu']
};
VIEWS.preview = {
  title: () => 'Xem trước danh thiếp',
  html() {
    if (!pending) return `<div class="card empty"><h2>Chưa có danh thiếp để xem trước</h2><p>Hãy quét mã QR hoặc chạm thẻ NFC.</p><a class="btn accent" href="#connect-scan">Quét mã QR</a></div>`;
    const p = pending, [k, l] = STATUS[p.status];
    const head = `<div class="head"><div><a class="btn link" href="#connect-scan" style="padding:0">${icon.back}Kết nối</a><h1>Xem trước danh thiếp</h1></div><span class="badge ${k}">${l}</span></div>`;
    const meta = `<p class="small muted">Nhận qua ${esc(p.source)} lúc ${fmt(p.at)}${p.ms ? ` · thời gian nhận mã ${(p.ms / 1000).toFixed(2)} s` : ''}</p>`;
    if (p.status === 'foreign' || p.status === 'empty') return head + `<div class="card"><div class="notice err"><div><p><b>Mã này không phải danh thiếp của ứng dụng.</b></p><p class="small">Nội dung đọc được: <code>${esc((p.raw || '').slice(0, 120))}</code></p></div></div>${meta}<div class="row"><a class="btn accent" href="#connect-scan">Quét lại</a><a class="btn ghost" href="#home">Về Tổng quan</a></div></div>`;
    const d = fromPayload(p.p.c);
    const why = { expired: 'Mã chia sẻ này đã hết hạn. Hãy nhờ chủ danh thiếp tạo mã mới.', revoked: 'Chủ danh thiếp đã thu hồi mã này. Hãy nhờ họ chia sẻ mã mới.', self: 'Đây là danh thiếp của chính bạn nên không cần lưu vào danh bạ.' }[p.status];
    const dup = p.status === 'valid' && myContacts().find(c => c.card_id === p.p.c.i);
    return head + `<div class="grid g2"><div>${bcard(d)}${meta}</div><section class="card">
      ${why ? `<div class="notice ${p.status === 'self' ? '' : 'err'}"><p>${why}</p></div><div class="row"><a class="btn accent" href="#connect-scan">Quét mã khác</a><a class="btn ghost" href="#home">Về Tổng quan</a></div>` : `
      <h2>Thông tin được chia sẻ</h2>${infoList(d)}<hr>
      ${dup ? `<div class="notice"><div><p><b>Liên hệ đã có trong danh bạ.</b></p><p class="small">Bạn có thể mở liên hệ hiện tại hoặc cập nhật bằng thông tin mới nhận.</p></div></div>
        <div class="row"><a class="btn" href="#contact-${esc(dup.contact_id)}">Mở liên hệ</a><button class="btn ghost" id="upd">Cập nhật thông tin</button><button class="btn link" id="cancel">Hủy</button></div>` : `
        <label class="f"><span>Thêm vào nhóm (tùy chọn)</span><select class="in" id="p-grp"><option value="">Không thuộc nhóm</option>${myGroups().map(g => `<option value="${esc(g.group_id)}">${esc(g.group_name)}</option>`).join('')}</select></label>
        <div class="row"><button class="btn accent" id="save">Lưu vào danh bạ</button><button class="btn ghost" id="cancel">Hủy</button></div>`}`}
    </section></div>`;
  },
  bind(main) {
    if (!pending || pending.status !== 'valid') return;
    const p = pending, d = fromPayload(p.p.c);
    $('#cancel', main)?.addEventListener('click', () => { pending = null; toast('Đã hủy. Danh bạ không thay đổi.'); go('connect-scan'); });
    $('#save', main)?.addEventListener('click', e => {
      e.target.disabled = true;
      const c = { contact_id: uid(), owner_user_id: db.session, card_id: p.p.c.i, data: d, display_name: d.full_name, note: '', group_id: $('#p-grp', main).value || null, is_favorite: false, saved_at: now(), source: p.source };
      db.contacts.push(c); save(); pending = null;
      toast('Đã lưu ' + d.full_name + ' vào danh bạ.', 'ok', { href: '#contact-' + c.contact_id, label: 'Mở' }); go('contact-' + c.contact_id);
    });
    $('#upd', main)?.addEventListener('click', () => { const c = myContacts().find(x => x.card_id === p.p.c.i); c.data = d; c.display_name = d.full_name; save(); pending = null; toast('Đã cập nhật thông tin liên hệ.', 'ok'); go('contact-' + c.contact_id); });
  }
};

/* --- Cài đặt & quyền riêng tư --- */
VIEWS.settings = {
  title: () => 'Cài đặt',
  html() {
    const u = me(), s = settings();
    const sw = (k, l, d) => `<label class="switch"><span><b>${l}</b><br><span class="small muted">${d}</span></span><input type="checkbox" data-share="${k}" ${s.share[k] ? 'checked' : ''}></label>`;
    const scans = db.scans.filter(x => x.user_id === db.session).slice(0, 15);
    return `<div class="head"><h1>Cài đặt</h1></div><div class="grid g2">
    <section class="card"><h2>Quyền riêng tư khi chia sẻ</h2><p class="small muted">Họ tên luôn được chia sẻ. Các trường tắt sẽ không có trong mã QR/NFC.</p>
      ${sw('title', 'Chức danh', 'Hiển thị chức danh của bạn')}${sw('company', 'Đơn vị', 'Công ty hoặc trường học')}${sw('phone', 'Số điện thoại', 'Cho phép người nhận gọi điện')}${sw('email', 'Email', 'Địa chỉ email liên hệ')}${sw('website', 'Website', 'Trang cá nhân hoặc công ty')}${sw('address', 'Địa chỉ', 'Nên tắt nếu là địa chỉ nhà riêng')}${sw('links', 'Liên kết khác', 'Mạng xã hội, GitHub…')}
      <label class="f" style="margin-top:16px"><span>Thời hạn của mã chia sẻ mới</span><select class="in" id="exp">${[[1, '1 ngày'], [7, '7 ngày'], [30, '30 ngày'], [0, 'Không hết hạn']].map(([v, l]) => `<option value="${v}" ${s.expiryDays === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="btn ghost" id="revoke-all">Thu hồi tất cả mã chia sẻ</button>
    </section>
    <div class="grid" style="align-content:start">
    <section class="card"><h2>Tài khoản</h2><dl class="info"><dt>Họ tên</dt><dd>${esc(u.full_name)}</dd><dt>Email</dt><dd>${esc(u.email)}</dd><dt>Tham gia</dt><dd>${fmt(u.created_at)}</dd></dl>
      <label class="f" style="margin-top:16px"><span>Giao diện</span><select class="in" id="theme">${[['system', 'Theo hệ thống'], ['light', 'Sáng'], ['dark', 'Tối']].map(([v, l]) => `<option value="${v}" ${s.theme === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="btn ghost" id="logout">Đăng xuất</button></section>
    <section class="card"><h2>Nhóm liên hệ</h2>${myGroups().length ? `<ul class="list">${myGroups().map(g => `<li class="row" style="justify-content:space-between;min-height:48px"><span>${esc(g.group_name)} <span class="muted small">(${myContacts().filter(c => c.group_id === g.group_id).length})</span></span><button class="btn link" data-delg="${esc(g.group_id)}" style="color:var(--err)">Xóa</button></li>`).join('')}</ul>` : '<p class="muted">Chưa có nhóm nào.</p>'}<button class="btn ghost" id="addg">+ Tạo nhóm</button></section>
    </div></div>
    <section class="card" style="margin-top:16px"><details><summary>Công cụ thực nghiệm (Chương 4)</summary>
      <p class="small muted">Dùng để chuẩn bị dữ liệu và mã thử nghiệm cho báo cáo: danh bạ 30 liên hệ, các mã QR hết hạn / bị thu hồi / không thuộc hệ thống, và nhật ký thời gian quét.</p>
      <div class="row"><button class="btn ghost" id="seed">Thêm 30 liên hệ mẫu</button><button class="btn ghost" data-test="valid">Mã QR hợp lệ (người khác)</button><button class="btn ghost" data-test="expired">Mã QR hết hạn</button><button class="btn ghost" data-test="revoked">Mã QR bị thu hồi</button><button class="btn ghost" data-test="foreign">Mã QR ngoài hệ thống</button></div>
      <h3 style="margin-top:20px">Nhật ký quét gần đây</h3>
      ${scans.length ? `<div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr><th style="text-align:left">Thời điểm</th><th style="text-align:left">Phương thức</th><th style="text-align:left">Kết quả</th><th style="text-align:right">Thời gian (ms)</th></tr></thead><tbody>${scans.map(x => `<tr style="border-top:1px solid var(--line)"><td>${fmt(x.created_at)}</td><td>${esc(x.method)}</td><td>${esc(STATUS[x.result]?.[1] || x.result)}</td><td style="text-align:right">${x.ms ?? '—'}</td></tr>`).join('')}</tbody></table></div><button class="btn link" id="csv" style="padding:0">Sao chép nhật ký (CSV)</button>` : '<p class="muted small">Chưa có lượt quét nào.</p>'}
      <hr><button class="btn danger" id="wipe">Xóa toàn bộ dữ liệu trên trình duyệt</button>
    </details></section>`;
  },
  bind(main) {
    const s = settings();
    $$('[data-share]', main).forEach(i => i.onchange = () => { s.share[i.dataset.share] = i.checked; save(); toast('Đã cập nhật quyền chia sẻ.', 'ok'); });
    $('#exp', main).onchange = e => { s.expiryDays = +e.target.value; save(); toast('Áp dụng cho mã chia sẻ được tạo sau thời điểm này.', 'ok'); };
    $('#revoke-all', main).onclick = () => confirmBox('Thu hồi tất cả mã?', 'Mọi mã QR, liên kết và thẻ NFC đã chia sẻ trước đây sẽ không còn hiệu lực.', 'Thu hồi tất cả', () => { const c = myCard(); db.tokens.filter(t => c && t.card_id === c.card_id && !t.revoked_at).forEach(t => t.revoked_at = now()); save(); toast('Đã thu hồi tất cả mã chia sẻ.', 'ok'); });
    $('#theme', main).onchange = e => { s.theme = e.target.value; save(); applyTheme(); };
    $('#logout', main).onclick = () => { db.session = null; save(); pending = null; q = ''; filt = 'all'; applyTheme(); toast('Đã đăng xuất.'); go('login'); };
    $('#addg', main).onclick = () => newGroup(() => route());
    $$('[data-delg]', main).forEach(b => b.onclick = () => confirmBox('Xóa nhóm?', 'Các liên hệ trong nhóm vẫn được giữ lại trong danh bạ.', 'Xóa nhóm', () => { const id = b.dataset.delg; db.groups = db.groups.filter(g => g.group_id !== id); db.contacts.forEach(c => { if (c.group_id === id) c.group_id = null; }); save(); if (filt === id) filt = 'all'; route(); }));
    $('#seed', main).onclick = () => { seed(30); save(); toast('Đã thêm 30 liên hệ mẫu.', 'ok', { href: '#contacts', label: 'Xem' }); };
    $$('[data-test]', main).forEach(b => b.onclick = () => testQr(b.dataset.test));
    $('#csv', main) && ($('#csv', main).onclick = async () => {
      const rows = [['thoi_diem', 'phuong_thuc', 'ket_qua', 'thoi_gian_ms'], ...db.scans.filter(x => x.user_id === db.session).map(x => [new Date(x.created_at).toISOString(), x.method, x.result, x.ms ?? ''])].map(r => r.join(',')).join('\n');
      try { await navigator.clipboard.writeText(rows); toast('Đã sao chép nhật ký.', 'ok'); } catch { modal(`<h2 id="modal-title">Nhật ký quét (CSV)</h2><textarea class="in" readonly autofocus style="min-height:200px">${esc(rows)}</textarea><div class="row"><button class="btn" data-close>Đóng</button></div>`); }
    });
    $('#wipe', main).onclick = () => confirmBox('Xóa toàn bộ dữ liệu?', 'Tất cả tài khoản, danh thiếp và danh bạ trên trình duyệt này sẽ bị xóa vĩnh viễn và không thể khôi phục.', 'Xóa vĩnh viễn', () => { db = blank(); save(); pending = null; applyTheme(); go('login'); });
  }
};
function testQr(kind) {
  let text, label;
  const fake = { card_id: 'test' + uid().slice(0, 6), full_name: 'Lê Thu Hà', title: 'Kỹ sư phần mềm', company: 'Công ty Sao Việt', phone: '0903 222 111', email: 'thuha@example.com', website: 'https://example.com', links: [] };
  if (kind === 'foreign') { text = 'https://example.com/khuyen-mai'; label = 'Mã QR ngoài hệ thống (QR-04)'; }
  else {
    const t = { token_value: uid().slice(0, 10), expires_at: kind === 'expired' ? now() - 864e5 : now() + 30 * 864e5 };
    if (kind === 'revoked') { db.tokens.push({ token_id: uid(), card_id: fake.card_id, token_value: t.token_value, created_at: now(), expires_at: t.expires_at, revoked_at: now() }); save(); }
    text = shareUrl(cardPayload(fake, t, DEFAULT_SHARE));
    label = { valid: 'Mã QR hợp lệ (QR-01)', expired: 'Mã QR đã hết hạn (QR-02)', revoked: 'Mã QR đã bị thu hồi (QR-03)' }[kind];
  }
  modal(`<h2 id="modal-title">${label}</h2><p class="small muted">Quét mã này bằng thiết bị khác đang mở ứng dụng, hoặc bấm “Mô phỏng quét” để thử ngay trên máy này.</p><div class="qrbox">${qrSvg(text)}</div><div class="row"><button class="btn ghost" data-close>Đóng</button><button class="btn accent" id="sim">Mô phỏng quét</button></div>`,
    (box, close) => $('#sim', box).onclick = () => { close(); handleText(text, 'Mô phỏng'); });
}

/* ---------- Dữ liệu mẫu ---------- */
function seed(n) {
  const ho = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô', 'Dương', 'Lý'], dem = ['Văn', 'Thị', 'Minh', 'Thu', 'Đức', 'Ngọc', 'Quang', 'Thanh', 'Hải', 'Bảo'], ten = ['An', 'Bình', 'Châu', 'Dũng', 'Giang', 'Hà', 'Hùng', 'Khánh', 'Linh', 'Long', 'Mai', 'Nam', 'Phương', 'Quân', 'Sơn', 'Trang', 'Tuấn', 'Vy', 'Yến', 'Xuân Trường Giang'];
  const co = ['FPT Software', 'Viettel', 'VNPT', 'Học viện Kỹ thuật Mật mã', 'MoMo', 'Tiki', 'Zalo', 'VinAI', 'Công ty TNHH Thiết kế Ánh Dương', ''], ti = ['Lập trình viên', 'Thiết kế UI/UX', 'Kiểm thử phần mềm', 'Quản lý dự án', 'Sinh viên', 'Chuyên viên an toàn thông tin', 'Trưởng phòng kinh doanh', ''];
  let g = myGroups(); if (!g.length) { ['Đồng nghiệp', 'Bạn học', 'Khách hàng'].forEach(x => db.groups.push({ group_id: uid(), owner_user_id: db.session, group_name: x, created_at: now() })); g = myGroups(); }
  let r = 7; const R = a => a[(r = (r * 9301 + 49297) % 233280) % a.length];
  for (let i = 0; i < n; i++) {
    const name = `${R(ho)} ${R(dem)} ${R(ten)}`, c = R(co), slug = norm(name).replace(/\s+/g, '.');
    const d = { full_name: name, title: R(ti), company: c, phone: i % 7 === 3 ? '' : '09' + String(10000000 + (r % 89999999)).slice(0, 8).replace(/(\d{2})(\d{3})(\d{3})/, '$1 $2 $3'), email: i % 5 === 4 ? '' : slug + '@example.com', address: i % 4 === 0 ? 'Hà Nội' : '', website: i % 6 === 0 ? 'https://example.com/' + slug.split('.').pop() : '', links: [] };
    db.contacts.push({ contact_id: uid(), owner_user_id: db.session, card_id: 'seed' + uid().slice(0, 8), data: d, display_name: name, note: i % 9 === 0 ? 'Gặp tại hội thảo công nghệ' : '', group_id: i % 3 === 0 ? null : R(g).group_id, is_favorite: i % 6 === 1, saved_at: now() - i * 36e5 * 7, source: 'Dữ liệu mẫu' });
  }
}

/* ---------- Giao diện sáng/tối, ngoại tuyến, PWA ---------- */
let themeSet = false;
function applyTheme() { const t = me()?.settings?.theme, r = document.documentElement; if (t && t !== 'system') { r.dataset.theme = t; themeSet = true; } else if (themeSet) { delete r.dataset.theme; themeSet = false; } }
addEventListener('offline', () => toast('Bạn đang ngoại tuyến. Dữ liệu vẫn được lưu trên thiết bị này.'));
addEventListener('online', () => toast('Đã kết nối mạng trở lại.', 'ok'));
if ('serviceWorker' in navigator && /^https:|localhost|127\.0\.0\.1/.test(location.href)) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

addEventListener('hashchange', route);
applyTheme();
route();
}
