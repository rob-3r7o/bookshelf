// Port of lib/ui/add_book_screen/widgets/tags_text_field.dart: a tag input with suggestions from
// the tags already in the library (minus the selected ones), Enter adds the typed tag, and the
// selected tags are chips below it; a chip removes its tag when clicked.
//
// Deviations: an "Add tag" button next to the field (mouse and touch); tag normalisation is the
// draft's (trimmed, no '|', never empty; decision 5); Enter on an empty field does nothing
// (Dart dismissed the keyboard).
import AddIcon from '@mui/icons-material/Add';
import SellIcon from '@mui/icons-material/Sell';
import {
  Autocomplete,
  Box,
  Chip,
  IconButton,
  InputAdornment,
  Paper,
  TextField,
} from '@mui/material';
import { t } from '../../../core/i18n/en';
import { normalizeForSearch } from '../../../core/helpers/helpers';
import { ab } from '../strings';
import { selectedTags } from '../selected-tags';

export const MAX_TAG_LENGTH = 100;
const MAX_SUGGESTIONS = 50;

export function TagsTextField({
  tags,
  allTags,
  text,
  onTextChange,
  onAdd,
  onRemove,
  readOnly = false,
}: {
  /** The draft's joined tags. */
  tags: string | null;
  allTags: readonly string[];
  /** The text typed but not added yet. */
  text: string;
  onTextChange: (text: string) => void;
  onAdd: (tag: string) => void;
  onRemove: (tag: string) => void;
  readOnly?: boolean;
}) {
  const chosen = selectedTags(tags);
  const add = (tag: string) => {
    if (readOnly || tag.trim() === '') return;
    onAdd(tag);
    onTextChange('');
  };

  return (
    <Paper
      elevation={0}
      sx={{ bgcolor: 'action.hover', borderRadius: 3, p: 0.5, pb: chosen.length > 0 ? 1 : 0.5 }}
    >
      <Autocomplete
        freeSolo
        disableClearable
        readOnly={readOnly}
        options={allTags}
        value=""
        openOnFocus
        inputValue={text}
        onInputChange={(_, next, reason) => {
          if (reason === 'input') onTextChange(next);
        }}
        onChange={(_, picked) => {
          if (typeof picked === 'string') add(picked);
        }}
        filterOptions={(options, { inputValue }) => {
          const query = normalizeForSearch(inputValue);
          const taken = new Set(chosen);
          const found: string[] = [];
          for (const option of options) {
            if (taken.has(option) || !normalizeForSearch(option).includes(query)) continue;
            found.push(option);
            if (found.length === MAX_SUGGESTIONS) break;
          }
          return found;
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            label={t('enter_tags')}
            variant="filled"
            fullWidth
            data-testid="tags-input"
            slotProps={{
              ...params.slotProps,
              input: {
                ...params.slotProps.input,
                disableUnderline: true,
                readOnly,
                sx: { borderRadius: 3 },
                startAdornment: (
                  <InputAdornment position="start">
                    <SellIcon color="primary" />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      edge="end"
                      aria-label={ab('bookshelf_add_tag')}
                      disabled={text.trim() === '' || readOnly}
                      onClick={() => add(text)}
                    >
                      <AddIcon />
                    </IconButton>
                  </InputAdornment>
                ),
              },
              htmlInput: { ...params.slotProps.htmlInput, maxLength: MAX_TAG_LENGTH },
            }}
          />
        )}
      />
      {chosen.length > 0 ? (
        <Box
          role="group"
          aria-label={ab('bookshelf_tags_selected')}
          sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, px: 1, pt: 1 }}
        >
          {chosen.map((tag) => (
            <Chip
              key={tag}
              // A real button leaves Ctrl+Enter to the form; as a `div`, MUI takes it for Enter.
              component="button"
              data-testid="tag-chip"
              color="secondary"
              label={tag}
              onClick={readOnly ? undefined : () => onRemove(tag)}
              onDelete={readOnly ? undefined : () => onRemove(tag)}
              aria-label={t('bookshelf_aria_remove_tag', [tag])}
              sx={{
                maxWidth: '100%',
                height: 'auto',
                py: 0.5,
                '& .MuiChip-label': { overflowWrap: 'anywhere', whiteSpace: 'normal' },
              }}
            />
          ))}
        </Box>
      ) : null}
    </Paper>
  );
}
