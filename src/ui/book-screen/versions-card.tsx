// The other versions of a book's fields, which a merge kept (plans/sync/merge.md): each can be used
// instead of what is shown, or deleted. Loaded only for a book that has one. No Dart counterpart.
import { Box, Button, Divider, Typography } from '@mui/material';
import { useEffect, useId, useRef, type MouseEvent } from 'react';
import { formatDateTime } from '../../core/i18n/dates';
import { t } from '../../core/i18n/en';
import { tm } from '../../core/i18n/merge';
import { chooseVersion, removeVersion, restoreVersion } from '../../logic/actions/version-actions';
import type { Book } from '../../model/book';
import { DartDateTime } from '../../model/dart-date-time';
import type { OtherVersion } from '../../model/other-version';
import { useSnackbar } from '../app-shell/snackbar-context';
import { useRepository } from '../app-shell/use-repository';
import { versionText } from '../common/field-text';
import { bs } from './strings';

export function VersionsCard({
  book,
  onEmpty,
}: {
  book: Book;
  /** The last version is gone, and with it the button that was used. */
  onEmpty: (options: FocusOptions) => void;
}) {
  const repo = useRepository();
  const { notify } = useSnackbar();
  const headingId = useId();
  const id = book.id!;
  const heading = useRef<HTMLHeadingElement>(null);
  /** The buttons of a version go away with it: the heading takes the focus, or what is left. */
  const refocus = useRef<FocusOptions | null>(null);
  const empty = useRef(onEmpty);
  useEffect(() => {
    empty.current = onEmpty;
  });
  useEffect(() => {
    if (refocus.current) heading.current?.focus(refocus.current);
    refocus.current = null;
  }, [book.versions]);
  useEffect(
    () => () => {
      if (refocus.current) empty.current(refocus.current);
    },
    [],
  );

  const act = async (event: MouseEvent, write: () => Promise<boolean>): Promise<boolean> => {
    // After a tap or a click (they have a click count) the page stays at its place.
    refocus.current = { preventScroll: event.detail > 0 };
    try {
      if (await write()) return true;
    } catch (error) {
      console.error('Changing a version failed', error);
    }
    refocus.current = null;
    notify(bs('actionFailed'));
    return false;
  };

  const use = async (event: MouseEvent, version: OtherVersion) => {
    if (await act(event, () => chooseVersion(repo, id, version, Date.now)))
      notify(tm('bookshelf_version_used'));
  };
  const remove = async (event: MouseEvent, version: OtherVersion, index: number) => {
    if (!(await act(event, () => removeVersion(repo, id, version)))) return;
    notify(tm('bookshelf_version_deleted'), {
      action: {
        label: t('bookshelf_undo'),
        onClick: () => {
          restoreVersion(repo, id, version, index).catch((error: unknown) => {
            console.error('Undo failed', error);
            notify(bs('actionFailed'));
          });
        },
      },
    });
  };

  return (
    <section aria-labelledby={headingId} data-testid="versions-card">
      <Typography
        id={headingId}
        ref={heading}
        tabIndex={-1}
        variant="subtitle1"
        component="h2"
        sx={{ fontWeight: 'bold' }}
      >
        {tm('bookshelf_version_title')}
      </Typography>
      <Divider sx={{ mb: 1 }} />
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {tm('bookshelf_version_how')}
      </Typography>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 2, mt: 1.5 }}>
        {book.versions.map((version, i) => (
          <Version
            key={JSON.stringify(version)}
            version={version}
            onUse={(event) => void use(event, version)}
            onRemove={(event) => void remove(event, version, i)}
          />
        ))}
      </Box>
    </section>
  );
}

function Version({
  version,
  onUse,
  onRemove,
}: {
  version: OtherVersion;
  onUse: (event: MouseEvent) => void;
  onRemove: (event: MouseEvent) => void;
}) {
  const id = useId();
  const { name, text } = versionText(version);
  const changed = DartDateTime.tryParse(version.changed);
  return (
    <Box component="li" data-testid="version" sx={{ minWidth: 0 }}>
      <div id={id}>
        <Typography component="h3" variant="body1" sx={{ fontWeight: 'bold' }}>
          {name}
        </Typography>
        {changed && (
          <Typography variant="caption" component="div" sx={{ color: 'text.secondary' }}>
            {tm('bookshelf_version_changed', [formatDateTime(changed)])}
          </Typography>
        )}
      </div>
      <Typography
        component="div"
        // A long text scrolls in its box; Safari lets the keyboard in only with a tab stop.
        ref={(box: HTMLElement | null) => {
          if (box) box.tabIndex = box.scrollHeight > box.clientHeight ? 0 : -1;
        }}
        sx={{
          maxHeight: '15em',
          overflowY: 'auto',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          userSelect: 'text',
          unicodeBidi: 'plaintext',
        }}
      >
        {text}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 0.5, ml: -1 }}>
        <Button onClick={onUse} aria-describedby={id}>
          {tm('bookshelf_version_use')}
        </Button>
        <Button color="error" onClick={onRemove} aria-describedby={id}>
          {tm('bookshelf_version_delete')}
        </Button>
      </Box>
    </Box>
  );
}
