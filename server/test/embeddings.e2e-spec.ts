import { ConfigService } from '@nestjs/config';
import { CHUNK_TOKENS, chunkPages } from '../src/ingestion/chunk.ts';
import { EMBEDDING_DIMENSIONS, EmbeddingService, QUERY_PREFIX } from '../src/embeddings/embedding.service.ts';

// The real model (bge-small-en-v1.5), not a fake: these tests check what the rest of the app
// relies on. The first run downloads the model (about 34 MB) into server/models.
describe('EmbeddingService (real model)', () => {
  const service = new EmbeddingService(new ConfigService());
  const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i]!, 0);

  it('gives normalized 384-number vectors, one per text, in order', async () => {
    const vectors = await service.embed(['Entropy always increases.', 'Mitochondria make ATP.']);
    expect(vectors).toHaveLength(2);
    for (const v of vectors) {
      expect(v).toHaveLength(EMBEDDING_DIMENSIONS);
      expect(Math.sqrt(dot(v, v))).toBeCloseTo(1, 3); // length 1
    }
  });

  it('puts a question closest to the chunk that answers it', async () => {
    const chunks = [
      'In an isolated system the total entropy never decreases; it stays constant only in reversible processes.',
      'Mitochondria produce ATP through oxidative phosphorylation on the inner membrane.',
      'The French Revolution began in 1789 with the storming of the Bastille.',
    ];
    const [question, ...vectors] = await service.embed([
      `${QUERY_PREFIX}What happens to disorder in a closed-off system over time?`,
      ...chunks,
    ]);
    const scores = vectors.map((v) => dot(question!, v));
    expect(scores.indexOf(Math.max(...scores))).toBe(0);
  });

  it('chunks of jargon-heavy notes fit the token limit when measured whole', async () => {
    // 350 words of this measured 782 tokens: a word count would have overflowed the model.
    const sentence =
      'The Krebs cycle oxidises acetyl-CoA to CO2, producing NADH and FADH2 (electron carriers) for oxidative phosphorylation. ';
    const countTokens = await service.tokenCounter();
    const chunks = chunkPages([{ page: 1, text: sentence.repeat(80) }], { countTokens });
    expect(chunks.length).toBeGreaterThan(1);
    // Counting word by word must match counting the whole chunk, or the limit would be a guess.
    for (const c of chunks) expect(countTokens(c.text)).toBeLessThanOrEqual(CHUNK_TOKENS);
  });
});
