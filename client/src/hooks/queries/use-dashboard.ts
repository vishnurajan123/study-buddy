import { useQuery } from '@tanstack/react-query';
import { getDashboard } from '@/services/dashboard';

export const DASHBOARD_QUERY_KEY = ['dashboard'];

// The Today page's data. Read when the page opens; marked old by every grade, quiz answer and
// card change (hooks/mutations/mark-progress-old.ts), so coming back to Today shows fresh numbers.
export function useDashboard() {
  return useQuery({ queryKey: DASHBOARD_QUERY_KEY, queryFn: getDashboard });
}
