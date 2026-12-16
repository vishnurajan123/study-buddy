import { TOPICS_MAX, TOPICS_MIN, type TopicGrouping } from 'core';

// The pure parts of grouping a document into topics (FR-8, SRS 8.1 step 4): the prompt, cleaning
// the model's answer, and giving every chunk exactly one topic. No network, so all unit-tested.

export type ChunkForTopics = { text: string; pageStart: number; pageEnd: number };
export type CleanTopic = { name: string; summary: string; claims: number[] }; // claims: 0-based chunk indexes
export type TopicResult = { topics: { name: string; summary: string }[]; chunkTopic: number[] };

// The prompt has a fixed size budget, whatever the document's length. Measured on our notes: about
// 3 characters per token. 15,000 characters = about 5,000 tokens, which leaves room for the
// instructions and the answer inside Groq's free tier (it refuses any request over 8,000 tokens a
// minute: a 27-page PDF at 400 characters per excerpt asked for 11,067 and got no topics).
const PROMPT_BUDGET_CHARS = 15_000;
const LINE_OVERHEAD = 20; // "[82] (p. 12-13) " and the line break
const MAX_PREVIEW_CHARS = 400; // SRS: "short previews of all chunks", about 80 words each
const MIN_PREVIEW_CHARS = 120; // below this a preview says too little to name its topic

// How many topics to ask for: 5 to 15, but never more than there are chunks (a 2-chunk note
// cannot have 5 topics).
export function topicRange(chunkCount: number): { min: number; max: number } {
  return { min: Math.min(TOPICS_MIN, chunkCount), max: Math.min(TOPICS_MAX, chunkCount) };
}

export function topicInstructions(chunkCount: number): string {
  const { min, max } = topicRange(chunkCount);
  const count = min === max ? `exactly ${min}` : `between ${min} and ${max}`;
  return [
    "You group a student's study notes into topics for revision.",
    `Make ${count} topics. Each numbered excerpt belongs to exactly one topic; list every excerpt once.`,
    'Topics follow the subject matter (for example "Second law of thermodynamics"), not the document',
    'structure: no "Introduction", "Summary", "Miscellaneous" or "Chapter 2".',
    'Use only what the excerpts say. Write names and summaries in the language of the excerpts.',
  ].join(' ');
}

// Which chunks the prompt shows (0-based indexes). All of them while each still gets
// MIN_PREVIEW_CHARS; for a long document an evenly spaced sample (about 107). A chunk left out
// still gets a topic: assignChunks() gives it the closest one by meaning.
export function excerptsToShow(chunkCount: number): number[] {
  const fit = Math.floor(PROMPT_BUDGET_CHARS / (MIN_PREVIEW_CHARS + LINE_OVERHEAD));
  const shown = Math.min(chunkCount, fit);
  return Array.from({ length: shown }, (_, k) => Math.floor((k * chunkCount) / shown));
}

// "[3] (p. 4-5) The Krebs cycle ..." for every shown chunk, each preview as long as the budget
// allows. The model sees the excerpts numbered 1, 2, 3...; `shown` maps those numbers back to chunks.
// Repeated at the end of the prompt, after the excerpts: on 2026-12-15 Groq named the topics of an
// English PDF in German although the instructions asked for "the language of the excerpts" (models
// follow a rule placed after the content more reliably; Phase 4 found the same for answer style).
export const LANGUAGE_REMINDER = 'Write every name, summary, question and answer in the same language as the excerpts above.';

export function topicPrompt(title: string, chunks: ChunkForTopics[]): { prompt: string; shown: number[] } {
  const shown = excerptsToShow(chunks.length);
  const perChunk = Math.max(
    MIN_PREVIEW_CHARS,
    Math.min(MAX_PREVIEW_CHARS, Math.floor(PROMPT_BUDGET_CHARS / Math.max(shown.length, 1)) - LINE_OVERHEAD),
  );
  const lines = shown.map((index, k) => {
    const c = chunks[index]!;
    const pages = c.pageStart === c.pageEnd ? `p. ${c.pageStart}` : `p. ${c.pageStart}-${c.pageEnd}`;
    return `[${k + 1}] (${pages}) ${preview(c.text, perChunk)}`;
  });
  return { prompt: `Document: "${title}"\n\nExcerpts:\n${lines.join('\n')}\n\n${LANGUAGE_REMINDER}`, shown };
}

function preview(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.lastIndexOf(' ', max);
  return `${flat.slice(0, cut > max / 2 ? cut : max)}…`;
}

// Models make small mistakes: an empty or very long name, the same topic twice, excerpt numbers
// that do not exist, too many topics. Fix what can be fixed, drop the rest.
// `shown` is topicPrompt's map from excerpt number (1-based) to chunk index.
export function cleanGrouping(answer: TopicGrouping, shown: number[], chunkCount: number): CleanTopic[] {
  const byName = new Map<string, CleanTopic>();
  for (const topic of answer.topics) {
    const name = shorten(topic.name, 80);
    if (!name) continue;
    // Excerpts are numbered from 1 in the prompt; chunks from 0 in code.
    const claims = topic.excerpts.filter((n) => Number.isInteger(n) && n >= 1 && n <= shown.length).map((n) => shown[n - 1]!);
    const same = byName.get(name.toLowerCase());
    if (same) same.claims.push(...claims); // the same topic twice: merge
    else byName.set(name.toLowerCase(), { name, summary: shorten(topic.summary, 300), claims });
  }
  return [...byName.values()].slice(0, topicRange(chunkCount).max);
}

function shorten(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

// Every chunk gets exactly one topic, chosen by meaning: the topic whose embedding is closest to
// the chunk's (dot product of normalized vectors = cosine similarity). Only topics that listed the
// chunk compete for it; a chunk no topic listed can go to any topic.
export function assignChunks(chunkVectors: number[][], topicVectors: number[][], claims: number[][]): number[] {
  const claimants = chunkVectors.map(() => [] as number[]);
  claims.forEach((chunkIndexes, topic) => {
    for (const i of new Set(chunkIndexes)) claimants[i]?.push(topic);
  });
  return chunkVectors.map((vector, i) => {
    const candidates = claimants[i]!.length > 0 ? claimants[i]! : topicVectors.map((_, t) => t);
    let best = candidates[0]!;
    for (const t of candidates) if (dot(vector, topicVectors[t]!) > dot(vector, topicVectors[best]!)) best = t;
    return best;
  });
}

// Drops topics that ended up with no chunks and numbers the rest in order of appearance, so
// topic 0 is the one the document starts with.
export function finalizeTopics(topics: CleanTopic[], chunkTopic: number[]): TopicResult {
  const order: number[] = [];
  for (const t of chunkTopic) if (!order.includes(t)) order.push(t);
  return {
    topics: order.map((t) => ({ name: topics[t]!.name, summary: topics[t]!.summary })),
    chunkTopic: chunkTopic.map((t) => order.indexOf(t)),
  };
}

function dot(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}
