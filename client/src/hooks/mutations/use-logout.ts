import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { logoutUser } from '@/services/auth';

export function useLogout() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return useMutation({
    mutationFn: logoutUser,
    onSuccess: () => {
      // Drop every cached API answer: the next user on this browser must not see this user's data.
      queryClient.clear();
      router.replace('/login');
    },
  });
}
