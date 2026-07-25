SLS.renderHeader('results');
SLS.renderFooter();

(async function loadResults() {
  const content = document.getElementById('results-content');
  try {
    const data = await SLS.api('/api/results');
    document.getElementById('results-title').textContent = data.title || 'Results';

    let html = '';

    if (data.unopposed && data.unopposed.length > 0) {
      html += `
        <div class="card" style="margin-bottom:36px;">
          <h2 style="margin-bottom:16px;">Elected Unopposed</h2>
          <div class="table-wrap" style="border:none;box-shadow:none;">
            <table>
              <thead><tr><th>Position</th><th>Elected</th></tr></thead>
              <tbody>
                ${data.unopposed.map(pos => `
                  <tr>
                    <td>${pos.group ? SLS.escapeHtml(pos.group) + ' &mdash; ' : ''}${SLS.escapeHtml(pos.title)}</td>
                    <td>
                      ${pos.candidates.map(c => `${c.photo ? `<img class="result-photo" src="${SLS.escapeHtml(c.photo)}" alt="" style="margin-right:6px;vertical-align:middle;">` : ''}<strong>${SLS.escapeHtml(c.name)}</strong>`).join(', ')}
                      <span class="status-pill status-open" style="margin-left:6px;">Unopposed</span>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    if (data.contested && data.contested.length > 0) {
      html += data.contested.map(pos => {
        const maxVotes = Math.max(1, ...pos.candidates.map(c => c.votes));
        const topVotes = Math.max(0, ...pos.candidates.map(c => c.votes));
        return `
          <div class="result-position">
            <h2>${pos.group ? SLS.escapeHtml(pos.group) + ' &mdash; ' : ''}${SLS.escapeHtml(pos.title)} <span class="mono" style="font-size:0.85rem;color:var(--ink-soft);font-weight:400;">&middot; ${pos.totalVotes} vote${pos.totalVotes === 1 ? '' : 's'} cast</span></h2>
            <div class="card" style="box-shadow:none;">
              ${pos.candidates
                .slice()
                .sort((a, b) => b.votes - a.votes)
                .map(c => {
                  const pct = Math.round((c.votes / maxVotes) * 100);
                  const isWinner = c.votes === topVotes && topVotes > 0;
                  return `
                    <div class="result-row ${isWinner ? 'winner' : ''}">
                      <div class="result-row-label">
                        <span class="name">${c.photo ? `<img class="result-photo" src="${SLS.escapeHtml(c.photo)}" alt="">` : ''}${SLS.escapeHtml(c.name)}${c.class_name ? ' &middot; ' + SLS.escapeHtml(c.class_name) : ''}</span>
                        <span class="count mono">${c.votes}</span>
                      </div>
                      <div class="result-bar-track"><div class="result-bar-fill" style="width:${pct}%;"></div></div>
                    </div>
                  `;
                }).join('')}
            </div>
          </div>
        `;
      }).join('');
    }

    content.innerHTML = html || '<div class="empty-state">No positions have been set up yet.</div>';
  } catch (err) {
    content.innerHTML = `<div class="alert alert-info">${SLS.escapeHtml(err.message)}</div>`;
  }
})();
