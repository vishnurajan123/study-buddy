'use client';

import Link from 'next/link';
import { useState } from 'react';
import { QUIZ_TOPICS_MAX } from 'core';
import { Button, buttonClasses } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useCreateQuiz } from '@/hooks/mutations/use-create-quiz';
import { useDocument } from '@/hooks/queries/use-document';
import { useDocuments } from '@/hooks/queries/use-documents';
import { getErrorMessage } from '@/services/api';
import { LoadError } from '@/components/shared/load-error';

// "New quiz" on /quizzes (FR-17): pick a document, tick 1 to 5 of its topics, make the quiz. The
// ticks stay when you switch documents, so one quiz can mix topics from several documents.
export function NewQuiz() {
  const documents = useDocuments();
  const ready = (documents.data ?? []).filter((d) => d.status === 'ready' && d.topicCount > 0);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const current = documentId ?? ready[0]?.id ?? null; // the first document until one is chosen
  const document = useDocument(current);
  // id -> name: the names are shown in the summary even when their document is not the one shown.
  const [chosen, setChosen] = useState<Map<string, string>>(new Map());
  const create = useCreateQuiz();

  if (documents.isPending) return <div className="h-48 animate-pulse rounded-lg bg-sunken" aria-label="Loading your documents" />;
  if (documents.isError) return <LoadError error={documents.error} onRetry={documents.refetch} what="your documents" />;
  if (ready.length === 0) {
    return (
      <section className="flex flex-col items-start gap-3 rounded-lg border border-line bg-card p-6">
        <h2 className="font-heading text-h3">No topics to quiz you on yet</h2>
        <p className="text-body-sm text-ink-secondary">Quizzes are made from the topics of your documents. Upload notes, and their topics appear once they are read.</p>
        <Link href="/documents" className={buttonClasses('primary')}>
          Upload notes
        </Link>
      </section>
    );
  }

  const full = chosen.size >= QUIZ_TOPICS_MAX;
  const toggle = (id: string, name: string) =>
    setChosen((old) => {
      const next = new Map(old);
      if (next.has(id)) next.delete(id);
      else next.set(id, name);
      return next;
    });

  return (
    <section aria-labelledby="new-quiz" className="flex flex-col gap-5 rounded-lg border border-line bg-card p-6">
      <div className="flex flex-col gap-1">
        <h2 id="new-quiz" className="font-heading text-h3">
          New quiz
        </h2>
        <p className="text-body-sm text-ink-secondary">
          Choose up to {QUIZ_TOPICS_MAX} topics. You get up to 10 questions, graded as you answer, each with the page it comes from.
        </p>
      </div>

      <label className="flex max-w-[480px] flex-col gap-1.5">
        <span className="text-label">Document</span>
        <select
          value={current ?? ''}
          onChange={(e) => setDocumentId(e.target.value)}
          className="rounded-md border border-line-strong bg-card px-3 py-2.5 text-body focus-visible:outline-2 focus-visible:outline-pen"
        >
          {ready.map((d) => (
            <option key={d.id} value={d.id}>
              {d.title} ({d.topicCount} {d.topicCount === 1 ? 'topic' : 'topics'})
            </option>
          ))}
        </select>
      </label>

      {/* <fieldset> + <legend>: a screen reader reads "Topics" before each checkbox of the group. */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-label">Topics</legend>
        {document.isPending ? (
          <div className="h-32 animate-pulse rounded-md bg-sunken" />
        ) : document.isError ? (
          <LoadError error={document.error} onRetry={document.refetch} what="the topics" />
        ) : (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {document.data.topics.map((topic) => {
              const checked = chosen.has(topic.id);
              return (
                <li key={topic.id}>
                  <label
                    aria-label={topic.name} // the checkbox's name; the page range is extra
                    className={`flex h-full cursor-pointer items-start gap-3 rounded-md border p-3 has-disabled:cursor-not-allowed has-disabled:opacity-60 ${
                      checked ? 'border-pen bg-pen-soft' : 'border-line hover:bg-sunken'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!checked && full}
                      onChange={() => toggle(topic.id, topic.name)}
                      className="mt-1 size-4 shrink-0 accent-pen"
                    />
                    <span className="flex min-w-0 flex-col">
                      <span className="text-body font-semibold">{topic.name}</span>
                      <span className="text-caption text-ink-tertiary">
                        {topic.pageStart === topic.pageEnd ? `Page ${topic.pageStart}` : `Pages ${topic.pageStart}-${topic.pageEnd}`}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      {create.isError && <FormAlert>{getErrorMessage(create.error)}</FormAlert>}
      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={() => create.mutate([...chosen.keys()])} disabled={chosen.size === 0 || create.isPending}>
          {create.isPending ? 'Making your quiz…' : 'Make quiz'}
        </Button>
        <p className="text-body-sm text-ink-secondary" aria-live="polite">
          {create.isPending
            ? 'Reading your notes and writing questions. This takes about 10 seconds.'
            : chosen.size === 0
              ? 'No topics chosen yet.'
              : `${chosen.size} of ${QUIZ_TOPICS_MAX}: ${[...chosen.values()].join(', ')}`}
        </p>
      </div>
    </section>
  );
}
