// MV3 Service Worker — ES Module (manifest must set "type": "module")
import { pipeline, env } from './transformers.js';

// ── Transformers.js MV3 config ────────────────────────────────────────────────
// MV3 CSP blocks remote scripts; fetch weights directly from HuggingFace into
// Chrome's secure cache. Never load local model files.
env.allowLocalModels = false;
env.useBrowserCache  = true;

// ── AnomalyTripper (MV3 Service Worker edition) ───────────────────────────────
class AnomalyTripper {
  /**
   * @param {{ velocityCount?: number, velocityWindow?: number, jaccardThreshold?: number }} cfg
   */
  constructor ({ velocityCount = 12, velocityWindow = 90_000, jaccardThreshold = 0.45 } = {}) {
    this.cfg           = { velocityCount, velocityWindow, jaccardThreshold };
    this.posts         = [];
    this.cooldownUntil = 0;
  }

  /** Single-pass prune: filter expired → sort ascending → hard-cap at 200. */
  _prune (nowTime) {
    const cutoff = nowTime - this.cfg.velocityWindow;
    this.posts = this.posts.filter(p => p.timestamp > cutoff);
    this.posts.sort((a, b) => a.timestamp - b.timestamp);
    if (this.posts.length > 200) this.posts = this.posts.slice(-200);
  }

  /** Character 3-gram Set. Computed once at ingestion. */
  _triGrams (text) {
    const s   = text.toLowerCase();
    const set = new Set();
    for (let i = 0; i <= s.length - 3; i++) set.add(s.slice(i, i + 3));
    return set;
  }

  /**
   * Jaccard with graduated short-text penalty.
   * penalty = min(lenA, lenB) / 50   when min < 50, else 1.0
   */
  _jaccard (ga, gb, lenA, lenB) {
    let inter = 0;
    for (const g of ga) if (gb.has(g)) inter++;
    const union   = ga.size + gb.size - inter;
    const sim     = union === 0 ? 0 : inter / union;
    const minLen  = Math.min(lenA, lenB);
    const penalty = minLen < 50 ? minLen / 50 : 1.0;
    return sim * penalty;
  }

  /** Bounded pairwise check: ≤ 8 posts → max 28 pairs. Early-exit at 3 hits. */
  _semanticCheck () {
    const slice = this.posts.slice(-8);
    let high = 0;
    outer:
    for (let i = 0; i < slice.length; i++) {
      for (let j = i + 1; j < slice.length; j++) {
        const s = this._jaccard(
          slice[i].ngrams, slice[j].ngrams,
          slice[i].length, slice[j].length
        );
        if (s > this.cfg.jaccardThreshold && ++high >= 3) break outer;
      }
    }
    return high >= 3;
  }

  /**
   * Push FIRST, then single prune (filter + sort + cap).
   * Cooldown only gates the trigger; state tracking never stops.
   */
  processNewPost (text, postTimestamp, nowTime) {
    this.posts.push({
      timestamp : postTimestamp,
      text,
      ngrams    : this._triGrams(text),
      length    : text.length,
    });
    this._prune(nowTime);

    if (nowTime < this.cooldownUntil) return false;
    if (this.posts.length >= this.cfg.velocityCount && this._semanticCheck()) {
      this.cooldownUntil = nowTime + 60_000;
      return true;
    }
    return false;
  }

  serialise () {
    return {
      posts         : this.posts.map(p => ({ ...p, ngrams: [...p.ngrams] })),
      cooldownUntil : this.cooldownUntil,
    };
  }

  hydrate ({ posts = [], cooldownUntil = 0 } = {}) {
    this.posts         = posts.map(p => ({ ...p, ngrams: new Set(p.ngrams) }));
    this.cooldownUntil = cooldownUntil;
  }
}

// ── WebGPU ONNX pipeline — lazy singleton Promise, NEVER loaded on boot ──────
// GATEKEEPER RULE: Only instantiated when AnomalyTripper.processNewPost() === true.
// Singleton Promise pattern: _extractorPromise is assigned synchronously on first
// call, so all concurrent fire-and-forget invocations await the SAME promise.
// Prevents the race condition where two simultaneous triggers each spawn a
// separate pipeline() call, doubling GPU memory allocation.
let _extractorPromise = null;

