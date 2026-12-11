// Figma component "Citation": an inline page tag, p.N (FR-10). Highlighter yellow is reserved for
// content from the student's own notes. A button: clicking it shows the text the claim came from.
// `active` (the one whose source is open) gets the ink border of the Figma "selected" variant.
type CitationProps = { page: number; active?: boolean; onClick: () => void };

export function Citation({ page, active = false, onClick }: CitationProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={`Show the source on page ${page}`}
      className={`mx-0.5 inline-flex rounded-[4px] border-[1.5px] bg-marker px-1.5 align-[1px] text-label text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-pen ${
        active ? 'border-ink' : 'border-transparent hover:border-ink/40'
      }`}
    >
      p.{page}
    </button>
  );
}
