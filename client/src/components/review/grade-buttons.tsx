import type { ReviewButton } from 'core';

// Figma "Grade" from the Review session screen: four buttons, each tinted like a marker on paper
// (red, amber, pen blue, green). Phones get a 2 x 2 grid without the key chips (Figma "06 Review
// session (mobile)"); wider screens a row of four, each with its keyboard key.
//
// The key (1 to 4) is only a position on the keyboard. The SM-2 grade each button sends (1, 3, 4, 5)
// is REVIEW_GRADES in core.
export const GRADE_BUTTONS: { button: ReviewButton; key: string; label: string; hint: string; tint: string; text: string }[] = [
  { button: 'forgot', key: '1', label: 'Forgot', hint: "Couldn't recall it", tint: 'bg-mark-red-soft', text: 'text-mark-red' },
  { button: 'hard', key: '2', label: 'Hard', hint: 'Got it, slowly', tint: 'bg-marker-soft', text: 'text-mark-amber' },
  { button: 'good', key: '3', label: 'Good', hint: 'Got it', tint: 'bg-pen-soft', text: 'text-pen' },
  { button: 'easy', key: '4', label: 'Easy', hint: 'Knew it instantly', tint: 'bg-mark-green-soft', text: 'text-mark-green' },
];

type GradeButtonsProps = {
  onGrade: (button: ReviewButton) => void;
  disabled: boolean; // before the answer is shown, and while a grade is being saved
};

export function GradeButtons({ onGrade, disabled }: GradeButtonsProps) {
  return (
    <section aria-labelledby="grade-title" className="flex flex-col items-center gap-3 sm:gap-4">
      <h2 id="grade-title" className="font-heading text-h3 text-ink">
        How well did you remember it?
      </h2>
      <div className="grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        {GRADE_BUTTONS.map((g) => (
          <button
            key={g.button}
            type="button"
            disabled={disabled}
            onClick={() => onGrade(g.button)}
            // aria-keyshortcuts tells screen readers about the key, which only sighted users see on the chip.
            aria-keyshortcuts={g.key}
            className={`flex items-center gap-3 rounded-md py-3 pr-4 pl-3.5 text-left transition-[filter,opacity] hover:brightness-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100 sm:py-3.5 sm:pl-[18px] ${g.tint}`}
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className={`text-[15px] leading-6 font-semibold ${g.text}`}>{g.label}</span>
              <span className="text-caption text-ink-secondary">{g.hint}</span>
            </span>
            <kbd aria-hidden className="hidden size-6 shrink-0 items-center justify-center rounded-sm border border-line-strong bg-card font-sans text-caption text-ink-secondary sm:flex">
              {g.key}
            </kbd>
          </button>
        ))}
      </div>
    </section>
  );
}
