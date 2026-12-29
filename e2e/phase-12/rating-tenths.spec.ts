// Ratings in tenths of a star (plans/phase-12.md P12-4): set with the stars, "−"/"+" or by typing,
// in the form and in the "Finish" dialog; shown on cards and the book page.
import { expect, test, type Locator, type Page } from '../fixtures';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary } from '../helpers/library';

const LIBRARY = [
  { id: 1, title: 'Alpha', status: 0, finishYear: 2025, extra: { rating: null } },
  { id: 2, title: 'Beta', status: 1, started: '2026-01-01', extra: { rating: 40 } },
  { id: 3, title: 'Gamma', status: 0, finishYear: 2024, extra: { rating: 37 } },
];

const rating = async (page: Page, id: number) =>
  (
    await page.evaluate(
      (bookId) =>
        window.__bookshelf!.db.select('SELECT rating FROM booksTable WHERE id = ?', [bookId]),
      id,
    )
  )[0]!['rating'];

const slider = (scope: Page | Locator) => scope.getByRole('slider');
/** What the stars say; English words among right-to-left ones carry marks of their direction. */
const value = async (scope: Page | Locator) =>
  (await slider(scope).getAttribute('aria-valuetext'))!.replace(/[\u2066-\u2069]/g, '');
const save = (page: Page) => page.getByTestId('save-button-bottom');

/** How far each star of a row is filled, in %. */
const fills = (row: Locator) =>
  row
    .locator('[data-fill]')
    .evaluateAll((stars) => stars.map((s) => Math.round(Number(s.getAttribute('data-fill')))));

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** What sticks out of the control, or of its own button or line of text. */
const stickingOut = (control: Locator) =>
  control.evaluate((root) => {
    const sides = root.getBoundingClientRect();
    return [...root.querySelectorAll<HTMLElement>('button, p, [role=slider], .MuiInputBase-root')]
      .filter((el) => {
        const box = el.getBoundingClientRect();
        const cut = el.scrollWidth > el.clientWidth + 1 && !el.matches('.MuiInputBase-root');
        return cut || box.left < sides.left - 1 || box.right > sides.right + 1;
      })
      .map((el) => el.textContent);
  });

/** Everything that is pressed in the control, as it is drawn. */
async function expectBigTargets(control: Locator) {
  const stars = (await slider(control).boundingBox())!;
  expect(stars.width / 5).toBeGreaterThanOrEqual(44);
  expect(stars.height).toBeGreaterThanOrEqual(44);
  for (const target of [
    ...(await control.getByRole('button').all()),
    control.getByRole('textbox'),
  ]) {
    const box = (await target.boundingBox())!;
    // The number's field is inside its underlined box: that box is what is pressed.
    const height = await target.evaluate(
      (el) => (el.closest('.MuiInputBase-root') ?? el).getBoundingClientRect().height,
    );
    expect(Math.min(box.width, height)).toBeGreaterThanOrEqual(44);
  }
}

