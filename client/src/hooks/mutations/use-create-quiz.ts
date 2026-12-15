import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { QUIZZES_QUERY_KEY } from '@/hooks/queries/use-quizzes';
import { createQuiz } from '@/services/quizzes';

// POST /api/quizzes, then straight to the new quiz. The reply already is the whole quiz, so it goes
// into the cache under the quiz's key: the quiz page shows it at once, without asking again.
export function useCreateQuiz() {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: createQuiz,
    onSuccess: (quiz) => {
      queryClient.setQueryData([...QUIZZES_QUERY_KEY, quiz.id], quiz);
      void queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY_KEY, exact: true }); // the list
      router.push(`/quizzes/${quiz.id}`);
    },
  });
}
