import { describe, expect, it } from 'vitest';
import { withoutAdvertising } from '../../../scripts/discover/shop-title';

describe('the title of a book in a chart', () => {
  it.each([
    ["Big Little Truths: Reese's Book Club", 'Big Little Truths'],
    ['Kin: Oprah’s Book Club', 'Kin'],
    ["John of John (Oprah's Book Club)", 'John of John'],
    ['Yesteryear: A GMA Book Club Pick', 'Yesteryear'],
    ['The Shampoo Effect: A Read with Jenna Pick', 'The Shampoo Effect'],
    ['Pachinko (National Book Award Finalist)', 'Pachinko'],
    ['Pet Sematary (Edizione Italiana)', 'Pet Sematary'],
    ['It (versione italiana)', 'It'],
    ['Stolz und Vorurteil (Vollständige deutsche Ausgabe)', 'Stolz und Vorurteil'],
    ['Oh, wie schön ist Panama - Enhanced Edition', 'Oh, wie schön ist Panama'],
    ['Fourth Wing - Version française', 'Fourth Wing'],
    ['Crescent City T01 - Maison de la terre (ebook)', 'Crescent City T01 - Maison de la terre'],
    ['Alas de sangre (Empíreo 1) (Edición española)', 'Alas de sangre (Empíreo 1)'],
    ['Kin (Enhanced Edition): Oprah’s Book Club', 'Kin'],
  ])('%s is %s', (title, plain) => expect(withoutAdvertising(title)).toBe(plain));

  it.each([
    'Mockingjay (Hunger Games, Book Three)',
    'The Last Edition',
    'G. F. Unger Sonder-Edition 362',
    'One Piece - Édition originale - Tome 114',
    'The Jane Austen Book Club',
    'The Prize',
    '(Edizione italiana)',
    "Assassin's Apprentice (The Illustrated Edition)",
    'La belleza del marido (edición bilingüe inglés-español)',
    'Las 48 leyes del poder (Edición Abreviada)',
    'Der Herr der Ringe (Der Herr der Ringe. Ausgabe in neuer Übersetzung, Bd. 1)',
  ])('%s stays', (title) => expect(withoutAdvertising(title)).toBe(title));
});
