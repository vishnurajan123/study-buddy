import { connection } from 'next/server';
import { getDemoStatus } from '@/services/auth';
import { DemoLogin } from './demo-login';

// Server Component: shows the demo box only when the API has a demo account.
// connection(): wait for a real request. Without it, Next would run this once at build time
// (when no API is running) and serve that answer forever. The login page wraps it in <Suspense>,
// so the form shows at once and the box appears when the API has answered.
export async function DemoOffer() {
  await connection();
  // API unreachable: no box (the form's own error explains that when it is used).
  const available = await getDemoStatus().then(
    (status) => status.available,
    () => false,
  );
  return available ? <DemoLogin /> : null;
}
