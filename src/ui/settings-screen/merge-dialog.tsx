// The preview of a merge (plans/sync/merge.md): what the library would get, which books the reader
// has to tell apart, and whose reading goals count. Nothing is written before "Merge". Bookshelf
// only: Openreads knows only the restore. Also the preview when a library meets the one online
// (sync-joining.tsx), with other words.
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Stack,
  Typography,
} from '@mui/material';
import { createContext, useContext, useId, useMemo, useState, type ReactNode } from 'react';
import type { PreparedMerge } from '../../core/helpers/backup/backup-merge';
import { answer, answerAll, type Question } from '../../core/helpers/merge/match-books';
import { isKnown, type MergedField } from '../../core/helpers/merge/merge-book';
import {
  planMerge,
  type MergeChoices,
  type MergePlan,
} from '../../core/helpers/merge/merge-library';
import { formatDate } from '../../core/i18n/dates';
import { t, type StringKey } from '../../core/i18n/en';
import { tm } from '../../core/i18n/merge';
import { bookFormatToBookType } from '../../core/constants/enums/book-format';
import type { MergeRequest } from '../../logic/library-job-store';
import type { Book } from '../../model/book';
import { fieldName, FORMAT_TEXT, STATUS_TEXT } from '../common/field-text';
import { formatRating } from '../common/rating-text';
import { isolate } from '../common/rtl';
import { useOpenEditor } from '../common/use-open-editor';
import { Announcer } from './announcer';
import { JobProgress, Lines } from './backup-result';
import { goalText, nameOf } from './merge-text';
import { useShowMore } from './use-show-more';

/** The letters of a note that are shown to tell two copies apart. */
const EXCERPT = 60;

/** What names the other library: a backup, or the one online. */
export interface MergeWords {
  title: string;
  nothing: string;
  newTrashed: (count: number) => string;
  twoVersions: (count: number) => string;
  inTrash: (count: number) => string;
  goalsTheirs: (goals: string) => string;
  questionsHow: string;
  inOther: (details: string) => string;
}
const backupWords = (): MergeWords => ({
  title: tm('bookshelf_merge_title'),
  nothing: tm('bookshelf_merge_nothing'),
  newTrashed: (count) => tm('bookshelf_merge_new_trashed', [count]),
  twoVersions: (count) => tm('bookshelf_merge_two_versions', [count]),
  inTrash: (count) => tm('bookshelf_merge_in_trash', [count]),
  goalsTheirs: (goals) => tm('bookshelf_merge_goals_theirs', [goals]),
  questionsHow: tm('bookshelf_merge_questions_how'),
  inOther: (details) => tm('bookshelf_merge_in_backup', [details]),
});
const Words = createContext<MergeWords | null>(null);
const useWords = () => useContext(Words) ?? backupWords();

interface Props {
  open: boolean;
  words?: MergeWords;
  /** More that will happen, below what the books get. */
  more?: ReactNode;
  /** There is something to agree to even when no book changes. */
  always?: boolean;
  /** Null while the backup is being read. */
  request: MergeRequest | null;
  onChoose: (choices: MergeChoices) => void;
  /** What becomes of the safety copy, when that needs saying. */
  note: string | null;
  /** The confirming button's text. */
  action: string;
  /** A job that is running: the merge waits for it. */
  blocked: StringKey | null;
  onCancel: () => void;
  onConfirm: (request: MergeRequest) => void;
  /** The dialog is gone: what it showed can be let go. */
  onClosed: () => void;
}

