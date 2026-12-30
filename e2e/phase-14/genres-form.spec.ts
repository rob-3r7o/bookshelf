// The genres in the book form and on the book's page (plans/genres.md), with Open Library mocked; the
// real network is never reached.
import { expect, test, type Page } from '../fixtures';
import { useLanguage } from '../helpers/language';
import { layoutProblems } from '../helpers/layout';
import { restoreLibrary, type BookSpec } from '../helpers/library';
import { storedForm, test as restarting } from '../helpers/restarting-app';

// The app's service worker would carry the requests past `page.route` in WebKit.
test.use({ serviceWorkers: 'block' });

const CORS = { 'access-control-allow-origin': '*' };
const WORK = '/book/new?status=read&title=The%20Glass%20Heron&author=Ada%20Pell&work=OL1W';
const HINT = 'Suggested by Open Library. You can change them.';

/** The requests to Open Library, in order. */
async function mockOpenLibrary(page: Page, work: Record<string, unknown> = {}) {
  const asked: string[] = [];
  const state = { asked, hold: Promise.resolve() };
  const answers: Record<string, unknown> = {
    '/works/OL1W.json': {
      title: 'The Glass Heron',
      description: 'A heron made of glass.',
      subjects: ['Fantasy fiction', 'Dragons', 7, { key: 'x' }, 'Detective and mystery stories'],
      authors: [{ author: { key: '/authors/OL1A' } }],
      ...work,
    },
    '/works/OL1W/editions.json': {
      size: 1,
      entries: [
        {
          key: '/books/OL5M',
          title: 'The Glass Heron, illustrated',
          publish_date: '1999',
          subjects: ['Cooking', null],
        },
      ],
    },
    '/authors/OL1A.json': { name: 'Ada Pell' },
    '/isbn/9780306406157.json': {
      key: '/books/OL6M',
      title: 'Soups',
      publish_date: '2001',
      authors: [{ key: '/authors/OL1A' }],
      subjects: ['Cooking (Soups)'],
    },
    '/search.json': {
      numFound: 1,
      start: 0,
      docs: [{ key: '/works/OL1W', title: 'The Glass Heron', author_name: ['Ada Pell'] }],
    },
  };
  await page.route('https://covers.openlibrary.org/**', (route) =>
    route.fulfill({ status: 404, headers: CORS, body: '' }),
  );
  await page.route('https://openlibrary.org/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    asked.push(pathname);
    if (pathname === '/works/OL1W.json') await state.hold;
    const body = answers[pathname];
    await route
      .fulfill({ status: body ? 200 : 404, headers: CORS, json: body ?? {} })
      .catch(() => undefined); // the form was left meanwhile
  });
  return state;
}

const field = (page: Page) => page.getByTestId('genres-input').locator('input');
const chips = (page: Page) => page.getByTestId('genre-chip');
const option = (page: Page, name: string) => page.getByRole('option', { name, exact: true });
const message = (page: Page) => page.getByTestId('genres-message');
const remove = (page: Page, name: string) =>
  page.getByRole('button', { name: `Remove genre: ${name}` });
const save = (page: Page) => page.getByTestId('save-button').click();
const stored = (page: Page, title: string) =>
  page.evaluate(
    async (name) =>
      (
        await window.__bookshelf!.db.select('SELECT bs_genres FROM booksTable WHERE title = ?', [
          name,
        ])
      )[0]?.bs_genres,
    title,
  );

const BOOKS: BookSpec[] = [
  { id: 1, title: 'Read', status: 0, extra: { bs_genres: '["c:Dark academia","g:crime"]' } },
  { id: 2, title: 'Later', status: 2, extra: { bs_genres: '["c:dark-academia"]' } },
  { id: 3, title: 'Given up', status: 3, extra: { bs_genres: '["g:crime"]' } },
  { id: 4, title: 'Plain', status: 0 },
];

