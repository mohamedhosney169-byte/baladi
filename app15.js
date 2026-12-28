/* بلدي — سوق المحلة الكبرى | v1 */
const CFG = {
  url: 'https://zkzkuekqscmbuwiymzdc.supabase.co',
  key: 'sb_publishable_3uwsdqZyxqLPNwQHYzsSyw_NffwgdDc'
};

const S = {
  session: JSON.parse(localStorage.getItem('baladi_session') || 'null'),
  profile: null,
  cart: JSON.parse(localStorage.getItem('baladi_cart') || '[]'),
  stores: [], products: [], settings: null, filter: 'الكل'
};

/* ---------------- helpers ---------------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = new Intl.NumberFormat('ar-EG-u-nu-latn', { maximumFractionDigits: 2 });
const money = (n) => nf.format(Number(n || 0)) + ' ج.م';
const dt = (s) => s ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(s)) : '';
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
const hm = (d) => d ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' }).format(new Date(d)) : '';
const minsLeft = (d) => d ? Math.round((new Date(d).getTime() - Date.now()) / 60000) : null;
const storeEmoji = (cat) => ({ 'بقالة': '🛒', 'موبايلات': '📱', 'ملابس': '👕', 'صيدلية': '💊', 'أدوات': '🔧', 'أكل': '🍽️' }[cat] || '🏪');
const STATUS = {
  pending: 'في انتظار المتجر', accepted: 'اتقبل — مستني مندوب', picked_up: 'مع المندوب',
  delivered: 'اتوصل', rejected: 'مرفوض', cancelled: 'ملغي'
};
const ROLE = { customer: 'عميل', merchant: 'تاجر', courier: 'مندوب', teacher: 'مدرس', owner: 'مدير المنصة' };
const PAY = { cod: 'كاش عند الاستلام', vodafone: 'فودافون كاش' };

/* ---------------- real map (OpenStreetMap via Leaflet) ---------------- */
const MAHALLA = { lat: 30.9706, lng: 31.1667 };
const _maps = {};
function drawMap(elId, opts = {}) {
  const el = document.getElementById(elId);
  if (!el) return null;
  if (typeof L === 'undefined') { el.innerHTML = '<div class="map-off">الخريطة محتاجة إنترنت</div>'; return null; }
  if (_maps[elId]) { try { _maps[elId].remove(); } catch {} delete _maps[elId]; }
  const lat = opts.lat != null ? Number(opts.lat) : MAHALLA.lat;
  const lng = opts.lng != null ? Number(opts.lng) : MAHALLA.lng;
  const map = L.map(elId, { scrollWheelZoom: false, attributionControl: true }).setView([lat, lng], opts.zoom || 14);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; OpenStreetMap'
  }).addTo(map);
  _maps[elId] = map;
  setTimeout(() => { try { map.invalidateSize(); } catch {} }, 150);
  return map;
}
function pinIcon(emoji, color) {
  return L.divIcon({
    className: 'map-pin',
    html: '<span style="background:' + color + '">' + emoji + '</span>',
    iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -14]
  });
}
function fitPins(map, pts) {
  if (!map || !pts.length) return;
  try { map.fitBounds(pts, { padding: [34, 34], maxZoom: 16 }); } catch {}
}

function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2600);
}
function openModal(html) {
  const card = $('#modalCard'), modal = $('#modal');
  if (!card || !modal) return;
  card.innerHTML = html; modal.hidden = false;
}
function closeModal() { const m = $('#modal'); if (m) m.hidden = true; }
/* any screen can fail; never leave the user with a blank page */
function showFatal(err) {
  const msg = (err && err.message) ? err.message : String(err || 'حصل خطأ');
  const html = `<div class="card form-card"><h3 style="margin-top:0">حصل خطأ في الشاشة</h3>
    <div class="err">${esc(msg)}</div>
    <button class="btn block" style="margin-top:10px" onclick="location.reload()">حدّث الصفحة</button></div>`;
  const app = $('#app');
  if (app) app.innerHTML = html;
  else document.body.insertAdjacentHTML('beforeend', html);
}
$('#modal')?.addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });

/* ---------------- data layer ---------------- */
function saveSession(s) {
  S.session = s;
  if (s) localStorage.setItem('baladi_session', JSON.stringify(s));
  else localStorage.removeItem('baladi_session');
}
function saveCart() { localStorage.setItem('baladi_cart', JSON.stringify(S.cart)); renderNav(); }