export function MergeDialog({
  open,
  words = backupWords(),
  request,
  onCancel,
  onClosed,
  ...rest
}: Props) {
  useOpenEditor(open);
  const titleId = useId();
  return (
    <Words.Provider value={words}>
      <Dialog
        open={open}
        onClose={onCancel}
        aria-labelledby={titleId}
        slotProps={{ transition: { onExited: onClosed } }}
        fullWidth
        maxWidth="sm"
        data-testid="merge-dialog"
      >
        <DialogTitle id={titleId}>{words.title}</DialogTitle>
        {request ? (
          <Preview request={request} onCancel={onCancel} {...rest} />
        ) : (
          <>
            <DialogContent role="status">
              <JobProgress label="bookshelf_reading_file" />
            </DialogContent>
            <DialogActions>
              <Button autoFocus onClick={onCancel}>
                {t('cancel')}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Words.Provider>
  );
}

function usePlan(
  { matches, goals, coverDiffers }: PreparedMerge,
  choices: MergeChoices,
): MergePlan {
  // The date only goes into new books, and is taken again when they are written.
  return useMemo(
    () => planMerge(matches, choices, goals, 0, coverDiffers),
    [matches, goals, coverDiffers, choices],
  );
}

function Preview({
  request,
  onChoose,
  note,
  action,
  blocked,
  onCancel,
  onConfirm,
  more,
  always = false,
}: Omit<Props, 'open' | 'words' | 'request' | 'onClosed'> & { request: MergeRequest }) {
  const { prepared, choices } = request;
  const words = useWords();
  const plan = usePlan(prepared, choices);
  const [freed, setFreed] = useState<Book | null>(null);
  const { questions } = prepared.matches;
  const twoVersions = plan.changed.filter((change) => change.twoVersions.length > 0);
  const gained = plan.changed.filter((change) => change.gained.length > 0);
  const trashed = plan.added.filter(({ book }) => book.deleted).length;
  // Not what is empty now: an answer can change that.
  const nothing =
    !always && plan.empty && questions.length === 0 && plan.goals.different.length === 0;

  return (
    <>
      <DialogContent sx={{ overflowWrap: 'anywhere' }}>
        {prepared.name !== '' && <DialogContentText>{prepared.name}</DialogContentText>}
        {nothing && plan.otherCovers.length + plan.inTrash.length > 0 ? (
          <Stack spacing={2} sx={{ mt: 2 }}>
            <Part title={tm('bookshelf_merge_equal', [plan.equal.length])} />
            <OtherCovers plan={plan} />
            <InTrash plan={plan} />
          </Stack>
        ) : nothing ? (
          <DialogContentText sx={{ mt: 1, fontWeight: 'bold' }}>{words.nothing}</DialogContentText>
        ) : (
          <Stack spacing={2} sx={{ mt: 2 }}>
            {plan.empty && questions.length === 0 && <Part title={words.nothing} />}
            <Part
              title={tm('bookshelf_merge_new', [plan.added.length])}
              note={trashed > 0 ? words.newTrashed(trashed) : null}
              lines={plan.added.map(({ book }) => nameOf(book))}
            />
            <Part
              title={tm('bookshelf_merge_gained', [gained.length])}
              lines={gained.map((change) => withFields(change.book, change.gained))}
            />
            {twoVersions.length > 0 && (
              <Part
                title={words.twoVersions(twoVersions.length)}
                note={tm('bookshelf_merge_two_versions_how')}
                lines={twoVersions.map((change) => withFields(change.book, change.twoVersions))}
              />
            )}
            <Part title={tm('bookshelf_merge_equal', [plan.equal.length])} />
            <OtherCovers plan={plan} />
            <InTrash plan={plan} />
            {more}
            <Goals plan={plan} choices={choices} onChoose={onChoose} />
            {questions.length > 0 && (
              <Questions
                prepared={prepared}
                choices={choices}
                onChoose={(answers, separated) => {
                  setFreed(separated);
                  onChoose({ ...choices, answers });
                }}
              />
            )}
            <div>
              <DialogContentText>{tm('bookshelf_merge_settings_stay')}</DialogContentText>
              <DialogContentText sx={note === null ? undefined : { fontWeight: 'bold' }}>
                {note ?? tm('bookshelf_merge_copy')}
              </DialogContentText>
            </div>
          </Stack>
        )}
        <Announcer message={freed ? tm('bookshelf_merge_freed', [nameOf(freed)]) : ''} />
        {blocked && !nothing && (
          <DialogContentText role="status" sx={{ mt: 1 }}>
            {t(blocked)}
          </DialogContentText>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button autoFocus onClick={onCancel}>
          {t(nothing ? 'bookshelf_close' : 'cancel')}
        </Button>
        {!nothing && (
          <Button
            disabled={blocked !== null || (plan.empty && !always)}
            onClick={() => onConfirm(request)}
          >
            {action}
          </Button>
        )}
      </DialogActions>
    </>
  );
}

const withFields = (book: Book, fields: readonly MergedField[]) =>
  `${nameOf(book)} (${fields.map(fieldName).join(', ')})`;

/** A heading, and the books it is about. */
export function Part({
  title,
  note,
  lines,
}: {
  title: string;
  note?: string | null;
  lines?: string[];
}) {
  return (
    <div>
      <Typography component="h3" sx={{ fontWeight: 'bold' }}>
        {title}
      </Typography>
      {note && <DialogContentText variant="body2">{note}</DialogContentText>}
      {lines && lines.length > 0 && (
        <Lines>
          <DialogContentText
            variant="body2"
            // One book to a line, each in its own direction.
            sx={{ whiteSpace: 'pre-line', unicodeBidi: 'plaintext' }}
          >
            {lines.join('\n')}
          </DialogContentText>
        </Lines>
      )}
    </div>
  );
}

function OtherCovers({ plan: { otherCovers } }: { plan: MergePlan }) {
  if (otherCovers.length === 0) return null;
  return (
    <Part
      title={tm('bookshelf_merge_other_covers', [otherCovers.length])}
      lines={otherCovers.map(nameOf)}
    />
  );
}

function InTrash({ plan: { inTrash } }: { plan: MergePlan }) {
  const words = useWords();
  if (inTrash.length === 0) return null;
  return <Part title={words.inTrash(inTrash.length)} lines={inTrash.map(nameOf)} />;
}

function Goals({
  plan: { goals },
  choices,
  onChoose,
}: {
  plan: MergePlan;
  choices: MergeChoices;
  onChoose: (choices: MergeChoices) => void;
}) {
  const { different, gained } = goals;
  const words = useWords();
  return (
    <>
      {gained.length > 0 && (
        <Part title={tm('bookshelf_merge_goals_added', [[...gained].sort().join(', ')])} />
      )}
      {different.length > 0 && (
        <Choice
          label={tm('bookshelf_merge_goals_question')}
          value={choices.goals}
          onChange={(value) =>
            onChoose({ ...choices, goals: value === 'mine' ? 'mine' : 'theirs' })
          }
          options={[
            [
              'mine',
              tm('bookshelf_merge_goals_mine', [different.map((d) => goalText(d.mine)).join(', ')]),
            ],
            ['theirs', words.goalsTheirs(different.map((d) => goalText(d.theirs)).join(', '))],
          ]}
        />
      )}
    </>
  );
}

/** One question with its answers. */
export function Choice({
  label,
  hideLabel = false,
  about,
  value,
  options,
  onChange,
}: {
  label: string;
  /** It is written above already. */
  hideLabel?: boolean;
  /** Read with the label. */
  about?: string;
  value: string;
  options: readonly (readonly [value: string, text: ReactNode])[];
  onChange: (value: string) => void;
}) {
  const labelId = useId();
  const aboutId = useId();
  return (
    <FormControl sx={{ minWidth: 0, display: 'flex' }}>
      {!hideLabel && (
        <FormLabel id={labelId} component="div" sx={{ fontWeight: 'bold', color: 'text.primary' }}>
          {label}
        </FormLabel>
      )}
      {about !== undefined && (
        <DialogContentText id={aboutId} variant="body2">
          {about}
        </DialogContentText>
      )}
      <RadioGroup
        aria-labelledby={hideLabel ? undefined : labelId}
        aria-label={hideLabel ? label : undefined}
        aria-describedby={about === undefined ? undefined : aboutId}
        value={value}
        onChange={(_, next) => onChange(next)}
      >
        {options.map(([option, text]) => (
          <FormControlLabel key={option} value={option} control={<Radio />} label={text} />
        ))}
      </RadioGroup>
    </FormControl>
  );
}

function Questions({
  prepared: { matches },
  choices: { answers },
  onChoose,
}: {
  prepared: PreparedMerge;
  choices: MergeChoices;
  onChoose: (answers: MergeChoices['answers'], freed: Book | null) => void;
}) {
  const headingId = useId();
  const words = useWords();
  const { shown, list, more } = useShowMore<HTMLUListElement>();
  const { questions } = matches;
  /** The questions whose book looks like that of another question. */
  const alike = useMemo(() => {
    const labels = questions.map(({ book }) => `${nameOf(book)} ${detailsOf(book)}`);
    const count = new Map<string, number>();
    for (const label of labels) count.set(label, (count.get(label) ?? 0) + 1);
    return labels.map((label) => count.get(label)! > 1);
  }, [questions]);
  const all = [
    ['bookshelf_merge_all_suggested', () => matches.suggested],
    ['bookshelf_merge_all_same', () => answerAll(matches, 'same')],
    ['bookshelf_merge_all_separate', () => answerAll(matches, 'separate')],
  ] as const;
  return (
    <section aria-labelledby={headingId} data-testid="merge-questions">
      <Typography id={headingId} component="h3" sx={{ fontWeight: 'bold' }}>
        {tm('bookshelf_merge_questions', [questions.length])}
      </Typography>
      <DialogContentText variant="body2">{words.questionsHow}</DialogContentText>
      {questions.length > 1 && (
        <Stack
          direction="row"
          role="group"
          aria-label={tm('bookshelf_merge_all')}
          sx={{ flexWrap: 'wrap', alignItems: 'center', gap: 1, mt: 1 }}
        >
          <Typography aria-hidden variant="body2">
            {tm('bookshelf_merge_all')}
          </Typography>
          {all.map(([key, answersOf]) => (
            <Button
              key={key}
              size="small"
              variant="outlined"
              onClick={() => onChoose(answersOf(), null)}
            >
              {tm(key)}
            </Button>
          ))}
        </Stack>
      )}
      <Stack component="ul" ref={list} spacing={2} sx={{ listStyle: 'none', p: 0, mt: 2, mb: 0 }}>
        {questions.slice(0, shown).map((question, i) => (
          <li key={i} tabIndex={-1}>
            <SameBook
              question={question}
              number={alike[i] ? i + 1 : null}
              mine={answers.get(question.book) ?? null}
              onAnswer={(mine) => {
                const next = answer(answers, question.book, mine);
                onChoose(next.answers, next.freed);
              }}
            />
          </li>
        ))}
      </Stack>
      {questions.length > shown && (
        <Button sx={{ mt: 1 }} onClick={more}>
          {tm('bookshelf_merge_show_more', [questions.length - shown])}
        </Button>
      )}
    </section>
  );
}

function SameBook({
  question: { book, candidates },
  number,
  mine,
  onAnswer,
}: {
  question: Question;
  /** Of this copy in the backup, when another there looks the same. */
  number: number | null;
  mine: Book | null;
  onAnswer: (mine: Book | null) => void;
}) {
  const words = useWords();
  const details = candidates.map(detailsOf);
  const names = candidates.map((candidate, i) => `${nameOf(candidate)} (${details[i]!})`);
  /** Copies that all this does not tell apart: what they hold does, or at last their number. */
  const alike = names.map((name) => names.filter((other) => other === name).length > 1);
  const more = alike.includes(true);
  return (
    <Choice
      label={nameOf(book)}
      about={words.inOther(
        [
          detailsOf(book),
          ...(more || number !== null ? contentsOf(book) : []),
          ...(number === null ? [] : [`#${book.id ?? number}`]),
        ].join(', '),
      )}
      value={mine === null ? 'separate' : String(candidates.indexOf(mine))}
      onChange={(value) => onAnswer(value === 'separate' ? null : candidates[Number(value)]!)}
      options={[
        ...candidates.map(
          (candidate, i) =>
            [
              String(i),
              tm('bookshelf_merge_same_as', [
                alike[i]
                  ? `${nameOf(candidate)} (${[details[i]!, ...contentsOf(candidate), `#${candidate.id}`].join(', ')})`
                  : names[i]!,
              ]),
            ] as const,
        ),
        ['separate', tm('bookshelf_merge_separate')],
      ]}
    />
  );
}

/** What a reader wrote into a copy, cut short. */
function contentsOf({ rating, tagList, readings, notes, myReview }: Book): string[] {
  const short = (text: string) => {
    const line = [...text.trim().replace(/\s+/g, ' ')];
    return isolate(line.length > EXCERPT ? `${line.slice(0, EXCERPT).join('')}…` : line.join(''));
  };
  const dates = readings.map(({ startDate, finishDate }) =>
    [startDate, finishDate].map((date) => (date ? formatDate(date) : '?')).join(' – '),
  );
  const parts: [MergedField, string][] = [
    ['rating', rating ? formatRating(rating) : ''],
    ['tags', tagList.map(isolate).join(', ')],
    ['readings', dates.join('; ')],
    ['notes', short(notes ?? '')],
    ['my_review', short(myReview ?? '')],
  ];
  return parts.flatMap(([field, text]) => (text === '' ? [] : [`${fieldName(field)}: ${text}`]));
}

/** What tells two copies apart. */
function detailsOf(book: Book): string {
  const { bookFormat, publisher, publicationYear, isbn, dateAdded, deleted } = book;
  return [
    t(STATUS_TEXT[book.status]!),
    t(FORMAT_TEXT[bookFormatToBookType(bookFormat)]!),
    publisher && isolate(publisher),
    publicationYear,
    isbn && `${t('isbn')} ${isbn}`,
    isKnown(dateAdded) && tm('bookshelf_merge_added_on', [formatDate(dateAdded)]),
    deleted && t('bookshelf_trash'),
  ]
    .filter((part) => part !== null && part !== false && part !== '')
    .join(', ');
}
