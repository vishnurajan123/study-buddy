'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MaskIcon as NavIcon } from '@/components/ui/mask-icon';

// The sidebar links, styled like the Figma "Nav item" (Default / Active).
type NavItem = {
  label: string;
  short?: string; // the label on phones, where five tabs share 375 px
  icon: string;
  href?: string; // no href = not built yet (the phase in `soon` adds it)
  soon?: string;
  also?: string[]; // other paths that belong to this item, e.g. a topic page under Documents
};

const NAV: NavItem[] = [
  { label: 'Today', href: '/', icon: '/icons/home.svg' },
  { label: 'Ask your notes', short: 'Ask', href: '/ask', icon: '/icons/chat.svg' },
  { label: 'Review', href: '/review', icon: '/icons/cards.svg' },
  { label: 'Quizzes', href: '/quizzes', icon: '/icons/quiz.svg', also: ['/quizzes/'] },
  { label: 'Documents', href: '/documents', icon: '/icons/docs.svg', also: ['/topics/'] },
];


// Phones: five equal tabs, icon over a short label (a scrolling row hid Quizzes and Documents past
// the right edge at 375 px). Wide screens (lg): the Figma sidebar rows, icon beside the label.
const ROW =
  'flex min-w-0 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-caption whitespace-nowrap lg:h-10 lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:py-0 lg:text-body';

// One label per screen size; display:none keeps the other out of what screen readers read too.
function Label({ item }: { item: NavItem }) {
  return (
    <>
      <span className="lg:hidden">{item.short ?? item.label}</span>
      <span className="hidden flex-1 lg:inline">{item.label}</span>
    </>
  );
}

export function SidebarNav() {
  // usePathname() is the current URL path, e.g. '/documents'. It needs the browser's router,
  // which is why this small part of the sidebar is a Client Component.
  //
  // On a page with a route param (/topics/[id]) the path is unknown when the page is prerendered,
  // so usePathname() suspends there. sidebar.tsx wraps this in <Suspense> with NavList as the
  // fallback: the same links, none highlighted, until the path is known.
  return <NavList pathname={usePathname()} />;
}

// The links themselves. pathname null = not known yet: nothing highlighted.
export function NavList({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Main">
      <ul className="grid grid-cols-5 gap-1 lg:flex lg:flex-col">
        {NAV.map((item) => {
          if (!item.href) {
            // Not built yet: shown so the app's shape is visible, but not a link.
            return (
              <li key={item.label}>
                <span aria-disabled className={`${ROW} cursor-default text-ink-tertiary`} title={`Coming in ${item.soon}`}>
                  <NavIcon src={item.icon} className="opacity-60" />
                  <Label item={item} />
                  <span className="hidden rounded-full lg:inline bg-sunken px-[7px] py-px text-caption text-ink-tertiary">Soon</span>
                </span>
              </li>
            );
          }

          const active = pathname !== null && (pathname === item.href || !!item.also?.some((p) => pathname.startsWith(p)));
          return (
            <li key={item.label}>
              <Link
                href={item.href}
                // aria-current tells screen readers which link is the page you are on.
                aria-current={active ? 'page' : undefined}
                className={`${ROW} focus-visible:outline-2 focus-visible:outline-pen ${
                  active
                    ? 'bg-card font-semibold text-ink shadow-[0_4px_6px_#1a1f3b0f,0_1px_1px_#1a1f3b0f]'
                    : 'text-ink-secondary hover:bg-sunken'
                }`}
              >
                <NavIcon src={item.icon} className={active ? 'text-pen' : ''} />
                <Label item={item} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
