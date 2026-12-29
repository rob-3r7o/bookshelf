// Sets a rating in tenths of a star, in the book form and in the "Finish" dialog. A press on a star
// gives a half or a whole one at once; "−" and "+" move by a tenth; the number can be typed over.
// Everything is in whole numbers of tenths (37 is 3.7 stars): no rounding anywhere.
//
// Text that is no rating stays as typed, with a message, and the parent must not save: it asks
// `settle()` first (plans/phase-12.md P12-4).
import AddIcon from '@mui/icons-material/Add';
import RemoveIcon from '@mui/icons-material/Remove';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import { Box, Button, InputBase, Typography } from '@mui/material';
import {
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type Ref,
} from 'react';
import { t } from '../../core/i18n/en';
import { tr } from '../../core/i18n/rating';
import { srOnly } from '../discover-screen/sr-only';
import { focusAfter } from './focus-after';
import { isUnfinished, parseRating } from './parse-rating';
import { formatRating, ratingText } from './rating-text';
import { Star } from './rating-view';
import { arrowStep } from './rtl';

export interface RatingInputHandle {
  /**
   * Counts what is typed, and gives the rating: call it before saving. Undefined: the text is no
   * rating, so nothing may be saved; the field has the focus and says why.
   */
  settle(): number | null | undefined;
}

/**
 * The half or whole star under the pointer, in tenths; nothing outside the row. A finger or a pen
 * gives the half on the first 40 % of a star only: aimed at the middle of the fourth star it means
 * four. A mouse has the preview, and equal halves.
 */
function pointed(event: MouseEvent<HTMLElement>, kind: string): number | null {
  const row = event.currentTarget;
  const box = row.getBoundingClientRect();
  const rtl = row.closest('[dir]')?.getAttribute('dir') === 'rtl';
  const x = rtl ? box.right - event.clientX : event.clientX - box.left;
  if (box.width === 0 || x < 0 || x > box.width) return null;
  const at = (x / box.width) * 5;
  const star = Math.min(4, Math.floor(at));
  const half = at - star <= (kind === 'touch' || kind === 'pen' ? 0.4 : 0.5);
  return star * 10 + (half ? 5 : 10);
}

/** The empty stars of the control: outlines, clear enough not to look switched off. */
const outline = <StarBorderIcon fontSize="inherit" sx={{ color: 'text.secondary' }} />;

