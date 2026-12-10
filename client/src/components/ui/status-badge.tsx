import type { DocumentStatus } from 'core';

// Figma "Status badge": a pill with a dot, soft background, strong text (Caption).
const STYLES: Record<DocumentStatus, { label: string; className: string }> = {
  ready: { label: 'Ready', className: 'bg-mark-green-soft text-mark-green' },
  processing: { label: 'Processing', className: 'bg-marker-soft text-mark-amber' },
  failed: { label: 'Failed', className: 'bg-mark-red-soft text-mark-red' },
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const { label, className } = STYLES[status];
  return (
    <span className={`inline-flex items-center gap-[6px] rounded-full py-[3px] pr-[9px] pl-2 text-caption ${className}`}>
      <span aria-hidden className="size-[6px] rounded-full bg-current" />
      {label}
    </span>
  );
}
