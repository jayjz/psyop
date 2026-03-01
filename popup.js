'use strict';

// ── Score → colour mapping ────────────────────────────────────────────────────
function scoreColor(s) {
  if (s >= 80) return '#ef4444';   // red-500   — active swarm / cooldown
  if (s >= 61) return '#f97316';   // orange-500
  if (s >= 31) return '#eab308';   // yellow-500
  return '#22c55e';                // green-500  — safe
}

// ── SVG semi-circle gauge renderer ───────────────────────────────────────────
// Geometry: center (100,100), radius 80, arc from left (20,100) to right (180,100).
// score=0  → θ=180° → endpoint = (20, 100)  — degenerate, rendered as bare M
// score=100 → θ=0°  → endpoint = (180, 100) — full half-circle, largeArc=1
function drawGauge(score) {
  const gaugeArc  = document.getElementById('gauge-arc');
  const scoreText = document.getElementById('score-text');
  const color     = scoreColor(score);

  if (score <= 0) {
    // Degenerate arc: just a start point — visually invisible
    gaugeArc.setAttribute('d', 'M 20 100');
  } else {
    const theta    = Math.PI * (1 - score / 100);          // π → 0 as score 0 → 100
    const x        = (100 + 80 * Math.cos(theta)).toFixed(2);
    const y        = (100 - 80 * Math.sin(theta)).toFixed(2);
    const largeArc = score > 50 ? 1 : 0;
    gaugeArc.setAttribute('d', `M 20 100 A 80 80 0 ${largeArc} 1 ${x} ${y}`);
  }

  gaugeArc.setAttribute('stroke', color);
  scoreText.textContent  = String(score);
  scoreText.style.fill   = color;   // SVG text uses fill, not CSS color
}

// ── State renderer ────────────────────────────────────────────────────────────
function renderState(resp) {
  drawGauge(resp.score);

  document.getElementById('post-count').textContent =
    `${resp.postCount} post${resp.postCount !== 1 ? 's' : ''} / 90s`;

  const pill = document.getElementById('cooldown-pill');
  pill.style.display = resp.onCooldown ? 'inline-flex' : 'none';
}

// ── Poll background service worker ───────────────────────────────────────────
function refresh() {
  chrome.runtime.sendMessage({ action: 'get_threat_state' }, (resp) => {
    // Guard: sendMessage can fail if the service worker is momentarily restarting
    if (chrome.runtime.lastError) {
      console.warn('[popup] sendMessage error:', chrome.runtime.lastError.message);
      return;
    }
    if (!resp) return;
    renderState(resp);
  });
}

// ── Boot ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  refresh();                       // immediate paint on popup open
  setInterval(refresh, 2000);      // live update every 2s while popup is open
});
