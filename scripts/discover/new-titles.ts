// Titles that only one source has are not shown on the day they turn up: anybody can change a label
// of Wikidata or an edition of Open Library, and mostly somebody else sets it right within weeks.
// The next catalogue shows them, if the source still says the same. No Dart counterpart.
import {
  TITLE_LANGUAGES,
  type Catalogue,
  type TitleLanguage,
} from '../../src/model/discover/catalogue.ts';
import { titleKey } from '../../src/model/discover/text-key.ts';

export interface Waiting {
  title: string;
  /** The day of the first run that saw it, `YYYY-MM-DD`. */
  since: string;
}

/** By work and language, "45883 it"; "45883 en" for the title itself. */
export type WaitingTitles = Map<string, Waiting>;

const WAIT_DAYS = 25;
const hasWaited = ({ since }: Waiting, today: string): boolean =>
  Date.parse(today) - Date.parse(since) >= WAIT_DAYS * 86_400_000;

/** The works whose sources have to be asked again: what is remembered may be months old. */
export const worksToConfirm = (waiting: WaitingTitles, today: string): Set<number> =>
  new Set(
    [...waiting].flatMap(([key, one]) => (hasWaited(one, today) ? [Number.parseInt(key)] : [])),
  );

export interface NewTitlesOptions {
  /** The last catalogue; without one everything is shown. */
  before: Catalogue | null;
  waiting: WaitingTitles;
  today: string;
  /** Works that a source did not answer about in this run. */
  unanswered: ReadonlySet<number>;
}

export class NewTitles {
  private readonly shown: Map<string, string> | null;
  private readonly held: WaitingTitles = new Map();
  private readonly passed = new Map<string, string>();
  private readonly options: NewTitlesOptions;

  constructor(options: NewTitlesOptions) {
    this.options = options;
    const { before } = options;
    this.shown =
      before &&
      new Map(
        before.work.flatMap((work, at) => [
          [`${work} en`, before.title[at]!] as const,
          ...TITLE_LANGUAGES.flatMap((language) => {
            const title = before.titles[language]?.[at];
            return title === undefined ? [] : [[`${work} ${language}`, title] as const];
          }),
        ]),
      );
  }

  /**
   * What is shown of a title that the sources have now: the title itself when it is `sure`, was there
   * before or has waited, else the one of the last catalogue, if that had one.
   */
  choose(
    work: number,
    language: TitleLanguage | 'en',
    title: string,
    sure: boolean,
  ): string | undefined {
    const key = `${work} ${language}`;
    const old = this.shown?.get(key);
    if (this.shown === null || sure || (old !== undefined && titleKey(old) === titleKey(title)))
      return title;
    const { waiting, today, unanswered } = this.options;
    const known = waiting.get(key);
    const same = known !== undefined && known.title === title;
    if (same && hasWaited(known, today) && !unanswered.has(work)) {
      this.passed.set(key, title);
      return title;
    }
    this.held.set(key, same ? known : { title, since: today });
    return old;
  }

  /** Whether the last catalogue has the work. */
  had = (work: number): boolean => this.shown?.has(`${work} en`) ?? false;

  /** What waits from now on, and what is shown for the first time, of the books of the new catalogue. */
  result(works: ReadonlySet<number>): { waiting: WaitingTitles; letIn: Map<string, string> } {
    const ofThese = <T>(map: ReadonlyMap<string, T>) =>
      new Map([...map].filter(([key]) => works.has(Number.parseInt(key))));
    return { waiting: ofThese(this.held), letIn: ofThese(this.passed) };
  }
}
