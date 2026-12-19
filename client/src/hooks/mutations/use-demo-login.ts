import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { getNextPath } from '@/lib/next-path';
import { loginDemoUser } from '@/services/auth';
import { ME_QUERY_KEY } from '@/hooks/queries/use-me';

// "Try the demo": the same as useLogin, without a form (see actions/auth.ts loginDemo).
export function useDemoLogin() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMutation({
    mutationFn: loginDemoUser,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_QUERY_KEY, user);
      router.replace(getNextPath());
    },
  });
}
