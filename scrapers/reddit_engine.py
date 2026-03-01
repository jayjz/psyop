"""
scrapers/reddit_engine.py — Phase 2D: Hybrid Scraper Engine

Stealth-scrapes the newest 25 posts from r/WallStreetBets via Camoufox,
generates 384-dim L2-normalised embeddings, and POSTs each to the
RomanCircusPsyop Fusion Server at http://127.0.0.1:8000/api/fusion.
"""

import time
import zlib

import requests
from sentence_transformers import SentenceTransformer
from camoufox.sync_api import Camoufox

# ── Constants ─────────────────────────────────────────────────────────────────
SUBREDDIT  = "wallstreetbets"
POST_LIMIT = 25
FUSION_URL = "http://127.0.0.1:8000/api/fusion"
MODEL_NAME = "all-MiniLM-L6-v2"
MIN_TEXT   = 20      # matches content_script.js floor — skip near-empty posts
RATE_DELAY = 0.15    # seconds between POSTs — ~6 req/s ceiling

# ── ID conversion ─────────────────────────────────────────────────────────────
def reddit_id_to_int(reddit_id: str) -> int:
    """Convert a Reddit name string (e.g. 't3_1abc2d3') to a deterministic uint32.

    FusionPayload.postId is typed `int`; Reddit IDs are strings. Passing the
    raw string raises a Pydantic 422 ValidationError on the server.

    The 't3_' prefix is included in the hash to avoid namespace collisions with
    other Reddit entity types (t1_=comment, t5_=subreddit).
    Python 3 guarantees zlib.crc32 returns [0, 2**32-1]; the 0xFFFFFFFF mask
    is defensive best-practice.
    """
    return zlib.crc32(reddit_id.encode("utf-8")) & 0xFFFFFFFF


# ── Scraper ───────────────────────────────────────────────────────────────────
def scrape_wsb_posts(page) -> list:
    """Fetch the newest POST_LIMIT posts from r/wallstreetbets via Reddit JSON API.

    CRITICAL: Uses Playwright's native response.json() — NOT page.evaluate().
    Firefox renders .json URLs through an interactive JSON viewer UI; reading
    document.body.innerText returns the viewer's DOM text (labels, expand
    buttons, etc.), NOT the raw JSON payload. response.json() bypasses the
    renderer entirely, parsing the raw HTTP response body directly.
    """
    url = f"https://www.reddit.com/r/{SUBREDDIT}/new.json?limit={POST_LIMIT}"
    print(f"[reddit_engine] Fetching {url}")

    response = page.goto(url, wait_until="domcontentloaded", timeout=30_000)

    if response is None or not response.ok:
        status = response.status if response else "no response"
        raise RuntimeError(
            f"Reddit returned HTTP {status} — possible Cloudflare block or rate limit."
        )

    data     = response.json()
    children = data.get("data", {}).get("children", [])[:POST_LIMIT]

    if not children:
        raise RuntimeError(
            "Reddit JSON returned 0 posts — possible auth wall or API change."
        )

    posts = []
    for child in children:
        p     = child.get("data", {})
        name  = p.get("name", "")            # e.g. "t3_1abc2d3"
        title = p.get("title", "").strip()
        body  = p.get("selftext", "").strip()

        # Reddit sets selftext to "[removed]" or "[deleted]" for purged posts
        if body in ("[removed]", "[deleted]"):
            body = ""

        text = f"{title} {body}".strip()

        if name and len(text) >= MIN_TEXT:
            posts.append({"id": name, "text": text})

    print(
        f"[reddit_engine] Scraped {len(posts)} qualifying posts "
        f"(>= {MIN_TEXT} chars) from {len(children)} fetched."
    )
    return posts


# ── Embed & POST ──────────────────────────────────────────────────────────────
def embed_and_post(posts: list, model: SentenceTransformer) -> None:
    """Generate L2-normalised embeddings and POST each payload to the fusion server."""
    total = len(posts)
    for i, post in enumerate(posts):
        text    = post["text"]
        post_id = post["id"]

        # normalize_embeddings=True guarantees L2 norm = 1.0 (float precision
        # yields 0.9999... to 1.0001). Server validator requires [0.98, 1.02] —
        # always satisfied; no manual re-normalisation needed.
        embedding = model.encode(text, normalize_embeddings=True).tolist()

        payload = {
            "postId"   : reddit_id_to_int(post_id),
            "text"     : text,
            "ts"       : int(time.time() * 1000),
            "embedding": embedding,
        }

        try:
            resp   = requests.post(FUSION_URL, json=payload, timeout=10)
            result = resp.json().get("status", "?")
            print(
                f"[reddit_engine] [{i + 1:02d}/{total}] "
                f"id={post_id} → postId={payload['postId']} "
                f"| HTTP {resp.status_code} | {result}"
            )
        except requests.exceptions.ConnectionError:
            print(
                f"[reddit_engine] [{i + 1:02d}/{total}] WARN: Fusion server "
                f"unreachable at {FUSION_URL} — is fusion_server.py running?"
            )

        time.sleep(RATE_DELAY)


# ── Main ──────────────────────────────────────────────────────────────────────
def main() -> None:
    # Load the embedding model BEFORE opening the Camoufox browser context.
    # First run downloads ~90 MB from HuggingFace. Holding a stealth browser
    # session open during a slow download risks an idle Cloudflare timeout and
    # wastes the fingerprint budget.
    print(f"[reddit_engine] Loading sentence-transformer '{MODEL_NAME}'...")
    model = SentenceTransformer(MODEL_NAME)
    print("[reddit_engine] Model ready. Starting daemon loop...")

    while True:
        try:
            with Camoufox(headless=True) as browser:
                page  = browser.new_page()
                posts = scrape_wsb_posts(page)
            # Browser context closes here — ONNX work happens entirely outside it.

            if not posts:
                print("[reddit_engine] No qualifying posts scraped. Sleeping 60s...")
            else:
                print(f"[reddit_engine] Embedding {len(posts)} posts and posting to fusion server...")
                embed_and_post(posts, model)
                print("[reddit_engine] Cycle complete. Sleeping 60s...")

            time.sleep(60)
        except Exception as e:
            print(f"[reddit_engine] ERROR: {e}")
            time.sleep(30)


if __name__ == "__main__":
    main()
