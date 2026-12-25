// Which of the 21 genres a book belongs to: from the shelves its readers put it on (goodbooks), or
// from Open Library's subjects. Written by hand after the most used names of both.
// No Dart counterpart.
import { GENRES, genreMask, type Genre } from '../../src/model/discover/genres.ts';
import { plainText } from '../../src/model/discover/text-key.ts';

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
/** Counts of a shelf that stands behind the "/". */
const IN_PART = 0.35;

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

/** What invented stories are, and what books about the world are. The others can be either. */
const STORIES: readonly Genre[] = [
  'fantasy',
  'scifi',
  'crime',
  'romance',
  'horror',
  'historical',
  'fiction',
];
const FACTS: readonly Genre[] = [
  'biography',
  'history',
  'science',
  'mind',
  'business',
  'society',
  'philosophy',
  'leisure',
];

/** A genre is one of the book's when it has at least this share of what the strongest has. */
const SHARE: Partial<Record<Genre, number>> = {
  // On the shelves of most novels.
  fiction: 0.45,
  // Half of all readers call a book that their school has read a classic.
  classics: 0.3,
  youngadult: 0.3,
  children: 0.35,
  humour: 0.2,
  comics: 0.35,
  poetry: 0.4,
  horror: 0.25,
  historical: 0.25,
  philosophy: 0.25,
};
const SHARE_ELSE = 0.22;
/** At most so many genres a book: the strongest. */
const MOST_GENRES = 4;

export interface GenreResult {
  mask: number;
  /** Null when nothing says whether it is invented. */
  fiction: boolean | null;
}

function choose(scores: ReadonlyMap<Genre, number>, fiction: boolean | null): number {
  const wrong = fiction === null ? [] : fiction ? FACTS : STORIES;
  const fitting = [...scores]
    .filter(([genre, score]) => score > 0 && !wrong.includes(genre))
    .sort(([, a], [, b]) => b - a);
  const most = fitting[0]?.[1] ?? 0;
  return genreMask(
    fitting
      .filter(([genre, score]) => score >= most * (SHARE[genre] ?? SHARE_ELSE))
      .slice(0, MOST_GENRES)
      .map(([genre]) => genre),
  );
}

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

/**
 * Open Library's subjects come from many libraries: headings ("Detective and mystery stories"), the
 * book trade's ("FICTION / Romance / Regency"), and readers' own. Patterns for them as `plainText`
 * writes them; those after "part" say it less surely.
 */
