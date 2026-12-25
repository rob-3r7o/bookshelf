// What somebody has seen in the catalogue and set right by hand. One line and one run of the workflow
// "now" are enough for the next find: the number stands in the address of the work at Open Library,
// openlibrary.org/works/OL1322561W. No Dart counterpart.
import type { Genre } from '../../src/model/discover/genres.ts';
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
  [14949025, 'Dr. Seuss’s ABC: a second entry'],
  [14852947, 'Umberto Eco, The Search for the Perfect Language: a second entry'],
  [441970, 'The Golden Ass: a second entry, by "Ovid"'],
  [15395994, 'Oliver Twist, told again for children'],
  [17648509, 'Anna and the French Kiss: a second entry'],
  [11326425, 'The Street Lawyer, shortened for learners of English'],
  [11326416, '1984, the same'],
  [1929573, 'The Firm, the same'],
  [1929570, 'The Pelican Brief, the same'],
  [258831, 'The Tempest, adapted: the play has another entry'],
  [271688, 'Harry Potter and the Chamber of Secrets: the music of the film'],
  [470252, 'The Adventures of Pinocchio, mostly retold: a second entry'],
  [3719377, 'Romeo and Juliet: a second entry'],
  [669814, 'cover not fit to be shown'],
  [9055787, '"Il Principle": The Prince has another entry'],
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
  [134639, 'Wild Mountain Thyme'],
  [15335450, 'The Analects of Confucius'],
  [1932926, 'Good Work, Amelia Bedelia'],
  [273646, "In Search of Our Mothers' Gardens"],
  [818089, "Stacey's Mistake"],
  [167279, "Temptation's Kiss"],
  [675386, 'Six Thinking Hats'],
  [277762, 'The Secret Circle: The Captive'],
  [1338196, 'El príncipe destronado'],
  [72398, 'Secret Admirer'],
  [19721157, 'Harry Potter: A History of Magic'],
  [25920782, 'The Fear'],
  [262667, 'The Cassandra Compact'],
  [20161699, 'It’s Trevor Noah: Born a Crime'],
  [10430871, 'Das Brot der frühen Jahre'],
  [15110818, 'Der Zug war pünktlich'],
  [9063544, 'Testaments Betrayed'],
  [29874991, 'Menschenkenntnis'],
  [31326887, 'Dylan Dog. Fra la vita e la morte'],
  [1948782, 'Good Old Secret Seven'],
  [498793, 'Tagebücher 1910–1923'],
  [39384104, 'Oliva Denaro'],
]);

/** Years where the sources have a wrong one. */
export const YEARS: ReadonlyMap<number, number> = new Map([
  [8590202, 1978], // Holy Bible: New International Version
  [46397, 1962], // The Genetic Code
  [5833929, 2005], // Valiant: that of "Tithe"
  [644246, 1827], // The Betrothed
  [78009, 1840], // The Pathfinder
  [14868861, 1848], // Dombey and Son
  [15202029, 1874], // Quatrevingt-treize
  [4234947, 1939], // Ben and Me
  [39560, 1976], // Moments of Being
  [15197444, 2000], // Unashamed: Rahab
  [39350, 1933], // Password to Larkspur Lane
  [39433, 1933], // The Sign of the Twisted Candles
  [16654103, 2012], // In a Glass Grimmly
  [16667094, 2011], // The Reluctant Vampire
  [16793401, 2010], // Slappy New Year!
  [17364324, 2016], // We Found a Hat
  [19667287, 2015], // Under the Udala Trees
  [18146886, 2017], // Quests for Glory
  [15383089, 2008], // Escape from the Forest
  // Only late editions have a year: none is better.
  [1099903, 0], // Le château des Carpathes
  [1456168, 0], // Die Judenbuche
  [258709, 0], // Henry VI, Part 2
]);

/** Translated titles; null where the sources have a wrong one and none is right for sure. */
export const TRANSLATIONS: ReadonlyMap<
  number,
  Readonly<Partial<Record<TitleLanguage, string | null>>>
