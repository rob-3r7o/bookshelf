// How the suggestions come about, in plain words: what they rest on now, what stays on the device,
// how old the data is and whose it is (plans/phase-10.md contract 11). No Dart counterpart.
import { Box, Link as MuiLink, Typography } from '@mui/material';
import { useCallback, useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { td } from '../../core/i18n/discover';
import type { Basis, DataDates, DiscoverState } from '../../logic/discover/contract';
import { paths } from '../app-shell/routes';
import { ScreenAppBar } from '../app-shell/screen-app-bar';
import { useLanguage } from '../language-context';
import { pageSx } from './page-sx';
import { countryName, dayText, genreName } from './suggestion-text';
import { useDiscover, useKeepDiscover } from './use-discover';
import { useShown, type AnswerKind } from './use-shown';
import { usePlace, useVisit, useVisitKey, type Visit } from './visits';

const BASIS: AnswerKind<Basis> = { isEmpty: () => false };

/** A link on a line of its own is at least 24 px high, for the finger. */
const listSx = { m: 0, pl: 2.5, '& a': { py: '2px' } } as const;

function Part({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id} sx={{ mb: 3.5 }}>
      <Typography
        id={id}
        component="h2"
        sx={{ fontSize: '1.125rem', fontWeight: 700, color: 'primary.main', mb: 1 }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  );
}

const Text = ({ children }: { children: ReactNode }) => (
  <Typography sx={{ mb: 1, lineHeight: 1.55 }}>{children}</Typography>
);

export function AboutDiscoverScreen() {
  return <About key={useVisitKey()} />;
}

function About() {
  useKeepDiscover();
  const visit = useVisit();
  usePlace(visit, null);
  const dates = useDiscover((s) => s.dates);
  return (
    <Box sx={pageSx}>
      <ScreenAppBar
        title={td('bookshelf_discover_about')}
        back="always"
        backFallback={paths.discover}
      />
      <Box sx={{ maxWidth: 760, mx: 'auto', px: 'var(--edge)', pt: 2, pb: 6 }}>
        <Part title={td('bookshelf_discover_about_how')}>
          <Text>{td('bookshelf_discover_about_how_1')}</Text>
          <Text>{td('bookshelf_discover_about_how_2')}</Text>
          <Text>{td('bookshelf_discover_about_how_3')}</Text>
          <Text>{td('bookshelf_discover_about_how_4')}</Text>
          <MuiLink component={Link} to={paths.discoverHidden}>
            {td('bookshelf_discover_hidden_title')}
          </MuiLink>
        </Part>
        <BasisPart visit={visit} />
        <Part title={td('bookshelf_discover_about_privacy')}>
          <Text>{td('bookshelf_discover_about_privacy_1')}</Text>
          <Text>{td('bookshelf_discover_about_privacy_2')}</Text>
          <Text>{td('bookshelf_discover_about_privacy_3')}</Text>
        </Part>
        <DatesPart dates={dates} />
        <Part title={td('bookshelf_discover_about_sources')}>
          <Box component="ul" sx={{ ...listSx, '& li': { mb: 1, lineHeight: 1.55 } }}>
            {SOURCES.map(({ text, links }) => (
              <li key={text}>
                {td(text)}
                {links.map(([name, href]) => (
                  <span key={href}>
                    {' '}
                    <MuiLink href={href} target="_blank" rel="noopener noreferrer">
                      {name}
                    </MuiLink>
                  </span>
                ))}
              </li>
            ))}
          </Box>
        </Part>
      </Box>
    </Box>
  );
}

const SOURCES = [
  {
    text: 'bookshelf_discover_about_source_goodbooks',
    links: [
      ['github.com/zygmuntz/goodbooks-10k', 'https://github.com/zygmuntz/goodbooks-10k'],
      ['CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
    ],
  },
  {
    text: 'bookshelf_discover_about_source_ol',
    links: [['openlibrary.org', 'https://openlibrary.org']],
  },
  {
    text: 'bookshelf_discover_about_source_wikidata',
    links: [['wikidata.org', 'https://www.wikidata.org']],
  },
  {
    text: 'bookshelf_discover_about_source_apple',
    links: [['books.apple.com', 'https://books.apple.com']],
  },
] as const;

/** What the engine takes from the library, as it is now. */
function BasisPart({ visit }: { visit: Visit }) {
  const version = useDiscover((s) => s.version);
  const ask = useCallback((state: DiscoverState) => state.basis(), []);
  const { shown } = useShown(visit, String(version), ask, BASIS);
  const basis = shown?.answer;
  return (
    <Part title={td('bookshelf_discover_about_basis')}>
      {basis === undefined ? null : basis.strongest.length === 0 ? (
        <Text>{td('bookshelf_discover_about_basis_nothing')}</Text>
      ) : (
        <Box data-testid="basis">
          <Text>
            {td('bookshelf_discover_about_basis_books', [basis.books])}
            {' · '}
            {td('bookshelf_discover_about_basis_known', [basis.known])}
          </Text>
          {basis.genres.length === 0 ? null : (
            <Text>
              {td('bookshelf_discover_about_basis_genres', [
                basis.genres.map(genreName).join(', '),
              ])}
            </Text>
          )}
          <Text>{td('bookshelf_discover_about_basis_strongest')}</Text>
          <Box component="ul" sx={{ ...listSx, '& li': { mb: 0.5 } }}>
            {basis.strongest.map(({ id, title }) => (
              <li key={id}>
                <MuiLink component={Link} to={paths.book(id)}>
                  <bdi>{title}</bdi>
                </MuiLink>
              </li>
            ))}
          </Box>
        </Box>
      )}
    </Part>
  );
}

function DatesPart({ dates }: { dates: DataDates }) {
  const language = useLanguage((s) => s.active);
  const country = useDiscover((s) => s.country);
  const day = (date: string | null) =>
    date === null ? td('bookshelf_discover_about_date_none') : dayText(date);
  return (
    <Part title={td('bookshelf_discover_about_dates')}>
      <Text>{td('bookshelf_discover_about_date_catalogue', [day(dates.catalogue)])}</Text>
      <Text>
        {td('bookshelf_discover_about_date_charts', [
          countryName(country, language),
          day(dates.charts),
        ])}
      </Text>
      <Text>{td('bookshelf_discover_about_date_trending', [day(dates.trending)])}</Text>
    </Part>
  );
}
