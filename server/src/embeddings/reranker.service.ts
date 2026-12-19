import { resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AutoModelForSequenceClassification, AutoTokenizer, type PreTrainedModel, type PreTrainedTokenizer } from '@huggingface/transformers';
import { oneAtATime } from './one-at-a-time.ts';
import { onnxSessionOptions } from './session-options.ts';

// The reranker (SRS 8.2 step 4): reads the question and one excerpt *together* and scores how well
// the excerpt answers it.
//
// Why a second model when we already have embeddings? The embedding model turns the question and
// each excerpt into vectors *separately* (a "bi-encoder"); comparing two vectors is cheap, so it can
// look at every chunk, but it never sees the two texts side by side. A "cross-encoder" sees both at
// once and notices whether the excerpt actually answers the question, not just whether it is about
// the same thing. It is far slower (one full model run per pair), so it only reorders the ~30
// candidates that search found: search for recall, rerank for precision.
//
// Output: one number per pair (a logit). sigmoid() turns it into 0..1: about how likely the excerpt
// is relevant. That score also drives the "not in your notes" gate.
//
// Which model: measured on the eval set (2026-12-11, 30 questions, q8 on this laptop's CPU):
//
//   model                        size    per excerpt   hit rate@5   @1      MRR
//   (none: vector + keyword)                           27/30        20/30   0.77
//   ms-marco-MiniLM-L-6-v2       23 MB    ~25 ms       25/30        21/30   0.78
//   bge-reranker-base (the SRS) 279 MB   ~95 ms       27/30        15/30   0.66
//   mxbai-rerank-xsmall-v1       92 MB   ~124 ms       28/30        27/30   0.91
//
// mxbai-rerank-xsmall-v1 (mixedbread.ai, Apache 2.0) puts the right page first for 27 of 30
// questions (batch 8; with batch 1, below, 25). It is the slowest per excerpt, so only the top 10
// candidates are reranked (~1.2 to 2.2 s).
// RERANKER_MODEL in .env picks another one (for bun run eval comparisons).
export const DEFAULT_RERANKER_MODEL = 'mixedbread-ai/mxbai-rerank-xsmall-v1';

// Pairs per model run: one. Measured 2026-12-19 (eval on this laptop; memory in the API container,
// 2 CPUs, ONNX memory arena off, 10 excerpts of ~480 tokens):
//
//   batch   peak memory   eval hit rate@5   @1      MRR    rerank time (laptop eval median)
//   8       1,045 MB      28/30             27/30   0.91   3.2 s
//   4         895 MB      28/30             26/30   0.89
//   2         608 MB      28/30             25/30   0.88   3.5 s
//   1         594 MB      28/30             25/30   0.88   2.2 s
//
// Why the score depends on the batch at all: 'q8' models turn each step's numbers into 8-bit
// integers using a scale taken from the whole batch, padding included, so an excerpt scores a
// little differently next to other excerpts. Batch 1 scores every excerpt on its own, the same
// way every time. Batch 8's better first place on 30 questions (2 more) is partly that noise, and
// it does not fit in the 1 GB a hosted service gets. Hit rate@5 (the right page among the 5
// excerpts the answer is written from) is the same for all four.
const BATCH_SIZE = 1;

@Injectable()
export class RerankerService {
  private readonly logger = new Logger(RerankerService.name);
  private loaded?: Promise<{ tokenizer: PreTrainedTokenizer; model: PreTrainedModel }>;
  readonly modelId: string;

  constructor(private readonly config: ConfigService) {
    this.modelId = config.get('RERANKER_MODEL', DEFAULT_RERANKER_MODEL);
  }

  // Loads once, on first use, like EmbeddingService (downloaded to MODELS_DIR the very first time).
  private load() {
    this.loaded ??= (async () => {
      const started = Date.now();
      const options = { cache_dir: resolve(this.config.get('MODELS_DIR', 'models')) };
      const [tokenizer, model] = await Promise.all([
        AutoTokenizer.from_pretrained(this.modelId, options),
        AutoModelForSequenceClassification.from_pretrained(this.modelId, { ...options, dtype: 'q8', session_options: onnxSessionOptions(this.config) }),
      ]);
      this.logger.log(`Loaded ${this.modelId} in ${Date.now() - started} ms`);
      return { tokenizer, model };
    })().catch((err: unknown) => {
      this.loaded = undefined;
      throw err;
    });
    return this.loaded;
  }

  // One score (0..1) per text, in the same order: how well it answers the question.
  // The whole call holds the model lock (one-at-a-time.ts): a question's ~10 excerpts in one go,
  // instead of waiting behind a document's embedding batch once per excerpt.
  async score(question: string, texts: string[]): Promise<number[]> {
    const { tokenizer, model } = await this.load();
    return oneAtATime(() => this.run(tokenizer, model, question, texts));
  }

  private async run(tokenizer: PreTrainedTokenizer, model: PreTrainedModel, question: string, texts: string[]): Promise<number[]> {
    const scores: number[] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      // Each pair becomes one input: [CLS] question [SEP] excerpt [SEP]. truncation: an excerpt is
      // up to 480 tokens, so question + excerpt can pass the model's 512 limit; the end is cut.
      const inputs = tokenizer(batch.map(() => question), { text_pair: batch, padding: true, truncation: true });
      const { logits } = (await model(inputs)) as { logits: { tolist(): number[][] } };
      scores.push(...logits.tolist().map(([logit]) => sigmoid(logit!)));
    }
    return scores;
  }
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}
