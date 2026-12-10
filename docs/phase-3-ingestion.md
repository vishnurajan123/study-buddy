# Phase 3: document ingestion (walkthrough)

Phase 3 turns uploaded files into searchable study material. It is built in five steps, each a separate commit, so each can be reviewed on its own:

1. **Upload and document management** (this part): upload, paste, list, rename, delete. *Done.*
2. Processing in the background: queue, text extraction per page, chunks, empty-page detection.
3. Embeddings: each chunk becomes a vector, computed locally.
4. Topics: an LLM groups each document into 5 to 15 topics.
5. Checkpoint: a 50-page PDF is ready in under 2 minutes.

Until step 2, a new document stays **Processing**: nothing processes it yet.

## Step 1: upload and document management

### 1.1 What you get

- On `/documents`: drag files onto the drop zone, or click **Choose files** or **Upload notes**. Several files at once are fine. Refused files show the reason under the drop zone.
- **Paste notes instead** opens a dialog with a title and a text box.
- The table lists your documents, newest first. The **...** menu on each row has Rename and Delete.
- The API, all behind the login (no `@Public()`):

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/documents` | Your documents, newest first |
| POST | `/api/documents` | Upload a file (multipart, field `file`, optional `title`) |
| POST | `/api/documents/text` | Pasted notes, JSON `{ title, text }` |
| GET | `/api/documents/:id` | One document |
| PATCH | `/api/documents/:id` | Rename, JSON `{ title }` |
| DELETE | `/api/documents/:id` | Delete the document and its file (204) |

`POST /api/documents/text` is a deviation from the SRS, which puts both kinds of document on `POST /documents`. A file and a JSON body need different parsers and different validation, so two routes are simpler than one route that accepts both.

### 1.2 How a file upload works on the web

A browser sends a file as `multipart/form-data`: one request body cut into parts, each with its own headers, separated by a random "boundary" string. In RN you may have used `FormData` with `fetch` for image uploads; it is the same format.

```
POST /api/documents
Content-Type: multipart/form-data; boundary=----abc123

------abc123
Content-Disposition: form-data; name="file"; filename="Lecture 5.pdf"
Content-Type: application/pdf

