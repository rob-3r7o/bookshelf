// The few pages the server shows itself, all on the way back from Google. No script, nothing loaded.
import { CODE_MS } from './protocol.ts';

type Kind = 'code' | 'over' | 'cancelled' | 'failed' | 'not-open' | 'full';

const MESSAGES: Record<Kind, [status: number, title: string, text: string]> = {
  code: [
    200,
    'Type this code in Bookshelf',
    `Go back to the Bookshelf app and type the code there. It is valid for ${CODE_MS / 60_000} minutes.`,
  ],
  over: [
    410,
    'Please start again',
    'This sign-in is no longer valid. Start it again in Bookshelf.',
  ],
  cancelled: [200, 'Not signed in', 'The sign-in was cancelled. You can go back to Bookshelf.'],
  failed: [
    502,
    'That did not work',
    'Google could not confirm the sign-in. Try again in Bookshelf.',
  ],
  'not-open': [
    403,
    'Not open yet',
    'Accounts are being tried out and are not open to everyone yet. Bookshelf works without one.',
  ],
  full: [
    507,
    'No room at the moment',
    'No new accounts can be made now. Bookshelf works without one.',
  ],
};

const escape = (text: string) => text.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`);

export function messagePage(
  kind: Kind,
  shown?: { code: string; mark: string; email: string },
): Response {
  const [status, title, text] = MESSAGES[kind];
  const details = shown
    ? `<p class="code">${shown.code.slice(0, 4)} ${shown.code.slice(4)}</p>
<p>Account: <b>${escape(shown.email)}</b><br>The app shows the same mark: <b>${escape(shown.mark)}</b></p>
<p><b>Did somebody send you here?</b> Then close this page and give the code to nobody: whoever has it gets into your account.</p>`
    : '<p><a href="/settings/account">Back to Bookshelf</a></p>';
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${title}</title><style>
:root{color-scheme:light dark}body{font:1.125rem/1.5 system-ui,sans-serif;max-width:30rem;margin:0 auto;padding:2rem 1rem;overflow-wrap:anywhere}
.code{font-size:2.5rem;font-weight:700;letter-spacing:.05em;user-select:all}</style></head>
<body><main><h1>${title}</h1><p>${text}</p>
${details}</main></body></html>`,
    {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
      },
    },
  );
}
