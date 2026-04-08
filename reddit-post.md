# Reddit

**Title:** RAG retrieval keeps failing on docs site — ended up manually categorizing pages. Over-engineering or reasonable?

Building RAG over a ~150 page docs site. Tried vector search, BM25, hybrid ensemble, and cross-encoder reranker — all 4 failed on the same queries. Swapped embedding models too (sentence-transformers vs OpenAI). Same results.

After debugging, found the problem wasn't the retrieval strategy — it was the content:
- HTML extractor was pulling nav bars and footers into chunks
- API reference pages produced near-empty chunks (just page titles)
- Changelog entries matched keywords and stole retrieval slots from real docs
- Same pages crawled multiple times = duplicates

Fixed all that. But one problem remained: the site organizes pages into categories ("Acquire", "Manage", "Deliver") that only exist as nav labels on the homepage — never in the actual page content. So "What is Acquire?" has zero matching chunks.

My current fix: manually map each URL to its category and prepend it to page content before chunking:

```python
doc.page_content = f"[Category: {category}]\n\n{doc.page_content}"
```

It works, but feels like I'm engineering around the problem. ~50 entry mapping dict to maintain.

Is this a known pattern? Or is there a better approach — query rewriting, HyDE, parent-child retrieval, auto-extracting taxonomy from site nav?

---

# LinkedIn

Building a RAG pipeline over a documentation site. Tried 4 different retrieval strategies — vector, BM25, hybrid, cross-encoder reranker. All failed on the same queries.

The problem wasn't the retrieval strategy. It was the content itself.

After debugging: nav bar text in chunks, near-empty API reference pages, changelog entries stealing retrieval slots, duplicate pages. Fixed those.

But one gap remained — the site's taxonomy ("Acquire", "Manage", "Deliver") only exists in navigation, never in page content. No chunk contains the word "Acquire" even though 15+ pages belong to that category.

My solution: prepend `[Category: Acquire]` to page content before chunking. The category becomes part of the embedding and keyword index. Right chunks surface for the right queries.

It works. But it's a manual mapping (~50 entries) that needs maintenance.

Curious if others have hit this "organizational context gap" in documentation RAG — and how you solved it. Query rewriting? HyDE? Parent-child retrieval? Auto-extracting taxonomy from HTML nav?

#RAG #LLM #NLP #InformationRetrieval #AI