async function authFetch(path, body) {
  const r = await fetch(CFG.url + path, {
    method: 'POST',
    headers: { apikey: CFG.key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const txt = await r.text();
  const data = txt ? JSON.parse(txt) : null;
  if (!r.ok) throw new Error(data?.msg || data?.error_description || data?.message || 'حصل خطأ، جرب تاني');
  return data;
}
async function refresh() {
  if (!S.session?.refresh_token) return false;
  try {
    const d = await authFetch('/auth/v1/token?grant_type=refresh_token', { refresh_token: S.session.refresh_token });
    saveSession(d); return true;
  } catch { saveSession(null); return false; }
}
async function rest(path, { method = 'GET', body, prefer, retry = true } = {}) {
  const token = S.session?.access_token || CFG.key;
  const headers = { apikey: CFG.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(CFG.url + '/rest/v1/' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const txt = await r.text();
  if (r.status === 401 && retry && await refresh()) return rest(path, { method, body, prefer, retry: false });
  if (!r.ok) throw new Error(txt || ('خطأ ' + r.status));
  return txt ? JSON.parse(txt) : null;
}
const get = (p) => rest(p);
const rpc = (fn, args) => rest('rpc/' + fn, { method: 'POST', body: args || {} });
const insert = (table, rows) => rest(table, { method: 'POST', body: rows, prefer: 'return=representation' });
const patch = (table, q, body) => rest(table + '?' + q, { method: 'PATCH', body, prefer: 'return=representation' });

async function loadMe() {
  if (!S.session) { S.profile = null; return null; }
  try {
    const rows = await get('profiles?select=*&id=eq.' + S.session.user.id);
    S.profile = rows?.[0] || null;
  } catch { S.profile = null; }
  return S.profile;
}
async function loadSettings() {
  try { S.settings = (await get('settings?select=*&id=eq.1'))?.[0] || { commission_rate: 10 }; }
  catch { S.settings = { commission_rate: 10 }; }
  return S.settings;
}

/* ---------------- auth ---------------- */
async function signIn(email, password) {
  const d = await authFetch('/auth/v1/token?grant_type=password', { email, password });
  saveSession(d); await loadMe(); renderNav();
}
async function signUp({ email, password, full_name, phone, role }) {
  const d = await authFetch('/auth/v1/signup', { email, password, data: { full_name, phone, role } });
  if (d.access_token) { saveSession(d); await loadMe(); renderNav(); }
  return d;
}
async function signOut() { saveSession(null); S.profile = null; renderNav(); location.hash = '#/'; }

/* ---------------- cart ---------------- */
function addToCart(p) {
  const line = S.cart.find((l) => l.id === p.id);
  const storeId = p.store_id;
  if (S.cart.length && S.cart[0].store_id !== storeId) {
    openModal(`<h3>السلة فيها حاجة من متجر تاني</h3><p class="muted">ينفع تطلب من متجر واحد في الطلب الواحد. تحب نفضّي السلة ونبدأ بالمتجر ده؟</p>
      <div class="row"><button class="btn grow" onclick="clearCartAndAdd('${p.id}')">ابدأ بالمتجر ده</button><button class="btn ghost" onclick="closeModal()">لا، رجعني</button></div>`);
    S.pendingAdd = p; return;
  }
  if (line) line.qty++;
  else S.cart.push({ id: p.id, store_id: storeId, store_name: S.stores.find((s) => s.id === storeId)?.name || '', name: p.name, price: Number(p.price), qty: 1 });
  saveCart(); toast('اتضاف للسلة');
}
function clearCartAndAdd(pid) {
  S.cart = []; saveCart();
  const p = S.pendingAdd; S.pendingAdd = null; closeModal();
  if (p) addToCart(p);
}
function cartTotal() { return S.cart.reduce((a, l) => a + l.price * l.qty, 0); }
function cartCount() { return S.cart.reduce((a, l) => a + l.qty, 0); }

/* ---------------- router ---------------- */
const routes = [
  [/^#\/$/, renderHome], [/^#\/store\/(.+)$/, renderStore], [/^#\/cart$/, renderCart],
  [/^#\/checkout$/, renderCheckout], [/^#\/orders$/, renderOrders], [/^#\/order\/(.+)$/, renderOrder],
  [/^#\/account$/, renderAccount], [/^#\/login$/, renderLogin], [/^#\/register$/, renderRegister],
  [/^#\/merchant$/, renderMerchant], [/^#\/courier$/, renderCourier], [/^#\/owner$/, renderOwner],
  [/^#\/help$/, renderHelp], [/^#\/city$/, renderCity], [/^#\/jobs$/, renderJobs], [/^#\/hiring$/, renderHiring], [/^#\/company$/, renderCompany], [/^#\/teachers$/, renderTeachers], [/^#\/teacher\/(.+)$/, renderTeacher], [/^#\/teach$/, renderTeach], [/^#\/mybookings$/, renderMyBookings], [/^#\/bookings$/, renderBookings],
  [/^#\/chat$/, renderChats], [/^#\/chat\/(.+)$/, renderChat], [/^#\/excel$/, renderExcel]
];
const OWNER_ONLY = [/^#\/excel$/];
const PUBLIC_ROUTES = [/^#\/$/, /^#\/store\//, /^#\/teachers$/, /^#\/teacher\//, /^#\/help$/, /^#\/login$/, /^#\/register$/, /^#\/city$/, /^#\/jobs$/, /^#\/company$/];
async function route() {
  const hash = location.hash || '#/';
  if (!S.session && !PUBLIC_ROUTES.some((re) => re.test(hash))) {
    S.afterLogin = hash;
    location.hash = '#/login';
    return;
  }
  const hit = routes.find(([re]) => re.test(hash));
  if (OWNER_ONLY.some((re) => re.test(hash)) && S.profile?.role !== 'owner') {
    renderNav();
    $('#app').innerHTML = `<div class="card empty"><span class="emoji">🔒</span>الصفحة دي للمدير بس.<br><span class="small muted">حسابك مش حساب مدير المنصة.</span></div>`;
    window.scrollTo(0, 0);
    return;
  }
  renderNav();
  if (!hit) { location.hash = '#/'; return; }
  try { await hit[1](hash.match(hit[0])?.[1]); }
  catch (e) { console.error(e); showFatal(e); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
window.addEventListener('error', (e) => { if (e && e.message) console.error('[baladi]', e.message); });
window.addEventListener('unhandledrejection', (e) => { if (e && e.reason) console.error('[baladi]', e.reason); });

/* ---------------- chrome ---------------- */
function renderNav() {
  const p = S.profile;
  const n = cartCount();
  const items = [
    ['#/city', 'المدينة', 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6'],
    ['#/', 'السوق', 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
    ['#/cart', 'السلة', 'M6 6h15l-2 9H8L6 3H3', n],
    ['#/orders', 'طلباتي', 'M8 4h8l4 4v12H4V4h4zm0 0v4h8'],
    ['#/account', 'حسابي', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0']
  ];
  $('#bottomNav').innerHTML = items.map(([href, label, d, count]) => `
    <a class="nav-item ${location.hash === href || (href !== '#/' && location.hash.startsWith(href)) ? 'active' : ''}" href="${href}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>
      <span>${label}</span>${count ? `<span class="count">${count}</span>` : ''}
    </a>`).join('');

  const top = $('#topActions');
  if (!S.session) {
    top.innerHTML = `<a class="btn small" href="#/login">دخول</a><a class="btn small ghost" href="#/register">حساب جديد</a>`;
    return;
  }
  const role = p?.role || 'customer';
  const dash = role === 'owner' ? '#/owner' : role === 'merchant' ? '#/merchant' : role === 'courier' ? '#/courier' : '';
  top.innerHTML = `
    ${dash ? `<a class="btn small ghost" href="${dash}">لوحة ${role === 'owner' ? 'المدير' : role === 'merchant' ? 'المتجر' : 'التوصيل'}</a>` : ''}
    <a class="icon-btn" href="#/account" title="حسابي"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0"/></svg></a>`;
}

/* ---------------- home ---------------- */
async function renderHome() {
  const app = $('#app');
  app.innerHTML = `<div class="hero">
      <h1>كل حاجة من المحلة، لحد باب البيت</h1>
      <p>اطلب من متاجر بلدك، وادفع كاش عند الاستلام أو فودافون كاش.</p>
      <div class="search">
        <input id="q" type="search" placeholder="بتدور على إيه؟ (رز، شاحن، تيشيرت...)" autocomplete="off">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>
      </div>
    </div>
    <div class="row wrap" style="gap:8px;margin:0 0 10px">
      <a class="btn small" href="#/company">الشركة</a>
      <a class="btn small ghost" href="#/teachers">المدرسين</a>
      <a class="btn small ghost" href="#/jobs">الوظايف</a>
      <a class="btn small ghost" href="#/city">المدينة</a>
    </div>
    <div class="chips" id="chips"></div>
    <div id="storesList" class="grid cols" style="margin-top:6px"></div>`;

  const [stores, products] = await Promise.all([
    get('stores?select=*&is_active=eq.true&order=created_at.desc'),
    get('products?select=*&is_active=eq.true')
  ]);
  S.stores = stores || []; S.products = products || [];

  const cats = ['الكل', ...new Set(S.stores.map((s) => s.category).filter(Boolean))];
  $('#chips').innerHTML = cats.map((c) => `<button class="chip ${S.filter === c ? 'active' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('');
  $$('#chips .chip').forEach((b) => b.onclick = () => { S.filter = b.dataset.cat; renderHome(); });
  $('#q').oninput = (e) => drawStores(e.target.value.trim());
  drawStores('');
}
function drawStores(q) {
  let list = S.stores.filter((s) => S.filter === 'الكل' || s.category === S.filter);
  if (q) {
    const ids = new Set(S.products.filter((p) => (p.name + ' ' + (p.description || '')).includes(q)).map((p) => p.store_id));
    list = list.filter((s) => s.name.includes(q) || ids.has(s.id));
  }
  const box = $('#storesList');
  if (!list.length) {
    box.innerHTML = `<div class="card empty" style="grid-column:1/-1"><span class="emoji">🏪</span>مفيش متاجر لسه. أول متجر في المحلة يبدأ من <a href="#/register" style="color:var(--teal);font-weight:700">حساب تاجر</a>.</div>`;
    return;
  }
  box.innerHTML = list.map((s) => {
    const count = S.products.filter((p) => p.store_id === s.id).length;
    return `<a class="card store-card" href="#/store/${s.id}">
      <span class="store-logo">${storeEmoji(s.category)}</span>
      <div class="grow">
        <h3>${esc(s.name)}</h3>
        <div class="meta">${esc(s.category || 'متجر')} · ${count} منتج</div>
        <div class="meta">${esc(s.address || 'المحلة الكبرى')}</div>
      </div>
      <span class="badge">افتح</span>
    </a>`;
  }).join('');
}

/* ---------------- store page ---------------- */
async function renderStore(id) {
  const app = $('#app');
  const [store] = await get('stores?select=*&id=eq.' + id);
  if (!store) { app.innerHTML = `<div class="card empty">المتجر مش موجود</div>`; return; }
  const products = await get('products?select=*&store_id=eq.' + id + '&is_active=eq.true&order=created_at.desc');
  app.innerHTML = `
    <div class="card" style="padding:16px;display:flex;gap:12px;align-items:center;margin-bottom:14px">
      <span class="store-logo" style="width:60px;height:60px;font-size:28px">${storeEmoji(store.category)}</span>
      <div class="grow">
        <h2 style="margin:0;font-size:18px">${esc(store.name)}</h2>
        <div class="small muted">${esc(store.category || 'متجر')}${store.address ? ' · ' + esc(store.address) : ''}</div>
        ${store.phone ? `<div class="small muted">📞 ${esc(store.phone)}</div>` : ''}
      </div>
    </div>
    <div class="section-title"><h2>المنتجات</h2><span class="small muted">${products.length} منتج</span></div>
    <div class="grid cols">
      ${products.length ? products.map((p) => `
        <div class="card product">
          <span class="thumb">${storeEmoji(store.category)}</span>
          <div class="grow">
            <h4>${esc(p.name)}</h4>
            ${p.description ? `<div class="desc">${esc(p.description)}</div>` : ''}
            <div class="price">${money(p.price)} ${p.stock > 0 ? `<span class="small muted">· متاح ${p.stock}</span>` : '<span class="small" style="color:#991b1b">· خلص</span>'}</div>
          </div>
          <button class="btn small" ${p.stock > 0 ? '' : 'disabled'} onclick='addToCart(${JSON.stringify({ id: p.id, store_id: p.store_id, name: p.name, price: p.price }).replace(/'/g, "&#39;")})'>أضف</button>
        </div>`).join('') : `<div class="card empty" style="grid-column:1/-1"><span class="emoji">📦</span>المتجر لسه مضافش منتجات.</div>`}
    </div>
    <div class="footer-note">بلدي · المحلة الكبرى</div>`;
}

/* ---------------- cart ---------------- */
function renderCart() {
  const app = $('#app');
  if (!S.cart.length) {
    app.innerHTML = `<div class="card empty"><span class="emoji">🛒</span>السلة فاضية<br><a class="btn" style="margin-top:14px" href="#/">اتفرج على المتاجر</a></div>`;
    return;
  }
  const store = S.stores.find((s) => s.id === S.cart[0].store_id);
  app.innerHTML = `
    <div class="section-title"><h2>السلة</h2><span class="badge">${esc(S.cart[0].store_name || store?.name || '')}</span></div>
    <div class="card" style="padding:8px 14px">
      ${S.cart.map((l, i) => `
        <div class="line" style="align-items:center;border-bottom:1px solid var(--line)">
          <div class="grow"><div style="font-weight:700">${esc(l.name)}</div><div class="small muted">${money(l.price)} × ${l.qty}</div></div>
          <div class="qty">
            <button onclick="chQty(${i},-1)">−</button><span>${l.qty}</span><button onclick="chQty(${i},1)">+</button>
          </div>
          <div style="width:86px;text-align:left;font-weight:800">${money(l.price * l.qty)}</div>
        </div>`).join('')}
      <div class="line total"><span>الإجمالي</span><span>${money(cartTotal())}</span></div>
    </div>
    <div class="row" style="margin-top:14px">
      <a class="btn grow" href="#/checkout">إتمام الطلب</a>
      <button class="btn ghost" onclick="if(confirm('نفضّي السلة؟')){S.cart=[];saveCart();renderCart()}">تفضي</button>
    </div>
    <div class="footer-note">التوصيل بيتحدد مع المتجر · الدفع كاش أو فودافون كاش</div>`;
}
function chQty(i, d) {
  const l = S.cart[i]; l.qty += d;
  if (l.qty <= 0) S.cart.splice(i, 1);
  saveCart(); renderCart();
}

/* ---------------- checkout ---------------- */
async function renderCheckout() {
  if (!S.cart.length) { location.hash = '#/cart'; return; }
  if (!S.session) { toast('سجل دخول الأول'); location.hash = '#/login'; return; }
  const p = S.profile || {};
  const app = $('#app');
  app.innerHTML = `
    <div class="section-title"><h2>بيانات التوصيل</h2></div>
    <form id="coForm" class="card form-card">
      <div class="field"><label>الاسم</label><input class="input" name="customer_name" value="${esc(p.full_name || '')}" required></div>
      <div class="field"><label>رقم الموبايل</label><input class="input" name="customer_phone" inputmode="tel" value="${esc(p.phone || '')}" placeholder="01xxxxxxxxx" required></div>
      <div class="field"><label>العنوان بالتفصيل</label><textarea class="input" name="address" rows="2" placeholder="الشارع، العلامة اللي جنبك، الدور" required></textarea></div>
      <div class="field"><label>ملاحظات (اختياري)</label><input class="input" name="notes" placeholder="مثلاً: كلمني قبل ما تيجي"></div>
      <div class="field"><label>طريقة الدفع</label>
        <select class="input" name="payment_method">
          <option value="cod">كاش عند الاستلام</option>
          <option value="vodafone">فودافون كاش (تحويل وأرفع الصورة للمتجر)</option>
        </select>
      </div>
      <div class="line total"><span>الإجمالي</span><span>${money(cartTotal())}</span></div>
      <button class="btn block" id="coBtn" style="margin-top:12px">أكد الطلب</button>
    </form>`;
  $('#coForm').onsubmit = async (e) => {
    e.preventDefault();
    const btn = $('#coBtn'); btn.disabled = true; btn.textContent = 'بنسجل الطلب...';
    try {
      await loadSettings();
      const f = new FormData(e.target);
      const total = cartTotal();
      const rate = Number(S.settings?.commission_rate || 0);
      const order = (await insert('orders', {
        customer_id: S.session.user.id, store_id: S.cart[0].store_id,
        payment_method: f.get('payment_method'), total,
        commission_rate: rate, commission_amount: +(total * rate / 100).toFixed(2),
        merchant_amount: +(total - total * rate / 100).toFixed(2),
        customer_name: f.get('customer_name'), customer_phone: f.get('customer_phone'),
        address: f.get('address'), notes: f.get('notes') || null
      }))[0];
      await insert('order_items', S.cart.map((l) => ({ order_id: order.id, product_id: l.id, name: l.name, price: l.price, qty: l.qty })));
      pushSheet('order', { code: order.code, total, store: S.cart[0]?.store_name, customer: f.get('customer_name'), phone: f.get('customer_phone'), address: f.get('address'), payment: f.get('payment_method'), status: order.status });
      S.cart = []; saveCart();
      openModal(`<h3>تم الطلب ✅</h3>
        <p>رقم طلبك <b>${esc(order.code)}</b>. المتجر هيشوفه ويقبله، وبعد كده المندوب هيوصله.</p>
        <div class="row"><a class="btn grow" href="#/order/${order.id}" onclick="closeModal()">تابع الطلب</a></div>`);
      location.hash = '#/orders';
    } catch (err) {
      toast('مش قدرنا نسجل الطلب'); $('#coForm').insertAdjacentHTML('afterbegin', `<div class="err">${esc(err.message)}</div>`);
      btn.disabled = false; btn.textContent = 'أكد الطلب';
    }
  };
}

/* ---------------- customer orders ---------------- */
async function renderOrders() {
  if (!S.session) { location.hash = '#/login'; return; }
  const app = $('#app');
  const orders = await get('orders?select=*&customer_id=eq.' + S.session.user.id + '&order=created_at.desc&limit=50');
  app.innerHTML = `
    <div class="section-title"><h2>طلباتي</h2><span class="small muted">${orders.length} طلب</span></div>
    <div class="grid">
      ${orders.length ? orders.map((o) => `
        <a class="card" href="#/order/${o.id}" style="padding:14px;display:block">
          <div class="row"><div class="grow"><b>${esc(o.code)}</b> <span class="small muted">· ${dt(o.created_at)}</span></div>
            <span class="badge ${o.status}">${STATUS[o.status]}</span></div>
          <div class="row" style="margin-top:6px"><span class="grow small muted">${esc(S.stores.find((s) => s.id === o.store_id)?.name || 'متجر')}</span><b>${money(o.total)}</b></div>
        </a>`).join('') : `<div class="card empty"><span class="emoji">🧾</span>لسه مطلبتش حاجة</div>`}
    </div>`;
}

async function renderOrder(id) {
  const app = $('#app');
  const [o] = await get('orders?select=*&id=eq.' + id);
  if (!o) { app.innerHTML = `<div class="card empty">الطلب مش موجود</div>`; return; }
  const items = await get('order_items?select=*&order_id=eq.' + id);
  let store = null, courier = null;
  try { store = (await get('stores?select=id,name,category,lat,lng,owner_id&id=eq.' + o.store_id))[0] || null; } catch {}
  if (o.courier_id) { try { courier = (await get('profiles?select=id,full_name,lat,lng&id=eq.' + o.courier_id))[0] || null; } catch {} }
  const steps = [
    ['اتعمل', o.created_at, true],
    ['المتجر قبل', o.accepted_at, ['accepted', 'picked_up', 'delivered'].includes(o.status)],
    ['المندوب استلم', o.picked_up_at, ['picked_up', 'delivered'].includes(o.status)],
    ['اتوصل', o.delivered_at, o.status === 'delivered']
  ];
  app.innerHTML = `
    <div class="section-title"><h2>طلب ${esc(o.code)}</h2><span class="badge ${o.status}">${STATUS[o.status]}</span></div>
    <div class="card form-card">
      ${items.map((i) => `<div class="line"><span>${esc(i.name)} × ${i.qty}</span><span>${money(i.price * i.qty)}</span></div>`).join('')}
      <div class="line total"><span>الإجمالي</span><span>${money(o.total)}</span></div>
      <div class="divider"></div>
      <div class="kv"><span class="muted">الدفع</span><b>${PAY[o.payment_method]}</b></div>
      <div class="kv"><span class="muted">العنوان</span><b>${esc(o.address)}</b></div>
      <div class="kv"><span class="muted">الموبايل</span><b>${esc(o.customer_phone)}</b></div>
      ${courier ? `<div class="kv"><span class="muted">المندوب</span><b>${esc(courier.full_name)}</b></div>` : ''}
      ${o.eta_at ? `<div class="kv"><span class="muted">${o.status === 'delivered' ? 'اتسلم الساعة' : 'الوصول المتوقع'}</span><b>${hm(o.eta_at)}${o.status !== 'delivered' && minsLeft(o.eta_at) > 0 ? ` · باقي ${minsLeft(o.eta_at)} دقيقة` : ''}</b></div>` : ''}
      <ul class="timeline">
        ${steps.map(([t, at, done]) => `<li class="${done ? 'done' : ''}"><span class="dot"></span><span>${t}${at ? ' · ' + dt(at) : ''}</span></li>`).join('')}
      </ul>
      <div class="row" style="margin-top:12px;flex-wrap:wrap;gap:8px">
        ${store?.owner_id && store.owner_id !== S.session?.user?.id ? `<button class="btn small ghost" onclick="chatWith('direct',['${store.owner_id}'],'طلب ${esc(o.code)}')">كلّم المتجر</button>` : ''}
        ${o.courier_id && o.courier_id !== S.session?.user?.id ? `<button class="btn small ghost" onclick="chatWith('direct',['${o.courier_id}'],'طلب ${esc(o.code)}')">كلّم المندوب</button>` : ''}
        ${o.customer_id !== S.session?.user?.id ? `<button class="btn small ghost" onclick="chatWith('direct',['${o.customer_id}'],'طلب ${esc(o.code)}')">كلّم العميل</button>` : ''}
      </div>
      ${o.status === 'pending' ? `<button class="btn danger block" style="margin-top:14px" onclick="cancelOrder('${o.id}')">الغي الطلب</button>` : ''}
    </div>
    <div class="section-title"><h2>على الخريطة</h2></div>
    <div class="map-box" id="orderMap" style="height:240px"></div>
    <p class="small muted center">${store?.lat != null ? '📍 ' + esc(store.name) : 'المتجر لسه محددش مكانه على الخريطة'}${courier ? ' · 🛵 ' + esc(courier.full_name) + (courier.lat != null ? '' : ' (مكانه مش متحدد)') : ''}</p>`;
  const oMap = drawMap('orderMap', { lat: store?.lat ?? courier?.lat, lng: store?.lng ?? courier?.lng, zoom: 14 });
  if (oMap) {
    const pts = [];
    if (store?.lat != null && store?.lng != null) {
      pts.push([Number(store.lat), Number(store.lng)]);
      L.marker([Number(store.lat), Number(store.lng)], { icon: pinIcon(storeEmoji(store.category), '#0f766e') }).addTo(oMap).bindPopup(esc(store.name));
    }
    if (courier?.lat != null && courier?.lng != null) {
      pts.push([Number(courier.lat), Number(courier.lng)]);
      L.marker([Number(courier.lat), Number(courier.lng)], { icon: pinIcon('🛵', '#f59e0b') }).addTo(oMap).bindPopup(esc(courier.full_name));
      if (pts.length === 2) L.polyline(pts, { color: '#0f766e', dashArray: '6 8', weight: 3 }).addTo(oMap);
    }
    fitPins(oMap, pts);
  }
}
async function cancelOrder(id) {
  if (!confirm('تلغي الطلب؟')) return;
  try { await patch('orders', 'id=eq.' + id, { status: 'cancelled' }); toast('الطلب اتلغى'); renderOrder(id); }
  catch (e) { toast('مش قدرنا نلغي: ' + e.message); }
}

/* ---------------- account / auth ---------------- */
async function renderAccount() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  const p = S.profile || {};
  const dash = p.role === 'owner' ? '#/owner' : p.role === 'merchant' ? '#/merchant' : p.role === 'courier' ? '#/courier' : '';
  $('#app').innerHTML = `
    <div class="card form-card">
      <div class="row"><span class="store-logo" style="width:56px;height:56px;font-size:24px;padding:0;overflow:hidden">${p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="" style="width:100%;height:100%;object-fit:cover">` : '👤'}</span>
        <div class="grow"><h2 style="margin:0;font-size:18px">${esc(p.full_name || 'مستخدم')}</h2>
        <div class="small muted">${esc(S.session.user.email)}</div></div>
        <span class="badge">${ROLE[p.role] || 'عميل'}</span></div>
      <div class="divider"></div>
      <div class="kv"><span class="muted">الموبايل</span><b>${esc(p.phone || '—')}</b></div>
      <div class="divider"></div>
      <label class="btn ghost block" style="cursor:pointer;margin:0">${p.avatar_url ? 'غيّر صورة البروفايل' : 'ارفع صورة بروفايل'}<input id="avatarFile" type="file" accept="image/*" hidden></label>
      <div id="avErr"></div>
      ${dash ? `<a class="btn block" style="margin-top:14px" href="${dash}">افتح لوحة ${p.role === 'owner' ? 'المدير' : p.role === 'merchant' ? 'المتجر' : 'التوصيل'}</a>` : `<a class="btn ghost block" style="margin-top:14px" href="#/register">افتح حساب تاجر أو مندوب</a>`}
      <a class="btn ghost block" style="margin-top:8px" href="#/teachers">المدرسين والحصص</a>
      <a class="btn ghost block" style="margin-top:8px" href="#/mybookings">حصصي</a>
      ${p.role === 'teacher' ? `<a class="btn ghost block" style="margin-top:8px" href="#/teach">لوحة المدرس</a>` : ''}
      <a class="btn ghost block" style="margin-top:8px" href="#/jobs">الوظائف المتاحة</a>
      ${p.role === 'owner' ? `<a class="btn ghost block" style="margin-top:8px" href="#/hiring">التوظيف</a>` : ''}
      <a class="btn ghost block" style="margin-top:8px" href="#/chat">المحادثات</a>
      <a class="btn ghost block" style="margin-top:8px" href="#/company">الشركة</a>
      <button class="btn ghost block" style="margin-top:8px" onclick="profileEditModal()">تعديل الاسم والموبايل</button>
      <button class="btn ghost block" style="margin-top:8px" onclick="passwordModal()">تغيير الباسورد</button>
      <a class="btn ghost block" style="margin-top:8px" href="#/help">دليل الاستخدام</a>
      <button class="btn danger block" style="margin-top:8px" onclick="signOut()">خروج</button>
    </div>`;
  const avatarInput = $('#avatarFile');
  if (avatarInput) avatarInput.onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    $('#avErr').innerHTML = '';
    try { toast('بنرفع الصورة…'); await uploadAvatar(file); }
    catch (err) { $('#avErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}
async function uploadAvatar(file) {
  if (!file.type.startsWith('image/')) throw new Error('اختار صورة');
  if (file.size > 4 * 1024 * 1024) throw new Error('الصورة كبيرة، خليها أقل من 4 ميجا');
  const uid = S.session.user.id;
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = uid + '/avatar-' + Date.now() + '.' + ext;
  const r = await fetch(CFG.url + '/storage/v1/object/avatars/' + path, {
    method: 'POST',
    headers: {
      apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token,
      'Content-Type': file.type || 'image/jpeg', 'x-upsert': 'true'
    },
    body: file
  });
  if (!r.ok) throw new Error('الرفع فشل: ' + (await r.text()).slice(0, 120));
  const url = CFG.url + '/storage/v1/object/public/avatars/' + path;
  await patch('profiles', 'id=eq.' + uid, { avatar_url: url });
  await loadMe(); renderAccount(); toast('الصورة اتغيرت');
}

function renderLogin() {
  $('#app').innerHTML = `
    <form id="loginForm" class="card form-card" style="max-width:440px;margin:0 auto">
      <h2>تسجيل الدخول</h2>
      <p class="small muted" style="margin-top:0">ادخل بإيميلك وباسوردك.</p>
      <div id="loginErr"></div>
      <div class="field"><label>الإيميل</label><input class="input" name="email" type="email" required></div>
      <div class="field"><label>الباسورد</label><input class="input" name="password" type="password" required></div>
      <button class="btn block">دخول</button>
      <p class="small muted center" style="margin:14px 0 0">مالكش حساب؟ <a href="#/register" style="color:var(--teal);font-weight:700">اعمل حساب</a></p>
    </form>`;
  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await signIn(f.get('email').trim(), f.get('password'));
      toast('أهلاً بيك');
      location.hash = S.afterLogin || '#/account';
      S.afterLogin = null;
    } catch (err) { $('#loginErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

function renderRegister() {
  $('#app').innerHTML = `
    <form id="regForm" class="card form-card" style="max-width:480px;margin:0 auto">
      <h2>حساب جديد</h2>
      <p class="small muted" style="margin-top:0">اختار نوع الحساب: عميل بيشتري، تاجر عنده متجر، أو مندوب توصيل.</p>
      <div id="regErr"></div>
      <div class="field"><label>الاسم</label><input class="input" name="full_name" required></div>
      <div class="field"><label>الموبايل</label><input class="input" name="phone" inputmode="tel" placeholder="01xxxxxxxxx" required></div>
      <div class="field"><label>الإيميل</label><input class="input" name="email" type="email" required></div>
      <div class="field"><label>الباسورد (6 حروف على الأقل)</label><input class="input" name="password" type="password" minlength="6" required></div>
      <div class="field"><label>نوع الحساب</label>
        <select class="input" name="role">
          <option value="customer">عميل — بطلب من المتاجر</option>
          <option value="merchant">تاجر — عندي متجر</option>
          <option value="courier">مندوب — بتوصل الطلبات</option>
        </select>
      </div>
      <button class="btn block">اعمل الحساب</button>
    </form>`;
  $('#regForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const d = await signUp({
        email: f.get('email').trim(), password: f.get('password'),
        full_name: f.get('full_name'), phone: f.get('phone'), role: f.get('role')
      });
      if (!d.access_token) { $('#regErr').innerHTML = `<div class="okmsg">اتعمل الحساب. سجل دخول.</div>`; location.hash = '#/login'; return; }
      toast('تم إنشاء الحساب');
      pushSheet('account', { name: f.get('full_name'), phone: f.get('phone'), email: f.get('email'), role: f.get('role') });
      const r = S.profile?.role;
      location.hash = r === 'merchant' ? '#/merchant' : r === 'courier' ? '#/courier' : '#/';
    } catch (err) { $('#regErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

function renderHelp() {
  $('#app').innerHTML = `
    <div class="card form-card">
      <h2>دليل سريع</h2>
      <p class="small muted">بلدي — منصة تجمع متاجر المحلة الكبرى في مكان واحد.</p>
      <div class="divider"></div>
      <h3 style="font-size:15px">لو انت عميل</h3>
      <ol class="small" style="padding-inline-start:18px;line-height:2">
        <li>اعمل حساب «عميل».</li>
        <li>اختار متجر، حط اللي عايزه في السلة.</li>
        <li>اكتب العنوان واختار كاش أو فودافون كاش، وأكد الطلب.</li>
        <li>تابع الطلب من «طلباتي».</li>
      </ol>
      <h3 style="font-size:15px">لو انت تاجر</h3>
      <ol class="small" style="padding-inline-start:18px;line-height:2">
        <li>اعمل حساب «تاجر».</li>
        <li>من «لوحة المتجر» اكتب اسم متجرك ونوعه ورقمه.</li>
        <li>ضيف منتجاتك: الاسم والسعر والكمية.</li>
        <li>لما ييجي طلب، اقبله أو ارفضه. الطلب المقبول بيتنقل للمندوبين.</li>
      </ol>
      <h3 style="font-size:15px">لو انت مندوب</h3>
      <ol class="small" style="padding-inline-start:18px;line-height:2">
        <li>اعمل حساب «مندوب».</li>
        <li>من «لوحة التوصيل» شوف الطلبات المقبولة واستلم واحد.</li>
        <li>علّم «استلمت من المتجر» وبعدها «تم التوصيل».</li>
      </ol>
      <h3 style="font-size:15px">عمولة المنصة</h3>
      <p class="small">نسبة بتتحدد من لوحة المدير، وبتتخصم من كل طلب مقبول. الباقي للمتجر. الحساب بيظهر في تفاصيل كل طلب.</p>
      <a class="btn ghost block" style="margin-top:14px" href="#/">رجع للسوق</a>
    </div>`;
}

/* ---------------- merchant ---------------- */
async function renderMerchant() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  const app = $('#app');
  if (S.profile?.role !== 'merchant' && S.profile?.role !== 'owner') {
    app.innerHTML = `<div class="card empty"><span class="emoji">🏪</span>الحساب ده مش حساب تاجر.<br><span class="small muted">سجل بحساب تاجر عشان تفتح متجر.</span></div>`;
    return;
  }
  const stores = await get('stores?select=*&owner_id=eq.' + S.session.user.id);
  const store = stores[0];
  if (!store) {
    app.innerHTML = `
      <div class="section-title"><h2>افتح متجرك</h2></div>
      <form id="storeForm" class="card form-card">
        <div id="sErr"></div>
        <div class="field"><label>اسم المتجر</label><input class="input" name="name" placeholder="مثلاً: بقالة النور" required></div>
        <div class="field"><label>النوع</label>
          <select class="input" name="category"><option>بقالة</option><option>موبايلات</option><option>ملابس</option><option>صيدلية</option><option>أدوات</option><option>أكل</option></select></div>
        <div class="field"><label>رقم المتجر</label><input class="input" name="phone" inputmode="tel" placeholder="01xxxxxxxxx"></div>
        <div class="field"><label>العنوان</label><input class="input" name="address" placeholder="الشارع / الميدان"></div>
        <div class="field"><label>نبذة (اختياري)</label><textarea class="input" name="description" rows="2"></textarea></div>
        <button class="btn block">افتح المتجر</button>
      </form>`;
    $('#storeForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await insert('stores', { owner_id: S.session.user.id, name: f.get('name'), category: f.get('category'), phone: f.get('phone'), address: f.get('address'), description: f.get('description') });
        toast('متجرك اتفتح');
        pushSheet('store', { name: f.get('name'), category: f.get('category'), phone: f.get('phone'), address: f.get('address'), owner: S.profile?.full_name });
        renderMerchant();
      } catch (err) { $('#sErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    };
    return;
  }
  const [orders, products] = await Promise.all([
    get('orders?select=*&store_id=eq.' + store.id + '&order=created_at.desc&limit=60'),
    get('products?select=*&store_id=eq.' + store.id + '&order=created_at.desc')
  ]);
  const pending = orders.filter((o) => o.status === 'pending');
  const sales = orders.filter((o) => ['accepted', 'picked_up', 'delivered'].includes(o.status)).reduce((a, o) => a + Number(o.total), 0);
  app.innerHTML = `
    <div class="section-title"><h2>${esc(store.name)}</h2><span class="badge">${esc(store.category || '')}</span></div>
    <div class="stats">
      <div class="stat"><div class="label">طلبات جديدة</div><div class="value">${pending.length}</div></div>
      <div class="stat"><div class="label">إجمالي الطلبات</div><div class="value">${orders.length}</div></div>
      <div class="stat teal"><div class="label">مبيعاتك</div><div class="value">${money(sales)}</div></div>
      <div class="stat"><div class="label">منتجات</div><div class="value">${products.length}</div></div>
    </div>
    <div class="section-title"><h2>مكان المتجر على الخريطة</h2><span class="small muted">${store.lat != null ? 'متحدد ✓' : 'مش متحدد'}</span></div>
    <div class="card" style="padding:10px">
      <div class="map-box" id="storeMap" style="height:240px"></div>
      <p class="small muted" style="margin:8px 0 0">دوس على الخريطة عند مكان المتجر بالظبط، وبعدين احفظ. الناس هتلاقي المتجر على خريطة المدينة.</p>
      <button class="btn block" style="margin-top:8px" id="saveLoc">احفظ مكان المتجر</button>
    </div>
    <div class="section-title"><h2>الطلبات</h2></div>
    <div class="grid">
      ${orders.length ? orders.map((o) => `
        <div class="card" style="padding:14px">
          <div class="row"><div class="grow"><b>${esc(o.code)}</b> <span class="small muted">· ${dt(o.created_at)}</span></div>
            <span class="badge ${o.status}">${STATUS[o.status]}</span></div>
          <div class="small muted" style="margin-top:4px">${esc(o.customer_name)} · ${esc(o.customer_phone)} · ${esc(o.address)}</div>
          <div class="row" style="margin-top:6px"><span class="grow">${money(o.total)} <span class="small muted">(${PAY[o.payment_method]})</span></span>
            ${o.status === 'pending' ? `<button class="btn small" onclick="merchantAct('${o.id}','accepted')">اقبل</button>
              <button class="btn small danger" onclick="merchantAct('${o.id}','rejected')">ارفض</button>` : ''}
            ${o.status === 'accepted' ? `<button class="btn small ghost" onclick="merchantAct('${o.id}','picked_up')">المندوب استلم</button>` : ''}
            ${o.status === 'picked_up' ? `<button class="btn small ghost" onclick="merchantAct('${o.id}','delivered')">اتوصل</button>` : ''}
          </div>
        </div>`).join('') : `<div class="card empty"><span class="emoji">🧾</span>مفيش طلبات لسه</div>`}
    </div>
    <div class="section-title"><h2>المنتجات</h2><button class="btn small" onclick="productModal()">+ منتج جديد</button></div>
    <div class="grid cols">
      ${products.length ? products.map((p) => `
        <div class="card product">
          <span class="thumb">${storeEmoji(store.category)}</span>
          <div class="grow"><h4>${esc(p.name)}</h4>
            <div class="price">${money(p.price)} <span class="small muted">· مخزون ${p.stock}</span></div>
            ${p.is_active ? '' : '<span class="badge rejected">متوقف</span>'}
          </div>
          <button class="btn small ghost" onclick='productModal(${JSON.stringify(p).replace(/'/g, "&#39;")})'>تعديل</button>
        </div>`).join('') : `<div class="card empty" style="grid-column:1/-1"><span class="emoji">📦</span>ضيف أول منتج</div>`}
    </div>
    <div class="footer-note">عمولة المنصة ${S.settings?.commission_rate ?? 10}% بتتخصم من كل طلب مقبول</div>`;

  window.__pickedLoc = store.lat != null && store.lng != null ? { lat: Number(store.lat), lng: Number(store.lng) } : null;
  const smap = drawMap('storeMap', { lat: store.lat, lng: store.lng, zoom: store.lat != null ? 16 : 13 });
  if (smap) {
    let mk = window.__pickedLoc ? L.marker([window.__pickedLoc.lat, window.__pickedLoc.lng], { icon: pinIcon(storeEmoji(store.category), '#0f766e') }).addTo(smap) : null;
    smap.on('click', (e) => {
      window.__pickedLoc = { lat: e.latlng.lat, lng: e.latlng.lng };
      if (mk) mk.setLatLng(e.latlng);
      else mk = L.marker(e.latlng, { icon: pinIcon(storeEmoji(store.category), '#0f766e') }).addTo(smap);
    });
    const saveLocBtn = $('#saveLoc');
    if (saveLocBtn) saveLocBtn.onclick = async () => {
      if (!window.__pickedLoc) { toast('دوس على الخريطة الأول'); return; }
      try {
        await patch('stores', 'id=eq.' + store.id, { lat: window.__pickedLoc.lat, lng: window.__pickedLoc.lng });
        toast('مكان المتجر اتحفظ'); renderMerchant();
      } catch (e) { toast('مش قدرنا: ' + e.message); }
    };
  }
}
async function merchantAct(id, status) {
  const body = { status };
  if (status === 'accepted') body.accepted_at = new Date().toISOString();
  if (status === 'picked_up') body.picked_up_at = new Date().toISOString();
  if (status === 'delivered') body.delivered_at = new Date().toISOString();
  try { await patch('orders', 'id=eq.' + id, body); toast('تم'); pushSheet('order_update', { id, status }); renderMerchant(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}
function productModal(p) {
  const isEdit = !!p;
  openModal(`<h3>${isEdit ? 'تعديل منتج' : 'منتج جديد'}</h3>
    <form id="pForm">
      <div id="pErr"></div>
      <div class="field"><label>اسم المنتج</label><input class="input" name="name" value="${isEdit ? esc(p.name) : ''}" required></div>
      <div class="field"><label>الوصف (اختياري)</label><input class="input" name="description" value="${isEdit ? esc(p.description || '') : ''}"></div>
      <div class="row">
        <div class="field grow"><label>السعر (ج.م)</label><input class="input" name="price" type="number" step="0.5" min="0" value="${isEdit ? p.price : ''}" required></div>
        <div class="field grow"><label>الكمية</label><input class="input" name="stock" type="number" min="0" value="${isEdit ? p.stock : 10}" required></div>
      </div>
      ${isEdit ? `<div class="field"><label><input type="checkbox" name="is_active" ${p.is_active ? 'checked' : ''}> متاح للبيع</label></div>` : ''}
      <div class="row"><button class="btn grow">حفظ</button><button type="button" class="btn ghost" onclick="closeModal()">إلغاء</button></div>
      ${isEdit ? `<button type="button" class="btn danger block" style="margin-top:10px" onclick="delProduct('${p.id}')">حذف المنتج</button>` : ''}
    </form>`);
  $('#pForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const body = { name: f.get('name'), description: f.get('description'), price: Number(f.get('price')), stock: Number(f.get('stock')) };
    if (isEdit) body.is_active = !!f.get('is_active');
    try {
      if (isEdit) await patch('products', 'id=eq.' + p.id, body);
      else {
        const [store] = await get('stores?select=id&owner_id=eq.' + S.session.user.id);
        await insert('products', { ...body, store_id: store.id });
      }
      closeModal(); toast('اتحفظ'); renderMerchant();
    } catch (err) { $('#pErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}
async function delProduct(id) {
  if (!confirm('تحذف المنتج؟')) return;
  try { await rest('products?id=eq.' + id, { method: 'DELETE' }); closeModal(); toast('اتحذف'); renderMerchant(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}

/* ---------------- courier ---------------- */
async function renderCourier() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  const app = $('#app');
  if (!['courier', 'owner'].includes(S.profile?.role)) {
    app.innerHTML = `<div class="card empty"><span class="emoji">🛵</span>الحساب ده مش حساب مندوب.</div>`;
    return;
  }
  const [avail, mine] = await Promise.all([
    get('orders?select=*&status=eq.accepted&courier_id=is.null&order=created_at.asc&limit=40'),
    get('orders?select=*&courier_id=eq.' + S.session.user.id + '&status=in.(accepted,picked_up)&order=created_at.desc')
  ]);
  const done = await get('orders?select=*&courier_id=eq.' + S.session.user.id + '&status=eq.delivered&limit=20');
  app.innerHTML = `
    <div class="section-title"><h2>لوحة التوصيل</h2></div>
    <div class="stats">
      <div class="stat"><div class="label">متاح دلوقتي</div><div class="value">${avail.length}</div></div>
      <div class="stat"><div class="label">معاك</div><div class="value">${mine.length}</div></div>
      <div class="stat teal"><div class="label">وصلت</div><div class="value">${done.length}</div></div>
      <div class="stat"><div class="label">الطلبات اللي وصلتها</div><div class="value">${money(done.reduce((a, o) => a + Number(o.total), 0))}</div></div>
    </div>
    <div class="section-title"><h2>مكاني على الخريطة</h2><span class="small muted">${S.profile?.lat != null ? 'متحدد ✓' : 'مش متحدد'}</span></div>
    <div class="card" style="padding:10px">
      <div class="map-box" id="myMap" style="height:220px"></div>
      <p class="small muted" style="margin:8px 0 0">دوس «حدّث مكاني» والموقع بيتاخد من جهازك، أو دوس على الخريطة وحدد مكانك بنفسك.</p>
      <button class="btn block" style="margin-top:8px" onclick="setMyLocation()">حدّث مكاني دلوقتي</button>
    </div>
    <div class="section-title"><h2>طلبات متعينة عليك</h2><span class="small muted">${mine.length}</span></div>
    <div class="grid">
      ${mine.length ? mine.map((o) => orderCardCourier(o, true)).join('') : `<div class="card empty"><span class="emoji">🛵</span>مفيش طلبات متعينة عليك — المدير بيعيّن، أو خد طلب من المتاح تحت</div>`}
    </div>
    <div class="section-title"><h2>طلبات متاحة</h2></div>
    <div class="grid">
      ${avail.length ? avail.map((o) => orderCardCourier(o, false)).join('') : `<div class="card empty"><span class="emoji">⏳</span>مفيش طلبات متاحة دلوقتي</div>`}
    </div>`;

  const mMap = drawMap('myMap', { lat: S.profile?.lat, lng: S.profile?.lng, zoom: S.profile?.lat != null ? 15 : 13 });
  if (mMap) {
    if (S.profile?.lat != null) L.marker([Number(S.profile.lat), Number(S.profile.lng)], { icon: pinIcon('🛵', '#f59e0b') }).addTo(mMap).bindPopup('مكانك');
    mMap.on('click', (e) => saveMyLoc(e.latlng.lat, e.latlng.lng));
  }
}
async function saveMyLoc(lat, lng) {
  try {
    await patch('profiles', 'id=eq.' + S.session.user.id, { lat, lng });
    toast('مكانك اتحدد'); renderCourier();
  } catch (e) { toast('مش قدرنا: ' + e.message); }
}
function setMyLocation() {
  if (!navigator.geolocation) { toast('جهازك مش بيدعم تحديد المكان، دوس على الخريطة'); return; }
  toast('بنجيب مكانك…');
  navigator.geolocation.getCurrentPosition(
    (pos) => saveMyLoc(pos.coords.latitude, pos.coords.longitude),
    (err) => toast('مش قدرنا نجيب مكانك (' + err.message + ')، دوس على الخريطة'),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}
function orderCardCourier(o, isMine) {
  return `<div class="card" style="padding:14px">
    <div class="row"><div class="grow"><b>${esc(o.code)}</b> <span class="small muted">· ${dt(o.created_at)}</span></div>
      <span class="badge ${o.status}">${STATUS[o.status]}</span></div>
    <div class="small muted" style="margin-top:4px">${esc(o.address)} · ${esc(o.customer_phone)}</div>
    ${o.eta_at ? `<div class="small" style="margin-top:4px">الوصول المتوقع: <b>${hm(o.eta_at)}</b>${minsLeft(o.eta_at) > 0 && o.status !== 'delivered' ? ` · باقي ${minsLeft(o.eta_at)} دقيقة` : ''}</div>` : ''}
    <div class="row" style="margin-top:8px"><span class="grow"><b>${money(o.total)}</b> <span class="small muted">(${PAY[o.payment_method]})</span></span>
      ${isMine
        ? (o.status === 'accepted' ? `<button class="btn small" onclick="courierAct('${o.id}','picked_up')">استلمت من المتجر</button>` : `<button class="btn small" onclick="courierAct('${o.id}','delivered')">تم التوصيل</button>`)
        : `<button class="btn small" onclick="takeOrder('${o.id}')">استلم الطلب</button>`}
    </div></div>`;
}
async function takeOrder(id) {
  try { await patch('orders', 'id=eq.' + id, { courier_id: S.session.user.id }); toast('الطلب بقى معاك'); renderCourier(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}
async function courierAct(id, status) {
  const body = { status };
  if (status === 'picked_up') body.picked_up_at = new Date().toISOString();
  if (status === 'delivered') body.delivered_at = new Date().toISOString();
  try { await patch('orders', 'id=eq.' + id, body); toast('تم'); pushSheet('order_update', { id, status }); renderCourier(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}

/* ---------------- owner: courier assignment ---------------- */
async function assignCourier(orderId) {
  const sel = document.getElementById('sel-' + orderId);
  const courierId = sel ? sel.value : '';
  if (!courierId) { toast('اختار مندوب الأول'); return; }
  try {
    await patch('orders', 'id=eq.' + orderId, { courier_id: courierId, assigned_at: new Date().toISOString(), assigned_by: S.session.user.id });
    toast('الطلب اتعين للمندوب'); renderOwner();
  } catch (e) { toast('مش قدرنا نعيّن: ' + e.message); }
}
async function unassignCourier(orderId) {
  try {
    await patch('orders', 'id=eq.' + orderId, { courier_id: null, assigned_at: null, assigned_by: null });
    toast('اتشال التعيين'); renderOwner();
  } catch (e) { toast('مش قدرنا: ' + e.message); }
}

/* ---------------- owner ---------------- */
async function renderOwner() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  const app = $('#app');
  if (S.profile?.role !== 'owner') {
    app.innerHTML = `<div class="card empty"><span class="emoji">🔒</span>الصفحة دي للمدير بس.</div>`;
    return;
  }
  await loadSettings();
  const [orders, stores, products, profiles] = await Promise.all([
    get('orders?select=*&order=created_at.desc&limit=200'),
    get('stores?select=*&order=created_at.desc'),
    get('products?select=*'),
    get('profiles?select=id,role,full_name')
  ]);
  const today = dayKey(new Date());
  const todayOrders = orders.filter((o) => dayKey(o.created_at) === today);
  const paid = orders.filter((o) => ['accepted', 'picked_up', 'delivered'].includes(o.status));
  const sales = paid.reduce((a, o) => a + Number(o.total), 0);
  const commission = paid.reduce((a, o) => a + Number(o.commission_amount), 0);
  const avg = paid.length ? sales / paid.length : 0;
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return dayKey(d); });
  const dayTotals = days.map((d) => paid.filter((o) => dayKey(o.created_at) === d).reduce((a, o) => a + Number(o.total), 0));
  const maxDay = Math.max(1, ...dayTotals);
  const byStore = stores.map((s) => {
    const so = paid.filter((o) => o.store_id === s.id);
    return { ...s, count: so.length, sales: so.reduce((a, o) => a + Number(o.total), 0), commission: so.reduce((a, o) => a + Number(o.commission_amount), 0) };
  }).sort((a, b) => b.sales - a.sales);
  const roles = profiles.reduce((acc, p) => (acc[p.role] = (acc[p.role] || 0) + 1, acc), {});
  const couriers = profiles.filter((p) => p.role === 'courier');
  const courierOrders = await get('orders?select=*&courier_id=not.is.null&order=created_at.desc&limit=200');
  const todayKey = dayKey(new Date());
  const workers = couriers.map((c) => {
    const mine = courierOrders.filter((o) => o.courier_id === c.id);
    const active = mine.find((o) => ['accepted', 'picked_up'].includes(o.status));
    const activeCount = mine.filter((o) => ['accepted', 'picked_up'].includes(o.status)).length;
    const lastDone = mine.find((o) => o.status === 'delivered');
    const done = mine.filter((o) => o.status === 'delivered');
    const doneToday = done.filter((o) => o.delivered_at && dayKey(o.delivered_at) === todayKey).length;
    return { ...c, active, activeCount, lastDone, doneToday, doneCount: done.length };
  });

  app.innerHTML = `
    <div class="section-title"><h2>لوحة المدير</h2><span class="badge">${esc(S.settings?.city || 'المحلة الكبرى')}</span></div>
    <div class="stats">
      <div class="stat"><div class="label">طلبات النهاردة</div><div class="value">${todayOrders.length}</div></div>
      <div class="stat teal"><div class="label">إجمالي المبيعات</div><div class="value">${money(sales)}</div></div>
      <div class="stat"><div class="label">عمولة المنصة</div><div class="value">${money(commission)}</div></div>
      <div class="stat"><div class="label">متوسط الطلب</div><div class="value">${money(avg)}</div></div>
    </div>

    <div class="section-title"><h2>تصدير البيانات</h2></div>
    <div class="card form-card">
      <p class="small" style="margin:0 0 10px">ملف Excel فيه 7 ورقات: ملخص، المتاجر، المنتجات، الطلبات، الحسابات، الوظايف، وطلبات التوظيف. بينزل على جهازك وتفتحه بـ Excel أو Google Sheets.</p>
      <div class="row wrap" style="margin-top:4px">
        <button class="btn" id="expBtn" onclick="exportExcel()">نزّل كل البيانات Excel</button>
        <label class="btn ghost" style="cursor:pointer;margin:0">استورد من Excel
          <input type="file" accept=".xlsx" id="impFile" style="display:none" onchange="importExcel(this.files[0])">
        </label>
      </div>
      <p class="small muted" style="margin:10px 0 0">للاستيراد: عدّل في الملف اللي نزّلته (السعر أو المخزون أو الحالة) وارجع ارفعه. الصفوف اللي فيها ID بتتحدّث، والصفوف الفاضية في ID بتتضاف جديد لو المتجر موجود.</p>
    </div>

    <div class="section-title"><h2>بيانات تجريبية</h2></div>
    <div class="card form-card">
      <p class="small" style="margin:0 0 10px">المتاجر والطلبات اللي بأسماء «تجريبي» دي عشان تشوف الشكل بس. بزرار واحد تتشال وتبدأ بالمتاجر الحقيقية.</p>
      <button class="btn danger" onclick="clearDemo()">امسح البيانات التجريبية</button>
    </div>

    <div class="section-title"><h2>عمولة المنصة</h2></div>
    <div class="card form-card">
      <div class="row wrap">
        <div class="field grow" style="margin:0"><label>النسبة %</label>
          <input class="input" id="rate" type="number" min="0" max="100" step="0.5" value="${S.settings?.commission_rate ?? 10}"></div>
        <button class="btn" onclick="saveRate()">حفظ النسبة</button>
      </div>
      <p class="small muted" style="margin:10px 0 0">النسبة بتتطبق على الطلبات الجديدة. الطلبات القديمة محفوظة بنسبتها.</p>
    </div>

    <div class="section-title"><h2>مبيعات آخر 7 أيام</h2></div>
    <div class="card" style="padding:14px">
      <div class="bars">
        ${days.map((d, i) => `<div class="bar" title="${money(dayTotals[i])}">
          <i style="height:${Math.max(4, (dayTotals[i] / maxDay) * 90)}%"></i>
          <small>${new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'short' }).format(new Date(d))}</small></div>`).join('')}
      </div>
    </div>

    <div class="section-title"><h2>المتاجر</h2><span class="small muted">${stores.length} متجر · ${products.length} منتج</span></div>
    <div class="table-wrap"><table>
      <thead><tr><th>المتجر</th><th>النوع</th><th>طلبات</th><th>مبيعات</th><th>عمولة</th></tr></thead>
      <tbody>${byStore.length ? byStore.map((s) => `<tr><td><b>${esc(s.name)}</b></td><td>${esc(s.category || '—')}</td><td>${s.count}</td><td>${money(s.sales)}</td><td>${money(s.commission)}</td></tr>`).join('') : `<tr><td colspan="5" class="muted">مفيش متاجر لسه</td></tr>`}</tbody>
    </table></div>

    <div class="row" style="margin:14px 0 0">
      <a class="btn grow" href="#/city">المدينة</a>
      <a class="btn ghost grow" href="#/hiring">التوظيف</a>
      <a class="btn ghost grow" href="#/company">الشركة</a>
      <a class="btn ghost grow" href="#/bookings">المواعيد</a>
      <a class="btn ghost grow" href="#/chat">المحادثات</a>
      <a class="btn ghost grow" href="#/excel">الربط مع Excel أونلاين</a>
    </div>

    <div class="section-title"><h2>خريطة المحلة</h2><span class="small muted">مواقع تقريبية</span></div>
    <div class="card" style="padding:10px">
      <svg viewBox="0 0 320 220" width="100%" style="display:block;border-radius:12px;background:#eef5f3">
        <rect width="320" height="220" fill="#eef5f3"/>
        <g stroke="#d5e5e0" stroke-width="8" stroke-linecap="round">
          <path d="M20 60 H300"/><path d="M20 130 H300"/><path d="M20 190 H300"/>
          <path d="M70 20 V210"/><path d="M170 20 V210"/><path d="M255 20 V210"/>
        </g>
        <g stroke="#cfe0db" stroke-width="3">
          <path d="M20 95 H300"/><path d="M120 20 V210"/><path d="M215 20 V210"/>
        </g>
        <text x="350" y="14" text-anchor="end" font-size="9" fill="#7d8f8b" font-family="Cairo">المحلة الكبرى</text>
        ${stores.map((s, i) => {
          const px = 40 + ((i * 73) % 240), py = 40 + ((i * 61) % 150);
          return `<g><circle cx="${px}" cy="${py}" r="9" fill="#0f766e" opacity=".18"/><circle cx="${px}" cy="${py}" r="5" fill="#0f766e"/>
          <text x="${px + 8}" y="${py + 4}" font-size="8.5" fill="#0b4f4a" font-family="Cairo">${esc(s.name).slice(0, 14)}</text></g>`;
        }).join('')}
        ${workers.map((w, i) => {
          const px = 60 + ((i * 97) % 220), py = 90 + ((i * 53) % 110);
          return `<g><circle cx="${px}" cy="${py}" r="7" fill="#f59e0b"/><text x="${px}" y="${py + 3}" font-size="8" text-anchor="middle">🛵</text></g>`;
        }).join('')}
      </svg>
      <div class="row small muted" style="gap:14px;padding:8px 4px 2px">
        <span><b style="color:#0f766e">●</b> متجر</span>
        <span><b style="color:#f59e0b">●</b> مندوب</span>
        <span class="grow"></span><span>${stores.length} متجر · ${workers.length} مندوب</span>
      </div>
    </div>

    <div class="section-title"><h2>العمال والمناديب</h2><span class="small muted">${workers.length} مندوب</span></div>
    <div class="grid cols">
      ${workers.length ? workers.map((w) => `
        <div class="card" style="padding:14px">
          <div class="row"><span class="store-logo" style="width:42px;height:42px;font-size:19px">🛵</span>
            <div class="grow"><b>${esc(w.full_name)}</b><div class="small muted">${esc(w.phone || '—')}</div></div>
            <span class="badge ${w.active ? 'picked_up' : 'delivered'}">${w.active ? 'في توصيلة' : 'متاح'}</span></div>
          <div class="kv"><span class="muted">طلبات شغالة معاه</span><b>${w.activeCount}</b></div>
          <div class="kv"><span class="muted">آخر توصيلة</span><b>${w.lastDone ? esc(w.lastDone.code) + ' · ' + dt(w.lastDone.delivered_at) : 'لسه مفيش'}</b></div>
          <div class="kv"><span class="muted">توصيلات النهاردة</span><b>${w.doneToday}</b></div>
          <div class="kv"><span class="muted">إجمالي التوصيلات</span><b>${w.doneCount}</b></div>
        </div>`).join('') : `<div class="card empty" style="grid-column:1/-1"><span class="emoji">🛵</span>مفيش مناديب مسجلين لسه</div>`}
    </div>

    <div class="section-title"><h2>تعيين الطلبات للمناديب</h2><span class="small muted">${orders.filter((o) => ['pending', 'accepted', 'picked_up'].includes(o.status)).length} طلب مفتوح</span></div>
    <div class="grid">
      ${orders.filter((o) => ['pending', 'accepted', 'picked_up'].includes(o.status)).length ? orders.filter((o) => ['pending', 'accepted', 'picked_up'].includes(o.status)).map((o) => {
        const c = couriers.find((x) => x.id === o.courier_id);
        return `<div class="card" style="padding:14px">
          <div class="row"><b class="grow">${esc(o.code)} · ${money(o.total)}</b><span class="badge ${o.status}">${STATUS[o.status]}</span></div>
          <div class="small muted">${esc(o.customer_name)} · ${esc(o.address)}</div>
          <div class="small" style="margin-top:4px">المندوب: <b>${c ? esc(c.full_name) : 'مش متعين'}</b>${o.eta_at ? ` · الوصول المتوقع ${hm(o.eta_at)}` : ''}</div>
          <div class="row" style="margin-top:8px;gap:6px;flex-wrap:wrap">
            <select class="input grow" id="sel-${o.id}" style="min-width:140px">
              <option value="">اختار مندوب…</option>
              ${couriers.map((x) => `<option value="${x.id}" ${o.courier_id === x.id ? 'selected' : ''}>${esc(x.full_name)}${x.id === o.courier_id ? ' (الحالي)' : ''}</option>`).join('')}
            </select>
            <button class="btn small" onclick="assignCourier('${o.id}')">${o.courier_id ? 'غيّر المندوب' : 'عيّن'}</button>
            ${o.courier_id ? `<button class="btn small ghost" onclick="unassignCourier('${o.id}')">شيل التعيين</button>` : ''}
          </div>
        </div>`;
      }).join('') : `<div class="card empty" style="grid-column:1/-1"><span class="emoji">🛵</span>مفيش طلبات مفتوحة تتعين</div>`}
    </div>

    <div class="section-title"><h2>آخر الطلبات</h2></div>
    <div class="table-wrap"><table>
      <thead><tr><th>الكود</th><th>المتجر</th><th>العميل</th><th>المندوب</th><th>الوصول المتوقع</th><th>الإجمالي</th><th>الحالة</th></tr></thead>
      <tbody>${orders.length ? orders.slice(0, 25).map((o) => `<tr>
        <td>${esc(o.code)}</td><td>${esc(stores.find((s) => s.id === o.store_id)?.name || '—')}</td>
        <td>${esc(o.customer_name)}</td>
        <td>${esc(couriers.find((c) => c.id === o.courier_id)?.full_name || '—')}</td>
        <td>${o.eta_at ? hm(o.eta_at) : '—'}</td>
        <td>${money(o.total)}</td>
        <td><span class="badge ${o.status}">${STATUS[o.status]}</span></td></tr>`).join('') : `<tr><td colspan="7" class="muted">مفيش طلبات لسه</td></tr>`}</tbody>
    </table></div>

    <div class="section-title"><h2>المستخدمين</h2></div>
    <div class="stats">
      <div class="stat"><div class="label">عملاء</div><div class="value">${roles.customer || 0}</div></div>
      <div class="stat"><div class="label">تجار</div><div class="value">${roles.merchant || 0}</div></div>
      <div class="stat"><div class="label">مندوبين</div><div class="value">${roles.courier || 0}</div></div>
      <div class="stat"><div class="label">إجمالي</div><div class="value">${profiles.length}</div></div>
    </div>
    <div class="footer-note">بلدي v1 · المحلة الكبرى</div>`;
}
async function clearDemo() {
  if (!confirm('هتمسح المتاجر والطلبات التجريبية. متأكد؟')) return;
  try {
    await rest('rpc/clear_demo_data', { method: 'POST', body: {} });
    toast('البيانات التجريبية اتشالت');
    await route();
  } catch (e) { toast('مش قدرنا: ' + e.message); }
}
async function saveRate() {
  const v = Number($('#rate').value);
  if (!(v >= 0 && v <= 100)) { toast('النسبة لازم بين 0 و 100'); return; }
  try { await patch('settings', 'id=eq.1', { commission_rate: v }); S.settings.commission_rate = v; toast('النسبة اتحدثت'); renderOwner(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}

/* ---------------- boot ---------------- */
(async function boot() {
  if (S.session) { await loadMe(); if (!S.profile) await refresh().then(loadMe); }
  await loadSettings();
  if (!location.hash) location.hash = '#/';
  await route();
})();

/* ---------------- city screen ---------------- */
const CITY = {
  spots: [[64, 52], [150, 50], [238, 54], [92, 142], [206, 144], [300, 146], [70, 232], [178, 234], [286, 236], [110, 322], [232, 324]],
  streets: [
    { d: 'M16 78 H344', name: 'شارع البحر', ly: 96 },
    { d: 'M16 168 H344', name: 'شارع سعيد', ly: 186 },
    { d: 'M16 258 H344', name: 'شارع الجيش', ly: 276 },
    { d: 'M16 348 H344', name: 'شارع الترعة', ly: 366 }
  ],
  roads: [{ d: 'M70 20 V388' }, { d: 'M186 20 V388' }, { d: 'M296 20 V388' }],
  carPaths: ['M16 78 H344', 'M344 168 H16', 'M16 258 H344', 'M70 20 V388']
};
const AVATARS = ['🧔', '👨‍🦱', '👩', '🧑', '👨‍🦰', '👩‍🦱', '🧕', '👨‍🦳'];

async function renderCity() {
  const app = $('#app');
  const [stores, profiles] = await Promise.all([
    get('stores?select=*&is_active=eq.true'),
    get('profiles?select=id,full_name,phone,role,lat,lng,avatar_url').catch(() => [])
  ]);
  let orders = [];
  try { orders = await get('orders?select=*&order=created_at.desc&limit=100'); } catch { orders = []; }
  const workers = (profiles || []).filter((p) => p.role === 'courier');
  const workerRows = workers.map((w, i) => {
    const mine = orders.filter((o) => o.courier_id === w.id);
    const active = mine.find((o) => ['accepted', 'picked_up'].includes(o.status));
    const lastDone = mine.find((o) => o.status === 'delivered');
    return { ...w, active, lastDone, done: mine.filter((o) => o.status === 'delivered'), avatar: AVATARS[i % AVATARS.length] };
  });

  const buildings = (stores || []).map((s, i) => {
    const [x, y] = CITY.spots[i % CITY.spots.length];
    const w = 58, h = 40;
    return `<g style="cursor:pointer" onclick="location.hash='#/store/${s.id}'">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="#ffffff" stroke="#0f766e" stroke-width="1.5"/>
      <path d="M${x - 3} ${y} L${x + w / 2} ${y - 13} L${x + w + 3} ${y} Z" fill="#0f766e"/>
      <text x="${x + w / 2}" y="${y + 17}" text-anchor="middle" font-size="12">${storeEmoji(s.category)}</text>
      <text x="${x + w / 2}" y="${y + 31}" text-anchor="middle" font-size="8" fill="#0b4f4a" font-family="Cairo">${esc((s.name || '').slice(0, 11))}</text>
    </g>`;
  }).join('');

  const cars = workerRows.slice(0, 4).map((w, i) => `
    <g>
      <animateMotion dur="${18 + i * 5}s" repeatCount="indefinite" rotate="auto">
        <mpath href="#carPath${i % CITY.carPaths.length}"/>
      </animateMotion>
      <circle r="13" fill="#f59e0b" opacity="${w.active ? '.95' : '.55'}"/>
      <text y="4.5" text-anchor="middle" font-size="13">🛵</text>
    </g>`).join('');

  app.innerHTML = `
    <div class="city-head"><h2>المدينة</h2><span class="badge">المحلة الكبرى</span></div>
    <div class="map-box" id="cityMap"></div>
    <div class="legend">
      <span><b style="color:#0f766e">●</b> متجر على الخريطة</span>
      <span><b style="color:#f59e0b">●</b> مندوب</span>
      <span class="grow"></span>
      <span>${(stores || []).length} متجر · ${workerRows.length} مندوب</span>
    </div>

    <div class="section-title"><h2>المناديب والعمال</h2><span class="small muted">${workerRows.length}</span></div>
    <div class="grid cols">
      ${workerRows.length ? workerRows.map((w, i) => `
        <div class="card who" style="cursor:pointer" onclick="workerProfile(${i})">
          <span class="avatar courier">${w.avatar}</span>
          <div class="grow"><h4>${esc(w.full_name)}</h4>
            <div class="sub">${esc(w.job_title || 'مندوب توصيل')} · ${w.active ? 'في توصيلة · ' + esc(w.active.code) : 'متاح'}</div></div>
          <span class="badge ${w.active ? 'live' : 'idle'}">${w.active ? 'شغّال' : 'متاح'}</span>
        </div>`).join('') : `<div class="card empty" style="grid-column:1/-1"><span class="emoji">🛵</span>مفيش مناديب مسجلين لسه</div>`}
    </div>

    <div class="section-title"><h2>متاجر المدينة</h2></div>
    <div class="grid cols">
      ${(stores || []).length ? stores.map((s) => {
        const so = orders.filter((o) => o.store_id === s.id && ['accepted', 'picked_up', 'delivered'].includes(o.status));
        return `<a class="card store-card" href="#/store/${s.id}">
          <span class="store-logo">${storeEmoji(s.category)}</span>
          <div class="grow"><h3>${esc(s.name)}</h3>
            <div class="meta">${esc(s.category || 'متجر')} · ${so.length} طلب</div></div>
          <span class="badge">افتح</span></a>`;
      }).join('') : `<div class="card empty" style="grid-column:1/-1"><span class="emoji">🏪</span>لسه مفيش متاجر</div>`}
    </div>
    <div class="footer-note">بلدي · المحلة الكبرى</div>`;
  window.__cityWorkers = workerRows;

  const map = drawMap('cityMap', { zoom: 13 });
  if (map) {
    const pts = [];
    (stores || []).forEach((s) => {
      if (s.lat == null || s.lng == null) return;
      pts.push([Number(s.lat), Number(s.lng)]);
      L.marker([Number(s.lat), Number(s.lng)], { icon: pinIcon(storeEmoji(s.category), '#0f766e') })
        .addTo(map).bindPopup(`<b>${esc(s.name)}</b><br>${esc(s.category || '')}<br><a href="#/store/${s.id}">افتح المتجر</a>`);
    });
    workerRows.forEach((w) => {
      if (w.lat == null || w.lng == null) return;
      pts.push([Number(w.lat), Number(w.lng)]);
      L.marker([Number(w.lat), Number(w.lng)], { icon: pinIcon('🛵', '#f59e0b') })
        .addTo(map).bindPopup(`<b>${esc(w.full_name)}</b><br>${w.active ? 'في توصيلة' : 'متاح'}`);
    });
    fitPins(map, pts);
  }
}

function workerProfile(i) {
  const w = (window.__cityWorkers || [])[i];
  if (!w) return;
  const total = w.done.reduce((a, o) => a + Number(o.total), 0);
  openModal(`
    <div class="profile-hero">
      <span class="avatar courier">${w.avatar}</span>
      <div class="grow"><h3 style="margin:0">${esc(w.full_name)}</h3>
        <div class="small muted">مندوب توصيل · المحلة الكبرى</div></div>
      <span class="badge ${w.active ? 'live' : 'idle'}">${w.active ? 'شغّال' : 'متاح'}</span>
    </div>
    <div class="kv"><span class="muted">الموبايل</span><b>${esc(w.phone || '—')}</b></div>
    <div class="kv"><span class="muted">الحالة</span><b>${w.active ? 'معاه طلب ' + esc(w.active.code) : 'مستني طلب'}</b></div>
    <div class="kv"><span class="muted">آخر توصيلة</span><b>${w.lastDone ? esc(w.lastDone.code) + ' · ' + dt(w.lastDone.delivered_at) : 'لسه مفيش'}</b></div>
    <div class="kv"><span class="muted">عدد التوصيلات</span><b>${w.done.length}</b></div>
    <div class="kv"><span class="muted">قيمة الطلبات اللي وصّلها</span><b>${money(total)}</b></div>
    <div class="divider"></div>
    <p class="small muted" style="margin:0">الصورة والاسم من حسابه. الحساب ده بيتعمل لما المندوب يسجل في المنصة.</p>
    <button class="btn ghost block" style="margin-top:12px" onclick="closeModal()">تمام</button>`);
}

/* ---------------- jobs / hiring ---------------- */
const JOB_ROLE = { courier: 'مندوب توصيل', merchant: 'موظف متجر', supervisor: 'مسؤول منطقة' };
const APP_STATUS = { pending: 'تحت المراجعة', accepted: 'اتقبلت', rejected: 'مرفوضة' };

async function renderJobs() {
  const app = $('#app');
  const jobs = await get('jobs?select=*&order=created_at.desc');
  let mine = [];
  if (S.session) { try { mine = await get('applications?select=*&user_id=eq.' + S.session.user.id); } catch { mine = []; } }
  app.innerHTML = `
    <div class="section-title"><h2>الوظائف في بلدي</h2><span class="badge">${jobs.filter((j) => j.is_open).length} وظيفة مفتوحة</span></div>
    <p class="small muted" style="margin-top:-6px">قدّم على وظيفة، ولو اتقبلت حسابك بيتحوّل لحساب شغّال على طول وبتظهر في قايمة العمال.</p>
    <div class="grid">
      ${jobs.length ? jobs.map((j) => {
        const myApp = mine.find((a) => a.job_id === j.id);
        return `<div class="card" style="padding:14px">
          <div class="row"><div class="grow"><h3 style="margin:0;font-size:15.5px">${esc(j.title)}</h3>
            <div class="small muted">${JOB_ROLE[j.role] || j.role}${j.pay_note ? ' · ' + esc(j.pay_note) : ''}</div></div>
            <span class="badge ${j.is_open ? 'delivered' : 'cancelled'}">${j.is_open ? 'مفتوحة' : 'مقفولة'}</span></div>
          ${j.description ? `<p class="small" style="margin:8px 0 0">${esc(j.description)}</p>` : ''}
          <div class="row" style="margin-top:10px">
            ${myApp ? `<span class="badge ${myApp.status}">${APP_STATUS[myApp.status]}</span>`
              : j.is_open ? `<button class="btn small" onclick="applyJob('${j.id}')">قدّم على الوظيفة</button>` : `<span class="small muted">الوظيفة مقفولة</span>`}
          </div>
        </div>`;
      }).join('') : `<div class="card empty"><span class="emoji">📋</span>مفيش وظائف منشورة لسه</div>`}
    </div>
    <div class="footer-note">بلدي · المحلة الكبرى</div>`;
}
async function applyJob(id) {
  if (!S.session) { toast('اعمل حساب الأول وقدّم'); location.hash = '#/register'; return; }
  const p = S.profile || {};
  openModal(`<h3>تقديم على الوظيفة</h3>
    <form id="appForm">
      <div id="appErr"></div>
      <div class="field"><label>الاسم</label><input class="input" name="name" value="${esc(p.full_name || '')}" required></div>
      <div class="field"><label>الموبايل</label><input class="input" name="phone" value="${esc(p.phone || '')}" required></div>
      <div class="field"><label>ليه انت مناسب؟ (اختياري)</label><textarea class="input" name="note" rows="2"></textarea></div>
      <div class="row"><button class="btn grow">ابعت التقديم</button><button type="button" class="btn ghost" onclick="closeModal()">إلغاء</button></div>
    </form>`);
  $('#appForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await insert('applications', { job_id: id, user_id: S.session.user.id, name: f.get('name'), phone: f.get('phone'), note: f.get('note') || null });
      closeModal(); toast('تقديمك وصل، هنراجعه'); renderJobs();
    } catch (err) { $('#appErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

async function renderHiring() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  const app = $('#app');
  if (S.profile?.role !== 'owner') { app.innerHTML = `<div class="card empty"><span class="emoji">🔒</span>الصفحة دي للمدير بس.</div>`; return; }
  const [jobs, apps] = await Promise.all([
    get('jobs?select=*&order=created_at.desc'),
    get('applications?select=*&order=created_at.desc')
  ]);
  const pending = apps.filter((a) => a.status === 'pending');
  app.innerHTML = `
    <div class="section-title"><h2>التوظيف</h2><span class="badge">${pending.length} طلب جديد</span></div>
    <form id="jobForm" class="card form-card">
      <div id="jobErr"></div>
      <div class="field"><label>اسم الوظيفة</label><input class="input" name="title" placeholder="مثلاً: مندوب توصيل للمحلة" required></div>
      <div class="row">
        <div class="field grow"><label>النوع</label>
          <select class="input" name="role"><option value="courier">مندوب توصيل</option><option value="merchant">موظف متجر</option><option value="supervisor">مسؤول منطقة</option></select></div>
        <div class="field grow"><label>الأجر (اختياري)</label><input class="input" name="pay_note" placeholder="مثلاً: ١٥ جنيه للطلب"></div>
      </div>
      <div class="field"><label>التفاصيل</label><textarea class="input" name="description" rows="2"></textarea></div>
      <button class="btn block">افتح الوظيفة</button>
    </form>

    <div class="section-title"><h2>الطلبات</h2></div>
    <div class="grid">
      ${apps.length ? apps.map((a) => {
        const j = jobs.find((x) => x.id === a.job_id);
        return `<div class="card" style="padding:14px">
          <div class="row"><div class="grow"><b>${esc(a.name)}</b> <span class="small muted">· ${esc(a.phone || '')}</span></div>
            <span class="badge ${a.status}">${APP_STATUS[a.status]}</span></div>
          <div class="small muted" style="margin-top:4px">${esc(j?.title || 'وظيفة')} · ${dt(a.created_at)}</div>
          ${a.note ? `<div class="small" style="margin-top:6px">${esc(a.note)}</div>` : ''}
          ${a.status === 'pending' ? `<div class="row" style="margin-top:8px">
            <button class="btn small" onclick="decideApp('${a.id}',true)">اقبل</button>
            <button class="btn small danger" onclick="decideApp('${a.id}',false)">ارفض</button></div>` : ''}
        </div>`;
      }).join('') : `<div class="card empty"><span class="emoji">📥</span>مفيش طلبات توظيف لسه</div>`}
    </div>

    <div class="section-title"><h2>الوظائف المنشورة</h2></div>
    <div class="grid">
      ${jobs.length ? jobs.map((j) => `<div class="card" style="padding:12px 14px">
        <div class="row"><div class="grow"><b>${esc(j.title)}</b><div class="small muted">${JOB_ROLE[j.role] || j.role}</div></div>
          <button class="btn small ghost" onclick="toggleJob('${j.id}',${!j.is_open})">${j.is_open ? 'اقفل' : 'افتح'}</button></div>
      </div>`).join('') : `<div class="card empty">مفيش وظائف منشورة</div>`}
    </div>
    <div class="footer-note">بلدي · التوظيف</div>`;
  $('#jobForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await insert('jobs', { title: f.get('title'), role: f.get('role'), pay_note: f.get('pay_note') || null, description: f.get('description') || null });
      toast('الوظيفة اتفتحت'); renderHiring();
    } catch (err) { $('#jobErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}
async function decideApp(id, accept) {
  try {
    await rest('rpc/' + (accept ? 'accept_application' : 'reject_application'), { method: 'POST', body: { app_id: id } });
    toast(accept ? 'اتقبل — الحساب بقى شغّال' : 'اترفض');
    renderHiring();
  } catch (e) { toast('مش قدرنا: ' + e.message); }
}
async function toggleJob(id, open) {
  try { await patch('jobs', 'id=eq.' + id, { is_open: open }); renderHiring(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}

/* ---------------- Excel export ---------------- */
async function exportExcel() {
  const btn = $('#expBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'بنجهز الملف...'; }
  try {
    const [stores, products, orders, items, profiles, jobs, apps] = await Promise.all([
      get('stores?select=*'), get('products?select=*'), get('orders?select=*&order=created_at.desc'),
      get('order_items?select=*'), get('profiles?select=*'), get('jobs?select=*'), get('applications?select=*')
    ]);
    const stName = (id) => stores.find((s) => s.id === id)?.name || '';
    const paid = orders.filter((o) => ['accepted', 'picked_up', 'delivered'].includes(o.status));
    const sales = paid.reduce((a, o) => a + Number(o.total), 0);
    const commission = paid.reduce((a, o) => a + Number(o.commission_amount), 0);
    const itemsOf = (id) => items.filter((i) => i.order_id === id).map((i) => `${i.name} ×${i.qty}`).join('، ');

    const sheets = [
      { name: 'الملخص', rows: [
        ['بلدي — المحلة الكبرى'],
        ['تاريخ التصدير', new Date().toLocaleString('ar-EG-u-nu-latn')],
        [],
        ['عدد المتاجر', stores.length],
        ['عدد المنتجات', products.length],
        ['عدد الطلبات', orders.length],
        ['إجمالي المبيعات (ج.م)', +sales.toFixed(2)],
        ['إجمالي عمولة المنصة (ج.م)', +commission.toFixed(2)],
        ['نسبة العمولة الحالية %', Number(S.settings?.commission_rate ?? 0)],
        ['عدد الحسابات', profiles.length],
        ['وظائف مفتوحة', jobs.filter((j) => j.is_open).length],
        ['طلبات توظيف', apps.length]
      ] },
      { name: 'المتاجر', rows: [['ID', 'المتجر', 'النوع', 'الموبايل', 'العنوان', 'منتجات', 'طلبات', 'مبيعات', 'تاريخ الإضافة'],
        ...stores.map((s) => {
          const so = paid.filter((o) => o.store_id === s.id);
          return [s.id, s.name, s.category || '', s.phone || '', s.address || '',
            products.filter((p) => p.store_id === s.id).length, so.length,
            +so.reduce((a, o) => a + Number(o.total), 0).toFixed(2), dt(s.created_at)];
        })] },
      { name: 'المنتجات', rows: [['ID', 'المتجر', 'معرف المتجر', 'المنتج', 'الوصف', 'السعر', 'المخزون', 'متاح'],
        ...products.map((p) => [p.id, stName(p.store_id), p.store_id, p.name, p.description || '', Number(p.price), p.stock, p.is_active ? 'أيوه' : 'لأ'])] },
      { name: 'الطلبات', rows: [['ID', 'الكود', 'المتجر', 'العميل', 'الموبايل', 'العنوان', 'الإجمالي', 'العمولة', 'صافي المتجر', 'الحالة', 'الدفع', 'المندوب', 'الأصناف', 'التاريخ'],
        ...orders.map((o) => [o.id, o.code, stName(o.store_id), o.customer_name, o.customer_phone, o.address,
          Number(o.total), Number(o.commission_amount), Number(o.merchant_amount),
          STATUS[o.status] || o.status, PAY[o.payment_method] || o.payment_method,
          profiles.find((p) => p.id === o.courier_id)?.full_name || '', itemsOf(o.id), dt(o.created_at)])] },
      { name: 'الحسابات', rows: [['ID', 'الاسم', 'الإيميل', 'الدور', 'الوظيفة', 'الموبايل', 'تاريخ التسجيل'],
        ...profiles.map((p) => [p.id, p.full_name, p.email || '', ROLE[p.role] || p.role, p.job_title || '', p.phone || '', dt(p.created_at)])] },
      { name: 'الوظايف', rows: [['ID', 'الوظيفة', 'النوع', 'الأجر', 'مفتوحة', 'التفاصيل', 'تاريخ النشر'],
        ...jobs.map((j) => [j.id, j.title, JOB_ROLE[j.role] || j.role, j.pay_note || '', j.is_open ? 'أيوه' : 'لأ', j.description || '', dt(j.created_at)])] },
      { name: 'طلبات التوظيف', rows: [['ID', 'الاسم', 'الموبايل', 'الوظيفة', 'معرف الوظيفة', 'الحالة', 'ملاحظة', 'التاريخ'],
        ...apps.map((a) => [a.id, a.name, a.phone || '', jobs.find((j) => j.id === a.job_id)?.title || '',
          a.job_id, APP_STATUS[a.status] || a.status, a.note || '', dt(a.created_at)])] }
    ];

    const bytes = window.BaladiXlsx.build(sheets);
    const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'baladi-' + dayKey(new Date()) + '.xlsx';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    window.__lastExport = { size: bytes.length, sheets: sheets.map((s) => s.name), rows: sheets.map((s) => s.rows.length) };
    toast('الملف نزل: ' + sheets.length + ' ورقات');
  } catch (e) {
    toast('مش قدرنا نجهز الملف: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'نزّل كل البيانات Excel'; }
  }
}

/* ---------------- Excel import ---------------- */
const STATUS_CODE = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [v, k]));
const ROLE_CODE = Object.fromEntries(Object.entries(ROLE).map(([k, v]) => [v, k]));
const JOBROLE_CODE = Object.fromEntries(Object.entries(JOB_ROLE).map(([k, v]) => [v, k]));

async function importExcel(file) {
  if (!file) return;
  const res = { products: 0, stores: 0, orders: 0, profiles: 0, jobs: 0, added: 0, skipped: 0 };
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const book = await window.BaladiXlsx.read(bytes);
    const sheet = (n) => book[n] || null;
    const numOf = (v) => {
      if (v === '' || v === null || v === undefined) return null;
      if (typeof v === 'number') return v;
      const n = Number(String(v).replace(/[^\d.\-]/g, ''));
      return isFinite(n) ? n : null;
    };
    const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());

    const stores = await get('stores?select=*');
    const products = await get('products?select=id');
    const jobs = await get('jobs?select=*');

    // المنتجات
    const ps = sheet('المنتجات');
    if (ps && ps.length > 1) {
      const h = ps[0].map((x) => txt(x));
      const c = (name) => h.indexOf(name);
      for (const row of ps.slice(1)) {
        const id = txt(row[c('ID')]);
        const name = txt(row[c('المنتج')]);
        if (!id) {
          const store = stores.find((s) => s.name === txt(row[c('المتجر')]));
          if (!store || !name) { res.skipped++; continue; }
          await insert('products', {
            store_id: store.id, name, description: txt(row[c('الوصف')]),
            price: numOf(row[c('السعر')]) ?? 0, stock: numOf(row[c('المخزون')]) ?? 0
          });
          res.added++; continue;
        }
        if (!products.some((p) => p.id === id)) { res.skipped++; continue; }
        const body = {};
        if (name) body.name = name;
        if (row[c('الوصف')] !== undefined) body.description = txt(row[c('الوصف')]);
        const price = numOf(row[c('السعر')]); if (price !== null) body.price = price;
        const stock = numOf(row[c('المخزون')]); if (stock !== null) body.stock = stock;
        const av = txt(row[c('متاح')]);
        if (av) body.is_active = av === 'أيوه' || av === 'نعم' || av === 'true';
        await patch('products', 'id=eq.' + id, body);
        res.products++;
      }
    }

    // المتاجر
    const ss = sheet('المتاجر');
    if (ss && ss.length > 1) {
      const h = ss[0].map((x) => txt(x));
      const c = (name) => h.indexOf(name);
      for (const row of ss.slice(1)) {
        const id = txt(row[c('ID')]);
        if (!id || !stores.some((s) => s.id === id)) { if (id) res.skipped++; continue; }
        const body = {};
        if (txt(row[c('المتجر')])) body.name = txt(row[c('المتجر')]);
        if (row[c('النوع')] !== undefined) body.category = txt(row[c('النوع')]);
        if (row[c('الموبايل')] !== undefined) body.phone = txt(row[c('الموبايل')]);
        if (row[c('العنوان')] !== undefined) body.address = txt(row[c('العنوان')]);
        await patch('stores', 'id=eq.' + id, body);
        res.stores++;
      }
    }

    // الطلبات (الحالة بس)
    const os = sheet('الطلبات');
    if (os && os.length > 1) {
      const h = os[0].map((x) => txt(x));
      const c = (name) => h.indexOf(name);
      for (const row of os.slice(1)) {
        const id = txt(row[c('ID')]);
        const st = txt(row[c('الحالة')]);
        const code = STATUS_CODE[st] || (STATUS[st] ? st : null);
        if (!id || !code) { if (id) res.skipped++; continue; }
        const body = { status: code };
        if (code === 'accepted' && !txt(row[c('المندوب')])) body.accepted_at = new Date().toISOString();
        if (code === 'delivered') body.delivered_at = new Date().toISOString();
        await patch('orders', 'id=eq.' + id, body);
        res.orders++;
      }
    }

    // الحسابات
    const hs = sheet('الحسابات');
    if (hs && hs.length > 1) {
      const h = hs[0].map((x) => txt(x));
      const c = (name) => h.indexOf(name);
      for (const row of hs.slice(1)) {
        const id = txt(row[c('ID')]);
        if (!id) { res.skipped++; continue; }
        const role = ROLE_CODE[txt(row[c('الدور')])] || null;
        await rest('rpc/admin_update_profile', {
          method: 'POST', body: {
            p_id: id,
            p_full_name: txt(row[c('الاسم')]) || null,
            p_phone: txt(row[c('الموبايل')]) || null,
            p_job_title: txt(row[c('الوظيفة')]) || null,
            p_role: role
          }
        });
        res.profiles++;
      }
    }

    // الوظايف
    const js = sheet('الوظايف');
    if (js && js.length > 1) {
      const h = js[0].map((x) => txt(x));
      const c = (name) => h.indexOf(name);
      for (const row of js.slice(1)) {
        const id = txt(row[c('ID')]);
        const title = txt(row[c('الوظيفة')]);
        const role = JOBROLE_CODE[txt(row[c('النوع')])] || 'courier';
        const body = {
          title, role,
          pay_note: txt(row[c('الأجر')]) || null,
          description: txt(row[c('التفاصيل')]) || null,
          is_open: ['أيوه', 'نعم', 'true', ''].includes(txt(row[c('مفتوحة')]))
        };
        if (!id) {
          if (!title) { res.skipped++; continue; }
          await insert('jobs', body); res.added++; continue;
        }
        await patch('jobs', 'id=eq.' + id, body);
        res.jobs++;
      }
    }

    openModal(`<h3>الاستيراد خلص ✅</h3>
      <div class="kv"><span class="muted">منتجات اتحدّثت</span><b>${res.products}</b></div>
      <div class="kv"><span class="muted">متاجر اتحدّثت</span><b>${res.stores}</b></div>
      <div class="kv"><span class="muted">طلبات اتحدّثت</span><b>${res.orders}</b></div>
      <div class="kv"><span class="muted">حسابات اتحدّثت</span><b>${res.profiles}</b></div>
      <div class="kv"><span class="muted">وظايف اتحدّثت</span><b>${res.jobs}</b></div>
      <div class="kv"><span class="muted">صفوف جديدة اتضافت</span><b>${res.added}</b></div>
      <div class="kv"><span class="muted">صفوف اتخطّت</span><b>${res.skipped}</b></div>
      <button class="btn block" style="margin-top:14px" onclick="closeModal();route()">تمام</button>`);
    const f = $('#impFile'); if (f) f.value = '';
  } catch (e) {
    openModal(`<h3>الملف مش مفهوم</h3><div class="err">${esc(e.message)}</div>
      <p class="small muted">اتأكد إنك بترفع نفس ملف Excel اللي نزّلته من هنا ومن غير ما تغيّر أسماء الورقات.</p>
      <button class="btn block" onclick="closeModal()">تمام</button>`);
  }
}

/* ---------------- company screen ---------------- */
async function renderCompany() {
  const app = $('#app');
  await loadSettings();
  const st = S.settings || {};
  const [stores, profiles, orders, jobs, apps] = await Promise.all([
    get('stores?select=*'), get('profiles?select=*'), get('orders?select=*&limit=300'),
    get('jobs?select=*').catch(() => []), get('applications?select=*').catch(() => [])
  ]);
  const paid = orders.filter((o) => ['accepted', 'picked_up', 'delivered'].includes(o.status));
  const sales = paid.reduce((a, o) => a + Number(o.total), 0);
  const commission = paid.reduce((a, o) => a + Number(o.commission_amount), 0);
  const payouts = paid.reduce((a, o) => a + Number(o.merchant_amount), 0);
  const couriers = profiles.filter((p) => p.role === 'courier');
  const merchants = profiles.filter((p) => p.role === 'merchant');
  const delivered = orders.filter((o) => o.status === 'delivered').length;
  const isOwner = S.profile?.role === 'owner';
  const staff = profiles.filter((p) => ['owner', 'courier', 'merchant'].includes(p.role));

  app.innerHTML = `
    <div class="section-title"><h2>الشركة</h2><span class="badge">${esc(st.company_name || 'بلدي')}</span></div>
    <div class="card form-card" style="display:flex;gap:14px;align-items:center">
      <span class="store-logo" style="width:64px;height:64px">
        <svg viewBox="0 0 100 100" width="40" height="40"><rect width="100" height="100" rx="24" fill="#0f766e"/><path d="M28 62l22-26 22 26z" fill="#fbbf24"/><rect x="30" y="62" width="40" height="10" rx="3" fill="#fff"/></svg>
      </span>
      <div class="grow">
        <h2 style="margin:0;font-size:19px">${esc(st.company_name || 'بلدي')}</h2>
        <div class="small muted">${esc(st.company_tagline || 'منصة تجمع متاجر المحلة الكبرى')}</div>
        <div class="small muted">${esc(st.company_address || 'المحلة الكبرى، الغربية')}${st.company_phone ? ' · ' + esc(st.company_phone) : ''}</div>
      </div>
      ${isOwner ? `<button class="btn small ghost" onclick="companyModal()">تعديل</button>` : ''}
    </div>

    <div class="stats" style="margin-top:12px">
      <div class="stat teal"><div class="label">إجمالي المبيعات</div><div class="value">${money(sales)}</div></div>
      <div class="stat"><div class="label">عمولة الشركة</div><div class="value">${money(commission)}</div></div>
      <div class="stat"><div class="label">مدفوع للمتاجر</div><div class="value">${money(payouts)}</div></div>
      <div class="stat"><div class="label">طلبات مكتملة</div><div class="value">${delivered}</div></div>
    </div>

    <div class="section-title"><h2>أقسام الشركة</h2></div>
    <div class="grid cols">
      <a class="card" href="#/city" style="padding:14px;display:block">
        <div class="row"><span class="store-logo" style="width:42px;height:42px;font-size:19px">🏪</span>
        <div class="grow"><b>قسم المتاجر</b><div class="small muted">${stores.length} متجر · ${money(sales)} مبيعات</div></div></div>
      </a>
      <a class="card" href="#/courier" style="padding:14px;display:block">
        <div class="row"><span class="store-logo" style="width:42px;height:42px;font-size:19px">🛵</span>
        <div class="grow"><b>قسم التوصيل</b><div class="small muted">${couriers.length} مندوب · ${delivered} توصيلة</div></div></div>
      </a>
      <a class="card" href="#/hiring" style="padding:14px;display:block">
        <div class="row"><span class="store-logo" style="width:42px;height:42px;font-size:19px">📋</span>
        <div class="grow"><b>قسم التوظيف</b><div class="small muted">${jobs.filter((j) => j.is_open).length} وظيفة مفتوحة · ${apps.length} طلب</div></div></div>
      </a>
      <div class="card" style="padding:14px">
        <div class="row"><span class="store-logo" style="width:42px;height:42px;font-size:19px">🏢</span>
        <div class="grow"><b>الإدارة</b><div class="small muted">${profiles.filter((p) => p.role === 'owner').length} مدير · نسبة ${st.commission_rate ?? 10}%</div></div></div>
      </div>
    </div>

    <div class="section-title"><h2>الموظفين</h2><span class="small muted">${staff.length}</span></div>
    <div class="grid cols">
      ${staff.length ? staff.map((p, i) => `
        <div class="card who">
          <span class="avatar ${p.role === 'courier' ? 'courier' : ''}">${p.role === 'owner' ? '👑' : AVATARS[i % AVATARS.length]}</span>
          <div class="grow"><h4>${esc(p.full_name)}</h4>
            <div class="sub">${ROLE[p.role] || p.role}${p.job_title ? ' · ' + esc(p.job_title) : ''}</div></div>
        </div>`).join('') : `<div class="card empty" style="grid-column:1/-1">مفيش موظفين لسه</div>`}
    </div>

    <div class="section-title"><h2>فلوس الشركة</h2></div>
    <div class="card form-card">
      <div class="kv"><span class="muted">مبيعات المتاجر (الطلبات المقبولة)</span><b>${money(sales)}</b></div>
      <div class="kv"><span class="muted">عمولة الشركة (${st.commission_rate ?? 10}%)</span><b>${money(commission)}</b></div>
      <div class="kv"><span class="muted">حق المتاجر (بيتسلم يدوي)</span><b>${money(payouts)}</b></div>
      <div class="divider"></div>
      <div class="kv"><span class="muted">صافي الشركة من العمولة</span><b style="color:var(--teal-dark)">${money(commission)}</b></div>
      <p class="small muted" style="margin:10px 0 0">العمولة بتتحسب لحظة قبول الطلب وبتتخزن مع كل طلب. تحويل فلوس المتاجر لسه يدوي (فودافون كاش) — مفيش تحويل تلقائي.</p>
    </div>
    <div class="footer-note">بلدي · المحلة الكبرى</div>`;
}

function companyModal() {
  const st = S.settings || {};
  openModal(`<h3>بيانات الشركة</h3>
    <form id="co2Form">
      <div id="co2Err"></div>
      <div class="field"><label>اسم الشركة</label><input class="input" name="company_name" value="${esc(st.company_name || 'بلدي')}" required></div>
      <div class="field"><label>الوصف القصير</label><input class="input" name="company_tagline" value="${esc(st.company_tagline || '')}"></div>
      <div class="field"><label>العنوان</label><input class="input" name="company_address" value="${esc(st.company_address || '')}"></div>
      <div class="field"><label>الموبايل</label><input class="input" name="company_phone" value="${esc(st.company_phone || '')}"></div>
      <div class="row"><button class="btn grow">حفظ</button><button type="button" class="btn ghost" onclick="closeModal()">إلغاء</button></div>
    </form>`);
  $('#co2Form').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await patch('settings', 'id=eq.1', {
        company_name: f.get('company_name'), company_tagline: f.get('company_tagline'),
        company_address: f.get('company_address'), company_phone: f.get('company_phone')
      });
      await loadSettings(); closeModal(); toast('اتحفظ'); renderCompany();
    } catch (err) { $('#co2Err').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

/* ---------------- school: teachers & bookings ---------------- */
const BOOK_STATUS = { booked: 'محجوز', confirmed: 'مؤكد', done: 'اتعمل', cancelled: 'ملغي' };
const slotTime = (s) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(s));

async function renderTeachers() {
  const app = $('#app');
  const [teachers, lessons] = await Promise.all([
    get('teachers?select=*&is_active=eq.true&order=created_at.desc'),
    get('lessons?select=*&is_open=eq.true&order=starts_at.asc&limit=200')
  ]);
  const now = Date.now();
  const upcoming = lessons.filter((l) => new Date(l.starts_at).getTime() > now);
  const profiles = await get('profiles?select=id,full_name,phone').catch(() => []);
  const nameOf = (uid) => profiles.find((p) => p.id === uid)?.full_name || 'مدرس';
  app.innerHTML = `
    <div class="section-title"><h2>المدرسين</h2><span class="badge">${teachers.length} مدرس</span></div>
    <p class="small muted" style="margin-top:-6px">حصة بميعاد محدد. تحجز وتدفع للمدرس، والمنصة بتاخد نسبتها.</p>
    <div class="grid cols">
      ${teachers.length ? teachers.map((t) => {
        const mine = upcoming.filter((l) => l.teacher_id === t.id).slice(0, 2);
        return `<a class="card" href="#/teacher/${t.id}" style="padding:14px;display:block">
          <div class="row"><span class="store-logo" style="width:46px;height:46px;font-size:21px">📚</span>
            <div class="grow"><h3 style="margin:0;font-size:15.5px">${esc(nameOf(t.user_id))}</h3>
              <div class="small muted">${esc(t.subject)}${t.grade_levels ? ' · ' + esc(t.grade_levels) : ''}</div></div>
            <b>${money(t.price)}</b></div>
          <div class="small muted" style="margin-top:6px">${mine.length ? 'أقرب مواعيد: ' + mine.map((l) => slotTime(l.starts_at)).join(' · ') : 'مفيش مواعيد مفتوحة دلوقتي'}</div>
        </a>`;
      }).join('') : `<div class="card empty" style="grid-column:1/-1"><span class="emoji">📚</span>مفيش مدرسين مسجلين لسه</div>`}
    </div>
    ${S.profile?.role === 'teacher' || S.profile?.role === 'owner' ? `<a class="btn ghost block" style="margin-top:14px" href="#/teach">لوحة المدرس</a>` : ''}`;
}

async function renderTeacher(id) {
  const app = $('#app');
  const [t] = await get('teachers?select=*&id=eq.' + id);
  if (!t) { app.innerHTML = `<div class="card empty">المدرس مش موجود</div>`; return; }
  const lessons = await get('lessons?select=*&teacher_id=eq.' + id + '&order=starts_at.asc');
  const upcoming = lessons.filter((l) => new Date(l.starts_at).getTime() > Date.now() && l.is_open);
  app.innerHTML = `
    <div class="card" style="padding:16px;margin-bottom:14px">
      <div class="row"><span class="store-logo" style="width:56px;height:56px;font-size:26px">📚</span>
        <div class="grow"><h2 style="margin:0;font-size:18px">${esc(t.subject)}</h2>
          <div class="small muted">${esc(t.grade_levels || 'كل الصفوف')} · ${money(t.price)} للحصة</div>
          ${t.phone ? `<div class="small muted">📞 ${esc(t.phone)}</div>` : ''}</div></div>
      ${t.bio ? `<p class="small" style="margin:12px 0 0">${esc(t.bio)}</p>` : ''}
    </div>
    <div class="section-title"><h2>المواعيد المتاحة</h2><span class="small muted">${upcoming.length}</span></div>
    <div class="grid">
      ${upcoming.length ? upcoming.map((l) => `<div class="card" style="padding:14px">
        <div class="row"><div class="grow"><b>${slotTime(l.starts_at)}</b><div class="small muted">${l.duration_min} دقيقة · ${l.capacity} مكان</div></div>
          <button class="btn small" onclick="bookLesson('${l.id}','${t.id}',${Number(t.price)})">احجز</button></div>
      </div>`).join('') : `<div class="card empty"><span class="emoji">🗓️</span>مفيش مواعيد مفتوحة دلوقتي</div>`}
    </div>`;
}

async function bookLesson(lessonId, teacherId, price) {
  if (!S.session) { toast('اعمل حساب الأول'); location.hash = '#/login'; return; }
  const p = S.profile || {};
  openModal(`<h3>حجز حصة</h3>
    <form id="bkForm">
      <div id="bkErr"></div>
      <div class="field"><label>اسم الطالب</label><input class="input" name="student_name" value="${esc(p.full_name || '')}" required></div>
      <div class="field"><label>الموبايل</label><input class="input" name="student_phone" value="${esc(p.phone || '')}" required></div>
      <div class="field"><label>ملاحظة للمدرس (اختياري)</label><textarea class="input" name="note" rows="2"></textarea></div>
      <div class="line total"><span>سعر الحصة</span><span>${money(price)}</span></div>
      <button class="btn block" style="margin-top:12px">احجز الحصة</button>
    </form>`);
  const bkForm = $('#bkForm');
  if (bkForm) bkForm.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    await loadSettings();
    const rate = Number(S.settings?.commission_rate || 0);
    try {
      const newBooking = await insert('bookings', {
        lesson_id: lessonId, teacher_id: teacherId, student_id: S.session.user.id,
        price, commission_rate: rate, commission_amount: +(price * rate / 100).toFixed(2),
        teacher_amount: +(price - price * rate / 100).toFixed(2),
        student_name: f.get('student_name'), student_phone: f.get('student_phone'), note: f.get('note') || null
      });
      pushSheet('booking', { teacher: teacherId, student: f.get('student_name'), phone: f.get('student_phone'), price, lesson: lessonId });
      closeModal(); toast('الحصة اتحجزت');
      location.hash = '#/mybookings';
    } catch (err) { $('#bkErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

async function renderMyBookings() {
  if (!S.session) { location.hash = '#/login'; return; }
  const app = $('#app');
  const [bks, lessons, teachers] = await Promise.all([
    get('bookings?select=*&student_id=eq.' + S.session.user.id + '&order=created_at.desc'),
    get('lessons?select=*'), get('teachers?select=*')
  ]);
  const info = (b) => {
    const l = lessons.find((x) => x.id === b.lesson_id);
    const t = teachers.find((x) => x.id === b.teacher_id);
    return { when: l ? slotTime(l.starts_at) : '', subject: t?.subject || 'حصة' };
  };
  app.innerHTML = `
    <div class="section-title"><h2>حصصي</h2><span class="small muted">${bks.length}</span></div>
    <div class="grid">
      ${bks.length ? bks.map((b) => { const i = info(b); return `<div class="card" style="padding:14px">
        <div class="row"><div class="grow"><b>${esc(i.subject)}</b><div class="small muted">${esc(i.when)}</div></div>
          <span class="badge ${b.status === 'done' ? 'delivered' : b.status === 'cancelled' ? 'cancelled' : 'accepted'}">${BOOK_STATUS[b.status]}</span></div>
        <div class="row" style="margin-top:6px"><span class="grow">${money(b.price)}</span>
          ${b.status === 'booked' ? `<button class="btn small danger" onclick="cancelBooking('${b.id}')">الغي</button>` : ''}</div>
      </div>`; }).join('') : `<div class="card empty"><span class="emoji">📚</span>مفيش حصص محجوزة</div>`}
    </div>`;
}
async function cancelBooking(id) {
  if (!confirm('تلغي الحجز؟')) return;
  try { await patch('bookings', 'id=eq.' + id, { status: 'cancelled' }); toast('اتلغى'); renderMyBookings(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}

async function renderTeach() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  const app = $('#app');
  const [mine] = await get('teachers?select=*&user_id=eq.' + S.session.user.id);
  if (!mine) {
    app.innerHTML = `
      <div class="section-title"><h2>سجّل كمدرس</h2></div>
      <form id="tForm" class="card form-card">
        <div id="tErr"></div>
        <div class="field"><label>المادة</label><input class="input" name="subject" placeholder="مثلاً: رياضيات — تالتة إعدادي" required></div>
        <div class="field"><label>الصفوف</label><input class="input" name="grade_levels" placeholder="مثلاً: من رابعة ابتدائي لتالتة إعدادي"></div>
        <div class="row"><div class="field grow"><label>سعر الحصة (ج.م)</label><input class="input" name="price" type="number" min="0" step="5" required></div>
        <div class="field grow"><label>الموبايل</label><input class="input" name="phone" value="${esc(S.profile?.phone || '')}"></div></div>
        <div class="field"><label>نبذة عنك</label><textarea class="input" name="bio" rows="2"></textarea></div>
        <button class="btn block">سجّل</button>
      </form>`;
    $('#tForm').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        await insert('teachers', {
          user_id: S.session.user.id, subject: f.get('subject'), grade_levels: f.get('grade_levels'),
          price: Number(f.get('price')), phone: f.get('phone'), bio: f.get('bio') || null
        });
        await patch('profiles', 'id=eq.' + S.session.user.id, { role: 'teacher' }).catch(() => {});
        await loadMe(); toast('اتسجلت'); renderTeach();
      } catch (err) { $('#tErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
    };
    return;
  }
  const [lessons, bks] = await Promise.all([
    get('lessons?select=*&teacher_id=eq.' + mine.id + '&order=starts_at.asc'),
    get('bookings?select=*&teacher_id=eq.' + mine.id + '&order=created_at.desc')
  ]);
  const income = bks.filter((b) => ['confirmed', 'done'].includes(b.status)).reduce((a, b) => a + Number(b.teacher_amount), 0);
  app.innerHTML = `
    <div class="section-title"><h2>${esc(mine.subject)}</h2><span class="badge">${money(mine.price)} للحصة</span></div>
    <div class="stats">
      <div class="stat"><div class="label">مواعيد مفتوحة</div><div class="value">${lessons.filter((l) => l.is_open && new Date(l.starts_at) > new Date()).length}</div></div>
      <div class="stat"><div class="label">حجوزات</div><div class="value">${bks.length}</div></div>
      <div class="stat teal"><div class="label">مستحقاتك</div><div class="value">${money(income)}</div></div>
    </div>
    <div class="section-title"><h2>ضيف ميعاد</h2></div>
    <form id="lForm" class="card form-card">
      <div id="lErr"></div>
      <div class="row"><div class="field grow"><label>الميعاد</label><input class="input" type="datetime-local" name="starts_at" required></div>
        <div class="field grow"><label>المدة (دقيقة)</label><input class="input" type="number" name="duration_min" value="60" min="15" step="15"></div></div>
      <div class="field"><label>عدد الأماكن</label><input class="input" type="number" name="capacity" value="1" min="1"></div>
      <button class="btn block">ضيف الميعاد</button>
    </form>
    <div class="section-title"><h2>مواعيدي</h2></div>
    <div class="grid">
      ${lessons.length ? lessons.map((l) => `<div class="card" style="padding:12px 14px">
        <div class="row"><div class="grow"><b>${slotTime(l.starts_at)}</b>
          <div class="small muted">${l.duration_min} دقيقة · ${bks.filter((b) => b.lesson_id === l.id && b.status !== 'cancelled').length}/${l.capacity} محجوز</div></div>
          <button class="btn small ghost" onclick="toggleLesson('${l.id}',${!l.is_open})">${l.is_open ? 'اقفل' : 'افتح'}</button></div>
      </div>`).join('') : `<div class="card empty">مفيش مواعيد لسه</div>`}
    </div>
    <div class="section-title"><h2>الحجوزات</h2></div>
    <div class="grid">
      ${bks.length ? bks.map((b) => `<div class="card" style="padding:14px">
        <div class="row"><div class="grow"><b>${esc(b.student_name || 'طالب')}</b><div class="small muted">${esc(b.student_phone || '')}</div></div>
          <span class="badge ${b.status === 'done' ? 'delivered' : b.status === 'cancelled' ? 'cancelled' : 'accepted'}">${BOOK_STATUS[b.status]}</span></div>
        ${b.note ? `<div class="small" style="margin-top:6px">${esc(b.note)}</div>` : ''}
        <div class="row" style="margin-top:8px"><span class="grow">${money(b.price)} <span class="small muted">· صافي ${money(b.teacher_amount)}</span></span>
          ${b.status === 'booked' ? `<button class="btn small" onclick="setBooking('${b.id}','confirmed')">أكد</button>` : ''}
          ${b.status === 'confirmed' ? `<button class="btn small ghost" onclick="setBooking('${b.id}','done')">اتعملت</button>` : ''}</div>
      </div>`).join('') : `<div class="card empty">مفيش حجوزات لسه</div>`}
    </div>`;
  $('#lForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await insert('lessons', {
        teacher_id: mine.id, starts_at: new Date(f.get('starts_at')).toISOString(),
        duration_min: Number(f.get('duration_min') || 60), capacity: Number(f.get('capacity') || 1)
      });
      toast('الميعاد اتضاف'); renderTeach();
    } catch (err) { $('#lErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}
async function toggleLesson(id, open) {
  try { await patch('lessons', 'id=eq.' + id, { is_open: open }); renderTeach(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}
async function setBooking(id, status) {
  try { await patch('bookings', 'id=eq.' + id, { status }); toast('تم'); renderTeach(); }
  catch (e) { toast('مش قدرنا: ' + e.message); }
}

async function renderBookings() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  const app = $('#app');
  if (S.profile?.role !== 'owner') { app.innerHTML = `<div class="card empty"><span class="emoji">🔒</span>الصفحة دي للمدير بس.</div>`; return; }
  const [bks, lessons, teachers, orders] = await Promise.all([
    get('bookings?select=*&order=created_at.desc&limit=200'),
    get('lessons?select=*'), get('teachers?select=*'), get('orders?select=*&limit=200')
  ]);
  const today = dayKey(new Date());
  const todayB = bks.filter((b) => { const l = lessons.find((x) => x.id === b.lesson_id); return l && dayKey(l.starts_at) === today; });
  const upcoming = bks.filter((b) => { const l = lessons.find((x) => x.id === b.lesson_id); return l && new Date(l.starts_at) > new Date() && b.status !== 'cancelled'; });
  const lessonCommission = bks.filter((b) => ['confirmed', 'done'].includes(b.status)).reduce((a, b) => a + Number(b.commission_amount), 0);
  const todayOrders = orders.filter((o) => dayKey(o.created_at) === today);
  app.innerHTML = `
    <div class="section-title"><h2>المواعيد</h2><span class="badge">النهاردة ${todayB.length + todayOrders.length}</span></div>
    <div class="stats">
      <div class="stat"><div class="label">حصص النهاردة</div><div class="value">${todayB.length}</div></div>
      <div class="stat"><div class="label">طلبات النهاردة</div><div class="value">${todayOrders.length}</div></div>
      <div class="stat"><div class="label">حصص جاية</div><div class="value">${upcoming.length}</div></div>
      <div class="stat teal"><div class="label">عمولة الحصص</div><div class="value">${money(lessonCommission)}</div></div>
    </div>
    <div class="section-title"><h2>حجوزات الحصص</h2></div>
    <div class="grid">
      ${bks.length ? bks.map((b) => {
        const l = lessons.find((x) => x.id === b.lesson_id);
        const t = teachers.find((x) => x.id === b.teacher_id);
        return `<div class="card" style="padding:14px">
          <div class="row"><div class="grow"><b>${esc(t?.subject || 'حصة')}</b>
            <div class="small muted">${l ? slotTime(l.starts_at) : ''} · ${esc(b.student_name || '')}</div></div>
            <span class="badge ${b.status === 'done' ? 'delivered' : b.status === 'cancelled' ? 'cancelled' : 'accepted'}">${BOOK_STATUS[b.status]}</span></div>
          <div class="kv"><span class="muted">السعر / العمولة</span><b>${money(b.price)} · ${money(b.commission_amount)}</b></div>
        </div>`;
      }).join('') : `<div class="card empty"><span class="emoji">🗓️</span>مفيش حجوزات لسه</div>`}
    </div>
    <div class="section-title"><h2>طلبات النهاردة</h2></div>
    <div class="grid">
      ${todayOrders.length ? todayOrders.map((o) => `<div class="card" style="padding:12px 14px">
        <div class="row"><div class="grow"><b>${esc(o.code)}</b><div class="small muted">${esc(o.customer_name)} · ${dt(o.created_at)}</div></div>
          <span class="badge ${o.status}">${STATUS[o.status]}</span></div></div>`).join('') : `<div class="card empty">مفيش طلبات النهاردة</div>`}
    </div>`;
}

/* ---------------- chat: conversations & messages ---------------- */
let CHAT_TIMER = null;
let CHAT_STATE = null;
function stopChatTimer() { if (CHAT_TIMER) { clearInterval(CHAT_TIMER); CHAT_TIMER = null; } }

async function ensureConversation({ kind = 'direct', title = null, orderId = null, memberIds = [] }) {
  const me = S.session.user.id;
  const ids = Array.from(new Set([me, ...memberIds.filter(Boolean)]));
  if (kind === 'direct') {
    const mine = await get('conversation_members?select=conversation_id&profile_id=eq.' + me);
    const convIds = (mine || []).map((m) => m.conversation_id);
    if (convIds.length) {
      const all = await get('conversation_members?select=conversation_id,profile_id&conversation_id=in.(' + convIds.join(',') + ')');
      const byConv = {};
      all.forEach((r) => { (byConv[r.conversation_id] = byConv[r.conversation_id] || []).push(r.profile_id); });
      const match = Object.keys(byConv).find((cid) => byConv[cid].length === ids.length && ids.every((i) => byConv[cid].includes(i)));
      if (match) return match;
    }
  }
  const conv = (await insert('conversations', { kind, title, order_id: orderId, created_by: me }))[0];
  await insert('conversation_members', ids.map((id) => ({ conversation_id: conv.id, profile_id: id })));
  return conv.id;
}
async function chatWith(kind, ids, title) {
  if (!S.session) { toast('سجل دخول الأول'); location.hash = '#/login'; return; }
  try {
    const cid = await ensureConversation({ kind, title, memberIds: ids });
    location.hash = '#/chat/' + cid;
  } catch (e) { toast('مش قدرنا نفتح المحادثة: ' + e.message); }
}

async function myConversations() {
  const me = S.session.user.id;
  const mine = await get('conversation_members?select=conversation_id,last_read_at&profile_id=eq.' + me);
  const ids = (mine || []).map((m) => m.conversation_id);
  const isOwner = S.profile?.role === 'owner';
  let convs = [];
  if (isOwner) convs = await get('conversations?select=*&order=last_message_at.desc&limit=100');
  else if (ids.length) convs = await get('conversations?select=*&id=in.(' + ids.join(',') + ')&order=last_message_at.desc&limit=100');
  if (!convs.length) return [];
  const convIds = convs.map((c) => c.id);
  const [members, msgs] = await Promise.all([
    get('conversation_members?select=conversation_id,profile_id,last_read_at&conversation_id=in.(' + convIds.join(',') + ')'),
    get('messages?select=id,conversation_id,sender_id,body,created_at&conversation_id=in.(' + convIds.join(',') + ')&order=created_at.desc&limit=400')
  ]);
  const pids = Array.from(new Set(members.map((m) => m.profile_id)));
  const profs = pids.length ? await get('profiles?select=id,full_name,role,avatar_url&id=in.(' + pids.join(',') + ')') : [];
  const prof = (pid) => profs.find((x) => x.id === pid) || {};
  return convs.map((c) => {
    const cMembers = members.filter((m) => m.conversation_id === c.id);
    const cMsgs = msgs.filter((m) => m.conversation_id === c.id);
    const last = cMsgs[0] || null;
    const myRead = cMembers.find((m) => m.profile_id === me)?.last_read_at || '1970-01-01T00:00:00Z';
    const unread = cMsgs.filter((m) => m.sender_id !== me && new Date(m.created_at) > new Date(myRead)).length;
    const others = cMembers.filter((m) => m.profile_id !== me).map((m) => prof(m.profile_id).full_name).filter(Boolean);
    const title = c.kind === 'team' ? (c.title || 'فريق بلدي') : (others.join('، ') || 'محادثة');
    return { ...c, title, last, unread, memberCount: cMembers.length, lastRead: myRead };
  });
}

async function renderChats() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  const list = await myConversations();
  const isOwner = S.profile?.role === 'owner';
  $('#app').innerHTML = `
    <div class="section-title"><h2>المحادثات</h2><span class="small muted">${list.length}</span></div>
    ${isOwner ? `<div class="card" style="padding:12px 14px;margin-bottom:10px">
      <div class="row"><div class="grow"><b>جروب الفريق</b><div class="small muted">المدير وكل التجار والمناديب والمدرسين</div></div>
      <button class="btn small" onclick="makeTeamGroup()">اعمل / افتح الجروب</button></div></div>` : ''}
    <div class="grid">
      ${list.length ? list.map((c) => `
        <a class="card chat-row" href="#/chat/${c.id}">
          <span class="store-logo">${c.kind === 'team' ? '👥' : '💬'}</span>
          <div class="grow"><h4>${esc(c.title)}</h4>
            <div class="small muted">${c.last ? esc(c.last.body.slice(0, 42)) : 'مفيش رسايل لسه'}</div></div>
          <div style="text-align:left">
            <div class="small muted">${c.last ? dt(c.last.created_at) : ''}</div>
            ${c.unread ? `<span class="badge live">${c.unread}</span>` : ''}
          </div>
        </a>`).join('') : `<div class="card empty" style="grid-column:1/-1"><span class="emoji">💬</span>مفيش محادثات لسه — افتح محادثة من صفحة الطلب</div>`}
    </div>`;
}

async function makeTeamGroup() {
  try {
    const people = await get('profiles?select=id,role');
    const ids = people.filter((p) => ['merchant', 'courier', 'teacher', 'owner'].includes(p.role)).map((p) => p.id);
    const existing = await get('conversations?select=id&kind=eq.team&limit=1');
    if (existing?.length) { location.hash = '#/chat/' + existing[0].id; return; }
    const cid = await ensureConversation({ kind: 'team', title: 'فريق بلدي', memberIds: ids });
    toast('جروب الفريق اتفتح');
    location.hash = '#/chat/' + cid;
  } catch (e) { toast('مش قدرنا: ' + e.message); }
}

async function renderChat(id) {
  if (!S.session) { location.hash = '#/login'; return; }
  stopChatTimer();
  await loadMe();
  const me = S.session.user.id;
  const conv = (await get('conversations?select=*&id=eq.' + id))[0];
  if (!conv) { $('#app').innerHTML = '<div class="card empty">المحادثة مش موجودة</div>'; return; }
  const members = await get('conversation_members?select=profile_id,last_read_at&conversation_id=eq.' + id);
  const pids = members.map((m) => m.profile_id);
  const profs = pids.length ? await get('profiles?select=id,full_name,role,avatar_url&id=in.(' + pids.join(',') + ')') : [];
  const prof = (pid) => profs.find((p) => p.id === pid) || {};
  const others = pids.filter((x) => x !== me);
  const title = conv.kind === 'team' ? (conv.title || 'فريق بلدي') : (prof(others[0]).full_name || 'محادثة');
  const subtitle = conv.kind === 'team' ? `${pids.length} عضو` : (ROLE[prof(others[0]).role] || '');
  CHAT_STATE = { id, me, members };
  $('#app').innerHTML = `
    <div class="section-title"><h2>${esc(title)}</h2><span class="small muted">${esc(subtitle)}</span></div>
    <div class="card chat-box">
      <div id="msgs" class="msgs"><div class="small muted center">بنحمّل…</div></div>
      <form id="msgForm" class="chat-input">
        <input class="input grow" id="msgText" name="body" placeholder="اكتب رسالة…" autocomplete="off" required>
        <button class="btn">ابعت</button>
      </form>
      <div class="small muted center" style="margin-top:6px">بيتحدث كل 3 ثواني تلقائيًا</div>
    </div>`;
  $('#msgForm').onsubmit = async (e) => {
    e.preventDefault();
    const box = $('#msgText'); const body = box.value.trim();
    if (!body) return;
    box.value = '';
    try {
      await insert('messages', { conversation_id: id, sender_id: me, body });
      await patch('conversations', 'id=eq.' + id, { last_message_at: new Date().toISOString() });
      await refreshMessages();
      pushSheet('message', { conversation: title, from: S.profile?.full_name, body });
    } catch (err) { toast('الرسالة مبعتتش: ' + err.message); box.value = body; }
  };
  await refreshMessages();
  await markRead();
  CHAT_TIMER = setInterval(() => { refreshMessages().then(markRead).catch(() => {}); }, 3000);
}

async function markRead() {
  if (!CHAT_STATE) return;
  try {
    await patch('conversation_members', 'conversation_id=eq.' + CHAT_STATE.id + '&profile_id=eq.' + CHAT_STATE.me, { last_read_at: new Date().toISOString() });
  } catch {}
}

async function refreshMessages() {
  if (!CHAT_STATE) return;
  const box = $('#msgs');
  if (!box) { stopChatTimer(); return; }
  const { id, me, members } = CHAT_STATE;
  const msgs = await get('messages?select=id,sender_id,body,created_at&conversation_id=eq.' + id + '&order=created_at.asc&limit=200');
  const othersRead = members.filter((m) => m.profile_id !== me).map((m) => new Date(m.last_read_at || 0).getTime());
  const allRead = (at) => othersRead.length > 0 && othersRead.every((t) => t >= new Date(at).getTime());
  box.innerHTML = msgs.length ? msgs.map((m) => {
    const mine = m.sender_id === me;
    const tick = mine ? (allRead(m.created_at) ? '<span class="tick read">✓✓</span>' : '<span class="tick">✓</span>') : '';
    return `<div class="bubble ${mine ? 'me' : 'them'}"><div class="b-body">${esc(m.body)}</div>
      <div class="b-meta">${dt(m.created_at)} ${tick}</div></div>`;
  }).join('') : '<div class="small muted center">ابدأ الكلام…</div>';
  box.scrollTop = box.scrollHeight;
}

/* ---------------- profile: edit + password ---------------- */
function profileEditModal() {
  const p = S.profile || {};
  openModal(`<h3>تعديل بياناتي</h3>
    <form id="peForm">
      <div id="peErr"></div>
      <div class="field"><label>الاسم</label><input class="input" name="full_name" value="${esc(p.full_name || '')}" required></div>
      <div class="field"><label>الموبايل</label><input class="input" name="phone" inputmode="tel" value="${esc(p.phone || '')}"></div>
      <div class="row"><button class="btn grow">حفظ</button><button type="button" class="btn ghost" onclick="closeModal()">إلغاء</button></div>
    </form>`);
  const f = $('#peForm');
  if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await patch('profiles', 'id=eq.' + S.session.user.id, { full_name: fd.get('full_name'), phone: fd.get('phone') });
      await loadMe(); closeModal(); renderAccount(); toast('اتحفظ');
    } catch (err) { $('#peErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

function passwordModal() {
  openModal(`<h3>تغيير الباسورد</h3>
    <form id="pwForm">
      <div id="pwErr"></div>
      <div class="field"><label>الباسورد الحالي</label><input class="input" name="old" type="password" required></div>
      <div class="field"><label>الباسورد الجديد (6 حروف على الأقل)</label><input class="input" name="new" type="password" minlength="6" required></div>
      <div class="row"><button class="btn grow">تغيير</button><button type="button" class="btn ghost" onclick="closeModal()">إلغاء</button></div>
    </form>`);
  const f = $('#pwForm');
  if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await authFetch('/auth/v1/token?grant_type=password', { email: S.session.user.email, password: fd.get('old') });
      const r = await fetch(CFG.url + '/auth/v1/user', {
        method: 'PUT',
        headers: { apikey: CFG.key, Authorization: 'Bearer ' + S.session.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: fd.get('new') })
      });
      if (!r.ok) throw new Error((await r.text()).slice(0, 140));
      closeModal(); toast('الباسورد اتغير');
    } catch (err) { $('#pwErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

/* ---------------- Excel online (Apps Script web app) ---------------- */
/* الربط بالشيت بقى من السيرفر: triggers على الدتا بيز بتبعت الأحداث نفسها،
   فاللينك مش موجود في المتصفح ومحدش غير المدير يقدر يقراه أو يغيره. */
async function pushSheet() { /* server-side now */ }

async function renderExcel() {
  if (!S.session) { location.hash = '#/login'; return; }
  await loadMe();
  if (S.profile?.role !== 'owner') { $('#app').innerHTML = '<div class="card empty">الصفحة دي للمدير بس</div>'; return; }
  let hook = '', sheet = '';
  try { const cfg = await rpc('excel_config_get'); hook = cfg?.webhook_url || ''; sheet = cfg?.sheet_url || ''; } catch {}
  $('#app').innerHTML = `
    <div class="section-title"><h2>الربط مع Excel أونلاين</h2></div>
    <div class="card form-card">
      <p class="small muted" style="margin-top:0">كل متجر أو طلب أو حساب أو حجز بيتسجل في الشيت أوتوماتيك. الربط محتاج خطوة واحدة منك على جوجل، ومجانية.</p>
      <form id="exForm">
        <div id="exErr"></div>
        <div class="field"><label>لينك الشيت (اختياري للعرض)</label><input class="input" name="sheet" value="${esc(sheet)}" placeholder="https://docs.google.com/spreadsheets/d/..."></div>
        <div class="field"><label>لينك Apps Script Web App (اللي بيستقبل البيانات)</label><input class="input" name="hook" value="${esc(hook)}" placeholder="https://script.google.com/macros/s/.../exec"></div>
        <button class="btn block">احفظ</button>
      </form>
      <button class="btn ghost block" style="margin-top:8px" onclick="testSheet()">جرّب الربط دلوقتي</button>
      <div class="divider"></div>
      <h3 style="margin:0 0 6px">الخطوات</h3>
      <ol class="small" style="padding-inline-start:18px;line-height:1.9">
        <li>افتح <a href="https://sheets.new" target="_blank" style="color:var(--teal)">sheets.new</a> واعمل شيت جديد وسمّيه «بيانات بلدي».</li>
        <li>من القائمة: Extensions ← Apps Script.</li>
        <li>امسح الكود اللي هناك، والصق كود <b>apps-script.gs</b> اللي في الريبو (موجود في ملف الشرح).</li>
        <li>Deploy ← New deployment ← Web app، واختار: Execute as = Me، Who has access = Anyone.</li>
        <li>انسخ لينك الـ Web app والصقه فوق في خانة «لينك Apps Script» واضغط احفظ.</li>
        <li>دوس «جرّب الربط دلوقتي» — هتلاقي صف جديد في الشيت اسمه test.</li>
      </ol>
      <p class="small muted" style="margin-bottom:0">الكود بيقرأ النوع (متجر/طلب/حساب/حجز/رسالة) وبيعمل له شيت لوحده، وبيحط صف بكل التفاصيل.</p>
    </div>`;
  const f = $('#exForm');
  if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await rpc('excel_config_set', { p_webhook: (fd.get('hook') || '').trim(), p_sheet: (fd.get('sheet') || '').trim() });
      toast('اتحفظ'); renderExcel();
    } catch (err) { $('#exErr').innerHTML = `<div class="err">${esc(err.message)}</div>`; }
  };
}

async function testSheet() {
  try {
    await rpc('excel_test');
    toast('اتبعت من السيرفر — بص على الشيت');
  } catch (e) { toast('فشل: ' + e.message); }
}
