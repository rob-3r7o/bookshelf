// What somebody has seen in the catalogue and set right by hand. One line and one run of the workflow
// "now" are enough for the next find: the number stands in the address of the work at Open Library,
// openlibrary.org/works/OL1322561W. No Dart counterpart.
import type { TitleLanguage } from '../../src/model/discover/catalogue.ts';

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

/**
 * Real books that nothing at Open Library speaks for yet, or whose title looks like abuse. A work can
 * be vandalised later on, so each is let in only while it has this title and this author.
 */
export const CHECKED: ReadonlyMap<number, readonly [title: string, author: string]> = new Map([
  [42549900, ['Flesh', 'David Szalay']],
  [42441479, ['Buckeye', 'Patrick Ryan']],
  [44815782, ['Strangers', 'Belle Burden']],
  [45206747, ['Too Good to Be True', 'Prajakta Koli']],
  [42423506, ['Junie', 'Erin Crosby Eckstine']],
  [42403294, ['Blood on Her Tongue', 'Johanna van Veen']],
  [37627271, ['Housemates', 'Emma Copley Eisenberg']],
  [42426895, ['Woodworking', 'Emily St James']],
  [45358717, ['Japanese Gothic', 'Kylie Lee Baker']],
  [42550334, ['A Sharp Endless Need', 'Marisa Crane']],
  [42422723, ['Say a Little Prayer', 'Jenna Voris']],
  [45264056, ['Don’t Trust Fish!', 'Neil Sharpson']],
  [38072159, ['The North Wind', 'Alexandria Warwick']],
  [37857698, ['Beneath the Trees Where Nobody Sees', 'Patrick Horvath']],
  [45064293, ['Burn Down Master’s House', 'Clay Cane']],
  [44869505, ['A Stage Set for Villains', 'Shannon J. Spann']],
  [42433704, ['Life, and Death, and Giants', 'Ron Rindo']],
  [38078258, ['Victory Odes', 'Pindar']],
  [19717929, ['The Incest Diary', 'Anonymous']],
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
  [41322, 'The Homework Machine'],
]);

/** Translated titles; null where the sources have a wrong one and none is right for sure. */
export const TRANSLATIONS: ReadonlyMap<
  number,
  Readonly<Partial<Record<TitleLanguage, string | null>>>
> = new Map<number, Partial<Record<TitleLanguage, string | null>>>([
  [32466, { es: 'Cuento de Navidad' }],
  [893516, { de: 'Die Kinder des Wüstenplaneten' }],
  [2172352, { de: 'Irrgarten des Todes', fr: 'Au bout du labyrinthe' }],
  [498776, { es: 'La condena', de: null }],
  [515065, { es: 'El viaje del Beagle' }],
  [267610, { es: 'Astérix y Cleopatra' }],
  [4920902, { fr: 'Le miroir magique de M.C. Escher' }],
  [78224, { es: 'Un pez gordo', de: null }],
  [483350, { es: 'La trompeta del cisne' }],
  [893414, { de: 'Der Wüstenplanet' }],
  [262561, { de: 'Das gesprenkelte Band' }],
  [270476, { es: 'Mío, mi pequeño Mío' }],
  [658250, { es: 'El asno de oro' }],
  // The same as the English one, or not known.
  [45846, { es: null }], // Matilda: "Okarun"
  [16282945, { es: null }], // Cinder: "Cindor"
  [893707, { it: null, de: null, es: null }], // Madame Bovary
  [1905263, { de: null, es: null }], // Eva Luna: "The Stories of Eva Luna"
  [5819884, { fr: null }], // Brisingr
  [8317400, { fr: null }], // Mad Dogs
  [66614, { es: null }], // Lady Susan
  [1230616, { fr: null }], // Le Malentendu
  [723491, { it: null }], // Moralia: a part of them
  [2897789, { fr: null }], // Batman: The Killing Joke
  [1955906, { fr: null }], // A Dance with Dragons: several volumes in France
  [15383089, { de: null }], // Escape from the Forest
  [5684849, { es: null }], // Path of Destruction
  [12898, { fr: null }], // The Zookeeper's Wife
  [16667135, { de: null }], // Love Does
  [20545048, { fr: null }], // M.C. Escher: The Graphic Work
  [1802326, { de: null }], // A Virtuous Woman
  [1948425, { fr: null }], // The Secret Seven: one of the Famous Five
  [16421115, { it: null }], // Micro: a description
  [10342791, { de: null }], // Romancero gitano: "Cigana Romancaro"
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
