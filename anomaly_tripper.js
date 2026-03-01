'use strict';

class AnomalyTripper {
  constructor () {
    /** @type {{ timestamp: number, text: string, ngrams: Set<string> }[]} */
    this.posts         = [];
    this.cooldownUntil = 0;
  }

  // ── Private helpers ─────────────────────────────────────────────────────────

  /** Evict posts older than 30 s. */
  _prune () {
    const cutoff = Date.now() - 30_000;
    this.posts = this.posts.filter(p => p.timestamp > cutoff);
  }

  /** Character 3-gram Set — computed ONCE at ingestion, never again. */
  _triGrams (text) {
    const s   = text.toLowerCase();
    const set = new Set();
    for (let i = 0; i <= s.length - 3; i++) set.add(s.slice(i, i + 3));
    return set;
  }

  /**
   * Jaccard on pre-computed Sets — only Set-intersection work in the hot loop,
   * zero redundant string manipulation.
   */
  _jaccard (ga, gb) {
    let inter = 0;
    for (const g of ga) if (gb.has(g)) inter++;
    const union = ga.size + gb.size - inter;
    return union === 0 ? 0 : inter / union;
  }

  /**
   * Bounded pairwise check: ≤ 8 posts → max 28 pairs (O(1) ceiling).
   * Early-exits on third high-sim pair.
   */
  _semanticCheck () {
    const slice = this.posts.slice(-8);
    let highSim = 0;
    outer:
    for (let i = 0; i < slice.length; i++) {
      for (let j = i + 1; j < slice.length; j++) {
        if (this._jaccard(slice[i].ngrams, slice[j].ngrams) > 0.45) {
          if (++highSim >= 3) break outer;
        }
      }
    }
    return highSim >= 3;
  }

  // ── Public entrypoint ────────────────────────────────────────────────────────

  /**
   * Process a new post.
   * FIX 1: _prune() + push ALWAYS run — state tracking never stops.
   * FIX 2: ngrams pre-computed once here; hot loop does only Set intersections.
   * Cooldown guard ONLY wraps the velocity gate + semantic check.
   * @param   {string}  text
   * @returns {boolean} true = ANOMALOUS (wake ONNX), false = normal
   */
  processNewPost (text) {
    this._prune();
    // Ingest immediately — ngrams computed once, stored alongside the post
    this.posts.push({ timestamp: Date.now(), text, ngrams: this._triGrams(text) });

    // Cooldown ONLY prevents triggering, never prevents state tracking
    if (Date.now() < this.cooldownUntil) return false;

    if (this.posts.length >= 12 && this._semanticCheck()) {
      this.cooldownUntil = Date.now() + 60_000;
      return true;
    }
    return false;
  }
}

