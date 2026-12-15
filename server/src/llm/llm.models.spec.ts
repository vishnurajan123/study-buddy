import type { ConfigService } from '@nestjs/config';
import { buildModels } from './llm.models.ts';

// The fallback order of NFR-6, from whichever keys are set. No network: the models are only built.
// A stand-in config that knows only these values: a real ConfigService also reads process.env,
// where the test setup puts a fake Gemini key (vitest.config.ts), so "no key" could not be tested.
const models = (env: Record<string, string>) =>
  buildModels({ get: (key: string, fallback?: unknown) => env[key] ?? fallback } as ConfigService);

describe('buildModels', () => {
  it('uses Gemini alone when only its key is set', () => {
    const result = models({ GEMINI_API_KEY: 'k' });
    expect(Object.keys(result).sort()).toEqual(['chat', 'default', 'gemini', 'generate']);
    expect(result.default!.fallback).toBeUndefined();
    // Thinking turned down (quota), and the default model carries the same settings.
    expect(result.gemini!.providerOptions).toEqual({ google: { thinkingConfig: { thinkingLevel: 'low' } } });
    expect(result.default!.providerOptions).toEqual(result.gemini!.providerOptions);
  });

  it('falls back from Gemini to Groq to OpenRouter, in that order', () => {
    const result = models({
      GEMINI_API_KEY: 'k',
      GROQ_API_KEY: 'k',
      OPENROUTER_API_KEY: 'k',
      OPENROUTER_MODEL: 'some/model:free',
    });
    expect(result.default!.model).toBe(result.gemini!.model);
    expect(result.default!.fallback).toEqual(['groq', 'openrouter']);
    // Chat: Groq first (speed), then Gemini, then OpenRouter.
    expect(result.chat!.model).toBe(result.groq!.model);
    expect(result.chat!.fallback).toEqual(['gemini', 'openrouter']);
    // Cards and quizzes: Groq first too (Gemini's free tier is 20 requests a day).
    expect(result.generate!.model).toBe(result.groq!.model);
    expect(result.generate!.fallback).toEqual(['gemini', 'openrouter']);
    expect(result.groq!.providerOptions).toEqual({ groq: { reasoningEffort: 'low' } });
    expect(result.chat!.providerOptions).toEqual({ groq: { reasoningEffort: 'low' } });
    expect(result.generate!.providerOptions).toEqual({ groq: { reasoningEffort: 'medium' } });
  });

  it('skips a provider without a key, or OpenRouter without a model name', () => {
    const result = models({ GEMINI_API_KEY: '', GROQ_API_KEY: 'k', OPENROUTER_API_KEY: 'k' });
    expect(Object.keys(result).sort()).toEqual(['chat', 'default', 'generate', 'groq']);
  });

  it('refuses to start with no provider at all', () => {
    expect(() => models({})).toThrow(/GEMINI_API_KEY/);
  });
});