const SUBJECTS: Readonly<Record<Genre, { sure: RegExp; part?: RegExp }>> = {
  fantasy: {
    sure: /\b(?:fantasy|fantasia|fantasie|fantastic fiction|novela fantastica|fiction fantastica|fantastique|paranormal|romantasy|vampires?|vampiros|werewolves|wizards|witches|dragons|fairies|elves|shapeshifting|imaginary places|supernatural fiction|occult fiction|magic fiction|fairy tales|discworld|middle earth|high fantasy|magicians fiction)\b/,
    part: /\b(?:magic|magia|magie|supernatural|imaginary wars and battles|quests expeditions|mythology|greek mythology|demonology|angels|kings queens rulers etc fiction|princesses fiction|ghosts|monsters)\b/,
  },
  scifi: {
    sure: /\b(?:science fiction|sci fi|scifi|ciencia ficcion|fantascienza|dystopias?|dystopian|dystopies|life on other planets|extraterrestrial beings|space colonies|space warfare|interplanetary voyages|human alien encounters|interstellar travel|space opera|cyberpunk|steampunk|hugo award|nebula award|science fictie|end of the world fiction|star wars|star trek)\b/,
    part: /\b(?:space ships|time travel|robots|genetic engineering|post apocalyptic|end of the world|artificial intelligence fiction|virtual reality|survival fiction|totalitarianism)\b/,
  },
  crime: {
    sure: /\b(?:thrillers?|mystery|mysteries|suspense|detectives?|crime fiction|fiction crime|crime stories|police procedural|private investigators|women sleuths|murder fiction|serial murders?|serial murderers|spy stories|espionage|fiction legal|legal stories|kriminalroman|krimi|romans policiers|novela policiaca|misterio|gialli|giallo|noir fiction|whodunits?|cozy)\b/,
    part: /\b(?:murder|homicide|police|policewomen|criminal investigation|investigation|crimes against|kidnapping|missing persons|spies|intelligence officers|terrorism fiction|assassins|organized crime fiction|forensic|crime|criminals fiction|criminals)\b/,
  },
  romance: {
    sure: /\b(?:romance|love stories|romantic|histoires d amour|cuentos de amor|historias de amor|novela rosa|chick lit|regency fiction|liebesroman|romantasy|bodice ripper)\b/,
    part: /\b(?:man woman relationships?|dating social customs|love fiction|weddings|courtship|fiction erotica|friends to lovers|enemies to lovers|alpha male|dual pov)\b/,
  },
  horror: {
    sure: /\b(?:horror|zombies|ghost stories|haunted houses|cuentos de terror|terror tales|goosebumps|fazbear)\b/,
    part: /\b(?:occult|demoniac possession|gothic fiction|monsters fiction)\b/,
  },
  historical: {
    sure: /\b(?:fiction historical|historical fiction|romance historical|historical romance|historical novels?|novela historica|roman historique|romans historiques|historischer roman|romanzo storico|mystery detective historical|christian historical|fantasy historical|fiction war military|fiction sagas|fiction westerns|western stories)\b/,
    part: /\b(?:historical|biographical fiction|fiction biographical|world war \d+ \d+ fiction|history fiction|history \d.* fiction|jews fiction|slaves fiction|frontier and pioneer life fiction|knights and knighthood fiction|great britain fiction)\b/,
  },
  fiction: {
    sure: /\b(?:family life general|fiction family life|domestic fiction|short stories|literary fiction|fiction literary|psychological fiction|fiction psychological|fiction coming of age|fiction women|contemporary women|booker prize|pulitzer prize fiction|national book award|nobel prize|magic realism|magical realism|roman familial|novela psicologica|lgbtq novels|fiction political|fiction urban|fiction cultural heritage|bildungsromans?|bildungsroman)\b/,
    part: /\b(?:fiction general|general fiction|\w+ fiction fictional works by one author|contemporary$|literary|narrativa|friendship fiction|mothers and daughters fiction|marriage fiction|families fiction|death fiction|fiction classics)\b/,
  },
  classics: {
    sure: /\b(?:classic literature|classics|fiction classics|classic|open syllabus project|great books of the western world|literary criticism|criticism and interpretation|history and criticism|classical literature|clasicos|klassiker)\b/,
    part: /\b(?:translations into english|readers|adaptations|fictional works by one author|dramatic works by one author|early works to 1\d00|english language readers|study guides|manuscripts)\b/,
  },
  youngadult: {
    sure: /\b(?:young adult|young adults|ya|teen fiction|teen|jugendbuch|juvenile fiction (?:love romance|dystopian|social issues|action adventure survival)|high school students fiction|teenagers fiction|teenage girls fiction)\b/,
    part: /\b(?:high schools?|teenage girls|teenage boys|teenagers|dating social customs|coming of age|adolescence|social themes|high school students|boarding schools)\b/,
  },
  children: {
    sure: /\b(?:childrens (?:stories|books|poetry|literature|plays)|picture books?|board books|toy and movable books|stories in rhyme|newbery|caldecott|juvenile literature|beginning reader|readers beginner|children grades|children kindergarten|children preschool|baby preschool|pictorial works juvenile|early reader|easy reader|kinderbuch|animals juvenile fiction|libros infantiles|kinderbucher|letteratura per ragazzi)\b/,
    part: /\b(?:animals fiction|mice fiction|bears fiction|reading level grade [1-5]|humorous stories|folklore|siblings fiction|elementary schools)\b/,
  },
  comics: {
    sure: /\b(?:comic books? strips?|graphic novels?|comics|cartoons and comics|bandes dessinees|manga|mangas|comic strips|superheroes|munequitos|novela grafica|fumetti|webcomics?|shonen|shojo|seinen)\b/,
  },
  poetry: {
    sure: /\b(?:poetry|poems|american poetry|english poetry|poesia|poesie|gedichte|lyrik|drama dramatic works|english drama|american drama|plays|theater programs|tragedies|tragedy|dramatic works by one author|stage history|haiku|sonnets)\b/,
    part: /\b(?:drama|theater|theatre|teatro|shakespeare|comedies)\b/,
  },
  humour: {
    sure: /\b(?:humor|humour|humorous|satire|wit and humor|comedies|comedy|humoristiques?|jokes|parodies)\b/,
    part: /\b(?:comedians|humorous stories|funny)\b/,
  },
  biography: {
    sure: /\b(?:biograph(?:y|ies|ie|ia)|biografia|autobiograph(?:y|ies)|biography autobiography|personal memoirs?|memoirs?|personal narratives|diaries personal|biografi|correspondence)\b/,
    part: /\b(?:childhood and youth|friends and associates|homes and haunts|authors american|presidents)\b/,
  },
  history: {
    sure: /\b(?:history|histoire|geschichte|historia|storia|military campaigns|campaigns|holocaust jewish|world history|military history|civilization ancient|history general|ancient civilization|social history)\b/,
    part: /\b(?:world war \d+ \d+|politics and government|civilization|antiquities|presidents|social life and customs|economic history|cold war|slavery|race relations)\b/,
  },
  science: {
    sure: /\b(?:science|sciences|physics|evolution|cosmology|astronomy|biology|natural history|quantum theory|mathematics|neurosciences?|genetics|ecology|nature|chemistry|popular science|geology|zoology|botany|oceanography|biological evolution|human evolution|relativity physics|climatic changes|climate change|computer science)\b/,
    part: /\b(?:technology|medicine|medical|brain|computers|engineering|animal behavior|animals|environment|artificial intelligence|computer programming|software|physiology|human biology)\b/,
  },
  mind: {
    sure: /\b(?:psychology|psychologie|psicologia|self actualization|self help|self improvement|personal growth|self realization|success|happiness|habit|habits|motivation|mindfulness|self esteem|conduct of life|child rearing|parenting|interpersonal relations|mental health|stress psychology|emotions|behavior modification|time management|creative ability|psychotherapy|self confidence|self care|autoayuda|crecimiento personal|developpement personnel|influence psychology|persuasion psychology|psychoanalysis|personality)\b/,
    part: /\b(?:psychological aspects|meditation|leadership|communication|thought and thinking|decision making|marriage|parent and child|body mind spirit|achievement|attitude psychology)\b/,
  },
  business: {
    sure: /\b(?:business|economics|finance|management|entrepreneurship|marketing|investments?|leadership|success in business|industrial management|personal finance|finance personal|stocks|wealth|selling|new business enterprises|commerce|negotiation|money|economia|economie|wirtschaft|speculation|real estate|accounting)\b/,
    part: /\b(?:economic (?:conditions|history|aspects|policy)|organizational change|work|rich people|technological innovations|strategic planning)\b/,
  },
  society: {
    sure: /\b(?:political science|sociology|social sciences?|politics|feminism|feminist theory|true crime|social aspects|race relations|racism|social conditions|essays|current events|journalism|anthropology|social problems|human rights|civil rights|public policy|popular culture|womens studies|capitalism|democracy|education|law|culture|equality|international relations)\b/,
    part: /\b(?:politics and government|economic conditions|foreign relations|social history|women|sex role|mass media|immigrants|poverty|social classes|american essays|case studies)\b/,
  },
  philosophy: {
    sure: /\b(?:philosophy|philosophie|filosofia|religion|christianity|christian life|spiritual life|spirituality|god|bible|theology|buddhism|islam|judaism|ethics|religious life|faith|prayer|existentialism|stoics|stoicism|taoism|hinduism|zen|sermons|christian biography|catholic church|new age movement|apologetics|mysticism|occultism|tarot|astrology|religious aspects|spiritualism|yoga philosophy|atheism|hermetism|parapsychology)\b/,
    part: /\b(?:meditation|metaphysics|consciousness|soul|conduct of life|meditations|future life|body mind spirit|magic|witchcraft|devotional)\b/,
  },
  leisure: {
    sure: /\b(?:cooking|cookery|cookbooks?|recipes|food|travel|description and travel|guidebooks|art|photography|music|sports?|health|physical fitness|exercise|nutrition|diet|gardening|handicraft|crocheting|knitting|sewing|drawing|painting|design|architecture|games|chess|fashion|motion pictures|home economics|interior decoration|puzzles|yoga|baking|house plants|weight loss|football|soccer|basketball|baseball|authorship|language and languages|calligraphy|rock music|musicians|origami|tattooing|hiking)\b/,
    part: /\b(?:technique|handbooks manuals|artists|health and hygiene|food habits|reference|dogs|voyages and travels|journeys|aesthetics|language arts|creative writing|medicine popular|weddings planning)\b/,
  },
};

