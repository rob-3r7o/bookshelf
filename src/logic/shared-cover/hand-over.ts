// A picture is shared while Bookshelf is open in another window (plans/phase-11.md decision 9). Only that
// window has the library, and perhaps a form with something typed in it: it takes the picture over, by
// its token. No Dart counterpart.

/** Between the windows: the new one offers a token, the one with the library says that it has it. */
export type HandOver = { offer: string } | { taken: string };

export const openHandOver = () => new BroadcastChannel('bookshelf-shared-picture');

/** How long the other window has for its answer. */
export const HAND_OVER_MS = 1000;

/** Whether another window has taken the picture and now asks which book it is for. */
export function offerPicture(token: string): Promise<boolean> {
  return new Promise((resolve) => {
    const channel = openHandOver();
    const end = (isTaken: boolean) => {
      clearTimeout(timer);
      channel.close();
      resolve(isTaken);
    };
    const timer = setTimeout(end, HAND_OVER_MS, false);
    channel.onmessage = ({ data }: MessageEvent<HandOver>) => {
      if ('taken' in data && data.taken === token) end(true);
    };
    channel.postMessage({ offer: token } satisfies HandOver);
  });
}