for (const vp of [
  { width: 360, height: 740, hasTouch: true },
  { width: 1440, height: 900, hasTouch: false },
]) {
  test.describe(`${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: vp.hasTouch });

    test.beforeEach(async ({ page }) => {
      await restoreLibrary(page, LIBRARY);
    });

    const press = (target: Locator, position?: { x: number; y: number }) =>
      vp.hasTouch ? target.tap({ position }) : target.click({ position });
    /** A point of the nth star (1 to 5), on its left or right half; each is 48 px wide. */
    const star = (n: number, half: 'left' | 'right') => ({
      x: (n - 1) * 48 + (half === 'left' ? 12 : 36),
      y: 24,
    });

    test('four stars take one tap, 3.7 takes three', async ({ page }) => {
      await page.goto('/book/1/edit');
      const bar = page.getByTestId('rating-bar');
      expect(await value(bar)).toBe('Not rated');
      await press(slider(bar), star(4, 'right'));
      expect(await value(bar)).toBe('4.0 out of 5');
      await press(slider(bar), star(4, 'left'));
      const plus = bar.getByRole('button', { name: 'Increase rating by 0.1' });
      await press(plus);
      await press(plus);
      expect(await value(bar)).toBe('3.7 out of 5');
      await expect(bar.getByRole('textbox')).toHaveValue('3.7');
      expect(await fills(bar)).toEqual([100, 100, 100, 67, 0]);
      await expectBigTargets(bar);
      expect(await layoutProblems(page)).toEqual([]);
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/1$/);
      const shown = page.getByTestId('rating-stars');
      await expect(shown).toHaveAccessibleName('3.7 out of 5');
      await expect(shown).toHaveText('3.7');
      expect(await fills(shown)).toEqual([100, 100, 100, 67, 0]);
      expect(await rating(page, 1)).toBe(37);
    });

    test('a wrong number is kept, said to be wrong and not saved', async ({ page }) => {
      await page.goto('/book/3/edit');
      const bar = page.getByTestId('rating-bar');
      const field = bar.getByRole('textbox', { name: 'Rating out of 5' });
      await press(field);
      // What was there is selected: typing replaces it.
      await field.pressSequentially('37');
      await expect(field).toHaveValue('37');
      await expect(bar.getByRole('alert')).toContainText('from 0.1 to 5');
      await press(save(page));
      await expect(field).toBeFocused();
      await expect(page).toHaveURL(/\/book\/3\/edit$/);
      await page.keyboard.press('Control+Enter');
      await expect(field).toBeFocused();
      expect(await rating(page, 3)).toBe(37);
      await field.fill('2.4');
      await page.keyboard.press('Control+Enter');
      await expect(page).toHaveURL(/\/book\/3$/);
      expect(await rating(page, 3)).toBe(24);
    });

    test('in Italian "3,7" is typed and read with a comma', async ({ page }) => {
      await useLanguage(page, 'it-IT');
      await page.goto('/book/1/edit');
      const bar = page.getByTestId('rating-bar');
      const field = bar.getByRole('textbox', { name: 'Voto su 5' });
      await press(field);
      await field.pressSequentially('3,7');
      await press(save(page));
      await expect(page).toHaveURL(/\/book\/1$/);
      expect(await rating(page, 1)).toBe(37);
      const shown = page.getByTestId('rating-stars');
      await expect(shown).toHaveText('3,7');
      await expect(shown).toHaveAccessibleName('3,7 su 5');
      await page.goto('/book/1/edit');
      await expect(field).toHaveValue('3,7');
      // A second rating takes the place of the first: a tap on the number selects it.
      await press(field);
      await field.pressSequentially('4,2');
      await expect(field).toHaveValue('4,2');
    });

    test('clearing removes the rating', async ({ page }) => {
      await page.goto('/book/3/edit');
      const bar = page.getByTestId('rating-bar');
      await press(bar.getByRole('button', { name: 'Clear rating' }));
      expect(await value(bar)).toBe('Not rated');
      await expect(bar.getByRole('textbox')).toHaveValue('');
      await save(page).click();
      await expect(page).toHaveURL(/\/book\/3$/);
      await expect(page.getByTestId('rating-stars')).toHaveAccessibleName('Not rated');
      expect(await rating(page, 3)).toBeNull();
    });

    async function finishDialog(page: Page) {
      await page.goto('/book/2');
      await press(page.getByTestId('change-status'));
      const dialog = page.getByRole('dialog', { name: 'Rate this book' });
      await expect(dialog).toContainText('Previous rating: 4.0. Skip keeps this rating.');
      await expect(slider(dialog)).toHaveAttribute('aria-valuetext', 'Not rated');
      return dialog;
    }

    test('Finish: Skip keeps the previous rating', async ({ page }) => {
      const dialog = await finishDialog(page);
      await press(slider(dialog), star(1, 'right'));
      await press(dialog.getByRole('button', { name: 'Skip' }));
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('rating-stars')).toHaveAccessibleName('4.0 out of 5');
      expect(await rating(page, 2)).toBe(40);
    });

    test('Finish: Reset takes back the choice, and Save then keeps the rating', async ({
      page,
    }) => {
      const dialog = await finishDialog(page);
      await press(slider(dialog), star(2, 'left'));
      await expectBigTargets(dialog.getByTestId('rating-input'));
      expect(await layoutProblems(page)).toEqual([]);
      await press(dialog.getByRole('button', { name: 'Reset rating choice' }));
      await expect(slider(dialog)).toHaveAttribute('aria-valuetext', 'Not rated');
      await press(dialog.getByRole('button', { name: 'Save' }));
      await expect(page.getByTestId('rating-stars')).toHaveAccessibleName('4.0 out of 5');
      expect(await rating(page, 2)).toBe(40);
    });

    test('Finish: Save stores the chosen tenth', async ({ page }) => {
      const dialog = await finishDialog(page);
      await press(slider(dialog), star(3, 'left'));
      await press(dialog.getByRole('button', { name: 'Increase rating by 0.1' }));
      await press(dialog.getByRole('button', { name: 'Save' }));
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('rating-stars')).toHaveAccessibleName('2.6 out of 5');
      expect(await rating(page, 2)).toBe(26);
    });

    test('cards and the book page: stars with the number, or the number alone', async ({
      page,
    }) => {
      const card = (title: string) => page.getByTestId('book-card').filter({ hasText: title });
      await page.goto('/');
      const stars = card('Gamma').getByTestId('rating-stars');
      await expect(stars).toHaveText('3.7');
      await expect(stars).toHaveAccessibleName('3.7 out of 5');
      expect(await fills(stars)).toEqual([100, 100, 100, 67, 0]);
      await expect(card('Alpha').getByTestId('rating-stars')).toHaveAccessibleName('Not rated');
      await expect(card('Alpha').getByTestId('rating-stars')).toHaveText('');
      expect(await layoutProblems(page)).toEqual([]);

      await page.evaluate(() =>
        localStorage.setItem(
          'bookshelf:pref:v1:RatingTypeBloc',
          JSON.stringify({ rating_type: 'number' }),
        ),
      );
      await page.reload();
      await expect(card('Gamma').getByTestId('rating-number')).toHaveText('3.7');
      await expect(card('Alpha').getByTestId('rating-number')).toHaveText('—');
      await expect(card('Alpha').getByTestId('rating-number')).toHaveAccessibleName('Not rated');
      await page.goto('/book/3');
      await expect(page.getByTestId('rating-number')).toHaveText('3.7');
      await expect(page.getByTestId('rating-stars')).toHaveCount(0);
    });

    for (const [name, tag] of [
      ['200% text', 'en-US'],
      ['200% text in Arabic', 'ar-SA'],
    ] as const) {
      test(`${name}: nothing scrolls sideways or is cut off`, async ({ page }) => {
        await useLanguage(page, tag);
        const enlarge = () =>
          page.evaluate(() => (document.documentElement.style.fontSize = '200%'));

        // The form's own fields are checked by their specs; here the control in it.
        await page.goto('/book/3/edit');
        const bar = page.getByTestId('rating-bar');
        await expect(bar).toBeVisible();
        await enlarge();
        await bar.getByRole('textbox').fill('37');
        await bar.getByRole('textbox').blur();
        await expect(bar.getByRole('alert')).toBeVisible();
        await expectBigTargets(bar);
        expect(await stickingOut(bar.getByTestId('rating-input'))).toEqual([]);
        expect(await sideways(page)).toBeLessThanOrEqual(0);

        // A dirty form asks before it is left.
        await bar.getByRole('textbox').press('Escape');
        await page.goto('/book/2');
        await enlarge();
        await press(page.getByTestId('change-status'));
        const dialog = page.getByRole('dialog');
        await expect(slider(dialog)).toBeVisible();
        await dialog.getByRole('textbox').fill('37');
        await dialog.getByRole('textbox').blur();
        const control = dialog.getByTestId('rating-input');
        await expectBigTargets(control);
        expect(await stickingOut(control)).toEqual([]);
        expect(await layoutProblems(page)).toEqual([]);
        expect(await sideways(page)).toBeLessThanOrEqual(0);

        await page.goto('/book/3');
        await enlarge();
        await expect(page.getByTestId('rating-stars')).toHaveText('3.7');
        expect(await sideways(page)).toBeLessThanOrEqual(0);
        await page.goto('/');
        await enlarge();
        await expect(page.getByTestId('book-card')).toHaveCount(2);
        expect(await sideways(page)).toBeLessThanOrEqual(0);
      });
    }

    test('in Arabic the stars and arrows go from the right', async ({ page }) => {
      await useLanguage(page, 'ar-SA');
      await page.goto('/book/1/edit');
      const bar = page.getByTestId('rating-bar');
      await expect(bar.getByRole('textbox')).toHaveCSS('text-align', 'center');
      // The first star is the rightmost one.
      await press(slider(bar), { x: 228, y: 24 });
      expect(await value(bar)).toBe('0.5 out of 5');
      await slider(bar).press('ArrowLeft');
      expect(await value(bar)).toBe('1.0 out of 5');
      await slider(bar).press('ArrowRight');
      expect(await value(bar)).toBe('0.5 out of 5');
    });
  });
}
