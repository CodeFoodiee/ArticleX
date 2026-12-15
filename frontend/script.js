
const FALLBACK_FIREBASE_CONFIG = {
  apiKey:            "YOUR_API_KEY",
  authDomain:        "YOUR_PROJECT_ID.firebaseapp.com",
  projectId:         "YOUR_PROJECT_ID",
  storageBucket:     "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId:             "YOUR_APP_ID",
};
// Local development always uses the isolated demo project.
const IS_LOCAL_FIREBASE = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const FIREBASE_CONFIG = IS_LOCAL_FIREBASE ? {
  apiKey: 'demo-articlex-key',
  authDomain: 'demo-articlex.firebaseapp.com',
  projectId: 'demo-articlex',
  storageBucket: 'demo-articlex.appspot.com',
  messagingSenderId: '1234567890',
  appId: '1:1234567890:web:1234567890abcdef'
} : (window.FIREBASE_CONFIG || FALLBACK_FIREBASE_CONFIG);

const API_BASE = '/api';
const AX_HOME_BOOT = document.currentScript?.hasAttribute('data-home') === true;

const hasRealFirebaseConfig =
  !!FIREBASE_CONFIG &&
  !Object.values(FIREBASE_CONFIG).some(v => String(v || '').includes('YOUR_')) &&
  !!FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.includes('...') &&
  !!FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.projectId !== 'your-project-id';

if (!firebase.apps.length && hasRealFirebaseConfig) {
  firebase.initializeApp(FIREBASE_CONFIG);
}
const _auth = firebase.apps.length ? firebase.auth() : null;
const _storage = firebase.apps.length && !AX_HOME_BOOT && typeof firebase.storage === 'function' ? firebase.storage() : null;
if (IS_LOCAL_FIREBASE) {
  if (!_auth || (!AX_HOME_BOOT && !_storage) || firebase.app().options.projectId !== 'demo-articlex') {
    throw new Error('Local Firebase configuration mismatch. Refusing to use production Firebase.');
  }
  _auth.useEmulator('http://127.0.0.1:9099');
  _storage?.useEmulator('127.0.0.1', 9199);
}
const analyticsEnabled = !IS_LOCAL_FIREBASE && firebase.apps.length && !!FIREBASE_CONFIG?.measurementId;
let _analytics = analyticsEnabled && typeof firebase.analytics === 'function' ? firebase.analytics() : null;
const queuedAnalytics = [];
// Home needs no Storage SDK, and Analytics is optional after initial page load.
if (AX_HOME_BOOT && analyticsEnabled && !_analytics) {
  const loadAnalytics = () => {
    const tag = document.createElement('script');
    tag.src = 'https://www.gstatic.com/firebasejs/10.7.1/firebase-analytics-compat.js';
    tag.async = true;
    tag.addEventListener('load', () => {
      try {
        _analytics = firebase.analytics();
        for (const [name, params] of queuedAnalytics.splice(0)) _analytics.logEvent(name, params);
      } catch { queuedAnalytics.length = 0; }
    }, { once: true });
    tag.addEventListener('error', () => { queuedAnalytics.length = 0; }, { once: true });
    document.head.appendChild(tag);
  };
  if (document.readyState === 'complete') loadAnalytics();
  else window.addEventListener('load', loadAnalytics, { once: true });
}
function fbAuth() { return _auth; }
function fbStorage() { return _storage; }
function fbAnalytics() { return _analytics; }
function logAnalyticsEvent(name, params = {}) {
  if (!name) return;
  if (_analytics) _analytics.logEvent(name, params);
  else if (AX_HOME_BOOT && analyticsEnabled && queuedAnalytics.length < 20) queuedAnalytics.push([name, params]);
}

