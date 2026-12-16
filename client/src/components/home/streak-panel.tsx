import type { DashboardDto } from 'core';

// The daily streak (FR-22), with the last 14 days as small squares. Not in the Figma file, so it is
// drawn like the other panels on the page (card, Heading 3, captions). A day counts when it has a
// card review or a quiz answer.

const dayLabel = (day: string) =>
  // 'YYYY-MM-DD' is the student's calendar date; noon UTC keeps it on that date when formatted in UTC.
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

export function StreakPanel({ streak, activity }: Pick<DashboardDto, 'streak' | 'activity'>) {
  const message = streak.studiedToday
    ? 'You studied today. See you tomorrow.'
    : streak.days > 0
      ? 'Review a card or answer a quiz question today to keep it going.'
      : 'Review a card or answer a quiz question to start one.';
  return (
    <section aria-labelledby="streak-title" className="flex flex-col gap-4 rounded-lg bg-card p-6 shadow-[0_4px_6px_#1a1f3b0f,0_1px_1px_#1a1f3b0f]">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="streak-title" className="font-heading text-h3">
          Daily streak
        </h2>
        <span className="text-caption text-ink-tertiary">Last 14 days</span>
      </div>
      <div className="flex flex-col gap-1">
        <p className="flex items-baseline gap-2">
          <span className="font-heading text-h1 text-ink">{streak.days}</span>
          <span className="text-body text-ink-secondary">{streak.days === 1 ? 'day' : 'days'} in a row</span>
        </p>
        <p className="text-body-sm text-ink-secondary">{message}</p>
      </div>
      <ol className="grid grid-cols-14 gap-1">
        {activity.map((a, i) => {
          const count = a.reviews + a.answers;
          const label = `${dayLabel(a.date)}: ${a.reviews} ${a.reviews === 1 ? 'review' : 'reviews'}, ${a.answers} quiz ${a.answers === 1 ? 'answer' : 'answers'}`;
          const today = i === activity.length - 1;
          return (
            <li key={a.date} title={label} className={`relative h-6 rounded-[4px] ${count > 0 ? 'bg-pen' : 'bg-sunken'} ${today ? 'outline-2 outline-offset-1 outline-line-strong' : ''}`}>
              <span className="sr-only">{label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
