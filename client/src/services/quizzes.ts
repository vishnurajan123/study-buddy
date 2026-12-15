import { answerResultSchema, quizListSchema, quizSchema, type AnswerResult, type QuizDto, type QuizSummaryDto, type SubmitAnswerInput } from 'core';
import { api } from './api';

// Quizzes (/api/quizzes). Plain async functions that throw on failure and check the response with
// the core schema, like every service.

// Makes the quiz on the server, which waits for the language model: a few seconds.
export async function createQuiz(topicIds: string[]): Promise<QuizDto> {
  const { data } = await api.post('/quizzes', { topicIds });
  return quizSchema.parse(data);
}

export async function getQuiz(id: string): Promise<QuizDto> {
  const { data } = await api.get(`/quizzes/${id}`);
  return quizSchema.parse(data);
}

export async function listQuizzes(): Promise<QuizSummaryDto[]> {
  const { data } = await api.get('/quizzes');
  return quizListSchema.parse(data);
}

// The grade comes back only now: right or wrong, the right option, why, and the page.
export async function submitAnswer(quizId: string, input: SubmitAnswerInput): Promise<AnswerResult> {
  const { data } = await api.post(`/quizzes/${quizId}/answers`, input);
  return answerResultSchema.parse(data);
}
