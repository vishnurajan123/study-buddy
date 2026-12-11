import { parseCitations } from 'core';
import { CHAT_INSTRUCTIONS, chatPrompt, isReferenceTopic, lastQuestion, pageTag, unsupportedPages } from './prompt.ts';
import type { SearchHit } from './search.service.ts';

const hit = (title: string, pageStart: number, pageEnd: number, text: string): SearchHit => ({
  id: 'id',
  documentId: 'doc',
  documentTitle: title,
  pageStart,
  pageEnd,
  text,
  topicId: null,
  distance: 0.2,
});

describe('chatPrompt', () => {
  it('tags each excerpt with its document and pages, then asks the question in the chosen style', () => {
    const prompt = chatPrompt('What is entropy?', [hit('Entropy', 3, 3, 'Text A.'), hit('Thermo', 4, 5, 'Text B.')]);
    expect(prompt).toBe(
      'CONTEXT\n[Source 1] Entropy, p.3\nText A.\n\n[Source 2] Thermo, p.4-5\nText B.\n\nQUESTION\nWhat is entropy?' +
        '\n\nANSWER STYLE\nClear and complete, but no longer than the question needs.',
    );
  });

  it('asks for the simpler style in "explain like I\'m new" mode', () => {
    expect(chatPrompt('Why?', [], true)).toMatch(/ANSWER STYLE\nExplain like I'm new: .*analogy/);
  });

  it('writes one page or a range', () => {
    expect(pageTag(7, 7)).toBe('p.7');
    expect(pageTag(7, 8)).toBe('p.7-8');
  });
});

describe('CHAT_INSTRUCTIONS', () => {
  it('holds the grounding rules and the exact "not in your notes" sentence', () => {
    expect(CHAT_INSTRUCTIONS).toContain('Answer ONLY from the CONTEXT');
    expect(CHAT_INSTRUCTIONS).toContain(`reply exactly "Your notes don't cover this."`);
  });
});

describe('isReferenceTopic', () => {
  it('spots reference lists and link sections, not study topics', () => {
    expect(['References and bibliography', 'External resources on fermentation', 'Further reading'].map(isReferenceTopic)).toEqual([true, true, true]);
    expect(['Krebs cycle', 'Electron transport chain', 'Referencing styles in essays'].map(isReferenceTopic)).toEqual([false, false, false]);
  });
});

describe('lastQuestion', () => {
  const text = (role: 'user' | 'assistant', value: string) => ({ role, parts: [{ type: 'text', text: value }] });

  it("returns the last message's text when it is the user's", () => {
    expect(lastQuestion([text('user', 'First?'), text('assistant', 'Answer.'), text('user', '  Second?  ')])).toBe('Second?');
  });

  it('ignores parts that are not text', () => {
    expect(lastQuestion([{ role: 'user', parts: [{ type: 'data-sources' }, { type: 'text', text: 'Why?' }] }])).toBe('Why?');
  });

  it('refuses a conversation that does not end with a question', () => {
    expect(lastQuestion([text('user', 'Hi'), text('assistant', 'Hello')])).toBeUndefined();
    expect(lastQuestion([text('user', '   ')])).toBeUndefined();
    expect(lastQuestion([])).toBeUndefined();
  });
});

describe('parseCitations (core)', () => {
  it('finds page tags in the forms models write them', () => {
    const text = 'Heat flows [p.4]. Both [p.4] [p.5]. A range [p.6-7], [pp. 8–10], a list [p. 2, p. 11].';
    expect(parseCitations(text).map((c) => c.pages)).toEqual([[4], [4], [5], [6, 7], [8, 9, 10], [2, 11]]);
  });

  it('gives the position of each tag, so the page can replace it with a link', () => {
    const text = 'See [p.12] here';
    const [citation] = parseCitations(text);
    expect(text.slice(citation!.index, citation!.index + citation!.length)).toBe('[p.12]');
  });

  it('ignores brackets that are not page tags', () => {
    expect(parseCitations('Footnote [1], a [note], a page [p.x]')).toEqual([]);
  });

  it('reads the CJK brackets gpt-oss models write', () => {
    expect(parseCitations('About 30 ATP\u3010p.7\u3011 \u3010p.5-6\u3011.').map((c) => c.pages)).toEqual([[7], [5, 6]]);
  });
});

describe('unsupportedPages', () => {
  it('lists cited pages that no retrieved excerpt covers (NFR-3)', () => {
    const sources = [hit('A', 3, 4, ''), hit('B', 10, 10, '')];
    expect(unsupportedPages([3, 4, 10], sources)).toEqual([]);
    expect(unsupportedPages([2, 4, 11], sources)).toEqual([2, 11]);
  });
});
