import { MaskIcon } from '@/components/ui/mask-icon';

// Figma "Explain toggle": "Explain like I'm new" (FR-13), a pill with a switch.
// role="switch" + aria-checked: screen readers announce it as an on/off switch, not a button.
export function ExplainToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="flex shrink-0 items-center gap-2.5 rounded-full border border-line-strong bg-card py-1.5 pr-2 pl-3 text-label whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pen"
    >
      <MaskIcon src="/icons/bulb.svg" className="size-4 text-ink-secondary" />
      Explain like I&apos;m new
      {/* The switch, drawn like Figma's Switch/Off (34 x 20 track, 16px knob); blue when on. */}
      <span aria-hidden className={`relative h-5 w-[34px] rounded-full transition-colors ${on ? 'bg-pen' : 'bg-line-strong'}`}>
        <span
          className={`absolute top-0.5 left-0.5 size-4 rounded-full bg-card shadow-[0_1px_2px_#1a1f3b33] transition-transform ${on ? 'translate-x-3.5' : ''}`}
        />
      </span>
    </button>
  );
}
