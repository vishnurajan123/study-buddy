# Phase 5: flashcards and quizzes (walkthrough)

Phase 5 turns each topic of your notes into flashcards and quizzes. Every card and every question names the page it came from, and anything the language model gets wrong (a page that is not in the excerpt, an answer index that does not exist, broken JSON) is dropped before it reaches the screen (NFR-7).

It is built in six steps, each a separate commit (plan approved 2026-12-15):

1. **Reliable topics**: the topics prompt fits the free tiers; "Find topics" for documents that got none. *Done.*
2. **Schema**: tables `cards`, `quizzes`, `questions`, `answers`; shared Zod schemas in `core`.
3. **Card generation and the cards API** (FR-15, FR-16).
4. **Cards UI**: card list per topic (add, edit, delete, report) and a study mode that flips cards.
5. **Quizzes** (FR-17, FR-18): generate, answer one question at a time, instant grading with an explanation and the source page.
6. **Checkpoint**: 45 of 50 sampled questions answerable from their cited page (NFR-1); malformed AI output never reaches the UI.

Decisions taken with the plan:

- Cards and quizzes come from **Groq first** (Gemini, then OpenRouter, as fallbacks), like chat. Gemini's free tier allows 20 requests a day; one document's cards alone could use that up. Topics keep Gemini first.
- Cards are made **on demand, per topic** (you click "Make cards"), not for every topic after upload: that would spend the free quota on topics you may never study.
- "Make flashcards from this" under a chat answer is **left out**: a card belongs to a topic, and a chat answer can span several.
- The grade buttons of the Figma review screen (Forgot, Hard, Good, Easy) belong to Phase 6, spaced review.


## Step 1: reliable topics

### 1.1 Why this came first

Cards are made per topic (FR-15) and quizzes are generated for chosen topics (FR-17). A document without topics gets neither. At the end of Phase 4, two of the three evaluation PDFs (27 and 31 pages) had **no topics**:

- Gemini's free tier was out for the day (20 requests).
- Groq refused the prompt itself: `413 Request too large ... tokens per minute (TPM): Limit 8000, Requested 11067`. Groq's free tier counts every request against 8,000 tokens a minute, and a single request bigger than that is refused outright, not delayed.
- OpenRouter's free model timed out.

So the problem was not bad luck with quotas: one fallback could never have worked for any document over about 20 pages.

### 1.2 A fixed budget for the prompt

The topics prompt lists every chunk as a short preview, `[3] (p. 4-5) The Krebs cycle ...`. Before, each preview was up to 400 characters, so the prompt grew with the document: 33,618 characters for Photosynthesis (82 chunks).

How many tokens is that? Measured, not guessed: Cellular respiration's prompt was 7,748 characters and Groq reported 2,528 input tokens, so about **3 characters per token** for this kind of text. 33,618 characters is about 11,000 tokens: refused.

Now the prompt has a **budget of 15,000 characters** (about 5,000 tokens), whatever the length of the document (`server/src/topics/grouping.ts`):

- Short documents keep 400-character previews.
- Longer ones get shorter previews: the budget divided by the number of chunks (Photosynthesis: about 160 characters each).
- Below 120 characters a preview says too little to name its topic. From there on (above about 107 chunks, roughly 45 pages) the prompt shows an **evenly spaced sample** of 107 chunks: `excerptsToShow()`.

A chunk left out of the sample still gets a topic. The model never assigned chunks on its own anyway: `assignChunks()` gives each chunk the topic closest to it by embedding (Phase 3 step 4), and chunks no topic listed can go to any topic. Because the model now sees excerpts numbered 1 to 107 that are not chunks 1 to 107, `topicPrompt()` also returns `shown`, the map from excerpt number back to chunk, and `cleanGrouping()` uses it.

Measured with the real models afterwards (nothing saved):

| Document | Chunks | Prompt before | Prompt now | Groq input tokens | Topics |
| --- | --- | --- | --- | --- | --- |
| Entropy | 67 | 27,899 chars | 14,210 chars | 4,889 | 7 |
| Photosynthesis | 82 | 33,618 chars | 14,072 chars | 5,046 | 10 |

Gemini timed out on one and was overloaded (503) on the other; Groq answered both times as the fallback. The topics read sensibly ("Carnot cycle, Clausius equality and the second law", "Calvin cycle and carbon metabolism"). One weakness remains: Wikipedia's reference list becomes its own topic ("Historical research and references", 26 chunks), because to the model it is just more text.

### 1.3 "Find topics" for documents that got none

When every model fails, the document is still saved as ready, without topics (Phase 3 step 4): it can be searched, but not studied. Now the Topics column of such a document shows **Find topics**. A click calls `POST /api/documents/:id/topics`, which:

1. Locks the document row (`SELECT ... FOR UPDATE`) and checks it is ready, owned by you and has no topics. Otherwise: 404 (not yours, or does not exist) or 409 Conflict with a reason.
2. Sets the status back to `processing` and queues the normal processing job again.
3. Answers **202 Accepted**: the work is queued, not done. The page refetches the list, sees `processing`, and polls every 2 s until the topics are there.

Why rerun the whole job instead of only the topics call? Everything else then works for free: the status badge, polling, recovery after a crash, the row lock that makes delete-during-processing safe. Reading and embedding again take seconds; the topics call is the slow part either way.

Rerunning replaces the chunks, and new chunks have new ids. That is fine only while nothing points at the old ones. Cards and quizzes (steps 3 and 5) belong to topics, so a document without topics has none. This is the real reason for the "only without topics" rule (the 409): with topics, a rerun would delete the chunks your cards cite.

`queueAgain()` (`ingestion.queue.ts`) now does what start-up recovery did by hand: the job id is the document id, and BullMQ silently ignores `add()` for an id it still keeps, so a finished or failed job from the first run is removed first. Recovery and "Find topics" both use it.

### 1.4 Tests

- Unit (`grouping.spec.ts`): the prompt stays within the budget for 82, 107, 300 and 2,000 chunks; the sample is evenly spaced, starts at the first chunk, reaches the end, never repeats; excerpt numbers map back through the sample.
- e2e (`ingestion.e2e-spec.ts`): `setTopicsDown(true)` in `test/create-app.ts` makes the fake model fail every topics call. A PDF processed then is ready with 0 topics; `POST /documents/:id/topics` answers 202 `processing`; after polling it has a topic with every chunk in it; a second request is 409; an unknown id is 404.
- Browser (headless Edge, real models): a document whose topics were removed shows "Find topics"; a click shows "Reading the text and finding topics…"; 9 topics appeared after 49 s without a reload; the database has every chunk in a topic. 6/6.
