import { z } from 'zod';

// Quizzes (FR-17, FR-18): what the language model must answer, what the student sends, and what
// the API returns.
//
// The client never gets the right answer before answering: a question arrives without
// correctIndex and explanation, and the answer endpoint returns them only after the choice is
// saved. Otherwise anyone could read the answers in the browser's network tab.

export const QUIZ_QUESTION_COUNT = 10; // the most a quiz asks; small topics get fewer
export const QUIZ_TOPICS_MAX = 5;
// Longest texts the server keeps from the model (longer = that question is dropped).
export const QUESTION_PROMPT_MAX_CHARS = 500;
export const QUESTION_OPTION_MAX_CHARS = 200;
export const QUESTION_EXPLANATION_MAX_CHARS = 1000;

export const questionTypeSchema = z.enum(['mcq', 'true_false']);
export type QuestionType = z.infer<typeof questionTypeSchema>;
export const difficultySchema = z.enum(['easy', 'medium', 'hard']);
export type Difficulty = z.infer<typeof difficultySchema>;

// Who started the quiz: the student ('chosen' topics) or the app ('practice' for a weak topic, FR-21).
export const quizKindSchema = z.enum(['chosen', 'practice']);
export type QuizKind = z.infer<typeof quizKindSchema>;

// The model's answer (SRS 8.3, with excerpt + page instead of only sourcePage). Loose on purpose:
// the server drops each question that breaks a rule (MCQ without 4 distinct options, a
// true/false that is not exactly True and False, correctIndex out of range, a page outside the
// excerpt) and keeps the rest.
export const quizGenerationSchema = z.strictObject({
  questions: z.array(
    z.strictObject({
      type: questionTypeSchema.describe('mcq = multiple choice with 4 options; true_false = a statement to judge'),
      prompt: z.string().describe('The question, or for true_false the statement to judge'),
      options: z
        .array(z.string())
        .describe('mcq: exactly 4 different answers, one correct. true_false: exactly ["True", "False"]'),
      correctIndex: z.number().int().describe('Position of the correct option in options, counting from 0'),
      explanation: z.string().describe('1 or 2 sentences: why the answer is right, using the excerpt'),
      excerpt: z.number().int().describe('The number of the excerpt the question is based on'),
      page: z.number().int().describe('The page of that excerpt where the answer is written'),
      // The server finds this in the excerpt and takes the page from where it sits (server
      // src/generation/locate-quote.ts); a quote that is not there drops the question.
      quote: z.string().describe('5 to 25 words copied exactly from that excerpt: the words that hold the answer'),
      difficulty: difficultySchema,
    }),
  ),
});
export type QuizGeneration = z.infer<typeof quizGenerationSchema>;

export const quizIdSchema = z.uuid('Invalid quiz id');

// POST /quizzes
export const createQuizSchema = z.object({
  topicIds: z
    .array(z.uuid('Invalid topic id'))
    .min(1, 'Choose at least one topic')
    .max(QUIZ_TOPICS_MAX, `Choose at most ${QUIZ_TOPICS_MAX} topics`)
    .refine((ids) => new Set(ids).size === ids.length, 'A topic was chosen twice'),
});
export type CreateQuizInput = z.infer<typeof createQuizSchema>;

// POST /quizzes/:id/answers
export const submitAnswerSchema = z.object({
  questionId: z.uuid('Invalid question id'),
  chosenIndex: z.number().int().min(0),
});
export type SubmitAnswerInput = z.infer<typeof submitAnswerSchema>;

// What answering reveals (FR-18): right or wrong, the right option, why, and where in the notes.
export const answerResultSchema = z.object({
  chosenIndex: z.number().int(),
  isCorrect: z.boolean(),
  correctIndex: z.number().int(),
  explanation: z.string(),
  sourcePage: z.number().int(),
  chunkId: z.uuid().nullable(), // the excerpt behind the [p.N] tag
});
export type AnswerResult = z.infer<typeof answerResultSchema>;

// A question as the client gets it: no right answer until it has been answered.
export const quizQuestionSchema = z.object({
  id: z.uuid(),
  position: z.number().int(),
  type: questionTypeSchema,
  prompt: z.string(),
  options: z.array(z.string()),
  difficulty: difficultySchema,
  topicId: z.uuid(),
  answer: answerResultSchema.nullable(), // null = not answered yet
});
export type QuizQuestionDto = z.infer<typeof quizQuestionSchema>;

export const quizSchema = z.object({
  id: z.uuid(),
  kind: quizKindSchema,
  createdAt: z.string(), // ISO date string
  topics: z.array(z.object({ id: z.uuid(), name: z.string(), documentTitle: z.string() })),
  questions: z.array(quizQuestionSchema),
});
export type QuizDto = z.infer<typeof quizSchema>;

// GET /quizzes: the student's recent quizzes, to finish one or see its score.
export const quizSummarySchema = z.object({
  id: z.uuid(),
  kind: quizKindSchema,
  createdAt: z.string(),
  topicNames: z.array(z.string()),
  questionCount: z.number().int(),
  answeredCount: z.number().int(),
  correctCount: z.number().int(),
});
export type QuizSummaryDto = z.infer<typeof quizSummarySchema>;
export const quizListSchema = z.array(quizSummarySchema);
