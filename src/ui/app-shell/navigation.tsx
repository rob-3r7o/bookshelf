// Navigation chrome: bottom bar (phones), rail (tablets), permanent drawer (desktop). All three
// are plain links inside a labelled <nav>, so Tab/Enter, middle click and "open in new tab" work.
import {
  Badge,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Paper,
  useTheme,
} from '@mui/material';
import { Link } from 'react-router';
import { t } from '../../core/i18n/en';
import { BOTTOM_NAV_ITEMS, NAV_ITEMS } from './nav-items';
import type { Section } from './routes';
import { useSectionLink } from './use-section-link';
import { useSyncAttention, withAttention } from './use-auto-sync';

/** Grows with the browser's font size, so the labels are not cut. */
export const BOTTOM_NAV_HEIGHT = 'max(56px, 3.5rem)';
export const ABOVE_BOTTOM_NAV = `calc(${BOTTOM_NAV_HEIGHT} + 16px)`;
const RAIL_WIDTH = 88;
const DRAWER_WIDTH = 256;

/** OpenDyslexic is much wider than the other fonts. */
const useIsWideFont = (): boolean =>
  useTheme().typography.fontFamily?.startsWith('"OpenDyslexic"') === true;

export function BottomNav({ section }: { section: Section }) {
  // In a wide font the letters stop growing sooner.
  const linkTo = useSectionLink();
  const cap = useIsWideFont() ? '4.8vw' : '6vw';
  return (
    <Paper
      component="nav"
      aria-label={t('bookshelf_main_navigation')}
      data-testid="nav-bottom"
      elevation={3}
      sx={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: 'appBar',
        borderRadius: 0,
        containerType: 'inline-size',
      }}
    >
      <BottomNavigation
        showLabels
        value={section}
        sx={{
          height: BOTTOM_NAV_HEIGHT,
          // In large text a long word takes more than its third, and the letters stop growing where
          // three of them would push each other off the screen.
          '& .MuiBottomNavigationAction-root': { minWidth: 'max-content', px: 0.5 },
          '& .MuiBottomNavigationAction-label': {
            fontSize: `min(0.75rem, ${cap})`,
            '&.Mui-selected': { fontSize: `min(0.875rem, ${cap})` },
          },
          // With large text the places are as wide as their words need, and a word that still does
          // not fit (in a wide font such as OpenDyslexic) goes on a second line.
          '@container (max-width: 18rem)': {
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, auto))',
            '& .MuiBottomNavigationAction-root': { minWidth: 0 },
            '& .MuiBottomNavigationAction-label': {
              lineHeight: 1.2,
              textAlign: 'center',
              hyphens: 'auto',
              overflowWrap: 'anywhere',
            },
          },
        }}
      >
        {BOTTOM_NAV_ITEMS.map(({ section: s, path, label, Icon }) => (
          <BottomNavigationAction
            key={s}
            value={s}
            component={Link}
            {...linkTo(path)}
            label={t(label)}
            icon={<Icon />}
            aria-current={s === section ? 'page' : undefined}
          />
        ))}
      </BottomNavigation>
    </Paper>
  );
}

/** Rail (icon above label) from 600 px, permanent drawer (icon beside label) from 1200 px. */
export function SideNav({ section, wide }: { section: Section; wide: boolean }) {
  const linkTo = useSectionLink();
  const attention = useSyncAttention() ? 'settings' : null;
  // With a wide font the rail is a little wider, so that "Discover" and "Statistics" stay whole.
  const rail = useIsWideFont() ? RAIL_WIDTH + 8 : RAIL_WIDTH;
  // In large text it grows with the letters, up to a share of the screen: else most names would be
  // broken into syllables. The drawer has room for them beside each other.
  const width = wide ? DRAWER_WIDTH : `max(${rail}px, min(${rail / 16}rem, 22vw))`;
  return (
    <Drawer
      variant="permanent"
      data-testid={wide ? 'nav-drawer' : 'nav-rail'}
      sx={{
        width,
        flexShrink: 0,
        '& .MuiDrawer-paper': { width, boxSizing: 'border-box', borderRight: 0 },
      }}
    >
      <Box component="nav" aria-label={t('bookshelf_main_navigation')} sx={{ pt: 2 }}>
        <List sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, px: wide ? 2 : 0.5 }}>
          {NAV_ITEMS.map(({ section: s, path, label, Icon }) => (
            <ListItem key={s} disablePadding>
              <ListItemButton
                component={Link}
                {...linkTo(path)}
                selected={s === section}
                aria-label={s === attention ? withAttention(t(label), true) : undefined}
                aria-current={s === section ? 'page' : undefined}
                sx={{
                  borderRadius: 8,
                  flexDirection: wide ? 'row' : 'column',
                  gap: wide ? 0 : 0.25,
                  py: wide ? 1.25 : 1,
                  px: wide ? 2 : 0.25,
                  textAlign: 'center',
                }}
              >
                <ListItemIcon sx={{ minWidth: wide ? 40 : 0, justifyContent: 'center' }}>
                  <Badge color="error" variant="dot" invisible={s !== attention}>
                    <Icon />
                  </Badge>
                </ListItemIcon>
                <ListItemText
                  primary={t(label)}
                  // A long name (German, Greek, large text) is broken rather than cut.
                  sx={{ m: 0, maxWidth: '100%', textAlign: wide ? 'left' : 'center' }}
                  slotProps={{
                    primary: {
                      variant: wide ? 'body1' : 'caption',
                      sx: { display: 'block', hyphens: 'auto', overflowWrap: 'anywhere' },
                    },
                  }}
                />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
      </Box>
    </Drawer>
  );
}
