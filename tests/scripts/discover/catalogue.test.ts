import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { readState } from '../../../scripts/discover/state';
import { filesOf, fill, newFolder } from './internet';

/** Made-up sources: one book, which Open Library knows, and a Wikidata that never answers. */
const SOURCES = `
const files = {
  books: 'book_id,goodreads_book_id,best_book_id,isbn,authors,original_publication_year,original_title,title,language_code,work_ratings_count\\n1,1,1,,Ann Example,2008,Night Tide,Night Tide,eng,100\\n',
  ratings: 'user_id,book_id,rating\\n1,1,5\\n',
  tags: 'tag_id,tag_name\\n1,fiction\\n',
  book_tags: 'goodreads_book_id,tag_id,count\\n1,1,10\\n',
};
const doc = { key: '/works/OL11W', title: 'Night Tide', author_name: ['Ann Example'],
  author_key: ['OL1A'], first_publish_year: 2008, language: ['eng'], readinglog_count: 50, edition_count: 9 };
globalThis.fetch = async (url) => {
  const { host, pathname } = new URL(url);
  if (host.includes('github')) return new Response(files[/(\\w+)\\.csv$/.exec(pathname)[1]]);
  if (host === 'openlibrary.org') return Response.json({ docs: [doc] });
  console.log('Wikidata is asked');
  return new Promise(() => setTimeout(() => undefined, 60_000));
};
`;

describe('the script of the catalogue', () => {
  it('has kept what it learned when GitHub stops it, and leaves no half file', async () => {
    const [folder, elsewhere] = [newFolder(), newFolder()];
    fill(elsewhere, [['sources.mjs', SOURCES]]);
    const script = spawn(process.execPath, [
      '--import',
      join(elsewhere, 'sources.mjs'),
      'scripts/discover/catalogue.ts',
      folder,
    ]);
    let said = '';
    for (const stream of [script.stdout, script.stderr])
      stream.on('data', (text: Buffer) => {
        said += text.toString();
        if (said.includes('Wikidata is asked')) script.kill('SIGKILL');
      });
    await once(script, 'exit');
    expect(said).toContain('1 works of rated books found');
    const files = filesOf(folder);
    expect([...files.keys()]).toEqual(['state/catalogue.json']);
    expect([...readState(files.get('state/catalogue.json')!).works]).toEqual([[1, 11]]);
  }, 30_000);
});
