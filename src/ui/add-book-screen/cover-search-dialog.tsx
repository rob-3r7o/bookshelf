// "Search online for the cover" (plans/phase-11.md, decisions 1, 2, 5, 6, 7). Dart's screen
// (lib/ui/search_covers_screen/) shows DuckDuckGo's pictures; a web page may not read those, so
// this asks the shops by ISBN and Apple Books and Open Library by words, and for everything else
// opens a picture search of the web in a new tab and takes the picture back by pasting.
// Nothing is sent before the reader has agreed to the notice. Choosing hands the form a cover job;
// a pasted or dropped picture is handed over to be cropped. Full screen below 600 px, a large
// dialog above, like the editions picker.
import CloseIcon from '@mui/icons-material/Close';
import ContentPasteIcon from '@mui/icons-material/ContentPaste';
import ImageNotSupportedIcon from '@mui/icons-material/ImageNotSupported';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import SearchIcon from '@mui/icons-material/Search';
import {
  Box,
  Button,
  ButtonBase,
  Dialog,
  IconButton,
  InputAdornment,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';
import { tc } from '../../core/i18n/cover-search';
import { t } from '../../core/i18n/en';
import { readClipboardCover } from '../../logic/covers/clipboard-cover';
import { coverJobFor, type CoverJobAnswer } from '../../logic/covers/cover-job';
import { createCoverSearchStore } from '../../logic/covers/cover-search-store';
import { coverCountry } from '../../logic/covers/text-covers';
import {
  WEB_ENGINES,
  type ClipboardCover,
  type CoverHit,
  type CoverSource,
  type WebEngine,
} from '../../logic/covers/types';
import { webSearchUrl } from '../../logic/covers/web-search';
import { useAppStores, useCoverSearchPrefs, useDiscoverPrefs } from '../app-shell/app-stores';
import { useLayout } from '../app-shell/use-layout';
import { InlineBanner } from '../common/inline-banner';
import { useOnline } from '../common/use-online';

/** What to say when the chosen picture brings no cover: the form's own texts speak of Open Library. */
export interface CoverProblems {
  unusable: string;
  downloadFailed: string;
}

export interface CoverSearchDialogProps {
  /** The draft's, as they were when the dialog was opened. */
  isbn: string | null;
  title: string;
  author: string;
  onClose: () => void;
  /**
   * The chosen cover, for the form's `runCoverJob`. The problems are given for any source but Open
   * Library: the form has no room for their texts, which are this dialog's.
   */
  onChoose: (
    job: (signal: AbortSignal) => Promise<CoverJobAnswer>,
    problems?: CoverProblems,
  ) => void;
  /** A pasted or dropped picture, for the crop editor. */
  onPicture: (picture: Blob) => void;
  /** The reader is about to leave for the search engine. */
  onLeaving: () => void;
}

/** Names of companies: the same in every language. */
const SOURCE_NAMES: Record<CoverSource, string> = {
  amazon: 'Amazon',
  penguin: 'Penguin Random House',
  casadellibro: 'Casa del Libro',
  apple: 'Apple Books',
  openlibrary: 'Open Library',
};
const NOTICE_NAMES = ['Amazon', 'Apple', 'Penguin Random House', 'Casa del Libro', 'Open Library'];
const ENGINE_NAMES: Record<WebEngine, string> = {
  duckduckgo: 'DuckDuckGo',
  google: 'Google',
  bing: 'Bing',
};
const MAX_WORDS = 256;
/** Covers by words shown before "Show more": the web search below stays within reach. */
const BY_WORDS_SHOWN = 8;

type PasteProblem = Extract<ClipboardCover, { kind: 'none' }>['why'];

const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};

const clampLines = (lines: number) => ({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: lines,
  overflow: 'hidden',
});

function imageOf(list: DataTransfer | null): File | undefined {
  return Array.from(list?.files ?? []).find((file) => file.type.startsWith('image/'));
}

