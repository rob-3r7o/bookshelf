// The cover of a suggestion, in a box whose size is known beforehand, so that nothing moves when it
// arrives. Below it lies a cover made of the title and the author on a colour of the theme: it is seen
// while the picture loads, when there is none, and when it fails. No Dart counterpart.
import { styled } from '@mui/material/styles';
import { memo, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { SuggestionCover } from '../../logic/discover/contract';
import type { Book } from '../../model/book';
import { LEAST_COVER_WIDTH } from '../../model/discover/cover-size';
import { useCoverSrc } from './use-cover-src';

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
    fontSize: 'clamp(0.6875rem, var(--letters), 2rem)',
  },
  // Not at the foot of the cover: a button may lie there.
  '& .made-author': {
    WebkitLineClamp: 2,
    marginTop: '5cqw',
    fontSize: 'clamp(0.625rem, 8.5cqw, 1.125rem)',
  },
  '& img': {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    // A tall cover loses its foot, not the title.
    objectPosition: 'top',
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

/** As large as the longest word allows: a word broken in two is no title. */
const lettersFor = (title: string): string => {
  const longest = Math.max(...title.split(/[\s-]+/).map((word) => word.length));
  return `${Math.max(7, Math.min(12, 118 / longest)).toFixed(1)}cqw`;
};

const stateOf = (el: HTMLImageElement, least: number) =>
  el.naturalWidth < least ? 'none' : 'shown';

/**
 * Asked for when it comes near the screen, and shown when it is there and is a cover. The library's
 * own is one whatever its size: the reader knows it.
 */
function Picture({ src, large, isOwn }: { src: string; large: boolean; isOwn: boolean }) {
  const img = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<'waiting' | 'shown' | 'none'>('waiting');
  const least = isOwn ? 1 : LEAST_COVER_WIDTH;
  // One the browser still has is there with the first paint, without fading in.
  useLayoutEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth > 0) setState(stateOf(el, least));
  }, [least]);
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
      onLoad={(event) => setState(stateOf(event.currentTarget, least))}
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
  const src = useCoverSrc(cover, copy, large);
  return (
    <Frame data-testid="cover-picture">
      <div
        className="made"
        data-tone={toneOf(title)}
        aria-hidden="true"
        style={{ '--letters': lettersFor(title) } as CSSProperties}
      >
        <span className="made-title" dir="auto">
          {title}
        </span>
        <span className="made-author" dir="auto">
          {author}
        </span>
      </div>
      {src === null ? null : (
        <Picture key={src} src={src} large={large} isOwn={copy?.hasCover === true} />
      )}
    </Frame>
  );
});
