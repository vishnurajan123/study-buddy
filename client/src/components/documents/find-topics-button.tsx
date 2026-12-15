'use client';

import type { DocumentDto } from 'core';
import { useFindTopics } from '@/hooks/mutations/use-find-topics';
import { getErrorMessage } from '@/services/api';

// Shown in the Topics column of a ready document with no topics: every language model failed while
// it was processed (usually the free daily quota). Cards and quizzes are made per topic, so without
// topics the document can only be searched. One click processes it again.
//
// Its own component so each row has its own mutation: pending and error state belong to that row.
export function FindTopicsButton({ doc }: { doc: DocumentDto }) {
  const findTopics = useFindTopics();
  return (
    <div>
      <button
        type="button"
        disabled={findTopics.isPending}
        onClick={() => findTopics.mutate(doc.id)}
        aria-label={`Find topics for ${doc.title}`}
        className="rounded-sm text-body-sm font-semibold text-pen underline-offset-2 hover:underline disabled:text-ink-tertiary disabled:no-underline"
      >
        {findTopics.isPending ? 'Starting…' : 'Find topics'}
      </button>
      {/* role="alert": a screen reader reads the error out as soon as it appears. */}
      {findTopics.isError && (
        <p role="alert" className="text-caption text-mark-red">
          {getErrorMessage(findTopics.error)}
        </p>
      )}
    </div>
  );
}
