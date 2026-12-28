// `/add/search`, which is also where the host sends what another app shared and no service worker took,
// marked with `#shared` (public/_redirects): an older version that is still installed has this page and
// not the others. Words that came by GET are in the address; a picture is lost, and that is said.
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { paths } from '../app-shell/routes';
import { SearchOlScreen } from './search-ol-screen';

export function SearchOlRoute() {
  const { search, hash } = useLocation();
  const navigate = useNavigate();
  const wasShared = hash === '#shared';
  useEffect(() => {
    if (!wasShared) return;
    const to = search ? paths.share + search : `${paths.shareCover}?error=missed`;
    void navigate(to, { replace: true });
  }, [wasShared, search, navigate]);
  return wasShared ? null : <SearchOlScreen />;
}
