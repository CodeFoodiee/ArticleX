/* ArticleX homepage — discovery, search, sorting and statistics. */
let currentPage = 1, currentTag = '', currentSearch = '';
let allTags = [], requestVersion = 0;
const homeEl = id => document.getElementById(id);

function updateFilterView() {
  const filtered = Boolean(currentSearch || currentTag);
  document.documentElement.classList.toggle('home-filtered', filtered);
  homeEl('filter-banner').hidden = !filtered;
  homeEl('filter-text').textContent = [currentSearch && `Search results for "${currentSearch}"`, currentTag && `Articles tagged "${currentTag}"`].filter(Boolean).join(' · ');
  document.querySelectorAll('#tags-bar [data-tag]').forEach(button => {
    const active = button.dataset.tag === currentTag;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

document.addEventListener('DOMContentLoaded', () => {
  onAuthReady(user => { homeEl('start-writing-btn').href = user ? 'write.html' : 'signup.html'; });
  const params = new URLSearchParams(location.search);
  currentSearch = params.get('search') || '';
  currentTag = params.get('tag') || '';
  updateFilterView();
  homeEl('sort-select').addEventListener('change', () => { currentPage = 1; loadArticles(); });
  homeEl('clear-filters').addEventListener('click', clearFilters);
  homeEl('tags-bar').addEventListener('click', e => {
    const button = e.target.closest('button[data-tag]');
    if (button) selectTag(button.dataset.tag);
  });
  homeEl('pagination').addEventListener('click', e => {
    const button = e.target.closest('button[data-page]');
    if (button) goTo(Number(button.dataset.page));
  });
  loadTags();
  loadArticles();
});

async function loadTags() {
  try {
    const data = await apiRequest('/articles/tags');
    allTags = Array.isArray(data) ? data.filter(t => typeof t === 'string') : [];
    const bar = homeEl('tags-bar');
    bar.replaceChildren();
    for (const tag of ['', ...allTags.filter(Boolean).slice(0, 14)]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tag-filter';
      button.dataset.tag = tag;
      button.textContent = tag || 'All Topics';
      bar.appendChild(button);
    }
    homeEl('stat-tags').textContent = `${allTags.length}+`;
    updateFilterView();
  } catch { /* Keep the default All Topics control available. */ }
}

function selectTag(tag) {
  currentTag = tag; currentPage = 1;
  updateFilterView();
  loadArticles();
}
function clearFilters() { window.location.href = 'index.html'; }

async function loadArticles() {
  const version = ++requestVersion;
  const grid = homeEl('articles-grid');
  grid.innerHTML = '<div class="loader" role="status" aria-label="Loading articles"></div>';
  homeEl('featured-container').replaceChildren();
  homeEl('pagination').replaceChildren();
  const page = currentPage, search = currentSearch, tag = currentTag;
  try {
    const params = new URLSearchParams({ page: String(page), limit: '9', sort: homeEl('sort-select').value });
    if (search) params.set('search', search);
    if (tag) params.set('tag', tag);
    const data = await apiRequest(`/articles?${params}`);
    if (version !== requestVersion) return;
    let articles = data.articles;
    const { total } = data.pagination;
    if (!search && !tag) homeEl('stat-articles').textContent = `${total}+`;
    homeEl('articles-subtitle').textContent = `${total} ${total === 1 ? 'article' : 'articles'} found`;
    if (!articles.length) {
      grid.innerHTML = '<div class="empty-state"><div class="empty-icon" aria-hidden="true">📭</div><h3 class="empty-title">No articles found</h3><p class="empty-text">Try a different search or browse all topics.</p><a href="index.html" class="btn btn-primary">Browse all</a></div>';
      renderPagination(data.pagination);
      return;
    }
    if (page === 1 && !search && !tag) {
      homeEl('featured-container').innerHTML = renderFeatured(articles[0]);
      articles = articles.slice(1);
    }
    grid.innerHTML = articles.map(renderArticleCard).join('');
    renderPagination(data.pagination);
  } catch (err) {
    if (version !== requestVersion) return;
    grid.innerHTML = '<div class="empty-state"><div class="empty-icon" aria-hidden="true">⚠️</div><h3 class="empty-title">No articles today</h3><p class="empty-text"></p><button type="button" class="btn btn-primary">Retry</button></div>';
    grid.querySelector('.empty-text').textContent = err.message || 'Please try again.';
    grid.querySelector('button').addEventListener('click', loadArticles);
  }
}

function renderFeatured(a) {
  const author = a.author || {};
  const date = new Date(a.createdAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const href = `article.html?id=${encodeURIComponent(String(a.id || a._id || ''))}`;
  const image = cardImageUrl(a.image), avatar = cardImageUrl(author.avatar);
  const initial = esc(String(author.username || 'U')[0].toUpperCase());
  const tags = (Array.isArray(a.tags) ? a.tags : []).filter(t => typeof t === 'string');
  return `<div class="featured-article" data-article-href="${esc(href)}">
    <div class="featured-image">${image ? `<img src="${esc(image)}" alt="${esc(a.title)}" loading="lazy" decoding="async">` : `<div class="card-image-placeholder home-featured-placeholder" aria-hidden="true">${getCategoryEmoji(tags)}</div>`}</div>
    <div class="featured-body">
      <div class="featured-label">⭐ Featured Story</div>
      <h2 class="featured-title"><a href="${esc(href)}">${esc(a.title)}</a></h2>
      <p class="featured-excerpt">${esc(a.excerpt || '')}</p>
      <div class="card-author"><div class="avatar home-featured-avatar">${avatar ? `<img src="${esc(avatar)}" alt="" loading="lazy" decoding="async">` : initial}</div>
      <div><div class="home-featured-name">${esc(author.username || 'Anonymous')}</div><div class="home-featured-meta">${esc(date)} · ${Number(a.readTime) || 1} min read</div></div></div>
    </div></div>`;
}

function renderPagination({ page, pages }) {
  const el = homeEl('pagination');
  el.replaceChildren();
  page = Number(page); pages = Number(pages);
  if (!Number.isSafeInteger(page) || !Number.isSafeInteger(pages) || pages <= 1) return;
  const add = (number, label, aria) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'page-btn'; b.dataset.page = String(number); b.textContent = label;
    b.setAttribute('aria-label', aria);
    if (number === page && label === String(page)) { b.classList.add('active'); b.setAttribute('aria-current', 'page'); }
    el.appendChild(b);
  };
  if (page > 1) add(page - 1, '←', 'Previous page');
  const visible = [...new Set([1, page-1, page, page+1, pages])].filter(n => n >= 1 && n <= pages).sort((a,b)=>a-b);
  let last = 0;
  for (const n of visible) {
    if (n-last > 1) { const span = document.createElement('span'); span.className = 'page-btn home-page-ellipsis'; span.textContent = '…'; span.setAttribute('aria-hidden', 'true'); el.appendChild(span); }
    add(n, String(n), `Page ${n}`); last = n;
  }
  if (page < pages) add(page+1, '→', 'Next page');
}
function goTo(page) {
  if (!Number.isSafeInteger(page) || page < 1) return;
  currentPage = page; loadArticles();
  homeEl('articles').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
