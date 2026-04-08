# OTT Crash Course - RAG System

A production-grade RAG (Retrieval Augmented Generation) system for learning OTT (Over-The-Top) platform concepts.

## Document Loaders

| Loader | Source | File | Count |
|---|---|---|---|
| `RecursiveUrlLoader` | Web pages, docs, blogs, specs | `assets/web_urls.txt` | 29 |
| `GithubFileLoader` | GitHub repositories | `assets/github_repos.txt` | 3 |
| `PyPDFLoader` | Local PDF documents | `assets/pdf_files.txt` | 5 |

## Langfuse Prompt Management

The Langfuse dashboard is the **single source of truth** for all prompts. The app fetches prompts at runtime via `prompts.py` — no local YAML files are read by the application.

### Required Prompts

Create these 6 text prompts in the Langfuse UI (`Prompts → New Prompt`), each with the label **`production`**:

| Prompt Name | Variables | Description |
|---|---|---|
| `system-v1` | — | System message with citation rules |
| `decline-v1` | — | Decline message for unverifiable responses |
| `query-v1` | `{{context}}`, `{{question}}` | Query template combining context + question |
| `chunk-v1` | `{{index}}`, `{{source}}`, `{{content}}` | Template for formatting each retrieved chunk |
| `judge-system-v1` | — | Faithfulness judge system instructions |
| `judge-user-v1` | `{{chunks_text}}`, `{{llm_response}}`, `{{user_query}}` | Judge evaluation template |

### Pushing Local YAML Prompts to Langfuse

If you have prompts in local YAML files (`prompts/v1/*.yaml`) and want to seed them into Langfuse, use this snippet:

```python
import yaml
from langfuse import get_client

langfuse = get_client()

def push_prompt(name: str, prompt_text: str, description: str = ""):
    """Push a single prompt to Langfuse with the 'production' label."""
    langfuse.create_prompt(
        name=name,
        type="text",
        prompt=prompt_text,
        labels=["production"],
        config={"description": description},
    )
    print(f"Pushed: {name}")

# ── Load and push system prompts ──
with open("prompts/v1/system.yaml") as f:
    system = yaml.safe_load(f)

push_prompt("system-v1", system["system_message"], system.get("description", ""))
push_prompt("decline-v1", system["decline_message"], "Decline message for unverifiable responses")

# ── Load and push query prompts ──
# Convert Python {var} → Langfuse {{var}} syntax
with open("prompts/v1/query.yaml") as f:
    query = yaml.safe_load(f)

query_tpl = query["query_template"].replace("{context}", "{{context}}").replace("{question}", "{{question}}")
push_prompt("query-v1", query_tpl, query.get("description", ""))

chunk_tpl = query["chunk_template"].replace("{index}", "{{index}}").replace("{source}", "{{source}}").replace("{content}", "{{content}}")
push_prompt("chunk-v1", chunk_tpl, "Template for formatting each retrieved chunk")

# ── Load and push judge prompts ──
with open("prompts/v1/judge.yaml") as f:
    judge = yaml.safe_load(f)

push_prompt("judge-system-v1", judge["judge_system_message"], judge.get("description", ""))

judge_user_tpl = judge["judge_user_template"].replace("{chunks_text}", "{{chunks_text}}").replace("{llm_response}", "{{llm_response}}").replace("{user_query}", "{{user_query}}")
push_prompt("judge-user-v1", judge_user_tpl, "User template for faithfulness judge")
```

