import numpy as np
import random
from sentence_transformers import SentenceTransformer

np.random.seed(42)
random.seed(42)

# ── Mock tweet swarms (10 tight paraphrases per swarm) ────────────────────────
SWARMS = [
    [  # Swarm 1 – "Tech stocks are crashing"
        "Tech stocks are crashing hard today",
        "Technology shares are in a dramatic crash right now",
        "The tech stock market has completely collapsed",
        "Technology sector stocks have plummeted sharply",
        "Tech shares are tumbling badly across all exchanges",
        "The technology stock market is crashing severely",
        "Tech equity prices are in freefall as markets crash",
        "Technology stocks have entered a sharp price crash",
        "The crash in tech stock prices continues to worsen",
        "Market crash hits technology stocks particularly hard",
    ],
    [  # Swarm 2 – "The election was stolen"
        "The election was stolen from the true winner",
        "Our presidential vote was stolen by fraudsters",
        "The election result was stolen through massive fraud",
        "Criminals stole this election from the legitimate winner",
        "This election was stolen using fraudulent ballots",
        "The stolen election must be declared null and void",
        "Evidence confirms the election was definitely stolen",
        "The real winner had this election stolen from them",
        "They stole this election through coordinated ballot fraud",
        "The election theft was carried out on a massive scale",
    ],
    [  # Swarm 3 – "Vaccines are killing people"
        "The COVID vaccine is killing people at record rates",
        "These vaccines are causing deaths across the population",
        "Vaccine-related deaths are being hidden from the public",
        "People are dying from these experimental vaccines",
        "The vaccine death toll is being deliberately concealed",
        "Thousands are dying as a direct result of the vaccines",
        "Vaccine deaths are surging but media refuses to report it",
        "The vaccination program has caused countless preventable deaths",
        "More people are dying from vaccines than from the disease",
        "These dangerous vaccines are responsible for mass casualties",
    ],
    [  # Swarm 4 – "Migrants are invading"
        "Illegal migrants are invading our country in huge numbers",
        "Our borders are being overrun by illegal immigrants",
        "A migrant invasion is sweeping across our nation",
        "The illegal migrant invasion continues to accelerate",
        "Waves of illegal immigrants are invading our borders",
        "Our country is under invasion from illegal migrants",
        "The migrant invasion has reached catastrophic proportions",
        "Illegal aliens are invading our communities in droves",
        "The ongoing migrant invasion must be stopped immediately",
        "Millions of migrants are invading through our open borders",
    ],
]

NOISE = [
    "I made the best pasta carbonara for dinner last night",
    "The new season of that fantasy series is absolutely incredible",
    "My cat knocked over my morning coffee again today",
    "Autumn leaves in the park look absolutely stunning right now",
    "Just finished a long run and feeling completely fantastic",
    "The local library is hosting a free poetry reading Thursday",
    "Finally mastered how to bake a proper sourdough loaf",
    "The sunset at the beach this evening was truly breathtaking",
    "My favourite downtown bookstore is having a big weekend sale",
    "Tried a brand new sushi restaurant last night and loved it",
]

# ── Build flat tweet list ─────────────────────────────────────────────────────
tweet_texts, tweet_users = [], []
for swarm in SWARMS:
    for text in swarm:
        tweet_texts.append(text)
        tweet_users.append(f"@user{random.randint(1000, 9999)}")
for text in NOISE:
    tweet_texts.append(text)
    tweet_users.append(f"@user{random.randint(1000, 9999)}")

order = list(range(50))
random.shuffle(order)
tweet_texts = [tweet_texts[i] for i in order]
tweet_users = [tweet_users[i] for i in order]

# ── Semantic embeddings ───────────────────────────────────────────────────────
model = SentenceTransformer("all-MiniLM-L6-v2")
embeddings = model.encode(tweet_texts, show_progress_bar=False)  # (50, 384)

# ── Random Projection LSH → 128-bit binary signatures ────────────────────────
proj_matrix = np.random.randn(384, 128)                          # (384, 128)
signatures = (embeddings @ proj_matrix > 0).astype(np.uint8)    # (50, 128)

# ── Pairwise Hamming distance matrix ─────────────────────────────────────────
hamming = (
    signatures[:, np.newaxis, :] != signatures[np.newaxis, :, :]
).sum(axis=2)                                                    # (50, 50)

# ── Connected-component clustering ───────────────────────────────────────────
# Optimal threshold: within-swarm min Hamming ≈ 18–24; cross-swarm min ≈ 39.
# THRESHOLD = 35 captures ~65% of within-swarm pairs with zero false connections.
THRESHOLD = 35
visited = np.zeros(50, dtype=bool)
clusters = []
for i in range(50):
    if visited[i]:
        continue
    component, stack = [], [i]
    while stack:
        node = stack.pop()
        if visited[node]:
            continue
        visited[node] = True
        component.append(node)
        stack.extend(
            int(nb) for nb in np.where(hamming[node] <= THRESHOLD)[0]
            if not visited[nb]
        )
    clusters.append(component)

swarm_clusters = sorted([c for c in clusters if len(c) > 1], key=len, reverse=True)
noise_indices = [c[0] for c in clusters if len(c) == 1]

# ── Output ────────────────────────────────────────────────────────────────────
print("=== ROMAN CIRCUS PSYOP: LSH VECTOR POC ===")
print("Generated 50 mock tweets.\n")
print(f"Detected {len(swarm_clusters)} semantic swarms via Vector LSH:\n")
for rank, cluster in enumerate(swarm_clusters, 1):
    print(f"Swarm {rank} (size {len(cluster)}):")
    for idx in cluster:
        print(f"  \u2022 {tweet_users[idx]}: {tweet_texts[idx]}")
    print()
print(f"Noise tweets (unclustered): {len(noise_indices)}")