// ────────────────────────────────────────────────────────────────────────────
if (typeof window === 'undefined') { // Run Node.js Simulation

  let _now = 0;
  Date.now = () => _now;

  const HR  = '═'.repeat(57);
  const SEP = '─'.repeat(57);

  const NOISE = [
    'Just had amazing coffee this morning wow',
    'My dog chased the squirrel up the tree again',
    'Finished reading that great novel yesterday',
    'The sunset over the mountains was beautiful',
    'Cooking pasta for dinner tonight yum',
    'Football match was incredibly exciting to watch',
    'New phone camera takes amazing pictures fast',
    'Visited museum exhibition about ancient history',
    'Hiking through the forest trail this weekend',
    'Learning to play guitar has been challenging',
    'Baked fresh bread this morning smells great',
    'The concert last night was absolutely phenomenal',
    'Swimming at the beach today felt so refreshing',
    'Working on my garden vegetables and herbs',
    'Meeting old friends for lunch downtown tomorrow',
  ];

  const SWARM = [
    'election fraud stolen ballot rigged votes today',
    'ballot fraud rigged election stolen votes exposed',
    'stolen votes election rigged fraud ballot now',
    'fraud election ballot stolen rigged votes matter',
    'rigged ballot fraud stolen election votes fact',
    'election stolen votes fraud ballot rigged here',
    'ballot stolen fraud rigged election votes real',
    'votes rigged election fraud stolen ballot clear',
    'fraud stolen ballot election rigged votes true',
    'stolen election ballot rigged votes fraud shown',
    'rigged fraud election stolen ballot votes proof',
    'ballot rigged votes fraud stolen election done',
  ];

  console.log(HR);
  console.log('  ANOMALY TRIPPER — Node.js Simulation (v2, fixes applied)');
  console.log(HR + '\n');

  // ── TEST 1: Noise / Memory Pruning ────────────────────────────────────────
  console.log('TEST 1: Noise Feed  |  3 000 ms spacing  |  30 s window');
  console.log(SEP);

  const t1 = new AnomalyTripper();
  let maxLen = 0, t1Anomaly = false;

  for (let i = 0; i < 15; i++) {
    _now = i * 3_000;
    const hit = t1.processNewPost(NOISE[i]);
    maxLen = Math.max(maxLen, t1.posts.length);
    if (hit) t1Anomaly = true;
    console.log(
      `  post ${String(i + 1).padStart(2)}: t=${String(_now / 1000).padStart(2)}s`
      + ` | array.length=${t1.posts.length.toString().padStart(2)}`
      + ` | anomaly=${hit}`
    );
  }
  console.log(SEP);
  console.log(`  ✔ Max array length = ${maxLen}  (≤ 10 pruning cap): ${maxLen <= 10 ? 'PASS' : 'FAIL'}`);
  console.log(`  ✔ No anomaly in noise feed:                          ${!t1Anomaly ? 'PASS' : 'FAIL'}\n`);

  // ── TEST 2: Swarm Detection ───────────────────────────────────────────────
  console.log('TEST 2: Swarm Feed  |  500 ms spacing  |  semantic burst check');
  console.log(SEP);

  const t2 = new AnomalyTripper();
  let swarmHit = false, triggerPost = -1;

  for (let i = 0; i < 12; i++) {
    _now = 1_000_000 + i * 500;
    const hit = t2.processNewPost(SWARM[i]);
    if (hit && !swarmHit) { swarmHit = true; triggerPost = i + 1; }
    const tag = hit ? '  ◀ ANOMALY — cooldown set +60 s' : '';
    console.log(
      `  post ${String(i + 1).padStart(2)}: Δt=${String(i * 500).padStart(5)} ms`
      + ` | array.length=${t2.posts.length.toString().padStart(2)}`
      + ` | anomaly=${hit}${tag}`
    );
  }
  console.log(SEP);
  console.log(`  ✔ Anomaly triggered at post #${triggerPost}: ${triggerPost === 12 ? 'PASS' : 'FAIL'}\n`);

  // ── TEST 3: Cooldown ──────────────────────────────────────────────────────
  console.log('TEST 3: Cooldown  |  posts #13–15 must return false immediately');
  console.log(SEP);

  let cooldownHeld = true;
  for (let i = 12; i < 15; i++) {
    _now = 1_000_000 + i * 500;
    const hit = t2.processNewPost(SWARM[i % SWARM.length]);
    if (hit) cooldownHeld = false;
    console.log(
      `  post ${String(i + 1).padStart(2)}: Δt=${String(i * 500).padStart(5)} ms`
      + ` | array.length=${t2.posts.length.toString().padStart(2)}`
      + ` | returned=${String(hit).padEnd(5)}`
      + ` | cooldown active: ${!hit ? 'YES ✔' : 'NO  ✖'}`
    );
  }
  console.log(SEP);
  console.log(`  ✔ All 3 cooldown posts returned false: ${cooldownHeld ? 'PASS' : 'FAIL'}\n`);

  // ── TEST 4: Blindspot Check ───────────────────────────────────────────────
  // Cooldown was set at _now=1_005_500, expires at 1_065_500.
  // Push 11 swarm posts DURING the cooldown at times that will still be
  // inside the 30 s window when the cooldown expires (cutoff at expiry = 1_035_500).
  const TRIGGER_T    = 1_005_500;              // when anomaly fired
  const COOLDOWN_END = TRIGGER_T + 60_000;     // 1_065_500
  const SILENT_BASE  = TRIGGER_T + 35_000;     // 1_040_500 — safely inside window at expiry

  console.log('TEST 4: Blindspot Check — silent state tracking during 60 s cooldown');
  console.log(SEP);
  console.log('  Phase A: push 11 swarm posts INSIDE the cooldown (state must still grow)');
  console.log(SEP);

  for (let i = 0; i < 11; i++) {
    _now = SILENT_BASE + i * 1_000;            // 1_040_500 … 1_050_500
    const hit = t2.processNewPost(SWARM[i]);
    console.log(
      `  silent ${String(i + 1).padStart(2)}: +${_now - TRIGGER_T}ms into CD`
      + ` | array.length=${t2.posts.length.toString().padStart(2)}`
      + ` | returned=${String(hit).padEnd(5)} (cooldown guard)`
    );
  }

  const arraySizeAfterSilent = t2.posts.length;
  console.log(SEP);
  console.log(`  ✔ Array grew to ${arraySizeAfterSilent} during cooldown (state never stopped): `
    + `${arraySizeAfterSilent === 11 ? 'PASS' : 'FAIL'}\n`);

  console.log('  Phase B: fire 1 post exactly 1 s after cooldown expires');
  console.log(SEP);

  _now = COOLDOWN_END + 1_000;                 // 1_066_500
  const t4hit = t2.processNewPost(SWARM[11]);
  console.log(
    `  post  1: _now=CD+1 s | array.length=${t2.posts.length.toString().padStart(2)}`
    + ` | anomaly=${t4hit}`
    + (t4hit ? '  ◀ ANOMALY — triggered on first post!' : '')
  );
  console.log(SEP);
  console.log(`  ✔ Triggered immediately on post #1 after cooldown: ${t4hit ? 'PASS' : 'FAIL'}`);
  console.log('\n' + HR);
}
