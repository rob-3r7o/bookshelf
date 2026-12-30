import { describe, expect, it } from 'vitest';
import { genresOfSubjects } from '../../../src/model/discover/subject-genres';
import { eroticShare, genresOfShelves } from '../../../scripts/discover/genre-table';
import { genresOf } from '../../../src/model/discover/genres';

const ofShelves = (shelves: Record<string, number>) =>
  genresOf(genresOfShelves(new Map(Object.entries(shelves))).mask);
const ofSubjects = (subjects: string[], pages = 300) =>
  genresOf(genresOfSubjects(subjects, pages).mask);

describe('the genres of a book', () => {
  it('are what most of its readers say', () => {
    expect(
      ofShelves({
        'to-read': 90_000,
        fantasy: 9000,
        'young-adult': 5000,
        romance: 300,
        owned: 700,
      }),
    ).toEqual(['fantasy', 'youngadult']);
    expect(ofShelves({ mystery: 4000, thriller: 3000, fiction: 2500 })).toContain('crime');
    expect(ofShelves({ 'to-read': 500, favorites: 20 })).toEqual([]);
  });

  it('do not call a novel a book of facts, nor the other way round', () => {
    expect(ofShelves({ fiction: 5000, 'historical-fiction': 4000, history: 3000 })).not.toContain(
      'history',
    );
    expect(ofShelves({ 'non-fiction': 5000, history: 4000, 'historical-fiction': 1500 })).toEqual([
      'history',
    ]);
  });

  it('come from the headings of libraries and of the book trade', () => {
    expect(ofSubjects(['Fiction, fantasy, epic', 'Dragons, fiction', 'Fiction'])).toEqual([
      'fantasy',
    ]);
    expect(ofSubjects(['Detective and mystery stories', 'Fiction', 'Murder'])).toContain('crime');
    expect(ofSubjects(['BIOGRAPHY & AUTOBIOGRAPHY / Personal Memoirs'])).toContain('biography');
    expect(ofSubjects(['Self-help', 'Habit', 'Psychology'])).toContain('mind');
  });

  it('tell children from teenagers by the length of the book', () => {
    expect(ofSubjects(['Juvenile fiction', 'Fantasy fiction'], 120)).toContain('children');
    expect(ofSubjects(['Juvenile fiction', 'Fantasy fiction'], 420)).toContain('youngadult');
  });

  it('are novels when there is nothing but "Fiction"', () => {
    expect(ofSubjects(['Fiction'])).toEqual(['fiction']);
    expect(ofSubjects(['New York Times bestseller', 'Large type books'])).toEqual([]);
  });

  it('show erotica by the share of its shelves', () => {
    const of = (shelves: Record<string, number>) => eroticShare(new Map(Object.entries(shelves)));
    expect(of({ erotica: 900, romance: 1000, 'to-read': 9000 })).toBeGreaterThan(0.3);
    expect(of({ romance: 1000, erotica: 20 })).toBeLessThan(0.05);
    expect(of({})).toBe(0);
  });
});
