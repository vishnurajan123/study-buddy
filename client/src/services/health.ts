import { healthResponseSchema, type HealthResponse } from 'core';
import { api } from './api';

// GET /api/health. Throws if the API is unreachable or replies with an unexpected shape.
export async function getHealth(): Promise<HealthResponse> {
  const { data } = await api.get('/health');
  return healthResponseSchema.parse(data);
}
