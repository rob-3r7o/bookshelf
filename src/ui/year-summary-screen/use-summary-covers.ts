import { useEffect, useMemo, useState } from 'react';
import type { YearSummarySelection } from '../../logic/statistics/year-summary';
import { useRepository } from '../app-shell/use-repository';

export type SummaryImages = ReadonlyMap<number, HTMLImageElement>;
const empty: SummaryImages = new Map();

// A superseded read cannot be aborted in OPFS. Its slot stays occupied through
// completion, even across a route unmount or library replacement.
const slots = Array.from({ length: 4 }, () => Promise.resolve());

export function useSummaryCovers(
  selection: YearSummarySelection | null,
  flags?: ReadonlyMap<number, boolean>,
) {
  const repo = useRepository();
  const key = [
    ...new Set(
      selection?.tiles.filter((item) => flags?.get(item.bookId)).map((item) => item.bookId),
    ),
  ].join(',');
  // A new committed flag map also invalidates replaced bytes under the same ID.
  const job = useMemo(
    () => ({ repo, flags, ids: key ? key.split(',').map(Number) : [] }),
    [repo, flags, key],
  );
  const [ready, setReady] = useState<{ job: typeof job; images: SummaryImages }>();
  useEffect(() => {
    if (!job.ids.length) return;
    let live = true;
    let next = 0;
    const images = new Map<number, HTMLImageElement>();
    const owned = new Map<HTMLImageElement, string>();
    function release(image: HTMLImageElement) {
      const url = owned.get(image);
      if (!url) return;
      owned.delete(image);
      image.removeAttribute('src');
      URL.revokeObjectURL(url);
    }
    async function worker() {
      while (live && next < job.ids.length) {
        const id = job.ids[next++]!;
        let image: HTMLImageElement | undefined;
        try {
          const bytes = await job.repo.readCover(id);
          if (!live || !bytes) continue;
          image = new Image();
          const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
          owned.set(image, url);
          image.src = url;
          await image.decode();
          if (live) images.set(id, image);
        } catch {
          // Missing or undecodable covers keep their original title tile.
          if (image) release(image);
        }
      }
    }
    const workers = slots.map((slot, i) => (slots[i] = slot.then(worker)));
    void Promise.all(workers).then(() => {
      if (live) setReady({ job, images });
    });
    return () => {
      live = false;
      for (const image of owned.keys()) release(image);
      images.clear();
    };
  }, [job]);
  return {
    images: ready?.job === job ? ready.images : empty,
    preparing: job.ids.length > 0 && ready?.job !== job,
  };
}
