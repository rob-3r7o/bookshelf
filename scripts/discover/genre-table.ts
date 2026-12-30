// Which of the 21 genres a book belongs to, from the shelves its readers put it on (goodbooks); from
// Open Library's subjects: src/model/discover/subject-genres.ts. Written by hand after the most used.
// No Dart counterpart.
import { GENRES, type Genre } from '../../src/model/discover/genres.ts';
import { choose, IN_PART, type GenreResult } from '../../src/model/discover/subject-genres.ts';

/**
 * Shelves of goodbooks. One after a "/" counts only in part: novels stand there as well as books
 * of the genre. Shelves for two genres that are no help to tell them apart, such as
 * "sci-fi-fantasy", are left out.
 */
const SHELVES: Readonly<Record<Genre, string>> = {
  fantasy: `fantasy urban-fantasy high-fantasy epic-fantasy ya-fantasy young-adult-fantasy paranormal
    paranormal-romance paranormal-fantasy fantasy-paranormal supernatural vampires vampire vamps
    werewolves werewolf witches dragons fae faeries fairies shifters shapeshifters shifter demons
    angels angels-demons angels-and-demons pnr pnr-uf uf dark-fantasy sword-and-sorcery adult-fantasy
    fantasy-fiction fantasy-romance romance-paranormal fantasy-urban fiction-fantasy modern-fantasy
    historical-fantasy wizards fairy-tales fairytales fairy-tale fairytale retellings retelling
    fairytale-retellings fairy-tale-retellings arthurian ya-paranormal paranormal-ya fantasia
    children-s-fantasy forgotten-realms dragonlance fantasy-ya / magic mythology magical-realism
    magic-realism greek-mythology gods fantasía`,
  scifi: `science-fiction sci-fi scifi sf dystopian dystopia dystopias dystopian-fiction ya-dystopian
    distopia distopian dystopian-post-apocalyptic post-apocalyptic apocalyptic apocalypse
    space-opera cyberpunk steampunk hard-sci-fi military-sci-fi sciencefiction ya-sci-fi
    science-fiction-dystopian robots star-wars / futuristic future space aliens time-travel
    alternate-history speculative-fiction speculative`,
  crime: `mystery mysteries thriller thrillers crime suspense mystery-thriller mystery-suspense
    detective crime-fiction mystery-crime crime-mystery suspense-thriller murder-mystery
    crime-thriller espionage thriller-mystery thriller-suspense mystery-thrillers
    mystery-thriller-suspense mystery-suspense-thriller legal-thriller legal-thrillers
    psychological-thriller cozy-mystery cozy-mysteries cozies cozy mystery-detective
    police-procedural romantic-suspense historical-mystery action-thriller mystery-and-thriller
    detective-fiction thrillers-suspense suspense-mystery crime-thrillers thriller-crime
    mystery-fiction spy-thriller krimi / noir spy spies murder horror-thriller detectives police
    legal assassins`,
  romance: `romance contemporary-romance historical-romance paranormal-romance erotic-romance
    chick-lit chicklit chic-lit romantic-suspense adult-romance ya-romance love-story love-stories
    romance-contemporary romance-historical romance-paranormal sports-romance college-romance
    regency regency-romance fantasy-romance harlequin romance-novels romances romantic
    romantic-comedy new-adult romance-suspense western-romance / love new-adult-romance alpha-male
    alpha-males bad-boy bad-boys friends-to-lovers erotica women-s-fiction womens-fiction relationships`,
  horror: `horror zombies zombie horror-thriller scary horror-fiction horror-suspense
    horror-supernatural terror / creepy gothic ghosts ghost haunted-house gothic-horror monsters`,
  historical: `historical-fiction historical-romance historical-mystery fiction-historical
    historic-fiction historical-novels historical-novel historicals historical-fic romance-historical
    historical-fantasy ya-historical-fiction hist-fic histfic historical-fiction-romance / historical`,
  fiction: `literary-fiction contemporary-fiction general-fiction literary modern-fiction
    realistic-fiction women-s-fiction womens-fiction short-stories short-story southern-fiction
    fiction-contemporary fiction-literary magical-realism magic-realism contemporary-lit
    contemporary-literature literary-fic fiction-general adult-contemporary / contemporary literature
    book-club adult-fiction realistic novels novel lit drama general modern-lit modern-literature
    booker booker-prize man-booker pulitzer pulitzer-prize nobel nobel-prize lgbt chick-lit`,
  classics: `classics classic classic-literature modern-classics classic-fiction the-classics clàssics
    classici classic-lit classics-to-read classic-novels literature-classics classics-literature
    clásicos children-s-classics classic-children-s childrens-classics shakespeare victorian
    19th-century ancient greek-classics / 1001-books 1001 1001-books-to-read-before-you-die 1001-import
    british-literature english-literature russian-literature russian-lit french-literature
    german-literature`,
  youngadult: `young-adult ya teen young-adult-fiction ya-fiction ya-fantasy teen-fiction ya-books
    ya-lit young-adult-fantasy youngadult ya-contemporary ya-romance ya-paranormal ya-dystopian
    contemporary-ya ya-literature ya-novels ya-sci-fi teens teen-lit young-adult-lit
    young-adult-romance young-adult-literature ya-paranormal-romance / youth children-young-adult
    children-ya high-school coming-of-age middle-grade-ya`,
  children: `childrens children children-s children-s-books kids childrens-books kids-books
    picture-books picture-book middle-grade juvenile children-s-literature children-s-lit
    childrens-lit childrens-literature juvenile-fiction children-s-fiction childrens-fiction kid-lit
    kidlit kids-lit newbery caldecott storytime early-readers chapter-books easy-readers board-books
    preschool children-books picturebooks kid-books kids-fiction middle-grades mg middle-grade-fiction
    childrens-picture-books children-s-picture-books kid children-s-classics newbery-medal newberry
    caldecott-medal dr-seuss / elementary childhood childhood-books middle-school
    childhood-favorites my-childhood childhood-reads`,
  comics: `graphic-novels comics manga graphic-novel comics-graphic-novels comic graphic
    graphic-novels-comics cómics mangá mangas comic-books comics-and-graphic-novels
    graphic-novels-and-comics comix comics-manga manga-anime shojo shoujo shonen shounen graphicnovels
    dc-comics marvel cómic còmics graphic-novels-manga manga-graphic-novels comic-strips dc batman
    comics-and-manga bd graphic-novel-comic vertigo / superheroes superhero`,
  poetry: `poetry plays play theatre theater poems poesia poesía poetry-plays plays-poetry poetry-drama
    drama-plays scripts poetry-and-plays shakespeare poetry-and-drama plays-scripts verse`,
  humour: `humor funny humour comedy humorous satire hilarious humor-comedy comedy-humor
    laugh-out-loud humor-satire funny-books humour-comedy romantic-comedy parody comic-fantasy`,
  biography: `memoir biography memoirs autobiography biography-memoir biographies memoir-biography bio
    biography-autobiography biographical bio-memoir biographies-memoirs autobiography-memoir
    autobiographies auto-biography biographies-and-memoirs memoirs-biographies memoir-autobiography
    biography-and-memoir memoir-bio bios autobiographical memoirs-and-biographies
    biography-memoirs memoirs-autobiographies autobiography-biography biografia letters diary`,
  history: `history american-history world-history military-history history-nonfiction ancient-history
    us-history non-fiction-history nonfiction-history historical-non-fiction historical-nonfiction
    history-politics european-history history-non-fiction british-history presidents / civil-war wwii
    world-war-ii ww2 war military holocaust`,
  science: `science popular-science physics biology nature evolution astronomy neuroscience mathematics
    math maths natural-history science-nature pop-science cosmology science-and-nature
    science-technology computer-science programming genetics math-science / technology tech medicine
    medical environment animals ecology`,
  mind: `psychology self-help self-improvement personal-development personal-growth self-development
    selfhelp productivity parenting happiness motivational motivation psych habits mind
    self-help-personal-development personal self-growth child-development / inspirational creativity
    relationships mental-health inspiration spirituality marriage`,
  business: `business economics finance leadership management personal-finance entrepreneurship marketing
    money investing economy business-books business-economics startup startups entrepreneur
    business-leadership finances career design-thinking strategy / work`,
  society: `politics sociology political-science social-science current-events true-crime anthropology
    journalism social-justice cultural-studies essays social-issues law government social-sciences
    current-affairs activism politics-history feminism feminist women-s-studies / political race
    culture education crime-non-fiction social-commentary gender african-american`,
  philosophy: `philosophy religion christian spirituality theology faith christianity christian-living
    atheism buddhism islam judaism bible zen new-age church christian-non-fiction eastern-philosophy
    devotional metaphysics religion-spirituality christian-nonfiction apologetics catholic prayer
    philosophical religion-philosophy spiritual-growth / spiritual religious philosophy-religion lds
    god`,
  leisure: `cooking cookbooks cookbook food fitness diet nutrition gardening crafts design photography
    knitting food-writing cook-books baking foodie art-books home coffee-table coffee-table-books
    cookery food-and-drink food-cooking graphic-design cooking-food exercise yoga
    crafting decorating games sport baseball football running language how-to culinary / travel art music
    sports health writing reference fashion movies film architecture foodie travel-writing wellness`,
};
const FICTION_SHELVES = `fiction novels novel adult-fiction general-fiction literary-fiction fantasy romance
  mystery thriller science-fiction sci-fi historical-fiction young-adult-fiction contemporary-fiction
  short-stories chick-lit horror paranormal crime-fiction ya-fiction realistic-fiction modern-fiction
  juvenile-fiction christian-fiction fiction-to-read teen-fiction manga dystopian picture-books`;
