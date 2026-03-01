'use strict';

class AnomalyTripper {
  constructor () {
    this.posts         = [];
    this.cooldownUntil = 0;
  }

  /** Evict stale posts, sort ascending, hard-cap at 200 (keeps newest). */
  _prune (nowTime) {
    const cutoff = nowTime - 30_000;
    this.posts = this.posts.filter(p => p.timestamp > cutoff);
    this.posts.sort((a, b) => a.timestamp - b.timestamp);
    if (this.posts.length > 200) this.posts = this.posts.slice(-200);
  }

  /** Character 3-gram Set. */
  _triGrams (text) {
    const s   = text.toLowerCase();
    const set = new Set();
    for (let i = 0; i <= s.length - 3; i++) set.add(s.slice(i, i + 3));
    return set;
  }

  /**
   * Jaccard similarity with graduated short-text penalty.
   * penalty = min(lenA, lenB) / 50   if min < 50, else 1.0
   * Keeps exact-dupe short bursts well below the 0.45 trigger threshold.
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
        if (s > 0.45 && ++high >= 3) break outer;
      }
    }
    return high >= 3;
  }

  /**
   * Process a new post.
   * @param {string} text          — post content
   * @param {number} postTimestamp — explicit insertion timestamp (allows out-of-order)
   * @param {number} nowTime       — wall-clock "now" for pruning / cooldown checks
   * @returns {boolean}            true = ANOMALOUS
   */
  processNewPost (text, postTimestamp, nowTime) {
    this._prune(nowTime);
    this.posts.push({
      timestamp : postTimestamp,
      text,
      ngrams    : this._triGrams(text),
      length    : text.length,
    });
    this._prune(nowTime);                          // re-sort + enforce hard cap
    if (nowTime < this.cooldownUntil) return false;
    if (this.posts.length >= 12 && this._semanticCheck()) {
      this.cooldownUntil = nowTime + 60_000;
      return true;
    }
    return false;
  }
}

// ── Synchronous simulation ────────────────────────────────────────────────────
{
  const HR  = '═'.repeat(54);
  const SEP = '─'.repeat(54);
  let allPass = true;

  console.log(HR);
  console.log('  AnomalyTripper v3 — Synchronous Simulation');
  console.log(HR + '\n');

  // ── Test A: Short text — graduated penalty must suppress trigger ──────────
  console.log('Test A: Short text "Buy now!" (8 chars) — penalty suppresses trigger');
  console.log(SEP);

  const SHORT    = 'Buy now!';
  const aPenalty = (SHORT.length / 50).toFixed(2);  // 0.16
  const tA       = new AnomalyTripper();
  let aTriggered = false;

  for (let i = 0; i < 15; i++) {
    const r = tA.processNewPost(SHORT, i * 100, i * 100);
    if (r) aTriggered = true;
    console.log(
      `  post ${String(i + 1).padStart(2)}: len=${String(SHORT.length).padStart(3)}`
      + ` | penalty=${aPenalty}`
      + ` | penalised_jaccard=${(1.0 * +aPenalty).toFixed(2)}`
      + ` | result=${r}`
    );
  }
  const aPass = !aTriggered;
  if (!aPass) allPass = false;
  console.log(SEP);
  console.log(`  ✔ No trigger (penalised Jaccard ${(+aPenalty).toFixed(2)} ≤ 0.45): ${aPass ? 'PASS' : 'FAIL'}\n`);

  // ── Test B: Long text — must trigger exactly on post #12 ─────────────────
  console.log('Test B: Long text (57 chars) — must trigger on post #12');
  console.log(SEP);

  const LONG    = 'The regional banking sector is completely collapsing today';
  const tB      = new AnomalyTripper();
  let bTrigger  = -1;

  for (let i = 0; i < 15; i++) {
    const r = tB.processNewPost(LONG, i * 100, i * 100);
    if (r && bTrigger === -1) bTrigger = i + 1;
    const tag = r ? '  ◀ TRIGGER' : '';
    console.log(
      `  post ${String(i + 1).padStart(2)}: len=${String(LONG.length).padStart(3)}`
      + ` | penalty=1.00`
      + ` | result=${r}${tag}`
    );
  }
  const bPass = bTrigger === 12;
  if (!bPass) allPass = false;
  console.log(SEP);
  console.log(`  ✔ Trigger at post #${bTrigger} (expected #12): ${bPass ? 'PASS' : 'FAIL'}\n`);

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log(HR);
  console.log(allPass ? '  ALL TESTS PASS' : '  SOME TESTS FAILED');
  console.log(HR);
}
