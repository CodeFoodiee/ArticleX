'use strict';
// ArticleX profile workspace. Uses the existing authenticated API and local draft format.
(() => {
  const root = document.getElementById('profile-container');
  const requestedId = new URLSearchParams(location.search).get('id');
  const state = { user: null, viewer: null, own: false, articles: [], total: 0, tab: 'articles', drafts: [], bookmarks: null, bookmarkFailures: [], bookmarkQuery: '', bookmarkSort: 'saved', bookmarkShown: 0, query: '', sort: 'newest', generation: 0, busy: false };
  const e = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icons = {
    pen:'<path d="m14 5 5 5M4 20l4-1 12-12-4-4L4 15z"/>', book:'<path d="M4 5h7a3 3 0 0 1 3 3v12a4 4 0 0 0-4-3H4zm10 3a3 3 0 0 1 3-3h4v12h-3a4 4 0 0 0-4 3"/>', eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>', heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>', comment:'<path d="M21 11a8 8 0 0 1-8 8H4l2-4a8 8 0 1 1 15-4Z"/>', bookmark:'<path d="M6 4h12v17l-6-4-6 4z"/>', settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>', arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>', camera:'<rect x="3" y="6" width="18" height="15" rx="3"/><path d="m8 6 2-3h4l2 3"/><circle cx="12" cy="13" r="3"/>', trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6m4-6v6"/>', clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };
  const icon = name => `<svg class="pd-icon" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.book}</svg>`;
  const safeUrl = value => { try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : ''; } catch { return ''; } };
  const n = x => Number.isFinite(Number(x)) ? Math.max(0, Number(x)) : 0;
  const fmt = x => n(x).toLocaleString();
  const date = (value, options = {month:'short', day:'numeric', year:'numeric'}) => {
    if (!value) return '';
    const seconds = value?._seconds ?? value?.seconds;
    const d = new Date(typeof seconds === 'number' ? seconds * 1000 : value);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, options);
  };
  const idOf = a => String(a.id || a._id || '');
  const articleUrl = id => `article.html?id=${encodeURIComponent(id)}`;
  const writeUrl = id => id && id !== 'new' ? `write.html?id=${encodeURIComponent(id)}` : 'write.html';
  const countLikes = a => n(a.likeCount ?? a.likes?.length);
  const empty = (title, text, action = '') => `<div class="pd-empty"><span class="pd-empty-mark">${icon('book')}</span><h3>${e(title)}</h3><p>${e(text)}</p>${action}</div>`;
  const button = (label, action, id = '', extra = '') => `<button type="button" class="pd-button ${extra}" data-action="${action}" data-id="${e(id)}">${e(label)}</button>`;
  const avatar = user => safeUrl(user.avatar) ? `<img src="${e(safeUrl(user.avatar))}" alt="" referrerpolicy="no-referrer">` : `<span>${e((user.username || 'Writer').trim().charAt(0).toUpperCase() || 'W')}</span>`;
  const tabLabels = {articles:'Published stories',drafts:'Drafts',bookmarks:'Saved stories',settings:'Settings'};
  function readDrafts() {
    if (!state.own || !state.viewer) return [];
    const prefix = `articlex_draft_v2:${state.viewer.uid}:`;
    try {
      return Object.keys(localStorage).filter(k => k.startsWith(prefix)).map(key => {
        try { const data = JSON.parse(localStorage.getItem(key)); return data && ['title','excerpt','content','tags','image'].some(f => typeof data[f] === 'string' && data[f].trim()) ? { ...data, key, editId:key.slice(prefix.length) } : null; } catch { return null; }
      }).filter(Boolean).sort((a,b) => n(b.savedAt)-n(a.savedAt));
    } catch { return []; }
  }
  async function load(viewer) {
    const gen = ++state.generation;
    state.bookmarkLoading = false; state.viewer = viewer; state.own = !!viewer && (!requestedId || requestedId === viewer.uid); state.tab = 'articles'; state.query = ''; state.bookmarks = null; state.bookmarkQuery = ''; state.bookmarkSort = 'saved';
    if (!requestedId && !viewer) { location.replace('login.html?redirect=profile.html'); return; }
    root.setAttribute('aria-busy','true'); root.innerHTML = '<div class="pd-loading" role="status"><div class="loader"></div><p>Opening your writing space…</p></div>';
    try {
      const userId = state.own ? viewer.uid : requestedId;
      const query = `/articles?authorId=${encodeURIComponent(userId)}&limit=50`;
      const [ownUser, first] = await Promise.all([state.own ? apiRequest('/auth/me') : Promise.resolve(null), apiRequest(`${query}&page=1`)]);
      if (gen !== state.generation) return;
      let articles = first.articles || [];
      const pages = Math.min(10, Math.max(1, n(first.pagination?.pages)));
      for (let page=2; page<=pages; page++) {
        const result = await apiRequest(`${query}&page=${page}`);
        if (gen !== state.generation) return;
        articles = articles.concat(result.articles || []);
      }
      state.articles = [...new Map(articles.map(a=>[idOf(a),a])).values()]; state.total = first.pagination?.total ?? state.articles.length;
      state.user = ownUser || state.articles[0]?.author || {id:userId,username:'Writer',bio:'',avatar:''};
      if (state.own) Auth.setProfile(state.user);
      state.drafts = readDrafts(); document.title = `${state.user.username || 'Writer'} — ArticleX`; render();
    } catch (err) {
      if (gen === state.generation) root.innerHTML = empty('Could not open profile', err.message, button('Try again','retry'));
    } finally { if (gen === state.generation) root.setAttribute('aria-busy','false'); }
  }
  function render() {
    const u = state.user, own = state.own, articles = state.articles;
    const stats = [['book','Published',state.total],['eye','Views',articles.reduce((s,a)=>s+n(a.views),0)],['heart','Likes',articles.reduce((s,a)=>s+countLikes(a),0)],['comment','Comments',articles.reduce((s,a)=>s+n(a.commentCount),0)]];
    const joined = date(u.createdAt,{month:'long',year:'numeric'});
    const tabs = own ? Object.keys(tabLabels) : ['articles'];
    root.innerHTML = `<div class="pd-intro"><div><span class="pd-kicker">THE OLIVE EDITION / ${own?'WRITER WORKSPACE':'AUTHOR PROFILE'}</span><h1>${own?'Your writing space.':'Meet the author.'}</h1><p>${own?'A home for your ideas, stories and the readers you reach.':'Explore stories and perspectives from this writer.'}</p></div>${own?`<a class="pd-button pd-primary" href="write.html">${icon('pen')} New story ${icon('arrow')}</a>`:''}</div>
    <section class="pd-hero" aria-label="Author profile"><div class="pd-identity"><div class="pd-avatar">${avatar(u)}</div><div class="pd-identity-copy"><span class="pd-overline">${own?'YOUR AUTHOR PROFILE':'ARTICLE X WRITER'}</span><h2>${e(u.username || 'Writer')}</h2><p>${e(u.bio || (own?'Add a bio to introduce yourself to readers.':'No bio available.'))}</p>${joined?`<small>Member since ${e(joined)}</small>`:''}</div></div>${own?`<button class="pd-button pd-on-olive" type="button" data-tab="settings">${icon('settings')} Edit profile</button>`:''}</section>
    <section class="pd-stats" aria-label="Author statistics">${stats.map(([i,label,v])=>`<div class="pd-stat"><div class="pd-stat-label">${icon(i)} ${label}</div><strong>${fmt(v)}</strong><small>${label==='Published'?'Stories shared':'Across loaded stories'}</small></div>`).join('')}</section>
    ${state.total>articles.length?`<p class="pd-note">Showing ${fmt(articles.length)} of ${fmt(state.total)} stories. Engagement totals cover loaded stories only.</p>`:''}
    <div class="pd-workspace"><section class="pd-main"><div class="pd-tabs" aria-label="Profile sections">${tabs.map(t=>`<button type="button" data-tab="${t}" aria-pressed="${t===state.tab}">${icon({articles:'book',drafts:'pen',bookmarks:'bookmark',settings:'settings'}[t])}<span>${tabLabels[t]}</span>${t==='drafts'?`<small>${state.drafts.length}</small>`:''}</button>`).join('')}</div><div id="pd-panel"></div></section>
    ${own?`<aside class="pd-aside"><section class="pd-side-card pd-inspiration"><span class="pd-overline">KEEP CREATING</span><h2>Every word counts.</h2><p>Make a little space for the next idea.</p><a href="write.html" class="pd-button pd-on-olive">Start writing ${icon('arrow')}</a></section><section class="pd-side-card"><span class="pd-kicker">AT A GLANCE</span><h3>Story highlights</h3><div id="pd-highlights"></div></section><section class="pd-side-card pd-private"><span class="pd-kicker">YOUR WORKSPACE</span><p>Drafts are saved on this device. Only your published stories are public.</p></section></aside>`:''}</div>`;
    if (!own) root.querySelector('.pd-workspace').classList.add('pd-public');
    renderHighlights(); renderPanel();
  }
  function renderHighlights() {
    const el = document.getElementById('pd-highlights'); if (!el) return;
    const top = [...state.articles].sort((a,b)=>n(b.views)-n(a.views))[0];
    const recent = state.articles[0];
    el.innerHTML = top ? `<div class="pd-highlight"><small>Most viewed</small><a href="${articleUrl(idOf(top))}">${e(top.title)}</a><span>${fmt(top.views)} views</span></div><div class="pd-highlight"><small>Latest story</small><a href="${articleUrl(idOf(recent))}">${e(recent.title)}</a><span>${e(date(recent.createdAt))}</span></div>` : '<p class="pd-note">Your story highlights will appear after you publish.</p>';
  }
  function articleCard(a, manage = false, saved = false) {
    const id = idOf(a), img = safeUrl(a.image);
    return `<article class="pd-story"><a class="pd-story-cover" href="${articleUrl(id)}" aria-label="Read ${e(a.title)}">${img?`<img src="${e(img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:icon('book')}</a><div class="pd-story-body"><div class="pd-story-meta">${e(date(a.createdAt))}${a.readTime?` · ${fmt(a.readTime)} min read`:''}</div><h3><a href="${articleUrl(id)}">${e(a.title || 'Untitled')}</a></h3><p>${e(a.excerpt || '')}</p><div class="pd-story-bottom"><span>${icon('eye')} ${fmt(a.views)} ${icon('heart')} ${fmt(countLikes(a))} ${icon('comment')} ${fmt(a.commentCount)}</span>${manage?`<div class="pd-story-actions"><a class="pd-button" href="${writeUrl(id)}">Edit</a>${button('Delete','delete-article',id,'pd-danger')}</div>`:saved?`<div class="pd-story-actions">${button('Remove saved','remove-bookmark',id)}</div>`:''}</div></div></article>`;
  }
  function articleList() {
    const q = state.query.toLowerCase().trim();
    let a = state.articles.filter(a=>!q || [a.title,a.excerpt,...(Array.isArray(a.tags)?a.tags:[])].some(v=>String(v||'').toLowerCase().includes(q)));
    if (state.sort==='views') a.sort((a,b)=>n(b.views)-n(a.views));
    if (state.sort==='likes') a.sort((a,b)=>countLikes(b)-countLikes(a));
    document.getElementById('pd-story-list').innerHTML = a.length ? a.map(a=>articleCard(a,state.own)).join('') : empty(q?'No matching stories':'No stories published yet',q?'Try a different search.':state.own?'Your first story starts with a single word.':'This writer has not published any stories.',!q&&state.own?'<a class="pd-button pd-primary" href="write.html">Write your first story</a>':'');
  }
  function renderPanel() {
    const panel = document.getElementById('pd-panel'); if (!panel) return;
    if (state.tab==='articles') {
      panel.innerHTML = `<div class="pd-panel-head"><div><h2>Published stories</h2><p>${fmt(state.total)} ${state.total===1?'story':'stories'} shared with readers.</p></div></div><div class="pd-filters"><input class="form-input" id="pd-search" type="search" placeholder="Find a story…" aria-label="Search your stories" value="${e(state.query)}"><select class="form-input" id="pd-sort" aria-label="Sort stories"><option value="newest">Newest first</option><option value="views">Most viewed</option><option value="likes">Most liked</option></select></div><div id="pd-story-list" class="pd-list"></div>`;
      document.getElementById('pd-sort').value = state.sort; articleList();
    } else if (state.tab==='drafts') {
      state.drafts=readDrafts(); panel.innerHTML = `<div class="pd-panel-head"><div><h2>Unfinished ideas</h2><p>Private drafts saved on this browser.</p></div><a class="pd-button" href="write.html">New story</a></div><div class="pd-list">${state.drafts.length?state.drafts.map(d=>`<article class="pd-story pd-draft"><div class="pd-draft-icon">${icon('pen')}</div><div class="pd-story-body"><div class="pd-story-meta">${d.editId==='new'?'New story':'Unpublished edits'} · ${e(date(d.savedAt)||'Saved locally')}</div><h3>${e(d.title||'Untitled draft')}</h3><p>${e(String(d.excerpt||d.content||'').slice(0,160))}</p><div class="pd-story-actions"><a class="pd-button pd-primary" href="${writeUrl(d.editId)}">Resume</a>${button('Discard','discard-draft',d.key,'pd-danger')}</div></div></article>`).join(''):empty('No local drafts','Your saved Writing Studio drafts will appear here.','<a class="pd-button pd-primary" href="write.html">Start writing</a>')}</div>`;
    } else if (state.tab==='bookmarks') {
      panel.innerHTML = `<div class="pd-panel-head"><div><h2>Saved stories</h2><p id="pd-saved-count">Your personal reading list.</p></div>${button('Refresh','retry-bookmarks')}</div><div class="pd-filters"><input class="form-input" id="pd-saved-search" type="search" placeholder="Search loaded stories…" aria-label="Search saved stories" value="${e(state.bookmarkQuery)}"><select class="form-input" id="pd-saved-sort" aria-label="Sort saved stories"><option value="saved">Recently saved</option><option value="newest">Newest published</option><option value="title">Title A–Z</option></select></div><div id="pd-bookmark-list" class="pd-list" aria-live="polite"></div>`; document.getElementById('pd-saved-sort').value=state.bookmarkSort; if (!state.bookmarkLoading) loadBookmarks(true); else document.getElementById('pd-bookmark-list').textContent='Loading saved stories…';
    } else if (state.tab==='settings') {
      const u=state.user;
      panel.innerHTML=`<div class="pd-panel-head"><div><h2>Profile settings</h2><p>Make your author profile your own.</p></div></div><div class="pd-settings-avatar"><div class="pd-avatar pd-small-avatar">${avatar(u)}</div><div><label class="pd-button pd-file-label">${icon('camera')} Upload photo<input id="pd-avatar-file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></label><p class="pd-note">JPG, PNG, WebP or GIF · up to 2 MB.</p></div></div><form id="pd-settings-form"><div class="form-group"><label class="form-label" for="pd-name">Display name</label><input id="pd-name" class="form-input" required minlength="2" maxlength="30" value="${e(u.username||'')}"></div><div class="form-group"><label class="form-label" for="pd-bio">Bio</label><textarea id="pd-bio" class="form-input" maxlength="200" rows="3" placeholder="Tell readers a little about yourself…">${e(u.bio||'')}</textarea><div class="char-count" id="pd-bio-count">${String(u.bio||'').length} / 200</div></div><div class="form-group"><label class="form-label" for="pd-avatar-url">Avatar URL (optional)</label><input id="pd-avatar-url" type="url" class="form-input" value="${e(u.avatar||'')}" placeholder="https://…"></div><button class="pd-button pd-primary" id="pd-save" type="submit">Save changes</button></form><div class="pd-account"><h3>Account security</h3><p>${e(state.viewer.email||'No email on this account')}</p>${button('Send password reset','reset-password')}</div>`;
    }
  }
  async function loadBookmarks(reset=false) {
    const gen=state.generation, list=document.getElementById('pd-bookmark-list'); if (!list || state.bookmarkLoading) return;
    state.bookmarkLoading=true; list.innerHTML='<p class="pd-note" role="status">Loading saved stories…</p>';
    try {
      if (reset) { const u=await apiRequest('/auth/me'); if(gen!==state.generation)return; state.bookmarkIds=[...new Set(Array.isArray(u.bookmarks)?u.bookmarks:[])].filter(id=>typeof id==='string' && id).reverse(); state.bookmarks=[]; state.bookmarkShown=0; state.bookmarkFailures=[]; }
      const batch=state.bookmarkIds.slice(state.bookmarkShown,state.bookmarkShown+24);
      const results=await Promise.allSettled(batch.map(id=>apiRequest(`/articles/${encodeURIComponent(id)}?summary=1`)));
      if(gen!==state.generation)return;
      state.bookmarks.push(...results.filter(r=>r.status==='fulfilled').map(r=>r.value)); state.bookmarkFailures.push(...batch.filter((id,i)=>results[i].status==='rejected')); state.bookmarkShown+=batch.length; renderBookmarks();
    } catch(err) { if(gen===state.generation && document.getElementById('pd-bookmark-list')) document.getElementById('pd-bookmark-list').innerHTML=empty('Could not load saved stories',err.message,button('Retry','retry-bookmarks')); }
    finally { if(gen===state.generation) state.bookmarkLoading=false; }
  }
  function renderBookmarks() {
    const list=document.getElementById('pd-bookmark-list'); if(!list||state.bookmarks===null)return;
    const total=(state.bookmarkIds||[]).length;
    document.getElementById('pd-saved-count').textContent=`${total} saved · ${state.bookmarks.length} available in this list`;
    const q=state.bookmarkQuery.trim().toLowerCase();
    const visible=state.bookmarks.filter(a=>[a.title,a.excerpt,a.author?.username,...(Array.isArray(a.tags)?a.tags:[])].some(v=>String(v||'').toLowerCase().includes(q)));
    if(state.bookmarkSort==='title')visible.sort((a,b)=>String(a.title||'').localeCompare(String(b.title||'')));
    if(state.bookmarkSort==='newest')visible.sort((a,b)=>(Date.parse(b.createdAt)||0)-(Date.parse(a.createdAt)||0));
    list.innerHTML=(visible.length?visible.map(a=>articleCard(a,false,true)).join(''):empty(q?'No matching saved stories':total?'No available stories in this list':'No saved stories yet',q?'Try another search or load more stories.':'Bookmark articles you want to read later.',q?'':'<a class="pd-button" href="index.html#articles">Discover stories</a>'))+
      (state.bookmarkFailures.length?`<section class="pd-unavailable"><p class="pd-note">${state.bookmarkFailures.length} saved stories could not be loaded. Retry before removing them.</p>${state.bookmarkFailures.map(id=>`<div class="pd-unavailable-row"><span>Unavailable story</span>${button('Remove saved','remove-bookmark',id)}</div>`).join('')}</section>`:'')+
      (state.bookmarkShown<total?button('Load more','more-bookmarks'):'');
  }
  function switchTab(tab) {
    if(!state.user || !tabLabels[tab] || (!state.own&&tab!=='articles') || state.busy)return;
    state.tab=tab; root.querySelectorAll('.pd-tabs [data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab))); renderPanel();
  }
  async function updateProfile(data) {
    const viewer=state.viewer, gen=state.generation;
    const updated=await apiRequest('/auth/me',{method:'PUT',body:JSON.stringify(data)});
    if(gen!==state.generation || Auth.currentUser()?.uid!==viewer.uid)return;
    state.user={...state.user,...updated,...data}; Auth.setProfile(state.user);
    const updates={}; if('username'in data)updates.displayName=data.username; if('avatar'in data)updates.photoURL=data.avatar||null;
    if(Object.keys(updates).length) { try { await viewer.updateProfile(updates); } catch { Toast.info('Profile saved. Sign-in display details could not be synced.'); } }
    if(gen!==state.generation)return;
    buildNavbar(viewer); render(); Toast.success('Profile saved');
  }
  root.addEventListener('click',async event=>{
    const tab=event.target.closest('[data-tab]'); if(tab){switchTab(tab.dataset.tab);return;}
    const btn=event.target.closest('[data-action]'); if(!btn)return;
    const {action,id}=btn.dataset;
    if(action==='retry'){load(Auth.currentUser());return;}
    if(action==='retry-bookmarks'||action==='more-bookmarks'){if(state.busy)return;loadBookmarks(action==='retry-bookmarks');return;}
    if(!state.own||!state.viewer||Auth.currentUser()?.uid!==state.viewer.uid||state.busy)return;
    if(action==='remove-bookmark'){
      if(state.bookmarkLoading||!state.bookmarkIds?.includes(id))return;
      const gen=state.generation;state.busy=true;btn.disabled=true;
      try{
        const result=await apiRequest(`/articles/${encodeURIComponent(id)}/bookmark`,{method:'POST',body:JSON.stringify({bookmarked:false})});
        if(gen!==state.generation)return;
        if(result.bookmarked!==false)throw Error('Bookmark removal not confirmed. Refresh and try again.');
        const index=state.bookmarkIds.indexOf(id);
        if(index>=0&&index<state.bookmarkShown)state.bookmarkShown--;
        state.bookmarkIds=state.bookmarkIds.filter(k=>k!==id);state.bookmarks=state.bookmarks.filter(a=>idOf(a)!==id);state.bookmarkFailures=state.bookmarkFailures.filter(k=>k!==id);
        state.user.bookmarks=state.bookmarkIds.slice().reverse();Auth.setProfile(state.user);renderBookmarks();Toast.success('Removed from saved stories');
      }catch(err){Toast.error(err.message);}finally{state.busy=false;btn.disabled=false;}return;
    }
    if(action==='discard-draft'){
      if(!readDrafts().some(d=>d.key===id)||!confirm('Discard this local draft? This cannot be undone.'))return;
      try{localStorage.removeItem(id);state.drafts=readDrafts();render();Toast.success('Draft discarded');}catch(err){Toast.error(err.message);}return;
    }
    if(action==='delete-article'){
      if(!state.articles.some(a=>idOf(a)===id)||!confirm('Permanently delete this published story and its comments?'))return;
      state.busy=true;btn.disabled=true;
      try{await apiRequest(`/articles/${encodeURIComponent(id)}`,{method:'DELETE'});Toast.success('Story deleted');await load(state.viewer);}catch(err){Toast.error(err.message);}finally{state.busy=false;btn.disabled=false;}return;
    }
    if(action==='reset-password'){
      if(!state.viewer.email)return Toast.error('No email on this account'); btn.disabled=true;
      try{await fbAuth().sendPasswordResetEmail(state.viewer.email);Toast.success(IS_LOCAL_FIREBASE?'Reset link generated. Check the Auth emulator terminal.':'Password reset email requested.');}catch(err){Toast.error(err.message);}finally{btn.disabled=false;}
    }
  });
  root.addEventListener('input',event=>{if(event.target.id==='pd-saved-search'){state.bookmarkQuery=event.target.value;if(!state.bookmarkLoading)renderBookmarks();}if(event.target.id==='pd-search'){state.query=event.target.value;articleList();}if(event.target.id==='pd-bio')document.getElementById('pd-bio-count').textContent=`${event.target.value.length} / 200`;});
  root.addEventListener('change',async event=>{
    if(event.target.id==='pd-saved-sort'){state.bookmarkSort=event.target.value;if(!state.bookmarkLoading)renderBookmarks();return;}
    if(event.target.id==='pd-sort'){state.sort=event.target.value;articleList();return;}
    if(event.target.id!=='pd-avatar-file'||!state.own||state.busy||Auth.currentUser()?.uid!==state.viewer?.uid)return;
    const file=event.target.files[0];if(!file)return;
    if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||file.size>2*1024*1024){Toast.error('Choose a supported image under 2 MB');event.target.value='';return;}
    state.busy=true;event.target.disabled=true;
    try{const gen=state.generation, name=document.getElementById('pd-name').value, bio=document.getElementById('pd-bio').value; Toast.info('Uploading photo…');const url=await uploadImage(file,'avatars');if(gen!==state.generation)return;await updateProfile({avatar:url});if(document.getElementById('pd-name')){document.getElementById('pd-name').value=name;document.getElementById('pd-bio').value=bio;document.getElementById('pd-bio-count').textContent=`${bio.length} / 200`;}}catch(err){Toast.error(err.message);}finally{state.busy=false;event.target.disabled=false;event.target.value='';}
  });
  root.addEventListener('submit',async event=>{
    if(event.target.id!=='pd-settings-form')return;event.preventDefault();if(!state.own||state.busy||Auth.currentUser()?.uid!==state.viewer?.uid)return;
    const username=document.getElementById('pd-name').value.trim(), bio=document.getElementById('pd-bio').value.trim(), avatar=document.getElementById('pd-avatar-url').value.trim();
    if(username.length<2||username.length>30)return Toast.error('Display name must be 2–30 characters');if(avatar&&!safeUrl(avatar))return Toast.error('Use an HTTP or HTTPS image URL');
    const btn=document.getElementById('pd-save');state.busy=true;btn.disabled=true;btn.textContent='Saving…';
    try{await updateProfile({username,bio,avatar});}catch(err){Toast.error(err.message);}finally{state.busy=false;btn.disabled=false;btn.textContent='Save changes';}
  });
  onAuthReady(load);
})();
