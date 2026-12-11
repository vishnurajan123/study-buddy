# Phase 3: document ingestion (walkthrough)

Phase 3 turns uploaded files into searchable study material. It is built in five steps, each a separate commit, so each can be reviewed on its own:

1. **Upload and document management**: upload, paste, list, rename, delete. *Done.*
2. **Processing in the background**: queue, text extraction per page, chunks, empty-page detection. *Done.*
3. **Embeddings**: each chunk becomes a vector, computed locally. *Done.*
4. **Topics**: an LLM groups each document into 5 to 15 topics. *Done.*
5. **Checkpoint**: a 50-page PDF is ready in under 2 minutes. *Passed.*


## Step 1: upload and document management

### 1.1 What you get

- On `/documents`: drag files onto the drop zone, or click **Choose files** or **Upload notes**. Several files at once are fine. Refused files show the reason under the drop zone.
- **Paste notes instead** opens a dialog with a title and a text box.
- The table lists your documents, newest first. The **...** menu on each row has Rename and Delete.
- The API, all behind the login (no `@Public()`):

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/documents` | Your documents, newest first |
| POST | `/api/documents` | Upload a file (multipart, field `file`, optional `title`) |
| POST | `/api/documents/text` | Pasted notes, JSON `{ title, text }` |
| GET | `/api/documents/:id` | One document |
| PATCH | `/api/documents/:id` | Rename, JSON `{ title }` |
| DELETE | `/api/documents/:id` | Delete the document and its file (204) |

`POST /api/documents/text` is a deviation from the SRS, which puts both kinds of document on `POST /documents`. A file and a JSON body need different parsers and different validation, so two routes are simpler than one route that accepts both.

### 1.2 How a file upload works on the web

A browser sends a file as `multipart/form-data`: one request body cut into parts, each with its own headers, separated by a random "boundary" string. In RN you may have used `FormData` with `fetch` for image uploads; it is the same format.

```
POST /api/documents
Content-Type: multipart/form-data; boundary=----abc123

------abc123
Content-Disposition: form-data; name="file"; filename="Lecture 5.pdf"
Content-Type: application/pdf

