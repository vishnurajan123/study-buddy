import Image from 'next/image';
import { Button } from '@/components/ui/button';

// Figma "Drop zone": dashed card, upload icon in a soft-blue circle, the accepted file types and
// limits (SRS FR-3, NFR-10), and two actions. Not interactive until Phase 3 adds the upload API.
export function DropZone() {
  return (
    <section
      aria-label="Upload notes"
      className="flex flex-col items-center gap-3 rounded-lg border-[1.5px] border-dashed border-line-strong bg-card px-8 pt-9 pb-8 text-center"
    >
      <div className="flex size-[52px] items-center justify-center rounded-full bg-pen-soft">
        <Image src="/icons/upload.svg" alt="" width={24} height={24} />
      </div>
      <h2 className="font-heading text-h3">Drop PDFs, Word files or text files here</h2>
      <p className="text-body-sm text-ink-secondary">
        Up to 20 MB each. Pages need selectable text; scanned PDFs aren&apos;t supported yet.
      </p>
      <div className="flex flex-wrap justify-center gap-2 pt-[6px]">
        <Button variant="secondary" disabled>
          Choose files
        </Button>
        <Button variant="ghost" disabled>
          <Image src="/icons/edit.svg" alt="" width={18} height={18} />
          Paste notes instead
        </Button>
      </div>
      <p className="text-caption text-ink-tertiary">Uploading is not switched on yet.</p>
    </section>
  );
}