/** Said of books for children and for teenagers alike: their length tells them apart. */
const FOR_THE_YOUNG =
  /\b(?:juvenile (?:fiction|works|literature|audience|nonfiction)|childrens fiction|ficcion juvenil|novela juvenil|pour la jeunesse|child and youth fiction|schools fiction|magic fiction|orphans fiction)\b/;
const LONG_FOR_CHILDREN = 240;

/** Not about what a book is: prizes and lists, the language, how it is printed. */
const SAYS_NOTHING =
  /^(?:nyt |new york times|open library|long now|accessible book|protected daisy|in library|large type|large print|reading level|lexile|collectionid|overdrive|internet archive|general$|fiction$|nonfiction$|non fiction$|literature$|spanish language materials|american literature$|english literature$|staff picks|serie|series )/;

const SUBJECT_STORY =
  /\b(?:fiction|ficcion|novels?|novela|romans?|short stories|fairy tales|stories|tales|love stories|fantasy|romance|thrillers?|graphic novels?|comics|suspense|dystopias?|romantasy)\b/;
const SUBJECT_FACTS =
  /\b(?:non ?fiction|biograph(?:y|ies)|biografia|autobiograph(?:y|ies)|psychology|self (?:help|actualization|improvement)|business|economics|philosophy|religion|christian life|political science|social aspects|psychological aspects|history and criticism|handbooks manuals|textbooks|cooking|cookery|popular works|case studies|management|finance|science|politics and government|memoirs?|study and teaching|health|success|conduct of life|spiritual life|personal narratives|social conditions|technique|guidebooks|research|mathematics|physics|problems exercises|dictionaries|grammar|law|medicine|essays|juvenile literature|travel|leadership|art|music)\b/;