> **Note:** This is a one-time bootstrap. After pushing, manage all prompts directly in the [Langfuse dashboard](https://cloud.langfuse.com).




1. url -> Training Node (store in Vector DB) -> Success
    a. load_documents
    b. pre-process documents (filter, dedup, categorize)
    c. split_documents_to_chunks
    d. Store in Vector store
        d1. embed chunks
        d2. store in db
    e. construct a client called retriever (hybrid + reranking)

2. Ask question -> ChatBot -> Reply wth citations
    a. Layer 1 (LLM original output): 
        1. retrive chunks using 1d (retriever)
        2. pre-process 2.a1 (attach Souce with each chunk)
        3. construct System and Human messages
        4. invoke LLM with messages and get response
        5. post-process chat response (Citation enforcement)
            - self-decline check (did LLM decline + has no citations)
            - No citations check (decline if zero [N] references)
            - Out-of-bounds check (exclude invalid indices, keep valid)
            - word-overlap check (do citated chunks actually match the response?)
            - if declined STOP dont run next step 

    b. Layer 2 (LLM with Structured Output of Judgemnet): 
        1. construct System and Human Messages for judging only if Layer 1 passed
        2. go to 2.a4 to invoke LLM with messages and get response for judging Layer1's response
        3. Parse response to json (apply multiple rules)
        (try pointing each rule's success and failure with some output enum string, based on that use the retry logic of Rule 1)
            - Rule 1: Layer 1's response sholdn't be truncated
                - If truncated repeat 2 ( TODO: try caching output at this point so that it helps reduce in token generation. Also implement retry threshold )
            - Rule 2: Strip leading and trailing spaces
            - Rule 3: remove leading and trailing markdown fences (```....```)
            - Extract JSON between first '{' and last '}'
        4. Based on 2.b3 response decide the output (TODO: This may be need to implement)
            - if unfaithful -> decline with judge's reason
            - if faithful -> pass throgh with faithfulness score

        

## Document Pre-processing Pipeline (Step 1b)

Before chunking, documents go through 3 stages: **filter → dedup → categorize**.

### Stage 1: Filter junk pages

Remove pages that are not real content — phone number links, email protection pages, login redirects, and near-empty pages.

```python
JUNK_PATTERNS = ["+1", "cdn-cgi", "login?", "email-protection"]

def filter_docs(docs):
    filtered = []
    for d in docs:
        src = d.metadata.get("source", "")
        if any(j in src for j in JUNK_PATTERNS):
            continue
        if len(d.page_content.strip()) < 200:
            continue
        filtered.append(d)
    return filtered
```

### Stage 2: Deduplicate by URL

The same page can be crawled multiple times from different starting URLs. Keep only the first occurrence.

```python
def dedup_docs(docs):
    seen = set()
    unique = []
    for d in docs:
        url = d.metadata.get("source", "")
        if url not in seen:
            seen.add(url)
            unique.append(d)
    return unique
```

### Stage 3: Page-level categorization

**Problem:** The docs site organizes pages into categories (Acquire, Manage, Deliver, etc.) but these category names only exist as navigation labels on the homepage — they never appear in the actual page content. This means queries like "What is Acquire?" have zero matching chunks because no page contains the word "Acquire."

**Solution:** Map each page URL to its category and prepend the category label to the page content before chunking. This makes the category part of the embedding and keyword index, so the retriever naturally connects category-level queries to the right pages.

```python
CATEGORY_MAP = {
    # Acquire (content ingestion)
    "encoding-profiles": "Acquire", "captions-and-subtitles": "Acquire",
    "vod": "Acquire", "on-prem-slicer": "Acquire",
    "cloud-slicer-live": "Acquire", "cloud-slicer-live-1": "Acquire",
    "smartplay-ingest": "Acquire", "smartplay-ingest-vod": "Acquire",
    "smartplay-ingest-live": "Acquire", "add-vod-content": "Acquire",
    "live": "Acquire", "slicer-configuration-settings": "Acquire",
    "liveslicerconf": "Acquire", "reprocessing": "Acquire",
    "audio-tracks": "Acquire", "udp-buffer-tuning": "Acquire",
    "automate-via-slicebot": "Acquire", "scte-plugins": "Acquire",
    # Manage (asset & channel management)
    "assets": "Manage", "assets-2": "Manage", "channels": "Manage",
    "channels-1": "Manage", "live-events": "Manage",
    "content-management": "Manage", "clipping": "Manage",
    "asset-preview": "Manage", "mp4-export": "Manage",
    "virtual-linear-playlists-and-smartstart": "Manage",
    "events": "Manage", "channel-preview": "Manage",
    # Monetize (ads & syndication)
    "ads": "Monetize", "ads-1": "Monetize", "syndication": "Monetize",
    "syndication-2": "Monetize", "syndication-targets": "Monetize",
    "syndication-jobs": "Monetize", "syndication-notifications": "Monetize",
    "freewheel": "Monetize", "google-ad-manager": "Monetize",
    "universal-ad-configuration": "Monetize",
    # Deliver (playback & player)
    "playback-urls": "Deliver", "media-player": "Deliver",
    "multi-cdn-settings": "Deliver", "sign-playback-url": "Deliver",
    "customize-playback-via-parameters": "Deliver",
    "embed-media-player-tutorial": "Deliver",
    "lvp-player": "Deliver", "uplynk-player": "Deliver",
    # Analyze (reports & monitoring)
    "reports": "Analyze", "log-file-delivery": "Analyze",
    "ad-log-file-delivery": "Analyze", "ad-debug": "Analyze",
    "live-viewers": "Analyze", "health-monitoring": "Analyze",
    "health-notifications-via-amazon-sns": "Analyze",
    "usage": "Analyze", "billing": "Analyze",
    # Content Protection (DRM & geo)
    "drm": "Content Protection", "content-protection": "Content Protection",
    "apple-fairplay-drm": "Content Protection",
    "google-widevine-and-microsoft-playready-drm": "Content Protection",
    "studio-digital-rights-management": "Content Protection",
    "policy-configuration": "Content Protection",
    "geoblocking": "Content Protection", "blackout": "Content Protection",
    "conditional-and-reverse-blackout": "Content Protection",
    "boundaries": "Content Protection",
    "uplynk-tls-ca-root-trust-requirements": "Content Protection",
    # Welcome
    "glossary": "Welcome", "support": "Welcome",
    "account-management": "Welcome",
}

def get_category(source_url):
    """Resolve category from URL. Pattern-match first, then slug lookup."""
    if "/changelog" in source_url:
        return "Changelog"
    if "/reference/" in source_url or source_url.endswith("/reference"):
        return "API Reference"
    if "/recipes" in source_url:
        return "Recipes"
    slug = source_url.rstrip("/").split("/")[-1]
    return CATEGORY_MAP.get(slug, "General")

def categorize_docs(docs):
    """Prepend category to page content and add to metadata."""
    for d in docs:
        category = get_category(d.metadata.get("source", ""))
        d.metadata["category"] = category
        d.page_content = f"[Category: {category}]\n\n{d.page_content}"
    return docs
```

### Apply in pipeline (in main)

```python
docs = load_documents()
docs = filter_docs(docs)        # Stage 1: remove junk
docs = dedup_docs(docs)         # Stage 2: remove duplicates
docs = categorize_docs(docs)    # Stage 3: tag with category
chunks = split_docs_to_chunks(docs)  # Chunk AFTER categorization
```

### Why this works

| Query | Without categorization | With categorization |
|---|---|---|
| "What is Acquire?" | Gets changelog + slicer config chunks (no match) | Gets `[Category: Acquire]` chunks (semantic match) |
| "Is the lipsync bug fixed?" | Gets slicer docs (wrong context) | Gets `[Category: Changelog]` chunks (keyword match) |
| "How does DRM work?" | Gets random chunks | Gets `[Category: Content Protection]` chunks |

### Notes

- **First chunk per page** gets the `[Category: ...]` prefix. Middle/later chunks may not (depends on text splitter). The category is always in metadata.
- **New pages** that aren't in `CATEGORY_MAP` fall back to `"General"`. Periodically check for General-tagged chunks and update the map.
- **Don't filter out changelogs** — they're valid content for bug-fix queries. Categorization separates them from unrelated results without removing them.


