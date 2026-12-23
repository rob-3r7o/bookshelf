// Saves a file through the browser's downloads. In place of Dart's write to a chosen folder
// (lib/core/helpers/backup/backup_export.dart, `createLocalBackup`).

export function downloadFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  // The download may still be reading it.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