test.describe('genres of a new book', () => {
  test('come with the work; changed, typed, chosen, saved, opened again, followed', async ({
    page,
  }) => {
    const { asked } = await mockOpenLibrary(page);
    await restoreLibrary(page, BOOKS);
    await page.goto(WORK);
    await expect(chips(page)).toHaveText(['Crime and thrillers', 'Fantasy']);
    await expect(message(page)).toHaveText(HINT);
    expect(asked).toEqual(['/works/OL1W.json']);
    await expect(page.getByTestId('field-description').locator('textarea').first()).toHaveValue(
      'A heron made of glass.',
    );

    await remove(page, 'Fantasy').click();
    await expect(message(page)).toHaveCount(0);
    // A listed one in another language, a new one, and one from the list.
    await field(page).fill('fantascienza');
    await field(page).press('Enter');
    await field(page).fill('Magical realism');
    await option(page, 'Add “Magical realism”').click();
    await field(page).click();
    await field(page).fill('acad');
    await option(page, 'Dark academia').click();
    const chosen = ['Crime and thrillers', 'Dark academia', 'Magical realism', 'Science fiction'];
    await expect(chips(page)).toHaveText(chosen);
    await expect(field(page)).toHaveValue('');
    // Typed and not added: it is when the book is saved.
    await field(page).fill('poetry');
    await save(page);

    await expect(page.getByTestId('book-screen')).toBeVisible();
    await expect(chips(page)).toHaveText([...chosen, 'Poetry and plays'].sort());
    expect(await stored(page, 'The Glass Heron')).toBe(
      '["c:Dark academia","c:Magical realism","g:crime","g:poetry","g:scifi"]',
    );
    await page.reload();
    await page.getByRole('link', { name: 'Dark academia' }).click();
    await expect(page).toHaveURL(/\/similar\/genre\/c(:|%3A)Dark%20academia$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Genre: Dark academia');
    await expect(page.locator('[data-book-link]')).toHaveCount(3);
    for (const title of ['Read', 'Later', 'The Glass Heron'])
      await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-book-link]')).toHaveCount(3);
    await page.goBack();
    await page.goto(page.url() + '/edit');
    await expect(chips(page)).toHaveCount(5);
    await expect(message(page)).toHaveCount(0);
  });

  test('that come late neither replace a choice nor hold up saving', async ({ page }) => {
    const mock = await mockOpenLibrary(page);
    await page.goto('/');
    let answer = () => {};
    mock.hold = new Promise((resolve) => (answer = resolve));
    await page.goto(WORK);
    await field(page).fill('horror');
    await field(page).press('Enter');
    answer();
    await expect(page.getByTestId('field-description').locator('textarea').first()).toHaveValue(
      'A heron made of glass.',
    );
    await expect(chips(page)).toHaveText(['Horror']);

    mock.hold = new Promise((resolve) => (answer = resolve));
    await page.goto(WORK.replace('Glass', 'Early'));
    await expect.poll(() => mock.asked.length).toBe(2);
    await save(page);
    await expect(page.getByTestId('book-screen')).toBeVisible();
    answer();
    expect(await stored(page, 'The Early Heron')).toBeNull();
  });

  test('of an edition: those of its work, or its own when the work says nothing', async ({
    page,
  }) => {
    const { asked } = await mockOpenLibrary(page, { subjects: ['Ada Pell'] });
    await page.goto(
      '/add/work/OL1W/editions?title=The%20Glass%20Heron&author=Ada%20Pell&year=1998',
    );
    await page.getByTestId('ol-edition').first().click();
    await expect(chips(page)).toHaveText(['Cooking, travel and hobbies']);
    expect(new URL(page.url()).searchParams.get('genres')).toBe('leisure');
    await expect.poll(() => asked).toEqual(['/works/OL1W/editions.json', '/works/OL1W.json']);
    await expect(message(page)).toHaveText(HINT);
  });

  test('from the search, from an ISBN and from Discover', async ({ page }) => {
    await mockOpenLibrary(page);
    await page.goto('/add/search?q=heron&type=title');
    await page.getByTestId('ol-result').getByRole('button', { name: 'Add book' }).click();
    await expect(chips(page)).toHaveText(['Crime and thrillers', 'Fantasy']);
    await page.goto('/add/search?q=9780306406157&type=isbn');
    await page.getByTestId('ol-search-button').click();
    await expect(page.getByTestId('field-title').locator('textarea').first()).toHaveValue('Soups');
    await expect(chips(page)).toHaveText(['Cooking, travel and hobbies']);
    await page.goto(`${WORK.replace('&work=OL1W', '')}&from=discover&genres=horror,nonsense`);
    await expect(chips(page)).toHaveText(['Horror']);
    await expect(message(page)).toHaveText('Suggested by Discover. You can change them.');
  });

  test('a prefill with genres is left without a question', async ({ page }) => {
    await mockOpenLibrary(page);
    await page.goto('/');
    await page.goto(WORK);
    await expect(chips(page)).toHaveCount(2);
    await page.getByTestId('cancel-button').click();
    await expect(page.getByTestId('book-form')).toHaveCount(0);
  });
});

