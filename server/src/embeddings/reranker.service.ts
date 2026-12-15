import { resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AutoModelForSequenceClassification, AutoTokenizer, type PreTrainedModel, type PreTrainedTokenizer } from '@huggingface/transformers';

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
// questions. It is the slowest per excerpt, so only the top 10 candidates are reranked (~1.2 s).
// RERANKER_MODEL in .env picks another one (for bun run eval comparisons).
export const DEFAULT_RERANKER_MODEL = 'mixedbread-ai/mxbai-rerank-xsmall-v1';

const BATCH_SIZE = 8; // pairs per model run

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
        AutoModelForSequenceClassification.from_pretrained(this.modelId, { ...options, dtype: 'q8' }),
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
  async score(question: string, texts: string[]): Promise<number[]> {
    const { tokenizer, model } = await this.load();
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
