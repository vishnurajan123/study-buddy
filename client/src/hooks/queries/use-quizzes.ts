import { useQuery } from '@tanstack/react-query';
import { listQuizzes } from '@/services/quizzes';

export const QUIZZES_QUERY_KEY = ['quizzes'];

// The 20 newest quizzes with their progress (the /quizzes page).
export function useQuizzes() {
  return useQuery({ queryKey: QUIZZES_QUERY_KEY, queryFn: listQuizzes });
}