const Auth = {
  currentUser: () => _auth?.currentUser || null,
  isLoggedIn: () => !!_auth?.currentUser,

  async getToken() {
    const u = _auth?.currentUser;
    return u ? u.getIdToken() : null;
  },

  getProfile() {
    try {
      const profile = JSON.parse(sessionStorage.getItem('articlex_profile') || 'null');
      const uid = _auth?.currentUser?.uid;
      return uid && (profile?.id === uid || profile?.uid === uid) ? profile : null;
    }
    catch { return null; }
  },
  setProfile(d) {
    sessionStorage.setItem('articlex_profile', JSON.stringify(d));
    const user = this.currentUser();
    if (user && (d?.id === user.uid || d?.uid === user.uid)) refreshNavbarAvatar(user);
  },
  clearProfile() { sessionStorage.removeItem('articlex_profile'); },

  async signOut() {
    await _auth?.signOut();
    this.clearProfile();
  },
};

// Coalesce simultaneous reads of the same user's profile, not article views.
const pendingProfileReads = new Map();
function apiRequest(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET') pendingProfileReads.clear();
  const uid = Auth.currentUser()?.uid;
  const coalesce = endpoint === '/auth/me' && uid && method === 'GET' &&
    Object.keys(options).every(key => key === 'method');
  if (!coalesce) return performApiRequest(endpoint, options);
  if (!pendingProfileReads.has(uid)) {
    const pending = performApiRequest(endpoint, options).finally(() => {
      if (pendingProfileReads.get(uid) === pending) pendingProfileReads.delete(uid);
    });
    pendingProfileReads.set(uid, pending);
  }
  return pendingProfileReads.get(uid).then(data => JSON.parse(JSON.stringify(data)));
}

async function performApiRequest(endpoint, options = {}) {
  const token   = await Auth.getToken();
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers, cache: 'no-store' });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const raw = await res.text();

  let data = null;
  if (contentType.includes('application/json')) {
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch (_) {
      throw new Error('Server returned invalid JSON. Check Functions/Hosting setup.');
    }
  } else {
    if (!res.ok) {
      throw new Error(`API request failed (${res.status}).`);
    }
    throw new Error('API is returning HTML instead of JSON. Verify Firebase Hosting rewrite to /api.');
  }

  if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
  return data;
}

