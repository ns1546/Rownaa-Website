(function () {
  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatUptime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${Math.floor(s % 60)}s`;
  }

  function formatTime(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString();
    } catch (_) {
      return String(iso);
    }
  }

  async function apiJson(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
      ...opts
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function renderPanelShell(container) {
    container.innerHTML = `
      <div class="ph" style="display:flex; flex-wrap:wrap; align-items:flex-end; justify-content:space-between; gap:12px;">
        <div>
          <h1 class="ph-title">Security &amp; Firewall.</h1>
          <p class="ph-subtitle">Live firewall shield, automatic attacker banning, website speed health, and crash monitor.</p>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="btn btn-primary btn-sm" id="sec-btn-refresh">
            <i class="ph ph-arrows-clockwise"></i> Refresh Live Status
          </button>
          <button type="button" class="btn btn-outline btn-sm" id="sec-btn-clear-errors">
            <i class="ph ph-broom"></i> Clear Error Log
          </button>
        </div>
      </div>

      <div id="sec-overview-body" style="margin-top:18px;">
        <div style="padding:28px; text-align:center; color:var(--text-tertiary);">Loading live firewall &amp; security health...</div>
      </div>
    `;

    const refreshBtn = container.querySelector('#sec-btn-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => window.renderAdminSecurityCenter());
    }
    const clearErrBtn = container.querySelector('#sec-btn-clear-errors');
    if (clearErrBtn) {
      clearErrBtn.addEventListener('click', async () => {
        try {
          await apiJson('/api/settings/security/errors/clear', { method: 'POST', body: '{}' });
          window.renderAdminSecurityCenter();
        } catch (err) {
          alert(err.message || 'Could not clear tracked errors.');
        }
      });
    }
  }

  function renderData(bodyEl, data) {
    const posture = data.posture || { score: 0, grade: '—', checks: [] };
    const fw = data.firewall || { stats: {}, activeBans: [], recentEvents: [], policy: {} };
    const metrics = data.metrics || { requests: {}, latency: {}, memory: {}, anomalies: [] };
    const errs = data.errors || { stats: {}, issues: [] };

    const scoreColor = posture.score >= 90 ? '#16a34a' : posture.score >= 75 ? '#d97706' : '#dc2626';

    const checkRows = (posture.checks || []).map((c) => `
      <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; padding:12px 14px; border:1px solid var(--border); border-radius:10px; background:var(--surface-elevated, var(--surface));">
        <div style="min-width:0;">
          <div style="font-weight:600; font-size:0.9rem; color:var(--text-primary);">${esc(c.title)}</div>
          <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:3px;">${esc(c.detail)}</div>
          ${c.advice ? `<div style="font-size:0.78rem; color:#d97706; margin-top:4px;">Action: ${esc(c.advice)}</div>` : ''}
        </div>
        <span style="flex-shrink:0; font-size:0.72rem; font-weight:700; padding:4px 9px; border-radius:999px; background:${c.status === 'pass' ? 'rgba(22,163,74,0.14)' : 'rgba(217,119,6,0.14)'}; color:${c.status === 'pass' ? '#16a34a' : '#d97706'};">
          ${c.status === 'pass' ? 'PROTECTED' : 'NEEDS ACTION'}
        </span>
      </div>
    `).join('');

    const banRows = (fw.activeBans || []).length
      ? fw.activeBans.map((b) => `
          <tr>
            <td style="font-family:monospace; font-weight:600;">${esc(b.ip)}</td>
            <td>${esc(b.lastReason || 'Repeated attacks')}</td>
            <td>${esc(b.strikes)}</td>
            <td>${Math.ceil((Number(b.remainingSeconds) || 0) / 60)} min left</td>
            <td style="text-align:right;">
              <button type="button" class="btn btn-outline btn-sm sec-unban-btn" data-unban-ip="${esc(b.ip)}">Unban</button>
            </td>
          </tr>
        `).join('')
      : `<tr><td colspan="5" style="text-align:center; padding:18px; color:var(--text-tertiary);">No IPs are currently banned.</td></tr>`;

    const eventRows = (fw.recentEvents || []).length
      ? fw.recentEvents.slice(0, 15).map((ev) => `
          <tr>
            <td style="white-space:nowrap; font-size:0.78rem;">${esc(formatTime(ev.timestamp))}</td>
            <td style="font-family:monospace; font-size:0.8rem;">${esc(ev.ip)}</td>
            <td><span style="font-weight:600;">${esc(ev.label)}</span></td>
            <td style="font-family:monospace; font-size:0.78rem; max-width:260px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(ev.method)} ${esc(ev.path)}</td>
          </tr>
        `).join('')
      : `<tr><td colspan="4" style="text-align:center; padding:18px; color:var(--text-tertiary);">Zero blocked attack attempts since server start.</td></tr>`;

    const errRows = (errs.issues || []).length
      ? errs.issues.slice(0, 10).map((issue) => `
          <tr>
            <td style="font-weight:600;">${esc(issue.message)}</td>
            <td style="font-family:monospace; font-size:0.78rem;">${esc(issue.route)}</td>
            <td>${esc(issue.count)}</td>
            <td style="white-space:nowrap; font-size:0.78rem;">${esc(formatTime(issue.lastSeen))}</td>
          </tr>
        `).join('')
      : `<tr><td colspan="4" style="text-align:center; padding:18px; color:#16a34a;">Healthy — zero server crashes recorded.</td></tr>`;

    bodyEl.innerHTML = `
      <!-- KPI Row -->
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(175px, 1fr)); gap:12px; margin-bottom:20px;">
        <div class="card" style="padding:16px;">
          <div style="font-size:0.75rem; color:var(--text-tertiary); font-weight:600;">SECURITY SCORE</div>
          <div style="font-size:1.75rem; font-weight:800; margin-top:4px; color:${scoreColor};">${esc(posture.score)}/100 <span style="font-size:0.95rem;">(${esc(posture.grade)})</span></div>
          <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">${esc(posture.passedCount)} of ${esc(posture.totalChecks)} safeguards green</div>
        </div>
        <div class="card" style="padding:16px;">
          <div style="font-size:0.75rem; color:var(--text-tertiary); font-weight:600;">ATTACKS BLOCKED</div>
          <div style="font-size:1.75rem; font-weight:800; margin-top:4px;">${esc(fw.stats?.totalBlocked || 0)}</div>
          <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">${esc(fw.stats?.activeBanCount || 0)} IP(s) banned right now</div>
        </div>
        <div class="card" style="padding:16px;">
          <div style="font-size:0.75rem; color:var(--text-tertiary); font-weight:600;">WEBSITE SPEED</div>
          <div style="font-size:1.75rem; font-weight:800; margin-top:4px;">${esc(metrics.latency?.avgMs || 0)} ms</div>
          <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">P95: ${esc(metrics.latency?.p95Ms || 0)} ms · ${esc(metrics.requests?.total || 0)} requests</div>
        </div>
        <div class="card" style="padding:16px;">
          <div style="font-size:0.75rem; color:var(--text-tertiary); font-weight:600;">SERVER HEALTH</div>
          <div style="font-size:1.75rem; font-weight:800; margin-top:4px;">${esc(formatUptime(metrics.uptimeSeconds))}</div>
          <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">RAM: ${esc(metrics.memory?.rssMb || 0)} MB · Errors: ${esc(errs.stats?.uniqueIssues || 0)}</div>
        </div>
      </div>

      <!-- Security Safeguards Checklist -->
      <div class="card" style="padding:18px; margin-bottom:18px;">
        <h3 style="margin:0 0 12px; font-size:1.05rem;">Active Security &amp; Data Protection Checks</h3>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(290px, 1fr)); gap:10px;">
          ${checkRows}
        </div>
      </div>

      <!-- Active Banned IPs -->
      <div class="card" style="padding:18px; margin-bottom:18px;">
        <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <h3 style="margin:0; font-size:1.05rem;">Automatically Banned Attacker IPs</h3>
          <span style="font-size:0.78rem; color:var(--text-tertiary);">Auto-bans after ${esc(fw.policy?.strikeThreshold || 5)} strikes for ${esc(fw.policy?.banDurationMinutes || 30)} min</span>
        </div>
        <div style="overflow-x:auto;">
          <table class="data-table" style="width:100%;">
            <thead>
              <tr><th>IP Address</th><th>Reason</th><th>Strikes</th><th>Time Left</th><th style="text-align:right;">Action</th></tr>
            </thead>
            <tbody>${banRows}</tbody>
          </table>
        </div>
      </div>

      <!-- Recent Blocked Attacks -->
      <div class="card" style="padding:18px; margin-bottom:18px;">
        <h3 style="margin:0 0 10px; font-size:1.05rem;">Recent Firewall Blocks</h3>
        <div style="overflow-x:auto;">
          <table class="data-table" style="width:100%;">
            <thead>
              <tr><th>Time</th><th>IP Address</th><th>Threat Blocked</th><th>Target</th></tr>
            </thead>
            <tbody>${eventRows}</tbody>
          </table>
        </div>
      </div>

      <!-- Server Crash & Error Tracker -->
      <div class="card" style="padding:18px;">
        <h3 style="margin:0 0 10px; font-size:1.05rem;">Server Crash &amp; Error Tracker</h3>
        <div style="overflow-x:auto;">
          <table class="data-table" style="width:100%;">
            <thead>
              <tr><th>Error Message</th><th>Route</th><th>Occurrences</th><th>Last Seen</th></tr>
            </thead>
            <tbody>${errRows}</tbody>
          </table>
        </div>
      </div>
    `;

    bodyEl.querySelectorAll('.sec-unban-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const ip = btn.getAttribute('data-unban-ip');
        if (!ip) return;
        btn.disabled = true;
        try {
          await apiJson('/api/settings/security/waf/unban', {
            method: 'POST',
            body: JSON.stringify({ ip })
          });
          window.renderAdminSecurityCenter();
        } catch (err) {
          btn.disabled = false;
          alert(err.message || 'Could not unban IP.');
        }
      });
    });
  }

  window.renderAdminSecurityCenter = async function renderAdminSecurityCenter() {
    const container = document.getElementById('pnl-security');
    if (!container) return;
    if (!container.querySelector('#sec-overview-body')) {
      renderPanelShell(container);
    }
    const bodyEl = container.querySelector('#sec-overview-body');
    try {
      const data = await apiJson('/api/settings/security/overview');
      renderData(bodyEl, data);
    } catch (err) {
      bodyEl.innerHTML = `<div class="card" style="padding:20px; color:#dc2626;">Could not load security dashboard: ${esc(err.message)}</div>`;
    }
  };
})();
