# Search evaluation (NFR-2)

`bun run eval` measures how well search finds the page that answers a question: **hit rate@5**, the share of questions whose correct page is in the top 5 search results. Target: at least 80% (SRS NFR-2). It reports each stage of search (vector, keyword, both fused, reranked), the reranking time, and what the "not in your notes" gate would do. `RERANKER_MODEL=<hugging face id> bun run eval` compares another reranker.

- `documents/`: three Wikipedia articles exported as PDF on 2026-12-11 (Entropy, Photosynthesis, Cellular respiration). The PDFs are kept in git because the questions point at their page numbers, and a new export of a changed article would move them.
- `questions.json`: 30 questions with the page that answers each (`answerable`), 8 near misses the articles do not answer although they are about the subject (`notInNotes`: the model must refuse these), and 6 unrelated questions (`unrelated`: the gate must refuse these without calling the model).
- `run.ts`: the script. It processes the PDFs once for a dedicated user (`eval@studybuddy.local`, which cannot log in), then asks every question.

## Licence

The articles are from Wikipedia, licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Authors: the Wikipedia contributors; see each article's history.

- https://en.wikipedia.org/wiki/Entropy
- https://en.wikipedia.org/wiki/Photosynthesis
- https://en.wikipedia.org/wiki/Cellular_respiration