/** The picture of a card. A shop's bytes are here; the others are fetched from their host. */
function HitImage({ hit }: { hit: CoverHit }) {
  const [failed, setFailed] = useState(false);
  const bytes = hit.kind === 'shop' ? hit.cover.bytes : null;
  const type = hit.kind === 'shop' ? hit.cover.contentType : null;
  const thumb = hit.kind === 'text' ? hit.thumb : null;
  const source = useCallback(
    (img: HTMLImageElement | null) => {
      if (img === null) return undefined;
      if (thumb !== null) {
        img.src = thumb;
        return undefined;
      }
      const url = URL.createObjectURL(
        new Blob([bytes as Uint8Array<ArrayBuffer>], { type: type! }),
      );
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [bytes, type, thumb],
  );
  return (
    <Box
      component="span"
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '100%',
        aspectRatio: '2 / 3',
        borderRadius: 2,
        overflow: 'hidden',
        bgcolor: 'action.hover',
      }}
    >
      {failed ? (
        <ImageNotSupportedIcon color="disabled" fontSize="large" />
      ) : (
        <img
          ref={source}
          alt=""
          // Set before the address is: no cookie and no referrer go to the host.
          crossOrigin={thumb === null ? undefined : 'anonymous'}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
        />
      )}
    </Box>
  );
}

function HitCard({ hit, index, onChoose }: { hit: CoverHit; index: number; onChoose: () => void }) {
  return (
    <ButtonBase
      onClick={onChoose}
      focusRipple
      data-testid="cover-hit"
      data-source={hit.source}
      data-hit-index={index}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        justifyContent: 'flex-start',
        textAlign: 'start',
        width: '100%',
        height: '100%',
        minWidth: 0,
        p: 0.75,
        gap: 0.5,
        boxSizing: 'border-box',
        borderRadius: 3,
        border: 1,
        borderColor: 'divider',
        bgcolor: 'background.paper',
        overflowWrap: 'anywhere',
        '&.Mui-focusVisible': { outline: '3px solid', outlineColor: 'primary.main' },
      }}
    >
      <HitImage hit={hit} />
      <Typography
        component="span"
        sx={{ px: 0.5, pt: 0.25, fontSize: '0.8125rem', fontWeight: 700 }}
      >
        {SOURCE_NAMES[hit.source]}
      </Typography>
      {hit.kind === 'shop' ? (
        <Typography component="span" color="text.secondary" sx={{ px: 0.5, fontSize: '0.8125rem' }}>
          {tc('bookshelf_cover_search_same_isbn')}
        </Typography>
      ) : (
        <>
          <Typography
            component="span"
            dir="auto"
            sx={{ px: 0.5, fontSize: '0.8125rem', textAlign: 'start', ...clampLines(2) }}
          >
            {hit.title}
          </Typography>
          <Typography
            component="span"
            dir="auto"
            color="text.secondary"
            sx={{ px: 0.5, fontSize: '0.75rem', textAlign: 'start', ...clampLines(1) }}
          >
            {hit.author}
          </Typography>
        </>
      )}
    </ButtonBase>
  );
}

/** What a paste could not do is under the buttons, often below what the dialog shows. */
const scrollToIt = (node: HTMLElement | null) => node?.scrollIntoView?.({ block: 'nearest' });

/** The notice takes the focus when it is there: the dialog's content comes after its opening. */
const focusOnMount = (node: HTMLElement | null) => node?.focus();

