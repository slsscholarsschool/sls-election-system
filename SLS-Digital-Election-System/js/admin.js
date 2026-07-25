SLS.renderHeader('admin');
SLS.renderFooter();

const loginSection = document.getElementById('login-section');
const dashboardSection = document.getElementById('dashboard-section');
const loginForm = document.getElementById('login-form');
const loginAlert = document.getElementById('login-alert');

// ---------- Auth ----------
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginAlert.innerHTML = '';
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  try {
    await SLS.api('/api/admin/login', { method: 'POST', body: { username, password } });
    enterDashboard();
  } catch (err) {
    loginAlert.innerHTML = `<div class="alert alert-error">${SLS.escapeHtml(err.message)}</div>`;
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await SLS.api('/api/admin/logout', { method: 'POST' });
  location.reload();
});

(async function checkSession() {
  try {
    const me = await SLS.api('/api/admin/me');
    if (me.loggedIn) enterDashboard();
  } catch (e) { /* not logged in */ }
})();

function enterDashboard() {
  loginSection.style.display = 'none';
  dashboardSection.style.display = 'block';
  setupTabs();
  loadOverview();
}

// ---------- Tabs ----------
function setupTabs() {
  document.querySelectorAll('.admin-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.admin-tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.admin-panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      const panel = document.getElementById('panel-' + tab.dataset.tab);
      panel.classList.add('active');
      const loaders = { overview: loadOverview, ballot: loadBallot, results: loadResultsPanel, settings: loadSettings };
      loaders[tab.dataset.tab]?.();
    });
  });
}

// ---------- Overview ----------
async function loadOverview() {
  const panel = document.getElementById('panel-overview');
  panel.innerHTML = '<p>Loading...</p>';
  try {
    const [election, turnout] = await Promise.all([
      SLS.api('/api/admin/election'),
      SLS.api('/api/admin/turnout')
    ]);

    panel.innerHTML = `
      <div class="card" style="margin-bottom:24px;">
        <h3>Election Controls</h3>
        <div class="field">
          <label for="election-title-input">Election Title</label>
          <input type="text" id="election-title-input" value="${SLS.escapeHtml(election.title)}">
        </div>
        <div class="field">
          <label for="election-status-select">Voting Status</label>
          <select id="election-status-select">
            <option value="draft" ${election.status === 'draft' ? 'selected' : ''}>Draft (not started)</option>
            <option value="open" ${election.status === 'open' ? 'selected' : ''}>Open (voting kiosk is live)</option>
            <option value="closed" ${election.status === 'closed' ? 'selected' : ''}>Closed (voting ended)</option>
          </select>
          <div class="field-help">Students vote directly on the Vote page while status is "Open" — no login or ID required, so this page is the only gate.</div>
        </div>
        <div class="field" style="display:flex;align-items:center;gap:10px;">
          <input type="checkbox" id="publish-results-check" style="width:auto;" ${election.resultsPublished ? 'checked' : ''}>
          <label for="publish-results-check" style="margin:0;">Publish results publicly</label>
        </div>
        <button id="save-election-btn" class="btn btn-primary btn-sm">Save Changes</button>
        <span id="save-election-msg" style="margin-left:10px;font-size:0.85rem;"></span>
      </div>

      <div class="stat-grid">
        <div class="stat-box"><div class="num">${turnout.totalBallots}</div><div class="lbl">Ballots Cast</div></div>
      </div>

      <div class="table-wrap">
        <table>
          <thead><tr><th>Position</th><th>Votes Cast</th></tr></thead>
          <tbody>
            ${turnout.perPosition.map(p => `<tr><td>${p.group_name ? SLS.escapeHtml(p.group_name) + ' &mdash; ' : ''}${SLS.escapeHtml(p.title)}</td><td class="mono">${p.votes}</td></tr>`).join('') || '<tr><td colspan="2">No contested positions yet.</td></tr>'}
          </tbody>
        </table>
      </div>

      <hr class="rule">
      <div class="card" style="border-color:var(--seal-red);">
        <h3 style="color:var(--seal-red);">Danger Zone</h3>
        <p>Clears every vote that has been cast. Positions and candidates are kept. This cannot be undone.</p>
        <button id="reset-votes-btn" class="btn btn-danger btn-sm">Reset All Votes</button>
      </div>
    `;

    document.getElementById('save-election-btn').addEventListener('click', async () => {
      const msg = document.getElementById('save-election-msg');
      try {
        await SLS.api('/api/admin/election', { method: 'PUT', body: {
          title: document.getElementById('election-title-input').value,
          status: document.getElementById('election-status-select').value,
          resultsPublished: document.getElementById('publish-results-check').checked
        }});
        msg.textContent = 'Saved.';
        msg.style.color = 'var(--verified-green)';
        setTimeout(() => msg.textContent = '', 2500);
      } catch (err) {
        msg.textContent = err.message;
        msg.style.color = 'var(--seal-red)';
      }
    });

    document.getElementById('reset-votes-btn').addEventListener('click', async () => {
      if (!confirm('This will permanently delete every vote cast so far. Continue?')) return;
      await SLS.api('/api/admin/reset-votes', { method: 'POST' });
      loadOverview();
    });
  } catch (err) {
    panel.innerHTML = `<div class="alert alert-error">${SLS.escapeHtml(err.message)}</div>`;
  }
}

