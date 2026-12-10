import { DOCUMENT_MAX_BYTES, UPLOAD_EXTENSIONS } from 'core';

// For <input type="file" accept=...>: the file picker shows only these types. Only a hint to the
// browser (a user can still pick "All files"), so checkUpload() checks again.
export const UPLOAD_ACCEPT = Object.keys(UPLOAD_EXTENSIONS).join(','); // ".pdf,.docx,.txt"

// Checked in the browser before uploading, so a wrong file fails at once instead of after
// sending 20 MB. The server checks again (and properly, from the file's bytes): this is only for speed.
// Returns the problem, or null when the file looks fine.
export function checkUpload(file: File): string | null {
  const dot = file.name.lastIndexOf('.');
  const extension = dot === -1 ? '' : file.name.slice(dot).toLowerCase();
  if (!(extension in UPLOAD_EXTENSIONS)) return 'Upload a PDF, Word (.docx) or text (.txt) file';
  if (file.size > DOCUMENT_MAX_BYTES) return 'Files can be up to 20 MB';
  if (file.size === 0) return 'This file is empty';
  return null;
}
