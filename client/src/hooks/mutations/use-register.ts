import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { registerUser } from '@/services/auth';
import { ME_QUERY_KEY } from '@/hooks/queries/use-me';

// Registering also logs the user in: the API answers with a token, same as login.
export function useRegister() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMutation({
    mutationFn: registerUser,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_QUERY_KEY, user);
      router.replace('/');
    },
  });
}
