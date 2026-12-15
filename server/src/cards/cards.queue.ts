import type { Queue } from 'bullmq';
import { addAgain } from '../queue/add-again.ts';

// The "cards" queue: one job per topic whose flashcards the student asked for (FR-15).
export const CARDS_QUEUE = 'cards';

export type CardsJob = { topicId: string };

// One attempt only. The model call already falls back from Groq to Gemini to OpenRouter, each with
// its own retry; trying the whole job again would only spend more free quota on the same error.
// The student sees "failed" and can ask again.
export const CARDS_JOB_OPTIONS = {
  attempts: 1,
  removeOnComplete: 100,
  removeOnFail: 500,
} as const;

// The job id is the topic id: a topic cannot have two card jobs at once.
export async function queueCards(queue: Queue<CardsJob>, topicId: string): Promise<void> {
  await addAgain(queue, 'generate', { topicId }, topicId);
}
