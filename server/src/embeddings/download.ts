// Downloads both local models into MODELS_DIR: bun run models:download
// The Docker image runs this while it is built, so the models ship inside the image: the API
// starts without fetching ~126 MB from Hugging Face, and works if Hugging Face is down.
// It loads each model once through the same services the app uses, so the exact files the app
// asks for (q8 weights, tokenizer) are the ones downloaded.
import type { ConfigService } from '@nestjs/config';
import { EmbeddingService } from './embedding.service.ts';
import { RerankerService } from './reranker.service.ts';

const config = { get: (key: string, fallback?: unknown) => process.env[key] ?? fallback } as unknown as ConfigService;
await new EmbeddingService(config).embed(['warm-up']);
await new RerankerService(config).score('warm-up', ['warm-up']);
console.log(`Models ready in ${process.env.MODELS_DIR ?? 'models'}.`);
