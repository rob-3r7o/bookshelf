// Takes over the pictures that are shared while this window has the library (plans/phase-11.md
// decision 9). The code that asks which book they are for loads with the first one, and only then is the
// other window told. Loads right after the start, when it also deletes what nobody has used.
import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { openHandOver, type HandOver } from '../../logic/shared-cover/hand-over';
import { deleteOldPictures } from '../../resources/shared-pictures';
import type { ShareCoverDialog } from '../share-cover-screen/share-cover-dialog';
import { useAppStores } from './app-stores';

export default function SharedPictures() {
  const [Question, setQuestion] = useState<typeof ShareCoverDialog | null>(null);
  const [tokens, setTokens] = useState<string[]>([]);
  useEffect(() => {
    deleteOldPictures().catch((error: unknown) =>
      console.warn('Old shared pictures were not deleted', error),
    );
  }, []);
  useEffect(() => {
    if (!('BroadcastChannel' in window)) return undefined;
    const channel = openHandOver();
    channel.onmessage = ({ data }: MessageEvent<HandOver>) => {
      if (!('offer' in data)) return;
      const token = data.offer;
      import('../share-cover-screen/share-cover-dialog')
        .then((m) => {
          setQuestion(() => m.ShareCoverDialog);
          setTokens((all) => [...all.filter((other) => other !== token), token]);
          channel.postMessage({ taken: token } satisfies HandOver);
        })
        .catch(() => undefined); // the other window then says that the library is taken
    };
    return () => channel.close();
  }, []);

  // The newest first; the one before it asks again afterwards.
  const token = tokens.at(-1);
  // The open form is busy with a picture: first what becomes of that one.
  const hasToWait = useStore(useAppStores().unfinished, (s) => s.hasPicture);
  return Question && token && !hasToWait ? (
    <Question
      key={token}
      token={token}
      onClose={() => setTokens((all) => all.filter((other) => other !== token))}
    />
  ) : null;
}
