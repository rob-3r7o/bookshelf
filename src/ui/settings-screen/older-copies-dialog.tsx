// "Books from earlier copies" (plans/sync/older-copies.md): the copies that are still online, the books
// of one that are missing here, and adding those that the reader ticks. Loaded when it is opened. No
// Dart equivalent.
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Link,
  Typography,
} from '@mui/material';
import { useEffect, useId, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import { ta } from '../../core/i18n/account';
import { t } from '../../core/i18n/en';
import { tm } from '../../core/i18n/merge';
import { ts, type SyncKey } from '../../core/i18n/sync';
import {
  OlderCopies,
  type CopyList,
  type MissingBook,
  type OlderProblem,
  type OpenedCopy,
} from '../../logic/sync/older-copies';
import type { CopyInfo } from '../../logic/sync/sync-api';
import { areCoversOn } from '../../logic/sync/sync-state';
import type { Book } from '../../model/book';
import { useAppLibrary, useAppStores, useLibraryJobs } from '../app-shell/app-stores';
import { paths } from '../app-shell/routes';
import { useNavigationGuard } from '../app-shell/use-navigation-guard';
import { STATUS_TEXT } from '../common/field-text';
import { useOpenEditor } from '../common/use-open-editor';
import { Announcer } from './announcer';
import { RUNNING } from './job-running';
import { nameOf } from './merge-text';
import { useShowMore } from './use-show-more';
import { dateText } from './use-syncing';
import { buttonSx } from './waiting-sx';

/** The books drawn at first in each list, and with each "Show more". */
const PAGE = 50;

const PROBLEMS: Readonly<Record<OlderProblem | 'failed', SyncKey>> = {
  'signed-out': 'bookshelf_sync_signed_out',
  'another-account': 'bookshelf_sync_other',
  'too-many': 'bookshelf_sync_too_many',
  unavailable: 'bookshelf_sync_unavailable',
  busy: 'bookshelf_sync_busy',
  outdated: 'bookshelf_older_outdated',
  pruned: 'bookshelf_older_pruned',
  damaged: 'bookshelf_older_damaged',
  newer: 'bookshelf_older_newer',
  'too-big': 'bookshelf_older_too_big',
  'unknown-size': 'bookshelf_older_unknown_size',
  unsendable: 'bookshelf_sync_damaged_here',
  failed: 'bookshelf_older_failed',
};
type Problem = keyof typeof PROBLEMS;

type View =
  | { at: 'list' }
  | { at: 'copy'; copy: CopyInfo; missing: readonly MissingBook[] }
  | { at: 'added'; books: readonly Book[]; leftOut: number };

export function OlderCopiesDialog({
  open,
  link,
  accountId,
  canSyncCovers,
  onClose,
  onClosed,
  onSignIn,
}: {
  open: boolean;
  /** Which start of syncing it was opened for, and whose copies it shows. */
  link: string;
  accountId: string;
  /** The server keeps covers for this account, as far as it has said. */
  canSyncCovers: boolean;
  onClose: () => void;
  onClosed: () => void;
  onSignIn: () => void;
}) {
  // No syncing by itself changes what is here while the reader chooses.
  useOpenEditor(open);
  const lib = useAppLibrary();
  const { jobs } = useAppStores();
  const job = useLibraryJobs((s) => s.job);
  const titleId = useId();
  const [older] = useState(() => new OlderCopies(lib, link, accountId));
  const [list, setList] = useState<CopyList | null>(null);
  const [view, setView] = useState<View>({ at: 'list' });
  const [busy, setBusy] = useState<'list' | 'copy' | 'add' | null>('list');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<MissingBook>>(new Set());
  const top = useRef<HTMLHeadingElement>(null);
  const problemBox = useRef<HTMLDivElement>(null);
  const reading = useRef<AbortController | null>(null);
  const [areCoversOff, setCoversOff] = useState(false);
  useEffect(() => {
    areCoversOn(lib.db).then(
      (isOn) => setCoversOff(!isOn),
      (error: unknown) => console.warn('Earlier copies: the covers were not read', error),
    );
  }, [lib]);

  /** `busy` is set already. Null: it was stopped. */
  async function read<T extends { kind: 'ok' }>(
    work: (signal: AbortSignal) => Promise<T | { kind: OlderProblem }>,
  ): Promise<T | { kind: Problem } | null> {
    reading.current?.abort();
    const { signal } = (reading.current = new AbortController());
    let answer: T | { kind: Problem };
    try {
      answer = await work(signal);
    } catch (error) {
      if (!signal.aborted) console.warn('Earlier copies: not read', error);
      answer = { kind: 'failed' };
    }
    if (signal.aborted) return null;
    setBusy(null);
    return answer;
  }
  const readList = () => read<CopyList>((signal) => older.list(signal));
  /** `why`: it was read again because of this, which is still to be said. */
  function takeList(answer: Awaited<ReturnType<typeof readList>>, why: Problem | null = null) {
    if (!answer) return;
    // Not before: "Try again" goes with the text, and has the focus.
    setProblem(answer.kind === 'ok' ? why : answer.kind);
    if (answer.kind === 'ok') setList(answer);
  }
  async function openCopy(copy: CopyInfo) {
    setProblem(null);
    setBusy('copy');
    const answer = await read<OpenedCopy>((signal) => older.open(copy, signal));
    if (!answer) return;
    if (answer.kind === 'ok') {
      setChosen(new Set());
      setView({ at: 'copy', copy, missing: answer.missing });
    } else {
      setProblem(answer.kind);
      if (answer.kind !== 'pruned') return;
      setBusy('list');
      takeList(await readList(), 'pruned');
    }
  }
  async function add() {
    if (view.at !== 'copy') return;
    const books = view.missing.filter((one) => chosen.has(one)).map(({ book }) => book);
    setProblem(null);
    setBusy('add');
    try {
      const end = await jobs.getState().addBooks(() => older.add(books));
      if (end?.kind === 'added') setView({ ...end, at: 'added' });
      else if (end) setProblem(end.kind);
    } catch (error) {
      console.warn('Earlier copies: not added', error);
      setProblem('failed');
    }
    setBusy(null);
  }

  useEffect(() => {
    void readList().then((answer) => takeList(answer));
    return () => reading.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it is opened
  }, []);
  // What was pressed is gone, and what came of it stands there.
  useEffect(() => {
    if (list) top.current?.focus();
  }, [view, list]);
  // It stands above a list that can be long, and what was pressed is in it or below. After the effect
  // above: a list that was read again because of the problem does not take the focus from it.
  const isRefused = problem !== null && list !== null;
  useEffect(() => {
    // Without a list "Try again" keeps the focus, unless there is nothing more to try.
    const isLost = problem !== null && document.activeElement === document.body;
    if (!isRefused && !isLost) return;
    problemBox.current?.focus({ preventScroll: true });
    // Its beginning, also where all of it does not fit.
    problemBox.current?.scrollIntoView?.({ block: 'start' });
  }, [isRefused, problem, list]);
  // What came of it would be said nowhere, and which books were added not known any more.
  useNavigationGuard(() => busy === 'add');

  const waiting = busy !== null || job !== null;
  const close = () => {
    // What came of it would not be said any more.
    if (busy !== 'add') onClose();
  };
  const runs =
    busy === 'add' || (job && !busy)
      ? t(RUNNING[busy === 'add' ? 'add-books' : job!.kind])
      : busy === 'copy'
        ? ts('bookshelf_older_reading')
        : busy === 'list'
          ? ts('bookshelf_older_looking')
          : '';
  const missingText =
    view.at === 'copy' ? ts('bookshelf_older_missing', [view.missing.length]) : '';
  const listText = view.at === 'list' && list ? textOf(list) : '';
  // What gets the focus is read with it.
  const said = runs || (isRefused ? '' : problem ? ts(PROBLEMS[problem]) : listText || missingText);

  return (
    <Dialog
      open={open}
      onClose={close}
      aria-labelledby={titleId}
      slotProps={{ transition: { onExited: onClosed } }}
      fullWidth
      maxWidth="sm"
      data-testid="older-copies"
    >
      <DialogTitle id={titleId} sx={{ overflowWrap: 'anywhere' }}>
        {ts('bookshelf_older_title')}
      </DialogTitle>
      <DialogContent sx={{ overflowWrap: 'anywhere' }}>
        <Announcer message={said} />
        {view.at === 'list' && (
          <DialogContentText ref={top} tabIndex={-1} sx={{ outline: 'none' }}>
            {ts('bookshelf_older_how')}
          </DialogContentText>
        )}
        {view.at === 'list' && canSyncCovers && areCoversOff && (
          <DialogContentText sx={{ mt: 1 }}>{ts('bookshelf_older_no_covers')}</DialogContentText>
        )}
        {view.at === 'copy' && (
          <Typography ref={top} component="h3" tabIndex={-1} sx={headingSx}>
            {ts('bookshelf_older_copy', [dateText(view.copy.at)])}
          </Typography>
        )}
        {view.at === 'added' && (
          <Typography ref={top} component="h3" tabIndex={-1} sx={headingSx}>
            {ts('bookshelf_older_added', [view.books.length])}
          </Typography>
        )}

        {problem && (
          // Not an alert of its own: the announcer reads it.
          <Alert
            // Another one is read out too. Without a list the announcer does that, and "Try again" stays.
            key={list ? problem : 'no list'}
            ref={problemBox}
            role="note"
            tabIndex={-1}
            severity="warning"
            sx={{ my: 2, outline: 'none' }}
          >
            {ts(PROBLEMS[problem])}
            {problem === 'signed-out' && (
              <Box>
                <Button
                  color="inherit"
                  variant="outlined"
                  onClick={() => {
                    onClose();
                    onSignIn();
                  }}
                  sx={[...buttonSx, { mt: 1 }]}
                >
                  {ta('bookshelf_account_sign_in_again')}
                </Button>
              </Box>
            )}
            {!list && problem !== 'signed-out' && problem !== 'outdated' && (
              <Box>
                <Button
                  color="inherit"
                  variant="outlined"
                  aria-disabled={waiting || undefined}
                  onClick={() => {
                    if (waiting) return;
                    setBusy('list');
                    void readList().then((answer) => takeList(answer));
                  }}
                  sx={[...buttonSx, { mt: 1 }]}
                >
                  {t('try_again')}
                </Button>
              </Box>
            )}
          </Alert>
        )}

        {view.at === 'list' && list && (
          <Copies
            list={list}
            text={listText}
            waiting={waiting}
            onOpen={(copy) => void openCopy(copy)}
          />
        )}
        {view.at === 'copy' && (
          <Missing
            missing={view.missing}
            text={missingText}
            chosen={chosen}
            writing={busy === 'add'}
            onChoose={setChosen}
          />
        )}
        {view.at === 'added' && (
          <>
            {view.leftOut > 0 && (
              <Typography sx={{ mt: 1 }}>
                {t('bookshelf_import_left_out', [view.leftOut])}
              </Typography>
            )}
            <Added books={view.books} />
          </>
        )}
        {runs && (
          <Box sx={{ mt: 2 }}>
            <LinearProgress aria-label={runs} />
            <Typography sx={{ mt: 1 }}>{runs}</Typography>
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ flexWrap: 'wrap' }}>
        <Button autoFocus aria-disabled={busy === 'add' || undefined} onClick={close} sx={buttonSx}>
          {t('bookshelf_close')}
        </Button>
        {view.at !== 'list' && (
          <Button
            aria-disabled={waiting || undefined}
            onClick={() => {
              if (waiting) return;
              setProblem(null);
              setView({ at: 'list' });
            }}
            sx={buttonSx}
          >
            {ts('bookshelf_older_others')}
          </Button>
        )}
        {view.at === 'copy' && view.missing.length > 0 && (
          <Button
            variant="contained"
            aria-disabled={waiting || chosen.size === 0 || undefined}
            onClick={() => {
              if (!waiting && chosen.size > 0) void add();
            }}
            sx={buttonSx}
          >
            {ts('bookshelf_older_add', [chosen.size])}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

const headingSx = { fontWeight: 'bold', outline: 'none' } as const;

/** What there is to say about the copies, beside the list of them. */
const textOf = ({ copies, isBehind }: CopyList): string =>
  copies.length > 0
    ? isBehind
      ? ts('bookshelf_older_behind')
      : ''
    : ts(isBehind ? 'bookshelf_older_only_newer' : 'bookshelf_older_none');

/** Each leads to its own page: on the shelves a filter could hide it. */
function Added({ books }: { books: readonly Book[] }) {
  const { shown, list, more } = useShowMore<HTMLUListElement>(PAGE);
  return (
    <>
      <Box component="ul" ref={list} sx={{ m: 0, mt: 1, paddingInlineStart: 3 }}>
        {books.slice(0, shown).map((book) => (
          <Box component="li" tabIndex={-1} key={book.id} sx={{ py: 0.5 }}>
            <Link component={RouterLink} to={paths.book(book.id!)}>
              {nameOf(book)}
            </Link>
          </Box>
        ))}
      </Box>
      {books.length > shown && (
        <Button onClick={more} sx={buttonSx}>
          {tm('bookshelf_merge_show_more', [books.length - shown])}
        </Button>
      )}
    </>
  );
}

function Copies({
  list: { copies },
  text,
  waiting,
  onOpen,
}: {
  list: CopyList;
  text: string;
  waiting: boolean;
  onOpen: (copy: CopyInfo) => void;
}) {
  return (
    <>
      {text && <Typography sx={{ mt: 2, fontWeight: 'bold' }}>{text}</Typography>}
      {copies.length > 0 && (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, mt: 2, p: 0 }}>
          {copies.map((copy) => (
            <Box component="li" key={copy.number} sx={{ mb: 1 }}>
              <Button
                variant="outlined"
                aria-disabled={waiting || undefined}
                onClick={(e) => {
                  // Safari does not focus a clicked button; what comes of it is said from here.
                  e.currentTarget.focus();
                  if (!waiting) onOpen(copy);
                }}
                sx={buttonSx}
              >
                {ts('bookshelf_older_copy', [dateText(copy.at)])}
              </Button>
            </Box>
          ))}
        </Box>
      )}
    </>
  );
}

function Missing({
  missing,
  text,
  chosen,
  writing,
  onChoose,
}: {
  missing: readonly MissingBook[];
  text: string;
  chosen: ReadonlySet<MissingBook>;
  /** Nothing can be changed, or left. */
  writing: boolean;
  onChoose: (chosen: ReadonlySet<MissingBook>) => void;
}) {
  const { shown, list, more } = useShowMore<HTMLUListElement>(PAGE);
  const isAll = chosen.size === missing.length;
  const choose = (next: ReadonlySet<MissingBook>) => {
    if (!writing) onChoose(next);
  };
  const toggle = (one: MissingBook) => {
    const next = new Set(chosen);
    if (!next.delete(one)) next.add(one);
    choose(next);
  };
  return (
    <>
      <Typography sx={{ mt: 1 }}>{text}</Typography>
      <Typography variant="body2" sx={{ mt: 1 }}>
        {ts('bookshelf_older_trash', [t('restore_book')])}{' '}
        {writing ? (
          t('bookshelf_trash')
        ) : (
          <Link component={RouterLink} to={paths.trash}>
            {t('bookshelf_trash')}
          </Link>
        )}
      </Typography>
      {missing.length > 0 && (
        <>
          <FormControlLabel
            control={
              <Checkbox
                checked={isAll}
                indeterminate={!isAll && chosen.size > 0}
                onChange={() => choose(new Set(isAll ? [] : missing))}
              />
            }
            label={t('select_all')}
            sx={{ mt: 1, fontWeight: 'bold' }}
          />
          <Box component="ul" ref={list} sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {missing.slice(0, shown).map((one) => (
              <Box component="li" tabIndex={-1} key={one.book.uuid}>
                <FormControlLabel
                  control={<Checkbox checked={chosen.has(one)} onChange={() => toggle(one)} />}
                  label={<BookText {...one} />}
                />
              </Box>
            ))}
          </Box>
          {missing.length > shown && (
            <Button onClick={more} sx={buttonSx}>
              {tm('bookshelf_merge_show_more', [missing.length - shown])}
            </Button>
          )}
        </>
      )}
    </>
  );
}

const BookText = ({ book, isDouble }: MissingBook) => (
  <Box component="span" sx={{ display: 'block', py: 0.75 }}>
    {nameOf(book)}{' '}
    <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
      {t(STATUS_TEXT[book.status]!)}
    </Typography>{' '}
    {isDouble && (
      <Typography component="span" variant="body2" sx={{ display: 'block', fontWeight: 'bold' }}>
        {ts('bookshelf_older_double')}
      </Typography>
    )}
  </Box>
);
