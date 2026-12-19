import { SAME_LANGUAGE_REMINDER } from '../generation/language.ts';
import {
  assignChunks, cleanGrouping, excerptsToShow, finalizeTopics, topicInstructions, topicPrompt, topicRange } from './grouping.ts';

const topic = (name: string, excerpts: number[], summary = `About ${name}.`) => ({ name, summary, excerpts });

describe('topicRange', () => {
  it('asks for 5 to 15 topics, never more than there are chunks', () => {
    expect(topicRange(40)).toEqual({ min: 5, max: 15 });
    expect(topicRange(8)).toEqual({ min: 5, max: 8 });
    expect(topicRange(2)).toEqual({ min: 2, max: 2 });
    expect(topicInstructions(2)).toContain('exactly 2 topics');
    expect(topicInstructions(40)).toContain('between 5 and 15 topics');
  });
});

describe('topicPrompt', () => {
  it('numbers the excerpts from 1, with their pages, as short one-line previews', () => {
    const { prompt, shown } = topicPrompt('Thermo', [
      { text: 'Entropy\n\nmeasures   disorder.', pageStart: 1, pageEnd: 1 },
      { text: 'word '.repeat(300), pageStart: 2, pageEnd: 3 },
    ]);
    expect(shown).toEqual([0, 1]);
    expect(prompt).toContain('Document: "Thermo"');
    expect(prompt).toContain('[1] (p. 1) Entropy measures disorder.');
    const second = prompt.split('\n').find((l) => l.startsWith('[2]'))!;
    expect(second.startsWith('[2] (p. 2-3) word word')).toBe(true);
    expect(second.length).toBeLessThan(420); // shortened to about 400 characters
    expect(second.endsWith('…')).toBe(true);
    expect(prompt.endsWith(SAME_LANGUAGE_REMINDER)).toBe(true); // last, after the excerpts ("word word" is no language)
  });

  // The 27-page PDF that Groq refused had 82 chunks: 33,618 characters at 400 per preview.
  it('stays within the size budget however long the document is', () => {
    const chunk = (i: number) => ({ text: `excerpt ${i} ${'word '.repeat(300)}`, pageStart: i, pageEnd: i + 1 });
    for (const count of [82, 107, 300, 2000]) {
      const { prompt } = topicPrompt('Long', Array.from({ length: count }, (_, i) => chunk(i)));
      expect(prompt.length).toBeLessThanOrEqual(15_200); // the budget plus the title and language lines
    }
  });
});

describe('excerptsToShow', () => {
  it('shows every chunk while they fit, then an evenly spaced sample from start to end', () => {
    expect(excerptsToShow(3)).toEqual([0, 1, 2]);
    expect(excerptsToShow(107)).toHaveLength(107);
    const sample = excerptsToShow(1000);
    expect(sample).toHaveLength(107);
    expect(sample[0]).toBe(0);
    expect(sample.at(-1)).toBeGreaterThan(985);
    expect(new Set(sample).size).toBe(107); // no chunk twice
  });
});

describe('cleanGrouping', () => {
  it('turns 1-based excerpt numbers into chunk indexes and drops ones that do not exist', () => {
    const [t] = cleanGrouping({ topics: [topic('Entropy', [1, 3, 0, 7, 2.5])] }, [0, 1, 2], 3);
    expect(t!.claims).toEqual([0, 2]);
  });

  it('maps excerpt numbers through the sample shown to the model', () => {
    const [t] = cleanGrouping({ topics: [topic('Entropy', [1, 2, 3])] }, [0, 10, 20], 30);
    expect(t!.claims).toEqual([0, 10, 20]);
  });

  it('merges a topic named twice, drops empty names, trims long ones', () => {
    const topics = cleanGrouping(
      { topics: [topic('Entropy', [1]), topic('  ', [2]), topic('entropy', [2]), topic('x'.repeat(100), [3])] },
      [0, 1, 2],
      3,
    );
    expect(topics.map((t) => t.claims)).toEqual([[0, 1], [2]]);
    expect(topics[1]!.name.length).toBe(80);
  });

  it('keeps at most as many topics as allowed', () => {
    const many = Array.from({ length: 20 }, (_, i) => topic(`Topic ${i}`, [i + 1]));
    const all = (n: number) => Array.from({ length: n }, (_, i) => i);
    expect(cleanGrouping({ topics: many }, all(40), 40)).toHaveLength(15);
    expect(cleanGrouping({ topics: many }, all(3), 3)).toHaveLength(3);
  });
});

describe('assignChunks', () => {
  // 2-number "vectors": topic 0 points right, topic 1 points up.
  const topicVectors = [
    [1, 0],
    [0, 1],
  ];

  it('gives a chunk listed by one topic to that topic, even if another is closer', () => {
    expect(assignChunks([[0, 1]], topicVectors, [[0], []])).toEqual([0]);
  });

  it('settles a chunk listed by two topics, or by none, by meaning', () => {
    const chunks = [
      [0.9, 0.1], // listed by both: closer to topic 0
      [0.2, 0.8], // listed by none: closer to topic 1
    ];
    expect(assignChunks(chunks, topicVectors, [[0], [0]])).toEqual([0, 1]);
  });
});

describe('finalizeTopics', () => {
  it('drops topics without chunks and orders the rest by first appearance', () => {
    const topics = [
      { name: 'A', summary: '', claims: [] },
      { name: 'B', summary: '', claims: [] },
      { name: 'C', summary: '', claims: [] },
    ];
    const result = finalizeTopics(topics, [2, 2, 0, 2]); // B has no chunks; C comes first
    expect(result.topics.map((t) => t.name)).toEqual(['C', 'A']);
    expect(result.chunkTopic).toEqual([0, 0, 1, 0]);
  });
});
