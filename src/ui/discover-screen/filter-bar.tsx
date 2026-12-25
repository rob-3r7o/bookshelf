// What the pages with filters have in common: the button in the app bar, the sheet it opens, and
// below the bar the filters that are on, each to be taken away by itself. No Dart counterpart.
import CloseIcon from '@mui/icons-material/Close';
import FilterListIcon from '@mui/icons-material/FilterList';
import { Badge, Box, Button, Chip, IconButton, Tooltip } from '@mui/material';
import type { MouseEvent } from 'react';
import { td } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import type { DiscoverFilters } from '../../logic/discover/contract';
import { activeFilters, NO_FILTERS, withoutFilter } from '../../logic/discover/filter-params';
import { filterName } from './suggestion-text';

export const FILTER_BUTTON = 'discover-filter-button';

export function FilterButton({ count, onClick }: { count: number; onClick: () => void }) {
  const label = td('bookshelf_discover_filters');
  return (
    <Tooltip title={`${label} (F)`}>
      <IconButton
        id={FILTER_BUTTON}
        aria-label={count === 0 ? label : `${label}: ${count}`}
        onClick={onClick}
      >
        {/* Without a zero: the hidden figure would be text that the name of the button lacks. */}
        <Badge color="primary" badgeContent={count || null}>
          <FilterListIcon />
        </Badge>
      </IconButton>
    </Tooltip>
  );
}

export function ActiveFilters({
  filters,
  onChange,
}: {
  filters: DiscoverFilters;
  onChange: (filters: DiscoverFilters) => void;
}) {
  const active = activeFilters(filters);
  if (active.length === 0) return null;
  // What is used here goes away: the focus goes on to the filter after it, else before it, else to
  // the button that opens all of them. Not to "Clear filters", which goes away with the last but one.
  const followFocus = (event: MouseEvent<HTMLElement>) => {
    const used = event.currentTarget;
    const chips = [used.nextElementSibling, used.previousElementSibling].filter(
      (each) => each instanceof HTMLElement && each.matches('.MuiChip-root'),
    ) as HTMLElement[];
    const next = used.matches('.MuiChip-root') ? chips[0] : undefined;
    (next ?? document.getElementById(FILTER_BUTTON))?.focus();
  };
  return (
    <Box
      role="group"
      aria-label={td('bookshelf_discover_filters')}
      data-testid="active-filters"
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, px: 'var(--edge)', pt: 1.5 }}
    >
      {active.map((filter) => {
        const name = filterName(filter);
        const remove = (event: MouseEvent<HTMLElement>) => {
          followFocus(event);
          onChange(withoutFilter(filters, filter));
        };
        return (
          <Chip
            key={name}
            clickable
            color="primary"
            variant="outlined"
            label={name}
            aria-label={td('bookshelf_discover_remove_filter', [name])}
            icon={<CloseIcon />}
            onClick={remove}
            sx={{
              height: 'auto',
              minHeight: 32,
              maxWidth: '100%',
              '& .MuiChip-label': { whiteSpace: 'normal', overflowWrap: 'anywhere', py: 0.5 },
            }}
          />
        );
      })}
      {active.length > 1 ? (
        <Button
          size="small"
          onClick={(event) => {
            followFocus(event);
            onChange(NO_FILTERS);
          }}
        >
          {t('bookshelf_clear_filters')}
        </Button>
      ) : null}
    </Box>
  );
}
