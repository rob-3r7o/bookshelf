// The field of the Open Library search: an "x" that empties it, and books and authors that are
// suggested while typing (logic/search-names). They come from a list on the device: nothing is sent
// before the search. A combobox as in the ARIA patterns: the focus stays in the field. No Dart
// counterpart.
import ClearIcon from '@mui/icons-material/Clear';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import PersonIcon from '@mui/icons-material/Person';
import { Box, IconButton, InputAdornment, Paper, TextField, Typography } from '@mui/material';
import { visuallyHidden } from '@mui/utils';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { t } from '../../core/i18n/en';
import type { NameScope, Suggestion } from '../../logic/search-names/names-index';
import type { Names } from '../../logic/search-names/names-client';

const MOST = 6;
const ROW = 56;
/** Room for so many is always taken, also where the keyboard leaves less: they can be scrolled. */
const LEAST_ROWS = 2;

const nameOf = (item: Suggestion) => (item.kind === 'author' ? item.name : item.title);

export function SearchField({
  value,
  onChange,
  onPick,
  scope,
  names,
  maxLength,
  autoFocus,
}: {
  value: string;
  onChange: (text: string) => void;
  onPick: (item: Suggestion) => void;
  /** Null: an ISBN, for which there is nothing to suggest. */
  scope: NameScope | null;
  /** Starts them when they are needed first. */
  names: () => Names;
  maxLength: number;
  autoFocus: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  /** What they were asked for goes with them: with another chip they are not shown. */
  const [found, setFound] = useState<{
    items: Suggestion[];
    scope: NameScope;
    text: string;
  } | null>(null);
  const [active, setActive] = useState(-1);
  const [room, setRoom] = useState<number | null>(null);
  const asked = useRef(0);
  const items = found !== null && found.scope === scope ? found.items : [];
  const isOpen = items.length > 0;

  const close = () => {
    asked.current++;
    setFound(null);
    setActive(-1);
  };

  const ask = (text: string) => {
    const mine = ++asked.current;
    setActive(-1);
    if (scope === null || text.trim().length < 2) {
      setFound(null);
      return;
    }
    void names()
      .suggest(text, scope, MOST)
      .then((next) => {
        if (mine !== asked.current) return;
        // A single one that is there already says nothing.
        const isThere = next.length === 1 && nameOf(next[0]!) === text.trim();
        setFound(isThere ? null : { items: next, scope, text });
      });
  };

  // Searching closes them, also by the button.
  useEffect(() => {
    const form = input.current?.form;
    form?.addEventListener('submit', close);
    return () => form?.removeEventListener('submit', close);
  });
  useEffect(() => () => void asked.current++, []);

  // Not behind the keyboard of a phone.
  useEffect(() => {
    if (!isOpen) return undefined;
    const viewport = window.visualViewport;
    const measure = () => {
      const top = list.current?.getBoundingClientRect().top;
      if (top === undefined) return;
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      setRoom(Math.max(LEAST_ROWS * ROW, bottom - top - 8));
    };
    measure();
    viewport?.addEventListener('resize', measure);
    viewport?.addEventListener('scroll', measure);
    return () => {
      viewport?.removeEventListener('resize', measure);
      viewport?.removeEventListener('scroll', measure);
    };
  }, [isOpen]);

  const pick = (item: Suggestion) => {
    close();
    onPick(item);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // While a Japanese word is being composed, the keys belong to that.
    if (!isOpen || event.nativeEvent.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      // Those of the text before, for the moment until the new ones are there.
      if (found?.text !== value) return;
      // One place more than there are: the field itself, with nothing chosen.
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = ((active + 1 + step + items.length + 1) % (items.length + 1)) - 1;
      setActive(next);
      list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      pick(items[active]!);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };

  return (
    <>
      <TextField
        fullWidth
        autoFocus={autoFocus}
        inputRef={input}
        value={value}
        onChange={(event) => {
          const text = event.target.value.slice(0, maxLength);
          onChange(text);
          ask(text);
        }}
        onKeyDown={onKeyDown}
        onBlur={close}
        placeholder={t('bookshelf_ol_search_label')}
        sx={{ flex: 1, minWidth: 0 }}
        slotProps={{
          htmlInput: {
            role: 'combobox',
            'aria-label': t('bookshelf_ol_search_label'),
            'aria-autocomplete': 'list',
            'aria-expanded': isOpen,
            'aria-controls': isOpen ? `${id}-list` : undefined,
            'aria-activedescendant': active >= 0 ? `${id}-${active}` : undefined,
            maxLength,
            dir: scope === null ? 'ltr' : undefined,
            enterKeyHint: 'search',
            autoComplete: 'off',
            autoCorrect: 'off',
            spellCheck: false,
            'data-testid': 'ol-search-input',
          },
          input: {
            endAdornment:
              value === '' ? null : (
                <InputAdornment position="end">
                  <IconButton
                    edge="end"
                    aria-label={t('bookshelf_aria_clear_field')}
                    // The field keeps the focus, and a phone its keyboard.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      close();
                      onChange('');
                      input.current?.focus();
                    }}
                  >
                    <ClearIcon />
                  </IconButton>
                </InputAdornment>
              ),
          },
        }}
      />
      <Box role="status" sx={visuallyHidden}>
        {isOpen ? t('bookshelf_ol_suggestions', [items.length]) : ''}
      </Box>
      {isOpen ? (
        <Paper
          elevation={8}
          sx={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 10 }}
        >
          <Box
            component="ul"
            ref={list}
            id={`${id}-list`}
            role="listbox"
            aria-label={t('bookshelf_ol_suggestions_label')}
            data-testid="ol-suggestions"
            sx={{
              listStyle: 'none',
              m: 0,
              p: 0,
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              maxHeight: room ?? MOST * ROW,
            }}
          >
            {items.map((item, at) => (
              <Box
                component="li"
                key={`${item.kind} ${nameOf(item)} ${at}`}
                id={`${id}-${at}`}
                role="option"
                aria-selected={at === active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(item)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  px: 1.5,
                  py: 0.75,
                  minHeight: ROW,
                  boxSizing: 'border-box',
                  cursor: 'pointer',
                  bgcolor: at === active ? 'action.selected' : undefined,
                  '&:hover': { bgcolor: at === active ? 'action.selected' : 'action.hover' },
                }}
              >
                {item.kind === 'author' ? (
                  <PersonIcon color="action" aria-hidden />
                ) : (
                  <MenuBookIcon color="action" aria-hidden />
                )}
                <Box sx={{ minWidth: 0 }}>
                  <Typography noWrap dir="auto">
                    {nameOf(item)}
                  </Typography>
                  <Typography noWrap variant="body2" color="text.secondary" dir="auto">
                    {item.kind === 'author' ? t('author') : item.author}
                  </Typography>
                </Box>
              </Box>
            ))}
          </Box>
        </Paper>
      ) : null}
    </>
  );
}
