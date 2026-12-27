// The English texts of "Search online for the cover", which its dialog brings with it, as Discover
// brings its own (discover.ts): the app's first script has no room for them. The other languages
// have theirs with Bookshelf's own (bookshelf-<language>.ts). Whatever is on the screen before the
// dialog is opened, such as the menu entry, belongs in en.ts.
import { textOr } from './en';

export const coverSearch = {
  bookshelf_cover_search_notice_title: 'Before you search',
  bookshelf_cover_search_notice_sent:
    "To find covers, Bookshelf sends the book's ISBN, and its title and author or the words you type, to:",
  bookshelf_cover_search_notice_web:
    'A web search engine (DuckDuckGo, Google or Bing) gets your words only when you press its button.',
  bookshelf_cover_search_notice_ip:
    'Like any website, they can also see your internet address (IP address).',
  bookshelf_cover_search_field: 'Title, author or ISBN',
  bookshelf_cover_search_searching: 'Searching for covers',
  bookshelf_cover_search_count: 'Covers found: {}',
  bookshelf_cover_search_results: 'Search results',
  bookshelf_cover_search_more: 'Show more covers',
  bookshelf_cover_search_same_isbn: 'Same ISBN',
  bookshelf_cover_search_some_failed: 'No answer from: {}.',
  bookshelf_cover_search_failed:
    'The search did not work. Check your internet connection and try again.',
  bookshelf_cover_search_offline:
    'You are offline. Searching needs an internet connection. You can still paste a picture.',
  bookshelf_cover_search_none: 'No covers found. Try other words, or search the web below.',
  bookshelf_cover_search_words_needed: 'Type a title, an author or an ISBN, then press “{}”.',
  bookshelf_cover_search_web_title: 'Not found? Search the web',
  bookshelf_cover_search_web_how:
    'Search pictures in a new tab. Copy the picture you want (the picture, not its address), come back here and press “{}”.',
  bookshelf_cover_search_engine: 'Search engine',
  bookshelf_cover_search_web_open: 'Search with {}',
  bookshelf_cover_search_new_tab: 'opens in a new tab',
  bookshelf_cover_search_paste: 'Paste cover',
  bookshelf_cover_search_drop_hint: 'You can also paste with the keyboard or drop a picture here.',
  bookshelf_cover_search_paste_empty:
    'There is no picture to paste. Copy a picture first, then press “{}”.',
  bookshelf_cover_search_paste_refused:
    'The browser did not let Bookshelf see what you copied. Press “{}” again and allow it.',
  bookshelf_cover_search_paste_unsupported:
    'This browser cannot paste with this button. Save the picture on your device, then choose “{}” in the cover options. On a computer, you can press Ctrl+V here.',
  bookshelf_cover_search_paste_address:
    'You copied a web address, and that website does not let Bookshelf take the picture. Copy the picture itself, not its address.',
  bookshelf_cover_search_unusable:
    'This picture cannot be used as a cover. Please choose another one.',
  bookshelf_cover_search_download_failed:
    'The cover could not be downloaded. Check your internet connection and try again.',
} as const;

export type CoverSearchTexts = typeof coverSearch;
export type CoverSearchKey = keyof CoverSearchTexts;

/** `t` for the texts of this file. */
export const tc = (key: CoverSearchKey, args?: readonly (string | number)[]): string =>
  textOr(key, coverSearch[key], args);
