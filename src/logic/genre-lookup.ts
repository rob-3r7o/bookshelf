// Which genre a typed name means: a listed one by its name in any language that Bookshelf has it in,
// or by another usual one; else it is the reader's own. Only whole names count, and only while one
// is typed: what is stored is never taken for another genre later. No Dart counterpart.
import { normalizeForSearch } from '../core/helpers/helpers';
import {
  countGenres,
  GENRE_MAX_LENGTH,
  genreKey,
  listedGenre,
  listedOf,
  MAX_GENRES,
  typedGenre,
  type BookGenre,
} from '../model/book-genre';
import { GENRES, type Genre } from '../model/discover/genres';

/** First those of the five languages, as the app shows them (a test compares), then others. */
export const GENRE_NAMES: Readonly<Record<Genre, string>> = {
  fantasy: 'Fantasy | Fantasía',
  scifi: 'Science fiction | Science-Fiction | Ciencia ficción | Fantascienza | sci-fi | scifi | sf',
  crime:
    'Crime and thrillers | Krimis und Thriller | Policíaca y thriller | Policiers et thrillers | Gialli e thriller | crime | crime fiction | thriller | thrillers | mystery | detective | giallo | gialli | krimi | krimis | policier | policiers | novela negra | noir',
  romance: 'Romance | Liebesromane | Romántica | Romances | Romanzi rosa | love stories | rosa',
  horror: 'Horror | Terror | Horreur',
  historical:
    'Historical fiction | Historische Romane | Novela histórica | Romans historiques | Romanzi storici | historical novels | historical novel | romanzo storico | historischer roman | roman historique',
  fiction:
    'General fiction | Romane | Narrativa | Romans | fiction | novel | novels | literary fiction | romanzo | romanzi | roman | novela | novelas',
  classics:
    'Classics | Klassiker | Clásicos | Classiques | Classici | classic | classic literature',
  youngadult: 'Young adult | Jugendbücher | Juvenil | ya | teen',
  children:
    "Children's books | Kinderbücher | Infantil | Livres pour enfants | Libri per bambini | children | kids | bambini | per bambini | kinder | enfants | niños",
  comics:
    'Comics and manga | Comics und Manga | Cómic y manga | BD et mangas | Fumetti e manga | comics | comic | manga | graphic novel | graphic novels | fumetti | bande dessinée | bd | cómics',
  poetry:
    'Poetry and plays | Lyrik und Theater | Poesía y teatro | Poésie et théâtre | Poesia e teatro | poetry | poesia | poesía | poésie | lyrik | gedichte | theatre | teatro | théâtre',
  humour: 'Humour | Humor | Umorismo | comedy',
  biography:
    'Biographies | Biografien | Biografías | Biografie | biography | biographies and memoirs | memoir | memoirs | autobiography | biografia | biografía | biographie | autobiografia',
  history: 'History | Geschichte | Historia | Histoire | Storia',
  science:
    'Science and nature | Wissenschaft und Natur | Ciencia y naturaleza | Sciences et nature | Scienza e natura | science | scienza | wissenschaft | ciencia | sciences',
  mind: 'Psychology and self-help | Psychologie und Ratgeber | Psicología y autoayuda | Psychologie et développement personnel | Psicologia e crescita personale | psychology | self-help | psicologia | psicología | psychologie | autoayuda | ratgeber | crescita personale',
  business:
    'Business and money | Wirtschaft und Geld | Economía y negocios | Économie et finance | Economia e finanza | business | economics | economia | economía | wirtschaft | économie | finance | finanza',
  society:
    'Society and politics | Gesellschaft und Politik | Sociedad y política | Société et politique | Società e politica | politics | society | politica | società | politik | gesellschaft | sociedad | política | société | politique',
  philosophy:
    'Philosophy and religion | Philosophie und Religion | Filosofía y religión | Philosophie et religion | Filosofia e religione | philosophy | religion | filosofia | filosofía | philosophie | religione | religión',
  leisure:
    'Cooking, travel and hobbies | Kochen, Reisen und Hobbys | Cocina, viajes y ocio | Cuisine, voyages et loisirs | Cucina, viaggi e hobby | cooking | travel | cucina | viaggi | kochen | reisen | cocina | viajes | cuisine | voyages | hobby | hobbies',
};

const byName = new Map(
  GENRES.flatMap((genre) =>
    GENRE_NAMES[genre].split(' | ').map((name) => [normalizeForSearch(name), genre] as const),
  ),
);

/** `known`: the reader's own genres, whose spelling is kept. Null: this is no name for a genre. */
export function genreFromText(text: string, known: Iterable<BookGenre> = []): BookGenre | null {
  const typed = typedGenre(text);
  if (typed === null) return null;
  const listed = byName.get(normalizeForSearch(text));
  if (listed !== undefined) return listedGenre(listed);
  const key = genreKey(typed);
  for (const genre of known) if (genreKey(genre) === key) return genre;
  return typed;
}

export type GenreMistake = 'invalid' | 'too-long' | 'too-many';

/**
 * What adding this text to a book's genres comes to: null when there is nothing to add, as the text is
 * blank or the book has that genre.
 */
export function genreToAdd(
  text: string,
  chosen: readonly BookGenre[],
  known: Iterable<BookGenre>,
): { genre: BookGenre } | { mistake: GenreMistake } | null {
  if (text.trim() === '') return null;
  const genre = genreFromText(text, known);
  if (genre === null) {
    const length = text.normalize('NFC').replace(/\s+/g, ' ').trim().length;
    return { mistake: length > GENRE_MAX_LENGTH ? 'too-long' : 'invalid' };
  }
  const key = genreKey(genre);
  if (chosen.some((each) => genreKey(each) === key)) return null;
  return countGenres(chosen) >= MAX_GENRES ? { mistake: 'too-many' } : { genre };
}

/** Whether what is typed is part of the name shown, or begins another one of a listed genre. */
export function matchesGenre(genre: BookGenre, shown: string, typed: string): boolean {
  const query = normalizeForSearch(typed);
  if (normalizeForSearch(shown).includes(query)) return true;
  const listed = listedOf(genre);
  return (
    listed !== null &&
    GENRE_NAMES[listed].split(' | ').some((name) => normalizeForSearch(name).startsWith(query))
  );
}
