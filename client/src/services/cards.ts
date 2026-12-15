import {
  cardListSchema,
  cardSchema,
  topicDetailSchema,
  type CardDto,
  type CreateCardInput,
  type TopicDetailDto,
  type UpdateCardInput,
} from 'core';
import { api } from './api';

// Topics and their flashcards (/api/topics, /api/cards). Like every service: plain async functions
// that throw on failure and check the response with the core schema.

export async function getTopic(id: string): Promise<TopicDetailDto> {
  const { data } = await api.get(`/topics/${id}`);
  return topicDetailSchema.parse(data);
}

// Queues the topic's card job (202). The topic then reads 'generating' until it is done.
export async function generateCards(topicId: string): Promise<void> {
  await api.post(`/topics/${topicId}/cards/generate`);
}

export async function listCards(topicId: string): Promise<CardDto[]> {
  const { data } = await api.get('/cards', { params: { topicId } }); // -> /cards?topicId=...
  return cardListSchema.parse(data);
}

export async function createCard(input: CreateCardInput): Promise<CardDto> {
  const { data } = await api.post('/cards', input);
  return cardSchema.parse(data);
}

export async function updateCard(id: string, input: UpdateCardInput): Promise<CardDto> {
  const { data } = await api.patch(`/cards/${id}`, input);
  return cardSchema.parse(data);
}

export async function deleteCard(id: string): Promise<void> {
  await api.delete(`/cards/${id}`);
}

export async function reportCard(id: string): Promise<CardDto> {
  const { data } = await api.post(`/cards/${id}/report`);
  return cardSchema.parse(data);
}