// Phase 9.2 — optimise supported image uploads before sending to Storage.
const IMAGE_EXTENSIONS = Object.freeze({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'});
async function prepareUploadImage(file, folder = 'covers') {
  if (!['covers','content-images','avatars'].includes(folder)) throw new Error('Unsupported upload folder');
  const avatar = folder === 'avatars';
  const limit = (avatar ? 2 : 5) * 1024 * 1024;
  if (!file || !Object.hasOwn(IMAGE_EXTENSIONS, file.type) || !file.size || file.size > limit)
    throw new Error(`Choose a JPG, PNG, WebP or GIF up to ${avatar ? 2 : 5} MB`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ascii = (offset, value) => [...value].every((c,i)=>bytes[offset+i]===c.charCodeAt(0));
  const valid = file.type==='image/jpeg' ? bytes[0]===255 && bytes[1]===216 && bytes[2]===255 :
    file.type==='image/png' ? bytes.length>=8 && [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v) :
    file.type==='image/gif' ? ascii(0,'GIF87a') || ascii(0,'GIF89a') : ascii(0,'RIFF') && ascii(8,'WEBP');
  if (!valid) throw new Error('Image contents do not match its file type');
  let animatedPNG = false;
  if (file.type==='image/png') {
    const view = new DataView(bytes.buffer);
    for (let pos=8; pos+12<=bytes.length;) {
      const length=view.getUint32(pos);
      if (length > bytes.length-pos-12) throw new Error('Invalid PNG image');
      if (ascii(pos+4,'acTL')) animatedPNG=true;
      if (ascii(pos+4,'IEND')) break;
      pos += length+12;
    }
  }
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch (_) { throw new Error('Unable to decode this image'); }
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width*bitmap.height>40000000) throw new Error('Image exceeds 40 megapixels');
    // Preserve GIF, WebP and APNG as-is: canvas would flatten their animation.
    if (file.type==='image/gif' || file.type==='image/webp' || animatedPNG) return file;
    const edge = avatar ? 512 : folder==='covers' ? 1920 : 1600;
    const scale=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const encoded=await new Promise(resolve=>canvas.toBlob(resolve,file.type,0.84));
    // Keep the original when re-encoding does not actually save bytes.
    if (!encoded || encoded.type!==file.type || encoded.size>=file.size) return file;
    return new File([encoded],`image.${IMAGE_EXTENSIONS[file.type]}`,{type:file.type});
  } finally { bitmap.close(); }
}

async function uploadImage(file, folder = 'covers', onProgress) {
  const user = _auth?.currentUser;
  if (!user || !_storage) throw new Error('Must be signed in to upload');
  const prepared=await prepareUploadImage(file,folder);
  if (_auth.currentUser?.uid!==user.uid) throw new Error('Account changed during upload');
  const ext=IMAGE_EXTENSIONS[prepared.type];
  const suffix=Array.from(crypto.getRandomValues(new Uint8Array(8)),v=>v.toString(16).padStart(2,'0')).join('');
  const name=folder==='avatars'?`avatar.${ext}`:`${Date.now()}-${suffix}.${ext}`;
  const task=_storage.ref(`${folder}/${user.uid}/${name}`).put(prepared,{
    contentType:prepared.type,cacheControl:folder==='avatars'?'no-cache':'private, max-age=3600'
  });
  if (typeof onProgress==='function') task.on('state_changed',snap=>onProgress(snap.totalBytes ? 100*snap.bytesTransferred/snap.totalBytes : 0));
  const snap=await task;
  if (_auth.currentUser?.uid!==user.uid) throw new Error('Account changed during upload');
  return snap.ref.getDownloadURL();
}

function onAuthReady(cb) {
  if (!_auth) {
    cb(null);
    return;
  }
  _auth.onAuthStateChanged(cb);
}

const Toast = {
  _c: null,
  _init() {
    if (this._c) return;
    this._c = document.getElementById('toast-container');
    if (!this._c) {
      this._c = document.createElement('div');
      this._c.id = 'toast-container';
      this._c.className = 'toast-container';
      document.body.appendChild(this._c);
    }
  },
  show(msg, type = 'info', ms = 3500) {
    this._init();
    const icons = { success: '✓', error: '✕', info: 'ℹ' };
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.textContent = icons[type];
    const message = document.createElement('span');
    message.textContent = msg;
    el.append(icon, message);
    this._c.appendChild(el);
    setTimeout(() => {
      el.classList.add('toast-leaving');
      setTimeout(() => el.remove(), 300);
    }, ms);
  },
  success: (m) => Toast.show(m, 'success'),
  error:   (m) => Toast.show(m, 'error'),
  info:    (m) => Toast.show(m, 'info'),
};

const Theme = {
  init() {
    document.documentElement.setAttribute('data-theme',
      localStorage.getItem('articlex_theme') || 'light');
    this._sync();
  },
  toggle() {
    const n = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', n);
    localStorage.setItem('articlex_theme', n);
    this._sync();
  },
  _sync() {
    const btn = document.getElementById('theme-toggle');
    if (btn) {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      btn.textContent = dark ? '☀️' : '🌙';
      btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    }
  },
};

Theme.init();

function buildNavbar(fbUser) {
  const nav = document.getElementById('navbar');
  if (!nav) return;

  nav.innerHTML = `
    <div class="container">
      <div class="navbar-inner">
        <a href="index.html" class="logo">ArticleX</a>
        <div class="nav-search">
          <span class="nav-search-icon" aria-hidden="true">🔍</span>
          <input type="text" id="nav-search-input" aria-label="Search articles" placeholder="Search articles…">
        </div>
        <div class="nav-links">
          ${fbUser ? `
            <a href="write.html" class="btn btn-primary btn-sm">✍️ Write</a>
            <div class="dropdown" id="user-dd">
              <button class="nav-profile-photo" id="dd-trigger" type="button" aria-label="Open profile menu" aria-expanded="false">
                <span class="nav-profile-initial" aria-hidden="true">U</span>
              </button>
              <div class="dropdown-menu">
                <div class="dropdown-email">
                  ${esc(fbUser.email)}
                </div>
                <div class="dropdown-divider"></div>
                <a href="profile.html" class="dropdown-item">👤 My Profile</a>
                <a href="write.html"   class="dropdown-item">✍️ Write Article</a>
                <div class="dropdown-divider"></div>
                <button class="dropdown-item danger" id="logout-btn">🚪 Sign Out</button>
              </div>
            </div>` : `
            <a href="login.html"  class="btn-ghost btn">Sign in</a>
            <a href="signup.html" class="btn btn-primary btn-sm">Get started</a>`}
          <button type="button" class="theme-toggle" id="theme-toggle" aria-label="Toggle colour theme">🌙</button>
        </div>
      </div>
    </div>`;

  Theme._sync();
  if (fbUser) refreshNavbarAvatar(fbUser);

  document.getElementById('theme-toggle')
    ?.addEventListener('click', () => Theme.toggle());

  const dd = document.getElementById('user-dd');
  document.getElementById('dd-trigger')
    ?.addEventListener('click', e => {
      e.stopPropagation();
      e.currentTarget.setAttribute('aria-expanded', String(dd.classList.toggle('open')));
    });


  document.getElementById('logout-btn')
    ?.addEventListener('click', async () => {
      await Auth.signOut();
      Toast.success('Signed out');
      setTimeout(() => window.location.href = 'index.html', 600);
    });

  const si = document.getElementById('nav-search-input');
  const q  = new URLSearchParams(location.search).get('search');
  if (si && q) si.value = q;
  si?.addEventListener('keydown', e => {
    if (e.key === 'Enter' && si.value.trim())
      window.location.href = `index.html?search=${encodeURIComponent(si.value.trim())}`;
  });
}

// The initial stays in place until a valid photo finishes loading.
function refreshNavbarAvatar(fbUser) {
  const button = document.getElementById('dd-trigger');
  if (!fbUser || !button || !button.classList.contains('nav-profile-photo')) return;
  const profile = Auth.getProfile();
  const name = String(profile?.username || fbUser.displayName || fbUser.email?.split('@')[0] || 'User').trim() || 'User';
  const initial = button.querySelector('.nav-profile-initial');
  initial.textContent = Array.from(name)[0].toUpperCase();
  button.title = name;
  button.setAttribute('aria-label', `Open profile menu for ${name}`);
  // An explicitly empty stored avatar means the user removed their photo.
  const url = cardImageUrl(typeof profile?.avatar === 'string' ? profile.avatar : fbUser.photoURL);
  const previous = button.querySelector('.nav-profile-image');
  if (previous && previous.src === url) return;
  previous?.remove();
  if (!url) return;
  const image = document.createElement('img');
  image.className = 'nav-profile-image';
  image.alt = '';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('load', () => image.classList.add('is-loaded'), {once:true});
  image.addEventListener('error', () => image.remove(), {once:true});
  button.append(image);
  image.src = url;
}

function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
}
function cardImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}
const escapeHtml = esc;

