// Port of widgets/ol_search_type_chip.dart: the four search modes as a radio group of chips.
// Roving tabindex: one tab stop (the selected chip); arrow keys move the choice and select it
// (like native radios), Home/End jump to the ends. Selecting re-runs the search (the screen does).
import { Box, Chip } from '@mui/material';
import { useRef, type KeyboardEvent } from 'react';
import { OLSearchType } from '../../core/constants/enums/ol-search-type';
import { t, type StringKey } from '../../core/i18n/en';
import { OL_SEARCH_TYPE_CHOICES, olTypeSlug, type OlSearchTypeChoice } from '../app-shell/routes';
import { arrowStep } from '../common/rtl';

const LABEL: Record<OlSearchTypeChoice, StringKey> = {
  [OLSearchType.general]: 'general_search',
  [OLSearchType.title]: 'title',
  [OLSearchType.author]: 'author',
  [OLSearchType.isbn]: 'isbn',
};

export function SearchTypeChips({
  value,
  onChange,
}: {
  value: OlSearchTypeChoice;
  onChange: (type: OlSearchTypeChoice) => void;
}) {
  const refs = useRef(new Map<OlSearchTypeChoice, HTMLElement>());

  const onKeyDown = (event: KeyboardEvent) => {
    const at = OL_SEARCH_TYPE_CHOICES.indexOf(value);
    const last = OL_SEARCH_TYPE_CHOICES.length - 1;
    let next: number;
    // Left and right as the chips are drawn: they swap in a right-to-left language.
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : arrowStep(event);
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (at + step + last + 1) % (last + 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    const type = OL_SEARCH_TYPE_CHOICES[next]!;
    onChange(type);
    refs.current.get(type)?.focus();
  };

  return (
    <Box
      role="radiogroup"
      aria-label={t('bookshelf_ol_search_type')}
      onKeyDown={onKeyDown}
      sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}
    >
      {OL_SEARCH_TYPE_CHOICES.map((type) => {
        const selected = type === value;
        return (
          <Chip
            key={type}
            ref={(el: HTMLElement | null) => {
              if (el) refs.current.set(type, el);
              else refs.current.delete(type);
            }}
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            label={t(LABEL[type])}
            color={selected ? 'primary' : 'default'}
            variant={selected ? 'filled' : 'outlined'}
            onClick={() => onChange(type)}
            data-testid={`ol-type-${olTypeSlug(type)}`}
            sx={{ height: 40, borderRadius: 5 }}
          />
        );
      })}
    </Box>
  );
}
