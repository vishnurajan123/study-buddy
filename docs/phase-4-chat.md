# Phase 4: ask your notes (walkthrough)

Phase 4 lets you ask questions and get answers that come only from your own documents, with every claim cited as [p.N]. This is RAG: retrieval-augmented generation. First *retrieve* the parts of your notes that answer the question, then let a language model *generate* an answer from those parts only.

It is built in five steps, each a separate commit (plan approved 2026-12-11):

1. **Vector search and source text**: find the chunks closest to a question; `GET /api/chunks/:id`; the evaluation script. *Done.*
2. **Streaming `/api/chat`**: answer from the top 5 chunks, streamed word by word, with the "not in your notes" gate, "Explain like I'm new" and the citation check.
3. **Ask page**: `/ask` in the Figma theme, with `useChat`, citation tags and the source panel.
4. **Better search**: keyword search, Reciprocal Rank Fusion, a local reranker, follow-up questions rewritten.
5. **Checkpoint**: hit rate@5 at least 80%, refusals for questions the notes do not answer, every citation opens the right text.

Decisions taken with the plan:

- Chat answers come from **Groq first** (Gemini, then OpenRouter, as fallbacks). Gemini's free tier took 5 to 70 s per call during Phase 3; the first word of an answer should appear within 3 s (NFR-4). Topics keep Gemini first: they run in the background.
- The evaluation set is built from **three Wikipedia articles** exported as PDF (real text, real page layout, CC BY-SA).
- Chats are not saved: the SRS data model has no chat tables, so a conversation lasts until the page reloads.


## Step 1: vector search and source text

### 1.1 What you get

- `SearchService.search(userId, question, { documentId?, limit? })` in `server/src/rag/`: the chunks of *your* documents closest in meaning to the question, closest first, each with its document title, pages and distance.
- `GET /api/chunks/:id`: the text of one chunk, its document and pages. This is what the source panel will show when you click a [p.N] tag (FR-10). Another user's chunk is a 404.
- `bun run eval` (in `server/`): asks 30 questions with known answers and reports how often the right page is in the top 5 (hit rate@5, NFR-2).

No UI yet: the chat page (step 3) is the first user of all this.

### 1.2 How vector search works

In Phase 3 every chunk got an embedding: 384 numbers that describe its meaning, computed by the local `bge-small-en-v1.5` model. Texts about the same thing get vectors that point in similar directions.

To search, the question goes through the same model and gets a vector too. "Closest" is measured by **cosine distance**: 0 when two vectors point the same way, 1 when they are unrelated. Postgres (pgvector) sorts the chunks by that distance and returns the first few:

```ts
const distance = cosineDistance(chunks.embedding, vector); // SQL: embedding <=> '[0.01, -0.2, ...]'
db.select(...).from(chunks).orderBy(asc(distance)).limit(20);
```

Two details:

- **The query prefix.** bge models were trained with an instruction in front of *questions* ("Represent this sentence for searching relevant passages: "), not in front of the passages. Leaving it out makes search noticeably worse. It is `QUERY_PREFIX` in `embedding.service.ts`.
- **Meaning, not words.** "Why can't heat flow from cold to hot by itself?" finds a chunk about the second law of thermodynamics even if it never says "cold to hot". The opposite weakness: exact terms, names and numbers ("Clausius", "ATP synthase") are matched only loosely. Step 4 adds keyword search for those.

### 1.3 Only your own chunks (NFR-9)

`chunks` has no `user_id` column; a chunk belongs to a document, and a document to a user. So the search joins `documents` and filters on `documents.user_id`. The same join protects `GET /api/chunks/:id`.

There is a catch with the HNSW index from Phase 3. The index answers "which vectors are nearest?" over **all** users' chunks, and the `WHERE user_id = ...` filter is applied to what it returns. By default it looks at about 40 candidates. If most of them belong to other users, you would get fewer than 20 results, or none, even though your own documents contain the answer.

pgvector 0.8 added **iterative index scans**: with `hnsw.iterative_scan = strict_order` the index keeps going until enough rows pass the filter. `SET LOCAL` changes the setting for one transaction only, which is why the search runs inside `db.transaction(...)`:

```ts
return this.db.transaction(async (tx) => {
  await tx.execute(sql`set local hnsw.iterative_scan = strict_order`);
  return tx.select(...)...;
});
```

