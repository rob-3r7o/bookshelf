// Port of lib/ui/settings_screen/set_default_book_tags_screen.dart: the default tags as selected
// chips, then the library's other tags; a chip adds or removes its tag, the field adds a new one.
//
// Deviations: submitting a tag that is already a default keeps it, and '|' is removed
// (decision 6, as the book form does); an "Add tag" button beside the field; changes are
// announced, and the focus stays on the chip (or moves to a neighbour when the chip goes).
import AddIcon from '@mui/icons-material/Add';
import CheckIcon from '@mui/icons-material/Check';
import { Box, Chip, IconButton, InputAdornment, TextField, Typography } from '@mui/material';
import { useId, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { t } from '../../core/i18n/en';
import { normalizeTag } from '../../logic/cubit/edit-book-cubit';
import { useAppStores, useDefaultBookTags, useLibrary } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { isolate } from '../common/rtl';
import { Announcer } from './announcer';

/** Dart's field length here (the book form allows one more). */
const MAX_DEFAULT_TAG_LENGTH = 99;

export function SetDefaultBookTagsScreen() {
  const defaults = useDefaultBookTags((s) => s.tags);
  const libraryTags = useLibrary((s) => s.tags);
  const { defaultTags } = useAppStores();
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const chips = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const labelId = useId();

  const selected = new Set(defaults);
  const shown = [...new Set([...defaults, ...libraryTags])].filter((tag) => tag !== '');
  const chipElements = () => [
    ...(chips.current?.querySelectorAll<HTMLElement>('[data-tag]') ?? []),
  ];

  const toggle = (tag: string) => {
    const index = shown.indexOf(tag);
    flushSync(() => {
      defaultTags.getState().updateTag(tag);
      setMessage(
        t(selected.has(tag) ? 'bookshelf_default_tag_removed' : 'bookshelf_default_tag_added', [
          tag,
        ]),
      );
    });
    // The chip moves between the groups, or goes if no book has its tag.
    const after = chipElements();
    const same = after.find((el) => el.dataset.tag === tag);
    (same ?? after[Math.min(index, after.length - 1)] ?? input.current)?.focus();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const tag = normalizeTag(text);
    setText('');
    if (tag === null || selected.has(tag)) return;
    defaultTags.getState().updateTag(tag);
    setMessage(t('bookshelf_default_tag_added', [isolate(tag)]));
  };

  return (
    <>
      <ScreenAppBar title={t('set_default_tags')} back="always" backFallback={paths.settings} />
      <Box data-testid="route-settings-default-tags" sx={{ maxWidth: 640, p: 2 }}>
        <Box
          ref={chips}
          role="group"
          aria-label={t('set_default_tags')}
          sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: shown.length > 0 ? 4 : 0 }}
        >
          {shown.map((tag) => {
            const on = selected.has(tag);
            return (
              <Chip
                key={tag}
                data-tag={tag}
                data-testid="default-tag-chip"
                aria-pressed={on}
                color={on ? 'secondary' : 'default'}
                icon={on ? <CheckIcon /> : undefined}
                label={tag}
                onClick={() => toggle(tag)}
                sx={{
                  maxWidth: '100%',
                  height: 'auto',
                  minHeight: 32,
                  py: 0.5,
                  '& .MuiChip-label': { overflowWrap: 'anywhere', whiteSpace: 'normal' },
                  '&.Mui-focusVisible': {
                    outline: '2px solid',
                    outlineColor: 'primary.main',
                    outlineOffset: 2,
                  },
                }}
              />
            );
          })}
        </Box>
        <Typography component="label" id={labelId} htmlFor={`${labelId}-input`}>
          {t('add_new_default_tag')}
        </Typography>
        <Box component="form" onSubmit={submit} sx={{ mt: 1 }}>
          <TextField
            id={`${labelId}-input`}
            inputRef={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            variant="filled"
            fullWidth
            hiddenLabel
            autoComplete="off"
            slotProps={{
              htmlInput: {
                maxLength: MAX_DEFAULT_TAG_LENGTH,
                autoCapitalize: 'none',
                enterKeyHint: 'done',
              },
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      type="submit"
                      edge="end"
                      aria-label={t('bookshelf_add_tag')}
                      disabled={normalizeTag(text) === null}
                    >
                      <AddIcon />
                    </IconButton>
                  </InputAdornment>
                ),
              },
            }}
          />
        </Box>
        <Announcer message={message} />
      </Box>
    </>
  );
}
