// Port of lib/main.dart (`main` and `OpenreadsApp`): starts the app with the stored theme and language.
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './app';
import type { DbClient } from './database/db-client';
import { createThemeBloc } from './logic/bloc/theme-bloc/theme-bloc';
import { createLanguageStore } from './logic/language-store';
import { AppThemeProvider } from './ui/app-theme-provider';
import { LanguageStoreContext } from './ui/language-context';

async function start(installTestHooks?: (db: DbClient) => void) {
  const language = createLanguageStore();
  // Before the first render, so that the app never shows in one language and then in another.
  await language.getState().start();
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <LanguageStoreContext value={language}>
        <AppThemeProvider store={createThemeBloc()}>
          <App installTestHooks={installTestHooks} />
        </AppThemeProvider>
      </LanguageStoreContext>
    </React.StrictMode>,
  );
}

// Loaded apart: a static import would keep what the hooks use (the restore code) in the first
// chunk of production builds too.
// (Not `devToolsEnabled`: the bundler drops the import only for a condition it can see here.)
if (import.meta.env.VITE_DEV_TOOLS === '1')
  void import('./dev/test-hooks').then((m) => start(m.installTestHooks));
else void start();
