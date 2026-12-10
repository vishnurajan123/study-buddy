'use client';

import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { useLogout } from '@/hooks/mutations/use-logout';

// Secondary button with the Figma Icon/logout (the sidebar uses the same icon for this action).
export function LogoutButton() {
  const logout = useLogout();

  return (
    <Button variant="secondary" onClick={() => logout.mutate()} disabled={logout.isPending}>
      <Image src="/icons/logout.svg" alt="" width={18} height={18} />
      {logout.isPending ? 'Logging out…' : 'Log out'}
    </Button>
  );
}