function Notice({
  textId,
  onAgree,
  onAgreeForGood,
  onBack,
}: {
  textId: string;
  onAgree: () => void;
  onAgreeForGood: () => void;
  onBack: () => void;
}) {
  const button = { minHeight: 44 };
  return (
    <Box
      ref={focusOnMount}
      tabIndex={-1}
      data-testid="cover-search-notice"
      sx={{ maxWidth: 520, mx: 'auto', py: 1, outline: 'none', overflowWrap: 'anywhere' }}
    >
      <Box id={textId}>
        <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 'bold', mb: 1 }}>
          {tc('bookshelf_cover_search_notice_title')}
        </Typography>
        <Typography>{tc('bookshelf_cover_search_notice_sent')}</Typography>
        <Box component="ul" sx={{ my: 1, ps: 3 }}>
          {NOTICE_NAMES.map((name) => (
            <Typography component="li" key={name}>
              {name}
            </Typography>
          ))}
        </Box>
        <Typography sx={{ mb: 1 }}>{tc('bookshelf_cover_search_notice_web')}</Typography>
        <Typography>{tc('bookshelf_cover_search_notice_ip')}</Typography>
      </Box>
      <Stack spacing={1} sx={{ mt: 3 }}>
        <Button variant="contained" onClick={onAgreeForGood} sx={button}>
          {t('warning_yes_and_dont_show')}
        </Button>
        <Button variant="outlined" onClick={onAgree} sx={button}>
          {t('warning_yes')}
        </Button>
        <Button onClick={onBack} sx={button}>
          {t('warning_no')}
        </Button>
      </Stack>
    </Box>
  );
}

/** What "Paste cover" could not do, in words that say what to do instead. */
function pasteProblemText(why: PasteProblem): string {
  const button = tc('bookshelf_cover_search_paste');
  switch (why) {
    case 'empty':
      return tc('bookshelf_cover_search_paste_empty', [button]);
    case 'refused':
      return tc('bookshelf_cover_search_paste_refused', [button]);
    case 'unsupported':
      return tc('bookshelf_cover_search_paste_unsupported', [t('load_cover_from_phone')]);
    case 'address':
      return tc('bookshelf_cover_search_paste_address');
  }
}