function timeAgo(iso) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7)  return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function getCategoryEmoji(tags = []) {
  const map = {
    tech:'💻', code:'💻', programming:'💻', science:'🔬', health:'💊',
    fitness:'🏋️', travel:'✈️', food:'🍜', art:'🎨', music:'🎵',
    business:'💼', finance:'📈', design:'✏️', politics:'🏛️',
    sports:'⚽', culture:'🌐', education:'📚', nature:'🌿',
  };
  for (const t of tags)
    for (const [k, v] of Object.entries(map))
      if (t.includes(k)) return v;
  return '📝';
}

function filterByTag(tag) {
  window.location.href = `index.html?tag=${encodeURIComponent(tag)}`;
}

function renderArticleCard(a) {
  const author    = a.author || {};
  const date      = new Date(a.createdAt).toLocaleDateString('en-US',
    { month: 'short', day: 'numeric', year: 'numeric' });
  const tagsHtml  = (Array.isArray(a.tags) ? a.tags : []).filter(t => typeof t === 'string').slice(0, 2)
    .map(t => `<a class="tag" href="index.html?tag=${esc(encodeURIComponent(t))}">${esc(t)}</a>`).join('');
  const articleId = a.id || a._id;
  const likes = Number(a.likeCount ?? a.likes?.length ?? 0) || 0;
  const image = cardImageUrl(a.image);
  const avatar = cardImageUrl(author.avatar);
  const href = `article.html?id=${encodeURIComponent(String(articleId || ''))}`;

  return `
    <div class="article-card" data-article-href="${esc(href)}">
      <div class="card-image">
        ${image
          ? `<img src="${esc(image)}" alt="${esc(a.title)}" loading="lazy" decoding="async">`
          : `<div class="card-image-placeholder">${getCategoryEmoji((Array.isArray(a.tags) ? a.tags : []).filter(t => typeof t === 'string'))}</div>`}
      </div>
      <div class="card-body">
        ${tagsHtml ? `<div class="card-tags">${tagsHtml}</div>` : ''}
        <h3 class="card-title"><a href="${esc(href)}">${esc(a.title)}</a></h3>
        <p class="card-excerpt">${esc(a.excerpt || '')}</p>
        <div class="card-footer">
          <div class="card-author">
            <div class="avatar card-avatar">
              ${avatar
                ? `<img src="${esc(avatar)}" loading="lazy" decoding="async" alt="${esc(author.username)}">`
                : esc(String(author.username || 'U')[0].toUpperCase())}
            </div>
            <div class="card-author-info">
              <span class="card-author-name">${esc(author.username || 'Anonymous')}</span>
              <span class="card-meta">${date}</span>
            </div>
          </div>
          <div class="card-stats">
            <span class="card-stat">❤️ ${likes}</span>
            <span class="card-stat">👁 ${Number(a.views) || 0}</span>
            <span class="read-time">📖 ${Number(a.readTime) || 1}m</span>
          </div>
        </div>
      </div>
    </div>`;
}

