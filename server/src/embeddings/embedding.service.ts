import { resolve } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';
import { oneAtATime } from './one-at-a-time.ts';
import { onnxSessionOptions } from './session-options.ts';

// Embeddings (SRS 8.1, FR-4): text -> a list of 384 numbers (a "vector") that captures its meaning.
// Texts about the same idea get vectors that point the same way, even with different words
// ("entropy rises" ~ "disorder increases"). Phase 4's search compares the question's vector with
// every chunk's vector; pgvector stores them and finds the closest.
//
// The model runs here, on this machine (NFR-10: no notes leave it for this step, no API key, free):
// - bge-small-en-v1.5: a small (33M parameters) English embedding model that does well on search.
//   "Xenova/..." is the same model converted to ONNX, the format transformers.js runs.
// - dtype 'q8': weights stored as 8-bit integers instead of 32-bit floats. 4x smaller download
//   (34 MB) and faster on a CPU, with almost the same search quality.
// - transformers.js runs it with onnxruntime-node, a native library (C++), outside the JS thread:
//   the API keeps answering requests while a document is embedded.
//
// The model is downloaded from Hugging Face on first use into MODELS_DIR (default server/models,
// gitignored) and loaded from there afterwards.
export const EMBEDDING_MODEL = 'Xenova/bge-small-en-v1.5';
export const EMBEDDING_DIMENSIONS = 384;

// bge models want this in front of a search *question* (not in front of the chunks). Phase 4 uses it.
export const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';

// Chunks per model call: bigger batches are faster, up to a point, and use more memory. Measured
// 2026-12-19 in the API container (2 CPUs, arena off), 48 chunks of ~480 tokens: batch 16 peaked at
// 596 MB, batch 8 at 446 MB. 16 stays: it fits, and the q8 model's results shift slightly with the
// batch (see reranker.service.ts), so changing it would change every stored vector.
const BATCH_SIZE = 4;

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private model?: Promise<FeatureExtractionPipeline>;

  constructor(private readonly config: ConfigService) {}

  // Loads the model once, on first use (a few seconds; longer the very first time, to download it).
  // Keeping the promise means two jobs arriving together share one load.
  private load(): Promise<FeatureExtractionPipeline> {
    this.model ??= (async () => {
      const started = Date.now();
      const model = await pipeline('feature-extraction', EMBEDDING_MODEL, {
        dtype: 'q8',
        cache_dir: resolve(this.config.get('MODELS_DIR', 'models')),
        session_options: onnxSessionOptions(this.config), // threads + memory arena: see session-options.ts
      });
      this.logger.log(`Loaded ${EMBEDDING_MODEL} in ${Date.now() - started} ms`);
      return model;
    })().catch((err: unknown) => {
      this.model = undefined; // let the next call try again (e.g. the download failed)
      throw err;
    });
    return this.model;
  }

  // For the chunker: how many tokens the model sees in one word. Chunks are sized with it, so
  // none goes over the model's 512-token limit.
  async tokenCounter(): Promise<(word: string) => number> {
    const { tokenizer } = await this.load();
    return (word) => tokenizer.tokenize(word).length;
  }

  // One vector per text, in the same order. Vectors are normalized (length 1), so the closeness of
  // two vectors is just their dot product (cosine similarity).
  async embed(texts: string[]): Promise<number[][]> {
    const model = await this.load();
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      // pooling 'cls': bge's vector for a text is the model's output at its first ([CLS]) token.
      // oneAtATime: one model run in the process at a time, to bound memory (see one-at-a-time.ts).
      const output = await oneAtATime(() => model(texts.slice(i, i + BATCH_SIZE), { pooling: 'cls', normalize: true }));
      vectors.push(...(output.tolist() as number[][]));
    }
    return vectors;
  }
}
