// Helpers for specs that put a cover on a book through the form.
import { expect, type Page } from '@playwright/test';

export interface CoverFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Chooses a picture for the cover the way a user does: the file goes to the crop editor, which is
 * applied as it opens (the whole picture, no rotation) and closes again.
 */
export async function chooseCover(page: Page, file: CoverFile): Promise<void> {
  await page.getByTestId('cover-file-input').setInputFiles(file);
  const apply = page.getByTestId('crop-apply');
  await expect(apply).toHaveAttribute('aria-disabled', 'false');
  await apply.click();
  await expect(page.getByTestId('crop-dialog')).toHaveCount(0);
}