function requireAuth(redirect = 'login.html') {
  if (!_auth?.currentUser) {
    Toast.info('Please sign in to continue');
    setTimeout(() => window.location.href = redirect, 800);
    return false;
  }
  return true;
}

function showModal(title, text, onConfirm) {
  let o = document.getElementById('confirm-modal');
  if (!o) {
    o = document.createElement('div');
    o.id = 'confirm-modal';
    o.className = 'modal-overlay';
    o.innerHTML = `
      <div class="modal">
        <h3 class="modal-title" id="m-title"></h3>
        <p  class="modal-text"  id="m-text"></p>
        <div class="modal-actions">
          <button class="btn btn-secondary" id="m-cancel">Cancel</button>
          <button class="btn btn-danger"    id="m-confirm">Delete</button>
        </div>
      </div>`;
    document.body.appendChild(o);
  }
  document.getElementById('m-title').textContent = title;
  document.getElementById('m-text').textContent  = text;
  o.classList.add('open');
  const close = () => o.classList.remove('open');
  document.getElementById('m-cancel').onclick  = close;
  o.onclick = e => { if (e.target === o) close(); };
  document.getElementById('m-confirm').onclick = () => { close(); onConfirm(); };
}

// One delegated listener, even when the navbar or card grid is rebuilt.
document.addEventListener('click', e => {
  document.getElementById('user-dd')?.classList.remove('open');
  document.getElementById('dd-trigger')?.setAttribute('aria-expanded', 'false');
  if (e.defaultPrevented || !(e.target instanceof Element) ||
      e.target.closest('a,button,input,textarea,select,label') || window.getSelection()?.toString()) return;
  const card = e.target.closest('[data-article-href]');
  if (card && /^article\.html\?id=/.test(card.dataset.articleHref))
    window.location.href = card.dataset.articleHref;
});

document.addEventListener('DOMContentLoaded', () => {
  Toast._init();
  logAnalyticsEvent('page_view', {
    page_path: window.location.pathname,
    page_title: document.title,
  });
  if (!hasRealFirebaseConfig) {
    Toast.info('Firebase is not configured yet. Add your config to enable auth and API calls.', 5000);
  }

  buildNavbar(null);

  onAuthReady(fbUser => {
    if (!AX_HOME_BOOT || fbUser || document.getElementById('user-dd')) buildNavbar(fbUser);
    if (fbUser && !Auth.getProfile() && !document.getElementById('signup-form') && !document.getElementById('login-form')) {
      apiRequest('/auth/me').then(p => {
        if (Auth.currentUser()?.uid === fbUser.uid) Auth.setProfile(p);
      }).catch(() => {});
    }
    if (!fbUser) Auth.clearProfile();
  });
});

