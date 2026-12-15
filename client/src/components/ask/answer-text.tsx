import type { ReactNode } from 'react';
import { claimBefore, parseCitations, sourceForCitation, type ChatSource } from 'core';
import { Citation } from '@/components/ui/citation';

// The text of an answer, laid out like the Figma "Answer card": paragraphs, and numbered points
// with a round number on the left. Every [p.N] tag becomes a yellow Citation button.
//
// The model writes plain text (the prompt forbids Markdown); a line starting with "1." or "1)"
// is a point. This runs again on every streamed word, so it stays a cheap pass over the lines.
type AnswerTextProps = {
  text: string;
  sources: ChatSource[];
  activeSourceId: string | null;
  onCite: (source: ChatSource) => void;
};

export function AnswerText({ text, sources, activeSourceId, onCite }: AnswerTextProps) {
  const cite = (line: string) => withCitations(line, sources, activeSourceId, onCite);
  return (
    <div className="flex flex-col gap-3.5">
      {toBlocks(text).map((block, i) =>
        block.number ? (
          <div key={i} className="flex items-start gap-3">
            <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-sunken text-caption text-ink-secondary">
              {block.number}
            </span>
            <p className="min-w-0 flex-1 text-body">
              <span className="sr-only">{block.number}. </span>
              {cite(block.text)}
            </p>
          </div>
        ) : (
          <p key={i} className="text-body-lg">
            {cite(block.text)}
          </p>
        ),
      )}
    </div>
  );
}

type Block = { text: string; number?: string };

function toBlocks(text: string): Block[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const point = /^(\d+)[.)]\s+(.*)$/.exec(line);
      return point ? { number: point[1], text: point[2]! } : { text: line };
    });
}

// Splits a line around its page tags. Each tag opens the excerpt its claim came from: of the
// sources covering that page, the one that best matches the sentence before the tag (several can
// cover one page). A tag for a page none of the sources covers (the server logs those, NFR-3)
// stays plain text: there is nothing to show for it.
function withCitations(line: string, sources: ChatSource[], activeSourceId: string | null, onCite: (s: ChatSource) => void) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const citation of parseCitations(line)) {
    parts.push(line.slice(last, citation.index));
    const claim = claimBefore(line, citation.index);
    for (const page of citation.pages) {
      const source = sourceForCitation(page, claim, sources);
      parts.push(
        source ? (
          <Citation key={`${citation.index}-${page}`} page={page} active={source.id === activeSourceId} onClick={() => onCite(source)} />
        ) : (
          <span key={`${citation.index}-${page}`} className="text-ink-tertiary" title="Not one of the excerpts this answer was given">
            [p.{page}]
          </span>
        ),
      );
    }
    last = citation.index + citation.length;
  }
  parts.push(line.slice(last));
  return parts;
}

// The sources an answer actually cites (its tags), in the order of first citation.
export function citedSources(text: string, sources: ChatSource[]): ChatSource[] {
  const cited: ChatSource[] = [];
  for (const citation of parseCitations(text)) {
    const claim = claimBefore(text, citation.index);
    for (const page of citation.pages) {
      const source = sourceForCitation(page, claim, sources);
      if (source && !cited.includes(source)) cited.push(source);
    }
  }
  return cited;
}
