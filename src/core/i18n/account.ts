// The English texts of the account page and of the privacy page, which bring this file with them:
// the app's first script has no room for them. The other languages have theirs with Bookshelf's own
// (bookshelf-<language>.ts). The tiles that lead there are in en.ts.
import { textOr } from './en';

export const account = {
  bookshelf_account_optional:
    'An account is optional and Bookshelf works without one. With an account you can sync your books between your devices.',
  bookshelf_account_google: 'Sign in with Google',
  bookshelf_account_privacy_link: 'How Bookshelf handles your data',
  bookshelf_account_signed_out_title: 'You are not signed in',
  bookshelf_account_checking: 'Checking whether you are signed in…',
  bookshelf_account_opening: 'Opening Google…',
  bookshelf_account_code_title: 'Waiting for the code',
  bookshelf_account_code_how:
    'If Google’s page shows an 8-digit code, type it here. The code is valid for 2 minutes.',
  bookshelf_account_code_mark: 'The page with the code shows the same mark: {}',
  bookshelf_account_code_warning: 'Never give this code to anybody.',
  bookshelf_account_code_field: '8-digit code',
  bookshelf_account_code_send: 'Continue',
  bookshelf_account_code_digits: 'The code has 8 digits.',
  bookshelf_account_code_wrong: 'That is not the code. Tries left: {}',
  bookshelf_account_over: 'This sign-in is no longer valid. Please start again.',
  bookshelf_account_full: 'No new accounts can be made at the moment. Bookshelf works without one.',
  bookshelf_account_too_many: 'Too many sign-ins have been started. Try again in a few minutes.',
  bookshelf_account_unavailable:
    'The account service is not available right now. Bookshelf works as always.',
  bookshelf_account_confirm_title: 'Sign in as {}?',
  bookshelf_account_confirm_how: 'Continue only if this is your own Google account.',
  bookshelf_account_confirm_yes: 'Yes, sign in',
  bookshelf_account_confirm_no: 'No, do not sign in',
  bookshelf_account_signed_in: 'You are signed in',
  bookshelf_account_email: 'Google account: {}',
  bookshelf_account_sign_out: 'Sign out',
  bookshelf_account_sign_out_all: 'Sign out on all devices',
  bookshelf_account_signed_out: 'You are signed out. Your books are still on this device.',
  bookshelf_account_signed_out_here:
    'You are signed out on this device, but your other devices were not: your sign-in here had already ended. Sign in again to sign them out.',
  bookshelf_account_signed_out_all:
    'You are signed out on all devices. Your books are still on this device.',
  bookshelf_account_sign_out_other:
    'You were not signed out: this browser is now signed in to another account.',
  bookshelf_account_displaced:
    'A newer sign-in has been started in this browser, in another tab or window. No try was used up. Continue there, or start again here.',
  bookshelf_account_delete: 'Delete account',
  bookshelf_account_delete_title: 'Delete the account?',
  bookshelf_account_delete_body:
    'The account, all its sign-ins and the copies of your library and covers online are deleted, and this device stops syncing. The books on this device stay.',
  bookshelf_account_deleted:
    'Your account has been deleted, with the copies of your library and covers online. Your books are still on this device.',
  bookshelf_account_delete_signed_out:
    'You are signed out, and whether the account was deleted could not be confirmed. If you sign in again you can delete it; if it was already deleted, signing in makes a new, empty one.',
  bookshelf_account_delete_other:
    'Nothing was deleted: this browser is now signed in to another account.',
  bookshelf_account_delete_recent:
    'Nothing was deleted: your last sign-in is more than 10 minutes old. Sign in again, then delete the account.',
  bookshelf_account_sign_in_again: 'Sign in again',

  bookshelf_privacy_updated: 'Last updated: 30 December 2026',
  bookshelf_privacy_intro:
    'Bookshelf has no ads and no analytics. This page says where your data goes.',
  bookshelf_privacy_device_title: 'What stays on your device',
  bookshelf_privacy_device_library:
    'Your books, ratings, notes, covers and settings are kept in this browser, on this device. Bookshelf sends your library to its server only if you start syncing.',
  bookshelf_privacy_device_files:
    'Backups and exports are files that you save or share yourself. The barcode scanner reads the camera picture on your device.',
  bookshelf_privacy_account_title: 'If you sign in with Google',
  bookshelf_privacy_account_asked:
    'An account is optional. Bookshelf asks Google only for your email address and for Google’s number for your account, and keeps none of Google’s tokens.',
  bookshelf_privacy_server: 'The server keeps:',
  bookshelf_privacy_server_number:
    'Google’s number for your account and a random account number of its own, with the date the account was made',
  bookshelf_privacy_server_sessions:
    'for each sign-in, a hash of a random token (not the token itself), with the dates it was made and ends',
  bookshelf_privacy_server_attempt:
    'for a sign-in that is under way, a few one-time values, for a few minutes',
  bookshelf_privacy_server_email:
    'for a sign-in that needs a code, your email address in sealed (encrypted) form, while it waits for the code or for your yes (a few minutes); recovery copies of the database can hold that sealed form for up to 30 days',
  bookshelf_privacy_server_address:
    'your network (IP) address only as a keyed hash, for 10 minutes, to limit how many sign-ins can be started from it',
  bookshelf_privacy_server_not:
    'The server gets no name and no picture, and none of your books unless you start syncing.',
  bookshelf_privacy_cookies:
    'Signing in uses only cookies that it needs: one for the sign-in under way (a few minutes), one that hands your email address to the app (5 minutes) and one that keeps you signed in (400 days, which start anew while you use the app). The app keeps your email address on this device until you sign out, to show it to you.',
  bookshelf_privacy_sync_title: 'If you sync your library',
  bookshelf_privacy_sync_what:
    'A complete copy of your library is sent if anything has changed: when you start syncing, when you press “Sync now”, and, while “Sync automatically” is on for this device, also by itself after changes and when you open the app or come back to it. Then the app also asks the server for changes from your other devices without sending anything. The copy holds all your books, also those in the trash, with ratings, notes, reviews, quotes, genres, tags, reading dates, progress and the other versions kept with a book; your reading goals; and the random numbers of deleted books, with the date. The app’s settings are not sent, and covers only as said below.',
  bookshelf_privacy_sync_kept:
    'The server keeps up to three of the newest copies and the last one of each of the last seven days, 12 MB in all: when that is full, the oldest go first. Older ones are deleted when a new one is saved. It also keeps a random name for each device that syncs, when it was last seen, and how often was synced that day.',
  bookshelf_privacy_sync_read:
    'The copies are not encrypted with a key that only you have: Cloudflare and whoever runs Bookshelf could technically read them. They serve only to sync your devices.',
  bookshelf_privacy_sync_covers:
    'Covers are sent only if you switch on syncing for them under Syncing. Then the pictures of your books’ covers are sent, your own photos too. Choosing or cropping a picture from this device removes what the camera wrote into it; a cover that came with a backup, from Openreads for example, is sent as it is and can still contain when and where it was taken. Each is kept with the random number of its book, at Cloudflare beside your library; it is not encrypted with a key that only you have. They stay until you press “Delete the covers online” or delete the account (recovery copies: up to 30 days): also when you switch covers or syncing off, take a cover off a book or delete the book. A cover that you replace with another is overwritten. An account can have up to 60 MB and 2,000 covers, 1 MB a picture; only the first 40 accounts can sync covers. The server also counts how often they were asked for that day.',
  bookshelf_privacy_sync_stop:
    'If you switch off “Sync automatically”, stop syncing on a device or sign out, the copies stay online. They are deleted with the account.',
  bookshelf_privacy_host_title: 'The host: Cloudflare',
  bookshelf_privacy_host:
    'The site, its server and its database run at Cloudflare. Like every host, it sees your network address and what is asked for, may keep its own logs, and could technically read what the database holds.',
  bookshelf_privacy_host_copies:
    'It also keeps recovery copies of the database for up to 30 days: what has been deleted can still be in them for that long, among it the sealed email address of a sign-in that needed a code.',
  bookshelf_privacy_outside_title: 'Other services',
  bookshelf_privacy_outside_how:
    'Some things come straight from other services to your device. Each of them sees your network address and what it is asked for.',
  bookshelf_privacy_outside_ol:
    'Open Library and the Internet Archive: searches for books (the words or ISBN you type or scan), editions, descriptions, covers and genres; for “Download missing covers” and “Find missing genres”, only when you start them, also the ISBNs and Open Library IDs of your books that lack them',
  bookshelf_privacy_outside_apple:
    'Apple: searches for covers online (ISBN, title and author, or your words), and the covers and descriptions shown in Discover; and what you search for in Open Library when the results do not fit, to find typing mistakes',
  bookshelf_privacy_outside_shops:
    'Amazon, Penguin Random House and Casa del Libro: a cover by the book’s ISBN, when you search for a cover online or download missing covers with the bookshops switched on',
  bookshelf_privacy_outside_data:
    'Bookshelf’s own data site (data.bookshelf-1ep.pages.dev): the catalogue and charts of Discover, files that are the same for every reader',
  bookshelf_privacy_outside_web:
    'DuckDuckGo, Google or Bing: only when you press the button that searches the web for a cover; your words open there in a new tab',
  bookshelf_privacy_outside_google:
    'Google: when you sign in, on Google’s own page and under its rules',
  bookshelf_privacy_delete_title: 'Deleting',
  bookshelf_privacy_delete_account:
    '“Delete account”, under Settings and then Account, removes your account number, Google’s number, all your sign-ins and the copies of your library and of its covers from the server (recovery copies: up to 30 days). Your account ends at once; if the server cannot remove the copies at that moment, it tries again until they are gone. It asks for a sign-in of the last 10 minutes.',
  bookshelf_privacy_delete_google:
    'You can also remove Bookshelf from the connected apps in your Google Account.',
  bookshelf_privacy_delete_device:
    'Deleting the account does not touch the books on your devices. To remove them, delete this site’s data in your browser, or remove the installed app together with its data.',
  bookshelf_privacy_contact_title: 'Contact',
  bookshelf_privacy_contact:
    'Questions and requests go to the issues page of the project on GitHub. It is public: write nothing private there.',
  bookshelf_privacy_contact_link: 'Issues of Bookshelf on GitHub',
} as const;

export type AccountTexts = typeof account;
export type AccountKey = keyof AccountTexts;

/** `t` for the texts of this file. */
export const ta = (key: AccountKey, args?: readonly (string | number)[]): string =>
  textOr(key, account[key], args);