%PDF-1.4 ... (the file's bytes)
------abc123--
```

In the browser, `services/documents.ts` builds that body with `new FormData()` and `form.append('file', file)`. axios sees a `FormData` body and lets the browser set the `Content-Type` header, because only the browser knows the boundary it chose.

The request then takes this path:

```
browser -> Next proxy.ts (adds the token) -> NestJS -> FileInterceptor (multer) -> uploadToDisk -> server/storage/documents/<uuid>.pdf
                                                                                -> DocumentsService.createFromUpload -> documents row
```

**The proxy limit.** Next's proxy buffers each request body in memory so both `proxy.ts` and the route can read it. Above 10 MB it does not refuse the request: it **cuts the body off** and logs a warning, and the request goes on incomplete. `next.config.ts` raises the limit to 21 MB (20 MB file plus the multipart wrapping). The browser test uploads a 15 MB file to prove the setting works.

### 1.3 The server side (`server/src/documents/`)

**`FileInterceptor('file', documentUploadOptions)`** is an *interceptor*: code that runs around a route handler, like middleware. This one runs **multer**, the multipart parser for Express. Multer reads the request, finds the `file` part and hands it to a *storage engine*.

**`uploadToDisk()`** from `@nestjs/storage` is that engine. It streams the bytes straight onto the disk while they arrive, so a 20 MB upload never sits in memory. It first reads the first few KB and decides the file's type from the bytes:

- **Never trust the name or the declared type.** Both come from the user. An `.exe` renamed to `notes.pdf` arrives with `Content-Type: application/pdf`.
- PDF: every PDF starts with `%PDF-`. The package knows this signature.
- DOCX: a Word file is a ZIP archive, so it starts with `PK\x03\x04`. Many formats are ZIPs (XLSX, JAR), so `detectDocumentType` also requires the `.docx` name. A fake one fails later, when step 2 tries to read it.
- TXT has no signature. We accept it if the start is valid UTF-8 with no zero bytes (binary files are full of them) and the name ends in `.txt`.
- Wrong type: **415** Unsupported Media Type, before a byte is written. Over 20 MB: **413** Payload Too Large, and nothing is kept.

`withFriendlyTypeError` wraps the engine to replace the package's 415 message ("Allowed types: application/pdf, application/vnd.openxml...") with the same sentence the browser shows.

`defParamCharset: 'utf8'`: multer reads file names as Latin-1 by default, which turns "Thermo–Lecture ü.pdf" into "Thermo–Lecture Ã¼.pdf". The e2e test uploads exactly that name.

**`DocumentsService`**:

- **Ownership (NFR-9).** Every query has `WHERE id = :id AND user_id = :me`. Another user's document is therefore "not found" (404), the same answer as for an id that does not exist. A 403 would confirm the id exists. The e2e test logs in as two users and checks that Bob gets 404 on Alice's document for GET, PATCH and DELETE, and an empty list.
- **Files and rows stay in step.** If saving the row fails, the stored file is deleted. On delete, the row goes first and the file second: if deleting the file fails, we are left with an unused file (harmless) rather than a row pointing at a missing file (broken).
- **Pasted notes** are saved as a `.txt` file in storage too, so step 2 reads every document the same way.
- **`toDocumentDto()`** is the only shape that leaves the server: no `userId`, no storage key.

**`@Param('id', { schema: documentIdSchema })`** validates the id before the handler runs. Without it, `/api/documents/not-a-uuid` would reach Postgres, fail with "invalid input syntax for type uuid", and come back as a 500.

**Storage** (`app.module.ts`): `StorageModule` with one `LocalDisk` under `STORAGE_DIR` (default `server/storage`, ignored by git). The files are not inside any folder a web server serves (NFR-10), so they can only be reached through the API's ownership checks. Deployed, the disk would become an `S3Disk`; `DocumentsService` would not change, because it only talks to the `StorageDisk` interface. `STORAGE_DIR` is optional; add it to `server/.env` only if you want the files somewhere else.

**Database**: migration `0002_document_source.sql` adds `documents.source` (`pdf`, `docx`, `txt`, `paste`) and makes `file_path` required.

### 1.4 The client side

- **`lib/check-upload.ts`** checks the extension, the 20 MB limit and empty files before uploading. This is only for speed: a wrong file fails at once instead of after sending 20 MB. The server's check is the real one.
- **`drop-zone.tsx`** keeps a list of files being uploaded or refused in `useState`. That fits the rule "never keep API results in `useState`": this list is screen state (what is happening right now), not data from the API. Finished uploads disappear from it, and the table shows them through the documents query. Files upload one after another with `mutateAsync`.
  - Drag and drop: `preventDefault()` in `onDragOver` is what makes an element accept drops; without it the browser opens the dropped file in the tab.
  - The real `<input type="file">` is hidden (it is hard to style), and our buttons call its `.click()`. The header's **Upload notes** opens the same input, so all progress shows in one place.
- **Mutations** (`hooks/mutations/use-*-document.ts`, `use-paste-notes.ts`): after success they call `invalidateQueries({ queryKey: ['documents'] })`. That marks the cached list stale, and the table refetches it. The list is never edited by hand.
- **`components/ui/dialog.tsx`** wraps the browser's `<dialog>` element. `showModal()` gives the backdrop, moves focus into the dialog and keeps it there, closes on Escape, and makes the page behind it unclickable, all without a library. It is like RN's `<Modal>`, but focus handling and Escape come built in. The dialog's content renders only while open, so a form starts empty each time.
- **`row-menu.tsx`** uses the **Popover API**: a button with `popoverTarget="id"` opens the element with `popover` and that id. `popover="auto"` closes on a click outside or on Escape, and it is drawn in the "top layer", above everything, so the table's scroll box cannot clip it. **CSS anchor positioning** places it under its button (`anchor-name` on the button, `position-anchor` and `position-area` on the menu). `position-try-fallbacks: flip-block` moves it above when there is no room below. The browser test checks both cases.
- **`status-badge.tsx`**: the Figma badge for Ready, Processing and Failed.

### 1.5 Two bugs the tests caught

- **The page scrolled sideways on a phone.** The hidden "Actions" column header uses Tailwind's `sr-only` (text for screen readers only), which is `position: absolute`. An absolute element is placed against its nearest *positioned* ancestor. The table's scroll box was not positioned, so the text escaped it and stretched the page to 697 px on a 375 px screen. Fix: `relative` on the scroll box.
- **The server's 415 message listed MIME types.** Fixed with `withFriendlyTypeError` (section 1.3).

### 1.6 Try it yourself

1. With both dev servers running, open `/documents` and drop a PDF and a `.txt` on the drop zone. Both appear as **Processing**.
2. Rename an `.exe` file to `test.pdf` and upload it: the server refuses it (415), though the name says PDF.
3. In DevTools, open **Network**, upload a file and click the `documents` request: **Payload** shows the multipart form, and the request went to `localhost:3000`, which the proxy forwarded.
4. Look in `server/storage/documents/`: the file is there, under a random name. Delete the document in the app and the file goes too.
5. Run `bun run test:e2e` in `server`: `documents.e2e-spec.ts` covers the two-user ownership checks.

## Step 2: processing in the background

### 2.1 What you get

- Upload a file: it shows **Processing**, and a moment later turns **Ready** (or **Failed**, with a reason) by itself, without a reload.
- A PDF with a scanned page in it: Ready, with an amber note "No selectable text on page 2, skipped" (FR-6).
- A PDF that is all scans: Failed, "No selectable text found. Upload a text-based PDF or paste the notes instead."
- A damaged file (a renamed ZIP, a broken PDF): Failed, "could not be read".
- Behind the scenes the text is saved as **chunks** (table `chunks`), each with the pages it came from. Nothing reads them yet: search (Phase 4) and cards (Phase 5) will.

### 2.2 Why a queue

Processing a 50-page PDF takes seconds now and will take longer once step 3 adds the embedding model. An HTTP request should not wait that long: the browser can time out, and a server restart loses the work. So the upload only **saves the file and adds a job** to a queue, then answers `201` at once. A **worker** takes jobs from the queue one by one and does the slow part.

```
browser --POST /documents--> DocumentsService.insert
                               1. row in documents (status 'processing')
                               2. queue.add('process', { documentId })  --> Redis
                             <-- 201 (status 'processing')

            Redis --> IngestionProcessor.process(job)  (the worker, same Nest app)
                        IngestionService.process(documentId)
                          read file -> pages -> clean -> empty pages -> chunks
                          one transaction: chunks + status 'ready'

browser: GET /documents every 2 s while something is 'processing' (polling)
```

- **BullMQ** is the queue library; it keeps jobs in **Redis** (the `redis` service in `docker-compose.yml`), so jobs survive an API restart. `@nestjs/bullmq` connects it to Nest's dependency injection. In RN terms: like a background task queue that survives the app being killed.
- **Job id = document id.** Adding the same document twice cannot make two jobs (BullMQ ignores an id it already has).
- **Retries.** A job that throws is tried again up to 3 times (after 2 s, then 4 s): good for surprises like the database being briefly down. After the last try, `@OnWorkerEvent('failed')` marks the document failed with a generic message. A *broken file* is not a surprise: retrying cannot fix it, so the service marks it failed at once and the job ends normally.
- **Recovery** (`ingestion.recovery.ts`): on start-up, every document still `processing` is queued again. Without it, a document uploaded while Redis was down, or before this step existed, would say Processing forever. (Your own earlier test upload was picked up this way.)
- **Redis down during an upload**: the job cannot be added, so the upload is undone (row and file deleted) and the user gets `503` "Uploads are not available right now".

### 2.3 The pipeline (`server/src/ingestion/`)

Each step is a plain function in its own file, with unit tests beside it. The service only connects them.

1. **`extract.ts`**: bytes to one string per page.
   - **PDF**: `unpdf` (a server build of pdf.js, Firefox's PDF reader) gives the text of each real page. A scanned page is a picture, so its text is `""`.
   - **DOCX**: `mammoth` gives the raw text. **TXT and pasted notes**: decoded as UTF-8; the "byte order mark" Notepad adds is dropped.
   - These three have no real pages, so `splitIntoPages` cuts them into **pseudo-pages** of up to 3,000 characters on paragraph boundaries. Citations later say "p. 2" for them too.
   - A file the library cannot read throws `UnreadableDocumentError`, with a sentence for the student.
2. **`clean.ts`**: `removeRepeatedLines` drops headers and footers: a line among the first or last 2 lines of a page that repeats on at least half of the pages (numbers ignored, so "Page 3 of 48" and "Page 4 of 48" count as the same line). Only for PDFs. `hasText` decides whether a page has text: at least 3 letters (any alphabet).
3. **Empty pages** (FR-6): pages without text are listed in `documents.empty_pages` and left out of the chunks. All pages empty means Failed.
4. **`chunk.ts`**: `chunkPages` cuts the text into chunks, preferring to end after a full stop. Each word remembers its page, so each chunk knows `page_start` and `page_end`.
   - **Size**: step 2 used 350 words, assuming about 1.3 tokens per word. Step 3 measured it and the assumption was wrong (section 3.3); chunks are now measured in real tokens.
   - **Why overlap**: a sentence cut at a chunk border is still whole in one of the two chunks.
5. **Save**: in one database **transaction**, delete the document's old chunks, insert the new ones (500 per INSERT), and set `ready`, `page_count` and `empty_pages`. A transaction means all of it is saved or none of it: no "ready" document without chunks. Deleting old chunks first makes a retried job safe.

The worker logs how long each document took (NFR-5), e.g. `Processed "lecture5.pdf": 4 pages, 1 empty, 1 chunks in 130 ms`.

**Database**: migration `0003_chunks` adds the `chunks` table (`ON DELETE CASCADE`: deleting a document deletes its chunks, FR-7) and `documents.empty_pages` (a Postgres `integer[]` array).

**Redis connection** (`src/queue/queue.module.ts`): BullMQ 6 does not include a Redis driver. Left alone it loads `ioredis` with `require()`, which works under Bun but not in plain ESM, where Vitest runs our tests. So the module gives BullMQ a small factory that builds the ioredis client from a normal `import`.

### 2.4 The client side

- **Polling** (`hooks/queries/use-documents.ts`): `refetchInterval` is a function. While any document is `processing` it returns 2000 (ask again in 2 s); when none is, it returns `false` and the polling stops. The server cannot push "done" to the browser by itself; polling is the simplest way to see it. (A WebSocket or Server-Sent Events could push it instead; not worth it here.)
- **`document-table.tsx`** `RowNote`: the line under a name shows, in order: the failure reason (red), "Reading the text…" while processing, the empty pages (amber), or "Pasted notes".
- `DocumentDto` in `core` gained `emptyPages: number[]`.

### 2.5 Tests

- Unit (`bun run test`): `extract.spec.ts` (a real generated PDF with a blank page, a broken PDF, a real DOCX from mammoth's own test files, a fake DOCX, TXT with a BOM and Windows line endings, pseudo-pages), `clean.spec.ts`, `chunk.spec.ts` (sizes, overlap, sentence ends, page ranges).
- `test/fixtures/make-pdf.ts` writes a small valid PDF by hand (one page per list of lines), so tests need no binary files in git. Its comments explain the PDF format.
- e2e (`test/ingestion.e2e-spec.ts`, needs Docker's Postgres and Redis): upload, wait for the worker the way the UI does (polling), then check the status, `pageCount`, `emptyPages` and the chunks in the database. Covers a 4-page PDF with a header, a footer and a blank page; an all-blank PDF; a fake DOCX; a real DOCX; pasted notes cut into 2 pseudo-pages; delete removing the chunks.

### 2.6 Try it yourself

1. Upload a PDF and watch the badge change from Processing to Ready without reloading. In DevTools **Network**, the `documents` request repeats every 2 s, then stops.
2. Watch the API terminal: one `Processed ...` line per document, with the time it took.
3. Stop Redis (`docker compose stop redis`) and upload: you get "Uploads are not available right now". Start it again (`docker compose start redis`).
4. Look at the chunks: `bun run db:studio` in `server`, table `chunks`. Note `page_start`, `page_end` and the overlap between neighbours.
5. Redis itself: `docker exec studybuddy-redis redis-cli --scan --pattern 'bull:ingestion:*'` lists the jobs BullMQ keeps.

## Step 3: embeddings

### 3.1 What you get

Every chunk now has an **embedding**: 384 numbers that describe its meaning, stored in `chunks.embedding` (a pgvector `vector(384)` column). Nothing in the UI changes. Phase 4's search uses them: "find the chunks whose meaning is closest to this question", even when the words differ ("disorder" finds "entropy").

### 3.2 How it works

- **An embedding model** turns text into a vector. Texts with similar meaning get vectors pointing in a similar direction; "closeness" is the angle between them (**cosine similarity**). Vectors here are *normalized* (length 1), so closeness is just the dot product: multiply the numbers pairwise and add them up.
- **bge-small-en-v1.5** is a small English model that does well at search. It runs **on this machine** through `@huggingface/transformers` (transformers.js) and `onnxruntime-node`, a native C++ runtime. No API key, no cost, and the notes do not leave the computer for this step (NFR-10). Inference runs outside the JS thread, so the API keeps answering while a document is embedded.
- **`dtype: 'q8'`**: the model's weights as 8-bit integers instead of 32-bit floats: a 34 MB download instead of 133 MB, and faster on a CPU, for nearly the same quality.
- **Download**: the first use downloads the model from Hugging Face into `server/models/` (gitignored; `MODELS_DIR` in `server/.env` changes the place). After that it loads from disk in under a second. It loads **once**, on the first document, and stays in memory.
- **`src/embeddings/embedding.service.ts`**: `embed(texts)` gives one vector per text (in batches of 16); `tokenCounter()` gives the model's tokenizer to the chunker. `QUERY_PREFIX`: bge wants searches (not chunks) to start with "Represent this sentence for searching relevant passages: "; Phase 4 adds it to questions.
- **pooling 'cls'**: the model outputs a vector per token; bge's vector for the whole text is the one at its first, special `[CLS]` token.
- **Under Bun**: this was the open question of this step. It works: the model loads and runs under Bun and under Node (the tests). Bun blocks the install scripts of `onnxruntime-node` (it downloads Linux GPU files) and `protobufjs` (a version notice); neither is needed on Windows, so they stay blocked.

### 3.3 The chunk-size bug this step caught

Step 2 sized chunks at 350 words, assuming 1.3 tokens per word (about 455 tokens, under bge's limit of 512). Measured with the model's tokenizer, 350 words of biochemistry notes are **782 tokens**: "acetyl-CoA" alone is 6 tokens, "FADH2" 4. The model would have silently ignored the second half of most chunks of technical notes, and search would never find what was there.

Fix: `chunkPages` now takes `countTokens` and fills each chunk up to **480 real tokens** (plus the model's 2 special tokens = 482 < 512), with about **50 tokens** of overlap. The tokenizer first splits text at spaces, so the tokens of a chunk are the sum of the tokens of its words; `test/embeddings.e2e-spec.ts` checks this on whole chunks. Lesson: measure, do not estimate, when a limit is silent.

### 3.4 Saving and the database

- `IngestionService`: chunk (with the tokenizer) -> embed all chunks -> one transaction saves chunks with their vectors and sets `ready`. Embedding happens **before** the transaction, so the database is not held while the model works.
- Migration `0004_embeddings` adds `embedding vector(384) NOT NULL` and an **HNSW index** (`vector_cosine_ops`): an index for "nearest vectors" queries, so Phase 4's search does not compare a question with every chunk one by one. The migration also has two hand-added lines first: old chunks (no vector) are deleted and their documents set back to `processing`; recovery re-processes them on the next start. (A generated migration may be edited before it is applied, never after.)

### 3.5 Two bugs the tests found

- **Delete during processing.** If a student deletes a document while the worker is busy with it, the chunk insert failed (the document was gone, so the foreign key refused it), and the job logged an error and retried. Now the save transaction first locks the document row with `SELECT ... FOR UPDATE`. If the row is gone, nothing is saved. If a delete comes during the save, it waits for the commit and then removes the chunks with the document (cascade).
- **Recovery skipped documents.** BullMQ ignores `add()` for a job id it already has, *including finished jobs it keeps* (the last 100). So a document re-set to `processing` (as migration 0004 did) was never processed again. Recovery now removes an old finished or failed job first. The e2e test for this was checked to fail without the fix.

### 3.6 Speed

A generated 50-page PDF (about 14,600 words, 47 chunks): extract 0.3 s, chunk 0.2 s, embed 3 s; plus under 1 s to load the model once. The target (NFR-5) is under 2 minutes; step 5 measures a real PDF. The worker log shows the time per document, with the embedding part: `... 3 chunks in 1183 ms (embedding 195 ms)`.

### 3.7 Try it yourself

1. Upload a PDF, then in `bun run db:studio` look at a chunk's `embedding`: 384 numbers between about -0.2 and 0.2.
2. Run `bun run test:e2e` in `server`: `embeddings.e2e-spec.ts` asks "What happens to disorder in a closed-off system over time?" and checks that the entropy chunk is the closest of three, though the question never says "entropy".
3. In psql (`docker exec -it studybuddy-postgres psql -U studybuddy`), compare two chunks: `select a.position, b.position, 1 - (a.embedding <=> b.embedding) as similarity from chunks a, chunks b where a.id < b.id limit 5;` (`<=>` is pgvector's cosine distance; 1 minus it is the similarity).

## Step 4: topics

### 4.1 What you get

- When processing finishes, each document has **5 to 15 topics** (fewer for a short note: never more topics than chunks). The **Topics** column of the table shows how many; click the number to see them, each with a one-line summary and its pages.
- Every chunk belongs to exactly one topic (`chunks.topic_id`). Flashcards (Phase 5), quizzes and mastery (Phase 6) work per topic.
- If no language model answers (bad key, quota used up everywhere), the document is still **Ready**, without topics: search works without them. The worker log says why.

### 4.2 The language model setup (`src/llm/`)

- **`@nestjs/ai`** wraps the **AI SDK** (`ai`), a library with one interface for many providers. Each provider package (`@ai-sdk/google`, `@ai-sdk/groq`, `@openrouter/ai-sdk-provider`) translates it to that provider's API, so our code never mentions Gemini directly. RN comparison: one component, a separate iOS and Android implementation behind it.
- **`llm.models.ts`** registers models by name from the keys in `server/.env`: `gemini` (`GEMINI_API_KEY`, model `GEMINI_MODEL`, default `gemini-flash-latest`), `groq` (`GROQ_API_KEY`), `openrouter` (`OPENROUTER_API_KEY` + `OPENROUTER_MODEL`). `default` is the first one present, with the others as its **fallback** (NFR-6): when a call fails after its retries, `@nestjs/ai` tries the next model by itself. With only a Gemini key there is no fallback, which is fine.
- **`llm.module.ts`**: `AiModule.forRootAsync({ isGlobal: true })`, so any service can inject `AiService`. Calls are retried once (2 attempts) and time out after 60 s: few retries, so a used-up quota (429) moves on to the next provider quickly (SRS 8.4).

### 4.3 Grouping a document (`src/topics/`)

1. **Prompt** (`grouping.ts`): instructions ("make between 5 and 15 topics, every excerpt in exactly one, name them after the subject, not 'Introduction'") and a numbered list of **previews**: the first ~400 characters of each chunk with its pages, `[3] (p. 4-5) The Krebs cycle…`. Previews, not whole chunks, keep a long book's prompt small (about 30,000 tokens at most).
2. **Structured output**: `ai.generateObject({ schema: topicGroupingSchema })`. The Zod schema (in `core/src/topics.ts`) is sent to the model as **JSON Schema**, a description of the JSON it must answer, and the answer is checked against it. The `.describe()` texts in the schema reach the model too. An answer that does not match is asked for once more (`AiOutputError`, SRS 8.3).
3. **Clean** (`cleanGrouping`): models make small mistakes. Excerpt numbers that do not exist are dropped, a topic named twice is merged, an empty name is dropped, long names are cut, more than 15 topics are cut to 15. The schema is deliberately loose for this reason: a strict one would fail the whole call over a 16th topic.
4. **Assign** (`assignChunks`): each topic's "name. summary" is embedded with the same local model as the chunks. A chunk listed by one topic goes to it; a chunk listed by several, or by none, goes to the topic whose vector is closest to its own. So every chunk ends up in exactly one topic, by meaning.
5. **Finalize**: topics left with no chunks are dropped; the rest are numbered in order of appearance.

`IngestionService` runs this after embedding and before the save transaction (a network call must not hold the database). The transaction then inserts the topics (with ids made in code, so each chunk can point at its topic in the same INSERT) and the chunks with their `topic_id`.

**Database** (migration `0005_topics`): table `topics` (`document_id` cascade, position, name, summary), `chunks.topic_id` (`ON DELETE SET NULL`) with an index. Like 0004, it sends ready documents back to `processing` so they get topics.

**API**: `GET /documents` adds `topicCount` to each document (a subquery: count the topics of each row). `GET /documents/:id` adds `topics`, each with `pageStart`, `pageEnd` and `chunkCount` from its chunks (SQL `GROUP BY` with `min`, `max`, `count`).

### 4.4 Tests without a real model

Tests never call Gemini: that would use your quota and give different answers each run.

- `test/create-app.ts` boots every e2e app with `FakeModel` from `@nestjs/ai/testing` in place of the `default` model. It answers like a model would: the excerpts split into "Topic one" and "Topic two". A document containing `FAIL-TOPICS` gets a provider error instead (the "ready without topics" test).
- `vitest.config.ts` sets environment variables for tests: a fake `GEMINI_API_KEY` and empty fallback keys (a safety net: even a forgotten override cannot reach a real model), `QUEUE_PREFIX=test` (the tests' jobs live under other Redis keys, so the dev server's worker never takes them), and `INGESTION_RECOVERY=off`.
- Unit tests: `grouping.spec.ts` (prompt, cleaning, assignment, ordering) and `llm.models.spec.ts` (which providers are registered, in which fallback order).

### 4.5 Three bugs the tests found

- **Every topic count was 0.** The count was a hand-written SQL subquery. In a one-table query Drizzle writes column names without their table, so `documents.id` became `"id"`, which inside the subquery means `topics.id`. Drizzle's own `db.$count(topics, ...)` writes `"documents"."id"`. Printing the generated SQL (`.toSQL()`) found it.
- **A test processed a real document.** Tests and the dev server share the database. Each test app ran recovery on start-up, which queued *every* stuck document, and a test worker gave the real document fake topics. Now tests turn start-up recovery off, and the recovery test calls `requeueStuck(userId)` for its own user only.
- **A test PDF with one very long line had no text.** pdf.js did not read a 2,300-character line; the test now uses short lines, like real PDFs.

### 4.6 Speed, measured with real Gemini

Each topics call took between 5 and 37 seconds, although the prompts were tiny (115 to 405 tokens). Embedding the same documents took under 0.2 s. The output counts are high for so few topics (up to 847 tokens for 3), which suggests the model "thinks" before it answers; not verified yet. Step 5 measures a 50-page PDF against the 2-minute target and looks at turning the thinking down.

### 4.7 Try it yourself

1. Upload a PDF of lecture notes; when it is Ready, click the number in the Topics column.
2. The API terminal shows the model call, for example (a real line from testing): `Topics for "lecture.pdf": 1 from google.generative-ai/gemini-flash-latest (153 tokens in, 298 out)`.
3. In psql: `select t.name, count(c.id) from topics t join chunks c on c.topic_id = t.id group by t.name;`
4. NFR-6 check (needs a Groq key): put a wrong `GEMINI_API_KEY` in `server/.env`, restart, upload: the log shows Groq answering instead.

## Step 5: checkpoint

### 5.1 The result

SRS Phase 3 checkpoint: "upload a 50-page PDF; status goes from processing to ready in under 2 minutes; chunks in the database have page numbers and embeddings; topics appear in the UI." Measured on 2026-12-11 through the running API, with the real language models:

| What | Result |
| --- | --- |
| Test document | A generated 50-page lecture PDF: 10 subjects (thermodynamics to gene expression), 5 pages each, about 30 lines a page, the same header and a "Page n of 50" footer on every page |
| Ready after | **11.8 s** (target under 120 s): embedding 3.0 s, topics 4.7 s |
| Chunks | 67, covering pages 1 to 50; all 67 have an embedding and a topic; none contains the header or footer |
| Topics | 10, one per subject, each with the right pages (for example "Krebs cycle", pages 26-31, 8 chunks) |
| In the UI | The browser test (23 checks, all passing) opens the topics dialog from the table |

### 5.2 What the checkpoint found

The first runs did not pass cleanly. Each finding changed the code:

1. **Gemini's free tier is slow and runs out.** Topics calls took 5 to 70 s for tiny prompts, Gemini answered "high demand" several times, and then "You exceeded your current quota" (429).
2. **Thinking is turned down, for quota, not speed.** The Flash model "thinks" before it answers: 318 to 550 thinking tokens for a 123-token answer. `thinkingLevel: 'low'` (in `llm.models.ts`) brought that to 0 with the same topics. It did not make calls faster, but thinking tokens count against the free quota.
3. **Groq could never have answered.** Its structured output refuses a JSON Schema unless every object says `"additionalProperties": false` (no other keys). Zod's `z.object()` does not say that; `z.strictObject()` does. The topics schema in `core` now uses `strictObject`. Before the fix, Groq failed in a second and the chain moved on to OpenRouter.
4. **The time limit per call is now 45 s** (was 60). `openrouter/free` timed out twice at 45 s in one run, and the whole chain gave up after 92 s: the document was still ready inside 2 minutes, without topics. With 2 attempts of at most 45 s, a stuck provider cannot push a document past the target on its own.
5. **The fallback chain works (NFR-6).** With Gemini out of quota, Groq (`openai/gpt-oss-120b`) answered every call, in about 1 to 5 s, with no user action. OpenRouter answered once too (23 s) while Groq was still broken.
6. **The API dev server does not reload when `core` changes.** `bun --watch` restarts on changes inside `server/`; after editing `core/src/topics.ts` the running API kept the old schema until it was restarted. Restart `bun run dev` after editing `core`.

### 5.3 Try it yourself

1. Upload a real lecture PDF of 30 to 50 pages. When it is Ready, open its topics and check they match the lectures.
2. The API terminal shows which provider answered: `Topics for "...": 10 from groq.chat/openai/gpt-oss-120b (6925 tokens in, 1129 out)`. When Gemini has quota again, it is `google.generative-ai/gemini-flash-latest`.
3. Gemini's usage and limits: https://ai.dev/rate-limit (the link Gemini's own 429 message gives).
