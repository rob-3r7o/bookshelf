// The English texts of syncing (the part of the account page, plans/sync/screens.md), loaded with that
// page: the app's first script has no room for them. The other languages have theirs with
// Bookshelf's own (bookshelf-<language>.ts).
import { textOr } from './en';

export const syncTexts = {
  bookshelf_sync_title: 'Syncing',
  bookshelf_sync_what:
    'Syncing keeps your library the same on your devices: books, notes, ratings, quotes and reading goals. Covers are synced only if you switch that on as well, and the app’s settings stay on each device.',
  bookshelf_sync_consent:
    'When you start, a copy of your library is sent to Bookshelf’s server at Cloudflare. Cloudflare could technically read it. From then on this device syncs automatically, after changes and when you open the app; you can switch that off here.',
  bookshelf_sync_privacy_link: 'What is sent, and how long it is kept',
  bookshelf_sync_start: 'Start syncing',
  bookshelf_sync_auto: 'Sync automatically',
  bookshelf_sync_auto_how:
    'After changes and when you open the app or come back to it. Switched off, this device syncs only when you press “Sync now”, and what is online stays there.',
  bookshelf_sync_auto_refused:
    'This browser could not keep the setting “Sync automatically”, so this device does not sync by itself. Press “Sync now” after changes, or try the switch again.',
  bookshelf_sync_no_covers:
    'Books without a cover on this device: {}. Covers can be synced too, or the app can look for them online.',
  bookshelf_sync_auto_missing:
    'Automatic syncing could not be loaded, so nothing is synced by itself at the moment. Reload the page when you are online, or press “Sync now”.',
  bookshelf_sync_hint_attention:
    'Nothing is synced automatically at the moment, because you are needed. Press “Sync now” to see what has to be decided.',
  bookshelf_sync_open: 'Open',
  bookshelf_sync_last: 'Last synced: {}',
  bookshelf_sync_never: 'Not synced yet',
  bookshelf_sync_now: 'Sync now',
  bookshelf_sync_stop: 'Stop syncing on this device',
  bookshelf_sync_running: 'Syncing…',
  bookshelf_sync_comparing: 'Comparing the two libraries…',
  bookshelf_sync_joining: 'Bringing the two libraries together…',
  bookshelf_sync_stopping: 'Stopping…',
  bookshelf_sync_done_nothing: 'Everything is up to date.',
  bookshelf_sync_done_received: 'Done. The changes from your other devices are here now.',
  bookshelf_sync_done_sent: 'Done. Your changes are online now.',
  bookshelf_sync_done_both:
    'Done. Your changes are online now, and those from your other devices are here.',
  bookshelf_sync_stopped:
    'This device does not sync any more. Your books are still here, and the copy online stays until you delete the account.',
  bookshelf_sync_rests:
    'The library on this device is synced with an account. Syncing rests until you sign in to it again.',
  bookshelf_sync_hint_restored:
    'The library here was replaced by a backup. Press “Sync now”, and you are asked what shall count.',
  bookshelf_sync_hint_replaced:
    'The library online was replaced on another device. Press “Sync now” to decide what happens here.',
  bookshelf_sync_hint_joining:
    'This library and the one online have not been brought together yet. Press “Sync now”.',
  bookshelf_sync_again:
    'Something has changed since you answered, so nothing was done. Please look again.',
  bookshelf_sync_not_now: 'Not now',
  bookshelf_sync_continue: 'Continue',
  bookshelf_sync_join_question: 'Both this library and the one online have books',
  bookshelf_sync_join_question_only_goals:
    'Here are only reading goals, and online there are books',
  bookshelf_sync_join_question_no_books: 'The library online has no books',
  bookshelf_sync_join_how:
    'Compare them first: you see what belongs together and what is added. Nothing changes before you agree.',
  bookshelf_sync_compare: 'Compare the two libraries',
  bookshelf_sync_join_title: 'Bring the two libraries together',
  bookshelf_sync_join_action: 'Bring together',
  bookshelf_sync_join_again:
    'One of the two libraries has changed since the last preview. This is a new one, and nothing has been done yet.',
  bookshelf_sync_join_sends: 'What is only in this library goes online too.',
  bookshelf_sync_join_nothing: 'The library online has nothing that is not here already.',
  bookshelf_sync_join_new_trashed: 'Of these, in the trash online: {}',
  bookshelf_sync_join_two_versions: 'Books that differ from those online: {}',
  bookshelf_sync_join_in_trash:
    'Books in your trash that are in use online and come back to your shelves: {}',
  bookshelf_sync_join_deleted: 'Books deleted on another device, which go to the trash here: {}',
  bookshelf_sync_join_goals_theirs: 'Take those online: {}',
  bookshelf_sync_join_questions_how:
    'These books online look like books you have. A separate book is added beside yours.',
  bookshelf_sync_join_online: 'Online: {}',
  bookshelf_sync_join_done: 'The two libraries are one now',
  bookshelf_sync_join_goals_changed: 'Reading goals: added from the library online.',
  bookshelf_sync_join_without_copy: 'Bring together without a copy',
  bookshelf_sync_restored_title: 'The library here was replaced by a backup. What shall count?',
  bookshelf_sync_restored_empty:
    'The library here was replaced by a backup, and nothing is online yet. Shall it go online?',
  bookshelf_sync_restored_empty_how:
    'A copy of this library is sent to Bookshelf’s server. Until you agree, it stays on this device only.',
  bookshelf_sync_restored_send: 'Put it online',
  bookshelf_bulk_meanwhile:
    'Meanwhile {} of these books were changed or deleted, so nothing was saved: {}. Press “Save” again to change them all the same.',
  bookshelf_bulk_none_left:
    'None of these books is in the library any more, so nothing was saved: {}.',
  bookshelf_sync_take_add: 'Both together',
  bookshelf_sync_take_add_how: 'The library here and the one online are compared and become one.',
  bookshelf_sync_take_online: 'The library online',
  bookshelf_sync_take_online_how:
    'It takes the place of the library here, which is saved as the safety copy first.',
  bookshelf_sync_take_mine: 'This library, on all devices',
  bookshelf_sync_take_mine_how:
    'The library online is replaced by this one, and your other devices take it when they sync.',
  bookshelf_sync_replace_title: 'Replace the library online?',
  bookshelf_sync_replace_body:
    'The library on this device takes its place. Books that are only online disappear from there, and from your other devices when they sync.',
  bookshelf_sync_replace: 'Replace',
  bookshelf_sync_replaced_title:
    'The library online was replaced on another device, and here are changes that were not sent',
  bookshelf_sync_replaced_unknown:
    'The library online was replaced on another device, and the app cannot tell what was changed here since the last sync',
  bookshelf_sync_replaced_only: 'The library online was replaced on another device',
  bookshelf_sync_replaced_only_how:
    'It takes the place of the library here, where nothing is waiting to be sent.',
  bookshelf_sync_replaces_copy:
    'The library here is saved as the safety copy first. A safety copy from before is replaced by it.',
  bookshelf_sync_unsent_add: 'Take it, and add my changes',
  bookshelf_sync_unsent_add_how:
    'What was added or changed here since the last sync is added to it. What was deleted here is not deleted there.',
  bookshelf_sync_unsent_drop: 'Take it as it is',
  bookshelf_sync_unsent_drop_how:
    'It takes the place of the library here. The changes that were not sent are then only in the safety copy.',
  bookshelf_sync_leaving_title: 'Books that would leave your shelves here: {}',
  bookshelf_sync_leaving_how:
    'They were deleted or put in the trash on another device. If you agree, your library here is saved as the safety copy first.',
  bookshelf_sync_leaving_trash: 'to the trash',
  bookshelf_sync_leaving_gone: 'deleted for good',
  bookshelf_sync_leaving_agree: 'Remove them here too',
  bookshelf_sync_newer:
    'The library online was saved by a newer version of Bookshelf. Reload the page to update this one.',
  bookshelf_sync_reload: 'Reload the page',
  bookshelf_sync_too_big:
    'Your library is too big to be sent: packed, a copy can have 5 MB. Very long notes and descriptions take the most room.',
  bookshelf_sync_damaged:
    'The library online cannot be read. The one on this device can take its place.',
  bookshelf_sync_damaged_here:
    'Something in this library cannot be sent. Nothing was changed, here or online.',
  bookshelf_sync_busy: 'Your library kept changing meanwhile. Try again in a moment.',
  bookshelf_sync_unavailable:
    'The server cannot be reached right now. Nothing is lost: try again later.',
  bookshelf_sync_too_many:
    'That is as much as can be synced in one day. Nothing is lost: try again tomorrow.',
  bookshelf_sync_signed_out: 'You are no longer signed in. Sign in again to go on syncing.',
  bookshelf_sync_elsewhere: 'Bookshelf is already syncing in another tab or window.',
  bookshelf_sync_failed:
    'Something went wrong while syncing. Try again; if it happens again, reload the page.',
  bookshelf_sync_failed_copy:
    'A safety copy of your library here could not be saved, so nothing was changed.',
  bookshelf_sync_other:
    'The library on this device is synced with another account, not with the one you are signed in to. Nothing is synced until you decide.',
  bookshelf_sync_other_how:
    'To go on with the other account, sign out and sign in with it. Or start with this account: the books here are then sent to it and brought together with those it has.',
  bookshelf_sync_other_start: 'Stop, and start with this account',
  bookshelf_older_title: 'Books from earlier copies',
  bookshelf_older_how:
    'While you sync, earlier copies of your library stay online for some days. Choose one to see which of its books are missing here. Books are only added: nothing that is here is changed or removed.',
  bookshelf_older_looking: 'Looking for earlier copies…',
  bookshelf_older_none: 'There are no earlier copies online yet.',
  bookshelf_older_behind:
    'Another device has saved something newer, which is not here yet. “Sync now” brings it.',
  bookshelf_older_only_newer:
    'Nothing earlier can be shown yet: what is online is newer than the library here, or says the same. Press “Sync now”, then look again.',
  bookshelf_older_unknown_size:
    'What this device has kept of the last sync cannot be read, so it is not known whether these books still fit. Nothing was added. Press “Sync now” first.',
  bookshelf_older_reading: 'Reading the copy…',
  bookshelf_older_copy: 'Copy of {}',
  bookshelf_older_missing: 'Books in it that are not here: {}',
  bookshelf_older_trash:
    'Books that are in the trash here are not in this list: the trash has its own “{}”.',
  bookshelf_older_double: 'Maybe a double: a book like it is already here or in the trash.',
  bookshelf_older_add: 'Add to my library: {}',
  bookshelf_older_added: 'Books added: {}',
  bookshelf_older_others: 'Other copies',
  bookshelf_older_pruned: 'That copy is not online any more. This is the list as it is now.',
  bookshelf_older_damaged: 'This copy cannot be read. Choose another one.',
  bookshelf_older_newer:
    'This copy was saved by a newer version of Bookshelf. Reload the page to update this one.',
  bookshelf_older_too_big:
    'With these books your library would be too big to be synced, so nothing was added. Choose fewer.',
  bookshelf_older_outdated:
    'The account or the syncing on this device has changed meanwhile, so nothing was done. Close this and open it again.',
  bookshelf_older_failed: 'Something went wrong. Try again; if it happens again, reload the page.',
  bookshelf_older_no_covers:
    'These copies hold no covers. Covers can be synced too: see “Covers” on the page behind.',
  bookshelf_coversync_title: 'Covers',
  bookshelf_coversync_off:
    'Covers are not synced. Switch that on to have them on your other devices too.',
  bookshelf_coversync_off_here:
    'Syncing covers is off on this device. The covers online stay there.',
  bookshelf_coversync_deleted: 'The covers online were deleted. Syncing covers is off.',
  bookshelf_coversync_unconfirmed:
    'Syncing covers is off, but whether the covers online were deleted could not be confirmed.',
  bookshelf_coversync_not_possible:
    'Only the first 40 accounts can sync covers, and yours is not one of them.',
  bookshelf_coversync_switch_on: 'Sync covers too…',
  bookshelf_coversync_ask_title: 'Sync covers too?',
  bookshelf_coversync_ask_deleted: 'The covers online were deleted on one of your devices.',
  bookshelf_coversync_ask_body:
    'All covers on this device are sent, your own photos too. A photo that came with a backup can contain when and where it was taken; choosing or cropping a picture from this device removes that. They are kept at Cloudflare beside your books until you delete them here or delete the account, also when you take a cover off a book.',
  bookshelf_coversync_ask_size: 'To be sent: about {} MB.',
  bookshelf_coversync_ask_day: 'By itself, this device moves at most 10 MB of covers a day.',
  bookshelf_coversync_ask_yes: 'Sync covers',
  bookshelf_coversync_counts: 'Covers here: {}. Online: {}.',
  bookshelf_coversync_room: 'Room used online: {} of {} MB',
  bookshelf_coversync_switching: 'Switching on…',
  bookshelf_coversync_on: 'Syncing covers is switched on.',
  bookshelf_coversync_running: 'Syncing covers…',
  bookshelf_coversync_deleting: 'Deleting the covers online…',
  bookshelf_coversync_left: 'Still to move: {} (about {} MB)',
  bookshelf_coversync_get_all: 'Get all covers now (about {} MB)',
  bookshelf_coversync_stop_all: 'Stop getting all covers',
  bookshelf_coversync_all_done: 'All covers are synced.',
  bookshelf_coversync_stop: 'Stop syncing covers',
  bookshelf_coversync_delete: 'Delete the covers online…',
  bookshelf_coversync_delete_title: 'Delete the covers online?',
  bookshelf_coversync_delete_body:
    'The covers online are deleted. Every device keeps its own, and syncing covers is switched off on all of them.',
  bookshelf_coversync_delete_yes: 'Delete',
  bookshelf_coversync_delete_done: 'The covers online were deleted.',
  bookshelf_coversync_today_server: 'Enough for today. Covers go on after {}.',
  bookshelf_coversync_today_device:
    'By itself, at most 10 MB of covers move in a day. The rest follows after {}; “Get all covers now” does not wait.',
  bookshelf_coversync_space:
    'There is not enough room on this device. Free some room, then press “Get all covers now”.',
  bookshelf_coversync_full:
    'There is no room left online. Deleting the covers online and sending them again also frees the room of books that are gone.',
  bookshelf_coversync_offline: 'You are offline. Covers go on when you are back.',
  bookshelf_coversync_elsewhere: 'Another tab or window is syncing the covers.',
  bookshelf_coversync_unavailable: 'The server cannot be reached right now. Covers go on later.',
  bookshelf_coversync_busy: 'Your other devices are syncing covers too. Try again in a moment.',
  bookshelf_coversync_failed:
    'Something went wrong with the covers. Try again; if it happens again, reload the page.',
  bookshelf_coversync_differ: 'Books with another cover here than online: {}',
  bookshelf_coversync_kept: 'Books whose covers differ and are left as they are: {}',
  bookshelf_coversync_compare: 'Compare',
  bookshelf_coversync_compare_title: 'Compare the covers',
  bookshelf_coversync_compare_how:
    'Choose which cover each book shall have. Nothing changes before you save your choices.',
  bookshelf_coversync_all_online: 'Select those online for all',
  bookshelf_coversync_all_mine: 'Select those of this device for all',
  bookshelf_coversync_all_left: 'Select “leave as it is” for all',
  bookshelf_coversync_here: 'Here',
  bookshelf_coversync_online: 'Online',
  bookshelf_coversync_alt_here: 'Cover here: {}',
  bookshelf_coversync_alt_online: 'Cover online: {}',
  bookshelf_coversync_pick_mine: 'Use the one here',
  bookshelf_coversync_pick_online: 'Use the one online',
  bookshelf_coversync_pick_left: 'Leave it as it is',
  bookshelf_coversync_apply: 'Save my choices: {}',
  bookshelf_coversync_no_picture: 'This picture cannot be shown.',
  bookshelf_coversync_loading: 'Loading the pictures…',
  bookshelf_coversync_not_loaded: 'The pictures could not be loaded.',
  bookshelf_coversync_changed:
    'Something has changed meanwhile, and nothing was answered. Please look again.',
  bookshelf_coversync_counted:
    'Something has changed meanwhile: {} of {} answers counted. Please look at the others again.',
  bookshelf_coversync_size_failed: 'How much would be sent could not be counted.',
  bookshelf_coversync_counts_here: 'Covers here: {}.',
  bookshelf_coversync_selected: 'Selected for {} books: {}',
  bookshelf_coversync_previous: 'Previous books',
  bookshelf_coversync_next: 'Next books',
  bookshelf_coversync_range: '{} to {} of {}',
  bookshelf_coversync_saving: 'Saving your choices…',
  bookshelf_coversync_counting: 'Counting what would be sent…',
  bookshelf_coversync_selected_one: 'Selected for 1 book: {}',
  bookshelf_coversync_unseen_one: 'Of these, 1 book you have not looked at.',
  bookshelf_coversync_unseen: 'Of these, {} books you have not looked at.',
  bookshelf_coversync_dropped_one: '1 of your choices no longer fits and was removed.',
  bookshelf_coversync_dropped: '{} of your choices no longer fit and were removed.',
  bookshelf_coversync_book_of: '{}, {} of {}',
  bookshelf_coversync_answered: 'Your choice is saved.',
  bookshelf_coversync_exceptions: 'Books whose cover is not synced: {}',
  bookshelf_coversync_show: 'Show the books',
  bookshelf_coversync_hide: 'Hide the books',
  bookshelf_coversync_why_too_big: 'The picture is larger than 1 MB.',
  bookshelf_coversync_why_unsupported: 'This browser cannot read the picture.',
  bookshelf_coversync_why_removed: 'You removed the cover here.',
  bookshelf_coversync_why_unusable: 'The cover online cannot be shown here.',
  bookshelf_coversync_why_full: 'There is no room left online.',
  bookshelf_coversync_missing:
    'Books without a cover on this device: {}. The app can look for them online.',
} as const;

export type SyncTexts = typeof syncTexts;
export type SyncKey = keyof SyncTexts;

/** `t` for the texts of this file. */
export const ts = (key: SyncKey, args?: readonly (string | number)[]): string =>
  textOr(key, syncTexts[key], args);
