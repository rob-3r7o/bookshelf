// Dart: the `TabBarView` of lib/ui/books_screen/books_screen.dart, whose lists are changed by swiping.
// Only for fingers: the tabs are there for the mouse and the keyboard. Scrolling up and down stays the
// browser's (`touch-action`), and so do the edges of the screen, where phones have their "back".
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const EDGE = 24;
/** So far before it is a swipe and no press. */
const SLOP = 10;
/** So far, or so much of the width, changes the list; or less when it is quick (pixels a millisecond). */
const FAR = 90;
const FAR_SHARE = 0.25;
const QUICK = 0.4;
const QUICK_FAR = 30;
/** Where there is no list the finger is followed only a little. */
const RESISTANCE = 0.2;

interface Swipe {
  pointer: number;
  x: number;
  y: number;
  dx: number;
  isSwipe: boolean;
  /** For the speed at the end. */
  last: { x: number; at: number };
  speed: number;
}

const isZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

function slide(element: HTMLElement, from: number, opacity: number) {
  element.style.transform = '';
  const isStill = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (isStill || typeof element.animate !== 'function') return;
  element.animate(
    [
      { transform: `translateX(${from}px)`, opacity },
      { transform: 'none', opacity: 1 },
    ],
    { duration: 180, easing: 'ease-out' },
  );
}

/**
 * Swiping sideways on `area` moves `content` along and goes one place on (1) or back (-1). `place` is
 * what is shown: when it changes by a swipe, it comes in from its side, where it was left.
 */
export function useSwipe<T>({
  area,
  content,
  place,
  can,
  onSwipe,
}: {
  area: RefObject<HTMLElement | null>;
  content: RefObject<HTMLElement | null>;
  place: T;
  can: (step: 1 | -1) => boolean;
  onSwipe: (step: 1 | -1) => void;
}): void {
  const now = useRef({ place, can, onSwipe });
  useLayoutEffect(() => {
    now.current = { place, can, onSwipe };
  });
  /** How far down each one was when it was shown last. */
  const left = useRef(new Map<T, number>());
  /** The side the next one comes from, until it is there. */
  const comesFrom = useRef<number | null>(null);
  const swiping = useRef<Swipe | null>(null);

  useLayoutEffect(() => {
    const from = comesFrom.current;
    comesFrom.current = null;
    // Also when it was changed by something else, while a finger was still moving the one before.
    swiping.current = null;
    if (!content.current) return;
    content.current.style.transform = '';
    content.current.getAnimations?.().forEach((animation) => animation.cancel());
    if (from === null) return;
    window.scrollTo(0, left.current.get(place) ?? 0);
    slide(content.current, from, 0.3);
  }, [place, content]);

  useEffect(() => {
    const element = area.current;
    const moved = content.current;
    if (!element || !moved) return undefined;
    let endedAt = -Infinity;
    // Zoomed in, a finger moves the page to all sides.
    const allow = () => (element.style.touchAction = isZoomed() ? '' : 'pan-y pinch-zoom');
    allow();

    const stepOf = (dx: number): 1 | -1 =>
      dx < 0 !== (document.documentElement.dir === 'rtl') ? 1 : -1;
    const back = () => {
      const swipe = swiping.current;
      if (swipe?.isSwipe) slide(moved, shift(swipe.dx), 1);
      swiping.current = null;
    };
    const shift = (dx: number) => (now.current.can(stepOf(dx)) ? dx : dx * RESISTANCE);

    const down = (event: PointerEvent) => {
      endedAt = -Infinity; // What comes now is a press of its own.
      if (event.pointerType !== 'touch') return;
      if (swiping.current || !event.isPrimary) return back(); // Two fingers: no swipe.
      const { clientX: x, clientY: y } = event;
      if (isZoomed() || x < EDGE || x > window.innerWidth - EDGE) return;
      if (comesFrom.current !== null) moved.style.transform = ''; // Nothing came of the last one.
      comesFrom.current = null;
      const last = { x, at: event.timeStamp };
      swiping.current = { pointer: event.pointerId, x, y, dx: 0, isSwipe: false, last, speed: 0 };
    };
    const move = (event: PointerEvent) => {
      const swipe = swiping.current;
      if (swipe?.pointer !== event.pointerId) return;
      const dx = event.clientX - swipe.x;
      if (!swipe.isSwipe) {
        const dy = Math.abs(event.clientY - swipe.y);
        if (Math.max(Math.abs(dx), dy) < SLOP) return;
        if (Math.abs(dx) < 1.5 * dy) {
          swiping.current = null;
          return;
        }
        swipe.isSwipe = true;
      }
      const time = event.timeStamp - swipe.last.at;
      if (time > 0) {
        swipe.speed = (event.clientX - swipe.last.x) / time;
        swipe.last = { x: event.clientX, at: event.timeStamp };
      }
      swipe.dx = dx;
      moved.style.transform = `translateX(${shift(dx)}px)`;
    };
    const up = (event: PointerEvent) => {
      const swipe = swiping.current;
      if (swipe?.pointer !== event.pointerId) return;
      const { dx, speed, isSwipe, last } = swipe;
      if (!isSwipe) {
        swiping.current = null;
        return;
      }
      endedAt = event.timeStamp;
      const step = stepOf(dx);
      const far = Math.min(FAR, element.clientWidth * FAR_SHARE);
      // Held still at the end it is not quick any more, and turned back it is taken back.
      const quick = event.timeStamp - last.at < 100 ? speed * Math.sign(dx) : 0;
      const counts =
        quick > -QUICK && (Math.abs(dx) >= far || (quick >= QUICK && Math.abs(dx) >= QUICK_FAR));
      if (!counts || !now.current.can(step)) return back();
      swiping.current = null;
      // It stays where the finger left it until the other one is there.
      comesFrom.current = (-Math.sign(dx) * element.clientWidth) / 3;
      now.current.onSwipe(step);
    };
    const cancel = (event: PointerEvent) => {
      if (swiping.current?.pointer === event.pointerId) back();
    };
    // A finger lifted on a book after a swipe has not pressed it.
    const click = (event: MouseEvent) => {
      if (event.timeStamp - endedAt > 400 || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
    };

    const scrolled = () => left.current.set(now.current.place, window.scrollY);

    element.addEventListener('pointerdown', down);
    // At the window: what the finger went down on may have gone meanwhile.
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    element.addEventListener('click', click, true);
    window.addEventListener('scroll', scrolled, { passive: true });
    window.visualViewport?.addEventListener('resize', allow);
    return () => {
      element.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      element.removeEventListener('click', click, true);
      window.removeEventListener('scroll', scrolled);
      window.visualViewport?.removeEventListener('resize', allow);
    };
  }, [area, content]);
}