async function getEmbedding (text) {
  if (!_extractorPromise) {
    // Assigned synchronously — any concurrent call sees a non-null promise
    // immediately and awaits the same in-flight initialisation.
    _extractorPromise = (async () => {
      try {
        const p = await pipeline(
          'feature-extraction',
          'Xenova/all-MiniLM-L6-v2',
          { device: 'webgpu', dtype: 'fp32' }
        );
        console.info('[AnomalyTripper] ONNX pipeline initialised on WebGPU.');
        return p;
      } catch (gpuErr) {
        console.warn('[AnomalyTripper] WebGPU unavailable, falling back to WASM.', gpuErr);
        const p = await pipeline(
          'feature-extraction',
          'Xenova/all-MiniLM-L6-v2',
          { device: 'wasm', dtype: 'fp32' }
        );
        console.info('[AnomalyTripper] ONNX pipeline initialised on WASM.');
        return p;
      }
    })();
  }

  const extractor = await _extractorPromise;
  const output    = await extractor(text, { pooling: 'mean', normalize: true });
  return Array.from(output.data);   // Float32Array → plain Array (384-dim)
}

// ── Persistent port registry — keep-alive against MV3 30s idle termination ───
// An open chrome.runtime.Port unconditionally extends service worker lifetime.
// content_script.js calls chrome.runtime.connect({ name:'keepalive' }) on load
// and reconnects automatically on worker restart via port.onDisconnect.
const _ports = new Set();
chrome.runtime.onConnect.addListener(port => {
  _ports.add(port);
  port.onDisconnect.addListener(() => _ports.delete(port));
});

// ── Promise-chain Mutex ───────────────────────────────────────────────────────
// Serialises concurrent storage read/write cycles. Prevents race conditions
// where two handlers read the same stale state and the last write wins.
let current = Promise.resolve();

// ── MV3 Service Worker message handler ────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // ── Read-only popup query — bypasses Mutex (no state mutation) ───────────────
  if (message.action === 'get_threat_state') {
    (async () => {
      const stored     = await chrome.storage.session.get('tripperState');
      const state      = stored.tripperState || { posts: [], cooldownUntil: 0 };
      const nowTime    = Date.now();
      const cutoff     = nowTime - 90_000;
      const postCount  = (state.posts || []).filter(p => p.timestamp > cutoff).length;
      const onCooldown = (state.cooldownUntil || 0) > nowTime;
      // baseScore: velocity fill ratio × 100, clamped 0-100
      // If cooldown active (tripwire recently fired), floor score at 80
      const baseScore  = Math.round(Math.min(postCount / 12, 1.0) * 100);
      const score      = onCooldown ? Math.max(baseScore, 80) : baseScore;
      sendResponse({ score, postCount, onCooldown });
    })();
    return true;   // keep message channel open for async sendResponse
  }

  if (message.action !== 'process_post') return false;

  current = current.then(async () => {
    try {
      // ── 1. Rehydrate persisted state (survives worker termination) ───────
      const stored  = await chrome.storage.session.get('tripperState');
      const tripper = new AnomalyTripper({
        velocityCount    : 12,
        velocityWindow   : 90_000,
        jaccardThreshold : 0.45,
      });
      if (stored.tripperState) tripper.hydrate(stored.tripperState);

      // ── 2. Run lightweight tripwire (fast, synchronous-ish) ──────────────
      const nowTime   = Date.now();
      const isAnomaly = tripper.processNewPost(message.text, message.ts, nowTime);

      // ── 3. Persist state before any async gap ────────────────────────────
      await chrome.storage.session.set({ tripperState: tripper.serialise() });

      // ── 4. GATEKEEPER: Only spin up ONNX if the tripwire fired ───────────
      if (isAnomaly && sender.tab?.id != null) {
        // Branch A — immediate: fire UI overlay with no ONNX dependency.
        // The content script only reads postId; embedding is NOT sent here.
        chrome.tabs.sendMessage(sender.tab.id, {
          action : 'trigger_alert',
          postId : message.postId,
        });

        // Branch B — fire-and-forget: ONNX embedding → server exfiltration.
        // Not awaited; errors are caught locally and never propagate into the
        // Mutex chain. UI alert in Branch A is never delayed by this work.
        const _text   = message.text;
        const _postId = message.postId;
        const _ts     = nowTime;
        (async () => {
          try {
            const embedding = await getEmbedding(_text);
            console.info(
              `[AnomalyTripper] Embedding ready | dim=${embedding.length} | postId=${_postId}`
            );
            const res = await fetch('http://127.0.0.1:8000/api/fusion', {
              method  : 'POST',
              headers : { 'Content-Type': 'application/json' },
              body    : JSON.stringify({ embedding, postId: _postId, ts: _ts, text: _text }),
            });
            console.info(`[AnomalyTripper] Fusion ACK: HTTP ${res.status}`);
          } catch (err) {
            console.warn('[AnomalyTripper] Fusion fetch failed (server down?):', err.message);
          }
        })();
      }

      sendResponse({ ok: true, isAnomaly });
    } catch (err) {
      console.error('[AnomalyTripper] background error:', err);
      sendResponse({ ok: false, error: err.message });
    }
  });

  return true;  // keep message channel open for async sendResponse
});
