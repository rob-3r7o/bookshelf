// Port of lib/main.dart (`main` and `OpenreadsApp`): starts the app with the stored theme.
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './app';
import type { DbClient } from './database/db-client';
import { createThemeBloc } from './logic/bloc/theme-bloc/theme-bloc';
import { AppThemeProvider } from './ui/app-theme-provider';

function start(installTestHooks?: (db: DbClient) => void) {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <AppThemeProvider store={createThemeBloc()}>
        <App installTestHooks={installTestHooks} />
      </AppThemeProvider>
    </React.StrictMode>,
  );
}

// Loaded apart: a static import would keep what the hooks use (the restore code) in the first
// chunk of production builds too.
// (Not `devToolsEnabled`: the bundler drops the import only for a condition it can see here.)
if (import.meta.env.VITE_DEV_TOOLS === '1')
  void import('./dev/test-hooks').then((m) => start(m.installTestHooks));
else start();