/* ArticleX — mobile search. Append once to frontend/script.js. */
(() => {
  function initMobileSearch() {
    if (!document.getElementById('navbar') || document.body.classList.contains('olive-auth-page') ||
        document.getElementById('ax-mobile-search')) return;
    const mobile = window.matchMedia('(max-width: 768px)');
    const icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></svg>';
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'ax-mobile-search';
    button.className = 'ax-search-fab';
    button.setAttribute('aria-label', 'Search articles');
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'ax-search-dialog');
    button.setAttribute('aria-expanded', 'false');
    button.innerHTML = icon;
    const dialog = document.createElement('dialog');
    dialog.id = 'ax-search-dialog';
    dialog.className = 'ax-search-dialog';
    dialog.setAttribute('aria-labelledby', 'ax-search-title');
    dialog.innerHTML = `
      <div class="ax-search-sheet">
        <div class="ax-search-heading">
          <div><p class="ax-search-kicker">THE OLIVE EDITION</p><h2 id="ax-search-title">Find your next read.</h2></div>
          <button type="button" class="ax-search-close" aria-label="Close search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
        </div>
        <p class="ax-search-hint">Discover stories, ideas and topics.</p>
        <form class="ax-search-form" action="index.html" method="get" role="search">
          <label class="ax-search-field" for="ax-search-query">${icon}<input id="ax-search-query" name="search" type="search" placeholder="Search articles…" aria-label="Search articles" enterkeyhint="search" autocomplete="off" maxlength="200" required></label>
          <button type="submit" class="ax-search-submit">Search <span aria-hidden="true">→</span></button>
        </form>
      </div>`;
    document.body.append(button, dialog);
    const input = dialog.querySelector('input');
    const form = dialog.querySelector('form');
    const close = () => { if (dialog.open) dialog.close(); };
    button.addEventListener('click', () => {
      if (!mobile.matches || dialog.open) return;
      input.value = new URLSearchParams(location.search).get('search') || '';
      dialog.showModal();
      button.setAttribute('aria-expanded', 'true');
      input.focus({ preventScroll: true });
    });
    dialog.querySelector('.ax-search-close').addEventListener('click', close);
    dialog.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
    dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
    dialog.addEventListener('close', () => {
      button.setAttribute('aria-expanded', 'false');
      if (mobile.matches) button.focus({ preventScroll: true });
    });
    input.addEventListener('input', () => input.setCustomValidity(''));
    form.addEventListener('submit', event => {
      input.value = input.value.trim();
      if (!input.value) {
        event.preventDefault();
        input.setCustomValidity('Enter a search term.');
        input.reportValidity();
      }
    });
    mobile.addEventListener('change', event => { if (!event.matches) close(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMobileSearch, { once: true });
  else initMobileSearch();
})();

/* ArticleX — live article suggestions. Append once to frontend/script.js. */
(() => {
  'use strict';
  const selector = '#nav-search-input, #navbar .nav-search input, #ax-search-query';
  const debounceMs = 300;
  const maxResults = 6;
  const cache = new Map();
  const states = new WeakMap();
  let active = null;
  let serial = 0;

  const text = (value) => typeof value === 'string' ? value.trim() : '';
  const queryOf = (input) => text(input.value).slice(0, 200);
  const normalise = (value) => text(value).toLowerCase();

  function setup(input) {
    if (states.has(input)) return states.get(input);
    const mobile = input.id === 'ax-search-query';
    const anchor = input.closest(mobile ? '.ax-search-field' : '.nav-search');
    if (!anchor) return null;
    const panel = document.createElement('div');
    panel.className = 'ax-suggestions' + (mobile ? ' ax-suggestions-mobile' : '');
    panel.hidden = true;
    const heading = document.createElement('div');
    heading.className = 'ax-suggestions-heading';
    heading.textContent = 'Matching stories';
    const list = document.createElement('div');
    list.className = 'ax-suggestions-list';
    list.id = `ax-suggestions-list-${++serial}`;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Matching articles');
    const status = document.createElement('div');
    status.className = 'ax-suggestions-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    panel.append(heading, status, list);
    if (mobile) anchor.after(panel);
    else anchor.append(panel);
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('maxlength', '200');
    const state = {input, panel, list, status, mobile, timer: null, controller: null, version: 0, rows: [], selected: -1, composing: false};
    states.set(input, state);
    // Keep the text field focused when choosing an option with a mouse.
    list.addEventListener('mousedown', e => e.preventDefault());
    list.addEventListener('click', e => {
      const option = e.target.closest('[data-ax-option]');
      if (option && list.contains(option)) choose(state, Number(option.dataset.axOption));
    });
    return state;
  }

  function cancel(state) {
    clearTimeout(state.timer);
    state.timer = null;
    state.controller?.abort();
    state.controller = null;
    state.version++;
  }
  function close(state) {
    if (!state) return;
    cancel(state);
    state.panel.hidden = true;
    state.input.setAttribute('aria-expanded', 'false');
    state.input.removeAttribute('aria-activedescendant');
    state.selected = -1;
    state.rows = [];
    state.list.replaceChildren();
    state.status.textContent = '';
    if (active === state) active = null;
  }
  function open(state, message) {
    state.panel.hidden = false;
    state.input.setAttribute('aria-expanded', 'true');
    state.status.textContent = message;
    state.rows = [];
    state.selected = -1;
    state.input.removeAttribute('aria-activedescendant');
    state.list.replaceChildren();
  }
  function isCurrent(state, version, query) {
    return active === state && state.version === version && state.input.isConnected &&
      queryOf(state.input) === query && (!state.mobile || state.input.closest('dialog')?.open);
  }

  function rank(article, query) {
    const title = normalise(article.title);
    if (title === query) return 0;
    if (title.startsWith(query)) return 1;
    if (title.includes(query)) return 2;
    if (normalise(article.excerpt).includes(query)) return 3;
    return 4;
  }
  function render(state, rows) {
    state.rows = rows;
    state.selected = -1;
    state.input.removeAttribute('aria-activedescendant');
    state.list.replaceChildren();
    if (!rows.length) {
      state.status.textContent = 'No matches in recent stories. Try a different search.';
      return;
    }
    state.status.textContent = `${rows.length} ${rows.length === 1 ? 'suggestion' : 'suggestions'} · Select to read`;
    const fragment = document.createDocumentFragment();
    rows.forEach((article, i) => {
      const option = document.createElement('div');
      option.id = `${state.list.id}-option-${i}`;
      option.className = 'ax-suggestion-option';
      option.dataset.axOption = String(i);
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const icon = document.createElement('span');
      icon.className = 'ax-suggestion-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5c3.5-1 6.5-.3 9 1.5 2.5-1.8 5.5-2.5 9-1.5V19c-3.5-1-6.5-.3-9 1.5-2.5-1.8-5.5-2.5-9-1.5zM12 6v14.5"/></svg>';
      const copy = document.createElement('span');
      copy.className = 'ax-suggestion-copy';
      const title = document.createElement('span');
      title.className = 'ax-suggestion-title';
      title.textContent = article.title;
      const meta = document.createElement('span');
      meta.className = 'ax-suggestion-meta';
      meta.textContent = article.author || 'Article';
      copy.append(title, meta);
      const arrow = document.createElement('span');
      arrow.className = 'ax-suggestion-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↗';
      option.append(icon, copy, arrow);
      fragment.append(option);
    });
    state.list.append(fragment);
  }
  function choose(state, index) {
    const article = state.rows[index];
    if (!article) return;
    close(state);
    window.location.assign(`article.html?id=${encodeURIComponent(article.id)}`);
  }
  function select(state, index) {
    state.selected = index;
    const options = Array.from(state.list.children);
    options.forEach((option, i) => option.setAttribute('aria-selected', String(i === index)));
    if (index < 0) state.input.removeAttribute('aria-activedescendant');
    else {
      state.input.setAttribute('aria-activedescendant', options[index].id);
      options[index].scrollIntoView({block: 'nearest', inline: 'nearest'});
    }
  }

  async function load(state, query, version) {
    const key = normalise(query);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.time < 45000) {
      if (isCurrent(state, version, query)) render(state, cached.rows);
      return;
    }
    const controller = new AbortController();
    state.controller = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      // Existing public API searches within a page; limit 50 is its supported maximum.
      const params = new URLSearchParams({search: query, limit: '50', page: '1', sort: 'newest'});
      const response = await fetch(`/api/articles?${params}`, {signal: controller.signal, headers: {Accept: 'application/json'}, cache: 'no-store'});
      if (!response.ok) throw new Error('Search request failed');
      const data = await response.json();
      if (!Array.isArray(data.articles)) throw new Error('Invalid search response');
      const seen = new Set();
      const rows = data.articles.filter(a => a && text(a.id) && text(a.title))
        .sort((a, b) => rank(a, key) - rank(b, key))
        .filter(a => { if (seen.has(a.id)) return false; seen.add(a.id); return true; })
        .slice(0, maxResults)
        .map(a => ({id: a.id, title: text(a.title), author: text(a.author?.username)}));
      cache.set(key, {time: Date.now(), rows});
      if (cache.size > 24) cache.delete(cache.keys().next().value);
      if (isCurrent(state, version, query)) render(state, rows);
    } catch (_) {
      if (isCurrent(state, version, query)) open(state, 'Suggestions unavailable. You can still submit your search.');
    } finally {
      clearTimeout(timeout);
      if (state.controller === controller) state.controller = null;
    }
  }
  function schedule(state) {
    if (!state || state.composing) return;
    if (active && active !== state) close(active);
    active = state;
    cancel(state);
    const query = queryOf(state.input);
    if (query.length < 2) { close(state); return; }
    open(state, 'Searching articles…');
    const version = state.version;
    state.timer = setTimeout(() => {
      if (isCurrent(state, version, query)) load(state, query, version);
    }, debounceMs);
  }

  // Delegation also handles the navbar being rebuilt after Firebase sign-in.
  document.addEventListener('focusin', e => {
    if (e.target.matches(selector)) schedule(setup(e.target));
    else if (active && !active.panel.contains(e.target)) close(active);
  });
  document.addEventListener('input', e => {
    if (e.target.matches(selector) && !e.isComposing) schedule(setup(e.target));
  });
  document.addEventListener('compositionstart', e => {
    if (!e.target.matches(selector)) return;
    const state = setup(e.target);
    if (state) { close(state); state.composing = true; }
  });
  document.addEventListener('compositionend', e => {
    if (!e.target.matches(selector)) return;
    const state = setup(e.target);
    if (state) { state.composing = false; schedule(state); }
  });
  document.addEventListener('pointerdown', e => {
    if (active && e.target !== active.input && !active.panel.contains(e.target)) close(active);
  }, true);
  document.addEventListener('keydown', e => {
    if (!e.target.matches(selector) || e.isComposing) return;
    const state = states.get(e.target);
    if (!state || state.panel.hidden) return;
    if (e.key === 'Tab') { close(state); return; }
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation(); close(state); return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && state.rows.length) {
      e.preventDefault(); e.stopPropagation();
      const n = state.rows.length;
      select(state, e.key === 'ArrowDown' ? (state.selected + 1) % n : (state.selected <= 0 ? n - 1 : state.selected - 1));
    } else if (e.key === 'Enter' && state.selected >= 0) {
      // Capture before the existing navbar Enter handler or mobile form submit.
      e.preventDefault(); e.stopPropagation(); choose(state, state.selected);
    }
  }, true);
  document.addEventListener('close', e => {
    if (active?.mobile && e.target.id === 'ax-search-dialog') close(active);
  }, true);
  window.matchMedia('(max-width: 768px)').addEventListener('change', () => close(active));
  window.addEventListener('pagehide', () => close(active));
})();