%PDF-1.4 ... (the file's bytes)
------abc123--
```

In the browser, `services/documents.ts` builds that body with `new FormData()` and `form.append('file', file)`. axios sees a `FormData` body and lets the browser set the `Content-Type` header, because only the browser knows the boundary it chose.

The request then takes this path:

```
browser -> Next proxy.ts (adds the token) -> NestJS -> FileInterceptor (multer) -> uploadToDisk -> server/storage/documents/<uuid>.pdf
                                                                                -> DocumentsService.createFromUpload -> documents row
```

**The proxy limit.** Next's proxy buffers each request body in memory so both `proxy.ts` and the route can read it. Above 10 MB it does not refuse the request: it **cuts the body off** and logs a warning, and the request goes on incomplete. `next.config.ts` raises the limit to 21 MB (20 MB file plus the multipart wrapping). The browser test uploads a 15 MB file to prove the setting works.

### 1.3 The server side (`server/src/documents/`)

**`FileInterceptor('file', documentUploadOptions)`** is an *interceptor*: code that runs around a route handler, like middleware. This one runs **multer**, the multipart parser for Express. Multer reads the request, finds the `file` part and hands it to a *storage engine*.

**`uploadToDisk()`** from `@nestjs/storage` is that engine. It streams the bytes straight onto the disk while they arrive, so a 20 MB upload never sits in memory. It first reads the first few KB and decides the file's type from the bytes:

- **Never trust the name or the declared type.** Both come from the user. An `.exe` renamed to `notes.pdf` arrives with `Content-Type: application/pdf`.
- PDF: every PDF starts with `%PDF-`. The package knows this signature.
- DOCX: a Word file is a ZIP archive, so it starts with `PK\x03\x04`. Many formats are ZIPs (XLSX, JAR), so `detectDocumentType` also requires the `.docx` name. A fake one fails later, when step 2 tries to read it.
- TXT has no signature. We accept it if the start is valid UTF-8 with no zero bytes (binary files are full of them) and the name ends in `.txt`.
- Wrong type: **415** Unsupported Media Type, before a byte is written. Over 20 MB: **413** Payload Too Large, and nothing is kept.

`withFriendlyTypeError` wraps the engine to replace the package's 415 message ("Allowed types: application/pdf, application/vnd.openxml...") with the same sentence the browser shows.

`defParamCharset: 'utf8'`: multer reads file names as Latin-1 by default, which turns "Thermo–Lecture ü.pdf" into "Thermo–Lecture Ã¼.pdf". The e2e test uploads exactly that name.

**`DocumentsService`**:

- **Ownership (NFR-9).** Every query has `WHERE id = :id AND user_id = :me`. Another user's document is therefore "not found" (404), the same answer as for an id that does not exist. A 403 would confirm the id exists. The e2e test logs in as two users and checks that Bob gets 404 on Alice's document for GET, PATCH and DELETE, and an empty list.
- **Files and rows stay in step.** If saving the row fails, the stored file is deleted. On delete, the row goes first and the file second: if deleting the file fails, we are left with an unused file (harmless) rather than a row pointing at a missing file (broken).
- **Pasted notes** are saved as a `.txt` file in storage too, so step 2 reads every document the same way.
- **`toDocumentDto()`** is the only shape that leaves the server: no `userId`, no storage key.

**`@Param('id', { schema: documentIdSchema })`** validates the id before the handler runs. Without it, `/api/documents/not-a-uuid` would reach Postgres, fail with "invalid input syntax for type uuid", and come back as a 500.

**Storage** (`app.module.ts`): `StorageModule` with one `LocalDisk` under `STORAGE_DIR` (default `server/storage`, ignored by git). The files are not inside any folder a web server serves (NFR-10), so they can only be reached through the API's ownership checks. Deployed, the disk would become an `S3Disk`; `DocumentsService` would not change, because it only talks to the `StorageDisk` interface. `STORAGE_DIR` is optional; add it to `server/.env` only if you want the files somewhere else.

**Database**: migration `0002_document_source.sql` adds `documents.source` (`pdf`, `docx`, `txt`, `paste`) and makes `file_path` required.

### 1.4 The client side

- **`lib/check-upload.ts`** checks the extension, the 20 MB limit and empty files before uploading. This is only for speed: a wrong file fails at once instead of after sending 20 MB. The server's check is the real one.
- **`drop-zone.tsx`** keeps a list of files being uploaded or refused in `useState`. That fits the rule "never keep API results in `useState`": this list is screen state (what is happening right now), not data from the API. Finished uploads disappear from it, and the table shows them through the documents query. Files upload one after another with `mutateAsync`.
  - Drag and drop: `preventDefault()` in `onDragOver` is what makes an element accept drops; without it the browser opens the dropped file in the tab.
  - The real `<input type="file">` is hidden (it is hard to style), and our buttons call its `.click()`. The header's **Upload notes** opens the same input, so all progress shows in one place.
- **Mutations** (`hooks/mutations/use-*-document.ts`, `use-paste-notes.ts`): after success they call `invalidateQueries({ queryKey: ['documents'] })`. That marks the cached list stale, and the table refetches it. The list is never edited by hand.
- **`components/ui/dialog.tsx`** wraps the browser's `<dialog>` element. `showModal()` gives the backdrop, moves focus into the dialog and keeps it there, closes on Escape, and makes the page behind it unclickable, all without a library. It is like RN's `<Modal>`, but focus handling and Escape come built in. The dialog's content renders only while open, so a form starts empty each time.
- **`row-menu.tsx`** uses the **Popover API**: a button with `popoverTarget="id"` opens the element with `popover` and that id. `popover="auto"` closes on a click outside or on Escape, and it is drawn in the "top layer", above everything, so the table's scroll box cannot clip it. **CSS anchor positioning** places it under its button (`anchor-name` on the button, `position-anchor` and `position-area` on the menu). `position-try-fallbacks: flip-block` moves it above when there is no room below. The browser test checks both cases.
- **`status-badge.tsx`**: the Figma badge for Ready, Processing and Failed.

### 1.5 Two bugs the tests caught

- **The page scrolled sideways on a phone.** The hidden "Actions" column header uses Tailwind's `sr-only` (text for screen readers only), which is `position: absolute`. An absolute element is placed against its nearest *positioned* ancestor. The table's scroll box was not positioned, so the text escaped it and stretched the page to 697 px on a 375 px screen. Fix: `relative` on the scroll box.
- **The server's 415 message listed MIME types.** Fixed with `withFriendlyTypeError` (section 1.3).

### 1.6 Try it yourself

1. With both dev servers running, open `/documents` and drop a PDF and a `.txt` on the drop zone. Both appear as **Processing**.
2. Rename an `.exe` file to `test.pdf` and upload it: the server refuses it (415), though the name says PDF.
3. In DevTools, open **Network**, upload a file and click the `documents` request: **Payload** shows the multipart form, and the request went to `localhost:3000`, which the proxy forwarded.
4. Look in `server/storage/documents/`: the file is there, under a random name. Delete the document in the app and the file goes too.
5. Run `bun run test:e2e` in `server`: `documents.e2e-spec.ts` covers the two-user ownership checks.