test('names are in the language of the app, also of a genre typed in English', async ({ page }) => {
  await useLanguage(page, 'it-IT');
  await restoreLibrary(page, BOOKS);
  await page.goto('/book/4/edit');
  await field(page).fill('Science fiction');
  await field(page).press('Enter');
  await expect(chips(page)).toHaveText(['Fantascienza']);
  await save(page);
  await expect(page.getByTestId('book-form')).toHaveCount(0);
  await page.goto('/book/4');
  await expect(chips(page)).toHaveText(['Fantascienza']);
});

for (const [name, width, height] of [
  ['narrow phone', 320, 640],
  ['phone', 390, 844],
  ['desktop', 1440, 900],
] as const)
  test(`${name}: list, long names and messages fit`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const long = 'Supercalifragilisticexpialidocious'.repeat(2).slice(0, 64);
    await restoreLibrary(page, [
      { ...BOOKS[0]!, extra: { bs_genres: JSON.stringify([`c:${long}`, 'g:crime', 'g:leisure']) } },
      BOOKS[3]!,
    ]);
    await page.goto('/book/1');
    await expect(chips(page)).toHaveCount(3);
    expect(await layoutProblems(page)).toEqual([]);
    await page.goto('/book/1/edit');
    await expect(chips(page)).toHaveCount(3);
    await field(page).click();
    await expect(page.getByRole('option')).toHaveCount(19);
    const list = (await page.getByRole('listbox').boundingBox())!;
    expect(list.x).toBeGreaterThanOrEqual(0);
    expect(list.x + list.width).toBeLessThanOrEqual(width);
    await field(page).fill('x'.repeat(65));
    await field(page).press('Enter');
    await expect(message(page)).toHaveText('The name of a genre can have up to 64 characters.');
    expect(await layoutProblems(page)).toEqual([]);
    await page.goto(`/similar/genre/${encodeURIComponent(`c:${long}`)}`);
    await expect(page.locator('[data-book-link]')).toHaveCount(1);
    // The bar shows two lines of a long name, as with tags.
    const problems = await layoutProblems(page);
    expect(problems.filter((each) => !each.startsWith('cut off: h1'))).toEqual([]);
  });

test('with the keyboard alone', async ({ page }) => {
  await restoreLibrary(page, BOOKS);
  await page.goto('/book/4/edit');
  await field(page).focus();
  await page.keyboard.type('hist');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(chips(page)).toHaveText(['History']);
  await page.keyboard.type('Fables');
  await page.keyboard.press('Enter');
  await expect(chips(page)).toHaveText(['Fables', 'History']);
  await page.keyboard.press('Tab');
  await expect(remove(page, 'Fables')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(chips(page)).toHaveText(['History']);
  await expect(remove(page, 'History')).toBeFocused();
  await page.keyboard.press('Control+Enter');
  await expect.poll(() => stored(page, 'Plain')).toBe('["g:history"]');
});

restarting('an unfinished form keeps its genres and what is typed of one', async ({ app }) => {
  await app.page.goto('/book/new');
  await app.page.getByTestId('field-title').locator('textarea').first().fill('Nine Small Doors');
  await app.page.getByTestId('field-author').locator('textarea').first().fill('Mina Dorval');
  await field(app.page).fill('Fables');
  await field(app.page).press('Enter');
  await field(app.page).fill('Clim');
  await expect
    .poll(async () => JSON.stringify(await storedForm(app.page)))
    .toContain('"genre":"Clim"');
  const page = await app.restart();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(chips(page)).toHaveText(['Fables']);
  await expect(field(page)).toHaveValue('Clim');
  await field(page).fill('Climate');
  await save(page);
  await expect(page.getByTestId('book-screen')).toBeVisible();
  expect(await stored(page, 'Nine Small Doors')).toBe('["c:Climate","c:Fables"]');
});
