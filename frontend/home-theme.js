/* Early theme and filtered-page layout; no network dependencies. */
try { document.documentElement.dataset.theme = localStorage.getItem('articlex_theme') === 'dark' ? 'dark' : 'light'; } catch {}
const homeInitialParams = new URLSearchParams(location.search);
if (homeInitialParams.get('search') || homeInitialParams.get('tag')) document.documentElement.classList.add('home-filtered');
