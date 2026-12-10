import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { getNextPath } from '@/lib/next-path';
import { loginUser } from '@/services/auth';
import { ME_QUERY_KEY } from '@/hooks/queries/use-me';

export function useLogin() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMutation({
    mutationFn: loginUser,
    onSuccess: (user) => {
      // We already have the user from the login answer: put it in the cache so the
      // next page shows it immediately instead of fetching /auth/me again.
      queryClient.setQueryData(ME_QUERY_KEY, user);
      // replace, not push: the Back button should not return to the login form.
      router.replace(getNextPath());
    },
  });
}