With one user and a few hundred chunks Postgres may skip the index altogether (reading every row is faster at that size), and the result is the same. The setting matters once the table grows.

### 1.4 Measuring search: the evaluation script

"It seems to find good results" is an impression. NFR-2 asks for a number: the right page must be in the top 5 results for at least 80% of 30 test questions. That is **hit rate@5**.

`server/eval/`:

| File | What it is |
| --- | --- |
| `documents/*.pdf` | Entropy (31 pages), Photosynthesis (27), Cellular respiration (10), from Wikipedia, exported 2026-12-11. Kept in git: the questions point at their page numbers. |
| `questions.json` | 30 questions with the document and page that answer each, plus 8 the articles do not answer |
| `run.ts` | The script |

What `bun run eval` does:

1. Starts the app without HTTP (`NestFactory.createApplicationContext`), so it can call `SearchService` and `IngestionService` directly.
2. Makes sure the user `eval@studybuddy.local` exists (with a random password, so nobody can log in as it) and owns the three PDFs, processed. This happens once; afterwards they are reused. `bun run eval --reingest` processes them again, needed after a change to chunking or embeddings.
3. Asks the 30 questions and prints hit rate@5, hit rate@1, MRR and the misses.
4. Asks the 8 off-topic questions and prints how close their best result is. Step 2 uses this to set the "not in your notes" threshold.

**MRR** (mean reciprocal rank): a hit at rank 1 scores 1, at rank 2 scores 1/2, rank 3 scores 1/3, not found scores 0; then the average. It rewards putting the right chunk *first*, which matters because the model reads the top results in order.

The script sets `QUEUE_PREFIX=eval` before loading the app, so its queue worker and the dev server's never take each other's jobs, and processes the PDFs by calling `IngestionService.process` directly instead of queueing them.

### 1.5 Results: the vector-only baseline (2026-12-11)

```
hit rate@5: 83% (25/30)   hit rate@1: 57% (17/30)   MRR: 0.68
  Entropy: 10/12
  Photosynthesis: 10/10
  Cellular respiration: 5/8
```

Vector search alone just passes NFR-2 (80%). What the misses say:

- **Names and exact facts.** "What was discovered in Kidd Mine in Canada in 2019?" is not even in the top 20: a name and a year carry little *meaning* for an embedding model. Keyword search (step 4) finds exactly this kind of question.
- **Paraphrases far from the text.** "...the cell's energy currency..." (the text says ATP) was 6th; "How do you actually measure how much disorder a substance has in a lab?" was 7th.
- **Similar documents compete.** "Do plants release carbon dioxide themselves?" is answered in Cellular respiration, but Photosynthesis talks about plants and CO2 everywhere and wins.
- **The right chunk is often there but not first**: hit rate@1 is only 57%. A reranker (step 4) reads the question and each candidate together and re-orders them.

The distances also show that vector distance **cannot** decide "not in your notes" on its own:

```
Distance of the best result (lower = closer):
  answerable:   min 0.186  median 0.295  max 0.498
  not in notes: min 0.245  median 0.351  max 0.451
```

The two ranges overlap almost completely. "What does the zeroth law of thermodynamics say?" (not in the articles) has a closer best result (0.245) than half the answerable questions, because the Entropy article is full of thermodynamics. Any distance threshold would either refuse good questions or let bad ones through. Step 2 starts with a loose threshold that only stops clearly unrelated questions; the real gate is the reranker's score in step 4, which judges whether a passage *answers* the question, not just whether it is about the same subject.

**Found on the way: topics fail for long documents while Gemini is out.** Processing the eval PDFs, Gemini answered "Generate content requests per day limit exceeded on Free Tier ... limit: 20" (`gemini-flash-latest` is `gemini-3.8-flash` today, with 20 requests a day), Groq refused the 31-page prompt as too large for its tokens-per-minute limit (413), and OpenRouter's free model timed out twice. Entropy and Photosynthesis are ready without topics; search does not need them. Not fixed here (it is Phase 3 code); noted for later.

### 1.6 Try it yourself

1. `cd server`, then `bun run eval`. The first run processes the three PDFs (topics included, so it calls the language model three times).
2. Read the misses. For each, open `eval/questions.json` and the PDF: was the question fair? Was the right chunk close?
3. Write a question of your own into `questions.json` and run it again.
