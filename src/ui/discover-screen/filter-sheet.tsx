// The filters of Discover, in a sheet that stays open: each acts at once on the page behind it. They
// live in the address, only the country of the charts is stored. No Dart counterpart.
import {
  Box,
  Button,
  Chip,
  FormControlLabel,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { td } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import { tg } from '../../core/i18n/genres';
import type { DiscoverFilters } from '../../logic/discover/contract';
import {
  activeFilters,
  exactNumber,
  LENGTHS,
  NO_FILTERS,
  YEARS,
} from '../../logic/discover/filter-params';
import { GENRES, type Genre } from '../../model/discover/genres';
import { ResponsiveSheet } from '../app-shell/responsive-sheet';
import { useLayout } from '../app-shell/use-layout';
import { CountrySelect } from './country-select';
import { filterName, genreName } from './suggestion-text';

/** In large text the words of a chip go on in a second line. */
const chipSx = {
  height: 'auto',
  minHeight: 32,
  maxWidth: '100%',
  '& .MuiChip-label': { whiteSpace: 'normal', overflowWrap: 'anywhere', py: 0.5 },
} as const;

function Choice({ label, isOn, onClick }: { label: string; isOn: boolean; onClick: () => void }) {
  return (
    <Chip
      label={label}
      clickable
      aria-pressed={isOn}
      color={isOn ? 'primary' : 'default'}
      variant={isOn ? 'filled' : 'outlined'}
      onClick={onClick}
      sx={chipSx}
    />
  );
}

function Choices({
  label,
  children,
  exact,
}: {
  label: string;
  children: ReactNode;
  exact?: ReactNode;
}) {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id}>
      <Typography id={id} component="h3" sx={{ fontSize: '0.875rem', fontWeight: 'bold', mb: 1 }}>
        {label}
      </Typography>
      <Box role="group" aria-labelledby={id} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        {children}
      </Box>
      {exact}
    </Box>
  );
}

/** So long nothing was typed: half a year is none to look for. */
const TYPED_MS = 700;

/** An exact number beside the ranges. It counts a moment after the last digit, or with Enter. */
function Exact({
  label,
  chosen,
  onChange,
}: {
  label: string;
  /** This number, a range beside it, or nothing. */
  chosen: number | string | null;
  onChange: (value: number | null) => void;
}) {
  const shown = typeof chosen === 'number' ? String(chosen) : '';
  const [text, setText] = useState(shown);
  const [typedAt, setTypedAt] = useState(0);
  /** What this field has said last: it comes back as `chosen`, while more may have been typed. */
  const [said, setSaid] = useState(chosen);
  const [seen, setSeen] = useState(chosen);
  if (seen !== chosen) {
    setSeen(chosen);
    // Chosen or taken away elsewhere: a range, "Clear filters", the browser's way back. That counts,
    // and not what was being typed.
    if (said !== chosen) {
      setSaid(chosen);
      setText(shown);
      setTypedAt(0);
    }
  }
  const apply = useRef(() => {});
  useEffect(() => {
    apply.current = () => {
      const typed = exactNumber(text);
      // An empty field beside a range says nothing.
      if (typed === (typeof chosen === 'number' ? chosen : null)) return;
      setSaid(typed);
      onChange(typed);
    };
  });
  useEffect(() => {
    if (typedAt === 0) return undefined;
    const timer = setTimeout(() => apply.current(), TYPED_MS);
    return () => clearTimeout(timer);
  }, [typedAt]);
  return (
    <TextField
      size="small"
      label={label}
      value={text}
      onChange={(event) => {
        setText(event.target.value.replace(/\D/g, '').slice(0, 4));
        setTypedAt((count) => count + 1);
      }}
      onBlur={() => apply.current()}
      onKeyDown={(event) => {
        // Escape closes the sheet: what is typed is meant all the same.
        if (event.key === 'Enter' || event.key === 'Escape') apply.current();
      }}
      slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
      sx={{ mt: 1.5, width: '16rem', maxWidth: '100%' }}
    />
  );
}

export function FilterSheet({
  open,
  onClose,
  filters,
  onChange,
  foundNothing,
}: {
  open: boolean;
  onClose: () => void;
  filters: DiscoverFilters;
  onChange: (filters: DiscoverFilters) => void;
  foundNothing: boolean;
}) {
  // The page says so too, which is not to be seen behind the sheet of a phone or a tablet.
  const isAlone = useLayout() !== 'desktop';
  const toggleGenre = (genre: Genre) =>
    onChange({
      ...filters,
      genres: filters.genres.includes(genre)
        ? filters.genres.filter((each) => each !== genre)
        : [...filters.genres, genre],
    });
  const isAny = activeFilters(filters).length > 0;
  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title={td('bookshelf_discover_filters')}
      sidePanel
      data-testid="discover-filters"
    >
      <Box role="status">
        {foundNothing && isAlone ? (
          <Typography sx={{ fontSize: '0.875rem', pb: 1.5 }} color="error">
            {td('bookshelf_discover_none')}
          </Typography>
        ) : null}
      </Box>
      <Stack spacing={2.5} sx={{ pt: 1, pb: 1 }}>
        <Choices label={tg('bookshelf_discover_genres')}>
          {GENRES.map((genre) => (
            <Choice
              key={genre}
              label={genreName(genre)}
              isOn={filters.genres.includes(genre)}
              onClick={() => toggleGenre(genre)}
            />
          ))}
        </Choices>
        <Choices
          label={td('bookshelf_discover_length')}
          exact={
            <Exact
              label={td('bookshelf_discover_length_exact')}
              chosen={filters.length}
              onChange={(length) => onChange({ ...filters, length })}
            />
          }
        >
          {LENGTHS.map((value) => (
            <Choice
              key={value}
              label={filterName({ kind: 'length', value })}
              isOn={filters.length === value}
              onClick={() =>
                onChange({ ...filters, length: filters.length === value ? null : value })
              }
            />
          ))}
        </Choices>
        <Choices
          label={td('bookshelf_discover_years')}
          exact={
            <Exact
              label={td('bookshelf_discover_years_exact')}
              chosen={filters.years}
              onChange={(years) => onChange({ ...filters, years })}
            />
          }
        >
          {YEARS.map((value) => (
            <Choice
              key={value}
              label={filterName({ kind: 'years', value })}
              isOn={filters.years === value}
              onClick={() =>
                onChange({ ...filters, years: filters.years === value ? null : value })
              }
            />
          ))}
        </Choices>
        <div>
          <FormControlLabel
            control={
              <Switch
                checked={filters.newAuthors}
                onChange={(event) => onChange({ ...filters, newAuthors: event.target.checked })}
              />
            }
            label={filterName({ kind: 'authors' })}
          />
        </div>
        <CountrySelect />
        <Button
          sx={{ alignSelf: 'flex-start', '&[aria-disabled=true]': { opacity: 0.5 } }}
          // Not `disabled`: that would drop the focus of whoever has just pressed it.
          aria-disabled={!isAny}
          onClick={() => {
            if (isAny) onChange(NO_FILTERS);
          }}
        >
          {t('bookshelf_clear_filters')}
        </Button>
      </Stack>
    </ResponsiveSheet>
  );
}
