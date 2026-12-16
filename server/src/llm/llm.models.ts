import type { ConfigService } from '@nestjs/config';
import type { AiModelDefinition } from '@nestjs/ai';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';

// The language models (SRS 8.4, NFR-6), registered by name for @nestjs/ai:
//
//   default    = Gemini Flash (free tier)      GEMINI_API_KEY, GEMINI_MODEL
//   groq       = Groq, fallback 1              GROQ_API_KEY, GROQ_MODEL
//   openrouter = an OpenRouter free model      OPENROUTER_API_KEY, OPENROUTER_MODEL
//
//   chat       = the same providers, Groq first (Phase 4: someone is waiting for the answer)
//   generate   = the same providers, Groq first (Phase 5: flashcards and quizzes)
//
// A call that names no model uses `default`. When it fails after its retries (quota used up,
// provider down), @nestjs/ai tries the models in `fallback`, in order, by itself.
// Only providers with a key are registered: Gemini alone works; the fallbacks are optional.
//
// Each provider package (@ai-sdk/google, ...) turns its own API into the AI SDK's one interface,
// so the rest of the code does not care which model answered (like one RN component with an iOS
// and an Android implementation behind it).

export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest'; // Google's alias for its current Flash model
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b'; // SRS 8.4

// Gemini Flash "thinks" before answering, and thinking tokens count against the free quota.
// Measured on 2026-12-11 (topics for a 3-excerpt note): default 318 to 550 thinking tokens for a
// 123-token answer; 'low' gave 0 thinking tokens and the same topics. It did not make calls faster:
// free-tier response times swung between 5 and 70 s either way. ('minimal' is refused by this model.)
const GEMINI_PROVIDER_OPTIONS = { google: { thinkingConfig: { thinkingLevel: 'low' } } };

// gpt-oss (Groq's default here) always reasons before it answers; the reasoning is time before the
// first word of a chat answer. 'low' keeps it short. (Other Groq models ignore the option.)
const GROQ_PROVIDER_OPTIONS = { groq: { reasoningEffort: 'low' } };
const GROQ_GENERATE_PROVIDER_OPTIONS = { groq: { reasoningEffort: 'medium' } };

// Output limit for model 'generate' (cards, quizzes): reasoning + the JSON answer. Without one,
// Groq stopped gpt-oss at exactly 3,072 tokens (6 of 9 quizzes on 2026-12-16, cut mid-answer, so
// 1 to 6 questions instead of 10). Not documented that we found; measured. A medium-reasoning quiz
// needs about 2,500 to 4,000.
export const GENERATE_MAX_OUTPUT_TOKENS = 6000;

export function buildModels(config: ConfigService): Record<string, AiModelDefinition> {
  const key = (name: string) => config.get<string>(name)?.trim() || undefined;
  const models: Record<string, AiModelDefinition> = {};

  const gemini = key('GEMINI_API_KEY');
  if (gemini) {
    models.gemini = {
      model: createGoogleGenerativeAI({ apiKey: gemini })(config.get('GEMINI_MODEL', DEFAULT_GEMINI_MODEL)),
      providerOptions: GEMINI_PROVIDER_OPTIONS,
    };
  }
  const groq = key('GROQ_API_KEY');
  if (groq) {
    models.groq = { model: createGroq({ apiKey: groq })(config.get('GROQ_MODEL', DEFAULT_GROQ_MODEL)), providerOptions: GROQ_PROVIDER_OPTIONS };
  }
  const openRouter = key('OPENROUTER_API_KEY');
  const openRouterModel = key('OPENROUTER_MODEL'); // e.g. a ":free" model; their list changes often
  if (openRouter && openRouterModel) {
    models.openrouter = { model: createOpenRouter({ apiKey: openRouter })(openRouterModel) };
  }

  const [first, ...rest] = Object.keys(models);
  if (!first) {
    throw new Error('No language model configured: add GEMINI_API_KEY to server/.env (see .env.example).');
  }
  // `default` is the first available provider, falling back to the others in order.
  models.default = withFallback(models, [first, ...rest]);
  // `chat`: Groq first. A chat answer streams to someone waiting for it (first word within 3 s,
  // NFR-4); Groq answered in 1 to 5 s on 2026-12-11, free-tier Gemini in 5 to 70 s.
  const groqFirst = ['groq', 'gemini', 'openrouter'].filter((name) => models[name]);
  models.chat = withFallback(models, groqFirst);
  // `generate`: cards and quizzes, Groq first too. Gemini's free tier allows 20 requests a day;
  // one document's cards alone could use them up. Its own name so the order can change on its own.
  // gpt-oss reasons 'medium' here, not 'low': nobody watches these words appear, and in the
  // step 5 quiz dry run 'low' wrote questions with two right options or a "net" figure the notes
  // never gave. (Only Groq's own options change; a fallback keeps its own.)
  models.generate = withFallback(models, groqFirst);
  if (groqFirst[0] === 'groq') models.generate.providerOptions = GROQ_GENERATE_PROVIDER_OPTIONS;
  return models;
}

// The first model of `order`, with the rest as its fallbacks.
function withFallback(models: Record<string, AiModelDefinition>, [first, ...rest]: string[]): AiModelDefinition {
  return { ...models[first!]!, ...(rest.length > 0 && { fallback: rest }) };
}
