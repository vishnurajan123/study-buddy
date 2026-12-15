import { CHAT_QUESTION_MAX_CHARS } from 'core';
import { cleanRewrite, fallbackQuery, isFollowUp, messageText, REWRITE_HISTORY, rewritePrompt } from './rewrite.ts';

const user = (text: string) => ({ role: 'user' as const, parts: [{ type: 'text', text }] });
const tutor = (text: string) => ({ role: 'assistant' as const, parts: [{ type: 'text', text }] });
const notInNotesCard = { role: 'assistant' as const, parts: [{ type: 'data-not-in-notes' }] };

describe('isFollowUp', () => {
  it('is false for the first question, true once the student asked before', () => {
    expect(isFollowUp([user('What is ATP?')])).toBe(false);
    expect(isFollowUp([user('What is ATP?'), tutor('Energy [p.2].'), user('Where is it made?')])).toBe(true);
  });
});

describe('rewritePrompt', () => {
  it('lists the conversation, citations removed, then the question to rewrite', () => {
    expect(rewritePrompt([user('What is ATP?'), tutor('The energy currency of cells [p.2] [p.3].'), user('Where is it made?')])).toBe(
      'Student: What is ATP?\nTutor: The energy currency of cells .\nQUESTION TO REWRITE: Where is it made?',
    );
  });

  it('shows a "not in your notes" answer, cuts long answers, keeps only recent messages', () => {
    const long = 'x'.repeat(500);
    const old = Array.from({ length: 10 }, (_, i) => user(`old ${i}`));
    const prompt = rewritePrompt([...old, user('Who found it?'), notInNotesCard, user('And ATP?'), tutor(long), user('Why?')]);
    const lines = prompt.split('\n');
    expect(lines).toHaveLength(REWRITE_HISTORY + 1);
    expect(lines).toContain('Tutor: (not in the notes)');
    expect(lines).toContain(`Tutor: ${'x'.repeat(400)}...`);
    expect(lines.at(-1)).toBe('QUESTION TO REWRITE: Why?');
  });
});

describe('cleanRewrite', () => {
  it('keeps the first line, without a label or quotes', () => {
    expect(cleanRewrite('Where is ATP made?')).toBe('Where is ATP made?');
    expect(cleanRewrite('"Where is ATP made?"\nBecause "it" means ATP.')).toBe('Where is ATP made?');
    expect(cleanRewrite('Question: Where is ATP made?')).toBe('Where is ATP made?');
  });

  it('refuses an empty or far too long reply', () => {
    expect(cleanRewrite('  ')).toBeUndefined();
    expect(cleanRewrite('a'.repeat(CHAT_QUESTION_MAX_CHARS + 1))).toBeUndefined();
  });
});

describe('fallbackQuery and messageText', () => {
  it('joins the last two questions', () => {
    expect(fallbackQuery([user('one'), tutor('a'), user('What is ATP?'), tutor('b'), user('Where?')])).toBe('What is ATP? Where?');
  });

  it('reads only text parts', () => {
    expect(messageText({ role: 'assistant', parts: [{ type: 'data-sources' }, { type: 'text', text: ' Hi ' }] })).toBe('Hi');
  });
});
