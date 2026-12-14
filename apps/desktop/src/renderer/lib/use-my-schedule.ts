import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { MySchedule } from '../api/schedule-contracts.js';
import { useAuth } from '../auth/use-auth.js';

/**
 * The signed-in employee's own schedule. The cache key carries the person: several people use
 * the same computer, and nobody may see a colleague's schedule left in the cache.
 */
export function useMySchedule(): UseQueryResult<MySchedule> {
  const { api, session } = useAuth();
  return useQuery({
    queryKey: ['my-schedule', session?.user.id ?? ''],
    queryFn: () => api.getMySchedule(),
  });
}
