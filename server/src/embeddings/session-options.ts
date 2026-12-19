import { availableParallelism, cpus } from 'node:os';
import type { ConfigService } from '@nestjs/config';

type SessionOptions = { intraOpNumThreads?: number; interOpNumThreads?: number; enableCpuMemArena?: boolean; enableMemPattern?: boolean };

// How ONNX Runtime (the C++ engine under transformers.js) runs both local models.
//
// 1. Threads. ONNX Runtime starts one thread per CPU core it sees, and inside a container it sees
//    the host's cores, not the container's share. Measured 2026-12-19 in the API container limited
//    to 2 CPUs (what Railway's trial gives) on a 16-core machine, reranking 10 excerpts:
//      16 threads (the default)   31 s   (the threads wait for CPU time they are not given)
//       2 threads                  2.6 s
//       1 thread                   3.2 s
//    availableParallelism() reads the container's CPU limit (2 there). Without a limit (this laptop)
//    it counts logical CPUs (16, two per core), which is too many: the eval then took minutes per
//    question. So the thread count is set only when a limit is lower than the machine's CPU count;
//    otherwise ONNX Runtime's own default (one per physical core) stays.
//    interOpNumThreads 1: our models are one chain of steps, there is nothing to run side by side.
//
// 2. Memory arena. By default ONNX Runtime keeps memory it got for one run reserved for the next,
//    so later runs skip asking the operating system again. Fast, but it only grows. Measured on
//    2026-12-19 (Windows, both models, batches like the app's):
//      arena on  (ONNX_MEMORY_ARENA=on)    peak 1,556 MB   rerank 10: 0.9 s   eval median 1.4 s
//      arena off (default)                 peak   495 MB   rerank 10: 1.5 s   eval median 2.5 s
//    Search quality is the same either way (eval @5 93%, @1 90%, MRR 0.91). 1.5 GB does not fit
//    the 1 GB a trial service gets, so the arena is off unless ONNX_MEMORY_ARENA=on.
//    enableMemPattern (pre-planning memory for one input shape) goes with it: our inputs change
//    size every run, so the plan is rarely reused anyway.
export function onnxSessionOptions(config: ConfigService): SessionOptions {
  const limit = availableParallelism();
  const threads = limit < cpus().length ? { intraOpNumThreads: limit, interOpNumThreads: 1 } : {};
  return config.get('ONNX_MEMORY_ARENA', 'off') === 'on' ? threads : { ...threads, enableCpuMemArena: false, enableMemPattern: false };
}
