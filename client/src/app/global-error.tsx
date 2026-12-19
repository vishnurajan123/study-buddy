'use client';

import './globals.css';

// The last safety net: an error in the root layout itself, where (app)/error.tsx cannot help.
// It replaces the whole document, so it brings its own <html>, <body> and styles (the root
// layout's fonts are not loaded here, so it falls back to the system font).
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-start justify-center bg-paper px-6 pt-24 text-body text-ink">
        <title>Something went wrong | Study Buddy</title>
        <section className="flex max-w-[520px] flex-col items-start gap-4 rounded-lg border border-line bg-card p-8">
          <h1 className="text-h2">Study Buddy hit an error</h1>
          <p className="text-ink-secondary">Try again, or reload the browser tab.</p>
          <button type="button" onClick={() => retry()} className="rounded-md bg-pen px-5 py-[11px] text-label text-white hover:bg-pen/90">
            Try again
          </button>
        </section>
      </body>
    </html>
  );
}
