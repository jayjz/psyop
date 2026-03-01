'use strict';

// ── Incremental post-ID counter & Deduplication Set ───────────────────────────
let postIdCounter = 0;
const seen = new Set(); // Prevents React SPA re-render false positives

// ── Pending-node batch queue (never drops mutations) ─────────────────────────
const pendingNodes = [];

// ── DOM text sanitiser ────────────────────────────────────────────────────────
function sanitizeDOM(raw) {
  return raw
    .replace(/https?:\/\/\S+/g,                           '')  // URLs
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?(\s?[AP]M)?\b/gi,  '')  // timestamps
    .replace(/@\w+/g,                                      '')  // @mentions
    .replace(/\b(Reply|Retweet|Share|Like|Follow|Bookmark|Quote|Views)\b/gi, '')
    .replace(/[^\w\s.,!?'"-]/g,                            '')  // non-prose chars
    .replace(/\s{2,}/g,                                    ' ')
    .trim();
}

// ── Per-node red overlay (absolute, non-blocking) ─────────────────────────────
function overlayNode(postId) {
  const node = document.querySelector(`[data-post-id="${postId}"]`);
  if (!node || node.querySelector('.atp-overlay')) return;
  const cs = window.getComputedStyle(node).position;
  if (cs === 'static') node.style.position = 'relative';
  const el = document.createElement('div');
  el.className = 'atp-overlay';
  el.style.cssText = [
    'position:absolute', 'inset:0', 'z-index:2147483647',
    'background:rgba(192,57,43,.72)', 'color:#fff',
    'font:700 13px/1.3 monospace', 'display:flex',
    'align-items:center', 'justify-content:center',
    'text-align:center', 'pointer-events:none',
    'padding:6px',
  ].join(';');
  el.textContent = '\u26a0\ufe0f SWARM DETECTED \u2014 coordinated narrative burst';
  node.prepend(el);
  setTimeout(() => el.remove(), 12_000);
}

// ── Message listener (background → content) ───────────────────────────────────
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'trigger_alert') overlayNode(msg.postId);
});

// ── 500ms interval flush — processes entire pendingNodes queue each tick ──────
setInterval(() => {
  if (!pendingNodes.length) return;
  const batch = pendingNodes.splice(0);           // drain atomically
  for (const node of batch) {
    const raw   = (node.innerText || node.textContent || '').slice(0, 4_000);
    const clean = sanitizeDOM(raw);
    if (!clean || clean.length < 20) continue;   // skip near-empty nodes
    
    // SPA Re-render Deduplication
    const key = clean.slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);

    const postId = ++postIdCounter;
    node.dataset.postId = String(postId);
    chrome.runtime.sendMessage({
      action : 'process_post',
      text   : clean,
      ts     : Date.now(),
      postId,
    });
  }
}, 500);

// ── MutationObserver: childList only, pushes nodes — never drops ──────────────
const observer = new MutationObserver((mutations) => {
  for (const mut of mutations) {
    for (const node of mut.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) pendingNodes.push(node);
    }
  }
});

// ── Bootstrap ─────────────────────────────────────────────────────────────────
function init() {
  // Prefer narrow feed root so childList catches direct tweet children
  const root = document.querySelector('[data-testid="primaryColumn"]')
             ?? document.querySelector('main')
             ?? document.body;
             
  // Subtree added to catch nested React nodes
  observer.observe(root, { childList: true, subtree: true });  
  
  // Seed any nodes already rendered at load time
  root.querySelectorAll('[data-testid="tweet"], article[role="article"]')
      .forEach(n => pendingNodes.push(n));
}

document.readyState === 'loading'
  ? document.addEventListener('DOMContentLoaded', init)
  : init();

// ── Persistent keep-alive port ────────────────────────────────────────────────
// Keeps the MV3 service worker alive during long ONNX model downloads (up to
// 120s on first fetch). An open Port prevents the 30s idle termination.
// onDisconnect auto-reconnects if the worker is restarted by Chrome.
function connectPort () {
  const port = chrome.runtime.connect({ name: 'keepalive' });
  port.onDisconnect.addListener(connectPort);
}
connectPort();