const subjectMeans = new Map<string, { genres: [Genre, number][]; story: number; facts: number }>();

function meaningOfSubject(plain: string) {
  let means = subjectMeans.get(plain);
  if (means === undefined) {
    const story = SUBJECT_STORY.test(plain) && !/\bnon ?fiction\b/.test(plain);
    // "Friendship, fiction" is about a novel: what stands before does not make it psychology.
    means = {
      genres: GENRES.flatMap((genre): [Genre, number][] => {
        if (story && FACTS.includes(genre)) return [];
        const { sure, part } = SUBJECTS[genre];
        return sure.test(plain) ? [[genre, 1]] : part?.test(plain) ? [[genre, IN_PART]] : [];
      }),
      story: story ? 1 : 0,
      facts: !story && SUBJECT_FACTS.test(plain) ? 1 : 0,
    };
    subjectMeans.set(plain, means);
  }
  return means;
}

/** The genres of a work of Open Library. `pages`: 0 when unknown. */
export function genresOfSubjects(subjects: readonly string[], pages: number): GenreResult {
  const scores = new Map<Genre, number>();
  const add = (genre: Genre, weight: number) =>
    scores.set(genre, (scores.get(genre) ?? 0) + weight);
  let [stories, facts, young] = [0, 0, 0];
  for (const plain of new Set(subjects.map(plainText))) {
    if (plain === 'fiction') stories += 2;
    if (/^non ?fiction$/.test(plain)) facts += 2;
    if (FOR_THE_YOUNG.test(plain)) young++;
    if (SAYS_NOTHING.test(plain)) continue;
    const { genres, story, facts: real } = meaningOfSubject(plain);
    for (const [genre, weight] of genres) add(genre, weight);
    stories += story;
    facts += real;
  }
  // Two such headings are enough: every library has its own name for it.
  if (young > 0)
    add(pages > LONG_FOR_CHILDREN ? 'youngadult' : 'children', 1 + Math.min(3, young) * 0.7);
  const fiction = stories + facts === 0 ? null : stories >= facts * 0.6;
  const mask = choose(scores, fiction);
  // A novel that nothing more is known about.
  return { mask: mask === 0 && fiction === true ? genreMask(['fiction']) : mask, fiction };
}

export { plainText };
