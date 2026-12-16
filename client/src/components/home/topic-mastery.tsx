'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { PracticeQuizSummaryDto, TopicProgressDto } from 'core';
import { buttonClasses } from '@/components/ui/button';

// Figma "Topic mastery" on the Today screen (FR-20, FR-21): one bar per topic of a document, a
// "Needs work" tag on weak topics, and a callout naming them.
//
// Mastery starts at 50% before any answer, so a topic nobody has studied would show a misleading
// half-full bar. Those show "Not studied" and an empty bar instead.

type Props = { topics: TopicProgressDto[]; practiceQuizzes: PracticeQuizSummaryDto[] };

export function TopicMastery({ topics, practiceQuizzes }: Props) {
  // The documents that have topics, in the dashboard's (document) order.
  const documents = [...new Map(topics.map((t) => [t.documentId, t.documentTitle])).entries()].map(([id, title]) => ({ id, title }));
  // Open on the document with the weakest weak topic, if any: that is where attention is needed.
  const weak = topics.filter((t) => t.weak).sort((a, b) => a.mastery - b.mastery);
  const [documentId, setDocumentId] = useState(weak[0]?.documentId ?? documents[0]?.id);
  const shown = topics.filter((t) => t.documentId === documentId);

  return (
    <section aria-labelledby="mastery-title" className="flex flex-col gap-6 rounded-lg bg-card p-6 shadow-[0_4px_6px_#1a1f3b0f,0_1px_1px_#1a1f3b0f] sm:p-[29px]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="mastery-title" className="font-heading text-h2">
            How well you know each topic
          </h2>
          <p className="text-body-sm text-ink-secondary">Topics under 60% after 3 answers get extra review and fresh questions.</p>
        </div>
        {documents.length > 1 && (
          <select
            aria-label="Document"
            value={documentId}
            onChange={(e) => setDocumentId(e.target.value)}
            className="max-w-[220px] truncate rounded-md border border-line-strong bg-card px-3 py-2 text-label text-ink focus-visible:outline-2 focus-visible:outline-pen"
          >
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        )}
        {documents.length === 1 && <p className="truncate text-label text-ink-secondary">{documents[0]!.title}</p>}
      </div>

      {shown.length === 0 ? (
        <p className="text-body text-ink-secondary">Topics show up here once a document has been read and grouped into topics.</p>
      ) : (
        <ul className="flex flex-col gap-[18px]">
          {shown.map((t) => (
            <TopicRow key={t.topicId} topic={t} />
          ))}
        </ul>
      )}

      {weak.length > 0 && <WeakCallout weak={weak} practiceQuizzes={practiceQuizzes} />}
    </section>
  );
}

// Phones: name and percent on one line, the bar under them. From sm: Figma's four columns
// (name 140 px, bar, percent, tag slot 96 px). `order-last` moves the bar to the end on phones only.
function TopicRow({ topic }: { topic: TopicProgressDto }) {
  const studied = topic.answerCount > 0;
  const percent = Math.round(topic.mastery * 100);
  const fill = topic.weak ? 'bg-mark-red' : topic.mastery >= 0.8 ? 'bg-mark-green' : 'bg-pen';
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[140px_minmax(0,1fr)_44px_96px]">
      <Link href={`/topics/${topic.topicId}`} className="truncate text-body text-ink hover:text-pen hover:underline" title={topic.name}>
        {topic.name}
      </Link>
      <span aria-hidden className="order-last col-span-3 h-3 overflow-hidden rounded-full bg-sunken sm:order-none sm:col-span-1">
        {studied && <span className={`block h-full rounded-full ${fill}`} style={{ width: `${percent}%` }} />}
      </span>
      <span className={`text-right text-caption ${studied ? 'text-ink-secondary' : 'text-ink-tertiary'}`}>
        {studied ? `${percent}%` : 'Not studied'}
      </span>
      <span className="flex justify-end">
        {topic.weak && <span className="rounded-full bg-mark-red-soft px-2.5 py-[3px] text-caption font-semibold text-mark-red">Needs work</span>}
      </span>
    </li>
  );
}

// Figma "Weak topics callout". The button opens the newest practice quiz waiting (made by the
// server for a weak topic, step 3); without one, it goes to review, where the extra cards are.
function WeakCallout({ weak, practiceQuizzes }: { weak: TopicProgressDto[]; practiceQuizzes: PracticeQuizSummaryDto[] }) {
  const names = weak.map((t) => t.name);
  const list = names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  const quiz = practiceQuizzes[0];
  return (
    <div className="flex flex-col items-start gap-3 rounded-md bg-mark-red-soft px-5 py-3.5 sm:flex-row sm:items-center sm:gap-5">
      <p className="flex-1 text-body-sm text-ink">
        {list} {weak.length === 1 ? 'is' : 'are'} getting extra review cards and a 5-question practice quiz.
        {quiz && ` ${practiceQuizzes.length === 1 ? 'A practice quiz is' : `${practiceQuizzes.length} practice quizzes are`} waiting.`}
      </p>
      <Link href={quiz ? `/quizzes/${quiz.id}` : '/review'} className={buttonClasses('secondary', 'shrink-0')}>
        {quiz ? 'Start practice quiz' : 'Review weak cards'}
      </Link>
    </div>
  );
}
