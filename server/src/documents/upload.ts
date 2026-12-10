import { UnsupportedMediaTypeException } from '@nestjs/common';
import { uploadToDisk, type UploadFileInfo, type UploadStorageEngine } from '@nestjs/storage';
import { DOCUMENT_MAX_BYTES, type DocumentSource } from 'core';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface.js';

// How an uploaded file is checked and stored. Used by FileInterceptor in documents.controller.ts.
//
// Never trust what the browser says a file is: its name and declared type are typed by the user
// (or by an attacker). The type is decided from the file's first bytes, its "signature":
// - PDF: recognised by @nestjs/storage itself (every PDF starts with "%PDF-").
// - DOCX: a ZIP archive, so it starts with "PK\x03\x04". We also require the .docx name, because
//   many formats are ZIPs (XLSX, JAR, ...). mammoth rejects a fake one during processing (step 2).
// - TXT: has no signature. We accept it when the start of the file is valid UTF-8 with no NUL
//   bytes (binary files are full of zeros) and the name ends in .txt.

export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const TEXT_TYPE = 'text/plain; charset=utf-8';

// Detected type (without parameters such as "; charset=utf-8") -> what we store in documents.source.
export const SOURCE_BY_TYPE: Record<string, DocumentSource> = {
  'application/pdf': 'pdf',
  [DOCX_TYPE]: 'docx',
  'text/plain': 'txt',
};

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]); // "PK\x03\x04"

// Called by uploadToDisk only when its built-in detection did not recognise the bytes.
// `bytes` is the first few KB of the file, not the whole file.
export function detectDocumentType(bytes: Buffer, file: Pick<UploadFileInfo, 'originalname'>): string | undefined {
  const name = file.originalname.toLowerCase();
  if (name.endsWith('.docx') && bytes.subarray(0, 4).equals(ZIP_SIGNATURE)) return DOCX_TYPE;
  if (name.endsWith('.txt') && looksLikeUtf8Text(bytes)) return TEXT_TYPE;
  return undefined;
}

export function looksLikeUtf8Text(bytes: Buffer): boolean {
  if (bytes.includes(0)) return false;
  // The sample can stop in the middle of a character (UTF-8 uses 1 to 4 bytes per character),
  // so also try without the last 1, 2 or 3 bytes before calling it "not UTF-8".
  const decoder = new TextDecoder('utf-8', { fatal: true }); // fatal: throw on invalid bytes
  for (let cut = 0; cut <= 3 && cut <= bytes.length; cut++) {
    try {
      decoder.decode(bytes.subarray(0, bytes.length - cut));
      return true;
    } catch {
      // try again with one byte fewer
    }
  }
  return false;
}

export const WRONG_TYPE_MESSAGE = 'Upload a PDF, Word (.docx) or text (.txt) file';

// uploadToDisk's own 415 lists MIME types ("Allowed types: application/pdf, application/vnd...").
// This wraps it and replaces that message with one a student understands (the same as the client's).
function withFriendlyTypeError(engine: UploadStorageEngine): UploadStorageEngine {
  return {
    _handleFile: (req, file, callback) =>
      engine._handleFile(req, file, (error, info) =>
        callback(error instanceof UnsupportedMediaTypeException ? new UnsupportedMediaTypeException(WRONG_TYPE_MESSAGE) : error, info),
      ),
    _removeFile: (req, file, callback) => engine._removeFile(req, file, callback),
  };
}

// "text/plain; charset=utf-8" -> "text/plain"
export function baseType(contentType: string): string {
  return contentType.split(';')[0]!.trim().toLowerCase();
}

// Options for FileInterceptor('file', ...). Multer (Express's multipart parser) reads the request;
// uploadToDisk streams the file into the default storage disk while it arrives, so a 20 MB file is
// never held in memory. Over 20 MB -> 413 and nothing is written; wrong type -> 415.
export const documentUploadOptions: MulterOptions & { defParamCharset: string } = {
  storage: withFriendlyTypeError(
    uploadToDisk({
      contentTypes: Object.keys(SOURCE_BY_TYPE),
      detectContentType: detectDocumentType,
    }),
  ),
  limits: { fileSize: DOCUMENT_MAX_BYTES, files: 1 },
  // Browsers send file names as UTF-8; multer would read them as Latin-1 ("Ã¼" instead of "ü").
  defParamCharset: 'utf8',
};

// The title shown in the app when the upload has none: the file name, as the student knows it.
export function titleFromFileName(originalname: string): string {
  const name = originalname.split(/[\\/]/).pop()!.trim(); // some old browsers send a full path
  return (name || 'Untitled').slice(0, 200);
}
