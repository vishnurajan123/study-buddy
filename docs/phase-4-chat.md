# Phase 4: ask your notes (walkthrough)

Phase 4 lets you ask questions and get answers that come only from your own documents, with every claim cited as [p.N]. This is RAG: retrieval-augmented generation. First *retrieve* the parts of your notes that answer the question, then let a language model *generate* an answer from those parts only.

It is built in five steps, each a separate commit (plan approved 2026-12-11):

1. **Vector search and source text**: find the chunks closest to a question; `GET /api/chunks/:id`; the evaluation script. *Done.*
2. **Streaming `/api/chat`**: answer from the top 5 chunks, streamed word by word, with the "not in your notes" gate, "Explain like I'm new" and the citation check. *Done.*
3. **Ask page**: `/ask` in the Figma theme, with `useChat`, citation tags and the source panel. *Done.*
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


## Step 2: streaming `POST /api/chat`

### 2.1 What you get

`POST /api/chat` (behind the login) answers a question from your notes, word by word. No page uses it yet; step 3 builds the chat page on it.

| Body field | What it is |
| --- | --- |
| `messages` | The conversation, in the shape `useChat()` sends it. The server reads the text of the last message, which must be the user's question (up to 2,000 characters) |
| `documentId` | Optional: search only this document |
| `explainLikeNew` | Optional: simpler answer with an analogy (FR-13) |

The answer is a stream of small JSON events (2.3). Besides the text, it carries:

- `data-sources`: the excerpts the answer was written from (chunk id, document title, pages). The chat page turns each [p.N] tag into a link to these; clicking one loads the text with `GET /api/chunks/:id` (step 1).
- `data-not-in-notes`: sent *instead* of an answer when the notes do not cover the question, with up to 3 topics they do cover, as suggestions.

The code: `server/src/rag/chat.controller.ts` (the route), `chat.service.ts` (retrieve, gate, generate, check), `prompt.ts` (the prompt, pure functions with unit tests).

### 2.2 Retrieve, then generate

```
question
  -> SearchService.search: the 20 closest chunks of your documents (step 1)
  -> gate: closest one too far away?  -> "not in your notes", no model call
  -> top 5 chunks -> prompt -> model "chat" (Groq, then Gemini, then OpenRouter)
  -> stream to the browser
  -> when done: check the citations, log timings
```

**The prompt** has two parts:

- The *system prompt* (`CHAT_INSTRUCTIONS`): the rules. Answer only from the CONTEXT, cite every claim as [p.N], reply exactly "Your notes don't cover this." when the CONTEXT does not contain the answer, plain text.
- The *user message* (`chatPrompt`): the five excerpts, each tagged with its document and pages, then the question, then the answer style:

```
CONTEXT
[Source 1] Cellular respiration, p.6
...text of the chunk...

[Source 2] Cellular respiration, p.2-3
...

QUESTION
How do newborn babies turn their fuel into heat instead of ATP?

ANSWER STYLE
Clear and complete, but no longer than the question needs.
```

The page numbers the model cites come from these tags. That is why every chunk kept its `page_start`/`page_end` in Phase 3.

**"Explain like I'm new"** (FR-13) only changes the ANSWER STYLE line. It first lived in the system prompt, and the model ignored it: the answer was as technical as before. Moved after the question, the next answer explained the terms and compared the cell to a factory. Models pay most attention to the end of the prompt.

### 2.3 Streaming over HTTP

A normal response arrives in one piece. A streamed one is sent in pieces while it is still being written. The format here is **server-sent events** (SSE): a response with `Content-Type: text/event-stream` whose body is a series of `data: ...` lines, each followed by a blank line:

```
data: {"type":"start"}

data: {"type":"data-sources","data":[{"id":"...","documentTitle":"Cellular respiration","pageStart":6,"pageEnd":6}]}

data: {"type":"text-delta","id":"txt-0","delta":"Newborn babies"}

data: {"type":"text-delta","id":"txt-0","delta":" and hibernating"}

...
data: {"type":"finish","finishReason":"stop"}

data: [DONE]
```

This is the AI SDK's "UI message stream". `useChat()` in the browser (step 3) reads it and builds the message as it arrives. In RN terms: like reading a WebSocket and appending to state, but over one ordinary HTTP request, and the hook does the bookkeeping.

