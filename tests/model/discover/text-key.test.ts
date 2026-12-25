import { describe, expect, it } from 'vitest';
import {
  plainText,
  samePerson,
  similarAuthors,
  splitAuthors,
  surnameOf,
  titleKey,
  titleParts,
} from '../../../src/model/discover/text-key';

describe('titles', () => {
  it('are compared without case, accents, signs and the article in front', () => {
    expect(plainText('  L’Amica   geniale! ')).toBe('l amica geniale');
    expect(plainText('Œuvres & Straße – Łódź')).toBe('oeuvres strasse lodz');
    expect(titleKey('The Hobbit')).toBe('hobbit');
    expect(titleKey('L’étranger')).toBe(titleKey("L'Etranger"));
    expect(titleKey('Il nome della rosa')).toBe('nome della rosa');
    // An article that is all there is, or part of a word.
    expect(titleKey('It')).toBe('it');
    expect(titleKey('La')).toBe('la');
    expect(titleKey('Lessons')).toBe('lessons');
    expect(titleKey('百年の孤独')).toBe('百年の孤独');
    expect(titleKey('…')).toBe('');
  });

  it.each([
    ['Dune', []],
    ['Dune (Urania)', ['dune', 'urania']],
    ['The Lord of the Rings: The Two Towers', ['lord of the rings', 'two towers']],
    ['Il Signore degli Anelli. Le due torri', ['signore degli anelli', 'due torri']],
    ['Millennium 1. Uomini che odiano le donne', ['millennium 1', 'uomini che odiano le donne']],
    ['Circe - A Novel', ['circe', 'novel']],
    // Not places to break a title at.
    ['Mr. Mercedes', []],
    ['Dr. Jekyll and Mr. Hyde', []],
    ['Catch-22', []],
    // What is too short to say anything.
    ['It: Teil 1', ['teil 1']],
  ])('%s has the parts %j', (title, parts) => expect(titleParts(title)).toEqual(parts));
});

describe('authors', () => {
  it.each([
    ['J. K. Rowling', ['J. K. Rowling']],
    ['Terry Pratchett, Neil Gaiman', ['Terry Pratchett', 'Neil Gaiman']],
    ['Fruttero & Lucentini', ['Fruttero', 'Lucentini']],
    ['Margaret Weis and Tracy Hickman', ['Margaret Weis', 'Tracy Hickman']],
    ['Tolkien, J. R. R.', ['Tolkien, J. R. R.']],
    ['Le Guin, Ursula K.', ['Le Guin, Ursula K.']],
    ['García Márquez, Gabriel', ['García Márquez, Gabriel']],
    ['A, B, C', ['A', 'B', 'C']],
    ['José Ortega y Gasset', ['José Ortega', 'Gasset']],
    ['Miguel de Unamuno y otros', ['Miguel de Unamuno y otros']],
    ['', []],
  ])('%s is %j', (text, names) => expect(splitAuthors(text)).toEqual(names));

  it('have a surname, whichever way round they are written', () => {
    expect(surnameOf('Ursula K. Le Guin')).toBe('guin');
    expect(surnameOf('Le Guin, Ursula K.')).toBe('guin');
    expect(surnameOf('Kurt Vonnegut Jr.')).toBe('vonnegut');
    expect(surnameOf('Homer')).toBe('homer');
    expect(surnameOf('?')).toBe('');
  });

  it.each([
    ['J.R.R. Tolkien', 'Tolkien, J. R. R.'],
    ['J. K. Rowling', 'Joanne Rowling'],
    ['Gabriel García Márquez', 'Gabriel Garcia Marquez'],
    ['Fëdor Dostoevskij', 'Fyodor Dostoyevsky'],
    ['Homer', 'Homer'],
  ])('%s is %s', (a, b) => {
    expect(samePerson(a, b)).toBe(true);
    expect(samePerson(b, a)).toBe(true);
    expect(similarAuthors(a, b)).toBe(true);
  });

  it.each([
    ['Stephen King', 'Susan King'],
    ['Stephen King', 'Stephen Knight'],
    ['J. K. Rowling', 'Thomas Rowling'],
    ['', ''],
  ])('%s is not %s', (a, b) => {
    expect(samePerson(a, b)).toBe(false);
    expect(samePerson(b, a)).toBe(false);
  });

  it('of the same title need only be alike', () => {
    expect(similarAuthors('Lev Tolstoj', 'Leo Tolstoy')).toBe(true);
    expect(similarAuthors('Anton Čechov', 'Anton Chekhov')).toBe(true);
    expect(similarAuthors('Aleksandr Solženicyn', 'Aleksandr Solzhenitsyn')).toBe(true);
    expect(similarAuthors('Neil Gaiman', 'Terry Pratchett, Neil Gaiman')).toBe(true);
    expect(similarAuthors('Lev Tolstoj', 'Fyodor Dostoyevsky')).toBe(false);
    expect(similarAuthors('', 'Homer')).toBe(false);
  });
});
