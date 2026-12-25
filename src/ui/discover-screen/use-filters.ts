// The filters in the address of the page (plans/phase-10.md contract 7). A change replaces the entry
// in the history, so that Back leaves the page and does not step through them.
// No Dart counterpart.
import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { DiscoverFilters } from '../../logic/discover/contract';
import { filterSearch, parseFilters } from '../../logic/discover/filter-params';

export interface UsedFilters {
  filters: DiscoverFilters;
  /** `?genre=…`, in one spelling whatever the address says; empty without a filter. */
  search: string;
  change: (filters: DiscoverFilters) => void;
}

export function useFilters(): UsedFilters {
  const location = useLocation();
  const navigate = useNavigate();
  const search = filterSearch(parseFilters(new URLSearchParams(location.search)));
  const filters = useMemo(() => parseFilters(new URLSearchParams(search)), [search]);
  const change = useCallback(
    (next: DiscoverFilters) =>
      void navigate(
        { search: filterSearch(next) },
        { replace: true, state: location.state as unknown },
      ),
    [navigate, location.state],
  );
  return { filters, search, change };
}
