// Figma "Document table": white card, a grey header row with the column names, one row per file.
// There are no documents until Phase 3, so the body is an empty state for now.
// A real <table>: screen readers announce rows and column names without any extra ARIA.
// Column widths are the Figma ones; on narrow screens the table scrolls sideways.
const COLUMNS = [
  { label: 'Name', width: undefined }, // takes the remaining space
  { label: 'Pages', width: 106 },
  { label: 'Topics', width: 106 },
  { label: 'Status', width: 166 },
  { label: 'Added', width: 116 },
  { label: 'Actions', width: 56, hidden: true }, // the "..." menu; name kept for screen readers
];

export function DocumentTable() {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-card">
      <table className="w-full min-w-[720px] table-fixed border-collapse text-left">
        <caption className="sr-only">Your documents</caption>
        <thead className="bg-paper text-caption text-ink-tertiary">
          <tr>
            {COLUMNS.map((column) => (
              <th
                key={column.label}
                scope="col"
                style={{ width: column.width }}
                className="px-2 py-[10px] font-medium first:pl-5 last:pr-5"
              >
                <span className={column.hidden ? 'sr-only' : undefined}>{column.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-line">
            <td colSpan={COLUMNS.length} className="px-5 py-12 text-center">
              <p className="text-body font-semibold">No documents yet</p>
              <p className="text-body-sm text-ink-secondary">Files you upload will be listed here with their status.</p>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