In NestJS 12 a handler can return a web-standard `Response` whose body is a `ReadableStream`; Nest sends each piece as it is produced. `createUIMessageStreamResponse({ stream })` (from `ai`) builds that Response.

**Failing before the first word.** Once the first byte of a 200 response is sent, the status can no longer change. So `ChatService` waits for the first chunk *before* answering the request. `@nestjs/ai` holds back its stream until the model produces content; if a provider fails before that (quota, timeout) it tries the next one. If they all fail, nothing has been sent yet, and the request ends with a normal 503 JSON error that the page can show.

**Reasoning is dropped.** Groq's `gpt-oss` "reasons" before answering and streams that as `reasoning-*` chunks. They are not the answer and not grounded in the notes, so the server skips them. `reasoningEffort: 'low'` (in `llm.models.ts`) keeps the reasoning short, which is time before the first word.

### 2.4 The bug: Next.js held the stream back

The first measurement through the website (`:3000`, which forwards `/api/*` to NestJS in `proxy.ts`) looked fine at first glance, but every answer arrived in **one** network read: first byte and last byte at the same moment. Directly on `:3001` the same answer came in 558 pieces.

Narrowing it down: through the proxy *without* `Accept-Encoding: gzip` it streamed; *with* it (what browsers send) it did not. Next's server compresses responses with gzip, and gzip collects data until it has enough to compress, which for a short answer is the whole answer.

The fix is one header on the stream: `Cache-Control: no-cache, no-transform`. `no-transform` tells everything between the API and the browser not to change the response, and compression middleware respects it. After the fix: about 500 network reads through the proxy, gzip or not. (Turning compression off for the whole site, `compress: false`, would also work, but would make every page bigger.)

### 2.5 The gate and the citation check

**Gate (FR-11).** Step 1's evaluation showed that vector distance cannot separate questions the notes answer from those they do not (the ranges overlap). So the gate is loose: only when even the closest excerpt is more than 0.55 away (cosine distance) does the server answer "not in your notes" without calling the model. That catches "What is the best recipe for chocolate cake?" (0.572), not "What does the zeroth law of thermodynamics say?" (0.245, because the notes are full of thermodynamics). For those, the prompt tells the model to reply exactly "Your notes don't cover this.", and it did. Step 4 replaces the distance with the reranker's score.

The suggestions sent with "not in your notes" are the topics of the closest excerpts. For an unrelated question the closest text was often the reference list, so topics named like "References" or "External links" are skipped (`isReferenceTopic`).

**Citation check (NFR-3).** When an answer is finished, the server reads its [p.N] tags with `parseCitations` (in `core`, so the chat page reads them the same way) and logs a warning for:

- a cited page that none of the five excerpts covers (`unsupportedPages`): the model cited something it was not given;
- an answer that cites nothing (other than the "not in your notes" sentence).

`gpt-oss` sometimes writes its tags with CJK brackets, `【p.7】`, out of habit; the parser accepts both kinds.

### 2.6 Measured (2026-12-11, through the website's proxy)

Cellular respiration PDF, model `openai/gpt-oss-120b` on Groq:

| Question | First word | Done | Cites |
| --- | --- | --- | --- |
| What does the word glycolysis literally mean? | 0.6 s | 0.6 s | p.2-3 |
| How do newborn babies ... turn their fuel into heat instead of ATP? | 0.6 s | 0.8 s | p.6 |
| How many ATP does one glucose give? (explain like new) | 0.8 s | 1.1 s | p.7, p.5-6 |
| What does the zeroth law of thermodynamics say? | 0.7 s | 0.7 s | "Your notes don't cover this." |
| What is the best recipe for chocolate cake? | 0.04 s | | gate: no model call |

NFR-4 (first word within 3 s) holds with Groq. Each answer uses about 2,600 tokens of input (five excerpts), and Groq's free tier allows 8,000 tokens a minute: about three questions a minute. A fourth within the minute gets a 429 and falls back to the next model: Gemini (20 requests a day, used up during testing) and then OpenRouter's free router, which answered in about 10 s.

### 2.7 Try it yourself

With a token from `/api/auth/login` (and a ready document):

