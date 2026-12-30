// The English texts of the Discover pages, which bring this file with them: the app's first script
// has no room for texts that most visits do not show. The other languages have theirs with
// Bookshelf's own (bookshelf-<language>.ts). Whatever is on the screen before Discover is opened,
// such as its name in the navigation, belongs in en.ts.
import { textOr } from './en';

export const discover = {
  bookshelf_discover_about: 'About these suggestions',
  // The pages of Discover: shelves and where they come from, reasons, actions, filters, states.
  bookshelf_discover_shelf_foryou: 'For you',
  bookshelf_discover_shelf_series: 'Next in your series',
  bookshelf_discover_shelf_later: 'Waiting on your shelf',
  bookshelf_discover_shelf_authors: 'More by authors you like',
  bookshelf_discover_shelf_new: 'New and to your taste',
  bookshelf_discover_shelf_climbing: 'Climbing the charts',
  bookshelf_discover_shelf_charts: 'Bestsellers',
  bookshelf_discover_shelf_trending: 'Popular this week',
  bookshelf_discover_shelf_popular: 'Read by many',
  bookshelf_discover_from_foryou: 'From your books and ratings',
  bookshelf_discover_from_series: 'The next book of each series you have started',
  bookshelf_discover_from_later: 'Books you saved for later, the best matches first',
  bookshelf_discover_from_authors: 'Books you do not have yet',
  bookshelf_discover_from_new: 'Out this year or in the two before',
  bookshelf_discover_from_trending: 'Looked up on Open Library',
  bookshelf_discover_from_popular: 'The books most people have read',
  bookshelf_discover_how: 'How it works',
  bookshelf_discover_show_all: 'Show all',
  bookshelf_discover_show_all_of: 'Show all: {}',
  bookshelf_discover_because_liked: 'Because you liked {}',
  bookshelf_discover_because_read: 'Because you read {}',
  bookshelf_discover_because_reading: 'Because you are reading {}',
  bookshelf_discover_because_later: 'Because you want to read {}',
  bookshelf_discover_because_series: 'Book {} of {}',
  bookshelf_discover_because_author: 'Because you like {}',
  bookshelf_discover_because_genre: 'A genre you like: {}',
  bookshelf_discover_because_popular: 'Read by many',
  bookshelf_discover_rank: 'No. {}',
  bookshelf_discover_rank_up: 'No. {} · up {}',
  bookshelf_discover_rank_down: 'No. {} · down {}',
  bookshelf_discover_rank_new: 'No. {} · new',
  bookshelf_discover_chart_place: 'No. {} in the Apple Books chart: {}, {}',
  bookshelf_discover_chart_only_genre: 'In an Apple Books genre chart: {}, {}',
  bookshelf_discover_later_of: 'For later: {}',
  bookshelf_discover_not_interested: 'Not interested',
  bookshelf_discover_not_interested_of: 'Not interested: {}',
  bookshelf_discover_in_library: 'In your library',
  bookshelf_discover_in_library_of: 'In your library: {}',
  bookshelf_discover_added: 'Saved for later: {}',
  bookshelf_discover_present: 'Already in your library: {}',
  bookshelf_discover_undo_changed: 'You have changed this book since, so it stays in your library.',
  bookshelf_discover_hidden: 'Will not be suggested again: {}',
  bookshelf_discover_shown_again: 'Can be suggested again: {}',
  bookshelf_discover_filters: 'Filters',
  bookshelf_discover_remove_filter: 'Remove filter: {}',
  bookshelf_discover_length: 'Length',
  bookshelf_discover_length_short: 'Up to 250 pages',
  bookshelf_discover_length_medium: '251 to 500 pages',
  bookshelf_discover_length_long: 'Over 500 pages',
  bookshelf_discover_years: 'First published',
  bookshelf_discover_years_new: 'Last three years',
  bookshelf_discover_years_recent: 'Since 2000',
  bookshelf_discover_years_modern: '1950 to 1999',
  bookshelf_discover_years_old: 'Before 1950',
  bookshelf_discover_new_authors: 'Only authors new to me',
  bookshelf_discover_country: 'Country of the charts',
  bookshelf_discover_none: 'No books match all of these filters.',
  bookshelf_discover_relax: 'There are some with fewer filters:',
  bookshelf_discover_relax_genre: 'All genres',
  bookshelf_discover_relax_length: 'Any length',
  bookshelf_discover_relax_years: 'Any year',
  bookshelf_discover_relax_authors: 'Authors I know too',
  bookshelf_discover_shelf_empty: 'There is nothing here right now.',
  bookshelf_discover_back_to_discover: 'Back to Discover',
  bookshelf_discover_offline:
    'You are offline. Discover needs the internet the first time; after that it works without it.',
  bookshelf_discover_failed:
    'The suggestions could not be loaded. Check your connection and try again.',
  bookshelf_discover_loading: 'Looking for books for you…',
  bookshelf_discover_charts_failed:
    'The Apple Books charts for this country could not be loaded: {}',
  bookshelf_discover_other_country: 'Choose another country',
  bookshelf_discover_start_empty_title: 'Make these suggestions yours',
  bookshelf_discover_start_empty:
    'Add books you have read and rate them: from then on, this page chooses for you. Until then, here are books that many people love.',
  bookshelf_discover_start_unknown_title: 'What do you like?',
  bookshelf_discover_start_unknown:
    'Your books say little about your taste so far. Rate a few that you have read, or mark favourites, and the suggestions become yours.',
  bookshelf_discover_start_rate: 'Rate your books',
  bookshelf_discover_start_add: 'Add books',
  bookshelf_discover_start_import: 'Import from Goodreads or another app',
  bookshelf_discover_footer: 'Made on this device: nothing about your books is sent anywhere.',
  bookshelf_discover_similar: 'Its readers also liked',
  bookshelf_discover_i_read_it: "I've read it",
  bookshelf_discover_reading_now: 'Reading it now',
  bookshelf_discover_suggest_again: 'Suggest it again',
  bookshelf_discover_is_hidden: 'You said this book does not interest you, so it is not suggested.',
  bookshelf_discover_open_book: 'Open the book in your library',
  bookshelf_discover_source: 'Source: {}',
  bookshelf_discover_more: 'Show more',
  bookshelf_discover_less: 'Show less',
  bookshelf_discover_description_failed: 'The description could not be loaded.',
  bookshelf_discover_ebook_released: 'E-book released: {}',
  bookshelf_discover_on_site: 'See it on {}',
  bookshelf_discover_unknown_title: 'This book is not here any more',
  bookshelf_discover_unknown: 'The suggestions and the charts change, and this book has left them.',
  bookshelf_discover_hidden_title: 'Hidden books',
  bookshelf_discover_hidden_intro:
    'You said that these books do not interest you. They are not suggested, and they tell a little about your taste.',
  bookshelf_discover_hidden_empty:
    'No hidden books. When a suggestion does not interest you, say so: it will be kept here, and you can bring it back.',
  bookshelf_discover_hidden_count: 'Hidden books: {}',
  bookshelf_discover_show_again: 'Show again',
  bookshelf_discover_show_again_of: 'Show again: {}',
  bookshelf_discover_about_how: 'How it works',
  bookshelf_discover_about_how_1:
    'Discover compares your books with what thousands of other readers liked: whoever liked the same books as you often liked these too.',
  bookshelf_discover_about_how_2:
    'Your ratings and favourites count most, and books you finished lately a little more. A low rating or a book you left unfinished counts against similar ones.',
  bookshelf_discover_about_how_3:
    'The genres and authors you like count too, and how many people read a book. The less is known about your taste, the more that last one counts.',
  bookshelf_discover_about_how_4:
    'Books you already have, books in the trash and hidden books are never suggested. A few suggestions change from day to day.',
  bookshelf_discover_about_basis: 'What they rest on now',
  bookshelf_discover_about_basis_books: 'Books in your library: {}',
  bookshelf_discover_about_basis_known: 'Recognised in the catalogue: {}',
  bookshelf_discover_about_basis_strongest: 'The books that count most',
  bookshelf_discover_about_basis_genres: 'Your genres: {}',
  bookshelf_discover_about_basis_nothing: 'Nothing yet: add books you have read and rate them.',
  bookshelf_discover_about_privacy: 'Your privacy',
  bookshelf_discover_about_privacy_1:
    'The suggestions are made on this device. Your books, ratings and lists never leave it.',
  bookshelf_discover_about_privacy_2:
    "What is loaded is the same for everyone: the catalogue and the charts from Bookshelf's own data site.",
  bookshelf_discover_about_privacy_3:
    'Covers and descriptions come from Open Library and Apple when you look at them. Like any website, these see which covers and books your device asks them for, but not the list of your books.',
  bookshelf_discover_about_dates: 'Last updated',
  bookshelf_discover_about_date_catalogue: 'Catalogue of books: {}',
  bookshelf_discover_about_date_charts: 'Charts, {}: {}',
  bookshelf_discover_about_date_trending: 'Popular this week: {}',
  bookshelf_discover_about_date_none: 'not loaded yet',
  bookshelf_discover_about_sources: 'Sources',
  bookshelf_discover_about_source_goodbooks:
    'Ratings: goodbooks-10k by Zygmunt Zając, licence CC BY-SA 4.0, changed for Bookshelf',
  bookshelf_discover_about_source_ol:
    'Books, covers and what is popular this week: Open Library, a project of the Internet Archive',
  bookshelf_discover_about_source_wikidata: 'Titles in other languages: Wikidata, licence CC0',
  bookshelf_discover_about_source_apple: 'Charts, their covers and descriptions: Apple Books',
  bookshelf_discover_shelf_start: 'Good ones to start with',
  bookshelf_discover_updated: 'The suggestions have been updated',
  bookshelf_discover_shelf_start_new: 'New books',
} as const;

export type DiscoverTexts = typeof discover;
export type DiscoverKey = keyof DiscoverTexts;

/** `t` for the texts of this file. */
export const td = (key: DiscoverKey, args?: readonly (string | number)[]): string =>
  textOr(key, discover[key], args);
