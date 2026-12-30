// What the privacy page says. Everything in it must be true in the code: the server part (server/,
// sync-worker/), the Content-Security-Policy (public/_headers) and what asks other services. No
// router here: the database gate shows it too, when the library cannot be opened.
import { Box, Link, Typography } from '@mui/material';
import { useId, type ReactNode } from 'react';
import { ta, type AccountKey } from '../../core/i18n/account';

export const ISSUES_URL = 'https://github.com/rob-3r7o/bookshelf/issues';

function Part({ title, children }: { title: AccountKey; children: ReactNode }) {
  const id = useId();
  return (
    <Box component="section" aria-labelledby={id} sx={{ mt: 3 }}>
      <Typography id={id} component="h2" sx={{ fontWeight: 'bold', color: 'primary.main', mb: 1 }}>
        {ta(title)}
      </Typography>
      {children}
    </Box>
  );
}

const Text = ({ id }: { id: AccountKey }) => <Typography sx={{ mt: 1 }}>{ta(id)}</Typography>;

const List = ({ items }: { items: AccountKey[] }) => (
  <Box component="ul" sx={{ m: 0, mt: 1, paddingInlineStart: 3 }}>
    {items.map((item) => (
      <Typography component="li" key={item} sx={{ mb: 0.5 }}>
        {ta(item)}
      </Typography>
    ))}
  </Box>
);

export function PrivacyText() {
  return (
    <Box sx={{ maxWidth: 640, p: 2, overflowWrap: 'anywhere' }}>
      <Typography>{ta('bookshelf_privacy_intro')}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        {ta('bookshelf_privacy_updated')}
      </Typography>

      <Part title="bookshelf_privacy_device_title">
        <Text id="bookshelf_privacy_device_library" />
        <Text id="bookshelf_privacy_device_files" />
      </Part>

      <Part title="bookshelf_privacy_account_title">
        <Text id="bookshelf_privacy_account_asked" />
        <Text id="bookshelf_privacy_server" />
        <List
          items={[
            'bookshelf_privacy_server_number',
            'bookshelf_privacy_server_sessions',
            'bookshelf_privacy_server_attempt',
            'bookshelf_privacy_server_email',
            'bookshelf_privacy_server_address',
          ]}
        />
        <Text id="bookshelf_privacy_server_not" />
        <Text id="bookshelf_privacy_cookies" />
      </Part>

      <Part title="bookshelf_privacy_sync_title">
        <Text id="bookshelf_privacy_sync_what" />
        <Text id="bookshelf_privacy_sync_kept" />
        <Text id="bookshelf_privacy_sync_read" />
        <Text id="bookshelf_privacy_sync_covers" />
        <Text id="bookshelf_privacy_sync_stop" />
      </Part>

      <Part title="bookshelf_privacy_host_title">
        <Text id="bookshelf_privacy_host" />
        <Text id="bookshelf_privacy_host_copies" />
      </Part>

      <Part title="bookshelf_privacy_outside_title">
        <Text id="bookshelf_privacy_outside_how" />
        <List
          items={[
            'bookshelf_privacy_outside_ol',
            'bookshelf_privacy_outside_apple',
            'bookshelf_privacy_outside_shops',
            'bookshelf_privacy_outside_data',
            'bookshelf_privacy_outside_web',
            'bookshelf_privacy_outside_google',
          ]}
        />
      </Part>

      <Part title="bookshelf_privacy_delete_title">
        <Text id="bookshelf_privacy_delete_account" />
        <Text id="bookshelf_privacy_delete_google" />
        <Text id="bookshelf_privacy_delete_device" />
      </Part>

      <Part title="bookshelf_privacy_contact_title">
        <Text id="bookshelf_privacy_contact" />
        <Typography sx={{ mt: 1 }}>
          <Link href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
            {ta('bookshelf_privacy_contact_link')}
          </Link>
        </Typography>
      </Part>
    </Box>
  );
}