// ---------- Positions & Candidates ----------
async function loadBallot() {
  const panel = document.getElementById('panel-ballot');
  panel.innerHTML = '<p>Loading...</p>';
  try {
    const data = await SLS.api('/api/candidates');
    const positions = [...data.contested, ...data.unopposed].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    panel.innerHTML = `
      <div class="card" style="margin-bottom:24px;">
        <h3>Add a Position</h3>
        <form id="add-position-form" class="inline-form">
          <div class="field">
            <label for="new-position-title">Position title</label>
            <input type="text" id="new-position-title" placeholder="e.g. Captain" required>
          </div>
          <div class="field">
            <label for="new-position-group">Group (optional)</label>
            <input type="text" id="new-position-group" placeholder="e.g. Sathya Group">
          </div>
          <div class="field" style="display:flex;align-items:center;gap:8px;flex:0 0 auto;">
            <input type="checkbox" id="new-position-contested" style="width:auto;" checked>
            <label for="new-position-contested" style="margin:0;">Contested (needs a vote)</label>
          </div>
          <button type="submit" class="btn btn-gold btn-sm">Add Position</button>
        </form>
      </div>
      ${positions.map(pos => `
        <div class="card" style="margin-bottom:20px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <h3 style="margin-bottom:0;">${pos.group_name ? SLS.escapeHtml(pos.group_name) + ' &mdash; ' : ''}${SLS.escapeHtml(pos.title)} ${pos.is_contested ? '<span class="status-pill status-open">Contested</span>' : '<span class="status-pill status-draft">Unopposed</span>'}</h3>
            <button class="btn btn-outline btn-sm delete-position-btn" data-id="${pos.id}">Delete Position</button>
          </div>
          <div class="table-wrap" style="margin:14px 0;">
            <table>
              <thead><tr><th>Name</th><th>Class</th><th>Photo</th><th></th></tr></thead>
              <tbody>
                ${pos.candidates.map(c => `
                  <tr>
                    <td>${SLS.escapeHtml(c.name)}</td>
                    <td>${SLS.escapeHtml(c.class_name || '')}</td>
                    <td>${c.photo ? `<img src="${SLS.escapeHtml(c.photo)}" alt="" style="width:32px;height:32px;border-radius:50%;object-fit:cover;">` : '<span style="color:var(--ink-soft);font-size:0.8rem;">none</span>'}</td>
                    <td><button class="btn btn-outline btn-sm delete-candidate-btn" data-id="${c.id}">Remove</button></td>
                  </tr>
                `).join('') || '<tr><td colspan="4">No candidates yet.</td></tr>'}
              </tbody>
            </table>
          </div>
          <form class="inline-form add-candidate-form" data-position-id="${pos.id}">
            <div class="field"><label>Candidate name</label><input type="text" name="name" required></div>
            <div class="field"><label>Class</label><input type="text" name="className" placeholder="e.g. Class 10 - A"></div>
            <div class="field"><label>Photo path</label><input type="text" name="photo" placeholder="images/candidates/name.jpg"></div>
            <button type="submit" class="btn btn-primary btn-sm">Add Candidate</button>
          </form>
        </div>
      `).join('') || '<div class="empty-state">No positions yet. Add one above to get started.</div>'}
    `;

    document.getElementById('add-position-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = document.getElementById('new-position-title').value.trim();
      const group = document.getElementById('new-position-group').value.trim();
      const contested = document.getElementById('new-position-contested').checked;
      if (!title) return;
      await SLS.api('/api/admin/positions', { method: 'POST', body: { title, group: group || null, contested } });
      loadBallot();
    });

    panel.querySelectorAll('.delete-position-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Delete this position and all its candidates and votes?')) return;
        await SLS.api('/api/admin/positions/' + btn.dataset.id, { method: 'DELETE' });
        loadBallot();
      });
    });

    panel.querySelectorAll('.delete-candidate-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Remove this candidate?')) return;
        await SLS.api('/api/admin/candidates/' + btn.dataset.id, { method: 'DELETE' });
        loadBallot();
      });
    });

    panel.querySelectorAll('.add-candidate-form').forEach(form => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const positionId = Number(form.dataset.positionId);
        const name = form.elements['name'].value.trim();
        const className = form.elements['className'].value.trim();
        const photo = form.elements['photo'].value.trim();
        if (!name) return;
        await SLS.api('/api/admin/candidates', { method: 'POST', body: { positionId, name, className, photo } });
        loadBallot();
      });
    });
  } catch (err) {
    panel.innerHTML = `<div class="alert alert-error">${SLS.escapeHtml(err.message)}</div>`;
  }
}

