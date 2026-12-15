// Remembers every camera track the scanner opened so tests can assert that none stays live.
const opened = new Set<MediaStreamTrack>();

export function registerStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) opened.add(track);
}

export function activeTrackCount(): number {
  let live = 0;
  for (const track of opened) {
    if (track.readyState === 'live') live++;
    else opened.delete(track);
  }
  return live;
}

export function stopStream(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}
