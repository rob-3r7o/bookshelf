// Port of assets/translations/en-US.json (Openreads 2.13.0): the English strings the app needs.
//
// Key names and values are the upstream ones, copied verbatim (the test compares them against
// ../openreads when it is present), and the other languages (`languages/*.json`,
// written by scripts/languages.mjs) use the same keys. Plural keys keep upstream's nesting: `day` has `one`/`other` and
// `set_custom_time_title` (Dart's generated `day_set_custom_time_title` is `day.set_custom_time_title`).
// Keys that are not needed yet are added with their screens.
//
// Keys starting with `bookshelf_` exist only in Bookshelf (no upstream equivalent). Those of the
// Discover pages are in discover.ts, which is loaded with them.
import type { DiscoverTexts } from './discover';

export const en = {
  // Home shell
  books_settings: 'Books',
  sort_filter: 'Sort / filter',
  display: 'Display',
  settings: 'Settings',
  statistics: 'Statistics',
  search: 'Search',
  add_book: 'Add book',
  selected: 'Selected',
  add_manually: 'Add book manually',
  // Language
  language: 'Language',
  select_language: 'Select language',
  default_locale: 'System language',
  bookshelf_language_load_failed:
    'The language could not be loaded. Check your connection, reload the page and try again.',
  // Welcome screen. Upstream's first texts name Openreads and its public code, so those are ours.
  bookshelf_welcome_title: 'Welcome to Bookshelf',
  bookshelf_welcome_intro: 'Bookshelf will help you keep track of your books.',
  welcome_1_description_2:
    'It is also a great tool for organizing your personal library in an easy and transparent way.',
  welcome_2_description_1: 'Progress with your readings thanks to awesome and detailed statistics.',
  welcome_2_description_2: 'Challenge yourself to be a better reader.',
  bookshelf_welcome_storage:
    'Your books are saved only in this browser, on this device, so make a backup from time to time.',
  welcome_3_description_3: 'As a bonus you get zero ads and absolutely no tracking!',
  help_to_get_started: 'To help you get started, here are some things you can do',
  start_adding_books: 'Go to the app',
  // Books lists
  books_finished: 'Finished',
  books_in_progress: 'In progress',
  books_for_later: 'For later',
  books_unfinished: 'Unfinished',
  this_list_is_empty_1: 'This list is currently empty.',
  this_list_is_empty_2: 'Click the + button below to add a new book',
  select_all: 'Select all',
  pages_lowercase: 'pages',
  started_on_date: 'Started',
  finished_on_date: 'Finished',
  added_on: 'Added on',
  modified_on: 'Modified on',
  // Open Library, scanner, covers (Phase 3)
  add_search: 'Search in Open Library',
  add_scan: 'Scan a barcode',
  get_cover_from_open_library: "Get cover from Open Library by book's ISBN",
  cover_not_found_in_ol: 'Cover not found in Open Library',
  isbn_cannot_be_empty: 'ISBN cannot be empty',
  cover_still_downloaded: 'Cover is still being downloaded',
  wait_for_downloading_to_finish: 'Wait for downloading to finish',
  save_without_cover: 'Save without the cover',
  edit_current_cover: 'Edit current cover',
  edit_cover: 'Edit cover',
  search_online_for_cover: 'Search online for the cover',
  book_cover: 'book cover',
  warning_yes: "I'm okay with that",
  warning_no: 'Take me back',
  warning_yes_and_dont_show: "I'm okay with that and don't show this again",
  choose_edition: 'Choose edition',
  click_to_add_book_manually: 'Click here to add the book manually',
  no_search_results: 'No results found',
  general_search: 'General',
  editions_lowercase: 'editions',
  published_lowercase: 'published',
  results_lowercase: 'results',
  no_cover: 'No cover',
  only_editions_with_covers: 'Show only editions with covers',
  try_again: 'Try again',
  // Scanner-only strings
  bookshelf_scanner_torch_on: 'Turn torch on',
  bookshelf_scanner_torch_off: 'Turn torch off',
  bookshelf_scanner_close: 'Close scanner',
  bookshelf_scanner_manual_label: 'Type the ISBN instead',
  bookshelf_scanner_invalid_isbn: 'Enter a valid 13-digit ISBN starting with 978 or 979',
  bookshelf_scanner_use: 'Use',
  bookshelf_scanner_scanning: 'Scanning…',
  bookshelf_scanner_scanned: 'Scanned ISBN {}',
  bookshelf_scanner_hint:
    'Not reading yet? Hold the barcode steady inside the frame, turn on the torch if you have one, or type the ISBN below.',
  bookshelf_scanner_preview: 'Camera preview',
  bookshelf_scanner_permission_denied:
    'Camera permission was denied. Allow camera access for this site in your browser settings, or type the ISBN below.',
  bookshelf_scanner_no_camera:
    'No usable camera was found on this device. Type the ISBN below instead.',
  bookshelf_scanner_unsupported:
    'Camera access is not available here (it needs HTTPS). Type the ISBN below instead.',
  bookshelf_scanner_failed: 'The camera could not be started. Type the ISBN below instead.',
  bookshelf_scanner_decoder_failed:
    'The barcode reader could not be loaded. Check your connection and reload, or type the ISBN below.',
  bookshelf_scanner_capture_failed:
    'The camera picture could not be read by the barcode reader on this device. Type the ISBN below instead.',
  enter_publication_year: 'Publication year',
  // Sort and filter sheet
  sort_by: 'Sort by',
  title: 'Title',
  author: 'Author',
  rating: 'Rating',
  pages_uppercase: 'Pages',
  start_date: 'Start date',
  finish_date: 'Finish date',
  publisher: 'Publisher',
  date_added: 'Date added',
  date_modified: 'Date modified',
  ignore_leading_articles: 'Ignore leading articles (The, Der, Le…)',
  only_favourite: 'Only favourite',
  filter_by_book_format: 'Filter by book format',
  book_format_all: 'All book formats',
  book_format_paperback_plural: 'Paperback books',
  book_format_hardcover_plural: 'Hardcover books',
  book_format_ebook_plural: 'E-books',
  book_format_audiobook_plural: 'Audiobooks',
  filter_by_finish_year: 'Filter by finish year',
  filter_by_tags: 'Filter by tags',
  only_books_with_all_tags: 'Only books with all selected tags',
  filter_out_selected_tags: 'Filter out selected tags',
  // Bulk edit
  change_book_format: 'Change books format',
  change_books_publisher: 'Change books publisher',
  change_books_author: 'Change books author',
  delete_books: 'Delete books',
  delete_books_question: 'Delete selected books?',
  enter_author: 'Enter the author',
  enter_publisher: 'Enter the publisher',
  book_format_paperback: 'Paperback',
  book_format_hardcover: 'Hardcover',
  book_format_ebook: 'E-book',
  book_format_audiobook: 'Audiobook',
  update_successful_message: 'Updated successfully!',
  bulk_update_unsuccessful_message: 'Could not update books details',
  save: 'Save',
  yes: 'Yes',
  no: 'No',
  // Search and trash
  search_in_books: 'Search in your books',
  deleted_books: 'Deleted books',
  no_deleted_books: "You don't have any deleted books",
  // Display screen
  list: 'List',
  compact_list: 'Compact list',
  grid: 'Grid',
  detailed_grid: 'Detailed grid',
  grid_size: 'Grid size',
  show_book_format: 'Show book format',
  show_sort_attributes: 'Show sort attributes',
  show_number_of_books: 'Show number of books on top of the list',
  show_title_over_cover: 'Show title over cover',
  display_tags: 'Show tags',
  // Book screen
  book_status_finished: 'Finished',
  book_status_in_progress: 'In progress',
  book_status_for_later: 'For later',
  book_status_unfinished: 'Unfinished',
  start_reading: 'Start',
  finish_reading: 'Finish',
  your_rating: 'Your rating',
  rate_book: 'Rate this book',
  skip: 'Skip',
  book_format: 'Book format',
  isbn: 'ISBN',
  open_library_ID: 'Open Library ID',
  description: 'Description',
  my_review: 'My review',
  notes: 'Notes',
  read_x_times: 'Read {} times',
  day: {
    set_custom_time_title: 'Days',
    one: '{} day',
    other: '{} days',
  },
  edit_book: 'Edit book',
  duplicate_book: 'Duplicate book',
  copy_book: 'copy',
  delete_book: 'Delete book',
  delete_book_question: 'Delete this book?',
  restore_book: 'Restore book',
  restore_book_question: 'Restore this book?',
  delete_permanently: 'Delete book permanently',
  delete_perm_question: 'Delete this book permanently?',
  // Add / edit book
  add_new_book: 'Add new book',
  enter_title: 'Enter the title',
  enter_subtitle: 'Enter the subtitle',
  add_additional_reading_time: 'Capture reading',
  select_start_date: 'Select reading start date',
  select_finish_date: 'Select reading finish date',
  set_custom_reading_time: 'Set custom reading time',
  hour: {
    set_custom_time_title: 'Hours',
    one: '{} hour',
    other: '{} hours',
  },
  minute: {
    set_custom_time_title: 'Minutes',
    one: '{} minute',
    other: '{} minutes',
  },
  ok: 'OK',
  cancel: 'Cancel',
  enter_pages: 'Number of pages',
  enter_description: 'Enter the description',
  enter_tags: 'Tags',
  title_cannot_be_empty: 'Title cannot be empty',
  author_cannot_be_empty: 'Author cannot be empty',
  finish_date_before_start: 'Finish date cannot be before start date',
  click_to_add_cover: 'Click to add cover',
  load_cover_from_phone: 'Load cover from your device',
  // Bookshelf only (no Dart equivalent)
  bookshelf_filtered_empty: 'No books match the current filters.',
  bookshelf_clear_filters: 'Clear filters',
  bookshelf_unsaved_changes_title: 'Discard changes?',
  bookshelf_unsaved_changes_body: 'Your changes are not saved and will be lost.',
  bookshelf_unsaved_discard: 'Discard',
  bookshelf_unsaved_keep: 'Keep editing',
  bookshelf_remove_cover: 'Remove cover',
  bookshelf_not_found: 'This book does not exist (it may have been deleted).',
  bookshelf_go_home: 'Back to your books',
  bookshelf_aria_sort_direction: 'Sort direction',
  bookshelf_aria_clear_field: 'Clear field',
  bookshelf_aria_remove_tag: 'Remove tag {}',
  bookshelf_aria_favourite: 'Favourite',
  bookshelf_db_opening: 'Opening your library',
  bookshelf_db_in_use_title: 'Bookshelf is open in another tab',
  bookshelf_db_in_use_body: 'Close it there, then try again here.',
  bookshelf_db_private:
    "Bookshelf can't store your library in this browser window (private browsing?). Open it in a normal window.",
  bookshelf_db_unavailable: 'Local storage is not available in this browser: {}',
  bookshelf_db_failed: 'Your library could not be opened: {}',
  bookshelf_app_name: 'Bookshelf',
  bookshelf_trash: 'Trash',
  bookshelf_more_actions: 'More actions',
  bookshelf_main_navigation: 'Main navigation',
  bookshelf_screen_pending: 'This screen has not been built yet.',
  bookshelf_page_not_found: 'This page does not exist.',
  bookshelf_back: 'Back',
  bookshelf_close: 'Close',
  bookshelf_shortcuts_title: 'Keyboard shortcuts',
  bookshelf_book_count: '{} books',
  bookshelf_selected_count: '{} selected',
  bookshelf_selected_hidden: '({} not visible)',
  bookshelf_clear_selection: 'Clear selection',
  bookshelf_select_book: 'Select {}',
  bookshelf_aria_book_list: 'Books in this list',
  bookshelf_sort_ascending: 'Ascending',
  bookshelf_sort_descending: 'Descending',
  bookshelf_filters_active: 'Filters are active',
  bookshelf_bulk_hidden_note:
    'This also applies to {} selected books that are not visible with the current list and filters.',
  bookshelf_publisher_cannot_be_empty: 'Publisher cannot be empty',
  bookshelf_shortcut_help: 'Show keyboard shortcuts',
  bookshelf_show_full_text: 'Show full text',
  bookshelf_loading: 'Loading…',
  bookshelf_screen_load_failed:
    'This page could not be loaded. Check your connection and try again.',
  bookshelf_screen_crashed: 'Something went wrong on this page.',
  bookshelf_loading_book: 'Loading book',
  bookshelf_action_failed: 'Could not save the change. Please try again.',
  bookshelf_load_failed: 'Could not load this book.',
  bookshelf_no_books_found: 'No books found.',
  bookshelf_search_results: 'Search results',
  bookshelf_loading_deleted_books: 'Loading deleted books',
  bookshelf_deleted_books_load_failed: 'Could not load the deleted books.',
  bookshelf_loading_books: 'Loading books',
  bookshelf_books_load_failed: 'Could not load these books.',
  /** Snackbar when the draft could not be written; the draft is kept. */
  bookshelf_save_failed: 'Could not save the book. Your changes are kept; please try again.',
  /** Accessible name of the busy indicator on the Save button. */
  bookshelf_saving: 'Saving',
  /** Conflict dialog (contract 3): the stored book changed after the form was opened. */
  bookshelf_conflict_title: 'This book was changed meanwhile',
  bookshelf_conflict_body:
    'The stored book changed after you opened it. Overwrite it with your edits, or reload it and discard your edits.',
  bookshelf_conflict_reload: 'Reload book',
  bookshelf_conflict_overwrite: 'Overwrite',
  /** The book vanished (deleted for good) while it was being edited. */
  bookshelf_missing_title: 'This book no longer exists',
  bookshelf_missing_body:
    'It was deleted while you were editing it. Your edits are still on this page, so you can copy what you need.',
  /** Label of the status radio group. */
  bookshelf_status_label: 'Status',
  bookshelf_rating_star: '1 Star',
  bookshelf_rating_stars: '{} Stars',
  bookshelf_rating_none: 'No rating',
  bookshelf_clear_rating: 'Clear rating',
  /** Heading of one captured reading, "Reading 2". */
  bookshelf_reading_heading: 'Reading {}',
  bookshelf_remove_reading: 'Remove reading {}',
  /** "Clear Title", "Clear Start date": the clear button of a field. */
  bookshelf_clear_named: 'Clear {}',
  bookshelf_clear_reading_time: 'Clear custom reading time',
  bookshelf_add_tag: 'Add tag',
  bookshelf_tags_selected: 'Selected tags',
  bookshelf_change_cover: 'Change cover',
  bookshelf_cover_preparing: 'Preparing the cover',
  bookshelf_cover_unreadable: 'This file could not be used as a cover. Please choose an image.',
  bookshelf_cover_preview: 'Cover preview',
  /** Cover section heading for screen readers. */
  bookshelf_cover_section: 'Cover',
  // P3-5 search
  bookshelf_ol_search_label: 'Search Open Library',
  bookshelf_ol_search_type: 'Search by',
  bookshelf_ol_searching: 'Searching Open Library',
  bookshelf_ol_load_more: 'Load more',
  bookshelf_ol_loading_more: 'Loading more results',
  /** Offline: shown instead of a spinner, the manual form stays available. */
  bookshelf_ol_offline: 'You are offline. Open Library needs an internet connection.',
  bookshelf_ol_unreachable:
    'Could not reach Open Library. Check your internet connection and try again.',
  bookshelf_ol_busy: 'Open Library is busy right now. Please try again later.',
  bookshelf_ol_error: 'Open Library did not answer as expected. Please try again.',
  // P3-9 covers
  bookshelf_cover_options: 'Cover options',
  bookshelf_cover_downloading: 'Downloading the cover',
  bookshelf_cover_load_failed: 'The current cover could not be read.',
  bookshelf_crop_loading: 'Loading the image',
  bookshelf_crop_rotate_left: 'Rotate left',
  bookshelf_crop_rotate_right: 'Rotate right',
  bookshelf_crop_shape: 'Crop shape',
  bookshelf_crop_free: 'Free',
  bookshelf_crop_original: 'Original',
  bookshelf_crop_ratio_1_1: '1:1',
  bookshelf_crop_ratio_2_3: '2:3',
  bookshelf_crop_ratio_3_4: '3:4',
  bookshelf_crop_apply: 'Apply',
  bookshelf_crop_area: 'Crop area. Arrow keys move it; Shift moves it further.',
  bookshelf_crop_handle_nw: 'Resize from the top left corner',
  bookshelf_crop_handle_n: 'Resize from the top edge',
  bookshelf_crop_handle_ne: 'Resize from the top right corner',
  bookshelf_crop_handle_e: 'Resize from the right edge',
  bookshelf_crop_handle_se: 'Resize from the bottom right corner',
  bookshelf_crop_handle_s: 'Resize from the bottom edge',
  bookshelf_crop_handle_sw: 'Resize from the bottom left corner',
  bookshelf_crop_handle_w: 'Resize from the left edge',
  // P3-6 editions
  bookshelf_editions_list: 'Editions',
  bookshelf_editions_loading: 'Loading editions',
  bookshelf_editions_untitled: 'Untitled edition',
  bookshelf_editions_count: '{} editions shown',
  bookshelf_editions_count_of: '{} of {} editions shown',
  bookshelf_editions_empty: 'Open Library lists no editions of this book.',
  bookshelf_editions_no_covers: 'No edition of this book has a cover.',
  bookshelf_editions_no_covers_yet: 'None of the editions loaded so far has a cover.',
  bookshelf_editions_not_found: 'Open Library does not know this book.',
  // P3-7 form
  bookshelf_form_cover_failed: 'The cover could not be downloaded. You can still add one yourself.',
  // P3-15 editions covers
  bookshelf_cover_editions: 'Covers from other editions',
  bookshelf_cover_editions_no_id:
    'To find other editions, enter an ISBN or an Open Library ID for this book first.',
  bookshelf_cover_editions_finding: 'Looking for the book',
  // Search online for the cover (P11-2)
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
  // P4-8a statistics and year summary (upstream strings retain their original keys).
  add_books_and_come_back: 'Add some books and come here again',
  add_pages_goal: 'Add pages goal?',
  all_books_by_status: 'All books by status',
  all_ratings: 'All',
  all_years: 'All',
  april_short: 'Apr',
  are_you_sure: 'Are you sure?',
  august_short: 'Aug',
  average_pages: 'Average number of pages',
  average_rating: 'Average rating',
  average_reading_time: 'Average reading time',
  book_format_paper_plural: 'Paper books',
  books_challenge: 'Finished books challenge',
  books_lowercase: 'books',
  click_here_to_set_challenge: 'Click here to set the yearly challenge',
  customize: 'Customize',
  december_short: 'Dec',
  export_successful: 'Export successful',
  fastest_book: 'Fastest read book',
  february_short: 'Feb',
  finished_books: 'Finished books',
  finished_books_by_month: 'Finished books by month',
  finished_pages: 'Finished pages',
  finished_pages_by_month: 'Finished pages by month',
  hide_rereads: 'Hide re-reads',
  internal_error: 'An internal error occurred. Please try again and report a bug',
  january_short: 'Jan',
  july_short: 'Jul',
  june_short: 'Jun',
  longest_book: 'Longest book',
  march_short: 'Mar',
  may_short: 'May',
  my_year_in_books: 'My year in books',
  november_short: 'Nov',
  october_short: 'Oct',
  only_books_with_covers: 'Show only books with covers',
  pages_challenge: 'Finished pages challenge',
  reading_goal: 'Reading goal',
  reading_goal_change_warning: 'Your current goal will be changed.',
  september_short: 'Sep',
  share: 'Share',
  share_year_in_books: 'Share your year in books',
  shortest_book: 'Shortest book',
  slowest_book: 'Slowest read book',
  theme_mode_dark: 'Dark mode',
  theme_mode_light: 'Light mode',
  // Bookshelf-only Phase 4 copy.
  bookshelf_stats_loading: 'Loading statistics',
  bookshelf_stats_updating: 'Updating statistics…',
  bookshelf_stats_retry: 'Retry loading statistics',
  bookshelf_stats_error: 'Statistics could not be loaded.',
  bookshelf_stats_no_dated_readings: 'There are no finished readings for this year.',
  bookshelf_stats_all_explanation:
    'Only books currently marked Finished count. All counts each reading with a finish date and adds one for a book with no readings. Unfinished readings add nothing to these totals.',
  bookshelf_stats_select_year: 'Statistics year',
  bookshelf_stats_invalid_year: 'That statistics year is unavailable. Showing all years.',
  bookshelf_stats_chart_data_show: 'Show monthly data table',
  bookshelf_stats_chart_data_hide: 'Hide monthly data table',
  bookshelf_stats_chart_month: 'Month',
  bookshelf_stats_chart_format: 'Format',
  bookshelf_stats_chart_total: 'Total',
  bookshelf_month_january: 'January',
  bookshelf_month_february: 'February',
  bookshelf_month_march: 'March',
  bookshelf_month_april: 'April',
  bookshelf_month_may: 'May',
  bookshelf_month_june: 'June',
  bookshelf_month_july: 'July',
  bookshelf_month_august: 'August',
  bookshelf_month_september: 'September',
  bookshelf_month_october: 'October',
  bookshelf_month_november: 'November',
  bookshelf_month_december: 'December',
  bookshelf_stats_chart_inspect: '{}: Paper books {}, E-books {}, Audiobooks {}, total {}.',
  bookshelf_stats_chart_pages_empty:
    'Monthly page totals are zero for every format. Books without a page count add no pages.',
  bookshelf_stats_chart_empty: 'No finished readings are recorded in these months.',
  bookshelf_stats_chart_accessible_summary:
    '{} monthly chart. Use the arrow keys to inspect months, or open the data table for all values.',
  bookshelf_stats_chart_books_explanation:
    'Each finished reading counts once in its finish month, grouped by book format. Re-reads count separately.',
  bookshelf_stats_chart_pages_explanation:
    'Each reading uses the book’s current page count. Positive format totals stack above zero and negative totals below zero.',
  bookshelf_stats_status_explanation:
    'Status counts show each book’s current status; they do not represent status history.',
  bookshelf_goal_set: 'Set goal',
  bookshelf_goal_edit: 'Edit goal',
  bookshelf_goal_increase_books: 'Increase books goal',
  bookshelf_goal_decrease_books: 'Decrease books goal',
  bookshelf_goal_increase_pages: 'Increase pages goal',
  bookshelf_goal_decrease_pages: 'Decrease pages goal',
  bookshelf_goal_valid_range: 'Enter a whole number from 0 to 999999.',
  bookshelf_goal_save_failed: 'Could not save the goal. Your changes are kept; please try again.',
  bookshelf_goal_restored_conflict:
    'The library changed while you were editing this goal. Reload the current goals before trying again.',
  bookshelf_goal_progress: '{} of {}',
  bookshelf_goal_percentage: '{}%',
  bookshelf_goal_on_schedule: 'On schedule',
  bookshelf_goal_ahead: '{} ahead of schedule (expected by today: {})',
  bookshelf_goal_behind: '{} behind schedule (expected by today: {})',
  bookshelf_compare_with: 'Compare with',
  bookshelf_compare_none: 'No other year',
  bookshelf_compare_title: '{} compared with {}',
  bookshelf_compare_difference: 'Difference',
  bookshelf_compare_so_far: 'Finished books up to this day of the year',
  bookshelf_goal_attained: 'Goal attained',
  bookshelf_summary_filtered_count: 'Matching readings: {}',
  bookshelf_summary_shown_count: 'Poster tiles: {} of {} matching readings',
  bookshelf_summary_tile_limit:
    'The poster shows up to 52 matching readings. Totals include the full year.',
  bookshelf_summary_cover_filter_help:
    'Matches books marked as having a cover. If a cover file cannot be read, its title is shown instead.',
  bookshelf_summary_download_png: 'Download PNG',
  bookshelf_summary_prepare_image: 'Prepare image',
  bookshelf_summary_preparing: 'Preparing poster image',
  bookshelf_summary_image_ready: 'Poster image is ready',
  bookshelf_summary_export_failed: 'The poster could not be prepared. Try again.',
  bookshelf_summary_share_failed: 'Sharing failed. Try sharing again or download the PNG.',
  bookshelf_summary_sort_ascending: 'Oldest or lowest first',
  bookshelf_summary_sort_descending: 'Newest or highest first',
  bookshelf_summary_no_matching_covers: 'No books with covers match these options.',
  bookshelf_summary_reset_filters: 'Reset options',
  bookshelf_summary_preview: 'Year summary poster preview',
  bookshelf_summary_year_unavailable:
    'This year is unavailable. Return to statistics to select a year.',
  bookshelf_summary_no_matches: 'No finished readings match these options.',
  bookshelf_summary_sort_direction: 'Sort direction',
  bookshelf_summary_image_theme: 'Poster theme',
  bookshelf_summary_brand: 'Bookshelf',
  // P5A-1 settings, About and default format (upstream strings).
  app: 'App',
  apperance: 'Appearance',
  about: 'About',
  version: 'Version',
  source_code: 'Source code',
  source_code_description: 'See on GitHub',
  licence: 'Licence',
  default_books_format: 'Default books format',
  tabs_order: 'Book lists order',
  set_default_tags: 'Default tags for new books',
  add_new_default_tag: 'Add new default tag:',
  download_missing_covers: 'Download missing covers',
  backup_and_restore: 'Backup and restore',
  // Appearance and accent.
  theme_mode: 'App theme mode',
  select_theme_mode: 'Select theme mode',
  theme_mode_system: 'Follow system mode',
  dark_mode_style: 'Dark mode style',
  dark_mode_natural: 'Natural dark mode',
  dark_mode_amoled: 'AMOLED dark mode',
  font: 'Font',
  select_font: 'Select font',
  font_default: 'System default font',
  rating_type: 'Rating display type',
  seletct_rating_type: 'Select rating display type',
  rating_as_bar: 'Rating as stars',
  rating_as_number: 'Rating as number',
  accent_color: 'Accent color',
  select_accent_color: 'Select accent color',
  select_color: 'Select color',
  standard_color: 'Standard',
  custom_color: 'Custom',
  // Backup, restore and CSV.
  backup: 'Backup',
  openreads_backup: 'Openreads backup',
  create_local_backup: 'Create local backup',
  create_local_backup_description: 'Backup books to your device',
  backup_successfull: 'Backup successful',
  backup_not_valid: 'This is not a valid Openreads backup',
  restore_backup: 'Restore backup',
  restore_backup_description_1: 'Restore books from your device.',
  restore_backup_description_2: 'Works for backups not older than from v1.14.2',
  restore_backup_alert_content: 'This will delete all your current books and challenges!',
  restore_successfull: 'Restoration successful',
  csv: 'CSV',
  export_csv: 'Export books as a CSV file',
  export_csv_description_1: 'Covers are not exported',
  import_csv: 'Import Openreads CSV',
  import_goodreads_csv: 'Import Goodreads CSV',
  import_bookwyrm_csv: 'Import BookWyrm CSV',
  import_storygraph_csv: 'Import StoryGraph CSV',
  choose_not_finished_shelf: 'Choose a shelf with not finished books:',
  import_successful: 'Import successful',
  csv_not_valid: 'This CSV file does not match the selected import',
  // Missing covers.
  download_missing_covers_explanation: 'Download missing covers for books that have ISBN set',
  downloaded_covers: 'Downloaded covers:',
  start_button: 'START',
  try_downloading_covers: 'Do you want to try downloading missing covers for imported books?',
  // About and licences (Bookshelf only from here on).
  bookshelf_licence_name: 'GNU General Public License v2.0',
  bookshelf_third_party_licences: 'Third-party licences',
  bookshelf_licences_load_failed: 'Could not load the licences.',
  bookshelf_licences_notice: 'Notice',
  bookshelf_based_on_openreads: 'Based on Openreads',
  bookshelf_openreads_repository: 'Openreads source code',
  bookshelf_openreads_sponsor: 'Sponsor the author of Openreads',
  // Diagnostics page. The report it copies is English in every language and is not here.
  bookshelf_diagnostics_title: 'Diagnostics',
  bookshelf_diagnostics_tile: 'Check that your data is safe',
  bookshelf_diagnostics_intro:
    'Check that your data is safe. If something goes wrong, copy the report and send it with your question. It has facts about the app and numbers only: no titles or other details of your books.',
  bookshelf_diagnostics_app_heading: 'This app',
  bookshelf_diagnostics_browser: 'Browser',
  bookshelf_diagnostics_opened_as: 'Opened as',
  bookshelf_diagnostics_installed: 'Installed app',
  bookshelf_diagnostics_tab: 'Browser tab',
  bookshelf_diagnostics_connection: 'Connection',
  bookshelf_diagnostics_online: 'Online',
  bookshelf_diagnostics_offline: 'Offline',
  bookshelf_diagnostics_offline_use: 'Use without internet',
  bookshelf_diagnostics_offline_ready: 'Ready',
  bookshelf_diagnostics_offline_not_ready: 'Not ready yet',
  bookshelf_diagnostics_storage_used: 'Space used',
  bookshelf_diagnostics_storage_available: 'Space available',
  bookshelf_diagnostics_ask: 'Ask the browser to keep my data',
  bookshelf_diagnostics_ask_refused:
    'The browser did not agree. Installing the app can help. Keep a backup.',
  bookshelf_diagnostics_library_heading: 'Your library',
  bookshelf_diagnostics_books: 'Books',
  bookshelf_diagnostics_covers_expected: 'Books with a cover',
  bookshelf_diagnostics_covers_missing: 'Cover pictures missing',
  bookshelf_diagnostics_goals: 'Reading goals',
  bookshelf_diagnostics_check_heading: 'Database check',
  bookshelf_diagnostics_check_about: 'Looks for damage where your books are stored.',
  bookshelf_diagnostics_check: 'Check the database',
  bookshelf_diagnostics_check_running: 'Checking the database…',
  bookshelf_diagnostics_check_ok: 'OK. No problems were found.',
  bookshelf_diagnostics_check_problems: 'Problems were found. Make a backup now.',
  bookshelf_diagnostics_check_failed: 'The check could not be run. Reload the page and try again.',
  bookshelf_diagnostics_report_heading: 'Report',
  bookshelf_diagnostics_copy: 'Copy report',
  bookshelf_diagnostics_copied: 'Report copied.',
  bookshelf_diagnostics_copy_failed:
    'The report could not be copied. Select the text below and copy it.',
  bookshelf_diagnostics_report_label: 'Report text',
  bookshelf_diagnostics_checking: 'Checking…',
  bookshelf_diagnostics_unavailable: 'Not available',
  // List order. Position announcement: list name, new position, number of lists.
  bookshelf_move_up: 'Move {} up',
  bookshelf_move_down: 'Move {} down',
  bookshelf_drag_to_reorder: 'Drag to reorder {}',
  bookshelf_moved_to_position: '{} moved to position {} of {}',
  // Default tags: announced after a change. The tag.
  bookshelf_default_tag_added: 'Tag {} added',
  bookshelf_default_tag_removed: 'Tag {} removed',
  // Accent colour and fonts.
  bookshelf_default_color: 'Default color',
  // The standard accent colours (Flutter's `Colors.primaries` and grey).
  bookshelf_color_red: 'Red',
  bookshelf_color_pink: 'Pink',
  bookshelf_color_purple: 'Purple',
  bookshelf_color_deep_purple: 'Deep purple',
  bookshelf_color_indigo: 'Indigo',
  bookshelf_color_blue: 'Blue',
  bookshelf_color_light_blue: 'Light blue',
  bookshelf_color_cyan: 'Cyan',
  bookshelf_color_teal: 'Teal',
  bookshelf_color_green: 'Green',
  bookshelf_color_light_green: 'Light green',
  bookshelf_color_lime: 'Lime',
  bookshelf_color_yellow: 'Yellow',
  bookshelf_color_amber: 'Amber',
  bookshelf_color_orange: 'Orange',
  bookshelf_color_deep_orange: 'Deep orange',
  bookshelf_color_brown: 'Brown',
  bookshelf_color_blue_grey: 'Blue grey',
  bookshelf_color_grey: 'Grey',
  bookshelf_hex_color: 'Color code',
  bookshelf_invalid_hex_color: 'Enter a color code such as #6750A4.',
  bookshelf_font_loading: 'Loading font…',
  bookshelf_font_not_offline: 'This font is not available offline yet.',
  bookshelf_font_load_failed: 'This font could not be loaded.',
  // Storage status.
  bookshelf_storage_title: 'Storage',
  bookshelf_storage_granted:
    'Your browser has agreed not to delete your library on its own. Keep a backup anyway.',
  bookshelf_storage_denied:
    'Your browser may delete your library to free up space. Back up regularly.',
  bookshelf_storage_unsupported:
    'This browser cannot promise to keep your library. Back up regularly.',
  // Running jobs.
  bookshelf_creating_backup: 'Creating the backup…',
  bookshelf_exporting_csv: 'Creating the CSV file…',
  bookshelf_restoring: 'Restoring. Keep this page open.',
  bookshelf_reading_file: 'Reading the file…',
  bookshelf_importing: 'Importing. Keep this page open.',
  // The ready file. Browsers do not say whether it was really kept.
  bookshelf_backup_created:
    'Backup file created. After downloading or sharing it, check that it was saved.',
  bookshelf_csv_created:
    'CSV file created. After downloading or sharing it, check that it was saved.',
  bookshelf_download: 'Download',
  bookshelf_create_again: 'Create again',
  bookshelf_share_failed: 'Your browser could not share this file. Download it instead.',
  bookshelf_file_outdated: 'Your library changed since this file was created.',
  bookshelf_report_books: 'Books: {}',
  bookshelf_report_covers: 'Covers: {}',
  bookshelf_backup_missing_covers: 'Covers that could not be read and are not in the backup: {}',
  // Restore: confirmation (file name; number of books now), safety copy (its date) and report.
  bookshelf_restore_confirm_file: 'Restore "{}"? Books in your library now: {}.',
  bookshelf_restore_confirm_safety_copy:
    'Restore the safety copy from {}? Books in your library now: {}.',
  bookshelf_restore_replaces_copy:
    'Your current library will replace the safety copy from {}. Download that copy first if you still need it.',
  bookshelf_restore_without_copy: 'Restore without a copy',
  bookshelf_restore_without_copy_warning: 'You will not be able to get your current library back.',
  bookshelf_safety_copy: 'Safety copy',
  bookshelf_safety_copy_description:
    'Your library as it was before a restore, saved on {}. It is kept only in this browser.',
  bookshelf_download_safety_copy: 'Download safety copy',
  bookshelf_restore_safety_copy: 'Restore safety copy',
  bookshelf_restore_missing_covers: 'Covers missing from the file: {}',
  bookshelf_restore_regenerated_ids: 'Books given a new internal ID: {}',
  bookshelf_restore_goals_restored: 'Reading goals: restored from the backup.',
  bookshelf_restore_goals_cleared: 'Reading goals: cleared, because the backup has none.',
  bookshelf_restore_goals_kept: 'Reading goals: kept as they were.',
  bookshelf_restore_settings_restored: 'App settings: restored from the backup.',
  bookshelf_restore_failed_title: 'The restore failed',
  bookshelf_restore_covers_lost_title: 'Restored, but some covers are missing',
  bookshelf_restore_covers_lost: 'Books whose cover is not in the backup: {}',
  bookshelf_show_details: 'Show details',
  bookshelf_restore_interrupted_completed:
    'The last restore was interrupted, but it had already finished. Your library is the restored one.',
  bookshelf_restore_interrupted_not_completed:
    'The last restore was interrupted and did not finish. Your library was not changed.',
  // One text per BackupErrorCode. `not-a-zip` and `info-missing` use `backup_not_valid`.
  bookshelf_error_too_large: 'This is too large for a backup file. Your library was not changed.',
  bookshelf_error_zip_failed:
    'The backup file could not be packed or unpacked. Your library was not changed.',
  bookshelf_error_file_unreadable:
    'The file could not be read. Please choose it again. Your library was not changed.',
  bookshelf_error_version_unsupported:
    'This backup is version {}, which cannot be restored. Your library was not changed.',
  bookshelf_error_books_missing: 'This backup has no list of books. Your library was not changed.',
  bookshelf_error_books_unreadable:
    'The books in this backup cannot be read. Your library was not changed.',
  bookshelf_error_entries_unreadable:
    'Books in this backup that cannot be read: {}. Nothing was restored and your library was not changed.',
  bookshelf_error_challenges_damaged:
    'The reading goals in this backup are damaged. Your library was not changed.',
  bookshelf_error_separator_in_book:
    'These books contain "@@@@@", which a backup cannot store: {}. Remove it from them and try again.',
  bookshelf_error_v3_unsupported:
    'This browser cannot read Openreads 1.x backups. Your library was not changed.',
  bookshelf_error_safety_copy_failed:
    'A safety copy of your current library could not be saved, so nothing was restored.',
  bookshelf_error_storage_full:
    'There is not enough storage space. Free some space and try again. Your library was not changed.',
  bookshelf_error_write_failed:
    'The restored library could not be saved. Your library was not changed.',
  bookshelf_error_result_unknown:
    'The app lost contact with its storage, so the restore may or may not have gone through. Reload the page and check your library.',
  bookshelf_error_generic:
    'Something went wrong. Reload the page and check your library before trying again.',
  // Unreadable entries of a backup (SkippedEntry), with the position in the file.
  bookshelf_entry_unreadable: 'Book {}: could not be read.',
  bookshelf_entry_duplicate_id: 'Book {}: has the same ID as another book.',
  // CSV errors (`wrong-format` uses `csv_not_valid`) and skipped rows (row number, column).
  bookshelf_csv_error_not_text: 'This file is not a text file in UTF-8. Nothing was imported.',
  bookshelf_csv_error_empty: 'This file contains no books. Nothing was imported.',
  bookshelf_csv_error_short_row: 'Row {} is incomplete. Nothing was imported.',
  bookshelf_csv_error_unclosed_quote:
    'A quote opened in row {} is never closed. Nothing was imported.',
  bookshelf_csv_error_too_large:
    'This file is larger than {} MB, which is too large to import. Nothing was imported.',
  bookshelf_csv_row_missing_column: 'Row {}: the column "{}" is missing.',
  bookshelf_csv_row_missing_value: 'Row {}: there is no value for "{}".',
  bookshelf_csv_row_unreadable: 'Row {}: could not be read.',
  bookshelf_csv_row_separator: 'Row {}: the text contains "@@@@@", which a backup cannot store.',
  /** What is wrong with a row, and its title. */
  bookshelf_csv_row_titled: '{} Title: {}',
  // CSV import summary and result.
  bookshelf_import_summary: 'Import summary',
  bookshelf_import_found: 'Books found: {}',
  bookshelf_import_skipped_rows: 'Rows that cannot be imported: {}',
  bookshelf_import_present: 'Books that seem to be in your library already: {}',
  bookshelf_import_skip_present: 'Skip books already in the library',
  bookshelf_import_trashed: 'Marked as deleted in the file; they go to the trash: {}',
  bookshelf_import_shelf: 'Books on the shelf "{}" are imported as not finished.',
  bookshelf_import_no_not_finished: 'No shelf was chosen as not finished.',
  bookshelf_import_confirm: 'Import',
  bookshelf_import_no_shelf: 'None of these',
  bookshelf_import_added: 'Books added: {}',
  bookshelf_import_left_out: 'Books skipped because they are already in the library: {}',
  // Missing covers. Counts; the last two take a duration ("5 minutes", "4:59").
  bookshelf_covers_running: 'Downloading covers…',
  bookshelf_covers_waiting: 'Waiting because of the Open Library limit. Continuing in {}.',
  bookshelf_covers_waiting_online:
    'You are offline. Downloading will continue when you are back online.',
  bookshelf_covers_rate_limited: 'Stopped by the Open Library limit. Try again later.',
  bookshelf_covers_finished: 'Finished downloading covers.',
  bookshelf_covers_cancelled: 'Downloading was cancelled.',
  bookshelf_covers_restored: 'Stopped because your library was restored.',
  bookshelf_covers_failed: 'Covers could not be downloaded. Please try again.',
  bookshelf_covers_offline: 'You are offline. Connect to the internet to download covers.',
  bookshelf_covers_progress: 'Books checked: {} of {}',
  bookshelf_covers_found: 'Covers downloaded: {}',
  bookshelf_covers_not_found: 'No cover found: {}',
  bookshelf_covers_skipped: 'Skipped: {}',
  bookshelf_covers_errors: 'Failed: {}',
  bookshelf_covers_remaining: 'Remaining: {}',
  bookshelf_covers_continue_now: 'Continue now',
  bookshelf_covers_go_to_books: 'Go to books',
  bookshelf_covers_shops: 'Also ask Amazon, Penguin Random House and Casa del Libro',
  bookshelf_covers_shops_hint:
    'For books Open Library has no cover for. Their ISBNs are sent to these shops, which also see your IP address.',
  bookshelf_covers_expected_time: 'This will take at least {}.',
  bookshelf_covers_nothing:
    'No book without a cover has an ISBN or an Open Library edition to look it up by.',
  // Backup reminder.
  bookshelf_reminder_message: 'Back up your books so you do not lose them.',
  bookshelf_reminder_backup_now: 'Back up now',
  bookshelf_reminder_later: 'Later',
  bookshelf_reminder_setting: 'Remind me to back up',
  // Reading progress: the page or percentage reached, and the day the book will probably be finished.
  bookshelf_progress_title: 'Reading progress',
  bookshelf_progress_add: 'Add progress',
  bookshelf_progress_update: 'Update progress',
  bookshelf_progress_page: 'Page {}',
  bookshelf_progress_page_of: 'Page {} of {}',
  bookshelf_progress_estimate: 'At this pace you will finish on {}.',
  bookshelf_progress_unit: 'Count in',
  bookshelf_progress_unit_page: 'Pages',
  bookshelf_progress_unit_percent: 'Percent',
  bookshelf_progress_page_label: 'Current page',
  bookshelf_progress_percent_label: 'Percentage read',
  bookshelf_progress_range: 'Enter a whole number from 0 to {}.',
  // Series. A numbered book: series name, number in it.
  bookshelf_series: 'Series',
  bookshelf_series_all: 'Series',
  bookshelf_series_number: 'Number in the series',
  bookshelf_series_numbered: '{} #{}',
  bookshelf_series_finished: '{} of {} finished',
  bookshelf_series_next: 'Next: {}',
  bookshelf_series_current: 'Reading now: {}',
  bookshelf_series_complete: 'You have finished them all.',
  bookshelf_series_empty:
    'No series yet. Edit a book and fill in its series, or select several books and set it for all of them.',
  bookshelf_series_change: 'Change series',
  bookshelf_series_enter: 'Enter series',
  bookshelf_series_cannot_be_empty: 'Series cannot be empty',
  // More statistics. Streaks: the longest and the one that still goes on, in months or days.
  bookshelf_stats_top_authors: 'Most read authors',
  bookshelf_stats_top_tags: 'Most read tags',
  bookshelf_stats_pages_per_day: 'Pages per day while reading',
  bookshelf_stats_pages_per_day_about: 'From books with pages, a start date and a finish date.',
  bookshelf_stats_months_in_a_row: 'Months in a row with a finished book',
  bookshelf_stats_days_in_a_row: 'Days in a row with progress noted',
  bookshelf_stats_streak_longest: 'Longest: {}',
  bookshelf_stats_streak_now: 'Now: {}',
  // Quotes: passages saved from a book, and the page that searches them.
  bookshelf_quotes: 'Quotes',
  bookshelf_quote_add: 'Add quote',
  bookshelf_quote_edit: 'Edit quote',
  bookshelf_quote_text: 'Quote',
  bookshelf_quote_page: 'Page (optional)',
  bookshelf_quote_empty: 'Enter the quote first.',
  bookshelf_quote_delete: 'Delete quote',
  bookshelf_quote_deleted: 'Quote deleted.',
  bookshelf_undo: 'Undo',
  bookshelf_quotes_search: 'Search in quotes',
  bookshelf_quotes_count: 'Quotes: {}',
  bookshelf_quotes_empty: 'No quotes yet. Open a book and add one.',
  bookshelf_quotes_not_found: 'No quotes found.',
  bookshelf_quotes_show_more: 'Show more',
  // Monthly goals: the editor, this month's progress and the months reached (of the months that count).
  bookshelf_goal_add_monthly: 'Add a monthly goal',
  bookshelf_goal_books_a_month: 'Books a month',
  bookshelf_goal_pages_a_month: 'Pages a month',
  bookshelf_goal_increase_monthly_books: 'Increase monthly books goal',
  bookshelf_goal_decrease_monthly_books: 'Decrease monthly books goal',
  bookshelf_goal_increase_monthly_pages: 'Increase monthly pages goal',
  bookshelf_goal_decrease_monthly_pages: 'Decrease monthly pages goal',
  bookshelf_goal_month_title: 'Monthly goal: {}',
  bookshelf_goal_month_books: 'Books finished this month',
  bookshelf_goal_month_pages: 'Pages finished this month',
  bookshelf_goal_months_books: 'Months with the book goal reached: {}\u00a0of\u00a0{}',
  bookshelf_goal_months_pages: 'Months with the page goal reached: {}\u00a0of\u00a0{}',
  // Undoing the last CSV import: the question (its date, what goes, what stays) and the report.
  bookshelf_undo_import: 'Undo last import',
  bookshelf_undo_import_question: 'Delete the books imported on {}?',
  bookshelf_undo_import_removes: 'Books that will be deleted for good: {}',
  bookshelf_undo_import_keeps: 'Books that stay because they were changed since: {}',
  bookshelf_undo_import_again: 'You can import the file again at any time.',
  bookshelf_undoing_import: 'Undoing the import…',
  bookshelf_import_undone: 'Import undone',
  bookshelf_import_undone_removed: 'Books deleted for good: {}',
  // The Discover section and the choice of the page the app opens with.
  bookshelf_discover: 'Discover',
  bookshelf_start_page: 'Open the app with',
  // Phase 10: "Similar books" in the menu of a book.
  bookshelf_similar_books: 'Similar books',
} as const;