export function RatingInput({
  value,
  onChange,
  readOnly = false,
  reset = false,
  ref,
}: {
  /** Stars x 10, or null for no rating. */
  value: number | null;
  onChange: (tenths: number | null) => void;
  readOnly?: boolean;
  /** The clear button only takes back the choice made here ("Reset", not "Clear"). */
  reset?: boolean;
  ref?: Ref<RatingInputHandle>;
}) {
  /** Typed and not counted yet; null: the field shows the value. */
  const [text, setText] = useState<string | null>(null);
  /** The field was left, or a save asked for it: an unfinished text is wrong too. */
  const [asked, setAsked] = useState(false);
  /** The stars under the mouse. */
  const [preview, setPreview] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  /** What is pressing the stars. Safari's `click` says "mouse" for a finger (WebKit bug 282988). */
  const pointer = useRef('');
  /** For screen readers: the rating after a button. */
  const [said, setSaid] = useState('');
  // A value from outside (the book was loaded again) replaces what was typed.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(null);
  }
  const stars = useRef<HTMLDivElement>(null);
  /** The field has got the focus, and the press that gave it is not over yet. */
  const justFocused = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const errorId = useId();

  const typed = text === null ? value : parseRating(text);
  const wrong = typed === undefined;
  const showError = wrong && (asked || !isUnfinished(text!));

  const set = (next: number | null) => {
    if (readOnly) return;
    setPreview(null);
    setText(null);
    setAsked(false);
    if (next !== value) onChange(next);
  };

  const commit = (): number | null | undefined => {
    if (text === null) return value;
    if (typed === undefined) setAsked(true);
    else set(typed);
    return typed;
  };

  useImperativeHandle(ref, () => ({
    settle() {
      const settled = commit();
      if (settled === undefined) field.current?.focus();
      return settled;
    },
  }));

  const step = (from: number | null, by: 1 | -1): number | null => {
    if (from === null) return by > 0 ? 1 : null;
    // A stored 0 is kept until the reader changes it upwards.
    return by > 0 ? Math.min(50, from + 1) : from <= 1 ? from : from - 1;
  };

  const press = (event: MouseEvent, by: 1 | -1) => {
    const next = step(value, by);
    if (readOnly || next === null) return;
    set(next);
    setSaid(ratingText(next));
    // The button is disabled at the end of the range: the focus would be lost with it.
    if (next === (by > 0 ? 50 : 1)) focusAfter(event, stars.current);
  };

  // Arrows on the stars: the next half or whole star, without going round.
  const starKey = (event: KeyboardEvent<HTMLElement>) => {
    const way = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : arrowStep(event);
    let next = value;
    if (event.key === 'Home') next = 5;
    else if (event.key === 'End') next = 50;
    else if (way === 0) return;
    else if (way > 0) next = value === null ? 5 : Math.min(50, Math.floor(value / 5) * 5 + 5);
    // Backwards there is nothing below no rating, or below half a star.
    else if (value !== null && value > 5) next = Math.ceil(value / 5) * 5 - 5;
    event.preventDefault();
    if (next !== value) set(next);
  };

  const fieldKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      commit();
    } else if (event.key === 'Escape' && text !== null) {
      // Takes back what was typed; a dialog around the field stays open.
      event.preventDefault();
      event.stopPropagation();
      setText(null);
      setAsked(false);
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      if (typed !== undefined) set(step(typed, event.key === 'ArrowUp' ? 1 : -1));
    }
  };

  const hover = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && !readOnly) setPreview(pointed(event, 'mouse'));
  };

  const filled = preview ?? value ?? 0;
  const committed = value === null ? '' : formatRating(value);
  // The number follows the stars under the mouse, unless something is being typed into it.
  const previewed = preview !== null && text === null && !focused;
  const frozen = readOnly || undefined;
  const buttonSx = { minWidth: 48, minHeight: 48, borderRadius: 3, p: 0.5 };
  return (
    <Box
      data-testid="rating-input"
      sx={{
        width: '100%',
        maxWidth: 296,
        mx: 'auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 0.5,
        textAlign: 'center',
        overflowWrap: 'anywhere',
      }}
    >
      <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
        {tr('bookshelf_rating_optional')}
      </Typography>
      <Box
        ref={stars}
        role="slider"
        tabIndex={0}
        aria-label={t('your_rating')}
        aria-valuemin={0}
        aria-valuemax={5}
        aria-valuenow={(value ?? 0) / 10}
        aria-valuetext={ratingText(value)}
        aria-readonly={frozen}
        data-testid="rating-input-stars"
        onPointerDown={(event) => {
          pointer.current = event.pointerType;
        }}
        onClick={(event) => {
          const clicked = (event.nativeEvent as { pointerType?: string }).pointerType;
          const next = pointed(event, pointer.current || clicked || '');
          pointer.current = '';
          if (next !== null) set(next);
        }}
        onPointerMove={hover}
        onPointerLeave={() => setPreview(null)}
        onKeyDown={starKey}
        sx={{
          display: 'flex',
          fontSize: 40,
          color: 'primary.main',
          borderRadius: 2,
          cursor: readOnly ? 'default' : 'pointer',
          touchAction: 'manipulation',
          userSelect: 'none',
          '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
        }}
      >
        {[0, 10, 20, 30, 40].map((from) => (
          <Box
            key={from}
            sx={{
              width: 48,
              height: 48,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Star tenths={filled - from} empty={outline} />
          </Box>
        ))}
      </Box>
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 1,
        }}
      >
        {/* The minus, the number and the plus stay together. */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button
            variant="outlined"
            aria-label={tr('bookshelf_rating_decrease')}
            aria-disabled={frozen}
            disabled={wrong || value === null || value <= 1}
            onClick={(event) => press(event, -1)}
            sx={buttonSx}
          >
            <RemoveIcon />
          </Button>
          <InputBase
            inputRef={field}
            value={previewed ? formatRating(preview) : (text ?? committed)}
            placeholder="—"
            readOnly={readOnly}
            error={showError}
            onChange={(event) => {
              setText(event.target.value);
              setAsked(false);
            }}
            onFocus={(event) => {
              const input = event.target;
              setFocused(true);
              justFocused.current = true;
              input.select();
              // A click or a tap puts the caret down after the focus: select once more, unless
              // something was typed meanwhile (it would be replaced by the next key).
              const own = text ?? committed;
              setTimeout(
                () => document.activeElement === input && input.value === own && input.select(),
              );
            }}
            // Safari puts the caret down when the button is let go, after all events of the click.
            onClick={() => {
              const input = field.current;
              const own = text ?? committed;
              if (input !== null && justFocused.current)
                setTimeout(() => {
                  const caret = input.selectionStart === input.selectionEnd;
                  if (caret && document.activeElement === input && input.value === own)
                    input.select();
                });
              justFocused.current = false;
            }}
            onBlur={() => {
              justFocused.current = false;
              setFocused(false);
              commit();
            }}
            onKeyDown={fieldKey}
            inputProps={{
              inputMode: 'decimal',
              autoComplete: 'off',
              maxLength: 6,
              dir: 'ltr',
              'aria-label': tr('bookshelf_rating_field'),
              'aria-describedby': showError ? errorId : undefined,
            }}
            sx={{
              width: '4.5rem',
              minHeight: 48,
              fontSize: '1.25rem',
              fontWeight: 'bold',
              fontVariantNumeric: 'tabular-nums',
              color: previewed ? 'primary.main' : undefined,
              borderBottom: '2px solid',
              borderColor: 'divider',
              '&.Mui-focused': { borderColor: 'primary.main' },
              '&.Mui-error': { borderColor: 'error.main', color: 'error.main' },
              // Centred also in a right-to-left page, where the theme puts such fields at one end.
              '& input.MuiInputBase-input[dir]': { textAlign: 'center', p: 0 },
            }}
          />
          <Button
            variant="outlined"
            aria-label={tr('bookshelf_rating_increase')}
            aria-disabled={frozen}
            disabled={wrong || (value !== null && value >= 50)}
            onClick={(event) => press(event, 1)}
            sx={buttonSx}
          >
            <AddIcon />
          </Button>
        </Box>
        <Button
          aria-label={tr(reset ? 'bookshelf_rating_reset_choice' : 'bookshelf_clear_rating')}
          aria-disabled={frozen}
          disabled={value === null && text === null}
          onClick={() => {
            if (readOnly) return;
            set(null);
            setSaid(ratingText(null));
            stars.current?.focus({ preventScroll: true });
          }}
          // Narrow sides: "Zurücksetzen" then fits beside the number on a phone.
          sx={{ ...buttonSx, minWidth: 88 }}
        >
          {tr(reset ? 'bookshelf_rating_reset' : 'bookshelf_rating_clear_short')}
        </Button>
      </Box>
      {showError ? (
        <Typography id={errorId} role="alert" variant="body2" color="error">
          {tr('bookshelf_rating_wrong')}
        </Typography>
      ) : null}
      <Box component="span" role="status" sx={srOnly}>
        {said}
      </Box>
    </Box>
  );
}
