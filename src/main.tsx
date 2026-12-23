// Port of lib/main.dart (`main` and `OpenreadsApp`): starts the app with the stored theme.
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './app';
import { createThemeBloc } from './logic/bloc/theme-bloc/theme-bloc';
import { AppThemeProvider } from './ui/app-theme-provider';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppThemeProvider store={createThemeBloc()}>
      <App />
    </AppThemeProvider>
  </React.StrictMode>,
);
