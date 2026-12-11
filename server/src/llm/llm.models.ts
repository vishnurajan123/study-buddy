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
    models.groq = { model: createGroq({ apiKey: groq })(config.get('GROQ_MODEL', DEFAULT_GROQ_MODEL)) };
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
  models.default = { ...models[first]!, ...(rest.length > 0 && { fallback: rest }) };
  return models;
}
