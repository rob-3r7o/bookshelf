// What somebody has seen in the catalogue and set right by hand. One line and one run of the workflow
// "now" are enough for the next find: the number stands in the address of the work at Open Library,
// openlibrary.org/works/OL1322561W. No Dart counterpart.

/** Works that are never shown, wherever they come from. */
export const NEVER_SHOWN: ReadonlyMap<number, string> = new Map([
  [20003146, 'vandalism'],
  [15305660, 'Carl Schmitt, Der Leviathan in der Staatslehre: antisemitic, of 1938'],
  [9003449, 'Theodore Kaczynski, Industrial Society and Its Future'],
  [30140056, 'the same'],
  [36434192, '"Dual Trump": nobody can tell what it is'],
  [12709182, 'Milo Manara, Kamasutra: erotica'],
  [141870, 'two novels by Giovanni Verga in one entry, under the name of an editor'],
  [15681485, 'a workbook about a novel by Erich Kästner'],
  [16657315, 'the catalogue of an exhibition of 1922'],
  [7393846, 'papers of a politician'],
]);

/** Everything under these numbers of authors: others of the same name have numbers of their own. */
export const NEVER_BY: ReadonlyMap<string, string> = new Map([
  // Not the author of "Struwwelpeter", OL114588A.
  ['OL134743A', 'Heinrich Hoffmann, the photographer of Hitler'],
  ['OL467845A', 'Wilhelm von Gloeden: nude photographs of youths'],
]);

/** Titles where the entry and its editions have a wrong one. */
export const TITLES: ReadonlyMap<number, string> = new Map([
  [17319533, 'Things We Lost in the Fire'],
  [274513, 'Leaf Storm'],
  [16607114, 'A Big Guy Took My Ball!'],
  [24386834, 'American Marxism'],
  [9104082, 'The Stonecutter'],
  [16502577, 'Dell’unità della lingua'],
  [17106654, 'Submission'],
  [15619778, 'HHhH'],
]);

/** Works whose item at Wikidata is about another book that no other rule finds. */
export const NOT_THEIR_FACTS: ReadonlyMap<number, string> = new Map([
  [860483, 'Life As We Knew It: "Truesight"'],
  [5714171, 'The Book of Luke: a book about Tobago'],
  [1214190, 'Relativity: "The Evolution of Physics"'],
  [1151518, 'Discourse on Method: "Rules for the Direction of the Mind"'],
  [73344, 'The Dragonriders of Pern: its second volume alone'],
]);

/** Names of authors that Open Library has the wrong way round. */
export const NAMES: ReadonlyMap<string, string> = new Map([['John Jory', 'Jory John']]);
