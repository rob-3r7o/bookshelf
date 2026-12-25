import { describe, expect, it } from 'vitest';
import { testCharts, testTrending } from '../../helpers/discover-data';
import { ALL, engineWith, ownWork, readerWith, titles } from '../../helpers/discover-reader';

describe('the engine', () => {
  it('suggests what readers of the library’s books also liked, and never those themselves', () => {
    const engine = engineWith({
      charts: testCharts(),
      trending: testTrending(),
      reader: readerWith([ownWork(1, { rating: 50 })]),
    });
    const { books } = engine.shelf('foryou', ALL, 20);
    expect(titles(books)).toContain('Thornwood');
    expect(titles(books)).not.toContain('The Salt Crown');
    expect(titles(engine.shelf('series', ALL, 20).books)).toEqual(['The Glass Harbour']);
  });
});