export type Dictionary = typeof en;
/** Top-level keys, as in upstream's LocaleKeys. */
export type MessageKey = keyof Dictionary;
/**
 * The texts that exist only in Bookshelf, in another language, and any that Openreads has not
 * translated into it yet.
 */
export type BookshelfTexts = {
  readonly [K in Extract<MessageKey, `bookshelf_${string}`>]: Dictionary[K] extends string
    ? string
    : never;
} & { readonly [K in keyof DiscoverTexts]: string } & Texts;

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${keyof T[K] & string}`;
}[keyof T & string];
type PluralForm = `${string}.one` | `${string}.other`;
/** Keys `t` accepts: plain strings and nested sub-keys such as `day.set_custom_time_title`. */
export type StringKey = Exclude<Paths<Dictionary>, PluralForm>;
/** Keys whose value has `one`/`other` forms. */
export type PluralKey = {
  [K in MessageKey]: Dictionary[K] extends { one: string; other: string } ? K : never;
}[MessageKey];

/** Every key `t` can resolve, in a flat `a.b` form (used by tests). */
export function allStringKeys(): StringKey[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(en)) {
    if (typeof v === 'string') keys.push(k);
    else
      for (const sub of Object.keys(v))
        if (sub !== 'one' && sub !== 'other') keys.push(`${k}.${sub}`);
  }
  return keys as StringKey[];
}

type Entry = string | Readonly<Record<string, string>>;
/** The texts of one language; what it lacks is shown in English. */
export type Texts = Readonly<Partial<Record<string, Entry>>>;

/** `t` and `plural` of one language. */
export interface Translator {
  /** Dart `LocaleKeys.x.tr(args: [...])`. */
  t(key: StringKey, args?: readonly (string | number)[]): string;
  /**
   * Dart `LocaleKeys.x.plural(n)`: picks `one` or `other` for the language (`Intl.PluralRules`;
   * upstream's translations have no `few` or `many`, so those take `other`) and puts
   * `n` into the first `{}`. A key without plural forms (`read_x_times`) is used as it is.
   */
  plural(key: PluralKey | 'read_x_times', n: number): string;
  /** A text whose English is not in this file, because it is loaded with the pages that show it. */
  textOr(key: string, english: string, args?: readonly (string | number)[]): string;
}

/** Written right to left: Arabic and Hebrew (Dart `Bidi.isRtlLanguage`). */
export const isRtl = (tag: string): boolean => /^(ar|he)(-|$)/.test(tag);

/**
 * An English text among right-to-left ones: a mark or a number at its start or end would move to the
 * other side ("No books." as ".No books"), so it is isolated as left to right (LRI … PDI).
 */
const isolated = (text: string): string =>
  /^[^\p{L}]|[^\p{L}]$/u.test(text) ? `\u2066${text}\u2069` : text;

/** Looks texts up in `texts`, without changing the app's language. */
export function translator(tag: string, texts: Texts): Translator {
  const pluralRules = new Intl.PluralRules(tag);
  const rtl = isRtl(tag);
  const fill = (text: string, own: boolean, args: readonly (string | number)[]) => {
    const filled = replaceArgs(text, args);
    return rtl && !own ? isolated(filled) : filled;
  };
  return {
    t(key, args = []) {
      const { value, own } = lookup(texts, key);
      if (typeof value !== 'string')
        throw new Error(`String key ${key} has plural forms; use plural()`);
      return fill(value, own, args);
    },
    plural(key, n) {
      const { value, own } = lookup(texts, key);
      if (typeof value === 'string') return fill(value, own, [n]);
      const form = value[pluralRules.select(n)] ?? value['other'];
      if (form === undefined) throw new Error(`String key ${key} has no plural forms`);
      return fill(form, own, [n]);
    },
    textOr(key, english, args = []) {
      const text = texts[key];
      if (typeof text === 'string') return fill(text, true, args);
      // Among right-to-left texts each value of the English one keeps its own direction (FSI … PDI):
      // an Arabic date would else be read as "25 2026 ديسمبر".
      return fill(english, false, rtl ? args.map((arg) => `\u2068${arg}\u2069`) : args);
    },
  };
}

let current = translator('en', {});

/** Changes the language of `t` and `plural`. The caller draws the screens again. */
export function setTexts(tag: string, texts: Texts): void {
  current = translator(tag, texts);
}

function translated(texts: Texts, head: string, sub: string | undefined): Entry | undefined {
  const entry = texts[head];
  if (sub === undefined || entry === undefined) return entry;
  return typeof entry === 'string' ? undefined : entry[sub];
}

/** `own`: the language has the text; otherwise it is the English one. */
function lookup(texts: Texts, key: string): { value: Entry; own: boolean } {
  const [head, sub] = key.split('.');
  const entry = (en as Record<string, Entry | undefined>)[head ?? ''];
  if (entry === undefined) throw new Error(`Unknown string key ${key}`);
  const own = translated(texts, head ?? '', sub);
  if (own !== undefined) return { value: own, own: true };
  if (sub === undefined) return { value: entry, own: false };
  const nested = typeof entry === 'string' ? undefined : entry[sub];
  if (nested === undefined) throw new Error(`Unknown string key ${key}`);
  return { value: nested, own: false };
}

/** easy_localization's `{}` substitution: each `{}` takes the next argument; missing ones stay. */
function replaceArgs(text: string, args: readonly (string | number)[]): string {
  let i = 0;
  return text.replace(/\{\}/g, (m) => (i < args.length ? String(args[i++]) : m));
}

/** The app's language; see `Translator.t`. */
export function t(key: StringKey, args?: readonly (string | number)[]): string {
  return current.t(key, args);
}

/** The app's language; see `Translator.plural`. */
export function plural(key: PluralKey | 'read_x_times', n: number): string {
  return current.plural(key, n);
}

/** The app's language; see `Translator.textOr`. */
export function textOr(key: string, english: string, args?: readonly (string | number)[]): string {
  return current.textOr(key, english, args);
}
