import type { Metadata } from 'next';
import { Bricolage_Grotesque, Figtree, Source_Serif_4 } from 'next/font/google';
import { QueryProvider } from '@/components/providers/query-provider';
import './globals.css';

// The typefaces from the Figma file. next/font downloads them at build time and serves
// them from our own domain, so the browser never calls Google. `variable` exposes each one
// as a CSS variable that globals.css maps to the font-heading / font-sans classes.
const bricolage = Bricolage_Grotesque({
  variable: '--font-bricolage',
  subsets: ['latin'],
  axes: ['opsz'], // include the optical-size axis so globals.css can pin it to 14 like Figma
});

const figtree = Figtree({
  variable: '--font-figtree',
  subsets: ['latin'],
});

// The serif of the source panel: text quoted from the student's notes reads like a printed page.
const sourceSerif = Source_Serif_4({
  variable: '--font-source-serif',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  // Pages set only their own part, e.g. 'Log in' -> "Log in | Study Buddy".
  title: { default: 'Study Buddy', template: '%s | Study Buddy' },
  description: 'Turn your notes into cited answers, flashcards and quizzes',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${bricolage.variable} ${figtree.variable} ${sourceSerif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans text-body">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
