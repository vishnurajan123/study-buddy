import { Logo } from '@/components/ui/logo';
import { LogoutButton } from './logout-button';

// Top bar for logged-in pages: the logo on the left, Log out on the right.
// A Server Component: only LogoutButton (it has a click handler) runs in the browser.
// Interim: the Figma design puts these in a sidebar, which comes with the rest of Phase 2.
export function Navbar() {
  return (
    // <header> outside <main> is the site banner; screen-reader users can jump to it as a landmark.
    <header className="flex items-center justify-between gap-6">
      <Logo />
      <LogoutButton />
    </header>
  );
}