> = new Map<number, Partial<Record<TitleLanguage, string | null>>>([
  [32466, { es: 'Cuento de Navidad' }],
  [26873, { fr: 'Histoire de la sexualité' }],
  [1330246, { de: 'Der Mann ohne Eigenschaften', it: "L'uomo senza qualità" }],
  [8971526, { fr: 'Cronopes et fameux' }],
  [279290, { de: 'Troilus und Criseyde' }],
  [21424, { es: 'El guerrero' }],
  [14853058, { it: 'La ricerca della lingua perfetta nella cultura europea' }],
  [66283, { es: 'Junie B. Jones y el horrible pastel de frutas' }],
  [1003017, { de: 'Die nachträglichen Memoiren des Bras Cubas' }],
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
  [17356252, { es: 'Recuerda que vas a morir. Vive' }],
  [17080845, { es: 'La magia del orden' }],
  [3246392, { es: 'La audacia de la esperanza' }],
  [112003, { fr: 'La Vie passionnée de Vincent van Gogh' }],
  [20014605, { es: 'Endgame: La llamada' }],
  // The item is about "Le Vicomte de Bragelonne", of which it is the last part.
  [
    36738,
    {
      it: 'La maschera di ferro',
      de: 'Der Mann mit der eisernen Maske',
      fr: 'L’Homme au masque de fer',
      es: 'El hombre de la máscara de hierro',
    },
  ],
  [8034119, { de: 'Rückkehr ins Leben' }],
  [527464, { fr: 'Réfléchissez et devenez riche' }],
  [15615982, { de: 'Ich bin Nummer Vier' }],
  [1822312, { es: 'Las cinco personas que encontrarás en el cielo' }],
  [1807140, { de: 'Rivalen' }],
  [3368234, { de: 'Raufgefallen' }],
  [810991, { de: 'Das verlorene Paradies' }],
  [8383177, { es: 'Hellboy: Despierta al Demonio' }],
  [19842, { es: 'Capitanes intrépidos' }],
  [15176142, { es: 'El estudio de China' }],
  [111434, { de: 'Hochzeit im Herbst' }],
  [27696982, { de: 'Die Prophezeiung der Drachen' }],
  [2564006, { es: 'El relato de Genji' }],
  [506946, { es: 'El pez arcoíris' }],
  [74129, { de: 'Reif für die Insel' }],
  [28304, { it: 'Turista per caso' }],
  [548626, { es: 'Las siete leyes espirituales del éxito' }],
  [257692, { fr: 'Quand les aigles attaquent', es: 'El desafío de las águilas' }],
  [1054101, { es: 'Mar de amapolas' }],
  [5714312, { de: 'Warrior Cats. Die neue Prophezeiung. Sternenglanz' }],
  [14917124, { it: 'Il miglio verde: parte sesta' }],
  [1190289, { it: 'Un amore di Swann' }],
  [47087, { de: 'Aeneis' }],
  [20465177, { es: 'Diario de Greg 14' }],
  [17710047, { es: 'Astrofísica para gente con prisas' }],
  [18147677, { es: 'Bajo un cielo escarlata' }],
  [8756003, { es: 'Naruto 11' }],
  [2225030, { de: 'Wie Kater Zorbas der kleinen Möwe das Fliegen beibrachte' }],
  [2577472, { it: 'La spada del destino' }],
  [114155, { de: 'Kannst du nicht schlafen, kleiner Bär?' }],
  [260382, { es: 'Memorias de una joven formal' }],
  [14920138, { fr: 'Œil pour œil' }],
  [5735350, { de: 'Gregor und der Schlüssel zur Macht' }],
  [15383088, { de: 'Letzter Gruß' }],
  [213263, { fr: 'Le Roi de lumière' }],
  [8115848, { fr: 'Joyeux Noël, Stilton !' }],
  [16182868, { fr: 'La Cité secrète' }],
  [15125050, { es: 'Tormenta en el Ártico' }],
  [5683853, { es: 'Oscura sinfonía' }],
  [110932, { es: 'Manual de zoología fantástica' }],
  [979932, { es: 'El polizón del «Ulises»' }],
  [3171216, { fr: "Souvenirs d'enfance" }],
  [8084166, { fr: 'Histoire du cinéma mondial, des origines à nos jours' }],
  [74702, { fr: 'Position politique du surréalisme' }],
  [17778666, { fr: 'Le Ministère du bonheur suprême' }],
  [1883959, { it: 'La figlia di Galileo' }],
  [469283, { fr: 'Chrysanthème' }],
  [19715138, { es: 'Al cerrar la puerta' }],
  [2719904, { de: 'Kushiel. Die Erlösung' }],
  [20650912, { es: 'Casa de tierra y sangre' }],
  [1973427, { fr: 'Sauterelle' }],
  [14871266, { es: 'Dragón y sus labores' }],
  [84903, { es: 'Muerte blanca' }],
  [222645, { es: 'Atrapados en el hielo' }],
  [2162557, { es: 'Una piedra extraordinaria' }],
  [1872814, { de: 'Wüstenblume' }],
  [15852241, { es: 'Don Caballito de Mar' }],
  [10443954, { es: 'El beso de la mujer araña' }],
  [510887, { es: 'La calavera bajo la piel' }],
  [992477, { es: 'La reina del sur' }],
  [1322647, { de: 'Das etruskische Lächeln' }],
  [1948161, { de: 'Die Insel der Abenteuer' }],
  [457174, { de: 'Wut' }],
  [21181790, { de: 'Das Ende von allem' }],
  [587843, { fr: 'Les Floods' }],
  [61462, { it: 'Le mamme sono brave a...' }],
  [21747086, { fr: 'Un bébé pour Rosemary' }],
  [818129, { fr: 'L’Idée géniale de Kristy' }],
  [134382, { de: 'Blinder Passagier' }],
  [15094220, { es: 'La noche del muñeco viviente III' }],
  [3951517, { de: 'Die Selbstmord-Schwestern' }],
  [893502, { de: 'Die Ketzer des Wüstenplaneten' }],
  [547418, { es: 'La casa adormecida' }],
  [61455, { es: 'Si llevas un ratón a la escuela' }],
  [37861, { es: 'Preocupados.com' }],
  [59714, { de: 'Zwischen den Planeten' }],
  [72325, { es: 'La venganza de los gnomos' }],
  [8115287, { de: 'Die Invasion' }],
  [971132, { fr: 'Comme Dieu le veut' }],
  [644246, { it: 'I promessi sposi' }],
  [2227893, { de: 'Der große Meaulnes' }],
  [810249, { de: 'Geliebter Tyrann' }],
  [
    8115823,
    { fr: 'Le Mystère de la pyramide de fromage', es: 'El misterio de la pirámide de queso' },
  ],
  [15197522, { es: 'Linaje de gracia' }],
  [181818, { es: 'Una pequeña ciudad de Alemania' }],
  [1168017, { es: 'La hija del clérigo' }],
  [472742, { es: 'Rosa de sangre' }],
  [54115, { it: 'Autobiografia' }],
  [76399, { it: "San Francesco d'Assisi" }],
  [679942, { it: 'Elogio della follia' }],
  [11675949, { es: 'Sueño en el pabellón rojo' }],
  // The same as the English one, or not known.
  [1948425, { fr: null }], // The Secret Seven: one of the Famous Five
  [31326887, { it: null }], // Dylan Dog: Fra la vita e la morte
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
  [16421115, { it: null }], // Micro: a description
  [10342791, { de: null }], // Romancero gitano: "Cigana Romancaro"
]);