```bash
curl -N http://localhost:3001/api/chat \
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","parts":[{"type":"text","text":"What is glycolysis?"}]}]}'
```

`-N` turns off curl's own buffering, so you see the events arrive one by one. Then try `"explainLikeNew": true`, a question your notes do not cover, and watch the API terminal for the `Answer from ...` log line.

## Step 3: the Ask page `/ask`

### 3.1 What you get

- **Ask your notes** in the sidebar opens `/ask` (Figma "02 Ask your notes").
- Header: the document picker ("All documents (3)" or one document) and the **Explain like I'm new** switch (FR-13). Both are sent with each question.
- Type a question, press Enter (Shift+Enter for a new line). Your question appears at once as a dark bubble; the answer streams in word by word. While it streams, Send turns into Stop.
- Every [p.N] in an answer is a **yellow page tag** (FR-10). Click it: the **Source** panel opens on the right with the document, the page range, and the exact text of that excerpt. Tabs switch between the excerpts the answer cites. Escape or the X closes it. On a phone the panel covers the screen.
- A question your notes do not cover gets the grey **That isn't in your notes** card (FR-11) with topic pills from your notes; a pill asks about that topic.
- **Explain it simpler** under the last answer asks for the same answer again, in "explain like I'm new" style, and replaces it.
- Not built from the Figma screen: "Make flashcards from this" (Phase 5), "Open full document" (there is no file viewer), and the highlighted sentence inside the source text (we know which excerpt an answer used, not which sentence).

Files: `app/(app)/ask/page.tsx`, `components/ask/*`, `components/ui/citation.tsx`, `hooks/use-ask-chat.ts`, `hooks/queries/use-chunk.ts`, `services/chat.ts`.

### 3.2 `useChat`: a hook that owns the conversation

