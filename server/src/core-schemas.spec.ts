import { z } from 'zod';
import {
  cardGenerationSchema,
  createCardSchema,
  createQuizSchema,
  quizGenerationSchema,
  topicGroupingSchema,
  updateCardSchema,
} from 'core';

// The core schemas that carry rules of their own. Plain shapes (DTOs) are checked by every e2e test
// that parses a response with them.

// What the model is sent: the Zod schema turned into JSON Schema. Groq's structured output refuses
// a schema unless every object says "additionalProperties": false and lists all its keys as
// required (topics hit this in Phase 3). Walks the whole schema and checks every object.
function objectsOf(schema: unknown): Record<string, unknown>[] {
  if (Array.isArray(schema)) return schema.flatMap(objectsOf);
  if (!schema || typeof schema !== 'object') return [];
  const node = schema as Record<string, unknown>;
  const own = node.type === 'object' ? [node] : [];
  return [...own, ...Object.values(node).flatMap(objectsOf)];
}

describe('schemas sent to the language model', () => {
  it.each([
    ['topics', topicGroupingSchema],
    ['cards', cardGenerationSchema],
    ['quiz', quizGenerationSchema],
  ])('%s: every object is closed and requires all its keys (Groq strict mode)', (_name, schema) => {
    const objects = objectsOf(z.toJSONSchema(schema));
    expect(objects.length).toBeGreaterThanOrEqual(2); // the answer and one item
    for (const o of objects) {
      expect(o.additionalProperties).toBe(false);
      expect(new Set(o.required as string[])).toEqual(new Set(Object.keys(o.properties as object)));
    }
  });

  it('accepts what a model might get slightly wrong, so the server can drop single items', () => {
    // A 5-option MCQ with an out-of-range answer is still valid JSON for the schema: one bad
    // question must not fail the whole quiz. The server's cleaning step drops it.
    const answer = {
      questions: [
        { type: 'mcq', prompt: 'Q', options: ['a', 'b', 'c', 'd', 'e'], correctIndex: 9, explanation: '', excerpt: 99, page: -1, quote: 'not in the notes', difficulty: 'easy' },
      ],
    };
    expect(quizGenerationSchema.safeParse(answer).success).toBe(true);
    // ...but not a different shape: that is a malformed answer (retried once, then skipped).
    expect(quizGenerationSchema.safeParse({ questions: [{ prompt: 'Q' }] }).success).toBe(false);
    expect(cardGenerationSchema.safeParse({ cards: [{ front: 'Q', back: 'A', excerpt: 1, page: 2, quote: 'q', extra: true }] }).success).toBe(false);
  });
});

describe('request schemas', () => {
  const topicId = '0b9c6a3e-6f0e-4c55-9c38-2f7f6a0f1d11';

  it('createCardSchema trims both sides and refuses empty or too long ones', () => {
    expect(createCardSchema.parse({ topicId, front: '  What is ATP? ', back: ' Energy. ' })).toMatchObject({
      front: 'What is ATP?',
      back: 'Energy.',
    });
    expect(createCardSchema.safeParse({ topicId, front: '   ', back: 'x' }).success).toBe(false);
    expect(createCardSchema.safeParse({ topicId, front: 'x'.repeat(301), back: 'x' }).success).toBe(false);
  });

  it('updateCardSchema needs at least one side', () => {
    expect(updateCardSchema.safeParse({}).success).toBe(false);
    expect(updateCardSchema.parse({ back: 'New answer' })).toEqual({ back: 'New answer' });
  });

  it('createQuizSchema takes 1 to 5 different topics', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `0b9c6a3e-6f0e-4c55-9c38-2f7f6a0f1d1${i}`);
    expect(createQuizSchema.safeParse({ topicIds: ids(1) }).success).toBe(true);
    expect(createQuizSchema.safeParse({ topicIds: [] }).success).toBe(false);
    expect(createQuizSchema.safeParse({ topicIds: ids(6) }).success).toBe(false);
    expect(createQuizSchema.safeParse({ topicIds: [topicId, topicId] }).success).toBe(false);
  });
});