/**
 * Titles that a source has for a work and that are wrong, where the right one is not known or is the
 * English one. When the source says something else one day, that is shown.
 */
export const WRONG_TITLES: ReadonlyMap<
  number,
  Readonly<Partial<Record<TitleLanguage, string>>>
> = new Map<number, Partial<Record<TitleLanguage, string>>>([
  [496120, { de: 'Nur f"unf minuten ruh\'.' }], // Five Minutes' Peace
  [3384310, { de: 'Conan', fr: 'Conan' }], // The Treasure of Tranicos
  [468674, { fr: 'Mercy Watson' }], // Mercy Watson Goes for a Ride
  [8070951, { es: 'Ejercicios de Averías en Cuadros Eléctricos' }], // The Sea-Hawk
  // Only a series and a number.
  [818064, { es: 'Club de Las Canguro 21' }], // Mallory and the Trouble with Twins
  [5886940, { fr: "L'arc-en-ciel magique - Les fées du ciel, Tome 5" }], // Evie the Mist Fairy
  [5887005, { fr: "L'Arc-en-Ciel magique, Tome 7" }], // Heather the Violet Fairy
  [261865, { fr: 'La Cruxifiction en rose, tome 1' }], // Sexus
  [466047, { fr: 'Les Naufragés du Hollandais-Volant, tome 2' }], // The Angel's Command
  [
    72260,
    { es: 'Goosebumps: Egg Monsters From Mars (escalofrios: Los Monstruos Oviparos De Marte)' },
  ], // Egg Monsters from Mars
  [72242, { de: 'Mord im Mai. Das Unheil kommt auf leisen Rollen' }], // Fear Street - The Confession
  [45842, { es: 'Històries de fantasmes' }], // Roald Dahl's Book of Ghost Stories
  [817970, { es: 'Club de Las Canguro 23 - Dawn Se Va a California' }], // Dawn on the Coast
  [1455259, { it: '"Sonetti"' }], // Poems by John Keats
  [15033689, { es: 'Junie B. Jones, cap de menjador' }], // Junie B., First Grader: Boss of Lunch
  [15949216, { fr: 'La Aventura De Niguel Littin' }], // Clandestine in Chile: The Adventures of Miguel Littín
  [18146886, { es: 'La escuela del Bien y del Mal Vol. 4' }], // Quests for Glory
  [549600, { de: 'Die Cappuccino-Jahre. Ein Adrian-Mole' }], // Adrian Mole
  [56888, { de: 'Barrayar, Band 2' }], // Young Miles
  [15071187, { it: "Guardians of Ga'Hoole: To Be a King" }], // To Be a King
  [679359, { de: 'Fragile Things: Short Fictions & Wonders' }],
  [17633397, { de: 'The Benedict Option: A Strategy for Christians in a Post-Christian Nation' }],
  [81634, { es: 'Miseria' }], // Misery
  [88707, { es: "Sempre t'estimaré" }], // Love You Forever
  [20288512, { de: 'Die Farbe des Weins' }], // 2BR02B
  [15234130, { es: 'La disparition de Maura' }], // Ice Cold
  [468677, { fr: "L'e tonnant destin de De chante Deslabours" }], // The Tale of Despereaux
  [69630, { es: 'A Little Princes' }], // A Little Princess
  [19706024, { es: 'Nefes Nefese' }], // Last Train to Istanbul
  [461937, { es: 'Anita Blake' }], // Guilty Pleasures
  [497779, { es: 'freak teh mighty' }], // Freak the Mighty
  [548153, { fr: 'yea', es: 'yea' }], // Among the Barons
  [1810923, { es: 'Medio avanzado' }], // Justice
  [42731, { es: 'querida olly' }], // The Butterfly Lion
  [6437366, { fr: 'George Lutz' }], // The Amityville Horror
  [261152, { de: 'Dr. Seuss ist ABC', fr: 'Dr. Seuss du ABC', es: 'Dr. Seuss del ABC' }], // Dr. Seuss's ABC
  [17732, { it: 'Bibbia di Gerusalemme' }], // Life Application Study Bible: NIV
  [
    95078,
    {
      it: "Studi sull'Alchimia",
      de: 'Studien uber alchemistische Vorstellungen',
      fr: "L'homme à la découverte de son âme",
    },
  ], // Critique of Psychoanalysis
  [230966, { de: 'Der Genius des Christentums' }], // Mémoires d'outre-tombe
  [1948425, { de: 'Fünf Freunde machen eine Entdeckung' }], // The Secret Seven
  [1002169, { fr: 'Clarice Lispector', es: 'Clarice Lispector' }], // Short stories
  [72313, { fr: 'Fear street' }], // The New Girl
  [19742647, { de: 'Al deze werelden' }], // All These Worlds
  [2625484, { es: 'Andāguraundo' }], // Underground
  [19671749, { es: 'Cuir' }], // Queer
  [44815782, { es: 'Strangers: A Memoir of Marriage' }], // Strangers
  [506946, { it: 'RBF/Bi' }], // The Rainbow Fish
  [3500221, { de: 'Passauer Studien' }], // The Courage of Sarah Noble
  [1858668, { de: 'Wild Sargasso Sea. Mit Materialien' }], // Wide Sargasso Sea
  [81798, { de: 'Das magische Baumhau' }], // Pirates Past Noon
  [28681709, { es: 'Magnolia Parks' }], // Magnolia Parks: Into the Dark
  [45025627, { es: 'Percy Jackson y Los Dioses Del Olimpo' }], // Wrath of the Triple Goddess
  [20014605, { it: 'Endgame' }], // The Calling
  [86617, { es: 'Stravaganza' }], // City of Masks
  [15108244, { es: 'Raistlin' }], // Brothers in Arms
  [16318425, { de: 'Honor Harrington' }], // A Rising Thunder
  [8115875, { de: 'Geronimo Stilton (Band 42)' }], // LA Carrera Mas Loca Del Mundo
  [151087, { de: 'Tim Und Struppi' }], // Tintin Young Readers: Prisoners of the Sun
  [17081053, { fr: 'Star Wars' }], // Jedi Academy
  [5886984, { de: 'Die fabelhaften Zauberfeen - Erlebe die Magie' }], // Sophie the Sapphire Fairy
  [72352, { es: 'Goosebumps' }], // Welcome to Dead House
  [72434, { de: 'Gänsehaut' }], // Say Cheese and Die!
  [1948593, { es: 'Los cinco detectives' }], // The Mystery of the Secret Room
  [1836052, { de: 'William Carlos Williams' }], // Selected Poems
  [3800819, { fr: 'Rainer Maria Rilke' }], // Poems
  [575443, { fr: 'William Blake', es: 'William Blake' }], // Poems
  [703822, { fr: 'Rafael Alberti' }], // Poems
  [15217334, { es: 'Rudyard Kipling' }], // Departmental Ditties and Other Verses, Vol. I
  [14877434, { fr: 'Oscar Wilde' }], // The Plays of Oscar Wilde
  [265501, { es: 'Gatos Guerreiros' }], // Into the Wild
  [66253, { es: 'Junie B. Jones i el germanet mico pelut' }], // Junie B. Jones and a Little Monkey Business
  [15371140, { es: 'Reckless.Carne de pedra' }], // Reckless
  [16817512, { fr: 'Cap als mars de la llibertat' }], // Das Gold der Maori
  [5714309, { es: 'La guerre des Clans Cycle III - tome 3 Exil' }], // Outcast
  [778949, { es: 'La Prisonniere' }], // Stolen Lives: Twenty Years in a Desert Jail
  [16249171, { es: 'Fairy Tales' }], // The Complete Fairy Tales
  [20008304, { fr: "Prince's Gambit" }], // Captive Prince: Volume Two
  [20943234, { fr: "Time's Twisted Arrow" }], // Timebound
  [15078673, { fr: "Passion's Reign" }], // The Last Boleyn
  [77559, { fr: "Bulfinch's mythology" }], // The Age of Fable
  [26729907, { fr: "Isaac's Storm: A Man, a Time, and the Deadliest Hurricane in History" }], // Isaac's Storm
  [3497270, { fr: "Beautiful Boy: A Father's Journey Through His Son's Meth Addiction" }], // Beautiful Boy
  [20028229, { fr: 'Adulthood Is a Myth: A "Sarah\'s Scribbles" Collection' }], // Adulthood Is a Myth
  [5833928, { fr: "Ironside: A Modern Faery's Tale" }], // Ironside
  [5976341, { fr: "Better: A Surgeon's Notes on Performance" }], // Better
  [2984865, { fr: "Brunelleschi's Dome: How a Renaissance Genius Reinvented Architecture" }], // Brunelleschi's Dome
  [3347993, { fr: "A Cook's Tour: Global Adventures in Extreme Cuisines" }], // A Cook's Tour
  [2669666, { fr: "Merle's Door: Lessons from a Freethinking Dog" }], // Merle's Door
  [818100, { fr: "A Dog's Life: Autobiography of a Stray" }], // A Dog's Life
  [2354102, { fr: "On Becoming a Person: A Therapist's View of Psychotherapy" }], // On Becoming a Person
  [15421713, { fr: "Tom Clancy's Net Force: Breaking Point" }], // Breaking Point
  [2654553, { fr: "Why Mosquitoes Buzz in People's Ears: A West African Tale" }], // Why Mosquitoes Buzz in People's Ears
  [64369, { fr: 'Crome Yellow Annotated' }], // Crome Yellow
  [497167, { fr: "Dean Koontz's Frankenstein: Prodigal Son" }], // Prodigal Son
  [15301401, { fr: "Dean Koontz's Frankenstein: Prodigal Son Volume 1" }], // Dean Koontz's Frankenstein, Volume 1: Prodigal Son
  [83573, { es: 'Star Wars - Vol. 2 - Dark Force Rising' }], // Dark Force Rising
  [72272, { es: 'Ghost Beach - 28' }], // Goosebumps - Ghost Beach
  [72315, { es: 'A Night in Terror Tower - 25' }], // A Night in Terror Tower
  [72412, { es: 'Go Eat Worms - 20' }], // Go Eat Worms!
  [134375, { es: 'Extran o & cruel' }], // Cruel and Unusual
  [547420, { de: 'Der Dickie Hungrige Bar' }], // The Little Mouse, the Red Ripe Strawberry, and the Big Hungry Bear
  [108746, { de: 'Die Geschishte von Samuel Hagezahn, oder, Der Wickelpudding' }], // The Tale of Samuel Whiskers, or, the Roly-poly Pudding
  [37585489, { de: 'Love me in Autmn' }], // The Cinnamon Bun Book Store
  [1948590, { de: 'Geheimnis um …' }], // The Mystery of the Invisible Thief
  [21684840, { de: 'Malm,Pipeline' }], // How to Blow Up a Pipeline
  [5819891, { es: 'Pack Eragon - Eldest - Tapa Dura' }], // Eragon & Eldest
]);

