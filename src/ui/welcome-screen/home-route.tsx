// Port of the welcome-or-home choice in lib/main.dart. On the web it is made at `/` alone, so deep
// links open as always, and someone who already has books (the trash counts) never sees the welcome.
// Nothing is drawn until the library has answered: neither screen flashes before the other.
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { useAppLibrary, useAppStores } from '../app-shell/app-stores';
import { HomeScreen } from '../home-screen/home-screen';

type View = 'unknown' | 'home' | ComponentType<{ onStart: () => void }>;

export function HomeRoute() {
  const lib = useAppLibrary();
  const { welcome } = useAppStores();
  // Read once: a choice that leaves this page must not turn it into Home on the way out.
  const [view, setView] = useState<View>(() =>
    welcome.getState().showWelcome ? 'unknown' : 'home',
  );
  const started = useRef(false);
  const atHome = view === 'home';

  useEffect(() => {
    if (atHome) return;
    let live = true;
    let reads = 0;
    const read = async () => {
      const mine = ++reads;
      try {
        const rows = await lib.db.select('SELECT EXISTS (SELECT 1 FROM booksTable) AS some');
        if (!live || mine !== reads) return;
        if (Number(rows[0]?.some) === 1) {
          welcome.getState().dismiss();
          setView('home');
          return;
        }
        const { WelcomeScreen } = await import('./welcome-screen');
        if (live && mine === reads) setView(() => WelcomeScreen);
      } catch (e) {
        // Home works without the welcome; it is offered again next time.
        console.warn('Welcome screen not shown', e);
        if (live && mine === reads) setView('home');
      }
    };
    void read();
    // Books can arrive while the welcome is up, e.g. from another tab.
    const unsubscribe = lib.events.subscribe(() => void read());
    return () => {
      live = false;
      unsubscribe();
    };
  }, [atHome, lib, welcome]);

  // "Go to the app" goes away with the welcome: the focus moves to the list's tab.
  useEffect(() => {
    if (!atHome || !started.current) return;
    started.current = false;
    window.scrollTo?.(0, 0);
    document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [atHome]);

  if (view === 'home') return <HomeScreen />;
  if (view === 'unknown') return null;
  const Welcome = view;
  return (
    <Welcome
      onStart={() => {
        welcome.getState().dismiss();
        started.current = true;
        setView('home');
      }}
    />
  );
}