export default function CoverSearchDialog({
  isbn,
  title,
  author,
  onClose,
  onChoose,
  onPicture,
  onLeaving,
}: CoverSearchDialogProps) {
  const titleId = useId();
  const noticeId = useId();
  const webTitleId = useId();
  const layout = useLayout();
  const online = useOnline();

  const prefs = useAppStores().coverSearchPrefs;
  const noticeSeen = useCoverSearchPrefs((s) => s.noticeSeen);
  const engine = useCoverSearchPrefs((s) => s.engine);
  const chosenCountry = useDiscoverPrefs((s) => s.country);
  const [agreedOnce, setAgreedOnce] = useState(false);
  const agreed = noticeSeen || agreedOnce;

  const [words, setWords] = useState(() =>
    [title, author]
      .map((part) => part.trim())
      .filter((part) => part !== '')
      .join(' ')
      .slice(0, MAX_WORDS),
  );
  const wordsNow = useRef(words);
  useEffect(() => {
    wordsNow.current = words;
  });

  // One store per opening; it asks nothing until `search`.
  const [store] = useState(() =>
    createCoverSearchStore({ isbn, country: coverCountry(chosenCountry) }),
  );
  // Closing the dialog aborts whatever is still asked. A microtask later, so that React's
  // development check, which takes effects down and up again at once, does not close it.
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      queueMicrotask(() => {
        if (!open.current) store.getState().close();
      });
    };
  }, [store]);
  // The first search: once agreed, and online (opened offline, when the connection is back).
  useEffect(() => {
    if (agreed && online && store.getState().query === null) {
      store.getState().search(wordsNow.current);
    }
  }, [store, agreed, online]);
  const search = useStore(store);

  const hits = search.hits;
  const searched = search.query !== null;
  const searching = search.searching;
  const failed = searched && search.failure !== null;
  const states = searched ? (Object.keys(search.sources) as CoverSource[]) : [];
  const silent = states.filter((source) => search.sources[source] === 'failed');
  const nothingAsked =
    searched && states.every((s) => ['idle', 'skipped'].includes(search.sources[s]));
  const empty = searched && !searching && !failed && hits.length === 0;
  let spoken = '';
  if (searching) spoken = tc('bookshelf_cover_search_searching');
  else if (empty && nothingAsked) {
    spoken = tc('bookshelf_cover_search_words_needed', [t('search')]);
  } else if (searched && !failed) spoken = tc('bookshelf_cover_search_count', [hits.length]);

  // ---- focus: the first result (or what says why there is none). Not taken from the reader,
  // who may be typing or in the web part by then.
  const wish = useRef<{ from: Element | null } | null>({ from: null });
  const bodyRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const offlineRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const emptyRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  // Every shop's cover, the first covers by words; the rest on request, from the next search on
  // again none.
  const [all, setAll] = useState(false);
  let byWords = 0;
  const visible = all
    ? hits
    : hits.filter((hit) => hit.kind !== 'text' || ++byWords <= BY_WORDS_SHOWN);
  const more = hits.length - visible.length;
  /** Where the first of the covers shown by "Show more" is. */
  const firstNew = useRef<number | null>(null);
  useEffect(() => {
    if (!all || firstNew.current === null) return;
    listRef.current?.querySelector<HTMLElement>(`[data-hit-index="${firstNew.current}"]`)?.focus();
    firstNew.current = null;
  }, [all]);
  const showMore = () => {
    firstNew.current = hits.findIndex((hit, i) => visible[i] !== hit);
    setAll(true);
  };
  // Not before the covers by words are there: after a new search, the old cards of the shops are.
  const settled = !searching || hits.some((hit) => hit.kind === 'text');
  useEffect(() => {
    const want = wish.current;
    if (!want || !agreed) return;
    let target: HTMLElement | null | undefined;
    if (!online) target = offlineRef.current;
    else if (hits.length > 0 && settled) {
      target = listRef.current?.querySelector<HTMLElement>('[data-hit-index="0"]');
    } else if (failed) target = errorRef.current;
    else if (empty) target = emptyRef.current;
    if (!target) return;
    const active = document.activeElement;
    // Still in the field after a search, but writing the next one.
    const writes = active === fieldRef.current && words.trim() !== search.query;
    const free =
      active === null ||
      active === document.body ||
      active === want.from ||
      active.contains(bodyRef.current);
    wish.current = null;
    if (free && !writes) target.focus();
  });
  const wishFocus = () => {
    wish.current = { from: document.activeElement };
  };

  const agree = (forGood: boolean) => {
    // The button goes: the focus stays in the dialog, or Escape would not reach it.
    bodyRef.current?.focus();
    wishFocus();
    if (forGood) prefs.getState().setNoticeSeen(true);
    else setAgreedOnce(true);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    event.stopPropagation(); // not the book's form, which this is inside for React
    if (!online) return;
    wishFocus();
    setAll(false);
    store.getState().search(words.trim());
  };
  const retry = () => {
    wishFocus();
    setAll(false);
    store.getState().retry();
  };
  const choose = (hit: CoverHit) =>
    onChoose(
      coverJobFor(hit),
      hit.source === 'openlibrary'
        ? undefined
        : {
            unusable: tc('bookshelf_cover_search_unusable'),
            downloadFailed: tc('bookshelf_cover_search_download_failed'),
          },
    );

  // ---- paste
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<PasteProblem | null>(null);
  const paste = useRef<AbortController | null>(null);
  useEffect(() => () => paste.current?.abort(), []);
  const pasteCover = () => {
    paste.current?.abort();
    const controller = new AbortController();
    paste.current = controller;
    // First thing in the click: Safari and Firefox refuse a clipboard read after an await.
    const answer = readClipboardCover({ signal: controller.signal });
    setReading(true);
    setProblem(null);
    void answer
      .catch((error: unknown): ClipboardCover => {
        console.error('The clipboard could not be read', error);
        return { kind: 'none', why: 'refused' };
      })
      .then((result) => {
        // Closed, something chosen or pasted again meanwhile: this answer is nobody's.
        if (controller.signal.aborted) return;
        setReading(false);
        if (result.kind === 'image') onPicture(result.blob);
        else setProblem(result.why);
      });
  };

  const url = webSearchUrl(engine, `${words.trim()} ${t('book_cover')}`.trim());
  const action = { minHeight: 44 };

  return (
    <Dialog
      open
      fullScreen={layout === 'phone'}
      fullWidth
      maxWidth="md"
      onClose={onClose}
      aria-labelledby={titleId}
      aria-describedby={agreed ? undefined : noticeId}
      data-testid="cover-search"
      // The dialog is inside the cover section for React: nothing of this reaches it.
      onPaste={(event: React.ClipboardEvent) => {
        event.stopPropagation();
        const file = imageOf(event.clipboardData);
        if (!file) return; // text, into the search field
        event.preventDefault();
        if (agreed) onPicture(file);
      }}
      onDragOver={(event: React.DragEvent) => {
        event.stopPropagation();
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault(); // otherwise the browser opens the file
        event.dataTransfer.dropEffect = agreed ? 'copy' : 'none';
      }}
      onDrop={(event: React.DragEvent) => {
        event.stopPropagation();
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        const file = imageOf(event.dataTransfer);
        if (file && agreed) onPicture(file);
      }}
      slotProps={{
        paper: { sx: layout === 'phone' || !agreed ? undefined : { height: '85dvh' } },
      }}
    >
      <Stack direction="row" sx={{ alignItems: 'center', px: { xs: 2, sm: 3 }, pt: 1.5, pb: 0.5 }}>
        <Typography id={titleId} variant="h6" component="h2" sx={{ flex: 1, minWidth: 0 }}>
          {t('search_online_for_cover')}
        </Typography>
        <IconButton
          aria-label={t('bookshelf_close')}
          edge="end"
          onClick={onClose}
          data-testid="cover-search-close"
          sx={{ width: 44, height: 44 }}
        >
          <CloseIcon />
        </IconButton>
      </Stack>
      {/* Outside the busy part, or a screen reader may hold the words back. */}
      <span role="status" style={visuallyHidden} data-testid="cover-search-status">
        {spoken}
      </span>
      <Box
        ref={bodyRef}
        tabIndex={-1}
        aria-busy={searching}
        sx={{
          flex: 1,
          overflowY: 'auto',
          // WebKit's anchoring moves the page up and down by a pixel while the bar runs, and no
          // card is ever put in above another.
          overflowAnchor: 'none',
          overflowX: 'hidden',
          px: { xs: 1.5, sm: 3 },
          pb: 3,
          outline: 'none',
        }}
      >
        {!agreed ? (
          <Notice
            textId={noticeId}
            onAgree={() => agree(false)}
            onAgreeForGood={() => agree(true)}
            onBack={onClose}
          />
        ) : (
          <>
            <Box component="form" role="search" onSubmit={submit} sx={{ pt: 1 }}>
              <TextField
                fullWidth
                type="search"
                label={tc('bookshelf_cover_search_field')}
                value={words}
                onChange={(event) => setWords(event.target.value)}
                inputRef={fieldRef}
                slotProps={{
                  htmlInput: { maxLength: MAX_WORDS, enterKeyHint: 'search', dir: 'auto' },
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          type="submit"
                          edge="end"
                          aria-label={t('search')}
                          sx={{ width: 44, height: 44 }}
                        >
                          <SearchIcon />
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />
            </Box>
            {/* Its place stays. A hidden bar would go on moving, and be laid out, in every frame. */}
            <Box sx={{ my: 1, height: 4 }}>
              {searching ? (
                <LinearProgress aria-label={tc('bookshelf_cover_search_searching')} />
              ) : null}
            </Box>

            {!online ? (
              <InlineBanner ref={offlineRef} severity="info" data-testid="cover-search-offline">
                {tc('bookshelf_cover_search_offline')}
              </InlineBanner>
            ) : failed ? (
              <InlineBanner ref={errorRef} data-testid="cover-search-error" onRetry={retry}>
                {tc('bookshelf_cover_search_failed')}
              </InlineBanner>
            ) : null}

            {hits.length > 0 ? (
              <Box
                component="ul"
                ref={listRef}
                aria-label={tc('bookshelf_cover_search_results')}
                sx={{
                  listStyle: 'none',
                  m: 0,
                  mt: online && !failed ? 0 : 1.5,
                  p: 0,
                  display: 'grid',
                  gap: 1.5,
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(140px, 100%), 1fr))',
                }}
              >
                {visible.map((hit, index) => (
                  <li key={hit.key} style={{ minWidth: 0 }}>
                    <HitCard hit={hit} index={index} onChoose={() => choose(hit)} />
                  </li>
                ))}
              </Box>
            ) : null}

            {more > 0 ? (
              <Button
                fullWidth
                variant="outlined"
                onClick={showMore}
                data-testid="cover-search-more"
                sx={{ ...action, mt: 1.5 }}
              >
                {tc('bookshelf_cover_search_more')}
              </Button>
            ) : null}

            {online && empty ? (
              <Box
                ref={emptyRef}
                tabIndex={-1}
                data-testid="cover-search-empty"
                sx={{ textAlign: 'center', py: 3, outline: 'none' }}
              >
                <Typography sx={{ fontWeight: 'bold' }}>
                  {nothingAsked
                    ? tc('bookshelf_cover_search_words_needed', [t('search')])
                    : tc('bookshelf_cover_search_none')}
                </Typography>
              </Box>
            ) : null}

            {online && !searching && !failed && silent.length > 0 ? (
              <Typography
                variant="body2"
                color="text.secondary"
                data-testid="cover-search-silent"
                sx={{ mt: 1.5 }}
              >
                {tc('bookshelf_cover_search_some_failed', [
                  silent.map((source) => SOURCE_NAMES[source]).join(', '),
                ])}
              </Typography>
            ) : null}

            <Box
              component="section"
              aria-labelledby={webTitleId}
              data-testid="cover-search-web"
              sx={{
                mt: 3,
                pt: 2,
                borderTop: 1,
                borderColor: 'divider',
                overflowWrap: 'anywhere',
              }}
            >
              <Typography
                id={webTitleId}
                component="h3"
                variant="subtitle1"
                sx={{ fontWeight: 'bold' }}
              >
                {tc('bookshelf_cover_search_web_title')}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2, maxWidth: '65ch' }}>
                {tc('bookshelf_cover_search_web_how', [tc('bookshelf_cover_search_paste')])}
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'stretch' }}>
                <TextField
                  select
                  label={tc('bookshelf_cover_search_engine')}
                  value={engine}
                  onChange={(event) => prefs.getState().setEngine(event.target.value as WebEngine)}
                  slotProps={{ select: { native: true } }}
                  sx={{ flex: '1 1 10rem', maxWidth: { sm: '14rem' } }}
                >
                  {WEB_ENGINES.map((name) => (
                    <option key={name} value={name}>
                      {ENGINE_NAMES[name]}
                    </option>
                  ))}
                </TextField>
                <Button
                  component="a"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="outlined"
                  startIcon={<OpenInNewIcon />}
                  onClick={onLeaving}
                  data-testid="cover-search-link"
                  sx={{ ...action, flex: '1 1 200px', textAlign: 'center' }}
                >
                  {tc('bookshelf_cover_search_web_open', [ENGINE_NAMES[engine]])}
                  <span style={visuallyHidden}> ({tc('bookshelf_cover_search_new_tab')})</span>
                </Button>
                <Button
                  variant="contained"
                  startIcon={<ContentPasteIcon />}
                  onClick={pasteCover}
                  aria-busy={reading || undefined}
                  data-testid="cover-search-paste"
                  sx={{ ...action, flex: '1 1 160px' }}
                >
                  {tc('bookshelf_cover_search_paste')}
                </Button>
              </Box>
              {reading ? <LinearProgress sx={{ mt: 1 }} /> : null}
              {problem !== null ? (
                <Box ref={scrollToIt} sx={{ mt: 1.5 }}>
                  <InlineBanner severity="info" data-testid="cover-search-paste-problem">
                    {pasteProblemText(problem)}
                  </InlineBanner>
                </Box>
              ) : null}
              {layout !== 'phone' ? (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
                  {tc('bookshelf_cover_search_drop_hint')}
                </Typography>
              ) : null}
            </Box>
          </>
        )}
      </Box>
    </Dialog>
  );
}
