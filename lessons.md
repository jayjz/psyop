# Self-Improvement Loop & Lessons Learned

### Lesson 1: The LSH Math Failure (String vs. Vector)
- **The Mistake**: Attempting to use `datasketch` (MinHash on character shingles) to cluster LLM-paraphrased text.
- **The Reality**: LLM swarms spin syntax to avoid exact overlap. String-based MinHash yields 0% similarity on heavily paraphrased text.
- **The Rule**: NEVER use string-matching LSH for semantic clustering. ALWAYS use Random Projection LSH (SimHash/Cosine LSH) applied directly to the high-dimensional embeddings produced by the Transformer model.

### Lesson 2: Agentic Loop Verification
- **The Mistake**: Outputting code and assuming it works without executing it.
- **The Rule**: If writing a Python PoC, use the bash tool to run it. If it throws a dimension mismatch or syntax error, fix it silently before returning the final result to the user.

### Lesson 3: The LSH Cosine/Hamming Threshold Reality
- **The Mistake**: Assuming a tight Hamming distance (<= 12 bits out of 128) would cluster paraphrased semantic embeddings.
- **The Reality**: Paraphrased text (Cosine similarity ~0.75-0.90) mathematically translates to a much wider Hamming distance (18-35 bits). 
- **The Rule**: When using Random Projection LSH on `all-MiniLM-L6-v2` embeddings, the optimal Hamming threshold for clustering semantic swarms while rejecting noise is **35 bits**. Do not attempt to use lower thresholds, or the clustering will fail to group the psyop narratives.

### Lesson 4: Extension Context Realities
- **The Mistake**: Running synchronous string comparisons on `MutationObserver` callbacks, assuming chronological DOM updates, and relying purely on time-based garbage collection.
- **The Reality**: The main thread will freeze, DOM elements load out-of-order, and OS-sleep states will break time-based pruning.
- **The Rule**: Offload to Web Workers, force sorted array insertions, normalize short-text Jaccard scores, and enforce hard array-length caps.

### Lesson 6: MV3 Observers & State
- **The Mistake**: Using naive `setTimeout` debouncing on `MutationObserver` callbacks in SPA feeds, and allowing concurrent `chrome.storage.session` read/writes without serialisation.
- **The Reality**: Debouncing discards mutations that arrive during the quiet window. Concurrent async handlers reading and writing the same storage key will race, causing the last write to clobber earlier state and silently drop posts.
- **The Rule**: Always batch DOM mutations into a `pendingNodes` array and flush via `setInterval` — never drop. Always serialise `chrome.storage.session` access through a global Promise-chain Mutex (`let current = Promise.resolve(); current = current.then(async () => { ... })`) to guarantee sequential read-modify-write cycles.

### Lesson 5: LLM CLI I/O Hallucinations
- **The Mistake**: Commanding the CLI agent to "silently read and write" to project markdown files to manage its own state.
- **The Reality**: The CLI lacks reliable persistent disk access for arbitrary files; it will hallucinate the reads and fail the writes, causing massive context drift.
- **The Rule**: State management (MEMORY.md, lessons.md) must be updated manually via bash commands outside the LLM prompt. Do not trust the agent to manage its own long-term memory disk writes.

### Lesson 7: Manifest V3 Observer Hardening
- **The Mistake**: Using a naive 500 ms debounce on a broad MutationObserver.
- **The Reality**: SPAs (X, Reddit) cause constant re-renders and mutation storms; debounce timers reset endlessly and mutations are dropped.
- **The Rule**: Always batch mutations into a pendingNodes array and flush with setInterval. Always stamp data-post-id and use a seen Set (first 80 chars) to survive React re-mounts. Always use a Promise-chain Mutex in the background for storage access.

### Lesson 8: Global State Leaks in Content Scripts
- **The Mistake**: Using global Sets/Counters without TTL or clear in long sessions.
- **The Reality**: Infinite feeds grow globals to 1000s, leak memory, slow perf.
- **The Rule**: Clear seen Set every 10 min or use WeakMap with TTL; throttle sendMessage to 100ms min.

### Lesson 10: Streaming vs. Batch RP-LSH
- **The Mistake**: Directly porting the batch PoC's pairwise Hamming matrix computation to the server without adapting for the streaming context.
- **The Reality**: The PoC loads N vectors at once and computes an N×N matrix in a single pass. The server receives vectors one at a time, continuously. Re-computing an N×N matrix on every request is O(N²) and will stall under realistic scroll-feed load.
- **The Rule**: On the server, maintain a rolling `deque` keyed by client timestamp (30s TTL). On each new vector, compute ONE row of Hamming comparisons against the window — O(N), where N ≤ ~100 at realistic scroll speeds. Count matches; if ≥ VELOCITY_THRESHOLD, fire the alert. Append AFTER counting to avoid self-matching. This keeps the hot path O(N) per request, not O(N²).

### Lesson 9: WebGPU Gatekeeping
- **The Mistake**: Initialising heavy ONNX pipelines (`all-MiniLM-L6-v2`) on extension boot or on every incoming post message.
- **The Reality**: A 384-dim embedding model loaded eagerly will consume hundreds of MB of GPU VRAM on every page load and OOM-crash the browser on infinite-scroll feeds.
- **The Rule**: NEVER load the ONNX pipeline at boot. Use a lightweight, synchronous tripwire (e.g., `AnomalyTripper.processNewPost()`) as the sole gatekeeper. Only call `pipeline()` when `isAnomaly === true`. Cache the singleton in `let _extractor = null` so it is initialised exactly once per service-worker lifetime.
