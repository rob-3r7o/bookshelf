// The shortcuts that work on every screen (inventory §4): "/" opens search, "n" a new book,
// "?" lists them. Rendered once inside the router.
import { useLocation, useNavigate } from 'react-router';
import { paths } from './routes';
import { useShortcut, useShortcutRegistry } from './shortcuts-context';

export function GlobalShortcuts() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { openHelp } = useShortcutRegistry();

  useShortcut(
    '/',
    () => {
      if (pathname !== paths.search) void navigate(paths.search);
    },
    { description: 'search_in_books' },
  );
  useShortcut(
    'n',
    () => {
      if (pathname !== paths.bookNew) void navigate(paths.bookNew);
    },
    { description: 'add_manually' },
  );
  useShortcut('?', openHelp, { description: 'bookshelf_shortcut_help' });
  return null;
}
