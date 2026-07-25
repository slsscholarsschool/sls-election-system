// Shared helpers used by every page: header/footer render + fetch wrapper.

const SLS = (() => {
  async function api(path, options = {}) {
    const res = await fetch(path, {
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      ...options,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* no body */ }
    if (!res.ok) {
      const message = (data && data.error) || `Request failed (${res.status})`;
      throw new Error(message);
    }
    return data;
  }

  function renderHeader(activePage) {
    const el = document.getElementById('site-header');
    if (!el) return;
    const links = [
      { href: 'index.html', label: 'Home', key: 'home' },
      { href: 'vote.html', label: 'Vote', key: 'vote' },
      { href: 'results.html', label: 'Results', key: 'results' },
      { href: 'admin.html', label: 'Admin', key: 'admin' }
    ];
    el.innerHTML = `
      <div class="wrap">
        <a class="brand" href="index.html">
          <span class="brand-mark"><img src="images/logo.png" alt="SLS Scholars School crest"></span>
          <span class="brand-text">
            <span class="school">SLS Scholars School</span>
            <span class="tagline">Knowledge is Power</span>
          </span>
        </a>
        <nav class="site-nav">
          ${links.map(l => `<a href="${l.href}" ${l.key === activePage ? 'aria-current="page"' : ''}>${l.label}</a>`).join('')}
        </nav>
      </div>
    `;
  }

  function renderFooter() {
    const el = document.getElementById('site-footer');
    if (!el) return;
    el.innerHTML = `
      <div class="wrap">
        Sri Lakshmi Sai Education Society &middot; SLS Scholars School, Suryapet &middot; Digital Election System
      </div>
    `;
  }

  function statusPill(status) {
    const map = {
      open: ['status-open', 'Voting Open'],
      closed: ['status-closed', 'Voting Closed'],
      draft: ['status-draft', 'Not Yet Started']
    };
    const [cls, label] = map[status] || map.draft;
    return `<span class="status-pill ${cls}">${label}</span>`;
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str == null ? '' : String(str);
    return div.innerHTML;
  }

  return { api, renderHeader, renderFooter, statusPill, escapeHtml };
})();
