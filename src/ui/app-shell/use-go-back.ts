// "Back" controls (contract 6): step back in the app's own history, or go to a fallback (home by
// default) when the page was opened directly, so Back never leaves the app.
import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { canGoBackInApp, paths } from './routes';

export function useGoBack(fallback: string = paths.home): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    if (canGoBackInApp(window.history.state)) void navigate(-1);
    else void navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}