`useChat()` from `@ai-sdk/react` (the AI SDK's React package) keeps the list of messages and the request status, posts to `/api/chat`, and reads the stream from step 2, updating the last message as each event arrives. In RN terms: a custom hook around a socket, except each question is one HTTP request whose answer streams back.

```ts
const [transport] = useState(() => new DefaultChatTransport<ChatMessage>({ api: '/api/chat' }));
return useChat<ChatMessage>({ transport, dataPartSchemas: { sources: ..., 'not-in-notes': ... } });
```

- `chat.messages`: every message has `role` and `parts`. A part is `{ type: 'text', text }` or one of our data parts (`data-sources`, `data-not-in-notes`).
- `chat.status`: `submitted` (sent, nothing back yet: "Searching your notes..."), `streaming`, `ready`, `error`.
- `chat.sendMessage({ text }, { body: { documentId, explainLikeNew } })`: the extra body fields go next to `messages`, exactly what `chatRequestSchema` in core expects.
- `chat.regenerate({ body })` drops the last answer and asks again: that is "Explain it simpler" and "Try again".
- `chat.stop()` aborts the request; the server sees the stream cancelled.

Why this is not TanStack Query: a query caches a *finished* response under a key. A chat answer is never finished while you look at it, and it belongs to one conversation, not to a cache key. The source text behind a tag *is* a normal read, so that one is a query (`useChunk(id)`, cached forever: an excerpt's text never changes).

The transport is created once in `useState`, so a re-render does not build a new one. The request goes to `/api/chat` on our own site, so `proxy.ts` adds the token from the cookie, like every other call. A 401 logs out the same way as a failed query (`endSession()` in `lib/query-client.ts`).

**Typed data parts.** `ChatMessage = UIMessage<unknown, { sources: ChatSource[]; 'not-in-notes': NotInNotes }>` tells TypeScript what `data-sources` and `data-not-in-notes` hold, and `dataPartSchemas` checks them at runtime with the core schemas. Same rule as every service: never trust an API response without parsing it.

### 3.3 From a [p.N] tag to the source text

The server sends `data-sources` before the answer: the five excerpts it gave the model, each `{ id, documentTitle, pageStart, pageEnd }`. The model writes tags like `[p.4]`. So the browser needs to go from a page number back to an excerpt:

1. `parseCitations(text)` (core, the same function the server uses for its citation check) finds every tag, its position and its pages.
2. For each page, the excerpt whose page range contains it. That excerpt's `id` is what the tag opens.
3. A tag for a page no excerpt covers stays plain grey text: the server logs it as an unsupported citation (NFR-3), and there is nothing to show.

The panel then loads `GET /api/chunks/:id` (step 1). It shows the excerpt as stored, with one change for reading: PDF text keeps the line breaks of the printed page, so `toParagraphs()` rejoins lines and starts a new paragraph only after a sentence end. The words are untouched.

The answer text is rendered as plain text, split into lines: a line starting `1.` becomes a numbered point (the round grey number from Figma), anything else a paragraph. No Markdown and no `dangerouslySetInnerHTML`: the prompt asks for plain text, and an answer can never inject HTML into the page.

### 3.4 Layout: one page that is taller than the others

Today and Documents are normal pages: padding, a 1104 px column, the window scrolls. The chat needs the opposite on a wide screen: the page is exactly the window's height (`lg:h-screen`), only the message list scrolls, the composer stays at the bottom, and the source panel is a 440 px column beside it.

So the padding moved out of `app/(app)/layout.tsx` into `components/layout/page-container.tsx`, which Today and Documents now wrap themselves in. `/ask` does not.

On a phone (below `lg`, 1024 px) the window scrolls as usual, the composer is `sticky bottom-0`, and the source panel is `fixed inset-0`: a full-screen sheet.

The list follows the newest message while you are at the bottom. Once you scroll up to read, it stops pulling you down (`stuck` in `Conversation`).

### 3.5 Small things worth knowing

- **Explain like I'm new** is a `<button role="switch" aria-checked>`: screen readers announce "switch, on/off". The track and knob are drawn with CSS from Figma's Switch/Off (34 x 20, 16 px knob); on = `bg-pen`.
- **The document picker** is a native `<select>` dressed as the Figma pill (`appearance-none` + our own chevron). The browser gives keyboard use, screen-reader support and the phone's own picker for free. Only ready documents are listed.
- **Enter to send** checks `isComposing`: with an IME (Japanese, Chinese input), Enter confirms a word and must not send.
- **The textarea grows** with its text using CSS `field-sizing: content`, no JavaScript.
- **Live region:** only the status line ("Searching your notes", "Answering") is `aria-live`. Reading every streamed word aloud would be noise.
- **Focus:** opening the source panel moves focus to its heading, so the next Tab is inside the panel; Escape closes it from anywhere.
- **New tokens** in `globals.css`: `font-notes` (Source Serif 4, the Figma font for text from your notes, loaded with `next/font` in `app/layout.tsx`), `text-notes` (14/23), `rounded-sm` (6 px, the tabs).
- **Privacy note** on Documents: Figma names only Google Gemini, but answers now go to Groq first, so the note names every provider.

### 3.6 Checked in a browser (2026-12-11)

Headless Edge, a new user with the Cellular respiration PDF, the real API and models through `proxy.ts`. 21 of 21 checks pass:

| Check | Result |
| --- | --- |
| Sidebar link active, empty state, picker "All documents (1)" | pass |
| Question bubble at once; first words of the answer | 0.55 to 0.67 s after Enter |
| Answer has yellow tags and "from Cellular_respiration.pdf" | pass |
| Tag opens the panel: title, "Pages 2-3 of 10", tabs, excerpt in the serif font; focus moved; Escape closes | pass |
| Chocolate cake: "That isn't in your notes" + 3 topic pills | pass |
| Explain switch on, a topic pill asks, answer in simple style | pass |
| "Explain it simpler" replaces the last answer (still 3 answers) | pass |
| 375 px: no sideways scroll; the panel covers the screen | pass |
| `/documents` keeps its padding (`PageContainer`) | pass |

### 3.7 Try it yourself

1. Open http://localhost:3000/ask with at least one ready document.
2. Ask something your notes answer, then click a yellow tag. Compare the text in the panel with the sentence it supports.
3. Ask something they do not cover, then click one of the suggested topics.
4. Turn on **Explain like I'm new**, ask again, and compare.
5. Narrow the window below 1024 px (or use the device toolbar, F12) and open a tag.
6. In DevTools, Network tab, click the `chat` request and open **EventStream**: the same events you saw with curl in step 2, now arriving in the browser.
