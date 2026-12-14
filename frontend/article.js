/* ArticleX — Phase 8.2. All visual styling lives in style.css. */
(() => {
  'use strict';
  const id = new URLSearchParams(location.search).get('id');
  const base = `/articles/${encodeURIComponent(id || '')}`;
  const $ = s => document.querySelector(s);
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = v => Math.max(0, Number(v) || 0);
  const date = v => { const d = new Date(v); return Number.isNaN(+d) ? '' : d.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}); };
  const url = v => { try { const u = new URL(String(v)); return ['http:','https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  const path = (page, value) => `${page}.html?id=${encodeURIComponent(value || '')}`;
  const icons = {
    heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8Z"/>',
    bookmark:'<path d="M6 4h12v17l-6-4-6 4z"/>', share:'<path d="M12 15V3m-5 5 5-5 5 5M5 12v8h14v-8"/>',
    eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', comment:'<path d="M21 11a8 8 0 0 1-8 8H8l-5 3 1-6a8 8 0 1 1 17-5Z"/>',
    edit:'<path d="m4 16 12-12 4 4L8 20H4zM13 7l4 4"/>', trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7"/>',
    book:'<path d="M3 4h5a4 4 0 0 1 4 4v13a4 4 0 0 0-4-4H3Zm18 0h-5a4 4 0 0 0-4 4v13a4 4 0 0 1 4-4h5Z"/>', link:'<path d="m10 13 4-4m-6 6-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m4 2 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 0) scale(.9)"/>'
  };
  const icon = n => `<svg class="rd-icon" viewBox="0 0 24 24" aria-hidden="true">${icons[n] || ''}</svg>`;
  const avatar = (name, image, cls='') => `<span class="rd-avatar ${cls}">${url(image) ? `<img src="${E(url(image))}" alt="" loading="lazy" decoding="async">` : E((name || 'U').slice(0,1).toUpperCase())}</span>`;
  let article, user, liked = false, saved = false, bookmarkReady = false, bookmarkLoading = false, loaded = false, commentBusy = false, deleting = false;
  let font = 'normal'; try { const f=localStorage.getItem('articlex_reader_font'); if(['small','normal','large'].includes(f))font=f; } catch {}
  const signIn = () => { if(user && Auth.currentUser()?.uid === user.uid) return true; location.href = `login.html?redirect=${encodeURIComponent(path('article',id))}`; return false; };
  const own = uid => !!user && user.uid === uid;
  const tags = () => (Array.isArray(article.tags) ? article.tags : []).map(t=>`<a class="tag" href="index.html?tag=${encodeURIComponent(t)}">${E(t)}</a>`).join('');
  function errorScreen(err) { $('#article-container').innerHTML=`<div class="container-sm rd-empty"><h1>Story unavailable.</h1><p>${E(err.message || 'The article could not be loaded.')}</p><button class="btn btn-secondary" data-action="retry">Try again</button> <a class="btn btn-primary" href="index.html">Back to stories</a></div>`; $('#article-container').setAttribute('aria-busy','false'); }
  async function load() {
    if(!id) { errorScreen(new Error('No article was selected.')); return; }
    $('#article-container').setAttribute('aria-busy','true');
    try {
      article=await apiRequest(base); liked=!!user && (article.likes || []).includes(user.uid);
      saved=false; bookmarkReady=!user; document.title=`${article.title || 'Article'} — ArticleX`;
      render(); $('#article-container').setAttribute('aria-busy','false');
      logAnalyticsEvent('view_article',{article_id:id,title:article.title || ''});
      if(user) refreshBookmark(); loadRelated();
    } catch(e) { errorScreen(e); }
  }
  async function refreshBookmark() {
    if(!user || bookmarkLoading) return;
    bookmarkLoading=true; bookmarkReady=false; syncActions();
    try { const p=await apiRequest('/auth/me'); saved=(p.bookmarks || []).includes(id); Auth.setProfile(p); bookmarkReady=true; }
    catch { $('#bookmark-btn')?.setAttribute('title','Could not load saved state. Click to retry.'); }
    finally { bookmarkLoading=false; syncActions(); }
  }
  function render() {
    const a=article.author || {}, name=a.username || 'Anonymous', authorId=article.authorId || a.id;
    const authorLink=authorId ? path('profile',authorId) : '';
    const authorName=authorLink ? `<a href="${E(authorLink)}">${E(name)}</a>` : E(name);
    $('#article-container').innerHTML=`<header class="article-header"><div class="container-sm">
      <a class="reader-back" href="index.html#articles">← Back to stories</a>
      <div class="article-header-meta">${tags()}<span class="read-time">${icon('clock')} ${num(article.readTime)||1} min read</span><span class="rd-meta">${icon('eye')} ${num(article.views)} views</span></div>
      <h1 class="article-title">${E(article.title)}</h1>${article.excerpt?`<p class="article-subtitle">${E(article.excerpt)}</p>`:''}
      <div class="article-author-row"><div class="article-author-info">${avatar(name,a.avatar)}<div class="author-details"><div class="name">${authorName}</div><div class="meta">${E(date(article.createdAt))}</div></div></div>
      <div class="article-actions"><button type="button" class="action-btn" id="like-btn" data-action="like" aria-label="Like story" aria-pressed="false">${icon('heart')} <span id="like-count">${num(article.likeCount ?? article.likes?.length)}</span></button>
      <button type="button" class="action-btn" id="bookmark-btn" data-action="bookmark" aria-pressed="false">${icon('bookmark')} <span id="bookmark-label">Save</span></button>
      <a class="action-btn" href="#responses">${icon('comment')} Responses</a>
      <button type="button" class="action-btn" data-action="share">${icon('share')} Share</button>
      <button type="button" class="action-btn" data-action="copy">${icon('link')} Copy link</button>
      ${own(article.authorId)?`<a class="action-btn" href="${E(path('write',id))}">${icon('edit')} Edit</a><button type="button" class="action-btn rd-danger" data-action="delete-story">${icon('trash')} Delete</button>`:''}</div></div>
      <div class="rd-reading-tools"><span id="rd-time-left" aria-live="off">${num(article.readTime)||1} min remaining</span><div class="rd-font" role="group" aria-label="Reading font size">${[['small','A−'],['normal','A'],['large','A+']].map(([v,t])=>`<button type="button" data-action="font" data-value="${v}" aria-label="${v} text" aria-pressed="false">${t}</button>`).join('')}</div></div>
      </div></header><div class="container-sm rd-content">
      ${url(article.image)?`<div class="article-hero-image"><img src="${E(url(article.image))}" alt="${E(article.title)}" fetchpriority="high" decoding="async"></div>`:''}
      <div class="article-body" id="article-body"></div>
      ${tags()?`<section class="rd-filed"><div class="rd-kicker">Filed under</div><div class="rd-tags">${tags()}</div></section>`:''}
      <section class="rd-author-card"><div class="rd-author-top">${avatar(name,a.avatar,'rd-avatar-large')}<div><div class="rd-kicker">Behind the story</div><h2>${authorName}</h2></div>${authorLink?`<a class="rd-author-link" href="${E(authorLink)}">View profile →</a>`:''}</div>${a.bio?`<p>${E(a.bio)}</p>`:''}</section>
      <section class="comments-section" id="responses"><div class="rd-kicker">The conversation</div><h2 class="comments-title">Responses <span id="comment-count"></span></h2>
      ${user?`<form id="rd-comment-form" class="rd-composer"><label for="comment-input">Share your perspective</label><textarea class="form-input" id="comment-input" maxlength="500" required placeholder="What did this story make you think about?"></textarea><div class="rd-composer-footer"><span id="comment-char" class="char-count">0 / 500</span><button class="btn btn-primary btn-sm" type="submit">Post response</button></div></form>`:`<div class="rd-signin"><a href="login.html?redirect=${encodeURIComponent(path('article',id))}">Sign in</a> to join the conversation.</div>`}
      <div class="comment-list" id="comments-list"></div></section>
      <section class="rd-related" id="rd-related" hidden><div class="rd-kicker">Keep exploring</div><h2>Related stories.</h2><div class="rd-related-grid" id="rd-related-grid"></div></section></div>`;
    renderContent($('#article-body'),String(article.content || '')); renderComments(); syncActions(); setFont(font); updateProgress();
    $('#comment-input')?.addEventListener('input',e=>$('#comment-char').textContent=`${e.target.value.length} / 500`);
    observer?.observe($('#article-container'));
  }
  /* Render a conservative subset of Markdown and legacy HTML. Never insert author HTML directly. */
  const safeTags=new Set('P H1 H2 H3 H4 H5 H6 STRONG B EM I S DEL U BLOCKQUOTE UL OL LI PRE CODE HR BR A IMG FIGURE FIGCAPTION DIV SPAN TABLE THEAD TBODY TR TH TD'.split(' '));
  const dropTags=new Set('SCRIPT STYLE IFRAME OBJECT EMBED SVG MATH TEMPLATE FORM INPUT BUTTON VIDEO AUDIO LINK META'.split(' '));
  function cleanHtml(source) {
    const t=document.createElement('template'); t.innerHTML=source;
    const out=document.createDocumentFragment();
    function copy(node,parent) {
      if(node.nodeType===3){parent.append(document.createTextNode(node.textContent));return;}
      if(node.nodeType!==1 || dropTags.has(node.tagName))return;
      if(!safeTags.has(node.tagName)){for(const child of node.childNodes)copy(child,parent);return;}
      const el=document.createElement(node.tagName.toLowerCase());
      if(node.tagName==='A'){const link=url(node.getAttribute('href'));if(link){el.href=link;el.rel='noopener noreferrer';} }
      if(node.tagName==='IMG'){const src=url(node.getAttribute('src'));if(!src)return;el.src=src;el.alt=node.getAttribute('alt')||'';el.loading='lazy';el.decoding='async';}
      for(const child of node.childNodes)copy(child,el);parent.append(el);
    }
    for(const node of t.content.childNodes)copy(node,out);return out;
  }
  function inline(text) {
    const regex=/!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|`([^`\n]+)`|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~~([^~\n]+)~~/g;
    let out='',last=0; for(const m of text.matchAll(regex)) {out+=E(text.slice(last,m.index)); if(m[2]&&url(m[2]))out+=`<img src="${E(url(m[2]))}" alt="${E(m[1])}" loading="lazy" decoding="async">`;else if(m[4]&&url(m[4]))out+=`<a href="${E(url(m[4]))}" rel="noopener noreferrer">${E(m[3])}</a>`;else if(m[5])out+=`<code>${E(m[5])}</code>`;else if(m[6])out+=`<strong>${E(m[6])}</strong>`;else if(m[7])out+=`<em>${E(m[7])}</em>`;else if(m[8])out+=`<del>${E(m[8])}</del>`;else out+=E(m[0]);last=m.index+m[0].length;}return out+E(text.slice(last));
  }
  function markdown(source){
    const lines=source.replace(/\r\n?/g,'\n').split('\n');let out='',list='',para=[];
    const flush=()=>{if(para.length){out+=`<p>${para.map(inline).join('<br>')}</p>`;para=[];}};
    const endList=()=>{if(list){out+=`</${list}>`;list='';}};
    for(let i=0;i<lines.length;i++){let line=lines[i];if(/^\s*```/.test(line)){flush();endList();let code=[];while(++i<lines.length&&!/^\s*```/.test(lines[i]))code.push(lines[i]);out+=`<pre><code>${E(code.join('\n'))}</code></pre>`;continue;}
      const h=line.match(/^(#{1,6})\s+(.+)$/), item=line.match(/^\s*([-*+] |\d+\. )(.+)$/), q=line.match(/^>\s?(.*)$/);
      if(item){flush();const kind=/\d/.test(item[1])?'ol':'ul';if(kind!==list){endList();list=kind;out+=`<${kind}>`;}out+=`<li>${inline(item[2])}</li>`;continue;}endList();
      if(!line.trim()){flush();continue;}if(h){flush();let n=Math.max(2,h[1].length);out+=`<h${n}>${inline(h[2])}</h${n}>`;}else if(q){flush();out+=`<blockquote>${inline(q[1])}</blockquote>`;}else if(/^\s*(---+|\*\*\*+)\s*$/.test(line)){flush();out+='<hr>';}else para.push(line);
    }flush();endList();return out;
  }
  function renderContent(el,source){if(/^\s*<(?:p|div|h[1-6]|ul|ol|blockquote|pre|figure|table|img)\b/i.test(source))el.replaceChildren(cleanHtml(source));else el.innerHTML=markdown(source);}
  function syncActions(){const l=$('#like-btn'),b=$('#bookmark-btn');if(!l||!b)return;l.classList.toggle('liked',liked);l.setAttribute('aria-pressed',String(liked));l.setAttribute('aria-label',liked?'Unlike story':'Like story');$('#like-count').textContent=num(article.likeCount ?? article.likes?.length);b.classList.toggle('bookmarked',saved);b.setAttribute('aria-pressed',String(saved));$('#bookmark-label').textContent=bookmarkReady?(saved?'Saved':'Save'):'Check saved';}
  async function react(kind){if(!signIn())return;const btn=$(`#${kind==='like'?'like':'bookmark'}-btn`);if(btn.disabled||(kind==='bookmark'&&bookmarkLoading))return;btn.disabled=true;
    if(kind==='bookmark'&&!bookmarkReady){await refreshBookmark();btn.disabled=false;if(!bookmarkReady)Toast.error('Could not load bookmarks. Try again.');return;}
    const old={liked,saved,count:article.likeCount ?? article.likes?.length ?? 0};const desired=kind==='like'?!liked:!saved;
    if(kind==='like'){liked=desired;article.likeCount=Math.max(0,num(old.count)+(desired?1:-1));}else saved=desired;
    syncActions();btn.classList.remove('rd-pulse');void btn.offsetWidth;btn.classList.add('rd-pulse');
    try{const r=await apiRequest(`${base}/${kind}`,{method:'POST',body:JSON.stringify(kind==='like'?{liked:desired}:{bookmarked:desired})});if(kind==='like'){liked=!!r.liked;article.likeCount=r.likeCount;}else{saved=!!r.bookmarked;const p=Auth.getProfile();if(p){const ids=new Set(p.bookmarks||[]);saved?ids.add(id):ids.delete(id);Auth.setProfile({...p,bookmarks:[...ids]});}}}
    catch(e){if(kind==='like'){liked=old.liked;article.likeCount=old.count;}else saved=old.saved;Toast.error(e.message);}finally{syncActions();btn.disabled=false;}
  }
  function renderComments(){const list=$('#comments-list');if(!list)return;const drafts=new Map([...list.querySelectorAll('form[data-parent]')].map(f=>[f.dataset.parent,{value:f.querySelector('textarea').value,open:!f.hidden}]));const all=Array.isArray(article.comments)?article.comments:[],roots=all.filter(c=>!c.parentId);$('#comment-count').textContent=`(${roots.length})`;
    const comment=(c,reply=false)=>`<article class="comment-item ${reply?'rd-reply':''}">${avatar(c.username,c.avatar,'rd-avatar-small')}<div class="comment-body"><div class="comment-header"><span class="comment-author">${E(c.username||'Reader')}</span><span class="comment-date">${E(date(c.createdAt))}</span></div><p class="comment-text">${E(c.content)}</p><div class="rd-comment-actions">${!reply?`<button type="button" data-action="reply" data-id="${E(c.id)}">Reply</button>`:''}${own(c.authorId)?`<button type="button" class="rd-danger" data-action="delete-comment" data-id="${E(c.id)}">Delete</button>`:''}</div>${!reply?`<form class="rd-reply-form" data-parent="${E(c.id)}" hidden><label>Write a reply<textarea class="form-input" maxlength="500" required placeholder="Add to the conversation…"></textarea></label><button class="btn btn-primary btn-sm" type="submit">Post reply</button></form><div class="rd-thread">${all.filter(r=>r.parentId===c.id).map(r=>comment(r,true)).join('')}</div>`:''}</div></article>`;
    list.innerHTML=roots.length?roots.map(c=>comment(c)).join(''):'<div class="rd-empty rd-no-comments">No responses yet. Start the conversation.</div>';
    for(const f of list.querySelectorAll('form[data-parent]')){const d=drafts.get(f.dataset.parent);if(d){f.hidden=!d.open;f.querySelector('textarea').value=d.value;}}
  }
  async function postComment(form){if(!signIn()||commentBusy)return;const input=form.querySelector('textarea'),content=input.value.trim(),parent=form.dataset.parent;if(!content){Toast.error('Write a response first.');return;}commentBusy=true;const btn=form.querySelector('button[type=submit]');btn.disabled=true;try{const c=await apiRequest(`${base}/comments${parent?`/${encodeURIComponent(parent)}/replies`:''}`,{method:'POST',body:JSON.stringify({content})});(article.comments ||= []).push(c);input.value='';if(parent)form.hidden=true;else $('#comment-char').textContent='0 / 500';renderComments();Toast.success(parent?'Reply posted':'Response posted');}catch(e){Toast.error(e.message);}finally{commentBusy=false;btn.disabled=false;}}
  async function removeComment(cid){if(!signIn()||commentBusy)return;const c=article.comments?.find(x=>x.id===cid);if(!c||!own(c.authorId)||!window.confirm('Delete this response? Replies to it will also be removed.'))return;commentBusy=true;try{await apiRequest(`${base}/comments/${encodeURIComponent(cid)}`,{method:'DELETE'});article.comments=article.comments.filter(x=>x.id!==cid&&x.parentId!==cid);renderComments();Toast.success('Response deleted');}catch(e){Toast.error(e.message);}finally{commentBusy=false;}}
  async function removeStory(){if(!signIn()||!own(article.authorId)||deleting||!window.confirm('Permanently delete this story?'))return;deleting=true;try{await apiRequest(base,{method:'DELETE'});location.href='profile.html';}catch(e){Toast.error(e.message);deleting=false;}}
  function shareUrl(){const u=new URL(location.href);u.search='';u.searchParams.set('id',id);u.hash='';return u.href;}
  async function copyLink(){try{await navigator.clipboard.writeText(shareUrl());Toast.success('Link copied');}catch{window.prompt('Copy this story link:',shareUrl());}}
  async function share(){if(navigator.share){try{await navigator.share({title:article.title,url:shareUrl()});return;}catch(e){if(e.name==='AbortError')return;}}await copyLink();}
  function setFont(v){font=v;document.body.dataset.readerFont=v;document.querySelectorAll('[data-action=font]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.value===v)));try{localStorage.setItem('articlex_reader_font',v);}catch{}updateProgress();}
  function updateProgress(){const body=$('#article-body'),bar=$('#reading-progress');if(!body||!bar)return;const rect=body.getBoundingClientRect();const top=rect.top+scrollY,end=rect.bottom+scrollY;const start=Math.max(0,top-100),finish=Math.max(start+1,end-innerHeight);const p=rect.bottom<=innerHeight?100:Math.min(100,Math.max(0,(scrollY-start)/(finish-start)*100));bar.value=p;const t=$('#rd-time-left');if(t)t.textContent=p>=100?'Reading complete':`${Math.max(1,Math.ceil((num(article.readTime)||1)*(1-p/100)))} min remaining`;}
  let queued=false;const queueProgress=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;updateProgress();});};const observer=typeof ResizeObserver==='function'?new ResizeObserver(queueProgress):null;
  async function loadRelated(){const tagList=Array.isArray(article.tags)?article.tags.slice(0,3):[];if(!tagList.length)return;const results=await Promise.allSettled(tagList.map(t=>apiRequest(`/articles?tag=${encodeURIComponent(t)}&limit=8`)));const map=new Map();for(const r of results)if(r.status==='fulfilled')for(const a of r.value.articles||[])if(a.id&&a.id!==id)map.set(a.id,a);const ranked=[...map.values()].sort((a,b)=>tagList.filter(t=>b.tags?.includes(t)).length-tagList.filter(t=>a.tags?.includes(t)).length).slice(0,3);if(!ranked.length||!$('#rd-related'))return;$('#rd-related-grid').innerHTML=ranked.map(a=>`<a class="rd-related-card" href="${E(path('article',a.id))}"><div class="rd-related-cover">${url(a.image)?`<img src="${E(url(a.image))}" alt="" loading="lazy" decoding="async">`:icon('book')}</div><div class="rd-related-copy"><span class="rd-kicker">${E(a.tags?.[0]||'Story')} · ${num(a.readTime)||1} min</span><h3>${E(a.title)}</h3><p>${E(a.excerpt||'')}</p><span class="rd-read-link">Read story →</span></div></a>`).join('');$('#rd-related').hidden=false;}
  function init(){onAuthReady(u=>{if(loaded){if((u?.uid||null)!==(user?.uid||null))location.reload();return;}loaded=true;user=u;load();});$('#article-container').addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;if(a==='retry')load();else if(a==='like'||a==='bookmark')react(a);else if(a==='font')setFont(b.dataset.value);else if(a==='copy')copyLink();else if(a==='share')share();else if(a==='delete-story')removeStory();else if(a==='delete-comment')removeComment(b.dataset.id);else if(a==='reply'&&signIn()){const f=[...document.querySelectorAll('form[data-parent]')].find(x=>x.dataset.parent===b.dataset.id);if(f){f.hidden=!f.hidden;if(!f.hidden)f.querySelector('textarea').focus();}}});$('#article-container').addEventListener('submit',e=>{if(e.target.matches('#rd-comment-form,form[data-parent]')){e.preventDefault();postComment(e.target);}});window.addEventListener('scroll',queueProgress,{passive:true});window.addEventListener('resize',queueProgress);}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
