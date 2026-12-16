import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { QuizDto, SubmitAnswerInput } from 'core';
import { QUIZZES_QUERY_KEY } from '@/hooks/queries/use-quizzes';
import { submitAnswer } from '@/services/quizzes';
import { markProgressOld } from './mark-progress-old';

// POST /api/quizzes/:id/answers. The grade is written into the cached quiz (setQueryData), so the
// question turns green or red at once, without fetching the whole quiz again.
export function useSubmitAnswer(quizId: string) {
  const queryClient = useQueryClient();
  const key = [...QUIZZES_QUERY_KEY, quizId];
  return useMutation({
    mutationFn: (input: SubmitAnswerInput) => submitAnswer(quizId, input),
    onSuccess: (answer, { questionId }) => {
      queryClient.setQueryData<QuizDto>(key, (quiz) =>
        quiz && { ...quiz, questions: quiz.questions.map((q) => (q.id === questionId ? { ...q, answer } : q)) },
      );
      void queryClient.invalidateQueries({ queryKey: QUIZZES_QUERY_KEY, exact: true }); // the list's score
      void markProgressOld(queryClient); // an answer moves the topic's mastery and counts for the streak
    },
    // 409: answered already (another tab). Fetch the quiz to show that answer.
    onError: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
}