// ---------- Live Results ----------
async function loadResultsPanel() {
  const panel = document.getElementById('panel-results');
  panel.innerHTML = '<p>Loading...</p>';
  try {
    const data = await SLS.api('/api/admin/results');
    panel.innerHTML = data.results.map(pos => {
      const maxVotes = Math.max(1, ...pos.candidates.map(c => c.votes));
      return `
        <div class="result-position">
          <h3>${pos.group ? SLS.escapeHtml(pos.group) + ' &mdash; ' : ''}${SLS.escapeHtml(pos.title)} <span class="mono" style="font-size:0.8rem;color:var(--ink-soft);font-weight:400;">&middot; ${pos.totalVotes} votes</span></h3>
          <div class="card" style="box-shadow:none;">
            ${pos.candidates.slice().sort((a, b) => b.votes - a.votes).map(c => `
              <div class="result-row">
                <div class="result-row-label"><span class="name">${SLS.escapeHtml(c.name)}</span><span class="count mono">${c.votes}</span></div>
                <div class="result-bar-track"><div class="result-bar-fill" style="width:${Math.round((c.votes / maxVotes) * 100)}%;"></div></div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }).join('') || '<div class="empty-state">No contested positions yet.</div>';
  } catch (err) {
    panel.innerHTML = `<div class="alert alert-error">${SLS.escapeHtml(err.message)}</div>`;
  }
}

// ---------- Settings ----------
function loadSettings() {
  const panel = document.getElementById('panel-settings');
  panel.innerHTML = `
    <div class="card form-narrow">
      <h3>Change Admin Password</h3>
      <div id="pw-alert"></div>
      <form id="pw-form">
        <div class="field"><label>Current Password</label><input type="password" id="current-password" required></div>
        <div class="field"><label>New Password</label><input type="password" id="new-password" required minlength="6"></div>
        <button type="submit" class="btn btn-primary">Update Password</button>
      </form>
    </div>
  `;
  document.getElementById('pw-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const alertEl = document.getElementById('pw-alert');
    try {
      await SLS.api('/api/admin/change-password', { method: 'POST', body: {
        currentPassword: document.getElementById('current-password').value,
        newPassword: document.getElementById('new-password').value
      }});
      alertEl.innerHTML = `<div class="alert alert-success">Password updated.</div>`;
      e.target.reset();
    } catch (err) {
      alertEl.innerHTML = `<div class="alert alert-error">${SLS.escapeHtml(err.message)}</div>`;
    }
  });
}