/** Genres that Open Library's subjects give a book wrongly. */
export const NOT_THEIR_GENRES: ReadonlyMap<number, readonly Genre[]> = new Map<number, Genre[]>([
  [893807, ['children']], // A Simple Heart
  [19738261, ['children', 'comics']], // How to Write an Autobiographical Novel
  [38909152, ['children']], // The Norton Anthology of American Literature
  [938685, ['children']], // Leyendas de Guatemala
  [20801210, ['children']], // Disability Visibility
]);

/** Works whose cover at Open Library is an empty page or not theirs: the app draws one. */
export const NO_COVER: ReadonlySet<number> = new Set([
  24685844, 27973653, 15236170, 18946626, 37838306, 19662996, 21351323, 629344, 13009717, 27279506,
  1742390, 17334320, 510896, 1882553, 1364376, 848771, 510942, 1337108,
]);

/** Works whose item at Wikidata is about another book that no other rule finds. */
export const NOT_THEIR_FACTS: ReadonlyMap<number, string> = new Map([
  [860483, 'Life As We Knew It: "Truesight"'],
  [5714171, 'The Book of Luke: a book about Tobago'],
  [1214190, 'Relativity: "The Evolution of Physics"'],
  [1151518, 'Discourse on Method: "Rules for the Direction of the Mind"'],
  [73344, 'The Dragonriders of Pern: its second volume alone'],
]);

/** Authors where the ratings name somebody who told it again. */
export const AUTHORS: ReadonlyMap<number, readonly string[]> = new Map([
  [1515165, ['W. W. Jacobs']], // The Monkey's Paw
]);

/** Names of authors that Open Library has the wrong way round, or that nobody knows them by. */
export const NAMES: ReadonlyMap<string, string> = new Map([
  ['John Jory', 'Jory John'],
  ['Christopher A. Bohjalian', 'Chris Bohjalian'],
]);
