// Port of lib/ui/add_book_screen/widgets/book_text_field.dart: a filled field with a leading
// icon, a clear button, a length limit, and (author, publisher) suggestions from the library.
//
// Deviations:
//  - Title, subtitle, author and publisher wrap over several lines like Dart's `maxLines: 5`, but
//    Enter does not insert a line break and pasted line breaks become spaces (Dart's multi-line
//    field would store them in a one-line value).
//  - Suggestions appear while typing (Dart also shows them for an empty field) and are limited to
//    50 matches, so a library with thousands of authors stays fast.
//  - Text capitalisation is a keyboard hint (`autoCapitalize`), as in Dart; nothing is forced.
import ClearIcon from '@mui/icons-material/Clear';
import {
  Autocomplete,
  IconButton,
  InputAdornment,
  TextField,
  type AutocompleteRenderInputParams,
} from '@mui/material';
import type { KeyboardEvent, ReactElement, ReactNode, Ref } from 'react';
import { normalizeForSearch } from '../../../core/helpers/helpers';
import { fieldOf, focusAfter } from '../../common/focus-after';
import { ab } from '../strings';

const MAX_SUGGESTIONS = 50;

export interface BookTextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  icon: ReactElement;
  maxLength: number;
  /** `single`: one line; `wrap`: one value over several lines (Enter does nothing); `long`: paragraphs. */
  lines?: 'single' | 'wrap' | 'long';
  /** Show "n / max" under the field (Dart `hideCounter: false`). */
  counter?: boolean;
  /** Keeps what the user typed from being stored, e.g. digits only. */
  filter?: (text: string) => string;
  inputMode?: 'text' | 'numeric' | 'decimal';
  /** A code or a number: left to right in every language. */
  ltr?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoFocus?: boolean;
  /** The draft is read-only while it is being saved. */
  readOnly?: boolean;
  error?: boolean;
  helperText?: string;
  suggestions?: readonly string[];
  inputRef?: Ref<HTMLInputElement | HTMLTextAreaElement>;
  testId?: string;
  endAdornment?: ReactNode;
}

function Field({ params, ...p }: BookTextFieldProps & { params?: AutocompleteRenderInputParams }) {
  const { label, value, icon, maxLength, lines = 'single', readOnly = false } = p;
  const change = (raw: string) => {
    let text = lines === 'long' ? raw : raw.replace(/[\r\n]+/g, ' ');
    if (p.filter) text = p.filter(text);
    if (text !== value) p.onChange(text);
  };
  const noEnter = (event: KeyboardEvent) => {
    if (lines === 'wrap' && event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
    }
  };
  const clearButton =
    !readOnly && value !== '' ? (
      <IconButton
        size="small"
        edge="end"
        // Keyboard users edit the text itself; the button is for mouse and touch.
        tabIndex={-1}
        aria-label={ab('bookshelf_clear_named', [label])}
        onClick={(e) => {
          const field = fieldOf(e.currentTarget);
          change('');
          focusAfter(e, field);
        }}
      >
        <ClearIcon fontSize="small" />
      </IconButton>
    ) : null;
  const paramInput = params?.slotProps.input;

  return (
    <TextField
      {...params}
      label={label}
      variant="filled"
      fullWidth
      multiline={lines !== 'single'}
      minRows={1}
      maxRows={lines === 'long' ? 15 : 5}
      autoFocus={p.autoFocus}
      error={p.error}
      helperText={
        p.helperText ??
        // Without letters `bdi` is left to right: "5 / 100" in every language.
        (p.counter ? (
          <bdi>
            {value.length} / {maxLength}
          </bdi>
        ) : undefined)
      }
      inputRef={p.inputRef}
      value={params ? undefined : value}
      onChange={params ? undefined : (e) => change(e.target.value)}
      data-testid={p.testId}
      slotProps={{
        ...params?.slotProps,
        input: {
          ...paramInput,
          disableUnderline: true,
          readOnly,
          startAdornment: (
            // Over several lines the icon stays beside the first one (7px: the padding Autocomplete
            // gives the text).
            <InputAdornment
              position="start"
              style={
                lines === 'single' ? undefined : { marginTop: params ? 7 : 0, height: '1.4375em' }
              }
            >
              {icon}
            </InputAdornment>
          ),
          endAdornment: (
            <>
              {clearButton}
              {p.endAdornment}
              {paramInput?.endAdornment}
            </>
          ),
          sx: { borderRadius: 3, alignItems: lines === 'single' ? 'center' : 'flex-start' },
        },
        htmlInput: {
          ...params?.slotProps.htmlInput,
          maxLength,
          inputMode: p.inputMode,
          dir: p.ltr ? 'ltr' : undefined,
          autoCapitalize: p.autoCapitalize,
          onKeyDown: noEnter,
        },
        formHelperText: { sx: { textAlign: 'end' } },
      }}
    />
  );
}

export function BookTextField(props: BookTextFieldProps) {
  const { value, suggestions } = props;
  if (suggestions === undefined || suggestions.length === 0) return <Field {...props} />;

  const change = (raw: string) => {
    const text = raw.replace(/[\r\n]+/g, ' ');
    if (text !== value) props.onChange(text);
  };
  return (
    <Autocomplete
      freeSolo
      disableClearable
      options={suggestions}
      inputValue={value}
      value={value}
      readOnly={props.readOnly}
      onInputChange={(_, text, reason) => {
        if (reason === 'input' || reason === 'clear') change(text);
      }}
      onChange={(_, picked) => {
        if (typeof picked === 'string') change(picked);
      }}
      filterOptions={(options, { inputValue }) => {
        const query = normalizeForSearch(inputValue);
        if (query === '') return [];
        const found: string[] = [];
        for (const option of options) {
          if (normalizeForSearch(option).includes(query)) found.push(option);
          if (found.length === MAX_SUGGESTIONS) break;
        }
        return found;
      }}
      renderInput={(params) => <Field {...props} params={params} />}
    />
  );
}
