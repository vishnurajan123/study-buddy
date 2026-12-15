import type { Queue } from 'bullmq';

// Adds a job whose id is the id of the thing it works on (a document, a topic), so the same thing
// can never be queued twice at once. BullMQ silently ignores add() for an id it still keeps, and it
// keeps finished and failed jobs for a while (removeOnComplete / removeOnFail): a job from last
// time would block the new one. So a finished or failed job is removed first. A waiting or running
// job is left alone: the work is already on its way.
export async function addAgain<T>(queue: Queue<T>, name: string, data: T, jobId: string): Promise<void> {
  const old = await queue.getJob(jobId);
  if (old && ((await old.isCompleted()) || (await old.isFailed()))) await old.remove();
  // BullMQ types the job name and data per queue; this helper works for any queue.
  await (queue as Queue).add(name, data, { jobId });
}
