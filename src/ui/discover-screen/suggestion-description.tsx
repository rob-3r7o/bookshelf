// What a suggested book is about, as it arrives, with where it comes from. A long text is cut and
// opens in its place. No Dart counterpart.
import { Box, Button, Typography } from '@mui/material';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { td } from '../../core/i18n/discover';
import { t } from '../../core/i18n/en';
import { APPLE_BOOKS, OPEN_LIBRARY } from './suggestion-text';
import type { Description } from './use-description';

const MAX_LINES = 7;
const LINE_HEIGHT = 1.55;

function useOverflows(ref: RefObject<HTMLElement | null>, text: string): boolean {
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return undefined;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, text]);
  return overflows;
}

function DescriptionText({ text, from }: { text: string; from: 'openlibrary' | 'apple' | null }) {
  const body = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const overflows = useOverflows(body, text);
  const isCut = !isOpen && overflows;
  return (
    <>
      <Box
        ref={body}
        data-testid="description-text"
        sx={{
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          lineHeight: LINE_HEIGHT,
          // Each paragraph in its own direction.
          unicodeBidi: 'plaintext',
          maxWidth: '44rem',
          overflow: 'hidden',
          maxHeight: isOpen ? 'none' : `${MAX_LINES * LINE_HEIGHT}em`,
          ...(isCut && { maskImage: 'linear-gradient(to bottom, black 70%, transparent 100%)' }),
        }}
      >
        {text}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 2, mt: 0.5 }}>
        {isOpen || overflows ? (
          <Button
            size="small"
            aria-expanded={isOpen}
            onClick={() => setIsOpen(!isOpen)}
            sx={{ mx: '-5px' }}
          >
            {td(isOpen ? 'bookshelf_discover_less' : 'bookshelf_discover_more')}
          </Button>
        ) : null}
        {from === null ? null : (
          <Typography sx={{ fontSize: '0.8125rem' }} color="text.secondary">
            {td('bookshelf_discover_source', [from === 'apple' ? APPLE_BOOKS : OPEN_LIBRARY])}
          </Typography>
        )}
      </Box>
    </>
  );
}

const line = { height: '0.875rem', borderRadius: '4px', bgcolor: 'action.hover', mb: '9px' };

export function DescriptionSection({ description }: { description: Description }) {
  const { result, retry } = description;
  if (result?.kind === 'none') return null;
  return (
    <Box component="section" aria-busy={result === null} data-testid="description" sx={{ mt: 3 }}>
      <Typography component="h2" sx={{ fontSize: '1.125rem', fontWeight: 700, mb: 0.5 }}>
        {t('description')}
      </Typography>
      {result === null ? (
        <Box aria-hidden="true" sx={{ maxWidth: '44rem', pt: 0.5 }}>
          {['100%', '96%', '98%', '60%'].map((width, i) => (
            <Box key={i} sx={{ ...line, width }} />
          ))}
        </Box>
      ) : result.kind === 'found' ? (
        <DescriptionText text={result.text} from={result.from} />
      ) : (
        <Box role="status" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
          <Typography color="text.secondary">
            {td('bookshelf_discover_description_failed')}
          </Typography>
          <Button size="small" onClick={retry}>
            {t('try_again')}
          </Button>
        </Box>
      )}
    </Box>
  );
}
