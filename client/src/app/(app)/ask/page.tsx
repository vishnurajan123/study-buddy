import type { Metadata } from 'next';
import { AskChat } from '@/components/ask/ask-chat';

export const metadata: Metadata = { title: 'Ask your notes' };

// /ask: questions about your notes, answered from them only (Phase 4). Everything on the page is
// interactive, so it is one Client Component (AskChat) inside this Server Component.
export default function AskPage() {
  return <AskChat />;
}
