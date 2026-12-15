import { useQuery } from '@tanstack/react-query';
import { getQuiz } from '@/services/quizzes';
import { QUIZZES_QUERY_KEY } from './use-quizzes';

// One quiz with its questions. Under ['quizzes', id], so refreshing the list refreshes this too.
export function useQuiz(id: string) {
  return useQuery({ queryKey: [...QUIZZES_QUERY_KEY, id], queryFn: () => getQuiz(id) });
}
