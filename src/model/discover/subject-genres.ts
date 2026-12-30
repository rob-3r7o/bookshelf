// Which of the 21 genres a work of Open Library belongs to, from its subjects: for the catalogue of
// Discover (scripts/discover) and for the form of a new book. Written by hand after the most used
// ones. No Dart counterpart.
import { GENRES, genreMask, type Genre } from './genres.ts';
import { plainText } from './text-key.ts';

/** What says a genre less surely counts so much. */
export const IN_PART = 0.35;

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

/** The strongest of them that fit together, as a mask. */
export function choose(scores: ReadonlyMap<Genre, number>, fiction: boolean | null): number {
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

const MOST_KEPT = 200_000;
/** Of the catalogue's subjects many are the same. */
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
    if (subjectMeans.size < MOST_KEPT) subjectMeans.set(plain, means);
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
