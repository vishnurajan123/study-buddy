import type { Queue } from 'bullmq';
import { addAgain } from '../queue/add-again.ts';

// The queue's name and the shape of its jobs, shared by the producer (DocumentsService, which adds
// a job after an upload) and the consumer (IngestionProcessor, which runs it).

export const INGESTION_QUEUE = 'ingestion';

export type IngestionJob = { documentId: string };

// Retries are for surprises (database briefly down, out of memory). A broken file is not retried:
// IngestionService marks it failed at once. After the last attempt the document is marked failed.
export const INGESTION_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2000 }, // wait 2 s, then 4 s
  removeOnComplete: 100, // keep the last 100 finished jobs in Redis (for debugging), drop older ones
  removeOnFail: 500,
} as const;

// Queues a document that may have been processed before (recovery on start-up, "Find topics").
// The job id is the document id; addAgain() removes last time's finished job first.
export async function queueAgain(queue: Queue<IngestionJob>, documentId: string): Promise<void> {
  await addAgain(queue, 'process', { documentId }, documentId);
}

export const PROCESSING_FAILED_MESSAGE = 'Something went wrong while processing this file. Try uploading it again.';
