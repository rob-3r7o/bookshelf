// The genres a new book starts with, from the subjects Open Library has for it (plans/genres.md). The
// classifier is the one of Discover; it is loaded only here, when a book is added. No Dart counterpart.
import { genresOf, type Genre } from '../../model/discover/genres';

/** At most four; none when the subjects say nothing. Never rejects: a book can do without. */
export async function defaultGenres(
  subjects: readonly string[],
  pages: number | null,
): Promise<readonly Genre[]> {
  if (subjects.length === 0) return [];
  try {
    const { genresOfSubjects } = await import('../../model/discover/subject-genres');
    return genresOf(genresOfSubjects(subjects, pages ?? 0).mask);
  } catch (error) {
    console.warn('The genres of the book could not be told', error);
    return [];
  }
}
