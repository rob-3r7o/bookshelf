// The cover of a suggestion, in a box whose size is known beforehand, so that nothing moves when it
// arrives. Below it lies a cover made of the title and the author on a colour of the theme: it is seen
// while the picture loads, when there is none, and when it fails. No Dart counterpart.
import { styled } from '@mui/material/styles';
import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { SuggestionCover } from '../../logic/discover/contract';
import type { Book } from '../../model/book';
import { useCoverUrl } from '../books-screen/use-cover-url';
import { coverUrl } from './cover-url';

/** Open Library answers a cover it does not have with a picture of one pixel. */
const LEAST_WIDTH = 10;

const Frame = styled('div')({
  position: 'relative',
  width: '100%',
  aspectRatio: '2 / 3',
  overflow: 'hidden',
  borderRadius: 6,
  // The letters of the made cover are as large as the cover allows.
  containerType: 'inline-size',
  backgroundColor: 'var(--mui-palette-background-paper)',
  '& .made': {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    padding: '10cqw 9cqw 8cqw 12cqw',
    color: 'var(--mui-palette-text-primary)',
    '&::before': { content: '""', position: 'absolute', inset: 0 },
    // The edge of the book's back.
    '&::after': {
      content: '""',
      position: 'absolute',
      insetBlock: 0,
      insetInlineStart: 0,
      width: '4cqw',
      backgroundColor: 'var(--mui-palette-primary-main)',
      opacity: 0.35,
    },
    '&[data-tone="0"]::before': {
      backgroundColor: 'var(--mui-palette-primary-main)',
      opacity: 0.16,
    },
    '&[data-tone="1"]::before': {
      backgroundColor: 'var(--mui-palette-secondary-main)',
      opacity: 0.2,
    },
    '&[data-tone="2"]::before': {
      backgroundColor: 'var(--mui-palette-primary-main)',
      opacity: 0.28,
    },
  },
  '& .made span': {
    position: 'relative',
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden',
    overflowWrap: 'anywhere',
    hyphens: 'auto',
    textAlign: 'left',
    lineHeight: 1.25,
  },
  '& .made-title': {
    WebkitLineClamp: 5,
    fontWeight: 700,
    fontSize: 'clamp(0.6875rem, 12cqw, 1.75rem)',
  },
  '& .made-author': {
    WebkitLineClamp: 2,
    marginTop: 'auto',
    fontSize: 'clamp(0.625rem, 8.5cqw, 1.125rem)',
  },
  '& img': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    opacity: 0,
    transition: 'opacity 200ms',
    '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
  },
  '& img[data-shown="true"]': { opacity: 1 },
});

/** The same colour for the same book, evenly spread over the three. */
function toneOf(title: string): number {
  let sum = 0;
  for (let i = 0; i < title.length; i++) sum = (sum * 31 + title.charCodeAt(i)) % 9973;
  return sum % 3;
}

/** Asked for when it comes near the screen, and shown when it is there and is a cover. */
function Picture({ src, large }: { src: string; large: boolean }) {
  const img = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<'waiting' | 'shown' | 'none'>('waiting');
  const look = (el: HTMLImageElement) => setState(el.naturalWidth < LEAST_WIDTH ? 'none' : 'shown');
  // One the browser still has is there with the first paint, without fading in.
  useLayoutEffect(() => {
    if (img.current?.complete && img.current.naturalWidth > 0) look(img.current);
  }, []);
  if (state === 'none') return null;
  return (
    <img
      ref={img}
      src={src}
      alt=""
      loading={large ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      data-shown={state === 'shown'}
      onLoad={(event) => look(event.currentTarget)}
      onError={() => setState('none')}
    />
  );
}

export const CoverPicture = memo(function CoverPicture({
  title,
  author,
  cover,
  copy,
  large = false,
}: {
  title: string;
  author: string;
  cover: SuggestionCover | null;
  /** The library's own copy: its cover is the one the reader knows. */
  copy?: Book | undefined;
  large?: boolean;
}) {
  const own = useCoverUrl(copy?.id ?? 0, copy?.hasCover === true);
  const src = copy?.hasCover === true ? own : cover === null ? null : coverUrl(cover, large);
  return (
    <Frame data-testid="cover-picture">
      <div className="made" data-tone={toneOf(title)} aria-hidden="true">
        <span className="made-title" dir="auto">
          {title}
        </span>
        <span className="made-author" dir="auto">
          {author}
        </span>
      </div>
      {src === null ? null : <Picture key={src} src={src} large={large} />}
    </Frame>
  );
});
