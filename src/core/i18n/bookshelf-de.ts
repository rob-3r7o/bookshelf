// German for the texts that exist only in Bookshelf (`bookshelf_*` in en.ts); the others come from
// Openreads (languages/de-DE.json). Loaded with that file. Same words as Openreads' translation:
// Titelbild, Schlagwort, Bewertung, Sicherung; informal "du". `{}` stand in the same order as in English.
import type { BookshelfTexts } from './en';

export const bookshelfDe: BookshelfTexts = {
  // Not translated by Openreads yet.
  all_ratings: 'Alle',
  books_lowercase: 'Bücher',
  csv_not_valid: 'Diese CSV-Datei passt nicht zum gewählten Import',
  customize: 'Anpassen',
  hide_rereads: 'Erneutes Lesen ausblenden',
  ignore_leading_articles: 'Artikel am Anfang ignorieren (Der, Die, The…)',
  import_storygraph_csv: 'StoryGraph-CSV importieren',
  my_year_in_books: 'Mein Lesejahr',
  only_books_with_covers: 'Nur Bücher mit Titelbild anzeigen',
  reading_goal: 'Leseziel',
  reading_goal_change_warning: 'Dein aktuelles Ziel wird geändert.',
  share: 'Teilen',
  share_year_in_books: 'Dein Lesejahr teilen',
  try_again: 'Erneut versuchen',

  bookshelf_language_load_failed:
    'Die Sprache konnte nicht geladen werden. Prüfe deine Verbindung, lade die Seite neu und versuche es erneut.',
  bookshelf_scanner_torch_on: 'Licht einschalten',
  bookshelf_scanner_torch_off: 'Licht ausschalten',
  bookshelf_scanner_close: 'Scanner schließen',
  bookshelf_scanner_manual_label: 'Oder ISBN eintippen',
  bookshelf_scanner_invalid_isbn:
    'Gib eine gültige 13-stellige ISBN ein, die mit 978 oder 979 beginnt',
  bookshelf_scanner_use: 'Übernehmen',
  bookshelf_scanner_scanning: 'Wird gescannt…',
  bookshelf_scanner_scanned: 'Gescannte ISBN: {}',
  bookshelf_scanner_hint:
    'Noch nichts erkannt? Halte den Barcode ruhig in den Rahmen, schalte das Licht ein, falls vorhanden, oder tippe die ISBN unten ein.',
  bookshelf_scanner_preview: 'Kameravorschau',
  bookshelf_scanner_permission_denied:
    'Der Kamerazugriff wurde abgelehnt. Erlaube ihn für diese Website in den Browser-Einstellungen oder tippe die ISBN unten ein.',
  bookshelf_scanner_no_camera:
    'Auf diesem Gerät wurde keine nutzbare Kamera gefunden. Tippe die ISBN unten ein.',
  bookshelf_scanner_unsupported:
    'Die Kamera ist hier nicht verfügbar (HTTPS erforderlich). Tippe die ISBN unten ein.',
  bookshelf_scanner_failed: 'Die Kamera konnte nicht gestartet werden. Tippe die ISBN unten ein.',
  bookshelf_scanner_decoder_failed:
    'Der Barcode-Leser konnte nicht geladen werden. Prüfe deine Verbindung und lade die Seite neu, oder tippe die ISBN unten ein.',
  bookshelf_scanner_capture_failed:
    'Der Barcode-Leser kann das Kamerabild auf diesem Gerät nicht lesen. Tippe die ISBN unten ein.',
  bookshelf_filtered_empty: 'Keine Bücher passen zu den aktuellen Filtern.',
  bookshelf_clear_filters: 'Filter zurücksetzen',
  bookshelf_unsaved_changes_title: 'Änderungen verwerfen?',
  bookshelf_unsaved_changes_body: 'Deine Änderungen sind nicht gespeichert und gehen verloren.',
  bookshelf_unsaved_discard: 'Verwerfen',
  bookshelf_unsaved_keep: 'Weiter bearbeiten',
  // The book form that was open when the app was closed.
  bookshelf_unfinished_form: 'Du hast ein Buch nicht fertig eingegeben',
  bookshelf_unfinished_not_saved: 'Noch nicht gespeichert: {}',
  bookshelf_unfinished_continue: 'Weiter',
  bookshelf_unfinished_discard: 'Verwerfen',
  bookshelf_unfinished_discarded: 'Nicht gespeichertes Buch verworfen',
  bookshelf_unfinished_deleted:
    'Dieses Buch wurde gelöscht. Wenn du speicherst, wird es als neues Buch hinzugefügt.',
  bookshelf_remove_cover: 'Titelbild entfernen',
  bookshelf_not_found: 'Dieses Buch gibt es nicht (vielleicht wurde es gelöscht).',
  bookshelf_go_home: 'Zurück zu deinen Büchern',
  bookshelf_aria_sort_direction: 'Sortierrichtung',
  bookshelf_aria_clear_field: 'Feld leeren',
  bookshelf_aria_remove_tag: 'Schlagwort „{}“ entfernen',
  bookshelf_aria_favourite: 'Favorit',
  bookshelf_db_opening: 'Deine Bibliothek wird geöffnet',
  bookshelf_db_in_use_title: 'Bookshelf ist in einem anderen Tab geöffnet',
  bookshelf_db_in_use_body: 'Schließe den anderen Tab und versuche es dann hier erneut.',
  bookshelf_db_private:
    'In diesem Browserfenster kann Bookshelf deine Bibliothek nicht speichern (privater Modus?). Öffne es in einem normalen Fenster.',
  bookshelf_db_unavailable: 'Dieser Browser bietet keinen lokalen Speicher: {}',
  bookshelf_db_failed: 'Deine Bibliothek konnte nicht geöffnet werden: {}',
  bookshelf_app_name: 'Bookshelf',
  bookshelf_welcome_title: 'Willkommen bei Bookshelf',
  bookshelf_welcome_intro: 'Bookshelf hilft dir, den Überblick über deine Bücher zu behalten.',
  bookshelf_welcome_storage:
    'Deine Bücher werden nur in diesem Browser auf diesem Gerät gespeichert, also erstelle ab und zu eine Sicherung.',
  bookshelf_trash: 'Papierkorb',
  bookshelf_more_actions: 'Weitere Aktionen',
  bookshelf_main_navigation: 'Hauptnavigation',
  bookshelf_screen_pending: 'Diese Ansicht gibt es noch nicht.',
  bookshelf_page_not_found: 'Diese Seite gibt es nicht.',
  bookshelf_back: 'Zurück',
  bookshelf_close: 'Schließen',
  bookshelf_shortcuts_title: 'Tastenkürzel',
  bookshelf_book_count: 'Bücher: {}',
  bookshelf_selected_count: 'Ausgewählt: {}',
  bookshelf_selected_hidden: '(nicht sichtbar: {})',
  bookshelf_clear_selection: 'Auswahl aufheben',
  bookshelf_select: 'Auswählen',
  bookshelf_select_book: '{} auswählen',
  bookshelf_aria_book_list: 'Bücher in dieser Liste',
  bookshelf_sort_ascending: 'Aufsteigend',
  bookshelf_sort_descending: 'Absteigend',
  bookshelf_filters_active: 'Filter sind aktiv',
  bookshelf_bulk_hidden_note:
    'Gilt auch für ausgewählte Bücher, die bei der aktuellen Liste und den Filtern nicht sichtbar sind: {}.',
  bookshelf_publisher_cannot_be_empty: 'Verlag darf nicht leer sein',
  bookshelf_shortcut_help: 'Tastenkürzel anzeigen',
  bookshelf_show_full_text: 'Ganzen Text anzeigen',
  bookshelf_loading: 'Wird geladen…',
  bookshelf_screen_load_failed:
    'Diese Seite konnte nicht geladen werden. Prüfe deine Verbindung und versuche es erneut.',
  bookshelf_screen_crashed: 'Auf dieser Seite ist etwas schiefgelaufen.',
  bookshelf_loading_book: 'Buch wird geladen',
  bookshelf_action_failed:
    'Die Änderung konnte nicht gespeichert werden. Bitte versuche es erneut.',
  bookshelf_load_failed: 'Dieses Buch konnte nicht geladen werden.',
  bookshelf_no_books_found: 'Keine Bücher gefunden.',
  bookshelf_search_results: 'Suchergebnisse',
  bookshelf_loading_deleted_books: 'Gelöschte Bücher werden geladen',
  bookshelf_deleted_books_load_failed: 'Die gelöschten Bücher konnten nicht geladen werden.',
  bookshelf_loading_books: 'Bücher werden geladen',
  bookshelf_books_load_failed: 'Diese Bücher konnten nicht geladen werden.',
  bookshelf_save_failed:
    'Das Buch konnte nicht gespeichert werden. Deine Änderungen sind noch da, bitte versuche es erneut.',
  bookshelf_saving: 'Wird gespeichert',
  bookshelf_conflict_title: 'Dieses Buch wurde inzwischen geändert',
  bookshelf_conflict_body:
    'Das gespeicherte Buch wurde geändert, nachdem du es geöffnet hast. Überschreibe es mit deinen Änderungen oder lade es neu und verwirf deine Änderungen.',
  bookshelf_conflict_reload: 'Buch neu laden',
  bookshelf_conflict_overwrite: 'Überschreiben',
  bookshelf_missing_title: 'Dieses Buch gibt es nicht mehr',
  bookshelf_missing_body:
    'Es wurde gelöscht, während du es bearbeitet hast. Deine Änderungen stehen noch auf dieser Seite, du kannst also kopieren, was du brauchst.',
  bookshelf_status_label: 'Status',
  bookshelf_rating_of_five: '{} von 5',
  bookshelf_rating_none: 'Keine Bewertung',
  bookshelf_reading_heading: 'Lesevorgang {}',
  bookshelf_remove_reading: 'Lesevorgang {} entfernen',
  bookshelf_clear_named: '{} leeren',
  bookshelf_clear_reading_time: 'Eigene Lesezeit entfernen',
  bookshelf_add_tag: 'Schlagwort hinzufügen',
  bookshelf_tags_selected: 'Ausgewählte Schlagworte',
  bookshelf_change_cover: 'Titelbild ändern',
  bookshelf_cover_preparing: 'Titelbild wird vorbereitet',
  bookshelf_cover_unreadable:
    'Diese Datei lässt sich nicht als Titelbild verwenden. Bitte wähle ein Bild.',
  bookshelf_cover_preview: 'Vorschau des Titelbilds',
  bookshelf_cover_section: 'Titelbild',
  bookshelf_ol_search_label: 'Open Library durchsuchen',
  bookshelf_ol_results_for: 'Ergebnisse für {}',
  bookshelf_ol_search_instead: 'Stattdessen nach {} suchen',
  bookshelf_ol_did_you_mean: 'Meintest du {}?',
  bookshelf_ol_suggestions: 'Vorschläge: {}',
  bookshelf_ol_suggestions_label: 'Vorschläge',
  bookshelf_ol_search_type: 'Suchen nach',
  bookshelf_ol_searching: 'Open Library wird durchsucht',
  bookshelf_ol_load_more: 'Mehr laden',
  bookshelf_ol_loading_more: 'Weitere Ergebnisse werden geladen',
  bookshelf_ol_offline: 'Du bist offline. Die Open Library braucht eine Internetverbindung.',
  bookshelf_ol_unreachable:
    'Die Open Library ist nicht erreichbar. Prüfe deine Internetverbindung und versuche es erneut.',
  bookshelf_ol_busy:
    'Die Open Library ist gerade überlastet. Bitte versuche es später noch einmal.',
  bookshelf_ol_error:
    'Die Open Library hat nicht wie erwartet geantwortet. Bitte versuche es erneut.',
  bookshelf_cover_options: 'Optionen für das Titelbild',
  bookshelf_cover_downloading: 'Titelbild wird heruntergeladen',
  bookshelf_cover_load_failed: 'Das aktuelle Titelbild konnte nicht gelesen werden.',
  bookshelf_crop_loading: 'Bild wird geladen',
  bookshelf_crop_rotate_left: 'Nach links drehen',
  bookshelf_crop_rotate_right: 'Nach rechts drehen',
  bookshelf_crop_shape: 'Zuschnittformat',
  bookshelf_crop_free: 'Frei',
  bookshelf_crop_original: 'Original',
  bookshelf_crop_ratio_1_1: '1:1',
  bookshelf_crop_ratio_2_3: '2:3',
  bookshelf_crop_ratio_3_4: '3:4',
  bookshelf_crop_apply: 'Übernehmen',
  bookshelf_crop_area:
    'Zuschnittbereich. Die Pfeiltasten verschieben ihn, mit Umschalttaste in größeren Schritten.',
  bookshelf_crop_handle_nw: 'Größe an der Ecke oben links ändern',
  bookshelf_crop_handle_n: 'Größe am oberen Rand ändern',
  bookshelf_crop_handle_ne: 'Größe an der Ecke oben rechts ändern',
  bookshelf_crop_handle_e: 'Größe am rechten Rand ändern',
  bookshelf_crop_handle_se: 'Größe an der Ecke unten rechts ändern',
  bookshelf_crop_handle_s: 'Größe am unteren Rand ändern',
  bookshelf_crop_handle_sw: 'Größe an der Ecke unten links ändern',
  bookshelf_crop_handle_w: 'Größe am linken Rand ändern',
  bookshelf_editions_list: 'Ausgaben',
  bookshelf_editions_loading: 'Ausgaben werden geladen',
  bookshelf_editions_untitled: 'Ausgabe ohne Titel',
  bookshelf_editions_count: 'Angezeigte Ausgaben: {}',
  bookshelf_editions_count_of: 'Angezeigte Ausgaben: {} von {}',
  bookshelf_editions_empty: 'Die Open Library führt keine Ausgaben dieses Buches.',
  bookshelf_editions_no_covers: 'Keine Ausgabe dieses Buches hat ein Titelbild.',
  bookshelf_editions_no_covers_yet: 'Keine der bisher geladenen Ausgaben hat ein Titelbild.',
  bookshelf_editions_not_found: 'Die Open Library kennt dieses Buch nicht.',
  bookshelf_form_cover_failed:
    'Das Titelbild konnte nicht heruntergeladen werden. Du kannst trotzdem selbst eines hinzufügen.',
  bookshelf_cover_editions: 'Titelbilder anderer Ausgaben',
  bookshelf_cover_editions_no_id:
    'Um andere Ausgaben zu finden, gib für dieses Buch zuerst eine ISBN oder Open Library ID ein.',
  bookshelf_cover_editions_finding: 'Buch wird gesucht',
  // Search online for the cover (P11-2)
  bookshelf_cover_search_notice_title: 'Bevor du suchst',
  bookshelf_cover_search_notice_sent:
    'Um Titelbilder zu finden, sendet Bookshelf die ISBN des Buches sowie Titel und Autor oder deine Suchwörter an:',
  bookshelf_cover_search_notice_web:
    'Eine Suchmaschine im Web (DuckDuckGo, Google oder Bing) bekommt deine Wörter erst, wenn du ihren Knopf drückst.',
  bookshelf_cover_search_notice_ip:
    'Wie jede Website können sie auch deine Internetadresse (IP-Adresse) sehen.',
  bookshelf_cover_search_field: 'Titel, Autor oder ISBN',
  bookshelf_cover_search_searching: 'Titelbilder werden gesucht',
  bookshelf_cover_search_count: 'Gefundene Titelbilder: {}',
  bookshelf_cover_search_results: 'Suchergebnisse',
  bookshelf_cover_search_more: 'Weitere Titelbilder anzeigen',
  bookshelf_cover_search_same_isbn: 'Gleiche ISBN',
  bookshelf_cover_search_some_failed: 'Keine Antwort von: {}.',
  bookshelf_cover_search_failed:
    'Die Suche hat nicht geklappt. Prüfe deine Internetverbindung und versuche es erneut.',
  bookshelf_cover_search_offline:
    'Du bist offline. Zum Suchen braucht es eine Internetverbindung. Du kannst trotzdem ein Bild einfügen.',
  bookshelf_cover_search_none:
    'Keine Titelbilder gefunden. Versuche andere Wörter oder suche unten im Web.',
  bookshelf_cover_search_words_needed:
    'Gib einen Titel, einen Autor oder eine ISBN ein und drücke dann „{}“.',
  bookshelf_cover_search_web_title: 'Nicht gefunden? Im Web suchen',
  bookshelf_cover_search_web_how:
    'Suche Bilder in einem neuen Tab. Kopiere das gewünschte Bild (das Bild selbst, nicht seine Adresse), komm hierher zurück und drücke „{}“.',
  bookshelf_cover_search_engine: 'Suchmaschine',
  bookshelf_cover_search_web_open: 'Mit {} suchen',
  bookshelf_cover_search_new_tab: 'öffnet in einem neuen Tab',
  bookshelf_cover_search_paste: 'Titelbild einfügen',
  bookshelf_cover_search_drop_hint:
    'Du kannst auch mit der Tastatur einfügen oder ein Bild hierher ziehen.',
  bookshelf_cover_search_paste_empty:
    'Es gibt kein Bild zum Einfügen. Kopiere zuerst ein Bild und drücke dann „{}“.',
  bookshelf_cover_search_paste_refused:
    'Der Browser hat Bookshelf nicht sehen lassen, was du kopiert hast. Drücke noch einmal „{}“ und erlaube es.',
  bookshelf_cover_search_paste_unsupported:
    'Dieser Browser kann mit diesem Knopf nicht einfügen. Speichere das Bild auf deinem Gerät und wähle dann „{}“ in den Optionen für das Titelbild. Am Computer kannst du hier Strg+V drücken.',
  bookshelf_cover_search_paste_address:
    'Du hast eine Webadresse kopiert, und diese Website erlaubt Bookshelf nicht, das Bild zu holen. Kopiere das Bild selbst, nicht seine Adresse.',
  bookshelf_cover_search_unusable:
    'Dieses Bild kann nicht als Titelbild verwendet werden. Bitte wähle ein anderes.',
  bookshelf_cover_search_download_failed:
    'Das Titelbild konnte nicht heruntergeladen werden. Prüfe deine Internetverbindung und versuche es erneut.',
  bookshelf_share_cover_title: 'Zu welchem Buch gehört dieses Titelbild?',
  bookshelf_share_cover_picture: 'Geteiltes Bild',
  bookshelf_share_cover_open_form: 'Das Formular, das du geöffnet hast',
  bookshelf_share_cover_unfinished: 'Das Buch, das du nicht fertig eingegeben hast',
  bookshelf_share_cover_no_title: 'Noch ohne Titel',
  bookshelf_share_cover_missing: 'Bücher ohne Titelbild',
  bookshelf_share_cover_more: 'Mehr Bücher zeigen',
  bookshelf_share_cover_has_one: 'Hat schon ein Titelbild',
  bookshelf_share_cover_new: 'Ein neues Buch',
  bookshelf_share_cover_gone:
    'Dieses Bild ist nicht mehr da. Bitte teile es noch einmal mit Bookshelf.',
  bookshelf_share_cover_too_big:
    'Dieses Bild ist zu groß für ein Titelbild: Höchstens {} MB sind möglich. Bitte teile ein kleineres.',
  bookshelf_share_cover_not_stored:
    'Bookshelf konnte dieses Bild nicht aufbewahren. Vielleicht ist dein Gerät voll. Bitte schaffe etwas Platz und teile es noch einmal.',
  bookshelf_share_cover_missed:
    'Bookshelf war noch nicht bereit, deshalb ist nicht angekommen, was du geteilt hast. Bitte teile es noch einmal.',
  bookshelf_share_cover_elsewhere_title: 'Im anderen Fenster geht es weiter',
  bookshelf_share_cover_elsewhere:
    'Bookshelf ist schon in einem anderen Fenster oder Tab geöffnet. Dein Bild ist dort: Wähle das Buch, zu dem es gehört. Diese Seite kannst du schließen.',
  bookshelf_stats_loading: 'Statistiken werden geladen',
  bookshelf_stats_updating: 'Statistiken werden aktualisiert…',
  bookshelf_stats_retry: 'Statistiken erneut laden',
  bookshelf_stats_error: 'Die Statistiken konnten nicht geladen werden.',
  bookshelf_stats_no_dated_readings: 'Für dieses Jahr gibt es keine abgeschlossenen Lesevorgänge.',
  bookshelf_stats_all_explanation:
    'Es zählen nur Bücher, die derzeit den Status „Gelesen“ haben. „Alle“ zählt jeden Lesevorgang mit Enddatum und ein Buch ohne Lesevorgänge einmal. Nicht abgeschlossene Lesevorgänge zählen nicht mit.',
  bookshelf_stats_select_year: 'Statistikjahr',
  bookshelf_stats_invalid_year:
    'Für dieses Jahr gibt es keine Statistiken. Alle Jahre werden angezeigt.',
  bookshelf_stats_chart_data_show: 'Monatstabelle anzeigen',
  bookshelf_stats_chart_data_hide: 'Monatstabelle ausblenden',
  bookshelf_stats_chart_month: 'Monat',
  bookshelf_stats_chart_format: 'Format',
  bookshelf_stats_chart_total: 'Gesamt',
  bookshelf_month_january: 'Januar',
  bookshelf_month_february: 'Februar',
  bookshelf_month_march: 'März',
  bookshelf_month_april: 'April',
  bookshelf_month_may: 'Mai',
  bookshelf_month_june: 'Juni',
  bookshelf_month_july: 'Juli',
  bookshelf_month_august: 'August',
  bookshelf_month_september: 'September',
  bookshelf_month_october: 'Oktober',
  bookshelf_month_november: 'November',
  bookshelf_month_december: 'Dezember',
  bookshelf_stats_chart_inspect: '{}: Papierbücher {}, E-Books {}, Hörbücher {}, gesamt {}.',
  bookshelf_stats_chart_pages_empty:
    'Die monatlichen Seitensummen sind für alle Formate null. Bücher ohne Seitenzahl tragen keine Seiten bei.',
  bookshelf_stats_chart_empty: 'In diesen Monaten sind keine abgeschlossenen Lesevorgänge erfasst.',
  bookshelf_stats_chart_accessible_summary:
    '{}: Monatsdiagramm. Mit den Pfeiltasten gehst du die Monate durch, alle Werte stehen in der Datentabelle.',
  bookshelf_stats_chart_books_explanation:
    'Jeder abgeschlossene Lesevorgang zählt einmal im Monat seines Enddatums, nach Buchformat gruppiert. Erneutes Lesen zählt extra.',
  bookshelf_stats_chart_pages_explanation:
    'Für jeden Lesevorgang gilt die aktuelle Seitenzahl des Buches. Positive Summen der Formate werden oberhalb von null gestapelt, negative unterhalb.',
  bookshelf_stats_status_explanation:
    'Die Zahlen nach Status zeigen den aktuellen Status jedes Buches, nicht den früheren Verlauf.',
  bookshelf_goal_set: 'Ziel festlegen',
  bookshelf_goal_edit: 'Ziel bearbeiten',
  bookshelf_goal_increase_books: 'Bücherziel erhöhen',
  bookshelf_goal_decrease_books: 'Bücherziel verringern',
  bookshelf_goal_increase_pages: 'Seitenziel erhöhen',
  bookshelf_goal_decrease_pages: 'Seitenziel verringern',
  bookshelf_goal_valid_range: 'Gib eine ganze Zahl von 0 bis 999999 ein.',
  bookshelf_goal_save_failed:
    'Das Ziel konnte nicht gespeichert werden. Deine Änderungen sind noch da, bitte versuche es erneut.',
  bookshelf_goal_restored_conflict:
    'Die Bibliothek wurde geändert, während du dieses Ziel bearbeitet hast. Lade die aktuellen Ziele neu, bevor du es erneut versuchst.',
  bookshelf_goal_progress: '{} von {}',
  bookshelf_goal_percentage: '{}\u00a0%',
  bookshelf_goal_on_schedule: 'Im Plan',
  bookshelf_goal_ahead: 'Vorsprung: {} (Soll bis heute: {})',
  bookshelf_goal_behind: 'Rückstand: {} (Soll bis heute: {})',
  bookshelf_compare_with: 'Vergleichen mit',
  bookshelf_compare_none: 'Kein anderes Jahr',
  bookshelf_compare_title: '{} im Vergleich zu {}',
  bookshelf_compare_difference: 'Differenz',
  bookshelf_compare_so_far: 'Gelesene Bücher bis zu diesem Tag im Jahr',
  bookshelf_goal_attained: 'Ziel erreicht',
  bookshelf_summary_filtered_count: 'Passende Lesevorgänge: {}',
  bookshelf_summary_shown_count: 'Kacheln im Poster: {} (passende Lesevorgänge: {})',
  bookshelf_summary_tile_limit:
    'Das Poster zeigt höchstens 52 passende Lesevorgänge. Die Summen umfassen das ganze Jahr.',
  bookshelf_summary_cover_filter_help:
    'Berücksichtigt Bücher, für die ein Titelbild vermerkt ist. Kann die Bilddatei nicht gelesen werden, erscheint stattdessen der Titel.',
  bookshelf_summary_download_png: 'PNG herunterladen',
  bookshelf_summary_prepare_image: 'Bild erstellen',
  bookshelf_summary_preparing: 'Posterbild wird erstellt',
  bookshelf_summary_image_ready: 'Das Posterbild ist fertig',
  bookshelf_summary_export_failed: 'Das Poster konnte nicht erstellt werden. Versuche es erneut.',
  bookshelf_summary_share_failed:
    'Teilen fehlgeschlagen. Versuche es erneut oder lade das PNG herunter.',
  bookshelf_summary_sort_ascending: 'Älteste oder niedrigste zuerst',
  bookshelf_summary_sort_descending: 'Neueste oder höchste zuerst',
  bookshelf_summary_no_matching_covers: 'Kein Buch mit Titelbild passt zu diesen Optionen.',
  bookshelf_summary_reset_filters: 'Optionen zurücksetzen',
  bookshelf_summary_preview: 'Vorschau des Jahresposters',
  bookshelf_summary_year_unavailable:
    'Dieses Jahr ist nicht verfügbar. Gehe zurück zu den Statistiken und wähle ein Jahr.',
  bookshelf_summary_no_matches: 'Kein abgeschlossener Lesevorgang passt zu diesen Optionen.',
  bookshelf_summary_sort_direction: 'Sortierrichtung',
  bookshelf_summary_image_theme: 'Design des Posters',
  bookshelf_summary_brand: 'Bookshelf',
  bookshelf_licence_name: 'GNU General Public License v2.0',
  bookshelf_third_party_licences: 'Lizenzen von Drittanbietern',
  bookshelf_licences_load_failed: 'Die Lizenzen konnten nicht geladen werden.',
  bookshelf_licences_notice: 'Hinweis',
  bookshelf_based_on_openreads: 'Basiert auf Openreads',
  bookshelf_openreads_repository: 'Quellcode von Openreads',
  bookshelf_openreads_sponsor: 'Autor von Openreads unterstützen',
  bookshelf_move_up: '„{}“ nach oben verschieben',
  bookshelf_move_down: '„{}“ nach unten verschieben',
  bookshelf_drag_to_reorder: 'Ziehen, um „{}“ zu verschieben',
  bookshelf_moved_to_position: '{}: jetzt an Position {} von {}',
  bookshelf_default_tag_added: 'Schlagwort „{}“ hinzugefügt',
  bookshelf_default_tag_removed: 'Schlagwort „{}“ entfernt',
  bookshelf_default_color: 'Standardfarbe',
  bookshelf_color_red: 'Rot',
  bookshelf_color_pink: 'Pink',
  bookshelf_color_purple: 'Violett',
  bookshelf_color_deep_purple: 'Dunkelviolett',
  bookshelf_color_indigo: 'Indigo',
  bookshelf_color_blue: 'Blau',
  bookshelf_color_light_blue: 'Hellblau',
  bookshelf_color_cyan: 'Cyan',
  bookshelf_color_teal: 'Petrol',
  bookshelf_color_green: 'Grün',
  bookshelf_color_light_green: 'Hellgrün',
  bookshelf_color_lime: 'Limette',
  bookshelf_color_yellow: 'Gelb',
  bookshelf_color_amber: 'Bernstein',
  bookshelf_color_orange: 'Orange',
  bookshelf_color_deep_orange: 'Dunkelorange',
  bookshelf_color_brown: 'Braun',
  bookshelf_color_blue_grey: 'Blaugrau',
  bookshelf_color_grey: 'Grau',
  bookshelf_hex_color: 'Farbcode',
  bookshelf_invalid_hex_color: 'Gib einen Farbcode ein, zum Beispiel #6750A4.',
  bookshelf_font_loading: 'Schriftart wird geladen…',
  bookshelf_font_not_offline: 'Diese Schriftart ist offline noch nicht verfügbar.',
  bookshelf_font_load_failed: 'Diese Schriftart konnte nicht geladen werden.',
  bookshelf_storage_title: 'Speicher',
  bookshelf_storage_granted:
    'Dein Browser hat zugesagt, deine Bibliothek nicht von sich aus zu löschen. Sichere sie trotzdem.',
  bookshelf_storage_denied:
    'Dein Browser könnte deine Bibliothek löschen, um Platz zu schaffen. Sichere sie regelmäßig.',
  bookshelf_storage_unsupported:
    'Dieser Browser kann nicht zusichern, deine Bibliothek zu behalten. Sichere sie regelmäßig.',
  bookshelf_creating_backup: 'Sicherung wird erstellt…',
  bookshelf_exporting_csv: 'CSV-Datei wird erstellt…',
  bookshelf_restoring: 'Wiederherstellung läuft. Lass diese Seite geöffnet.',
  bookshelf_merging: 'Zusammenführung läuft. Lass diese Seite geöffnet.',
  bookshelf_merged: 'Sicherung zusammengeführt',
  bookshelf_merge_failed:
    'Das Zusammenführen hat nicht geklappt. Auf der Seite für Sicherungen steht, warum.',
  bookshelf_reading_file: 'Datei wird gelesen…',
  bookshelf_importing: 'Import läuft. Lass diese Seite geöffnet.',
  bookshelf_backup_created:
    'Sicherungsdatei erstellt. Prüfe nach dem Speichern oder Teilen, ob sie wirklich da ist.',
  bookshelf_csv_created:
    'CSV-Datei erstellt. Prüfe nach dem Speichern oder Teilen, ob sie wirklich da ist.',
  bookshelf_download: 'Herunterladen',
  bookshelf_save_as: 'Speichern unter…',
  bookshelf_save_safety_copy_as: 'Sicherheitskopie speichern unter…',
  bookshelf_save_done: 'Gespeichert als {}.',
  bookshelf_save_downloaded:
    'Das Fenster zum Auswählen des Ortes ging nicht auf, deshalb liegt die Datei jetzt bei deinen Downloads.',
  bookshelf_save_as_failed:
    'Die Datei konnte dort nicht gespeichert werden. Versuche es noch einmal oder wähle einen anderen Ort.',
  bookshelf_save_hint:
    'Dein Browser speichert die Datei bei seinen Downloads. Wenn du den Ort selbst wählen möchtest, schalte in seinen Einstellungen ein, dass er bei jeder Datei nach dem Speicherort fragt.',
  bookshelf_save_hint_share:
    'Dein Browser speichert die Datei bei seinen Downloads. Wenn du den Ort selbst wählen möchtest, nutze Teilen (auf iPhone oder iPad: "In Dateien sichern") oder die Download-Einstellungen des Browsers.',
  bookshelf_create_again: 'Neu erstellen',
  bookshelf_share_failed:
    'Dein Browser konnte diese Datei nicht teilen. Speichere sie stattdessen.',
  bookshelf_file_outdated: 'Deine Bibliothek wurde geändert, seit diese Datei erstellt worden ist.',
  bookshelf_report_books: 'Bücher: {}',
  bookshelf_report_covers: 'Titelbilder: {}',
  bookshelf_backup_missing_covers:
    'Titelbilder, die nicht gelesen werden konnten und in der Sicherung fehlen: {}',
  bookshelf_restore_confirm_file: '„{}“ wiederherstellen? Bücher derzeit in deiner Bibliothek: {}.',
  bookshelf_restore_confirm_safety_copy:
    'Sicherheitskopie vom {} wiederherstellen? Bücher derzeit in deiner Bibliothek: {}.',
  bookshelf_restore_replaces_copy:
    'Deine aktuelle Bibliothek ersetzt die Sicherheitskopie vom {}. Speichere diese Kopie vorher, falls du sie noch brauchst.',
  bookshelf_restore_without_copy: 'Ohne Kopie wiederherstellen',
  bookshelf_restore_without_copy_warning:
    'Du kannst deine aktuelle Bibliothek dann nicht zurückholen.',
  bookshelf_safety_copy: 'Sicherheitskopie',
  bookshelf_safety_copy_description:
    'Deine Bibliothek, wie sie vor dem letzten Wiederherstellen oder Zusammenführen war, gespeichert am {}. Sie liegt nur in diesem Browser.',
  bookshelf_download_safety_copy: 'Sicherheitskopie herunterladen',
  bookshelf_restore_safety_copy: 'Sicherheitskopie wiederherstellen',
  bookshelf_restore_missing_covers: 'In der Datei fehlende Titelbilder: {}',
  bookshelf_restore_regenerated_ids: 'Bücher mit neuer interner ID: {}',
  bookshelf_restore_goals_restored: 'Leseziele: aus der Sicherung wiederhergestellt.',
  bookshelf_restore_goals_cleared: 'Leseziele: gelöscht, weil die Sicherung keine enthält.',
  bookshelf_restore_goals_kept: 'Leseziele: unverändert beibehalten.',
  bookshelf_restore_settings_restored: 'App-Einstellungen: aus der Sicherung wiederhergestellt.',
  bookshelf_restore_failed_title: 'Wiederherstellung fehlgeschlagen',
  bookshelf_restore_covers_lost_title: 'Wiederhergestellt, aber einige Titelbilder fehlen',
  bookshelf_restore_covers_lost: 'Bücher, deren Titelbild nicht in der Sicherung ist: {}',
  bookshelf_show_details: 'Details anzeigen',
  bookshelf_restore_interrupted_completed:
    'Die letzte Wiederherstellung wurde unterbrochen, war aber schon abgeschlossen. Du siehst die wiederhergestellte Bibliothek.',
  bookshelf_restore_interrupted_not_completed:
    'Die letzte Wiederherstellung wurde unterbrochen und nicht abgeschlossen. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_too_large:
    'Das ist zu groß für eine Sicherungsdatei. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_zip_failed:
    'Die Sicherungsdatei konnte nicht gepackt oder entpackt werden. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_file_unreadable:
    'Die Datei konnte nicht gelesen werden. Bitte wähle sie erneut aus. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_version_unsupported:
    'Diese Sicherung hat die Version {}, die nicht wiederhergestellt werden kann. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_books_missing:
    'Diese Sicherung enthält keine Bücherliste. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_books_unreadable:
    'Die Bücher in dieser Sicherung können nicht gelesen werden. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_entries_unreadable:
    'Nicht lesbare Bücher in dieser Sicherung: {}. Nichts wurde wiederhergestellt und deine Bibliothek wurde nicht geändert.',
  bookshelf_error_challenges_damaged:
    'Die Leseziele in dieser Sicherung sind beschädigt. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_separator_in_book:
    'Diese Bücher enthalten „@@@@@“, was eine Sicherung nicht speichern kann: {}. Entferne es dort und versuche es erneut.',
  bookshelf_error_v3_unsupported:
    'Dieser Browser kann keine Sicherungen von Openreads 1.x lesen. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_safety_copy_failed:
    'Die Sicherheitskopie deiner aktuellen Bibliothek konnte nicht gespeichert werden, deshalb wurde nichts wiederhergestellt.',
  bookshelf_error_storage_full:
    'Nicht genug Speicherplatz. Gib etwas Platz frei und versuche es erneut. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_write_failed:
    'Die wiederhergestellte Bibliothek konnte nicht gespeichert werden. Deine Bibliothek wurde nicht geändert.',
  bookshelf_error_result_unknown:
    'Die App hat den Kontakt zu ihrem Speicher verloren, daher ist unklar, ob die Wiederherstellung geklappt hat. Lade die Seite neu und prüfe deine Bibliothek.',
  bookshelf_error_generic:
    'Etwas ist schiefgelaufen. Lade die Seite neu und prüfe deine Bibliothek, bevor du es erneut versuchst.',
  bookshelf_entry_unreadable: 'Buch {}: konnte nicht gelesen werden.',
  bookshelf_entry_duplicate_id: 'Buch {}: hat dieselbe ID wie ein anderes Buch.',
  bookshelf_csv_error_not_text:
    'Diese Datei ist keine Textdatei in UTF-8. Es wurde nichts importiert.',
  bookshelf_csv_error_empty: 'Diese Datei enthält keine Bücher. Es wurde nichts importiert.',
  bookshelf_csv_error_short_row: 'Zeile {} ist unvollständig. Es wurde nichts importiert.',
  bookshelf_csv_error_unclosed_quote:
    'Ein in Zeile {} geöffnetes Anführungszeichen wird nie geschlossen. Es wurde nichts importiert.',
  bookshelf_csv_error_too_large:
    'Diese Datei ist größer als {} MB und damit zu groß für den Import. Es wurde nichts importiert.',
  bookshelf_csv_row_missing_column: 'Zeile {}: Die Spalte „{}“ fehlt.',
  bookshelf_csv_row_missing_value: 'Zeile {}: Für „{}“ fehlt ein Wert.',
  bookshelf_csv_row_unreadable: 'Zeile {}: konnte nicht gelesen werden.',
  bookshelf_csv_row_separator:
    'Zeile {}: Der Text enthält „@@@@@“, was eine Sicherung nicht speichern kann.',
  bookshelf_csv_row_titled: '{} Titel: {}',
  bookshelf_import_summary: 'Importübersicht',
  bookshelf_import_found: 'Gefundene Bücher: {}',
  bookshelf_import_skipped_rows: 'Zeilen, die nicht importiert werden können: {}',
  bookshelf_import_present: 'Bücher, die schon in deiner Bibliothek zu sein scheinen: {}',
  bookshelf_import_skip_present: 'Bereits vorhandene Bücher überspringen',
  bookshelf_import_trashed: 'In der Datei als gelöscht markiert, kommen in den Papierkorb: {}',
  bookshelf_import_shelf: 'Bücher aus dem Regal „{}“ werden als „Nicht fertig gelesen“ importiert.',
  bookshelf_import_no_not_finished: 'Für „Nicht fertig gelesen“ wurde kein Regal gewählt.',
  bookshelf_import_confirm: 'Importieren',
  bookshelf_import_no_shelf: 'Keines davon',
  bookshelf_import_added: 'Hinzugefügte Bücher: {}',
  bookshelf_import_left_out: 'Bücher übersprungen, da schon vorhanden: {}',
  bookshelf_covers_running: 'Titelbilder werden heruntergeladen…',
  bookshelf_covers_waiting: 'Wartet wegen des Limits der Open Library. Weiter in {}.',
  bookshelf_covers_waiting_online:
    'Du bist offline. Der Download geht weiter, sobald du wieder online bist.',
  bookshelf_covers_rate_limited:
    'Wegen des Limits der Open Library angehalten. Versuche es später noch einmal.',
  bookshelf_covers_finished: 'Download der Titelbilder abgeschlossen.',
  bookshelf_covers_cancelled: 'Der Download wurde abgebrochen.',
  bookshelf_covers_restored: 'Angehalten, weil deine Bibliothek wiederhergestellt wurde.',
  bookshelf_covers_failed:
    'Die Titelbilder konnten nicht heruntergeladen werden. Bitte versuche es erneut.',
  bookshelf_covers_offline:
    'Du bist offline. Verbinde dich mit dem Internet, um Titelbilder herunterzuladen.',
  bookshelf_covers_progress: 'Geprüfte Bücher: {} von {}',
  bookshelf_covers_found: 'Heruntergeladene Titelbilder: {}',
  bookshelf_covers_not_found: 'Kein Titelbild gefunden: {}',
  bookshelf_covers_skipped: 'Übersprungen: {}',
  bookshelf_covers_errors: 'Fehlgeschlagen: {}',
  bookshelf_covers_remaining: 'Verbleibend: {}',
  bookshelf_covers_continue_now: 'Jetzt fortsetzen',
  bookshelf_covers_go_to_books: 'Zu den Büchern',
  bookshelf_covers_shops: 'Auch Amazon, Penguin Random House und Casa del Libro fragen',
  bookshelf_covers_shops_hint:
    'Für Bücher, zu denen Open Library kein Titelbild hat. Ihre ISBNs werden an diese Shops gesendet, die auch deine IP-Adresse sehen.',
  bookshelf_covers_expected_time: 'Das dauert mindestens {}.',
  bookshelf_covers_nothing:
    'Kein Buch ohne Titelbild hat eine ISBN oder eine Open-Library-Ausgabe, über die man eines finden könnte.',
  bookshelf_reminder_message: 'Sichere deine Bücher, damit du sie nicht verlierst.',
  bookshelf_reminder_backup_now: 'Jetzt sichern',
  bookshelf_reminder_later: 'Später',
  bookshelf_reminder_setting: 'An Sicherung erinnern',
  bookshelf_diagnostics_title: 'Diagnose',
  bookshelf_diagnostics_tile: 'Prüfe, ob deine Daten sicher sind',
  bookshelf_diagnostics_intro:
    'Prüfe, ob deine Daten sicher sind. Wenn etwas schiefgeht, kopiere den Bericht und schicke ihn mit deiner Frage mit. Er enthält nur Angaben zur App und Zahlen: keine Titel und keine anderen Details deiner Bücher.',
  bookshelf_diagnostics_app_heading: 'Diese App',
  bookshelf_diagnostics_browser: 'Browser',
  bookshelf_diagnostics_opened_as: 'Geöffnet als',
  bookshelf_diagnostics_installed: 'Installierte App',
  bookshelf_diagnostics_tab: 'Browser-Tab',
  bookshelf_diagnostics_connection: 'Verbindung',
  bookshelf_diagnostics_online: 'Online',
  bookshelf_diagnostics_offline: 'Offline',
  bookshelf_diagnostics_offline_use: 'Nutzung ohne Internet',
  bookshelf_diagnostics_offline_ready: 'Bereit',
  bookshelf_diagnostics_offline_not_ready: 'Noch nicht bereit',
  bookshelf_diagnostics_storage_used: 'Belegter Speicher',
  bookshelf_diagnostics_storage_available: 'Verfügbarer Speicher',
  bookshelf_diagnostics_ask: 'Browser bitten, meine Daten zu behalten',
  bookshelf_diagnostics_ask_refused:
    'Der Browser hat nicht zugestimmt. Die App zu installieren kann helfen. Bewahre eine Sicherung auf.',
  bookshelf_diagnostics_library_heading: 'Deine Bibliothek',
  bookshelf_diagnostics_books: 'Bücher',
  bookshelf_diagnostics_covers_expected: 'Bücher mit Titelbild',
  bookshelf_diagnostics_covers_missing: 'Fehlende Titelbilddateien',
  bookshelf_diagnostics_goals: 'Leseziele',
  bookshelf_diagnostics_check_heading: 'Datenbankprüfung',
  bookshelf_diagnostics_check_about: 'Sucht nach Schäden dort, wo deine Bücher gespeichert sind.',
  bookshelf_diagnostics_check: 'Datenbank prüfen',
  bookshelf_diagnostics_check_running: 'Datenbank wird geprüft…',
  bookshelf_diagnostics_check_ok: 'OK. Es wurden keine Probleme gefunden.',
  bookshelf_diagnostics_check_problems:
    'Es wurden Probleme gefunden. Erstelle jetzt eine Sicherung.',
  bookshelf_diagnostics_check_failed:
    'Die Prüfung konnte nicht durchgeführt werden. Lade die Seite neu und versuche es erneut.',
  bookshelf_diagnostics_report_heading: 'Bericht',
  bookshelf_diagnostics_copy: 'Bericht kopieren',
  bookshelf_diagnostics_copied: 'Bericht kopiert.',
  bookshelf_diagnostics_copy_failed:
    'Der Bericht konnte nicht kopiert werden. Markiere den Text unten und kopiere ihn.',
  bookshelf_diagnostics_report_label: 'Text des Berichts',
  bookshelf_diagnostics_checking: 'Wird geprüft…',
  bookshelf_diagnostics_unavailable: 'Nicht verfügbar',
  // Reading progress: the page or percentage reached, and the day the book will probably be finished.
  bookshelf_progress_title: 'Lesefortschritt',
  bookshelf_progress_add: 'Fortschritt eintragen',
  bookshelf_progress_update: 'Fortschritt aktualisieren',
  bookshelf_progress_page: 'Seite {}',
  bookshelf_progress_page_of: 'Seite {} von {}',
  bookshelf_progress_estimate: 'In diesem Tempo bist du am {} fertig.',
  bookshelf_progress_unit: 'Zählen in',
  bookshelf_progress_unit_page: 'Seiten',
  bookshelf_progress_unit_percent: 'Prozent',
  bookshelf_progress_page_label: 'Aktuelle Seite',
  bookshelf_progress_percent_label: 'Gelesen in Prozent',
  bookshelf_progress_range: 'Gib eine ganze Zahl von 0 bis {} ein.',
  bookshelf_progress_meanwhile:
    'Inzwischen hat sich dein Lesefortschritt geändert: {}. Drücke noch einmal „Speichern“, um deinen einzutragen.',
  // Series. A numbered book: series name, number in it.
  bookshelf_series: 'Reihe',
  bookshelf_series_all: 'Reihen',
  bookshelf_series_number: 'Nummer in der Reihe',
  bookshelf_series_numbered: '{}, Band {}',
  bookshelf_series_finished: '{} von {} gelesen',
  bookshelf_series_next: 'Als Nächstes: {}',
  bookshelf_series_current: 'Wird derzeit gelesen: {}',
  bookshelf_series_complete: 'Du hast alle gelesen.',
  bookshelf_series_empty:
    'Noch keine Reihen. Bearbeite ein Buch und gib seine Reihe ein, oder wähle mehrere Bücher aus und lege sie für alle fest.',
  bookshelf_series_change: 'Reihe ändern',
  bookshelf_series_enter: 'Reihe eingeben',
  bookshelf_series_cannot_be_empty: 'Die Reihe darf nicht leer sein',
  // More statistics. Streaks: the longest and the one that still goes on, in months or days.
  bookshelf_stats_top_authors: 'Meistgelesene Autoren',
  bookshelf_stats_top_tags: 'Meistgelesene Schlagworte',
  bookshelf_stats_pages_per_day: 'Seiten pro Lesetag',
  bookshelf_stats_pages_per_day_about: 'Aus Büchern mit Seitenzahl, Anfangs- und Enddatum.',
  bookshelf_stats_months_in_a_row: 'Monate in Folge mit einem gelesenen Buch',
  bookshelf_stats_days_in_a_row: 'Tage in Folge mit eingetragenem Fortschritt',
  bookshelf_stats_streak_longest: 'Längste Folge: {}',
  bookshelf_stats_streak_now: 'Jetzt: {}',
  // Quotes: passages saved from a book, and the page that searches them.
  bookshelf_quotes: 'Zitate',
  bookshelf_quote_add: 'Zitat hinzufügen',
  bookshelf_quote_edit: 'Zitat bearbeiten',
  bookshelf_quote_text: 'Zitat',
  bookshelf_quote_page: 'Seite (optional)',
  bookshelf_quote_empty: 'Gib zuerst das Zitat ein.',
  bookshelf_quote_delete: 'Zitat löschen',
  bookshelf_quote_deleted: 'Zitat gelöscht.',
  bookshelf_undo: 'Rückgängig',
  bookshelf_quotes_search: 'In Zitaten suchen',
  bookshelf_quotes_count: 'Zitate: {}',
  bookshelf_quotes_empty: 'Noch keine Zitate. Öffne ein Buch und füge eines hinzu.',
  bookshelf_quotes_not_found: 'Keine Zitate gefunden.',
  bookshelf_quotes_show_more: 'Mehr anzeigen',
  // Monthly goals: the editor, this month's progress and the months reached (of the months that count).
  bookshelf_goal_add_monthly: 'Monatsziel hinzufügen',
  bookshelf_goal_books_a_month: 'Bücher pro Monat',
  bookshelf_goal_pages_a_month: 'Seiten pro Monat',
  bookshelf_goal_increase_monthly_books: 'Monatliches Bücherziel erhöhen',
  bookshelf_goal_decrease_monthly_books: 'Monatliches Bücherziel verringern',
  bookshelf_goal_increase_monthly_pages: 'Monatliches Seitenziel erhöhen',
  bookshelf_goal_decrease_monthly_pages: 'Monatliches Seitenziel verringern',
  bookshelf_goal_month_title: 'Monatsziel: {}',
  bookshelf_goal_month_books: 'Diesen Monat gelesene Bücher',
  bookshelf_goal_month_pages: 'Diesen Monat gelesene Seiten',
  bookshelf_goal_months_books: 'Monate mit erreichtem Bücherziel: {}\u00a0von\u00a0{}',
  bookshelf_goal_months_pages: 'Monate mit erreichtem Seitenziel: {}\u00a0von\u00a0{}',
  // Undoing the last CSV import: the question (its date, what goes, what stays) and the report.
  bookshelf_undo_import: 'Letzten Import rückgängig machen',
  bookshelf_undo_import_question: 'Die am {} importierten Bücher löschen?',
  bookshelf_undo_import_removes: 'Bücher, die endgültig gelöscht werden: {}',
  bookshelf_undo_import_keeps: 'Bücher, die bleiben, weil sie seitdem geändert wurden: {}',
  bookshelf_undo_import_again: 'Du kannst die Datei jederzeit erneut importieren.',
  bookshelf_undoing_import: 'Import wird rückgängig gemacht…',
  bookshelf_import_undone: 'Import rückgängig gemacht',
  bookshelf_import_undone_removed: 'Endgültig gelöschte Bücher: {}',
  // Discover (the English ones are in discover.ts).
  bookshelf_discover_about: 'Über diese Vorschläge',
  // The Discover section and the choice of the page the app opens with.
  bookshelf_discover: 'Entdecken',
  bookshelf_start_page: 'Beim Start zeigen',
  // Phase 10: "Similar books" in the menu of a book.
  bookshelf_similar_books: 'Ähnliche Bücher',
  // The pages of Discover: shelves and where they come from, reasons, actions, filters, states.
  bookshelf_discover_shelf_foryou: 'Für dich',
  bookshelf_discover_shelf_series: 'Weiter in deinen Reihen',
  bookshelf_discover_shelf_later: 'Warten in deinem Regal',
  bookshelf_discover_shelf_authors: 'Mehr von deinen Autoren',
  bookshelf_discover_shelf_new: 'Neu für deinen Geschmack',
  bookshelf_discover_shelf_climbing: 'Aufsteiger in den Charts',
  bookshelf_discover_shelf_charts: 'Bestseller',
  bookshelf_discover_shelf_trending: 'Diese Woche beliebt',
  bookshelf_discover_shelf_popular: 'Viel gelesen',
  bookshelf_discover_from_foryou: 'Aus deinen Büchern und Bewertungen',
  bookshelf_discover_from_series: 'Der nächste Band jeder Reihe, die du begonnen hast',
  bookshelf_discover_from_later: 'Bücher, die du dir gemerkt hast, die passendsten zuerst',
  bookshelf_discover_from_authors: 'Bücher, die du noch nicht hast',
  bookshelf_discover_from_new: 'Erschienen in diesem oder den zwei Jahren davor',
  bookshelf_discover_from_trending: 'In der Open Library gesucht',
  bookshelf_discover_from_popular: 'Bücher, die die meisten gelesen haben',
  bookshelf_discover_how: "So funktioniert's",
  bookshelf_discover_show_all: 'Alle zeigen',
  bookshelf_discover_show_all_of: 'Alle zeigen: {}',
  bookshelf_discover_because_liked: 'Weil dir {} gefallen hat',
  bookshelf_discover_because_read: 'Weil du {} gelesen hast',
  bookshelf_discover_because_reading: 'Weil du gerade {} liest',
  bookshelf_discover_because_later: 'Weil du {} lesen möchtest',
  bookshelf_discover_because_series: 'Band {} von {}',
  bookshelf_discover_because_author: 'Weil du {} magst',
  bookshelf_discover_because_genre: 'Ein Genre, das du magst: {}',
  bookshelf_discover_because_popular: 'Viel gelesen',
  bookshelf_discover_rank: 'Platz {}',
  bookshelf_discover_rank_up: 'Platz {} · +{}',
  bookshelf_discover_rank_down: 'Platz {} · −{}',
  bookshelf_discover_rank_new: 'Platz {} · neu',
  bookshelf_discover_chart_place: 'Platz {} in den Apple-Books-Charts: {}, {}',
  bookshelf_discover_chart_only_genre: 'In den Genre-Charts von Apple Books: {}, {}',
  bookshelf_discover_later_of: 'Für später: {}',
  bookshelf_discover_not_interested: 'Kein Interesse',
  bookshelf_discover_not_interested_of: 'Kein Interesse: {}',
  bookshelf_discover_in_library: 'In deiner Bibliothek',
  bookshelf_discover_in_library_of: 'In deiner Bibliothek: {}',
  bookshelf_discover_added: 'Für später gemerkt: {}',
  bookshelf_discover_present: 'Schon in deiner Bibliothek: {}',
  bookshelf_discover_undo_changed:
    'Du hast das Buch inzwischen geändert, deshalb bleibt es in deiner Bibliothek.',
  bookshelf_discover_hidden: 'Wird nicht mehr vorgeschlagen: {}',
  bookshelf_discover_shown_again: 'Wird wieder vorgeschlagen: {}',
  bookshelf_discover_filters: 'Filter',
  bookshelf_discover_remove_filter: 'Filter entfernen: {}',
  bookshelf_discover_genres: 'Genres',
  bookshelf_discover_length: 'Länge',
  bookshelf_discover_length_short: 'Bis 250 Seiten',
  bookshelf_discover_length_medium: '251 bis 500 Seiten',
  bookshelf_discover_length_long: 'Über 500 Seiten',
  bookshelf_discover_length_exact: 'Genaue Seitenzahl',
  bookshelf_discover_years: 'Erschienen',
  bookshelf_discover_years_new: 'Letzte drei Jahre',
  bookshelf_discover_years_recent: 'Seit 2000',
  bookshelf_discover_years_modern: '1950 bis 1999',
  bookshelf_discover_years_old: 'Vor 1950',
  bookshelf_discover_years_exact: 'Genaues Jahr',
  bookshelf_discover_new_authors: 'Nur Autoren, die ich noch nicht kenne',
  bookshelf_discover_country: 'Land der Charts',
  bookshelf_discover_world: 'Die ganze Welt',
  bookshelf_discover_none: 'Kein Buch passt zu allen diesen Filtern.',
  bookshelf_discover_relax: 'Mit einem Filter weniger gibt es welche:',
  bookshelf_discover_relax_genre: 'Alle Genres',
  bookshelf_discover_relax_length: 'Alle Längen',
  bookshelf_discover_relax_years: 'Alle Jahre',
  bookshelf_discover_relax_authors: 'Auch bekannte Autoren',
  bookshelf_discover_shelf_empty: 'Hier ist gerade nichts.',
  bookshelf_discover_back_to_discover: 'Zurück zu Entdecken',
  bookshelf_discover_offline:
    'Du bist offline. Beim ersten Mal braucht Entdecken das Internet, danach geht es auch ohne.',
  bookshelf_discover_failed:
    'Die Vorschläge konnten nicht geladen werden. Prüfe die Verbindung und versuche es noch einmal.',
  bookshelf_discover_loading: 'Suche Bücher für dich…',
  bookshelf_discover_charts_failed:
    'Die Charts von Apple Books für dieses Land konnten nicht geladen werden: {}',
  bookshelf_discover_other_country: 'Anderes Land wählen',
  bookshelf_discover_start_empty_title: 'Damit die Vorschläge zu dir passen',
  bookshelf_discover_start_empty:
    'Füge Bücher hinzu, die du gelesen hast, und bewerte sie: Dann wählt diese Seite für dich aus. Bis dahin findest du hier Bücher, die viele mögen.',
  bookshelf_discover_start_unknown_title: 'Was gefällt dir?',
  bookshelf_discover_start_unknown:
    'Deine Bücher verraten noch wenig über deinen Geschmack. Bewerte ein paar, die du gelesen hast, oder markiere Favoriten: Dann passen die Vorschläge zu dir.',
  bookshelf_discover_start_rate: 'Bücher bewerten',
  bookshelf_discover_start_add: 'Bücher hinzufügen',
  bookshelf_discover_start_import: 'Aus Goodreads oder einer anderen App importieren',
  bookshelf_discover_footer: 'Auf diesem Gerät erstellt: Über deine Bücher wird nichts verschickt.',
  bookshelf_discover_similar: 'Wer das Buch mochte, mochte auch',
  bookshelf_discover_i_read_it: 'Hab ich gelesen',
  bookshelf_discover_reading_now: 'Lese ich gerade',
  bookshelf_discover_suggest_again: 'Wieder vorschlagen',
  bookshelf_discover_is_hidden:
    'Du hast gesagt, dass dich dieses Buch nicht interessiert. Deshalb wird es nicht vorgeschlagen.',
  bookshelf_discover_open_book: 'Buch in deiner Bibliothek öffnen',
  bookshelf_discover_source: 'Quelle: {}',
  bookshelf_discover_more: 'Mehr anzeigen',
  bookshelf_discover_less: 'Weniger anzeigen',
  bookshelf_discover_description_failed: 'Die Beschreibung konnte nicht geladen werden.',
  bookshelf_discover_ebook_released: 'E-Book erschienen: {}',
  bookshelf_discover_on_site: 'Ansehen bei {}',
  bookshelf_discover_unknown_title: 'Dieses Buch ist nicht mehr hier',
  bookshelf_discover_unknown:
    'Vorschläge und Charts ändern sich, und dieses Buch ist nicht mehr dabei.',
  bookshelf_discover_hidden_title: 'Ausgeblendete Bücher',
  bookshelf_discover_hidden_intro:
    'Du hast gesagt, dass dich diese Bücher nicht interessieren. Sie werden nicht vorgeschlagen und verraten ein wenig über deinen Geschmack.',
  bookshelf_discover_hidden_empty:
    'Keine ausgeblendeten Bücher. Wenn dich ein Vorschlag nicht interessiert, sag es: Er landet hier, und du kannst ihn zurückholen.',
  bookshelf_discover_hidden_count: 'Ausgeblendete Bücher: {}',
  bookshelf_discover_show_again: 'Wieder zeigen',
  bookshelf_discover_show_again_of: 'Wieder zeigen: {}',
  bookshelf_discover_about_how: 'So funktioniert es',
  bookshelf_discover_about_how_1:
    'Entdecken vergleicht deine Bücher mit dem, was Tausenden anderen Lesern gefallen hat: Wer dieselben Bücher mochte wie du, mochte oft auch diese.',
  bookshelf_discover_about_how_2:
    'Am meisten zählen deine Bewertungen und Favoriten, kürzlich gelesene Bücher etwas mehr. Eine schlechte Bewertung oder ein abgebrochenes Buch spricht gegen ähnliche.',
  bookshelf_discover_about_how_3:
    'Es zählt auch, welche Genres und Autoren du magst und wie viele Menschen ein Buch gelesen haben. Je weniger über deinen Geschmack bekannt ist, desto mehr zählt Letzteres.',
  bookshelf_discover_about_how_4:
    'Bücher, die du schon hast, Bücher im Papierkorb und ausgeblendete werden nie vorgeschlagen. Ein paar Vorschläge wechseln von Tag zu Tag.',
  bookshelf_discover_about_basis: 'Worauf sie jetzt beruhen',
  bookshelf_discover_about_basis_books: 'Bücher in deiner Bibliothek: {}',
  bookshelf_discover_about_basis_known: 'Im Katalog erkannt: {}',
  bookshelf_discover_about_basis_strongest: 'Die Bücher, die am meisten zählen',
  bookshelf_discover_about_basis_genres: 'Deine Genres: {}',
  bookshelf_discover_about_basis_nothing:
    'Noch auf nichts: Füge Bücher hinzu, die du gelesen hast, und bewerte sie.',
  bookshelf_discover_about_privacy: 'Deine Privatsphäre',
  bookshelf_discover_about_privacy_1:
    'Die Vorschläge entstehen auf diesem Gerät. Deine Bücher, Bewertungen und Listen verlassen es nie.',
  bookshelf_discover_about_privacy_2:
    'Geladen wird für alle dasselbe: der Katalog und die Charts, von der Datenseite von Bookshelf.',
  bookshelf_discover_about_privacy_3:
    'Titelbilder und Beschreibungen kommen von der Open Library und von Apple, wenn du sie ansiehst. Wie jede Website sehen diese, welche Titelbilder und Bücher dein Gerät bei ihnen abruft, aber nicht die Liste deiner Bücher.',
  bookshelf_discover_about_dates: 'Stand der Daten',
  bookshelf_discover_about_date_catalogue: 'Bücherkatalog: {}',
  bookshelf_discover_about_date_charts: 'Charts, {}: {}',
  bookshelf_discover_about_date_trending: 'Diese Woche beliebt: {}',
  bookshelf_discover_about_date_none: 'noch nicht geladen',
  bookshelf_discover_about_sources: 'Quellen',
  bookshelf_discover_about_source_goodbooks:
    'Bewertungen: goodbooks-10k von Zygmunt Zając, Lizenz CC BY-SA 4.0, für Bookshelf verändert',
  bookshelf_discover_about_source_ol:
    'Bücher, Titelbilder und was diese Woche beliebt ist: Open Library, ein Projekt des Internet Archive',
  bookshelf_discover_about_source_wikidata: 'Titel in anderen Sprachen: Wikidata, Lizenz CC0',
  bookshelf_discover_about_source_apple: 'Charts mit Titelbildern und Beschreibungen: Apple Books',
  bookshelf_discover_genre_fantasy: 'Fantasy',
  bookshelf_discover_genre_scifi: 'Science-Fiction',
  bookshelf_discover_genre_crime: 'Krimis und Thriller',
  bookshelf_discover_genre_romance: 'Liebesromane',
  bookshelf_discover_genre_horror: 'Horror',
  bookshelf_discover_genre_historical: 'Historische Romane',
  bookshelf_discover_genre_fiction: 'Romane',
  bookshelf_discover_genre_classics: 'Klassiker',
  bookshelf_discover_genre_youngadult: 'Jugendbücher',
  bookshelf_discover_genre_children: 'Kinderbücher',
  bookshelf_discover_genre_comics: 'Comics und Manga',
  bookshelf_discover_genre_poetry: 'Lyrik und Theater',
  bookshelf_discover_genre_humour: 'Humor',
  bookshelf_discover_genre_biography: 'Biografien',
  bookshelf_discover_genre_history: 'Geschichte',
  bookshelf_discover_genre_science: 'Wissenschaft und Natur',
  bookshelf_discover_genre_mind: 'Psychologie und Ratgeber',
  bookshelf_discover_genre_business: 'Wirtschaft und Geld',
  bookshelf_discover_genre_society: 'Gesellschaft und Politik',
  bookshelf_discover_genre_philosophy: 'Philosophie und Religion',
  bookshelf_discover_genre_leisure: 'Kochen, Reisen und Hobbys',
  bookshelf_discover_shelf_start: 'Gut für den Anfang',
  bookshelf_discover_updated: 'Vorschläge aktualisiert',
  bookshelf_discover_shelf_start_new: 'Neuerscheinungen',
  // The control that sets a rating, in tenths of a star (rating.ts).
  bookshelf_rating_optional: 'Deine Bewertung (optional)',
  bookshelf_rating_field: 'Bewertung, höchstens 5',
  bookshelf_rating_decrease: 'Bewertung um 0,1 verringern',
  bookshelf_rating_increase: 'Bewertung um 0,1 erhöhen',
  bookshelf_rating_clear_short: 'Entfernen',
  bookshelf_clear_rating: 'Bewertung entfernen',
  bookshelf_rating_reset: 'Zurücksetzen',
  bookshelf_rating_reset_choice: 'Gewählte Bewertung zurücksetzen',
  bookshelf_rating_wrong:
    'Gib eine Bewertung von 0,1 bis 5 mit höchstens einer Nachkommastelle ein.',
  bookshelf_rating_previous: 'Bisherige Bewertung: {}. Beim Überspringen bleibt sie.',
  // The account and the privacy page (account.ts); the two first are the tiles that lead there.
  bookshelf_account: 'Konto',
  bookshelf_sync_attention: 'Die Synchronisierung wartet auf dich',
  bookshelf_privacy: 'Datenschutz',
  bookshelf_account_optional:
    'Ein Konto ist freiwillig: Bookshelf funktioniert auch ohne. Mit einem Konto kannst du deine Bücher zwischen deinen Geräten synchronisieren.',
  bookshelf_account_google: 'Mit Google anmelden',
  bookshelf_account_privacy_link: 'Wie Bookshelf mit deinen Daten umgeht',
  bookshelf_account_signed_out_title: 'Du bist nicht angemeldet',
  bookshelf_account_checking: 'Anmeldung wird geprüft…',
  bookshelf_account_opening: 'Google wird geöffnet…',
  bookshelf_account_code_title: 'Warten auf den Code',
  bookshelf_account_code_how:
    'Wenn die Seite von Google einen 8-stelligen Code zeigt, gib ihn hier ein. Der Code gilt 2 Minuten.',
  bookshelf_account_code_mark: 'Die Seite mit dem Code zeigt dasselbe Kennzeichen: {}',
  bookshelf_account_code_warning: 'Gib diesen Code niemals an jemanden weiter.',
  bookshelf_account_code_field: '8-stelliger Code',
  bookshelf_account_code_send: 'Weiter',
  bookshelf_account_code_digits: 'Der Code hat 8 Ziffern.',
  bookshelf_account_code_wrong: 'Das ist nicht der Code. Verbleibende Versuche: {}',
  bookshelf_account_over: 'Diese Anmeldung ist nicht mehr gültig. Bitte beginne von vorn.',
  bookshelf_account_full:
    'Zurzeit können keine neuen Konten angelegt werden. Bookshelf funktioniert auch ohne.',
  bookshelf_account_too_many:
    'Es wurden zu viele Anmeldungen begonnen. Versuche es in ein paar Minuten erneut.',
  bookshelf_account_unavailable:
    'Der Kontodienst ist gerade nicht erreichbar. Bookshelf funktioniert wie immer.',
  bookshelf_account_confirm_title: 'Als {} anmelden?',
  bookshelf_account_confirm_how: 'Fahre nur fort, wenn das dein eigenes Google-Konto ist.',
  bookshelf_account_confirm_yes: 'Ja, anmelden',
  bookshelf_account_confirm_no: 'Nein, nicht anmelden',
  bookshelf_account_signed_in: 'Du bist angemeldet',
  bookshelf_account_email: 'Google-Konto: {}',
  bookshelf_account_sign_out: 'Abmelden',
  bookshelf_account_sign_out_all: 'Auf allen Geräten abmelden',
  bookshelf_account_signed_out: 'Du bist abgemeldet. Deine Bücher sind noch auf diesem Gerät.',
  bookshelf_account_signed_out_here:
    'Auf diesem Gerät bist du abgemeldet, auf deinen anderen Geräten aber nicht: Die Anmeldung hier war bereits beendet. Melde dich erneut an, um sie abzumelden.',
  bookshelf_account_signed_out_all:
    'Du bist auf allen Geräten abgemeldet. Deine Bücher sind noch auf diesem Gerät.',
  bookshelf_account_sign_out_other:
    'Du wurdest nicht abgemeldet: Dieser Browser ist jetzt bei einem anderen Konto angemeldet.',
  bookshelf_account_displaced:
    'In diesem Browser wurde eine neuere Anmeldung begonnen, in einem anderen Tab oder Fenster. Es wurde kein Versuch verbraucht. Mach dort weiter oder beginne hier neu.',
  bookshelf_account_delete: 'Konto löschen',
  bookshelf_account_delete_title: 'Konto löschen?',
  bookshelf_account_delete_body:
    'Das Konto, alle seine Anmeldungen und die Kopien deiner Bibliothek und der Titelbilder online werden gelöscht, und dieses Gerät synchronisiert nicht mehr. Die Bücher auf diesem Gerät bleiben.',
  bookshelf_account_deleted:
    'Dein Konto wurde gelöscht, mit den Kopien deiner Bibliothek und der Titelbilder online. Deine Bücher sind noch auf diesem Gerät.',
  bookshelf_account_delete_signed_out:
    'Du bist abgemeldet, und ob das Konto gelöscht wurde, ließ sich nicht bestätigen. Wenn du dich erneut anmeldest, kannst du es löschen; war es schon gelöscht, entsteht beim Anmelden ein neues, leeres Konto.',
  bookshelf_account_delete_other:
    'Nichts wurde gelöscht: Dieser Browser ist jetzt bei einem anderen Konto angemeldet.',
  bookshelf_account_delete_recent:
    'Nichts wurde gelöscht: Deine letzte Anmeldung ist älter als 10 Minuten. Melde dich erneut an und lösche dann das Konto.',
  bookshelf_account_sign_in_again: 'Erneut anmelden',
  bookshelf_privacy_updated: 'Zuletzt geändert: 30. Dezember 2026',
  bookshelf_privacy_intro:
    'Bookshelf hat keine Werbung und keine Nutzungsanalyse. Diese Seite erklärt, wohin deine Daten gehen.',
  bookshelf_privacy_device_title: 'Was auf deinem Gerät bleibt',
  bookshelf_privacy_device_library:
    'Deine Bücher, Bewertungen, Notizen, Cover und Einstellungen werden in diesem Browser auf diesem Gerät gespeichert. Bookshelf schickt deine Bibliothek nur dann an seinen Server, wenn du zu synchronisieren beginnst.',
  bookshelf_privacy_device_files:
    'Sicherungen und Exporte sind Dateien, die du selbst speicherst oder teilst. Der Barcode-Scanner wertet das Kamerabild auf deinem Gerät aus.',
  bookshelf_privacy_account_title: 'Wenn du dich mit Google anmeldest',
  bookshelf_privacy_account_asked:
    'Ein Konto ist freiwillig. Bookshelf fragt Google nur nach deiner E-Mail-Adresse und nach Googles Nummer für dein Konto und behält keines der Tokens von Google.',
  bookshelf_privacy_server: 'Der Server speichert:',
  bookshelf_privacy_server_number:
    'Googles Nummer für dein Konto und eine eigene zufällige Kontonummer, mit dem Datum, an dem das Konto angelegt wurde',
  bookshelf_privacy_server_sessions:
    'für jede Anmeldung einen Hash eines zufälligen Tokens (nicht das Token selbst), mit dem Datum des Beginns und des Ablaufs',
  bookshelf_privacy_server_attempt:
    'für eine laufende Anmeldung einige Einmalwerte, für wenige Minuten',
  bookshelf_privacy_server_email:
    'bei einer Anmeldung, die einen Code braucht, deine E-Mail-Adresse verschlüsselt, solange sie auf den Code oder deine Bestätigung wartet (wenige Minuten); Wiederherstellungskopien der Datenbank können diese verschlüsselte Form bis zu 30 Tage enthalten',
  bookshelf_privacy_server_address:
    'deine Netzwerkadresse (IP) nur als Hash mit Schlüssel, für 10 Minuten, um zu begrenzen, wie viele Anmeldungen von dort begonnen werden können',
  bookshelf_privacy_server_not:
    'Der Server bekommt weder deinen Namen noch ein Bild, und keines deiner Bücher, solange du nicht zu synchronisieren beginnst.',
  bookshelf_privacy_cookies:
    'Die Anmeldung nutzt nur Cookies, die sie braucht: eines für die laufende Anmeldung (wenige Minuten), eines, das deine E-Mail-Adresse an die App übergibt (5 Minuten), und eines, das dich angemeldet hält (400 Tage, die neu beginnen, solange du die App benutzt). Die App speichert deine E-Mail-Adresse auf diesem Gerät, bis du dich abmeldest, um sie dir zu zeigen.',
  bookshelf_privacy_sync_title: 'Wenn du deine Bibliothek synchronisierst',
  bookshelf_privacy_sync_what:
    'Eine vollständige Kopie deiner Bibliothek wird geschickt, falls sich etwas geändert hat: wenn du zu synchronisieren beginnst, wenn du „Jetzt synchronisieren“ drückst und, solange „Automatisch synchronisieren“ auf diesem Gerät eingeschaltet ist, auch von selbst nach Änderungen und wenn du die App öffnest oder zu ihr zurückkommst. Dann fragt die App den Server auch nach Änderungen von deinen anderen Geräten, ohne etwas zu schicken. Die Kopie enthält alle deine Bücher, auch die im Papierkorb, mit Bewertungen, Notizen, Rezensionen, Zitaten, Genres, Tags, Lesedaten, Lesefortschritt und den anderen Fassungen, die bei einem Buch aufbewahrt werden; deine Leseziele; und die zufälligen Nummern gelöschter Bücher mit dem Datum. Die Einstellungen der App werden nicht geschickt, Titelbilder nur wie unten beschrieben.',
  bookshelf_privacy_sync_kept:
    'Der Server behält bis zu drei der neuesten Kopien und die letzte von jedem der letzten sieben Tage, zusammen 12 MB: Ist der Platz voll, gehen die ältesten zuerst. Ältere werden gelöscht, wenn eine neue gespeichert wird. Er behält auch einen zufälligen Namen für jedes Gerät, das synchronisiert, wann es zuletzt da war und wie oft an dem Tag synchronisiert wurde.',
  bookshelf_privacy_sync_read:
    'Die Kopien sind nicht mit einem Schlüssel verschlüsselt, den nur du hast: Cloudflare und wer Bookshelf betreibt könnten sie technisch gesehen lesen. Sie dienen nur dazu, deine Geräte zu synchronisieren.',
  bookshelf_privacy_sync_covers:
    'Titelbilder werden nur geschickt, wenn du unter Synchronisieren auch sie einschaltest. Dann werden die Bilder der Titelbilder deiner Bücher geschickt, auch deine eigenen Fotos. Wird ein Bild von diesem Gerät gewählt oder zugeschnitten, ist entfernt, was die Kamera hineingeschrieben hat; ein Titelbild aus einer Sicherung, zum Beispiel von Openreads, wird so geschickt, wie es ist, und kann noch enthalten, wann und wo es aufgenommen wurde. Jedes wird mit der zufälligen Nummer seines Buches bei Cloudflare neben deiner Bibliothek aufbewahrt; es ist nicht mit einem Schlüssel verschlüsselt, den nur du hast. Sie bleiben, bis du „Titelbilder online löschen“ drückst oder das Konto löschst (Wiederherstellungskopien: bis zu 30 Tage): auch wenn du die Titelbilder oder das Synchronisieren ausschaltest, ein Titelbild von einem Buch entfernst oder das Buch löschst. Ein Titelbild, das du durch ein anderes ersetzt, wird überschrieben. Ein Konto kann bis zu 60 MB und 2.000 Titelbilder haben, 1 MB je Bild; nur die ersten 40 Konten können Titelbilder synchronisieren. Der Server zählt auch, wie oft an dem Tag nach ihnen gefragt wurde.',
  bookshelf_privacy_sync_stop:
    'Wenn du „Automatisch synchronisieren“ ausschaltest, auf einem Gerät nicht mehr synchronisierst oder dich abmeldest, bleiben die Kopien online. Sie werden mit dem Konto gelöscht.',
  bookshelf_privacy_host_title: 'Der Anbieter: Cloudflare',
  bookshelf_privacy_host:
    'Die Website, ihr Server und ihre Datenbank laufen bei Cloudflare. Wie jeder Anbieter sieht es deine Netzwerkadresse und was angefragt wird, kann eigene Protokolle führen und könnte technisch lesen, was in der Datenbank steht.',
  bookshelf_privacy_host_copies:
    'Außerdem bewahrt es Wiederherstellungskopien der Datenbank bis zu 30 Tage auf: Gelöschtes kann so lange noch darin enthalten sein, auch die verschlüsselte E-Mail-Adresse einer Anmeldung, die einen Code brauchte.',
  bookshelf_privacy_outside_title: 'Andere Dienste',
  bookshelf_privacy_outside_how:
    'Manches kommt direkt von anderen Diensten auf dein Gerät. Jeder von ihnen sieht deine Netzwerkadresse und was er gefragt wird.',
  bookshelf_privacy_outside_ol:
    'Open Library und Internet Archive: Büchersuche (die Wörter oder die ISBN, die du tippst oder scannst), Ausgaben, Beschreibungen, Cover und Genres; beim Herunterladen fehlender Titelbilder und bei der Suche nach fehlenden Genres, nur wenn du sie startest, auch die ISBNs und Open-Library-IDs deiner Bücher, denen sie fehlen',
  bookshelf_privacy_outside_apple:
    'Apple: Online-Suche nach Covern (ISBN, Titel und Autor oder deine Wörter) sowie die Cover und Beschreibungen unter „Entdecken“; und was du in der Open Library suchst, wenn die Ergebnisse nicht passen, um Tippfehler zu finden',
  bookshelf_privacy_outside_shops:
    'Amazon, Penguin Random House und Casa del Libro: ein Cover zur ISBN des Buchs, wenn du online nach einem Cover suchst oder fehlende Cover mit eingeschalteten Buchhandlungen lädst',
  bookshelf_privacy_outside_data:
    'Die eigene Datenseite von Bookshelf (data.bookshelf-1ep.pages.dev): Katalog und Charts von „Entdecken“, Dateien, die für alle gleich sind',
  bookshelf_privacy_outside_web:
    'DuckDuckGo, Google oder Bing: nur wenn du den Knopf drückst, der im Web nach einem Cover sucht; deine Wörter werden dort in einem neuen Tab geöffnet',
  bookshelf_privacy_outside_google:
    'Google: wenn du dich anmeldest, auf der Seite von Google und nach dessen Regeln',
  bookshelf_privacy_delete_title: 'Löschen',
  bookshelf_privacy_delete_account:
    '„Konto löschen“, unter Einstellungen und dann Konto, entfernt deine Kontonummer, Googles Nummer, alle deine Anmeldungen und die Kopien deiner Bibliothek und ihrer Titelbilder vom Server (Wiederherstellungskopien: bis zu 30 Tage). Das Konto endet sofort; kann der Server die Kopien in dem Moment nicht löschen, versucht er es wieder, bis sie weg sind. Dafür braucht es eine Anmeldung aus den letzten 10 Minuten.',
  bookshelf_privacy_delete_google:
    'Du kannst Bookshelf auch in deinem Google-Konto aus den verbundenen Apps entfernen.',
  bookshelf_privacy_delete_device:
    'Das Löschen des Kontos rührt die Bücher auf deinen Geräten nicht an. Um sie zu entfernen, lösche die Websitedaten im Browser oder entferne die installierte App samt ihren Daten.',
  bookshelf_privacy_contact_title: 'Kontakt',
  bookshelf_privacy_contact:
    'Fragen und Anliegen gehören auf die Issues-Seite des Projekts auf GitHub. Sie ist öffentlich: Schreib dort nichts Privates.',
  bookshelf_privacy_contact_link: 'Issues von Bookshelf auf GitHub',
  // Merging a backup, and a book's other versions (merge.ts).
  bookshelf_merge_action: 'Zusammenführen',
  bookshelf_merge_hint:
    'Oder zusammenführen: Aus der Sicherung kommt dazu, was hier fehlt, und nichts wird gelöscht. Du siehst vorher, was sich ändert.',
  bookshelf_merge_title: 'Sicherung zusammenführen',
  bookshelf_merge_nothing: 'Deine Bibliothek hat schon alles, was in dieser Sicherung ist.',
  bookshelf_merge_new: 'Neue Bücher: {}',
  bookshelf_merge_new_trashed: 'Davon in der Sicherung schon im Papierkorb: {}',
  bookshelf_merge_gained: 'Bücher, bei denen etwas dazukommt: {}',
  bookshelf_merge_two_versions: 'Bücher, die in der Sicherung anders sind: {}',
  bookshelf_merge_two_versions_how:
    'Angezeigt wird die zuletzt geänderte Fassung. Die andere bleibt auf der Seite des Buches, dort kannst du sie auswählen.',
  bookshelf_merge_equal: 'Bücher, bei denen nichts fehlt: {}',
  bookshelf_merge_other_covers:
    'Titelbilder der Sicherung, die anders sind und nicht übernommen werden: {}',
  bookshelf_merge_in_trash:
    'Bücher der Sicherung, die bei dir im Papierkorb sind und dort bleiben: {}',
  bookshelf_merge_goals_added: 'Leseziele kommen dazu für: {}',
  bookshelf_merge_goals_question: 'Unterschiedliche Leseziele',
  bookshelf_merge_goals_mine: 'Meine behalten: {}',
  bookshelf_merge_goals_theirs: 'Die der Sicherung nehmen: {}',
  bookshelf_merge_settings_stay: 'Die Einstellungen der App bleiben, wie sie sind.',
  bookshelf_merge_copy: 'Vorher wird deine jetzige Bibliothek als Sicherheitskopie gespeichert.',
  bookshelf_merge_questions: 'Dasselbe Buch oder ein weiteres Exemplar? Zu prüfende Bücher: {}',
  bookshelf_merge_questions_how:
    'Diese Bücher der Sicherung ähneln Büchern, die du hast. Ein eigenes Buch kommt neben deinem dazu.',
  bookshelf_merge_all: 'Für alle',
  bookshelf_merge_all_same: 'Dasselbe Buch',
  bookshelf_merge_all_separate: 'Eigene Bücher',
  bookshelf_merge_all_suggested: 'Wie vorgeschlagen',
  bookshelf_merge_in_backup: 'In der Sicherung: {}',
  bookshelf_merge_same_as: 'Dasselbe Buch wie: {}',
  bookshelf_merge_separate: 'Eigenes Buch',
  bookshelf_merge_added_on: 'hinzugefügt am {}',
  bookshelf_merge_freed: 'Jetzt ein eigenes Buch: {}',
  bookshelf_merge_show_more: 'Mehr anzeigen ({})',
  bookshelf_merge_changed: 'Geänderte Bücher: {}',
  bookshelf_merge_other_versions: 'Bücher mit anderen Fassungen: {}',
  bookshelf_merge_goals_changed: 'Leseziele: aus der Sicherung ergänzt.',
  bookshelf_merge_without_copy: 'Ohne Kopie zusammenführen',
  bookshelf_merge_error_safety_copy:
    'Die Sicherheitskopie deiner aktuellen Bibliothek konnte nicht gespeichert werden, deshalb wurde nichts zusammengeführt.',
  bookshelf_merge_error_write:
    'Die zusammengeführte Bibliothek konnte nicht gespeichert werden. Deine Bibliothek wurde nicht geändert.',
  bookshelf_merge_error_unknown:
    'Die App hat den Kontakt zu ihrem Speicher verloren, daher ist unklar, ob das Zusammenführen geklappt hat. Lade die Seite neu und führe die Sicherung noch einmal zusammen: Was schon da ist, kommt nicht doppelt dazu.',
  bookshelf_merge_error_changed:
    'Deine Bibliothek wurde geändert, während du die Vorschau angesehen hast, deshalb wurde nichts zusammengeführt. Wähle die Sicherung noch einmal aus.',
  bookshelf_merge_error_entries:
    'Bücher in dieser Sicherung, die nicht gelesen werden können: {}. Es wurde nichts zusammengeführt und deine Bibliothek wurde nicht geändert.',
  bookshelf_version_title: 'Andere Fassungen',
  bookshelf_version_how:
    'In einer zusammengeführten Sicherung stand das anders. Dein Buch zeigt die zuletzt geänderte Fassung.',
  bookshelf_version_changed: 'aus einem Buch, das am {} geändert wurde',
  bookshelf_version_use: 'Diese Fassung verwenden',
  bookshelf_version_used: 'Fassung gewechselt',
  bookshelf_version_delete: 'Diese Fassung löschen',
  bookshelf_version_deleted: 'Fassung gelöscht',
  bookshelf_version_subtitle: 'Untertitel',
  bookshelf_version_status: 'Lesestatus',
  bookshelf_version_readings: 'Lesevorgänge',
  bookshelf_version_genres: 'Genres',
  bookshelf_genres_one: 'Genre',
  bookshelf_genres_add: 'Genre hinzufügen',
  bookshelf_genres_enter: 'Genres eingeben',
  bookshelf_genres_typed: '„{}“ hinzufügen',
  bookshelf_genres_chosen: 'Genres des Buchs',
  bookshelf_genres_remove_one: 'Genre entfernen: {}',
  bookshelf_genres_suggested: 'Vorschlag von Open Library. Du kannst sie ändern.',
  bookshelf_genres_from_discover: 'Vorschlag aus „Entdecken“. Du kannst sie ändern.',
  bookshelf_genres_too_many: 'Ein Buch kann höchstens {} Genres haben.',
  bookshelf_genres_invalid: 'Das kann kein Name für ein Genre sein.',
  bookshelf_genres_too_long: 'Der Name eines Genres kann höchstens {} Zeichen haben.',
  bookshelf_genres_none: 'Ohne Genre',
  bookshelf_genres_group: 'Nach Genre gruppieren',
  bookshelf_genres_group_hint: 'Ein Buch mit mehreren Genres steht unter jedem davon einmal.',
  bookshelf_genres_bulk: 'Genres ändern',
  bookshelf_genres_choose: 'Wähle mindestens ein Genre.',
  bookshelf_genres_bulk_add: 'Genres hinzufügen',
  bookshelf_genres_bulk_remove: 'Genres entfernen',
  bookshelf_genres_damaged: 'Bücher mit einem unlesbaren Genre: {}',
  bookshelf_genres_search: 'Genres durchsuchen',
  bookshelf_genres_most_read: 'Meistgelesene Genres',
  bookshelf_genres_find: 'Fehlende Genres suchen',
  bookshelf_find_genres_explanation:
    'Bookshelf fragt Open Library nach deinen Büchern ohne Genre, einem nach dem anderen, über ihre Open-Library-ID oder ihre ISBN. Du kannst die App währenddessen benutzen. Gespeichert wird erst, wenn du die Vorschläge gesehen hast.',
  bookshelf_find_genres_running: 'Genres werden gesucht…',
  bookshelf_find_genres_waiting_online:
    'Du bist offline. Die Suche geht weiter, sobald du wieder online bist.',
  bookshelf_find_genres_finished: 'Die Suche ist abgeschlossen.',
  bookshelf_find_genres_stopped: 'Die Suche wurde angehalten.',
  bookshelf_find_genres_failed: 'Die Suche hat nicht geklappt. Bitte versuche es erneut.',
  bookshelf_find_genres_offline:
    'Du bist offline. Verbinde dich mit dem Internet, um Genres zu suchen.',
  bookshelf_find_genres_found: 'Bücher mit einem Vorschlag: {}',
  bookshelf_find_genres_not_found: 'Kein Genre gefunden: {}',
  bookshelf_find_genres_nothing:
    'Kein Buch ohne Genre hat eine ISBN oder eine Open-Library-ID, über die man es finden könnte.',
  bookshelf_find_genres_stop: 'Anhalten',
  bookshelf_find_genres_suggestions: 'Vorgeschlagene Genres',
  bookshelf_find_genres_choose: 'Nur die angekreuzten Bücher bekommen ihre Genres.',
  bookshelf_find_genres_save: 'Für ausgewählte Bücher speichern: {}',
  bookshelf_find_genres_saved: 'Bücher, die jetzt Genres haben: {}',
  bookshelf_find_genres_changed: 'Ausgelassen, weil sie sich inzwischen geändert haben: {}',
  bookshelf_find_genres_save_failed:
    'Die Genres konnten nicht gespeichert werden. Bitte versuche es erneut.',
  bookshelf_version_favourite: 'Favorit',
  bookshelf_version_cover: 'Titelbild',
  // Syncing (sync.ts).
  bookshelf_sync_title: 'Synchronisieren',
  bookshelf_sync_what:
    'Synchronisieren hält deine Bibliothek auf deinen Geräten gleich: Bücher, Notizen, Bewertungen, Zitate und Leseziele. Titelbilder werden nur synchronisiert, wenn du das zusätzlich einschaltest, und die Einstellungen der App bleiben auf jedem Gerät.',
  bookshelf_sync_consent:
    'Wenn du beginnst, wird eine Kopie deiner Bibliothek an den Server von Bookshelf bei Cloudflare geschickt. Cloudflare könnte sie technisch gesehen lesen. Von da an synchronisiert dieses Gerät automatisch, nach Änderungen und wenn du die App öffnest; das kannst du hier ausschalten.',
  bookshelf_sync_privacy_link: 'Was geschickt wird und wie lange es bleibt',
  bookshelf_sync_start: 'Synchronisieren beginnen',
  bookshelf_sync_auto: 'Automatisch synchronisieren',
  bookshelf_sync_auto_how:
    'Nach Änderungen und wenn du die App öffnest oder zu ihr zurückkommst. Ausgeschaltet synchronisiert dieses Gerät nur, wenn du „Jetzt synchronisieren“ drückst, und was online ist, bleibt dort.',
  bookshelf_sync_auto_refused:
    'Der Browser konnte die Einstellung „Automatisch synchronisieren“ nicht speichern, deshalb synchronisiert dieses Gerät nicht von selbst. Drücke nach Änderungen „Jetzt synchronisieren“ oder versuche es noch einmal mit dem Schalter.',
  bookshelf_sync_no_covers:
    'Bücher ohne Titelbild auf diesem Gerät: {}. Titelbilder können auch synchronisiert werden, oder die App sucht sie online.',
  bookshelf_sync_auto_missing:
    'Das automatische Synchronisieren konnte nicht geladen werden, deshalb geschieht zurzeit nichts von selbst. Lade die Seite neu, sobald du online bist, oder drücke „Jetzt synchronisieren“.',
  bookshelf_sync_hint_attention:
    'Im Moment wird nichts automatisch synchronisiert, weil du gebraucht wirst. Drücke „Jetzt synchronisieren“, um zu sehen, was zu entscheiden ist.',
  bookshelf_sync_open: 'Öffnen',
  bookshelf_sync_last: 'Zuletzt synchronisiert: {}',
  bookshelf_sync_never: 'Noch nicht synchronisiert',
  bookshelf_sync_now: 'Jetzt synchronisieren',
  bookshelf_sync_stop: 'Auf diesem Gerät nicht mehr synchronisieren',
  bookshelf_sync_running: 'Wird synchronisiert…',
  bookshelf_sync_comparing: 'Die beiden Bibliotheken werden verglichen…',
  bookshelf_sync_joining: 'Die beiden Bibliotheken werden zusammengeführt…',
  bookshelf_sync_stopping: 'Wird beendet…',
  bookshelf_sync_done_nothing: 'Alles ist auf dem neuesten Stand.',
  bookshelf_sync_done_received:
    'Fertig. Die Änderungen von deinen anderen Geräten sind jetzt hier.',
  bookshelf_sync_done_sent: 'Fertig. Deine Änderungen sind jetzt online.',
  bookshelf_sync_done_both:
    'Fertig. Deine Änderungen sind jetzt online, und die von deinen anderen Geräten sind hier.',
  bookshelf_sync_stopped:
    'Dieses Gerät synchronisiert nicht mehr. Deine Bücher sind noch hier, und die Kopie online bleibt, bis du das Konto löschst.',
  bookshelf_sync_rests:
    'Die Bibliothek auf diesem Gerät wird mit einem Konto synchronisiert. Das ruht, bis du dich dort wieder anmeldest.',
  bookshelf_sync_hint_restored:
    'Die Bibliothek hier wurde durch eine Sicherung ersetzt. Drücke „Jetzt synchronisieren“, dann wirst du gefragt, was gelten soll.',
  bookshelf_sync_hint_replaced:
    'Die Bibliothek online wurde auf einem anderen Gerät ersetzt. Drücke „Jetzt synchronisieren“, um zu entscheiden, was hier geschieht.',
  bookshelf_sync_hint_joining:
    'Diese Bibliothek und die online sind noch nicht zusammengeführt. Drücke „Jetzt synchronisieren“.',
  bookshelf_sync_again:
    'Seit deiner Antwort hat sich etwas geändert, darum ist nichts geschehen. Bitte sieh noch einmal nach.',
  bookshelf_sync_not_now: 'Nicht jetzt',
  bookshelf_sync_continue: 'Weiter',
  bookshelf_sync_join_question: 'Diese Bibliothek und die online haben beide Bücher',
  bookshelf_sync_join_question_only_goals: 'Hier sind nur Leseziele, und online sind Bücher',
  bookshelf_sync_join_question_no_books: 'Die Bibliothek online hat keine Bücher',
  bookshelf_sync_join_how:
    'Vergleiche sie zuerst: Du siehst, was zusammengehört und was dazukommt. Nichts ändert sich, bevor du zustimmst.',
  bookshelf_sync_compare: 'Die beiden Bibliotheken vergleichen',
  bookshelf_sync_join_title: 'Die beiden Bibliotheken zusammenführen',
  bookshelf_sync_join_action: 'Zusammenführen',
  bookshelf_sync_join_again:
    'Eine der beiden Bibliotheken hat sich seit der letzten Vorschau geändert. Dies ist eine neue, und es ist noch nichts geschehen.',
  bookshelf_sync_join_sends: 'Was nur in dieser Bibliothek ist, kommt auch online.',
  bookshelf_sync_join_nothing: 'Die Bibliothek online hat nichts, was hier nicht schon ist.',
  bookshelf_sync_join_new_trashed: 'Davon online im Papierkorb: {}',
  bookshelf_sync_join_two_versions: 'Bücher, die sich von denen online unterscheiden: {}',
  bookshelf_sync_join_in_trash:
    'Bücher in deinem Papierkorb, die online in Gebrauch sind und in deine Regale zurückkommen: {}',
  bookshelf_sync_join_deleted:
    'Auf einem anderen Gerät gelöschte Bücher, die hier in den Papierkorb kommen: {}',
  bookshelf_sync_join_goals_theirs: 'Die online nehmen: {}',
  bookshelf_sync_join_questions_how:
    'Diese Bücher online sehen aus wie Bücher, die du hast. Ein eigenes Buch kommt neben deinem dazu.',
  bookshelf_sync_join_online: 'Online: {}',
  bookshelf_sync_join_done: 'Die beiden Bibliotheken sind jetzt eine',
  bookshelf_sync_join_goals_changed: 'Leseziele: aus der Bibliothek online ergänzt.',
  bookshelf_sync_join_without_copy: 'Ohne Kopie zusammenführen',
  bookshelf_sync_restored_title:
    'Die Bibliothek hier wurde durch eine Sicherung ersetzt. Was soll gelten?',
  bookshelf_sync_restored_empty:
    'Die Bibliothek hier wurde durch eine Sicherung ersetzt, und online ist noch nichts. Soll sie online gehen?',
  bookshelf_sync_restored_empty_how:
    'Eine Kopie dieser Bibliothek wird an den Server von Bookshelf geschickt. Solange du nicht zustimmst, bleibt sie nur auf diesem Gerät.',
  bookshelf_sync_restored_send: 'Online stellen',
  bookshelf_bulk_meanwhile:
    'Inzwischen wurden einige dieser Bücher ({}) geändert oder gelöscht, deshalb wurde nichts gespeichert: {}. Drücke noch einmal „Speichern“, um sie trotzdem zu ändern.',
  bookshelf_bulk_none_left:
    'Keines dieser Bücher ist noch in deiner Bibliothek, deshalb wurde nichts gespeichert: {}.',
  bookshelf_sync_take_add: 'Beide zusammen',
  bookshelf_sync_take_add_how: 'Die Bibliothek hier und die online werden verglichen und zu einer.',
  bookshelf_sync_take_online: 'Die Bibliothek online',
  bookshelf_sync_take_online_how:
    'Sie ersetzt die Bibliothek hier, die vorher als Sicherheitskopie gespeichert wird.',
  bookshelf_sync_take_mine: 'Diese Bibliothek, auf allen Geräten',
  bookshelf_sync_take_mine_how:
    'Die Bibliothek online wird durch diese ersetzt, und deine anderen Geräte übernehmen sie beim Synchronisieren.',
  bookshelf_sync_replace_title: 'Die Bibliothek online ersetzen?',
  bookshelf_sync_replace_body:
    'Die Bibliothek auf diesem Gerät nimmt ihren Platz ein. Bücher, die es nur online gibt, verschwinden dort und beim Synchronisieren auch von deinen anderen Geräten.',
  bookshelf_sync_replace: 'Ersetzen',
  bookshelf_sync_replaced_title:
    'Die Bibliothek online wurde auf einem anderen Gerät ersetzt, und hier sind Änderungen, die nicht geschickt wurden',
  bookshelf_sync_replaced_unknown:
    'Die Bibliothek online wurde auf einem anderen Gerät ersetzt, und die App kann nicht feststellen, was hier seit dem letzten Synchronisieren geändert wurde',
  bookshelf_sync_replaced_only: 'Die Bibliothek online wurde auf einem anderen Gerät ersetzt',
  bookshelf_sync_replaced_only_how:
    'Sie ersetzt die Bibliothek hier. Hier gibt es keine Änderungen, die nicht geschickt wurden.',
  bookshelf_sync_replaces_copy:
    'Vorher wird die Bibliothek hier als Sicherheitskopie gespeichert. Sie ersetzt eine frühere Sicherheitskopie.',
  bookshelf_sync_unsent_add: 'Übernehmen und meine Änderungen ergänzen',
  bookshelf_sync_unsent_add_how:
    'Was hier seit dem letzten Synchronisieren dazukam oder geändert wurde, wird ergänzt. Was hier gelöscht wurde, wird dort nicht gelöscht.',
  bookshelf_sync_unsent_drop: 'So übernehmen, wie sie ist',
  bookshelf_sync_unsent_drop_how:
    'Sie ersetzt die Bibliothek hier. Die nicht geschickten Änderungen sind dann nur noch in der Sicherheitskopie.',
  bookshelf_sync_leaving_title: 'Bücher, die hier aus deinen Regalen verschwinden würden: {}',
  bookshelf_sync_leaving_how:
    'Sie wurden auf einem anderen Gerät gelöscht oder in den Papierkorb gelegt. Wenn du zustimmst, wird deine Bibliothek hier vorher als Sicherheitskopie gespeichert.',
  bookshelf_sync_leaving_trash: 'in den Papierkorb',
  bookshelf_sync_leaving_gone: 'endgültig gelöscht',
  bookshelf_sync_leaving_agree: 'Auch hier entfernen',
  bookshelf_sync_newer:
    'Die Bibliothek online wurde von einer neueren Version von Bookshelf gespeichert. Lade die Seite neu, um diese hier zu aktualisieren.',
  bookshelf_sync_reload: 'Seite neu laden',
  bookshelf_sync_too_big:
    'Deine Bibliothek ist zu groß zum Schicken: Gepackt darf eine Kopie 5 MB haben. Sehr lange Notizen und Beschreibungen brauchen am meisten Platz.',
  bookshelf_sync_damaged:
    'Die Bibliothek online kann nicht gelesen werden. Die auf diesem Gerät kann ihren Platz einnehmen.',
  bookshelf_sync_damaged_here:
    'Etwas in dieser Bibliothek kann nicht geschickt werden. Es wurde nichts geändert, weder hier noch online.',
  bookshelf_sync_busy:
    'Deine Bibliothek hat sich währenddessen immer wieder geändert. Versuche es gleich noch einmal.',
  bookshelf_sync_unavailable:
    'Der Server ist gerade nicht erreichbar. Es ist nichts verloren: Versuche es später noch einmal.',
  bookshelf_sync_too_many:
    'Mehr lässt sich an einem Tag nicht synchronisieren. Es ist nichts verloren: Versuche es morgen noch einmal.',
  bookshelf_sync_signed_out:
    'Du bist nicht mehr angemeldet. Melde dich erneut an, um weiter zu synchronisieren.',
  bookshelf_sync_elsewhere: 'Bookshelf synchronisiert schon in einem anderen Tab oder Fenster.',
  bookshelf_sync_failed:
    'Beim Synchronisieren ist etwas schiefgegangen. Versuche es noch einmal; wenn es wieder geschieht, lade die Seite neu.',
  bookshelf_sync_failed_copy:
    'Eine Sicherheitskopie deiner Bibliothek hier konnte nicht gespeichert werden, darum wurde nichts geändert.',
  bookshelf_sync_other:
    'Die Bibliothek auf diesem Gerät wird mit einem anderen Konto synchronisiert, nicht mit dem, bei dem du angemeldet bist. Bis du entscheidest, wird nichts synchronisiert.',
  bookshelf_sync_other_how:
    'Um mit dem anderen Konto weiterzumachen, melde dich ab und dort an. Oder beginne mit diesem Konto: Die Bücher hier werden dann dorthin geschickt und mit denen zusammengeführt, die es hat.',
  bookshelf_sync_other_start: 'Beenden und mit diesem Konto beginnen',
  bookshelf_older_title: 'Bücher aus früheren Kopien',
  bookshelf_older_how:
    'Wenn du synchronisierst, bleiben frühere Kopien deiner Bibliothek einige Tage online. Wähle eine aus, um zu sehen, welche ihrer Bücher hier fehlen. Bücher werden nur hinzugefügt: Was hier ist, wird weder geändert noch entfernt.',
  bookshelf_older_looking: 'Frühere Kopien werden gesucht…',
  bookshelf_older_none: 'Es gibt online noch keine früheren Kopien.',
  bookshelf_older_behind:
    'Ein anderes Gerät hat etwas Neueres gespeichert, das noch nicht hier ist. Es kommt mit „Jetzt synchronisieren“.',
  bookshelf_older_only_newer:
    'Es lässt sich noch nichts Früheres zeigen: Was online ist, ist neuer als die Bibliothek hier oder gleich. Drücke „Jetzt synchronisieren“ und sieh dann noch einmal nach.',
  bookshelf_older_unknown_size:
    'Was dieses Gerät von der letzten Synchronisierung behalten hat, kann nicht gelesen werden. Darum ist nicht bekannt, ob diese Bücher noch Platz haben, und es wurde nichts hinzugefügt. Drücke zuerst „Jetzt synchronisieren“.',
  bookshelf_older_reading: 'Die Kopie wird gelesen…',
  bookshelf_older_copy: 'Kopie vom {}',
  bookshelf_older_missing: 'Bücher darin, die hier fehlen: {}',
  bookshelf_older_trash:
    'Bücher, die hier im Papierkorb liegen, stehen nicht in dieser Liste: Dort gibt es „{}“.',
  bookshelf_older_double:
    'Vielleicht doppelt: Ein ähnliches Buch ist schon hier oder im Papierkorb.',
  bookshelf_older_add: 'Zu meiner Bibliothek hinzufügen: {}',
  bookshelf_older_added: 'Hinzugefügte Bücher: {}',
  bookshelf_older_others: 'Andere Kopien',
  bookshelf_older_pruned:
    'Diese Kopie ist nicht mehr online. Das ist die Liste, wie sie jetzt ist.',
  bookshelf_older_damaged: 'Diese Kopie kann nicht gelesen werden. Wähle eine andere.',
  bookshelf_older_newer:
    'Diese Kopie wurde von einer neueren Version von Bookshelf gespeichert. Lade die Seite neu, um diese hier zu aktualisieren.',
  bookshelf_older_too_big:
    'Mit diesen Büchern wäre deine Bibliothek zu groß zum Synchronisieren, darum wurde nichts hinzugefügt. Wähle weniger aus.',
  bookshelf_older_outdated:
    'Das Konto oder die Synchronisierung auf diesem Gerät hat sich inzwischen geändert, darum wurde nichts getan. Schließe das hier und öffne es noch einmal.',
  bookshelf_older_failed:
    'Etwas ist schiefgegangen. Versuche es noch einmal; wenn es wieder geschieht, lade die Seite neu.',
  bookshelf_older_no_covers:
    'Diese Kopien enthalten keine Titelbilder. Titelbilder können auch synchronisiert werden: siehe „Titelbilder“ auf der Seite dahinter.',
  bookshelf_coversync_title: 'Titelbilder',
  bookshelf_coversync_off:
    'Titelbilder werden nicht synchronisiert. Schalte das ein, um sie auch auf deinen anderen Geräten zu haben.',
  bookshelf_coversync_off_here:
    'Das Synchronisieren der Titelbilder ist auf diesem Gerät ausgeschaltet. Die Titelbilder online bleiben dort.',
  bookshelf_coversync_deleted:
    'Die Titelbilder online wurden gelöscht. Das Synchronisieren der Titelbilder ist ausgeschaltet.',
  bookshelf_coversync_unconfirmed:
    'Das Synchronisieren der Titelbilder ist ausgeschaltet, aber es konnte nicht bestätigt werden, ob die Titelbilder online gelöscht wurden.',
  bookshelf_coversync_not_possible:
    'Nur die ersten 40 Konten können Titelbilder synchronisieren, und deines gehört nicht dazu.',
  bookshelf_coversync_switch_on: 'Auch Titelbilder synchronisieren…',
  bookshelf_coversync_ask_title: 'Auch Titelbilder synchronisieren?',
  bookshelf_coversync_ask_deleted:
    'Die Titelbilder online wurden auf einem deiner Geräte gelöscht.',
  bookshelf_coversync_ask_body:
    'Alle Titelbilder dieses Geräts werden geschickt, auch deine eigenen Fotos. Ein Foto aus einer Sicherung kann enthalten, wann und wo es aufgenommen wurde; wird ein Bild von diesem Gerät gewählt oder zugeschnitten, ist das entfernt. Sie liegen bei Cloudflare neben deinen Büchern, bis du sie hier löschst oder das Konto löschst, auch wenn du ein Titelbild von einem Buch entfernst.',
  bookshelf_coversync_ask_size: 'Zu schicken: etwa {} MB.',
  bookshelf_coversync_ask_day: 'Von selbst bewegt dieses Gerät höchstens 10 MB Titelbilder am Tag.',
  bookshelf_coversync_ask_yes: 'Titelbilder synchronisieren',
  bookshelf_coversync_counts: 'Titelbilder hier: {}. Online: {}.',
  bookshelf_coversync_room: 'Online belegt: {} von {} MB',
  bookshelf_coversync_switching: 'Wird eingeschaltet…',
  bookshelf_coversync_on: 'Das Synchronisieren der Titelbilder ist eingeschaltet.',
  bookshelf_coversync_running: 'Titelbilder werden synchronisiert…',
  bookshelf_coversync_deleting: 'Die Titelbilder online werden gelöscht…',
  bookshelf_coversync_left: 'Noch zu übertragen: {} (etwa {} MB)',
  bookshelf_coversync_get_all: 'Jetzt alle Titelbilder holen (etwa {} MB)',
  bookshelf_coversync_stop_all: 'Holen der Titelbilder anhalten',
  bookshelf_coversync_all_done: 'Alle Titelbilder sind synchronisiert.',
  bookshelf_coversync_stop: 'Titelbilder nicht mehr synchronisieren',
  bookshelf_coversync_delete: 'Titelbilder online löschen…',
  bookshelf_coversync_delete_title: 'Titelbilder online löschen?',
  bookshelf_coversync_delete_body:
    'Die Titelbilder online werden gelöscht. Jedes Gerät behält seine eigenen, und das Synchronisieren der Titelbilder wird auf allen ausgeschaltet.',
  bookshelf_coversync_delete_yes: 'Löschen',
  bookshelf_coversync_delete_done: 'Die Titelbilder online wurden gelöscht.',
  bookshelf_coversync_today_server:
    'Für heute ist es genug. Die Titelbilder kommen nach dem {} weiter.',
  bookshelf_coversync_today_device:
    'Von selbst bewegen sich höchstens 10 MB Titelbilder am Tag. Der Rest folgt nach dem {}; „Jetzt alle Titelbilder holen“ wartet nicht.',
  bookshelf_coversync_space:
    'Auf diesem Gerät ist nicht genug Platz. Schaffe Platz und drücke dann „Jetzt alle Titelbilder holen“.',
  bookshelf_coversync_full:
    'Online ist kein Platz mehr. Wenn du die Titelbilder online löschst und neu schickst, wird auch der Platz von Büchern frei, die es nicht mehr gibt.',
  bookshelf_coversync_offline:
    'Du bist offline. Die Titelbilder kommen weiter, sobald du wieder online bist.',
  bookshelf_coversync_elsewhere:
    'Ein anderer Tab oder ein anderes Fenster synchronisiert gerade die Titelbilder.',
  bookshelf_coversync_unavailable:
    'Der Server ist gerade nicht erreichbar. Die Titelbilder kommen später weiter.',
  bookshelf_coversync_busy:
    'Auch deine anderen Geräte synchronisieren gerade Titelbilder. Versuche es gleich noch einmal.',
  bookshelf_coversync_failed:
    'Bei den Titelbildern ist etwas schiefgegangen. Versuche es noch einmal; wenn es wieder geschieht, lade die Seite neu.',
  bookshelf_coversync_differ: 'Bücher, deren Titelbild hier anders ist als online: {}',
  bookshelf_coversync_kept: 'Bücher mit verschiedenen Titelbildern, die so bleiben: {}',
  bookshelf_coversync_compare: 'Vergleichen',
  bookshelf_coversync_compare_title: 'Titelbilder vergleichen',
  bookshelf_coversync_compare_how:
    'Wähle, welches Titelbild jedes Buch haben soll. Bevor du deine Wahl speicherst, ändert sich nichts.',
  bookshelf_coversync_all_online: 'Für alle die online auswählen',
  bookshelf_coversync_all_mine: 'Für alle die dieses Geräts auswählen',
  bookshelf_coversync_all_left: 'Für alle „So lassen“ auswählen',
  bookshelf_coversync_here: 'Hier',
  bookshelf_coversync_online: 'Online',
  bookshelf_coversync_alt_here: 'Titelbild hier: {}',
  bookshelf_coversync_alt_online: 'Titelbild online: {}',
  bookshelf_coversync_pick_mine: 'Das hiesige nehmen',
  bookshelf_coversync_pick_online: 'Das online nehmen',
  bookshelf_coversync_pick_left: 'So lassen',
  bookshelf_coversync_apply: 'Meine Wahl speichern: {}',
  bookshelf_coversync_no_picture: 'Dieses Bild kann nicht gezeigt werden.',
  bookshelf_coversync_loading: 'Bilder werden geladen…',
  bookshelf_coversync_not_loaded: 'Die Bilder konnten nicht geladen werden.',
  bookshelf_coversync_changed:
    'Inzwischen hat sich etwas geändert, und nichts wurde beantwortet. Bitte sieh noch einmal nach.',
  bookshelf_coversync_counted:
    'Inzwischen hat sich etwas geändert: {} von {} Antworten zählen. Bitte sieh dir die anderen noch einmal an.',
  bookshelf_coversync_size_failed: 'Wie viel geschickt würde, konnte nicht berechnet werden.',
  bookshelf_coversync_counts_here: 'Titelbilder hier: {}.',
  bookshelf_coversync_selected: 'Ausgewählt für {} Bücher: {}',
  bookshelf_coversync_previous: 'Vorherige Bücher',
  bookshelf_coversync_next: 'Nächste Bücher',
  bookshelf_coversync_range: '{} bis {} von {}',
  bookshelf_coversync_saving: 'Deine Wahl wird gespeichert…',
  bookshelf_coversync_counting: 'Es wird berechnet, wie viel geschickt würde…',
  bookshelf_coversync_selected_one: 'Ausgewählt für 1 Buch: {}',
  bookshelf_coversync_unseen_one: 'Darunter ist 1 Buch, das du nicht angesehen hast.',
  bookshelf_coversync_unseen: 'Darunter sind {} Bücher, die du nicht angesehen hast.',
  bookshelf_coversync_dropped_one: '1 deiner Entscheidungen passt nicht mehr und wurde entfernt.',
  bookshelf_coversync_dropped: '{} deiner Entscheidungen passen nicht mehr und wurden entfernt.',
  bookshelf_coversync_book_of: '{}, {} von {}',
  bookshelf_coversync_answered: 'Deine Wahl ist gespeichert.',
  bookshelf_coversync_exceptions: 'Bücher, deren Titelbild nicht synchronisiert wird: {}',
  bookshelf_coversync_show: 'Bücher anzeigen',
  bookshelf_coversync_hide: 'Bücher ausblenden',
  bookshelf_coversync_why_too_big: 'Das Bild ist größer als 1 MB.',
  bookshelf_coversync_why_unsupported: 'Dieser Browser kann das Bild nicht lesen.',
  bookshelf_coversync_why_removed: 'Du hast das Titelbild hier entfernt.',
  bookshelf_coversync_why_unusable: 'Das Titelbild online kann hier nicht gezeigt werden.',
  bookshelf_coversync_why_full: 'Online ist kein Platz mehr.',
  bookshelf_coversync_missing:
    'Bücher ohne Titelbild auf diesem Gerät: {}. Die App kann sie online suchen.',
};
