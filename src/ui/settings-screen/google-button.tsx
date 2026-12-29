// "Sign in with Google" after Google's branding rules (developers.google.com/identity/branding-guidelines):
// their colours, light and dark, and the G drawn here, since nothing may be loaded from Google.
import { Button } from '@mui/material';
import { ta } from '../../core/i18n/account';
import { waitingSx } from './waiting-sx';

function GoogleG() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 48 48" width="20" height="20">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/** Google's text, fill and line; under the pointer the line takes the colour of the text. */
const colours = (color: string, fill: string, line: string) => ({
  color,
  backgroundColor: fill,
  borderColor: line,
  '&:hover': { backgroundColor: fill, borderColor: color },
});

export function GoogleButton({ waiting, onClick }: { waiting: boolean; onClick: () => void }) {
  return (
    <Button
      variant="outlined"
      startIcon={<GoogleG />}
      aria-disabled={waiting || undefined}
      onClick={onClick}
      sx={[
        (theme) => ({
          minHeight: 40,
          px: 1.5,
          borderRadius: '4px',
          textTransform: 'none',
          fontFamily: '"Google Sans", Roboto, Arial, sans-serif',
          fontWeight: 500,
          fontSize: '0.875rem',
          lineHeight: '1.25rem',
          letterSpacing: '0.25px',
          // Their white stays white under the pointer; a ring shows the keyboard.
          ...colours('#1f1f1f', '#ffffff', '#747775'),
          '& .MuiButton-startIcon': { marginInlineEnd: '10px', marginInlineStart: 0 },
          '&.Mui-focusVisible': {
            outline: '2px solid',
            outlineColor: (theme.vars ?? theme).palette.primary.main,
            outlineOffset: 2,
          },
          ...theme.applyStyles('dark', colours('#e3e3e3', '#131314', '#8e918f')),
        }),
        waitingSx,
      ]}
    >
      {ta('bookshelf_account_google')}
    </Button>
  );
}
