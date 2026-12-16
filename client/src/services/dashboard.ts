import { dashboardSchema, type DashboardDto } from 'core';
import { browserTimeZone } from '@/lib/time-zone';
import { api } from './api';

// GET /api/dashboard (Phase 6, FR-22): review counts, streak, activity, mastery per topic and the
// practice quizzes waiting, for the student's day (hence the time zone).
export async function getDashboard(): Promise<DashboardDto> {
  const { data } = await api.get('/dashboard', { params: { tz: browserTimeZone() } });
  return dashboardSchema.parse(data);
}
