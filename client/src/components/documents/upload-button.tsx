'use client';

import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { FILE_INPUT_ID } from './drop-zone';

// The header's "Upload notes" (Figma primary button). It opens the drop zone's file picker, so the
// upload progress and errors show in one place, under the drop zone.
export function UploadButton() {
  return (
    <Button onClick={() => document.getElementById(FILE_INPUT_ID)?.click()}>
      {/* The Figma export of this icon is white with one stray ink line;
          brightness-0 + invert makes every stroke white, as in the design. */}
      <Image src="/icons/upload-button.svg" alt="" width={18} height={18} className="brightness-0 invert" />
      Upload notes
    </Button>
  );
}
