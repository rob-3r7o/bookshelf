export type CameraProblem = 'permission-denied' | 'no-camera' | 'unsupported' | 'failed';

export function classifyCameraError(error: unknown): CameraProblem {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'permission-denied';
  if (name === 'NotSupportedError') return 'unsupported';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-camera';
  return 'failed';
}

export async function openRearCamera(): Promise<MediaStream> {
  // In an insecure context `navigator.mediaDevices` exists as a property but is undefined.
  const devices = (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
  if (typeof devices?.getUserMedia !== 'function') {
    throw new DOMException('Camera access is not available', 'NotSupportedError');
  }
  return devices.getUserMedia({ video: { facingMode: 'environment' } });
}

// `torch` is not in lib.dom yet.
interface TorchCapabilities {
  torch?: boolean;
}

export function supportsTorch(track: MediaStreamTrack): boolean {
  if (typeof track.getCapabilities !== 'function') return false;
  return (track.getCapabilities() as TorchCapabilities).torch === true;
}

export async function setTorch(track: MediaStreamTrack, on: boolean): Promise<void> {
  const advanced = [{ torch: on }] as unknown as MediaTrackConstraintSet[];
  await track.applyConstraints({ advanced });
}
