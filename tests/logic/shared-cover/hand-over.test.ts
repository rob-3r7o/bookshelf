import { afterEach, expect, it } from 'vitest';
import {
  HAND_OVER_MS,
  offerPicture,
  openHandOver,
  type HandOver,
} from '../../../src/logic/shared-cover/hand-over';

let other: BroadcastChannel | undefined;
afterEach(() => other?.close());
/** Another window; it says `answer` to an offer. */
function windowThat(answer: (offered: string) => HandOver[]) {
  other = openHandOver();
  const offers: string[] = [];
  other.onmessage = ({ data }: MessageEvent<HandOver>) => {
    if (!('offer' in data)) return;
    offers.push(data.offer);
    for (const message of answer(data.offer)) other!.postMessage(message);
  };
  return offers;
}

it('another window takes the picture', async () => {
  const offers = windowThat((token) => [{ taken: token }]);
  expect(await offerPicture('a')).toBe(true);
  expect(offers).toEqual(['a']);
});

it('nobody answers, or only about another picture', async () => {
  windowThat(() => [{ offer: 'a' }, { taken: 'b' }]);
  const start = performance.now();
  expect(await offerPicture('a')).toBe(false);
  expect(performance.now() - start).toBeGreaterThan(HAND_OVER_MS - 50);
});
