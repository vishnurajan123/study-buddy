import { Logo } from '@/components/ui/logo';
import { SidebarNav } from './sidebar-nav';
import { SidebarUser } from './sidebar-user';

// Figma component "Sidebar": logo, navigation, (spacer), the logged-in user with Log out.
// The streak card is left out until there is review data to fill it (Phase 5).
//
// A Server Component; only SidebarNav (needs the current URL) and SidebarUser (needs the user
// and a click handler) run in the browser.
// Wide screens: a 264px column that stays put while the page scrolls (sticky).
// Narrow screens: a bar across the top with the links in a horizontally scrolling row.
export function Sidebar() {
  return (
    <aside className="flex flex-col gap-4 border-b border-line bg-paper px-4 py-4 lg:sticky lg:top-0 lg:h-screen lg:w-[264px] lg:shrink-0 lg:gap-8 lg:border-b-0 lg:px-6 lg:pt-7 lg:pb-6">
      <Logo />
      <SidebarNav />
      <div className="hidden flex-1 lg:block" />
      <SidebarUser />
    </aside>
  );
}