const FACT_SHELVES = `non-fiction nonfiction adult-non-fiction non-fic adult-nonfiction nonfic memoir biography
  memoirs autobiography self-help non-fiction-to-read biography-memoir biographies business
  popular-science philosophy psychology essays true-crime general-non-fiction cookbooks
  self-improvement personal-development general-nonfiction`;

/** Shelves of erotica: no book that is mostly on these gets into the catalogue. */
const EROTIC_SHELVES = `erotica erotic erotic-romance bdsm erótica smut erotica-romance romance-erotica
  adult-erotica menage erotic-fiction dark-erotica bdsm-erotica d-s kinky erotica-bdsm dirty`;

const words = (list: string) => list.split(/\s+/).filter((name) => name !== '');

const SHELF_MEANS = new Map<string, [Genre, number][]>();
for (const genre of GENRES) {
  const [whole = '', part = ''] = SHELVES[genre].split('/');
  for (const [list, weight] of [
    [whole, 1],
    [part, IN_PART],
  ] as const)
    for (const name of words(list)) {
      const means = SHELF_MEANS.get(name) ?? [];
      means.push([genre, weight]);
      SHELF_MEANS.set(name, means);
    }
}
const FICTION_SHELF = new Set(words(FICTION_SHELVES));
const FACT_SHELF = new Set(words(FACT_SHELVES));
const EROTIC_SHELF = new Set(words(EROTIC_SHELVES));

/** The genres of a book of goodbooks. */
export function genresOfShelves(shelves: ReadonlyMap<string, number>): GenreResult {
  const scores = new Map<Genre, number>();
  let [stories, facts] = [0, 0];
  for (const [name, count] of shelves) {
    for (const [genre, weight] of SHELF_MEANS.get(name) ?? [])
      scores.set(genre, (scores.get(genre) ?? 0) + count * weight);
    if (FICTION_SHELF.has(name)) stories += count;
    if (FACT_SHELF.has(name)) facts += count;
  }
  const fiction = stories + facts === 0 ? null : stories > facts;
  return { mask: choose(scores, fiction), fiction };
}

/** How much of what readers say about a book's genre is that it is erotic: 0 to 1. */
export function eroticShare(shelves: ReadonlyMap<string, number>): number {
  let [erotic, all] = [0, 0];
  for (const [name, count] of shelves) {
    if (EROTIC_SHELF.has(name)) erotic += count;
    if (EROTIC_SHELF.has(name) || SHELF_MEANS.has(name)) all += count;
  }
  return all === 0 ? 0 : erotic / all;
}
