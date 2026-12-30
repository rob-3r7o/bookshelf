// Italian for the texts that exist only in Bookshelf (`bookshelf_*` in en.ts); the others come from
// Openreads (languages/it-IT.json). Loaded with that file. Same words as Openreads' translation:
// copertina, etichetta, voto, lettura; informal "tu". `{}` stand in the same order as in English.
import type { BookshelfTexts } from './en';

export const bookshelfIt: BookshelfTexts = {
  // Not translated by Openreads yet.
  csv_not_valid: "Questo file CSV non corrisponde all'importazione scelta",

  bookshelf_language_load_failed:
    'Impossibile caricare la lingua. Controlla la connessione, ricarica la pagina e riprova.',
  bookshelf_scanner_torch_on: 'Accendi la torcia',
  bookshelf_scanner_torch_off: 'Spegni la torcia',
  bookshelf_scanner_close: 'Chiudi lo scanner',
  bookshelf_scanner_manual_label: "Oppure scrivi l'ISBN",
  bookshelf_scanner_invalid_isbn: 'Inserisci un ISBN valido di 13 cifre che inizia con 978 o 979',
  bookshelf_scanner_use: 'Usa',
  bookshelf_scanner_scanning: 'Scansione in corso…',
  bookshelf_scanner_scanned: 'ISBN letto: {}',
  bookshelf_scanner_hint:
    "Ancora niente? Tieni fermo il codice a barre dentro il riquadro, accendi la torcia se c'è, oppure scrivi l'ISBN qui sotto.",
  bookshelf_scanner_preview: 'Anteprima della fotocamera',
  bookshelf_scanner_permission_denied:
    "L'accesso alla fotocamera è stato negato. Consentilo per questo sito nelle impostazioni del browser, oppure scrivi l'ISBN qui sotto.",
  bookshelf_scanner_no_camera:
    "Su questo dispositivo non è stata trovata una fotocamera utilizzabile. Scrivi l'ISBN qui sotto.",
  bookshelf_scanner_unsupported:
    "Qui la fotocamera non è disponibile (serve HTTPS). Scrivi l'ISBN qui sotto.",
  bookshelf_scanner_failed: "Impossibile avviare la fotocamera. Scrivi l'ISBN qui sotto.",
  bookshelf_scanner_decoder_failed:
    "Impossibile caricare il lettore di codici a barre. Controlla la connessione e ricarica la pagina, oppure scrivi l'ISBN qui sotto.",
  bookshelf_scanner_capture_failed:
    "Su questo dispositivo il lettore di codici a barre non riesce a leggere l'immagine della fotocamera. Scrivi l'ISBN qui sotto.",
  bookshelf_filtered_empty: 'Nessun libro corrisponde ai filtri attuali.',
  bookshelf_clear_filters: 'Rimuovi i filtri',
  bookshelf_unsaved_changes_title: 'Annullare le modifiche?',
  bookshelf_unsaved_changes_body: 'Le modifiche non sono salvate e andranno perse.',
  bookshelf_unsaved_discard: 'Esci senza salvare',
  bookshelf_unsaved_keep: 'Continua a modificare',
  // The book form that was open when the app was closed.
  bookshelf_unfinished_form: 'Non hai finito di inserire un libro',
  bookshelf_unfinished_not_saved: 'Non ancora salvato: {}',
  bookshelf_unfinished_continue: 'Continua',
  bookshelf_unfinished_discard: 'Scarta',
  bookshelf_unfinished_discarded: 'Libro non salvato scartato',
  bookshelf_unfinished_deleted:
    'Questo libro è stato eliminato. Se salvi, viene aggiunto come libro nuovo.',
  bookshelf_remove_cover: 'Rimuovi la copertina',
  bookshelf_not_found: 'Questo libro non esiste (forse è stato eliminato).',
  bookshelf_go_home: 'Torna ai tuoi libri',
  bookshelf_aria_sort_direction: "Direzione dell'ordinamento",
  bookshelf_aria_clear_field: 'Svuota il campo',
  bookshelf_aria_remove_tag: "Rimuovi l'etichetta {}",
  bookshelf_aria_favourite: 'Preferito',
  bookshelf_db_opening: 'Apertura dei tuoi libri',
  bookshelf_db_in_use_title: "Bookshelf è aperto in un'altra scheda",
  bookshelf_db_in_use_body: "Chiudi l'altra scheda, poi riprova qui.",
  bookshelf_db_private:
    'In questa finestra del browser Bookshelf non può salvare i tuoi libri (navigazione privata?). Aprilo in una finestra normale.',
  bookshelf_db_unavailable: 'Questo browser non permette di salvare dati sul dispositivo: {}',
  bookshelf_db_failed: 'Impossibile aprire i tuoi libri: {}',
  bookshelf_app_name: 'Bookshelf',
  bookshelf_welcome_title: 'Ti diamo il benvenuto in Bookshelf',
  bookshelf_welcome_intro: 'Bookshelf ti aiuterà a tenere traccia dei tuoi libri.',
  bookshelf_welcome_storage:
    'I tuoi libri sono salvati solo in questo browser, su questo dispositivo: fai un backup ogni tanto.',
  bookshelf_trash: 'Cestino',
  bookshelf_more_actions: 'Altre azioni',
  bookshelf_main_navigation: 'Navigazione principale',
  bookshelf_screen_pending: 'Questa schermata non è ancora stata creata.',
  bookshelf_page_not_found: 'Questa pagina non esiste.',
  bookshelf_back: 'Indietro',
  bookshelf_close: 'Chiudi',
  bookshelf_shortcuts_title: 'Scorciatoie da tastiera',
  bookshelf_book_count: 'Libri: {}',
  bookshelf_selected_count: 'Selezionati: {}',
  bookshelf_selected_hidden: '(non visibili: {})',
  bookshelf_clear_selection: 'Annulla la selezione',
  bookshelf_select: 'Seleziona',
  bookshelf_select_book: 'Seleziona {}',
  bookshelf_aria_book_list: 'Libri in questa lista',
  bookshelf_sort_ascending: 'Crescente',
  bookshelf_sort_descending: 'Decrescente',
  bookshelf_filters_active: 'Ci sono filtri attivi',
  bookshelf_bulk_hidden_note:
    'Vale anche per i libri selezionati che la lista e i filtri attuali non mostrano: {}.',
  bookshelf_publisher_cannot_be_empty: 'Il campo "Editore" non può essere vuoto',
  bookshelf_shortcut_help: 'Mostra le scorciatoie da tastiera',
  bookshelf_show_full_text: 'Mostra tutto il testo',
  bookshelf_loading: 'Caricamento…',
  bookshelf_screen_load_failed:
    'Impossibile caricare questa pagina. Controlla la connessione e riprova.',
  bookshelf_screen_crashed: 'Si è verificato un problema in questa pagina.',
  bookshelf_loading_book: 'Caricamento del libro',
  bookshelf_action_failed: 'Impossibile salvare la modifica. Riprova.',
  bookshelf_load_failed: 'Impossibile caricare questo libro.',
  bookshelf_no_books_found: 'Nessun libro trovato.',
  bookshelf_search_results: 'Risultati della ricerca',
  bookshelf_loading_deleted_books: 'Caricamento dei libri cancellati',
  bookshelf_deleted_books_load_failed: 'Impossibile caricare i libri cancellati.',
  bookshelf_loading_books: 'Caricamento dei libri',
  bookshelf_books_load_failed: 'Impossibile caricare questi libri.',
  bookshelf_save_failed: 'Impossibile salvare il libro. Le modifiche sono ancora qui: riprova.',
  bookshelf_saving: 'Salvataggio',
  bookshelf_conflict_title: 'Nel frattempo questo libro è cambiato',
  bookshelf_conflict_body:
    "Il libro salvato è cambiato dopo che l'hai aperto. Puoi sovrascriverlo con le tue modifiche, oppure ricaricarlo e rinunciare alle tue modifiche.",
  bookshelf_conflict_reload: 'Ricarica il libro',
  bookshelf_conflict_overwrite: 'Sovrascrivi',
  bookshelf_missing_title: 'Questo libro non esiste più',
  bookshelf_missing_body:
    'È stato eliminato mentre lo modificavi. Le tue modifiche sono ancora in questa pagina, così puoi copiare quello che ti serve.',
  bookshelf_status_label: 'Stato',
  bookshelf_rating_of_five: '{} su 5',
  bookshelf_rating_none: 'Nessun voto',
  bookshelf_reading_heading: 'Lettura {}',
  bookshelf_remove_reading: 'Rimuovi la lettura {}',
  bookshelf_clear_named: 'Svuota {}',
  bookshelf_clear_reading_time: 'Rimuovi il tempo di lettura personalizzato',
  bookshelf_add_tag: "Aggiungi un'etichetta",
  bookshelf_tags_selected: 'Etichette selezionate',
  bookshelf_change_cover: 'Cambia la copertina',
  bookshelf_cover_preparing: 'Preparazione della copertina',
  bookshelf_cover_unreadable:
    "Questo file non può essere usato come copertina. Scegli un'immagine.",
  bookshelf_cover_preview: 'Anteprima della copertina',
  bookshelf_cover_section: 'Copertina',
  bookshelf_ol_search_label: 'Cerca in Open Library',
  bookshelf_ol_results_for: 'Risultati per {}',
  bookshelf_ol_search_instead: 'Cerca invece {}',
  bookshelf_ol_did_you_mean: 'Forse cercavi {}?',
  bookshelf_ol_suggestions: 'Suggerimenti: {}',
  bookshelf_ol_suggestions_label: 'Suggerimenti',
  bookshelf_ol_search_type: 'Cerca per',
  bookshelf_ol_searching: 'Ricerca in Open Library',
  bookshelf_ol_load_more: 'Mostra altri risultati',
  bookshelf_ol_loading_more: 'Caricamento di altri risultati',
  bookshelf_ol_offline: 'Sei offline. Per usare Open Library serve una connessione a Internet.',
  bookshelf_ol_unreachable:
    'Impossibile raggiungere Open Library. Controlla la connessione a Internet e riprova.',
  bookshelf_ol_busy: 'In questo momento Open Library è sovraccarica. Riprova più tardi.',
  bookshelf_ol_error: 'Open Library non ha risposto come previsto. Riprova.',
  bookshelf_cover_options: 'Opzioni della copertina',
  bookshelf_cover_downloading: 'Download della copertina',
  bookshelf_cover_load_failed: 'Impossibile leggere la copertina attuale.',
  bookshelf_crop_loading: "Caricamento dell'immagine",
  bookshelf_crop_rotate_left: 'Ruota a sinistra',
  bookshelf_crop_rotate_right: 'Ruota a destra',
  bookshelf_crop_shape: 'Forma del ritaglio',
  bookshelf_crop_free: 'Libera',
  bookshelf_crop_original: 'Originale',
  bookshelf_crop_ratio_1_1: '1:1',
  bookshelf_crop_ratio_2_3: '2:3',
  bookshelf_crop_ratio_3_4: '3:4',
  bookshelf_crop_apply: 'Applica',
  bookshelf_crop_area: 'Area di ritaglio. Le frecce la spostano; con Maiusc si sposta di più.',
  bookshelf_crop_handle_nw: "Ridimensiona dall'angolo in alto a sinistra",
  bookshelf_crop_handle_n: 'Ridimensiona dal bordo superiore',
  bookshelf_crop_handle_ne: "Ridimensiona dall'angolo in alto a destra",
  bookshelf_crop_handle_e: 'Ridimensiona dal bordo destro',
  bookshelf_crop_handle_se: "Ridimensiona dall'angolo in basso a destra",
  bookshelf_crop_handle_s: 'Ridimensiona dal bordo inferiore',
  bookshelf_crop_handle_sw: "Ridimensiona dall'angolo in basso a sinistra",
  bookshelf_crop_handle_w: 'Ridimensiona dal bordo sinistro',
  bookshelf_editions_list: 'Edizioni',
  bookshelf_editions_loading: 'Caricamento delle edizioni',
  bookshelf_editions_untitled: 'Edizione senza titolo',
  bookshelf_editions_count: 'Edizioni mostrate: {}',
  bookshelf_editions_count_of: 'Edizioni mostrate: {} di {}',
  bookshelf_editions_empty: 'Open Library non elenca edizioni di questo libro.',
  bookshelf_editions_no_covers: 'Nessuna edizione di questo libro ha una copertina.',
  bookshelf_editions_no_covers_yet: 'Nessuna delle edizioni caricate finora ha una copertina.',
  bookshelf_editions_not_found: 'Open Library non conosce questo libro.',
  bookshelf_form_cover_failed:
    'Impossibile scaricare la copertina. Puoi comunque aggiungerne una tu.',
  bookshelf_cover_editions: 'Copertine di altre edizioni',
  bookshelf_cover_editions_no_id:
    'Per trovare altre edizioni, inserisci prima un ISBN o un Open Library ID per questo libro.',
  bookshelf_cover_editions_finding: 'Ricerca del libro',
  // Search online for the cover (P11-2)
  bookshelf_cover_search_notice_title: 'Prima di cercare',
  bookshelf_cover_search_notice_sent:
    "Per trovare le copertine, Bookshelf invia l'ISBN del libro e il suo titolo e autore, o le parole che scrivi, a:",
  bookshelf_cover_search_notice_web:
    'Un motore di ricerca web (DuckDuckGo, Google o Bing) riceve le tue parole solo quando premi il suo pulsante.',
  bookshelf_cover_search_notice_ip:
    'Come ogni sito, possono anche vedere il tuo indirizzo Internet (indirizzo IP).',
  bookshelf_cover_search_field: 'Titolo, autore o ISBN',
  bookshelf_cover_search_searching: 'Ricerca delle copertine',
  bookshelf_cover_search_count: 'Copertine trovate: {}',
  bookshelf_cover_search_results: 'Risultati della ricerca',
  bookshelf_cover_search_more: 'Mostra altre copertine',
  bookshelf_cover_search_same_isbn: 'Stesso ISBN',
  bookshelf_cover_search_some_failed: 'Nessuna risposta da: {}.',
  bookshelf_cover_search_failed:
    'La ricerca non è riuscita. Controlla la connessione a Internet e riprova.',
  bookshelf_cover_search_offline:
    "Sei offline. Per cercare serve una connessione a Internet. Puoi comunque incollare un'immagine.",
  bookshelf_cover_search_none:
    'Nessuna copertina trovata. Prova altre parole, oppure cerca sul web qui sotto.',
  bookshelf_cover_search_words_needed: 'Scrivi un titolo, un autore o un ISBN, poi premi «{}».',
  bookshelf_cover_search_web_title: 'Non la trovi? Cerca sul web',
  bookshelf_cover_search_web_how:
    "Cerca le immagini in una nuova scheda. Copia l'immagine che vuoi (l'immagine, non il suo indirizzo), torna qui e premi «{}».",
  bookshelf_cover_search_engine: 'Motore di ricerca',
  bookshelf_cover_search_web_open: 'Cerca con {}',
  bookshelf_cover_search_new_tab: 'si apre in una nuova scheda',
  bookshelf_cover_search_paste: 'Incolla copertina',
  bookshelf_cover_search_drop_hint:
    "Puoi anche incollare con la tastiera o trascinare qui un'immagine.",
  bookshelf_cover_search_paste_empty:
    "Non c'è nessuna immagine da incollare. Prima copia un'immagine, poi premi «{}».",
  bookshelf_cover_search_paste_refused:
    'Il browser non ha permesso a Bookshelf di vedere cosa hai copiato. Premi di nuovo «{}» e consentilo.',
  bookshelf_cover_search_paste_unsupported:
    "Questo browser non può incollare con questo pulsante. Salva l'immagine sul dispositivo, poi scegli «{}» nelle opzioni della copertina. Da computer puoi premere Ctrl+V qui.",
  bookshelf_cover_search_paste_address:
    "Hai copiato un indirizzo web e quel sito non permette a Bookshelf di prendere l'immagine. Copia l'immagine, non il suo indirizzo.",
  bookshelf_cover_search_unusable:
    "Questa immagine non può essere usata come copertina. Scegline un'altra.",
  bookshelf_cover_search_download_failed:
    'Impossibile scaricare la copertina. Controlla la connessione a Internet e riprova.',
  bookshelf_share_cover_title: 'Di quale libro è questa copertina?',
  bookshelf_share_cover_picture: 'Immagine condivisa',
  bookshelf_share_cover_open_form: 'Il modulo che hai aperto',
  bookshelf_share_cover_unfinished: 'Il libro che non hai finito di inserire',
  bookshelf_share_cover_no_title: 'Ancora senza titolo',
  bookshelf_share_cover_missing: 'Libri senza copertina',
  bookshelf_share_cover_more: 'Mostra altri libri',
  bookshelf_share_cover_has_one: 'Ha già una copertina',
  bookshelf_share_cover_new: 'Un nuovo libro',
  bookshelf_share_cover_gone: "Questa immagine non c'è più. Condividila di nuovo con Bookshelf.",
  bookshelf_share_cover_too_big:
    'Questa immagine è troppo grande per una copertina: il massimo è {} MB. Condividine una più piccola.',
  bookshelf_share_cover_not_stored:
    "Bookshelf non ha potuto conservare questa immagine. Forse il dispositivo è pieno. Libera un po' di spazio e condividila di nuovo.",
  bookshelf_share_cover_missed:
    'Bookshelf non era ancora pronto, quindi quello che hai condiviso non è arrivato. Condividilo di nuovo.',
  bookshelf_share_cover_elsewhere_title: "Continua nell'altra finestra",
  bookshelf_share_cover_elsewhere:
    "Bookshelf è già aperto in un'altra finestra o scheda. L'immagine è lì: scegli il libro a cui appartiene. Puoi chiudere questa pagina.",
  bookshelf_stats_loading: 'Caricamento delle statistiche',
  bookshelf_stats_updating: 'Aggiornamento delle statistiche…',
  bookshelf_stats_retry: 'Carica di nuovo le statistiche',
  bookshelf_stats_error: 'Impossibile caricare le statistiche.',
  bookshelf_stats_no_dated_readings: 'Non ci sono letture finite in questo anno.',
  bookshelf_stats_all_explanation:
    'Contano solo i libri che ora hanno lo stato Finito. "Tutti" conta ogni lettura con una data di completamento e aggiunge uno per ogni libro senza letture. Le letture non finite non si aggiungono a questi totali.',
  bookshelf_stats_select_year: 'Anno',
  bookshelf_stats_invalid_year:
    "Le statistiche di quell'anno non sono disponibili. Sono mostrati tutti gli anni.",
  bookshelf_stats_chart_data_show: 'Mostra la tabella dei dati mensili',
  bookshelf_stats_chart_data_hide: 'Nascondi la tabella dei dati mensili',
  bookshelf_stats_chart_month: 'Mese',
  bookshelf_stats_chart_format: 'Formato',
  bookshelf_stats_chart_total: 'Totale',
  bookshelf_month_january: 'Gennaio',
  bookshelf_month_february: 'Febbraio',
  bookshelf_month_march: 'Marzo',
  bookshelf_month_april: 'Aprile',
  bookshelf_month_may: 'Maggio',
  bookshelf_month_june: 'Giugno',
  bookshelf_month_july: 'Luglio',
  bookshelf_month_august: 'Agosto',
  bookshelf_month_september: 'Settembre',
  bookshelf_month_october: 'Ottobre',
  bookshelf_month_november: 'Novembre',
  bookshelf_month_december: 'Dicembre',
  bookshelf_stats_chart_inspect: '{}: libri cartacei {}, e-book {}, audiolibri {}, totale {}.',
  bookshelf_stats_chart_pages_empty:
    'I totali mensili delle pagine sono zero per tutti i formati. I libri senza numero di pagine non aggiungono pagine.',
  bookshelf_stats_chart_empty: 'In questi mesi non ci sono letture finite.',
  bookshelf_stats_chart_accessible_summary:
    '{}, grafico mensile. Usa le frecce per scorrere i mesi, oppure apri la tabella dei dati per vedere tutti i valori.',
  bookshelf_stats_chart_books_explanation:
    'Ogni lettura finita conta una volta nel mese in cui è finita, divisa per formato del libro. Le riletture contano a parte.',
  bookshelf_stats_chart_pages_explanation:
    'Per ogni lettura si usa il numero di pagine attuale del libro. I totali positivi dei formati si sommano sopra lo zero, quelli negativi sotto.',
  bookshelf_stats_status_explanation:
    'I numeri per stato mostrano lo stato attuale di ogni libro, non quelli passati.',
  bookshelf_goal_set: 'Imposta un obiettivo',
  bookshelf_goal_edit: "Modifica l'obiettivo",
  bookshelf_goal_increase_books: "Aumenta l'obiettivo di libri",
  bookshelf_goal_decrease_books: "Riduci l'obiettivo di libri",
  bookshelf_goal_increase_pages: "Aumenta l'obiettivo di pagine",
  bookshelf_goal_decrease_pages: "Riduci l'obiettivo di pagine",
  bookshelf_goal_valid_range: 'Inserisci un numero intero da 0 a 999999.',
  bookshelf_goal_save_failed:
    "Impossibile salvare l'obiettivo. Le modifiche sono ancora qui: riprova.",
  bookshelf_goal_restored_conflict:
    'I tuoi libri sono cambiati mentre modificavi questo obiettivo. Ricarica gli obiettivi attuali prima di riprovare.',
  bookshelf_goal_progress: '{} di {}',
  bookshelf_goal_percentage: '{}%',
  bookshelf_goal_on_schedule: 'In linea con il programma',
  bookshelf_goal_ahead: 'In anticipo di {} (obiettivo a oggi: {})',
  bookshelf_goal_behind: 'In ritardo di {} (obiettivo a oggi: {})',
  bookshelf_compare_with: 'Confronta con',
  bookshelf_compare_none: 'Nessun altro anno',
  bookshelf_compare_title: '{} a confronto con {}',
  bookshelf_compare_difference: 'Differenza',
  bookshelf_compare_so_far: "Libri finiti fino a questo giorno dell'anno",
  bookshelf_goal_attained: 'Obiettivo raggiunto',
  bookshelf_summary_filtered_count: 'Letture corrispondenti: {}',
  bookshelf_summary_shown_count: 'Riquadri nel poster: {} di {} letture corrispondenti',
  bookshelf_summary_tile_limit:
    "Il poster mostra al massimo 52 letture corrispondenti. I totali comprendono tutto l'anno.",
  bookshelf_summary_cover_filter_help:
    "Comprende i libri che risultano avere una copertina. Se il file di una copertina non è leggibile, al suo posto c'è il titolo.",
  bookshelf_summary_download_png: 'Scarica PNG',
  bookshelf_summary_prepare_image: "Prepara l'immagine",
  bookshelf_summary_preparing: "Preparazione dell'immagine del poster",
  bookshelf_summary_image_ready: "L'immagine del poster è pronta",
  bookshelf_summary_export_failed: 'Impossibile preparare il poster. Riprova.',
  bookshelf_summary_share_failed: 'Condivisione non riuscita. Riprova o scarica il PNG.',
  bookshelf_summary_sort_ascending: 'Prima i più vecchi o i più bassi',
  bookshelf_summary_sort_descending: 'Prima i più recenti o i più alti',
  bookshelf_summary_no_matching_covers: 'Nessun libro con copertina corrisponde a queste opzioni.',
  bookshelf_summary_reset_filters: 'Ripristina le opzioni',
  bookshelf_summary_preview: "Anteprima del poster dell'anno",
  bookshelf_summary_year_unavailable:
    'Questo anno non è disponibile. Torna alle statistiche per sceglierne uno.',
  bookshelf_summary_no_matches: 'Nessuna lettura finita corrisponde a queste opzioni.',
  bookshelf_summary_sort_direction: "Direzione dell'ordinamento",
  bookshelf_summary_image_theme: 'Tema del poster',
  bookshelf_summary_brand: 'Bookshelf',
  bookshelf_licence_name: 'GNU General Public License v2.0',
  bookshelf_third_party_licences: 'Licenze di terze parti',
  bookshelf_licences_load_failed: 'Impossibile caricare le licenze.',
  bookshelf_licences_notice: 'Avviso',
  bookshelf_based_on_openreads: 'Basato su Openreads',
  bookshelf_openreads_repository: 'Codice sorgente di Openreads',
  bookshelf_openreads_sponsor: "Sostieni l'autore di Openreads",
  bookshelf_move_up: 'Sposta {} in alto',
  bookshelf_move_down: 'Sposta {} in basso',
  bookshelf_drag_to_reorder: 'Trascina per riordinare {}',
  bookshelf_moved_to_position: '{}: ora in posizione {} di {}',
  bookshelf_default_tag_added: 'Etichetta {} aggiunta',
  bookshelf_default_tag_removed: 'Etichetta {} rimossa',
  bookshelf_default_color: 'Colore predefinito',
  bookshelf_color_red: 'Rosso',
  bookshelf_color_pink: 'Rosa',
  bookshelf_color_purple: 'Viola',
  bookshelf_color_deep_purple: 'Viola scuro',
  bookshelf_color_indigo: 'Indaco',
  bookshelf_color_blue: 'Blu',
  bookshelf_color_light_blue: 'Azzurro',
  bookshelf_color_cyan: 'Ciano',
  bookshelf_color_teal: 'Verde acqua',
  bookshelf_color_green: 'Verde',
  bookshelf_color_light_green: 'Verde chiaro',
  bookshelf_color_lime: 'Lime',
  bookshelf_color_yellow: 'Giallo',
  bookshelf_color_amber: 'Ambra',
  bookshelf_color_orange: 'Arancione',
  bookshelf_color_deep_orange: 'Arancione scuro',
  bookshelf_color_brown: 'Marrone',
  bookshelf_color_blue_grey: 'Grigio blu',
  bookshelf_color_grey: 'Grigio',
  bookshelf_hex_color: 'Codice del colore',
  bookshelf_invalid_hex_color: 'Inserisci un codice colore, per esempio #6750A4.',
  bookshelf_font_loading: 'Caricamento del carattere…',
  bookshelf_font_not_offline: 'Questo carattere non è ancora disponibile offline.',
  bookshelf_font_load_failed: 'Impossibile caricare questo carattere.',
  bookshelf_storage_title: 'Spazio di archiviazione',
  bookshelf_storage_granted:
    'Il browser si è impegnato a non eliminare da solo i tuoi libri. Conserva comunque un backup.',
  bookshelf_storage_denied:
    'Il browser potrebbe eliminare i tuoi libri per liberare spazio. Fai un backup regolarmente.',
  bookshelf_storage_unsupported:
    'Questo browser non può garantire di conservare i tuoi libri. Fai un backup regolarmente.',
  bookshelf_creating_backup: 'Creazione del backup…',
  bookshelf_exporting_csv: 'Creazione del file CSV…',
  bookshelf_restoring: 'Ripristino in corso. Tieni aperta questa pagina.',
  bookshelf_merging: 'Unione in corso. Tieni aperta questa pagina.',
  bookshelf_merged: 'Backup unito',
  bookshelf_merge_failed: "L'unione non è riuscita. La pagina del backup spiega perché.",
  bookshelf_reading_file: 'Lettura del file…',
  bookshelf_importing: 'Importazione in corso. Tieni aperta questa pagina.',
  bookshelf_backup_created:
    'File di backup creato. Dopo averlo salvato o condiviso, controlla che ci sia davvero.',
  bookshelf_csv_created:
    'File CSV creato. Dopo averlo salvato o condiviso, controlla che ci sia davvero.',
  bookshelf_download: 'Scarica',
  bookshelf_save_as: 'Salva con nome…',
  bookshelf_save_safety_copy_as: 'Salva la copia di sicurezza con nome…',
  bookshelf_save_done: 'Salvato come {}.',
  bookshelf_save_downloaded:
    'La finestra per scegliere la posizione non si è aperta, quindi il file è andato tra i download.',
  bookshelf_save_as_failed:
    "Impossibile salvare il file in quella posizione. Riprova o scegline un'altra.",
  bookshelf_save_hint:
    'Il browser salva il file tra i download. Per scegliere tu la posizione, attiva nelle sue impostazioni la richiesta di dove salvare ogni file.',
  bookshelf_save_hint_share:
    'Il browser salva il file tra i download. Per scegliere tu la posizione, usa Condividi (su iPhone o iPad: "Salva su File") o le impostazioni dei download del browser.',
  bookshelf_create_again: 'Crea di nuovo',
  bookshelf_share_failed: 'Il browser non è riuscito a condividere questo file. Salvalo.',
  bookshelf_file_outdated: 'I tuoi libri sono cambiati da quando è stato creato questo file.',
  bookshelf_report_books: 'Libri: {}',
  bookshelf_report_covers: 'Copertine: {}',
  bookshelf_backup_missing_covers: 'Copertine illeggibili, che non sono nel backup: {}',
  bookshelf_restore_confirm_file: 'Ripristinare "{}"? Libri che hai adesso: {}.',
  bookshelf_restore_confirm_safety_copy:
    'Ripristinare la copia di sicurezza con data {}? Libri che hai adesso: {}.',
  bookshelf_restore_replaces_copy:
    'I tuoi libri attuali prenderanno il posto della copia di sicurezza con data {}. Se quella copia ti serve ancora, salvala prima.',
  bookshelf_restore_without_copy: 'Ripristina senza copia',
  bookshelf_restore_without_copy_warning: 'Non potrai recuperare i libri che hai adesso.',
  bookshelf_safety_copy: 'Copia di sicurezza',
  bookshelf_safety_copy_description:
    "I tuoi libri com'erano prima dell'ultimo ripristino o dell'ultima unione, salvati in data {}. La copia è solo in questo browser.",
  bookshelf_download_safety_copy: 'Scarica la copia di sicurezza',
  bookshelf_restore_safety_copy: 'Ripristina la copia di sicurezza',
  bookshelf_restore_missing_covers: 'Copertine che mancano nel file: {}',
  bookshelf_restore_regenerated_ids: 'Libri con un nuovo ID interno: {}',
  bookshelf_restore_goals_restored: 'Obiettivi di lettura: ripristinati dal backup.',
  bookshelf_restore_goals_cleared: 'Obiettivi di lettura: cancellati, perché il backup non ne ha.',
  bookshelf_restore_goals_kept: "Obiettivi di lettura: rimasti com'erano.",
  bookshelf_restore_settings_restored: "Impostazioni dell'app: ripristinate dal backup.",
  bookshelf_restore_failed_title: 'Il ripristino non è riuscito',
  bookshelf_restore_covers_lost_title: 'Ripristinato, ma mancano alcune copertine',
  bookshelf_restore_covers_lost: 'Libri la cui copertina non è nel backup: {}',
  bookshelf_show_details: 'Mostra i dettagli',
  bookshelf_restore_interrupted_completed:
    "L'ultimo ripristino è stato interrotto, ma era già finito. I libri che vedi sono quelli ripristinati.",
  bookshelf_restore_interrupted_not_completed:
    "L'ultimo ripristino è stato interrotto e non è finito. I tuoi libri non sono cambiati.",
  bookshelf_error_too_large:
    'È troppo grande per un file di backup. I tuoi libri non sono cambiati.',
  bookshelf_error_zip_failed:
    'Impossibile comprimere o estrarre il file di backup. I tuoi libri non sono cambiati.',
  bookshelf_error_file_unreadable:
    'Impossibile leggere il file. Sceglilo di nuovo. I tuoi libri non sono cambiati.',
  bookshelf_error_version_unsupported:
    'Questo backup è della versione {}, che non si può ripristinare. I tuoi libri non sono cambiati.',
  bookshelf_error_books_missing:
    'Questo backup non contiene un elenco di libri. I tuoi libri non sono cambiati.',
  bookshelf_error_books_unreadable:
    'Impossibile leggere i libri in questo backup. I tuoi libri non sono cambiati.',
  bookshelf_error_entries_unreadable:
    'Libri illeggibili in questo backup: {}. Non è stato ripristinato nulla e i tuoi libri non sono cambiati.',
  bookshelf_error_challenges_damaged:
    'Gli obiettivi di lettura in questo backup sono danneggiati. I tuoi libri non sono cambiati.',
  bookshelf_error_separator_in_book:
    'Questi libri contengono "@@@@@", che un backup non può salvare: {}. Toglilo e riprova.',
  bookshelf_error_v3_unsupported:
    'Questo browser non può leggere i backup di Openreads 1.x. I tuoi libri non sono cambiati.',
  bookshelf_error_safety_copy_failed:
    'Impossibile salvare una copia di sicurezza dei tuoi libri attuali, quindi non è stato ripristinato nulla.',
  bookshelf_error_storage_full:
    "Lo spazio di archiviazione non basta. Libera un po' di spazio e riprova. I tuoi libri non sono cambiati.",
  bookshelf_error_write_failed:
    'Impossibile salvare i libri ripristinati. I tuoi libri non sono cambiati.',
  bookshelf_error_result_unknown:
    "L'app ha perso il contatto con il suo archivio, quindi il ripristino potrebbe essere riuscito oppure no. Ricarica la pagina e controlla i tuoi libri.",
  bookshelf_error_generic:
    'Si è verificato un problema. Ricarica la pagina e controlla i tuoi libri prima di riprovare.',
  bookshelf_entry_unreadable: 'Libro {}: impossibile leggerlo.',
  bookshelf_entry_duplicate_id: 'Libro {}: ha lo stesso ID di un altro libro.',
  bookshelf_csv_error_not_text:
    'Questo file non è un file di testo in UTF-8. Non è stato importato nulla.',
  bookshelf_csv_error_empty: 'Questo file non contiene libri. Non è stato importato nulla.',
  bookshelf_csv_error_short_row: 'La riga {} è incompleta. Non è stato importato nulla.',
  bookshelf_csv_error_unclosed_quote:
    'Le virgolette aperte nella riga {} non vengono mai chiuse. Non è stato importato nulla.',
  bookshelf_csv_error_too_large:
    'Questo file supera i {} MB ed è troppo grande da importare. Non è stato importato nulla.',
  bookshelf_csv_row_missing_column: 'Riga {}: manca la colonna "{}".',
  bookshelf_csv_row_missing_value: 'Riga {}: manca il valore di "{}".',
  bookshelf_csv_row_unreadable: 'Riga {}: impossibile leggerla.',
  bookshelf_csv_row_separator: 'Riga {}: il testo contiene "@@@@@", che un backup non può salvare.',
  bookshelf_csv_row_titled: '{} Titolo: {}',
  bookshelf_import_summary: "Riepilogo dell'importazione",
  bookshelf_import_found: 'Libri trovati: {}',
  bookshelf_import_skipped_rows: 'Righe che non si possono importare: {}',
  bookshelf_import_present: "Libri che sembrano già presenti nell'app: {}",
  bookshelf_import_skip_present: 'Salta i libri già presenti',
  bookshelf_import_trashed: 'Segnati come eliminati nel file; vanno nel cestino: {}',
  bookshelf_import_shelf: 'I libri dello scaffale "{}" vengono importati come non finiti.',
  bookshelf_import_no_not_finished: 'Nessuno scaffale è stato scelto per i libri non finiti.',
  bookshelf_import_confirm: 'Importa',
  bookshelf_import_no_shelf: 'Nessuno di questi',
  bookshelf_import_added: 'Libri aggiunti: {}',
  bookshelf_import_left_out: 'Libri saltati perché già presenti: {}',
  bookshelf_covers_running: 'Download delle copertine…',
  bookshelf_covers_waiting: 'In attesa per il limite di Open Library. Si riprende tra {}.',
  bookshelf_covers_waiting_online: 'Sei offline. Il download riprenderà quando tornerai online.',
  bookshelf_covers_rate_limited: 'Interrotto dal limite di Open Library. Riprova più tardi.',
  bookshelf_covers_finished: 'Download delle copertine completato.',
  bookshelf_covers_cancelled: 'Il download è stato annullato.',
  bookshelf_covers_restored: 'Interrotto perché i tuoi libri sono stati ripristinati da un backup.',
  bookshelf_covers_failed: 'Impossibile scaricare le copertine. Riprova.',
  bookshelf_covers_offline: 'Sei offline. Connettiti a Internet per scaricare le copertine.',
  bookshelf_covers_progress: 'Libri controllati: {} di {}',
  bookshelf_covers_found: 'Copertine scaricate: {}',
  bookshelf_covers_not_found: 'Senza copertina in Open Library: {}',
  bookshelf_covers_skipped: 'Saltati: {}',
  bookshelf_covers_errors: 'Non riusciti: {}',
  bookshelf_covers_remaining: 'Rimanenti: {}',
  bookshelf_covers_continue_now: 'Continua adesso',
  bookshelf_covers_go_to_books: 'Vai ai libri',
  bookshelf_covers_shops: 'Chiedi anche ad Amazon, Penguin Random House e Casa del Libro',
  bookshelf_covers_shops_hint:
    'Per i libri di cui Open Library non ha la copertina. I loro ISBN vengono inviati a queste librerie, che vedono anche il tuo indirizzo IP.',
  bookshelf_covers_expected_time: 'Ci vorranno almeno {}.',
  bookshelf_covers_nothing:
    "Nessun libro senza copertina ha un ISBN o un'edizione di Open Library con cui cercarla.",
  bookshelf_reminder_message: 'Fai un backup dei tuoi libri per non perderli.',
  bookshelf_reminder_backup_now: 'Fai il backup',
  bookshelf_reminder_later: 'Più tardi',
  bookshelf_reminder_setting: 'Ricordami di fare il backup',
  bookshelf_diagnostics_title: 'Diagnostica',
  bookshelf_diagnostics_tile: 'Controlla che i tuoi dati siano al sicuro',
  bookshelf_diagnostics_intro:
    "Controlla che i tuoi dati siano al sicuro. Se qualcosa non va, copia il report e invialo insieme alla tua domanda. Contiene solo informazioni sull'app e numeri: nessun titolo né altri dettagli dei tuoi libri.",
  bookshelf_diagnostics_app_heading: 'Questa app',
  bookshelf_diagnostics_browser: 'Browser',
  bookshelf_diagnostics_opened_as: 'Aperta come',
  bookshelf_diagnostics_installed: 'App installata',
  bookshelf_diagnostics_tab: 'Scheda del browser',
  bookshelf_diagnostics_connection: 'Connessione',
  bookshelf_diagnostics_online: 'Online',
  bookshelf_diagnostics_offline: 'Offline',
  bookshelf_diagnostics_offline_use: 'Uso senza Internet',
  bookshelf_diagnostics_offline_ready: 'Pronto',
  bookshelf_diagnostics_offline_not_ready: 'Non ancora pronto',
  bookshelf_diagnostics_storage_used: 'Spazio usato',
  bookshelf_diagnostics_storage_available: 'Spazio disponibile',
  bookshelf_diagnostics_ask: 'Chiedi al browser di conservare i miei dati',
  bookshelf_diagnostics_ask_refused:
    "Il browser non ha accettato. Installare l'app può aiutare. Conserva un backup.",
  bookshelf_diagnostics_library_heading: 'I tuoi libri',
  bookshelf_diagnostics_books: 'Libri',
  bookshelf_diagnostics_covers_expected: 'Libri con copertina',
  bookshelf_diagnostics_covers_missing: 'Immagini di copertina mancanti',
  bookshelf_diagnostics_goals: 'Obiettivi di lettura',
  bookshelf_diagnostics_check_heading: 'Controllo del database',
  bookshelf_diagnostics_check_about:
    'Cerca eventuali danni nel punto in cui sono salvati i tuoi libri.',
  bookshelf_diagnostics_check: 'Controlla il database',
  bookshelf_diagnostics_check_running: 'Controllo del database…',
  bookshelf_diagnostics_check_ok: 'OK. Non sono stati trovati problemi.',
  bookshelf_diagnostics_check_problems: 'Sono stati trovati problemi. Fai subito un backup.',
  bookshelf_diagnostics_check_failed:
    'Impossibile eseguire il controllo. Ricarica la pagina e riprova.',
  bookshelf_diagnostics_report_heading: 'Report',
  bookshelf_diagnostics_copy: 'Copia il report',
  bookshelf_diagnostics_copied: 'Report copiato.',
  bookshelf_diagnostics_copy_failed:
    'Impossibile copiare il report. Seleziona il testo qui sotto e copialo.',
  bookshelf_diagnostics_report_label: 'Testo del report',
  bookshelf_diagnostics_checking: 'Controllo in corso…',
  bookshelf_diagnostics_unavailable: 'Non disponibile',
  // Reading progress: the page or percentage reached, and the day the book will probably be finished.
  bookshelf_progress_title: 'Avanzamento della lettura',
  bookshelf_progress_add: "Aggiungi l'avanzamento",
  bookshelf_progress_update: "Aggiorna l'avanzamento",
  bookshelf_progress_page: 'Pagina {}',
  bookshelf_progress_page_of: 'Pagina {} di {}',
  bookshelf_progress_estimate: 'Di questo passo, fine prevista: {}.',
  bookshelf_progress_unit: 'Conta in',
  bookshelf_progress_unit_page: 'Pagine',
  bookshelf_progress_unit_percent: 'Percentuale',
  bookshelf_progress_page_label: 'Pagina attuale',
  bookshelf_progress_percent_label: 'Percentuale letta',
  bookshelf_progress_range: 'Inserisci un numero intero da 0 a {}.',
  bookshelf_progress_meanwhile:
    'Nel frattempo il tuo avanzamento è cambiato: {}. Premi di nuovo Salva per annotare il tuo.',
  // Series. A numbered book: series name, number in it.
  bookshelf_series: 'Serie',
  bookshelf_series_all: 'Serie',
  bookshelf_series_number: 'Numero nella serie',
  bookshelf_series_numbered: '{} n. {}',
  bookshelf_series_finished: 'Finiti: {} di {}',
  bookshelf_series_next: 'Prossimo: {}',
  bookshelf_series_current: 'In lettura: {}',
  bookshelf_series_complete: 'Li hai finiti tutti.',
  bookshelf_series_empty:
    'Ancora nessuna serie. Modifica un libro e indica la sua serie, oppure seleziona più libri e impostala per tutti.',
  bookshelf_series_change: 'Cambia la serie',
  bookshelf_series_enter: 'Inserisci la serie',
  bookshelf_series_cannot_be_empty: 'Il campo "Serie" non può essere vuoto',
  // More statistics. Streaks: the longest and the one that still goes on, in months or days.
  bookshelf_stats_top_authors: 'Autori più letti',
  bookshelf_stats_top_tags: 'Etichette più lette',
  bookshelf_stats_pages_per_day: 'Pagine al giorno durante la lettura',
  bookshelf_stats_pages_per_day_about: 'Dai libri con pagine, data di inizio e data di fine.',
  bookshelf_stats_months_in_a_row: 'Mesi di fila con un libro finito',
  bookshelf_stats_days_in_a_row: "Giorni di fila con l'avanzamento segnato",
  bookshelf_stats_streak_longest: 'Record: {}',
  bookshelf_stats_streak_now: 'Adesso: {}',
  // Quotes: passages saved from a book, and the page that searches them.
  bookshelf_quotes: 'Citazioni',
  bookshelf_quote_add: 'Aggiungi una citazione',
  bookshelf_quote_edit: 'Modifica la citazione',
  bookshelf_quote_text: 'Citazione',
  bookshelf_quote_page: 'Pagina (facoltativa)',
  bookshelf_quote_empty: 'Inserisci prima la citazione.',
  bookshelf_quote_delete: 'Elimina la citazione',
  bookshelf_quote_deleted: 'Citazione eliminata.',
  bookshelf_undo: 'Annulla',
  bookshelf_quotes_search: 'Cerca nelle citazioni',
  bookshelf_quotes_count: 'Citazioni: {}',
  bookshelf_quotes_empty: 'Ancora nessuna citazione. Apri un libro e aggiungine una.',
  bookshelf_quotes_not_found: 'Nessuna citazione trovata.',
  bookshelf_quotes_show_more: 'Mostra altre',
  // Monthly goals: the editor, this month's progress and the months reached (of the months that count).
  bookshelf_goal_add_monthly: 'Aggiungi un obiettivo mensile',
  bookshelf_goal_books_a_month: 'Libri al mese',
  bookshelf_goal_pages_a_month: 'Pagine al mese',
  bookshelf_goal_increase_monthly_books: "Aumenta l'obiettivo mensile di libri",
  bookshelf_goal_decrease_monthly_books: "Riduci l'obiettivo mensile di libri",
  bookshelf_goal_increase_monthly_pages: "Aumenta l'obiettivo mensile di pagine",
  bookshelf_goal_decrease_monthly_pages: "Riduci l'obiettivo mensile di pagine",
  bookshelf_goal_month_title: 'Obiettivo mensile: {}',
  bookshelf_goal_month_books: 'Libri finiti questo mese',
  bookshelf_goal_month_pages: 'Pagine lette questo mese',
  bookshelf_goal_months_books: "Mesi con l'obiettivo di libri raggiunto: {}\u00a0su\u00a0{}",
  bookshelf_goal_months_pages: "Mesi con l'obiettivo di pagine raggiunto: {}\u00a0su\u00a0{}",
  // Undoing the last CSV import: the question (its date, what goes, what stays) and the report.
  bookshelf_undo_import: "Annulla l'ultima importazione",
  bookshelf_undo_import_question: 'Eliminare i libri importati in data {}?',
  bookshelf_undo_import_removes: 'Libri che verranno eliminati per sempre: {}',
  bookshelf_undo_import_keeps: 'Libri che restano perché sono stati modificati dopo: {}',
  bookshelf_undo_import_again: 'Puoi importare di nuovo il file quando vuoi.',
  bookshelf_undoing_import: "Annullamento dell'importazione…",
  bookshelf_import_undone: 'Importazione annullata',
  bookshelf_import_undone_removed: 'Libri eliminati per sempre: {}',
  // Discover (the English ones are in discover.ts).
  bookshelf_discover_about: 'Informazioni su questi suggerimenti',
  // The Discover section and the choice of the page the app opens with.
  bookshelf_discover: 'Scopri',
  bookshelf_start_page: "All'avvio mostra",
  // Phase 10: "Similar books" in the menu of a book.
  bookshelf_similar_books: 'Libri simili',
  // The pages of Discover: shelves and where they come from, reasons, actions, filters, states.
  bookshelf_discover_shelf_foryou: 'Per te',
  bookshelf_discover_shelf_series: 'Continua le tue serie',
  bookshelf_discover_shelf_later: 'Già sulla tua lista',
  bookshelf_discover_shelf_authors: 'Altro dai tuoi autori',
  bookshelf_discover_shelf_new: 'Novità per i tuoi gusti',
  bookshelf_discover_shelf_climbing: 'In salita in classifica',
  bookshelf_discover_shelf_charts: 'I più venduti',
  bookshelf_discover_shelf_trending: 'In voga questa settimana',
  bookshelf_discover_shelf_popular: 'Letti da tanti',
  bookshelf_discover_from_foryou: 'Dai tuoi libri e dai tuoi voti',
  bookshelf_discover_from_series: 'Il prossimo volume delle serie che hai iniziato',
  bookshelf_discover_from_later: 'I libri che hai messo da parte, prima i più adatti a te',
  bookshelf_discover_from_authors: 'Libri che non hai ancora',
  bookshelf_discover_from_new: "Usciti quest'anno o nei due precedenti",
  bookshelf_discover_from_trending: 'Cercati su Open Library',
  bookshelf_discover_from_popular: 'I libri letti da più persone',
  bookshelf_discover_how: 'Come funziona',
  bookshelf_discover_show_all: 'Mostra tutti',
  bookshelf_discover_show_all_of: 'Mostra tutti: {}',
  bookshelf_discover_because_liked: 'Perché ti è piaciuto {}',
  bookshelf_discover_because_read: 'Perché hai letto {}',
  bookshelf_discover_because_reading: 'Perché stai leggendo {}',
  bookshelf_discover_because_later: 'Perché vuoi leggere {}',
  bookshelf_discover_because_series: 'Volume {} di {}',
  bookshelf_discover_because_author: 'Perché ti piace {}',
  bookshelf_discover_because_genre: 'Un genere che ti piace: {}',
  bookshelf_discover_because_popular: 'Letto da tanti',
  bookshelf_discover_rank: 'N. {}',
  bookshelf_discover_rank_up: 'N. {} · su di {}',
  bookshelf_discover_rank_down: 'N. {} · giù di {}',
  bookshelf_discover_rank_new: 'N. {} · novità',
  bookshelf_discover_chart_place: 'N. {} nella classifica di Apple Books: {}, {}',
  bookshelf_discover_chart_only_genre: 'In una classifica di genere di Apple Books: {}, {}',
  bookshelf_discover_later_of: 'Da leggere: {}',
  bookshelf_discover_not_interested: 'Non mi interessa',
  bookshelf_discover_not_interested_of: 'Non mi interessa: {}',
  bookshelf_discover_in_library: 'Tra i tuoi libri',
  bookshelf_discover_in_library_of: 'Tra i tuoi libri: {}',
  bookshelf_discover_added: 'Aggiunto ai libri da leggere: {}',
  bookshelf_discover_present: 'È già tra i tuoi libri: {}',
  bookshelf_discover_undo_changed:
    'Nel frattempo hai modificato questo libro, quindi resta tra i tuoi libri.',
  bookshelf_discover_hidden: 'Non verrà più proposto: {}',
  bookshelf_discover_shown_again: 'Potrà essere proposto di nuovo: {}',
  bookshelf_discover_filters: 'Filtri',
  bookshelf_discover_remove_filter: 'Rimuovi il filtro: {}',
  bookshelf_discover_genres: 'Generi',
  bookshelf_discover_length: 'Lunghezza',
  bookshelf_discover_length_short: 'Fino a 250 pagine',
  bookshelf_discover_length_medium: 'Da 251 a 500 pagine',
  bookshelf_discover_length_long: 'Più di 500 pagine',
  bookshelf_discover_length_exact: 'Numero esatto di pagine',
  bookshelf_discover_years: 'Anno di uscita',
  bookshelf_discover_years_new: 'Ultimi tre anni',
  bookshelf_discover_years_recent: 'Dal 2000',
  bookshelf_discover_years_modern: 'Dal 1950 al 1999',
  bookshelf_discover_years_old: 'Prima del 1950',
  bookshelf_discover_years_exact: 'Anno esatto',
  bookshelf_discover_new_authors: 'Solo autori nuovi per me',
  bookshelf_discover_country: 'Paese delle classifiche',
  bookshelf_discover_world: 'Tutto il mondo',
  bookshelf_discover_none: 'Nessun libro corrisponde a tutti questi filtri.',
  bookshelf_discover_relax: 'Con un filtro in meno ce ne sono:',
  bookshelf_discover_relax_genre: 'Tutti i generi',
  bookshelf_discover_relax_length: 'Qualsiasi lunghezza',
  bookshelf_discover_relax_years: 'Qualsiasi anno',
  bookshelf_discover_relax_authors: 'Anche autori che conosco',
  bookshelf_discover_shelf_empty: "Qui non c'è niente, per ora.",
  bookshelf_discover_back_to_discover: 'Torna a Scopri',
  bookshelf_discover_offline:
    'Sei offline. La prima volta Scopri ha bisogno di Internet; poi funziona anche senza.',
  bookshelf_discover_failed:
    'Impossibile caricare i suggerimenti. Controlla la connessione e riprova.',
  bookshelf_discover_loading: 'Cerco libri per te…',
  bookshelf_discover_charts_failed:
    'Impossibile caricare le classifiche di Apple Books per questo Paese: {}',
  bookshelf_discover_other_country: 'Scegli un altro Paese',
  bookshelf_discover_start_empty_title: 'Rendi tuoi questi suggerimenti',
  bookshelf_discover_start_empty:
    'Aggiungi i libri che hai letto e dai loro un voto: da lì in poi questa pagina sceglierà per te. Intanto, ecco alcuni libri che piacciono a molti.',
  bookshelf_discover_start_unknown_title: 'Che cosa ti piace?',
  bookshelf_discover_start_unknown:
    'I tuoi libri dicono ancora poco dei tuoi gusti. Vota qualcuno di quelli che hai letto, o segna i preferiti, e i suggerimenti diventeranno davvero tuoi.',
  bookshelf_discover_start_rate: 'Vota i tuoi libri',
  bookshelf_discover_start_add: 'Aggiungi libri',
  bookshelf_discover_start_import: "Importa da Goodreads o da un'altra app",
  bookshelf_discover_footer:
    'Creati su questo dispositivo: nessun dato sui tuoi libri viene inviato altrove.',
  bookshelf_discover_similar: "Chi l'ha letto ha amato anche",
  bookshelf_discover_i_read_it: "L'ho letto",
  bookshelf_discover_reading_now: 'Lo sto leggendo',
  bookshelf_discover_suggest_again: 'Proponilo di nuovo',
  bookshelf_discover_is_hidden:
    'Hai detto che questo libro non ti interessa, quindi non viene proposto.',
  bookshelf_discover_open_book: 'Apri tra i tuoi libri',
  bookshelf_discover_source: 'Fonte: {}',
  bookshelf_discover_more: 'Mostra tutto',
  bookshelf_discover_less: 'Mostra meno',
  bookshelf_discover_description_failed: 'Impossibile caricare la descrizione.',
  bookshelf_discover_ebook_released: "Uscita dell'e-book: {}",
  bookshelf_discover_on_site: 'Vedi su {}',
  bookshelf_discover_unknown_title: 'Questo libro non è più qui',
  bookshelf_discover_unknown:
    'I suggerimenti e le classifiche cambiano, e questo libro non ne fa più parte.',
  bookshelf_discover_hidden_title: 'Libri nascosti',
  bookshelf_discover_hidden_intro:
    'Hai detto che questi libri non ti interessano. Non vengono proposti, e dicono qualcosa dei tuoi gusti.',
  bookshelf_discover_hidden_empty:
    'Nessun libro nascosto. Quando un suggerimento non ti interessa, dillo: lo ritrovi qui e puoi farlo tornare.',
  bookshelf_discover_hidden_count: 'Libri nascosti: {}',
  bookshelf_discover_show_again: 'Mostra di nuovo',
  bookshelf_discover_show_again_of: 'Mostra di nuovo: {}',
  bookshelf_discover_about_how: 'Come funziona',
  bookshelf_discover_about_how_1:
    'Scopri confronta i tuoi libri con quelli che sono piaciuti a migliaia di altri lettori: a chi piacciono i tuoi stessi libri spesso piacciono anche questi.',
  bookshelf_discover_about_how_2:
    "Contano soprattutto i tuoi voti e i preferiti, e un po' di più i libri finiti di recente. Un voto basso o un libro lasciato a metà pesano contro quelli simili.",
  bookshelf_discover_about_how_3:
    "Contano anche i generi e gli autori che ti piacciono e quante persone leggono un libro: meno si sa dei tuoi gusti, più pesa quest'ultimo punto.",
  bookshelf_discover_about_how_4:
    'I libri che hai già, quelli nel cestino e quelli nascosti non vengono mai proposti. Alcuni suggerimenti cambiano di giorno in giorno.',
  bookshelf_discover_about_basis: 'Su cosa si basano ora',
  bookshelf_discover_about_basis_books: 'I tuoi libri: {}',
  bookshelf_discover_about_basis_known: 'Riconosciuti nel catalogo: {}',
  bookshelf_discover_about_basis_strongest: 'I libri che contano di più',
  bookshelf_discover_about_basis_genres: 'I tuoi generi: {}',
  bookshelf_discover_about_basis_nothing:
    'Ancora su niente: aggiungi i libri che hai letto e dai loro un voto.',
  bookshelf_discover_about_privacy: 'La tua privacy',
  bookshelf_discover_about_privacy_1:
    'I suggerimenti vengono creati su questo dispositivo. I tuoi libri, i voti e le liste non lo lasciano mai.',
  bookshelf_discover_about_privacy_2:
    'Ciò che viene caricato è uguale per tutti: il catalogo e le classifiche, dal sito dati di Bookshelf.',
  bookshelf_discover_about_privacy_3:
    "Copertine e descrizioni arrivano da Open Library e da Apple quando le guardi. Come ogni sito, vedono quali copertine e quali libri chiede il tuo dispositivo, ma non l'elenco dei tuoi libri.",
  bookshelf_discover_about_dates: 'Ultimo aggiornamento',
  bookshelf_discover_about_date_catalogue: 'Catalogo dei libri: {}',
  bookshelf_discover_about_date_charts: 'Classifiche, {}: {}',
  bookshelf_discover_about_date_trending: 'In voga questa settimana: {}',
  bookshelf_discover_about_date_none: 'non ancora caricato',
  bookshelf_discover_about_sources: 'Fonti',
  bookshelf_discover_about_source_goodbooks:
    'Voti: goodbooks-10k di Zygmunt Zając, licenza CC BY-SA 4.0, modificato per Bookshelf',
  bookshelf_discover_about_source_ol:
    'Libri, copertine e libri in voga: Open Library, un progetto di Internet Archive',
  bookshelf_discover_about_source_wikidata: 'Titoli in altre lingue: Wikidata, licenza CC0',
  bookshelf_discover_about_source_apple: 'Classifiche, con copertine e descrizioni: Apple Books',
  bookshelf_discover_genre_fantasy: 'Fantasy',
  bookshelf_discover_genre_scifi: 'Fantascienza',
  bookshelf_discover_genre_crime: 'Gialli e thriller',
  bookshelf_discover_genre_romance: 'Romanzi rosa',
  bookshelf_discover_genre_horror: 'Horror',
  bookshelf_discover_genre_historical: 'Romanzi storici',
  bookshelf_discover_genre_fiction: 'Narrativa',
  bookshelf_discover_genre_classics: 'Classici',
  bookshelf_discover_genre_youngadult: 'Young adult',
  bookshelf_discover_genre_children: 'Libri per bambini',
  bookshelf_discover_genre_comics: 'Fumetti e manga',
  bookshelf_discover_genre_poetry: 'Poesia e teatro',
  bookshelf_discover_genre_humour: 'Umorismo',
  bookshelf_discover_genre_biography: 'Biografie',
  bookshelf_discover_genre_history: 'Storia',
  bookshelf_discover_genre_science: 'Scienza e natura',
  bookshelf_discover_genre_mind: 'Psicologia e crescita personale',
  bookshelf_discover_genre_business: 'Economia e finanza',
  bookshelf_discover_genre_society: 'Società e politica',
  bookshelf_discover_genre_philosophy: 'Filosofia e religione',
  bookshelf_discover_genre_leisure: 'Cucina, viaggi e hobby',
  bookshelf_discover_shelf_start: 'Per cominciare bene',
  bookshelf_discover_updated: 'Suggerimenti aggiornati',
  bookshelf_discover_shelf_start_new: 'Novità',
  // The control that sets a rating, in tenths of a star (rating.ts).
  bookshelf_rating_optional: 'Il tuo voto (facoltativo)',
  bookshelf_rating_field: 'Voto su 5',
  bookshelf_rating_decrease: 'Diminuisci il voto di 0,1',
  bookshelf_rating_increase: 'Aumenta il voto di 0,1',
  bookshelf_rating_clear_short: 'Rimuovi',
  bookshelf_clear_rating: 'Rimuovi il voto',
  bookshelf_rating_reset: 'Azzera',
  bookshelf_rating_reset_choice: 'Azzera la scelta del voto',
  bookshelf_rating_wrong: 'Scrivi un voto da 0,1 a 5, con al massimo un decimale.',
  bookshelf_rating_previous: 'Voto precedente: {}. Se salti, resta questo voto.',
  // The account and the privacy page (account.ts); the two first are the tiles that lead there.
  bookshelf_account: 'Account',
  bookshelf_sync_attention: 'La sincronizzazione aspetta te',
  bookshelf_privacy: 'Privacy',
  bookshelf_account_optional:
    "L'account è facoltativo: Bookshelf funziona anche senza. Con un account puoi sincronizzare i tuoi libri tra i tuoi dispositivi.",
  bookshelf_account_google: 'Accedi con Google',
  bookshelf_account_privacy_link: 'Come Bookshelf tratta i tuoi dati',
  bookshelf_account_signed_out_title: "Non hai effettuato l'accesso",
  bookshelf_account_checking: "Controllo dell'accesso…",
  bookshelf_account_opening: 'Apertura di Google…',
  bookshelf_account_code_title: 'In attesa del codice',
  bookshelf_account_code_how:
    'Se la pagina di Google mostra un codice di 8 cifre, scrivilo qui. Il codice vale 2 minuti.',
  bookshelf_account_code_mark: 'La pagina con il codice mostra la stessa sigla: {}',
  bookshelf_account_code_warning: 'Non dare mai questo codice a nessuno.',
  bookshelf_account_code_field: 'Codice di 8 cifre',
  bookshelf_account_code_send: 'Continua',
  bookshelf_account_code_digits: 'Il codice ha 8 cifre.',
  bookshelf_account_code_wrong: 'Il codice non è questo. Tentativi rimasti: {}',
  bookshelf_account_over: 'Questo accesso non è più valido. Ricomincia.',
  bookshelf_account_full:
    'Al momento non si possono creare nuovi account. Bookshelf funziona anche senza.',
  bookshelf_account_too_many: 'Sono stati avviati troppi accessi. Riprova tra qualche minuto.',
  bookshelf_account_unavailable:
    'Il servizio degli account non è disponibile al momento. Bookshelf funziona come sempre.',
  bookshelf_account_confirm_title: 'Accedere come {}?',
  bookshelf_account_confirm_how: 'Continua solo se è il tuo account Google.',
  bookshelf_account_confirm_yes: 'Sì, accedi',
  bookshelf_account_confirm_no: 'No, non accedere',
  bookshelf_account_signed_in: "Hai effettuato l'accesso",
  bookshelf_account_email: 'Account Google: {}',
  bookshelf_account_sign_out: 'Esci',
  bookshelf_account_sign_out_all: 'Esci da tutti i dispositivi',
  bookshelf_account_signed_out:
    "Sei uscito dall'account. I tuoi libri sono ancora su questo dispositivo.",
  bookshelf_account_signed_out_here:
    "Sei uscito dall'account su questo dispositivo, ma non sugli altri: qui l'accesso era già terminato. Accedi di nuovo per farli uscire.",
  bookshelf_account_signed_out_all:
    'Sei uscito da tutti i dispositivi. I tuoi libri sono ancora su questo dispositivo.',
  bookshelf_account_sign_out_other:
    "Non sei uscito dall'account: ora questo browser ha effettuato l'accesso a un altro account.",
  bookshelf_account_displaced:
    "In questo browser è stato avviato un accesso più recente, in un'altra scheda o finestra. Non hai perso tentativi. Continua lì, oppure ricomincia qui.",
  bookshelf_account_delete: "Elimina l'account",
  bookshelf_account_delete_title: "Eliminare l'account?",
  bookshelf_account_delete_body:
    "L'account, tutti i suoi accessi e le copie online dei tuoi libri e delle copertine vengono eliminati, e questo dispositivo smette di sincronizzare. I libri su questo dispositivo restano.",
  bookshelf_account_deleted:
    'Il tuo account è stato eliminato, insieme alle copie online dei tuoi libri e delle copertine. I tuoi libri sono ancora su questo dispositivo.',
  bookshelf_account_delete_signed_out:
    "Sei uscito dall'account e non è stato possibile confermare se è stato eliminato. Se accedi di nuovo puoi eliminarlo; se era già stato eliminato, accedendo se ne crea uno nuovo e vuoto.",
  bookshelf_account_delete_other:
    "Non è stato eliminato nulla: ora questo browser ha effettuato l'accesso a un altro account.",
  bookshelf_account_delete_recent:
    "Non è stato eliminato nulla: l'ultimo accesso risale a più di 10 minuti fa. Accedi di nuovo, poi elimina l'account.",
  bookshelf_account_sign_in_again: 'Accedi di nuovo',
  bookshelf_privacy_updated: 'Ultimo aggiornamento: 30 dicembre 2026',
  bookshelf_privacy_intro:
    'Bookshelf non ha pubblicità né statistiche di utilizzo. Questa pagina spiega dove vanno i tuoi dati.',
  bookshelf_privacy_device_title: 'Cosa resta sul tuo dispositivo',
  bookshelf_privacy_device_library:
    'Libri, voti, note, copertine e impostazioni sono conservati in questo browser, su questo dispositivo. Bookshelf invia i tuoi libri al suo server solo se inizi a sincronizzare.',
  bookshelf_privacy_device_files:
    "Backup ed esportazioni sono file che salvi o condividi tu. Il lettore di codici a barre legge l'immagine della fotocamera sul tuo dispositivo.",
  bookshelf_privacy_account_title: 'Se accedi con Google',
  bookshelf_privacy_account_asked:
    "L'account è facoltativo. Bookshelf chiede a Google solo il tuo indirizzo email e il numero con cui Google identifica il tuo account, e non conserva alcun token di Google.",
  bookshelf_privacy_server: 'Il server conserva:',
  bookshelf_privacy_server_number:
    "il numero con cui Google identifica il tuo account e un suo numero di account casuale, con la data di creazione dell'account",
  bookshelf_privacy_server_sessions:
    "per ogni accesso, l'hash di un token casuale (non il token stesso), con le date di creazione e di scadenza",
  bookshelf_privacy_server_attempt:
    'per un accesso in corso, alcuni valori monouso, per pochi minuti',
  bookshelf_privacy_server_email:
    'per un accesso che richiede un codice, il tuo indirizzo email in forma cifrata, mentre attende il codice o la tua conferma (pochi minuti); le copie di ripristino del database possono conservare quella forma cifrata fino a 30 giorni',
  bookshelf_privacy_server_address:
    'il tuo indirizzo di rete (IP) solo come hash con chiave, per 10 minuti, per limitare quanti accessi si possono avviare da lì',
  bookshelf_privacy_server_not:
    'Il server non riceve né il tuo nome né la tua foto, e nessuno dei tuoi libri se non inizi a sincronizzare.',
  bookshelf_privacy_cookies:
    "Per l'accesso si usano solo i cookie necessari: uno per l'accesso in corso (pochi minuti), uno che passa il tuo indirizzo email all'app (5 minuti) e uno che ti mantiene collegato (400 giorni, che ripartono finché usi l'app). L'app conserva il tuo indirizzo email su questo dispositivo finché non esci, per mostrartelo.",
  bookshelf_privacy_sync_title: 'Se sincronizzi i tuoi libri',
  bookshelf_privacy_sync_what:
    "Una copia completa dei tuoi libri viene inviata se qualcosa è cambiato: quando inizi a sincronizzare, quando premi «Sincronizza ora» e, finché «Sincronizza automaticamente» è attivo su questo dispositivo, anche da sola dopo le modifiche e quando apri l'app o ci torni. In quel caso l'app chiede anche al server le modifiche degli altri tuoi dispositivi, senza inviare niente. La copia contiene tutti i tuoi libri, anche quelli nel cestino, con voti, note, recensioni, citazioni, generi, etichette, date e avanzamento di lettura e le altre versioni conservate con un libro; i tuoi obiettivi di lettura; e i numeri casuali dei libri eliminati, con la data. Le impostazioni dell'app non vengono inviate, e le copertine solo come detto qui sotto.",
  bookshelf_privacy_sync_kept:
    "Il server conserva fino a tre delle copie più recenti e l'ultima di ciascuno degli ultimi sette giorni, in tutto 12 MB: quando lo spazio è pieno, le più vecchie vengono eliminate per prime. Le copie superate vengono eliminate quando ne viene salvata una nuova. Conserva anche un nome casuale per ogni dispositivo che sincronizza, quando è stato visto l'ultima volta e quante sincronizzazioni ci sono state quel giorno.",
  bookshelf_privacy_sync_read:
    'Le copie non sono cifrate con una chiave che hai solo tu: tecnicamente Cloudflare e chi gestisce Bookshelf potrebbero leggerle. Servono solo a sincronizzare i tuoi dispositivi.',
  bookshelf_privacy_sync_covers:
    "Le copertine vengono inviate solo se attivi anche la loro sincronizzazione, in Sincronizzazione. Vengono allora inviate le immagini delle copertine dei tuoi libri, anche le tue foto. Scegliere o ritagliare un'immagine da questo dispositivo cancella ciò che la fotocamera vi aveva scritto; una copertina arrivata con un backup, per esempio di Openreads, viene inviata com'è e può ancora contenere quando e dove è stata scattata. Ognuna è conservata con il numero casuale del suo libro, presso Cloudflare insieme ai tuoi libri; non è cifrata con una chiave che hai solo tu. Restano finché non premi «Elimina le copertine online» o elimini l'account (copie di ripristino: fino a 30 giorni): anche se disattivi le copertine o la sincronizzazione, togli la copertina a un libro o elimini il libro. Una copertina che sostituisci con un'altra viene sovrascritta. Un account può avere fino a 60 MB e 2.000 copertine, 1 MB per immagine; solo i primi 40 account possono sincronizzare le copertine. Il server conta anche quante volte sono state richieste quel giorno.",
  bookshelf_privacy_sync_stop:
    "Se disattivi «Sincronizza automaticamente», smetti di sincronizzare su un dispositivo o esci dall'account, le copie restano online. Vengono eliminate insieme all'account.",
  bookshelf_privacy_host_title: 'Il fornitore di hosting: Cloudflare',
  bookshelf_privacy_host:
    'Il sito, il suo server e il suo database sono ospitati da Cloudflare. Come ogni fornitore di hosting, vede il tuo indirizzo di rete e cosa viene richiesto, può tenere registri propri e tecnicamente potrebbe leggere il contenuto del database.',
  bookshelf_privacy_host_copies:
    "Conserva inoltre copie di ripristino del database fino a 30 giorni: ciò che è stato cancellato può restarvi per tutto quel tempo, compreso l'indirizzo email cifrato di un accesso che ha richiesto un codice.",
  bookshelf_privacy_outside_title: 'Altri servizi',
  bookshelf_privacy_outside_how:
    'Alcune cose arrivano al tuo dispositivo direttamente da altri servizi. Ognuno di essi vede il tuo indirizzo di rete e cosa gli viene chiesto.',
  bookshelf_privacy_outside_ol:
    "Open Library e Internet Archive: ricerche di libri (le parole o l'ISBN che scrivi o scansioni), edizioni, descrizioni, copertine e generi; per scaricare le copertine mancanti e trovare i generi mancanti, solo quando lo avvii tu, anche gli ISBN e gli ID di Open Library dei tuoi libri a cui mancano",
  bookshelf_privacy_outside_apple:
    'Apple: ricerche di copertine online (ISBN, titolo e autore, o le tue parole), e le copertine e le descrizioni mostrate in Scopri; e ciò che cerchi in Open Library quando i risultati non corrispondono, per trovare gli errori di battitura',
  bookshelf_privacy_outside_shops:
    "Amazon, Penguin Random House e Casa del Libro: una copertina tramite l'ISBN del libro, quando cerchi una copertina online o scarichi le copertine mancanti con le librerie attivate",
  bookshelf_privacy_outside_data:
    'Il sito di dati di Bookshelf (data.bookshelf-1ep.pages.dev): il catalogo e le classifiche di Scopri, file uguali per tutti i lettori',
  bookshelf_privacy_outside_web:
    'DuckDuckGo, Google o Bing: solo quando premi il pulsante che cerca una copertina sul web; le tue parole si aprono lì in una nuova scheda',
  bookshelf_privacy_outside_google:
    'Google: quando accedi, sulla pagina di Google e secondo le sue regole',
  bookshelf_privacy_delete_title: 'Cancellazione',
  bookshelf_privacy_delete_account:
    "«Elimina l'account», in Impostazioni e poi Account, rimuove dal server il tuo numero di account, il numero di Google, tutti i tuoi accessi e le copie dei tuoi libri e delle loro copertine (copie di ripristino: fino a 30 giorni). L'account finisce subito; se in quel momento il server non riesce a rimuovere le copie, riprova finché non ci sono più. Richiede un accesso effettuato negli ultimi 10 minuti.",
  bookshelf_privacy_delete_google:
    'Puoi anche rimuovere Bookshelf dalle app collegate del tuo Account Google.',
  bookshelf_privacy_delete_device:
    "Eliminare l'account non tocca i libri sui tuoi dispositivi. Per rimuoverli, cancella i dati di questo sito nel browser, oppure rimuovi l'app installata insieme ai suoi dati.",
  bookshelf_privacy_contact_title: 'Contatti',
  bookshelf_privacy_contact:
    'Domande e richieste vanno nella pagina delle segnalazioni (issues) del progetto su GitHub. È pubblica: non scrivervi nulla di privato.',
  bookshelf_privacy_contact_link: 'Segnalazioni di Bookshelf su GitHub',
  // Merging a backup, and a book's other versions (merge.ts).
  bookshelf_merge_action: 'Unisci',
  bookshelf_merge_hint:
    'Oppure unisci: dal backup si aggiunge quello che qui manca e non si elimina nulla. Prima vedi che cosa cambia.',
  bookshelf_merge_title: 'Unisci il backup',
  bookshelf_merge_nothing: "Hai già tutto quello che c'è in questo backup.",
  bookshelf_merge_new: 'Libri nuovi: {}',
  bookshelf_merge_new_trashed: 'Di questi, già nel cestino nel backup: {}',
  bookshelf_merge_gained: 'Libri a cui si aggiunge qualcosa: {}',
  bookshelf_merge_two_versions: 'Libri diversi dal backup: {}',
  bookshelf_merge_two_versions_how:
    "Si vede la versione modificata per ultima. L'altra resta nella pagina del libro, dove puoi sceglierla.",
  bookshelf_merge_equal: 'Libri a cui non manca nulla: {}',
  bookshelf_merge_other_covers: 'Copertine del backup che sono diverse e non vengono prese: {}',
  bookshelf_merge_in_trash: 'Libri del backup che da te sono nel cestino e ci restano: {}',
  bookshelf_merge_goals_added: 'Obiettivi di lettura aggiunti per: {}',
  bookshelf_merge_goals_question: 'Obiettivi di lettura diversi',
  bookshelf_merge_goals_mine: 'Tieni i miei: {}',
  bookshelf_merge_goals_theirs: 'Prendi quelli del backup: {}',
  bookshelf_merge_settings_stay: "Le impostazioni dell'app restano come sono.",
  bookshelf_merge_copy: 'Prima si salvano i tuoi libri di adesso come copia di sicurezza.',
  bookshelf_merge_questions: "Lo stesso libro o un'altra copia? Libri da controllare: {}",
  bookshelf_merge_questions_how:
    'Questi libri del backup somigliano a libri che hai già. Un libro separato si aggiunge accanto al tuo.',
  bookshelf_merge_all: 'Per tutti',
  bookshelf_merge_all_same: 'Stesso libro',
  bookshelf_merge_all_separate: 'Libri separati',
  bookshelf_merge_all_suggested: 'Come suggerito',
  bookshelf_merge_in_backup: 'Nel backup: {}',
  bookshelf_merge_same_as: 'Stesso libro di: {}',
  bookshelf_merge_separate: 'Libro separato',
  bookshelf_merge_added_on: 'aggiunto il {}',
  bookshelf_merge_freed: 'Ora è un libro separato: {}',
  bookshelf_merge_show_more: 'Mostra altri ({})',
  bookshelf_merge_changed: 'Libri modificati: {}',
  bookshelf_merge_other_versions: 'Libri con altre versioni: {}',
  bookshelf_merge_goals_changed: 'Obiettivi di lettura: aggiunti dal backup.',
  bookshelf_merge_without_copy: 'Unisci senza copia',
  bookshelf_merge_error_safety_copy:
    'Impossibile salvare una copia di sicurezza dei tuoi libri attuali, quindi non è stato unito nulla.',
  bookshelf_merge_error_write: 'Impossibile salvare i libri uniti. I tuoi libri non sono cambiati.',
  bookshelf_merge_error_unknown:
    "L'app ha perso il contatto con il suo archivio, quindi l'unione potrebbe essere riuscita oppure no. Ricarica la pagina e unisci di nuovo il backup: quello che c'è già non si aggiunge due volte.",
  bookshelf_merge_error_changed:
    "I tuoi libri sono cambiati mentre guardavi l'anteprima, quindi non è stato unito nulla. Scegli di nuovo il backup.",
  bookshelf_merge_error_entries:
    'Libri di questo backup che non si possono leggere: {}. Non è stato unito nulla e i tuoi libri non sono cambiati.',
  bookshelf_version_title: 'Altre versioni',
  bookshelf_version_how:
    'Un backup unito diceva questo in modo diverso. Il libro mostra la versione modificata per ultima.',
  bookshelf_version_changed: 'da un libro modificato il {}',
  bookshelf_version_use: 'Usa questa versione',
  bookshelf_version_used: 'Versione cambiata',
  bookshelf_version_delete: 'Elimina questa versione',
  bookshelf_version_deleted: 'Versione eliminata',
  bookshelf_version_subtitle: 'Sottotitolo',
  bookshelf_version_status: 'Stato',
  bookshelf_version_readings: 'Letture',
  bookshelf_version_genres: 'Generi',
  bookshelf_genres_one: 'Genere',
  bookshelf_genres_add: 'Aggiungi genere',
  bookshelf_genres_enter: 'Inserisci i generi',
  bookshelf_genres_typed: 'Aggiungi «{}»',
  bookshelf_genres_chosen: 'Generi del libro',
  bookshelf_genres_remove_one: 'Rimuovi genere: {}',
  bookshelf_genres_suggested: 'Suggeriti da Open Library. Puoi cambiarli.',
  bookshelf_genres_from_discover: 'Suggeriti da «Scopri». Puoi cambiarli.',
  bookshelf_genres_too_many: 'Un libro può avere al massimo {} generi.',
  bookshelf_genres_invalid: 'Questo non può essere il nome di un genere.',
  bookshelf_genres_too_long: 'Il nome di un genere può avere al massimo {} caratteri.',
  bookshelf_genres_none: 'Senza genere',
  bookshelf_genres_group: 'Raggruppa per genere',
  bookshelf_genres_group_hint: 'Un libro con più generi compare una volta sotto ciascuno.',
  bookshelf_genres_bulk: 'Modifica i generi',
  bookshelf_genres_choose: 'Scegli almeno un genere.',
  bookshelf_genres_bulk_add: 'Aggiungi generi',
  bookshelf_genres_bulk_remove: 'Rimuovi generi',
  bookshelf_genres_damaged: 'Libri con un genere illeggibile: {}',
  bookshelf_genres_search: 'Cerca nei generi',
  bookshelf_genres_most_read: 'Generi più letti',
  bookshelf_genres_find: 'Trova i generi mancanti',
  bookshelf_find_genres_explanation:
    "Bookshelf chiede a Open Library dei tuoi libri senza genere, uno dopo l'altro, con il loro ID di Open Library o il loro ISBN. Intanto puoi usare l'app. Non viene salvato nulla prima che tu abbia visto i suggerimenti.",
  bookshelf_find_genres_running: 'Ricerca dei generi…',
  bookshelf_find_genres_waiting_online:
    'Sei offline. La ricerca riprenderà quando tornerai online.',
  bookshelf_find_genres_finished: 'La ricerca è terminata.',
  bookshelf_find_genres_stopped: 'La ricerca è stata interrotta.',
  bookshelf_find_genres_failed: 'La ricerca non è riuscita. Riprova.',
  bookshelf_find_genres_offline: 'Sei offline. Connettiti a Internet per cercare i generi.',
  bookshelf_find_genres_found: 'Libri con un suggerimento: {}',
  bookshelf_find_genres_not_found: 'Nessun genere trovato: {}',
  bookshelf_find_genres_nothing:
    'Nessun libro senza genere ha un ISBN o un ID di Open Library con cui cercarlo.',
  bookshelf_find_genres_stop: 'Interrompi',
  bookshelf_find_genres_suggestions: 'Generi suggeriti',
  bookshelf_find_genres_choose: 'Solo i libri selezionati ricevono i loro generi.',
  bookshelf_find_genres_save: 'Salva per i libri selezionati: {}',
  bookshelf_find_genres_saved: 'Libri che ora hanno dei generi: {}',
  bookshelf_find_genres_changed: 'Esclusi perché nel frattempo sono cambiati: {}',
  bookshelf_find_genres_save_failed: 'Impossibile salvare i generi. Riprova.',
  bookshelf_version_favourite: 'Preferito',
  bookshelf_version_cover: 'Copertina',
  // Syncing (sync.ts).
  bookshelf_sync_title: 'Sincronizzazione',
  bookshelf_sync_what:
    "La sincronizzazione mantiene uguali i tuoi libri su tutti i tuoi dispositivi, con note, voti, citazioni e obiettivi di lettura. Le copertine vengono sincronizzate solo se lo attivi anche per loro, e le impostazioni dell'app restano su ogni dispositivo.",
  bookshelf_sync_consent:
    "Quando inizi, una copia dei tuoi libri viene inviata al server di Bookshelf presso Cloudflare. Tecnicamente Cloudflare potrebbe leggerla. Da quel momento questo dispositivo sincronizza da solo, dopo le modifiche e quando apri l'app; puoi disattivarlo qui.",
  bookshelf_sync_privacy_link: 'Che cosa viene inviato, e per quanto tempo resta',
  bookshelf_sync_start: 'Inizia a sincronizzare',
  bookshelf_sync_auto: 'Sincronizza automaticamente',
  bookshelf_sync_auto_how:
    "Dopo le modifiche e quando apri l'app o ci torni. Se è disattivato, questo dispositivo sincronizza solo quando premi «Sincronizza ora», e quello che è online resta lì.",
  bookshelf_sync_auto_refused:
    "Il browser non ha potuto salvare l'impostazione «Sincronizza automaticamente», perciò questo dispositivo non sincronizza da solo. Premi «Sincronizza ora» dopo le modifiche, oppure riprova con l'interruttore.",
  bookshelf_sync_no_covers:
    "Libri senza copertina su questo dispositivo: {}. Puoi sincronizzare anche le copertine, oppure l'app può cercarle online.",
  bookshelf_sync_auto_missing:
    'Non è stato possibile caricare la sincronizzazione automatica, perciò al momento niente si sincronizza da solo. Ricarica la pagina quando sei online, oppure premi «Sincronizza ora».',
  bookshelf_sync_hint_attention:
    "Al momento niente si sincronizza da solo, perché serve il tuo intervento. Premi «Sincronizza ora» per vedere che cosa c'è da decidere.",
  bookshelf_sync_open: 'Apri',
  bookshelf_sync_last: 'Ultima sincronizzazione: {}',
  bookshelf_sync_never: 'Non ancora sincronizzati',
  bookshelf_sync_now: 'Sincronizza ora',
  bookshelf_sync_stop: 'Smetti di sincronizzare su questo dispositivo',
  bookshelf_sync_running: 'Sincronizzazione in corso…',
  bookshelf_sync_comparing: 'Confronto dei libri qui e online…',
  bookshelf_sync_joining: 'Unione dei libri qui e online…',
  bookshelf_sync_stopping: 'Interruzione…',
  bookshelf_sync_done_nothing: 'È tutto aggiornato.',
  bookshelf_sync_done_received: 'Fatto. Le modifiche degli altri tuoi dispositivi ora sono qui.',
  bookshelf_sync_done_sent: 'Fatto. Le tue modifiche ora sono online.',
  bookshelf_sync_done_both:
    'Fatto. Le tue modifiche ora sono online, e quelle degli altri tuoi dispositivi sono qui.',
  bookshelf_sync_stopped:
    "Questo dispositivo non sincronizza più. I tuoi libri sono ancora qui, e la copia online resta finché non elimini l'account.",
  bookshelf_sync_rests:
    "I libri su questo dispositivo sono sincronizzati con un account. La sincronizzazione è in pausa finché non accedi di nuovo a quell'account.",
  bookshelf_sync_hint_restored:
    'I libri qui sono stati sostituiti da un backup. Premi «Sincronizza ora» e ti verrà chiesto che cosa deve valere.',
  bookshelf_sync_hint_replaced:
    'I libri online sono stati sostituiti da un altro dispositivo. Premi «Sincronizza ora» per decidere che cosa succede qui.',
  bookshelf_sync_hint_joining:
    'I libri qui e quelli online non sono ancora stati uniti. Premi «Sincronizza ora».',
  bookshelf_sync_again:
    'Qualcosa è cambiato da quando hai risposto, quindi non è stato fatto nulla. Controlla di nuovo.',
  bookshelf_sync_not_now: 'Non ora',
  bookshelf_sync_continue: 'Continua',
  bookshelf_sync_join_question: 'Ci sono libri sia qui sia online',
  bookshelf_sync_join_question_only_goals:
    'Qui ci sono solo obiettivi di lettura, online ci sono libri',
  bookshelf_sync_join_question_no_books: 'Online non ci sono libri',
  bookshelf_sync_join_how:
    'Prima confrontali: vedrai quali corrispondono e che cosa viene aggiunto. Non cambia nulla finché non dai il consenso.',
  bookshelf_sync_compare: 'Confronta i libri qui e online',
  bookshelf_sync_join_title: 'Unisci i libri qui e online',
  bookshelf_sync_join_action: 'Unisci',
  bookshelf_sync_join_again:
    "I libri qui o online sono cambiati dopo l'ultima anteprima. Questa è nuova, e non è ancora stato fatto nulla.",
  bookshelf_sync_join_sends: "Anche ciò che c'è solo qui va online.",
  bookshelf_sync_join_nothing: "Online non c'è nulla che non sia già qui.",
  bookshelf_sync_join_new_trashed: 'Di questi, nel cestino online: {}',
  bookshelf_sync_join_two_versions: 'Libri diversi da quelli online: {}',
  bookshelf_sync_join_in_trash:
    'Libri che qui sono nel cestino ma online no, e che tornano tra i tuoi libri: {}',
  bookshelf_sync_join_deleted:
    'Libri eliminati su un altro dispositivo, che qui vanno nel cestino: {}',
  bookshelf_sync_join_goals_theirs: 'Usa quelli online: {}',
  bookshelf_sync_join_questions_how:
    'Questi libri online somigliano a libri che hai. Un libro separato viene aggiunto accanto al tuo.',
  bookshelf_sync_join_online: 'Online: {}',
  bookshelf_sync_join_done: 'I libri qui e online ora sono gli stessi',
  bookshelf_sync_join_goals_changed: 'Obiettivi di lettura: aggiunti da quelli online.',
  bookshelf_sync_join_without_copy: 'Unisci senza copia',
  bookshelf_sync_restored_title:
    'I libri qui sono stati sostituiti da un backup. Che cosa deve valere?',
  bookshelf_sync_restored_empty:
    "I libri qui sono stati sostituiti da un backup e online non c'è ancora niente. Vuoi metterli online?",
  bookshelf_sync_restored_empty_how:
    'Una copia dei tuoi libri viene inviata al server di Bookshelf. Finché non accetti, restano solo su questo dispositivo.',
  bookshelf_sync_restored_send: 'Metti online',
  bookshelf_bulk_meanwhile:
    'Nel frattempo alcuni di questi libri ({}) sono stati modificati o eliminati, perciò non è stato salvato niente: {}. Premi di nuovo «Salva» per modificarli comunque.',
  bookshelf_bulk_none_left:
    "Nessuno di questi libri c'è più, perciò non è stato salvato niente: {}.",
  bookshelf_sync_take_add: 'Tutti e due insieme',
  bookshelf_sync_take_add_how: 'I libri qui e quelli online vengono confrontati e uniti.',
  bookshelf_sync_take_online: 'I libri online',
  bookshelf_sync_take_online_how:
    'Prendono il posto di quelli qui, che prima vengono salvati come copia di sicurezza.',
  bookshelf_sync_take_mine: 'I libri qui, su tutti i dispositivi',
  bookshelf_sync_take_mine_how:
    'Prendono il posto di quelli online, e gli altri tuoi dispositivi li ricevono quando si sincronizzano.',
  bookshelf_sync_replace_title: 'Sostituire i libri online?',
  bookshelf_sync_replace_body:
    'I libri su questo dispositivo prendono il loro posto. I libri che ci sono solo online scompaiono da lì, e dagli altri tuoi dispositivi quando si sincronizzano.',
  bookshelf_sync_replace: 'Sostituisci',
  bookshelf_sync_replaced_title:
    'I libri online sono stati sostituiti da un altro dispositivo, e qui ci sono modifiche non inviate',
  bookshelf_sync_replaced_unknown:
    "I libri online sono stati sostituiti da un altro dispositivo, e l'app non può sapere che cosa è cambiato qui dall'ultima sincronizzazione",
  bookshelf_sync_replaced_only: 'I libri online sono stati sostituiti da un altro dispositivo',
  bookshelf_sync_replaced_only_how:
    'Prendono il posto di quelli qui. Qui non ci sono modifiche da inviare.',
  bookshelf_sync_replaces_copy:
    'Prima, i libri che hai qui vengono salvati come copia di sicurezza. Una copia di sicurezza precedente viene sostituita.',
  bookshelf_sync_unsent_add: 'Usa i libri online e aggiungi le mie modifiche',
  bookshelf_sync_unsent_add_how:
    "Si aggiunge ciò che qui è stato aggiunto o modificato dopo l'ultima sincronizzazione. Ciò che è stato eliminato qui non viene eliminato online.",
  bookshelf_sync_unsent_drop: 'Usa i libri online così come sono',
  bookshelf_sync_unsent_drop_how:
    'Prendono il posto di quelli qui. Le modifiche non inviate restano solo nella copia di sicurezza.',
  bookshelf_sync_leaving_title: 'Libri che qui non avresti più: {}',
  bookshelf_sync_leaving_how:
    "Sono stati eliminati o messi nel cestino su un altro dispositivo. Se sei d'accordo, prima i libri che hai qui vengono salvati come copia di sicurezza.",
  bookshelf_sync_leaving_trash: 'nel cestino',
  bookshelf_sync_leaving_gone: 'eliminato definitivamente',
  bookshelf_sync_leaving_agree: 'Toglili anche qui',
  bookshelf_sync_newer:
    'I libri online sono stati salvati da una versione più recente di Bookshelf. Ricarica la pagina per aggiornare questa.',
  bookshelf_sync_reload: 'Ricarica la pagina',
  bookshelf_sync_too_big:
    'I tuoi libri occupano troppo spazio per essere inviati: compressa, una copia può avere 5 MB. Note e descrizioni molto lunghe occupano più spazio di tutto.',
  bookshelf_sync_damaged:
    'La copia online non è leggibile. I libri su questo dispositivo possono prendere il suo posto.',
  bookshelf_sync_damaged_here:
    'Qualcosa nei tuoi libri qui non può essere inviato. Non è cambiato nulla, né qui né online.',
  bookshelf_sync_busy:
    'Nel frattempo i tuoi libri continuavano a cambiare. Riprova tra un momento.',
  bookshelf_sync_unavailable:
    'Al momento il server non è raggiungibile. Niente è andato perso: riprova più tardi.',
  bookshelf_sync_too_many:
    'Per oggi hai raggiunto il limite delle sincronizzazioni. Niente è andato perso: riprova domani.',
  bookshelf_sync_signed_out:
    "Non hai più effettuato l'accesso. Accedi di nuovo per continuare a sincronizzare.",
  bookshelf_sync_elsewhere: "Bookshelf sta già sincronizzando in un'altra scheda o finestra.",
  bookshelf_sync_failed:
    'Qualcosa è andato storto durante la sincronizzazione. Riprova; se succede ancora, ricarica la pagina.',
  bookshelf_sync_failed_copy:
    'Impossibile salvare una copia di sicurezza dei tuoi libri qui, quindi non è cambiato nulla.',
  bookshelf_sync_other:
    "I libri su questo dispositivo sono sincronizzati con un altro account, non con quello con cui hai effettuato l'accesso. Non viene sincronizzato nulla finché non decidi.",
  bookshelf_sync_other_how:
    "Per continuare con l'altro account, esci e accedi con quello. Oppure inizia con questo account: i libri qui gli vengono inviati e uniti a quelli che ha.",
  bookshelf_sync_other_start: 'Interrompi e inizia con questo account',
  bookshelf_older_title: 'Libri da copie precedenti',
  bookshelf_older_how:
    'Mentre sincronizzi, le copie precedenti dei tuoi libri restano online per alcuni giorni. Scegline una per vedere quali dei suoi libri mancano qui. I libri vengono solo aggiunti: niente di ciò che è qui viene modificato o tolto.',
  bookshelf_older_looking: 'Ricerca delle copie precedenti…',
  bookshelf_older_none: 'Online non ci sono ancora copie precedenti.',
  bookshelf_older_behind:
    "Un altro dispositivo ha salvato qualcosa di più recente, che qui non c'è ancora. Arriva con «Sincronizza ora».",
  bookshelf_older_only_newer:
    'Non si può ancora mostrare niente di precedente: ciò che è online è più recente dei libri qui, o è uguale. Premi «Sincronizza ora», poi guarda di nuovo.',
  bookshelf_older_unknown_size:
    "Ciò che questo dispositivo ha conservato dell'ultima sincronizzazione non è leggibile, quindi non si sa se per questi libri c'è ancora spazio. Non è stato aggiunto nulla. Premi prima «Sincronizza ora».",
  bookshelf_older_reading: 'Lettura della copia…',
  bookshelf_older_copy: 'Copia del {}',
  bookshelf_older_missing: 'Libri della copia che non sono qui: {}',
  bookshelf_older_trash:
    "I libri che qui sono nel cestino non compaiono in questo elenco: nel cestino c'è «{}».",
  bookshelf_older_double: 'Forse un doppione: un libro simile è già qui o nel cestino.',
  bookshelf_older_add: 'Aggiungi ai miei libri: {}',
  bookshelf_older_added: 'Libri aggiunti: {}',
  bookshelf_older_others: 'Altre copie',
  bookshelf_older_pruned: "Quella copia non è più online. Questo è l'elenco attuale.",
  bookshelf_older_damaged: "Questa copia non è leggibile. Scegline un'altra.",
  bookshelf_older_newer:
    'Questa copia è stata salvata da una versione più recente di Bookshelf. Ricarica la pagina per aggiornare questa.',
  bookshelf_older_too_big:
    'Con questi, i tuoi libri occuperebbero troppo spazio per essere sincronizzati, quindi non è stato aggiunto nulla. Scegline di meno.',
  bookshelf_older_outdated:
    "Nel frattempo l'account o la sincronizzazione su questo dispositivo sono cambiati, quindi non è stato fatto nulla. Chiudi e apri di nuovo.",
  bookshelf_older_failed:
    'Qualcosa è andato storto. Riprova; se succede ancora, ricarica la pagina.',
  bookshelf_older_no_covers:
    'Queste copie non contengono copertine. Si possono sincronizzare anche quelle: vedi «Copertine» nella pagina qui dietro.',
  bookshelf_coversync_title: 'Copertine',
  bookshelf_coversync_off:
    'Le copertine non vengono sincronizzate. Attivalo per averle anche sugli altri tuoi dispositivi.',
  bookshelf_coversync_off_here:
    'La sincronizzazione delle copertine è disattivata su questo dispositivo. Le copertine online restano.',
  bookshelf_coversync_deleted:
    'Le copertine online sono state eliminate. La sincronizzazione delle copertine è disattivata.',
  bookshelf_coversync_unconfirmed:
    'La sincronizzazione delle copertine è disattivata, ma non è stato possibile confermare che le copertine online siano state eliminate.',
  bookshelf_coversync_not_possible:
    'Solo i primi 40 account possono sincronizzare le copertine, e il tuo non è tra quelli.',
  bookshelf_coversync_switch_on: 'Sincronizza anche le copertine…',
  bookshelf_coversync_ask_title: 'Sincronizzare anche le copertine?',
  bookshelf_coversync_ask_deleted:
    'Le copertine online sono state eliminate da uno dei tuoi dispositivi.',
  bookshelf_coversync_ask_body:
    "Vengono inviate tutte le copertine di questo dispositivo, anche le tue foto. Una foto arrivata con un backup può contenere quando e dove è stata scattata; scegliere o ritagliare un'immagine da questo dispositivo lo cancella. Restano presso Cloudflare insieme ai tuoi libri finché non le elimini qui o elimini l'account, anche quando togli la copertina a un libro.",
  bookshelf_coversync_ask_size: 'Da inviare: circa {} MB.',
  bookshelf_coversync_ask_day:
    'Da solo, questo dispositivo sposta al massimo 10 MB di copertine al giorno.',
  bookshelf_coversync_ask_yes: 'Sincronizza le copertine',
  bookshelf_coversync_counts: 'Copertine qui: {}. Online: {}.',
  bookshelf_coversync_room: 'Spazio usato online: {} di {} MB',
  bookshelf_coversync_switching: 'Attivazione…',
  bookshelf_coversync_on: 'La sincronizzazione delle copertine è attivata.',
  bookshelf_coversync_running: 'Sincronizzazione delle copertine…',
  bookshelf_coversync_deleting: 'Eliminazione delle copertine online…',
  bookshelf_coversync_left: 'Ancora da trasferire: {} (circa {} MB)',
  bookshelf_coversync_get_all: 'Scarica e invia tutte le copertine ora (circa {} MB)',
  bookshelf_coversync_stop_all: 'Interrompi il trasferimento delle copertine',
  bookshelf_coversync_all_done: 'Tutte le copertine sono sincronizzate.',
  bookshelf_coversync_stop: 'Smetti di sincronizzare le copertine',
  bookshelf_coversync_delete: 'Elimina le copertine online…',
  bookshelf_coversync_delete_title: 'Eliminare le copertine online?',
  bookshelf_coversync_delete_body:
    'Le copertine online vengono eliminate. Ogni dispositivo conserva le sue, e la sincronizzazione delle copertine viene disattivata su tutti.',
  bookshelf_coversync_delete_yes: 'Elimina',
  bookshelf_coversync_delete_done: 'Le copertine online sono state eliminate.',
  bookshelf_coversync_today_server: 'Per oggi basta. Le copertine riprendono dopo il {}.',
  bookshelf_coversync_today_device:
    'Da solo, questo dispositivo sposta al massimo 10 MB di copertine al giorno. Il resto segue dopo il {}; «Scarica e invia tutte le copertine ora» non aspetta.',
  bookshelf_coversync_space:
    "Non c'è abbastanza spazio su questo dispositivo. Libera spazio, poi premi «Scarica e invia tutte le copertine ora».",
  bookshelf_coversync_full:
    "Online non c'è più spazio. Eliminare le copertine online e inviarle di nuovo libera anche lo spazio dei libri che non ci sono più.",
  bookshelf_coversync_offline: 'Sei offline. Le copertine riprendono quando torni online.',
  bookshelf_coversync_elsewhere: "Un'altra scheda o finestra sta sincronizzando le copertine.",
  bookshelf_coversync_unavailable:
    'Al momento il server non è raggiungibile. Le copertine riprendono più tardi.',
  bookshelf_coversync_busy:
    'Anche gli altri tuoi dispositivi stanno sincronizzando le copertine. Riprova tra poco.',
  bookshelf_coversync_failed:
    'Qualcosa è andato storto con le copertine. Riprova; se succede ancora, ricarica la pagina.',
  bookshelf_coversync_differ: 'Libri con una copertina diversa qui rispetto a online: {}',
  bookshelf_coversync_kept: 'Libri con copertine diverse, lasciate come sono: {}',
  bookshelf_coversync_compare: 'Confronta',
  bookshelf_coversync_compare_title: 'Confronta le copertine',
  bookshelf_coversync_compare_how:
    'Scegli quale copertina deve avere ogni libro. Niente cambia finché non salvi le tue scelte.',
  bookshelf_coversync_all_online: 'Seleziona quelle online per tutti',
  bookshelf_coversync_all_mine: 'Seleziona quelle di questo dispositivo per tutti',
  bookshelf_coversync_all_left: "Seleziona «lascia com'è» per tutti",
  bookshelf_coversync_here: 'Qui',
  bookshelf_coversync_online: 'Online',
  bookshelf_coversync_alt_here: 'Copertina qui: {}',
  bookshelf_coversync_alt_online: 'Copertina online: {}',
  bookshelf_coversync_pick_mine: 'Usa quella di qui',
  bookshelf_coversync_pick_online: 'Usa quella online',
  bookshelf_coversync_pick_left: "Lasciala com'è",
  bookshelf_coversync_apply: 'Salva le mie scelte: {}',
  bookshelf_coversync_no_picture: 'Impossibile mostrare questa immagine.',
  bookshelf_coversync_loading: 'Caricamento delle immagini…',
  bookshelf_coversync_not_loaded: 'Impossibile caricare le immagini.',
  bookshelf_coversync_changed:
    'Nel frattempo qualcosa è cambiato, e nessuna risposta è stata data. Guarda di nuovo.',
  bookshelf_coversync_counted:
    'Nel frattempo qualcosa è cambiato: contate {} risposte su {}. Guarda di nuovo le altre.',
  bookshelf_coversync_size_failed: 'Non è stato possibile calcolare quanto verrebbe inviato.',
  bookshelf_coversync_counts_here: 'Copertine qui: {}.',
  bookshelf_coversync_selected: 'Selezionato per {} libri: {}',
  bookshelf_coversync_previous: 'Libri precedenti',
  bookshelf_coversync_next: 'Libri successivi',
  bookshelf_coversync_range: 'Da {} a {} di {}',
  bookshelf_coversync_saving: 'Salvataggio delle scelte…',
  bookshelf_coversync_counting: 'Calcolo di quanto verrebbe inviato…',
  bookshelf_coversync_selected_one: 'Selezionato per 1 libro: {}',
  bookshelf_coversync_unseen_one: 'Tra questi c’è 1 libro che non hai guardato.',
  bookshelf_coversync_unseen: 'Tra questi ci sono {} libri che non hai guardato.',
  bookshelf_coversync_dropped_one: '1 delle tue scelte non vale più ed è stata tolta.',
  bookshelf_coversync_dropped: '{} delle tue scelte non valgono più e sono state tolte.',
  bookshelf_coversync_book_of: '{}, {} di {}',
  bookshelf_coversync_answered: 'La tua scelta è salvata.',
  bookshelf_coversync_exceptions: 'Libri la cui copertina non è sincronizzata: {}',
  bookshelf_coversync_show: 'Mostra i libri',
  bookshelf_coversync_hide: 'Nascondi i libri',
  bookshelf_coversync_why_too_big: "L'immagine supera 1 MB.",
  bookshelf_coversync_why_unsupported: "Questo browser non riesce a leggere l'immagine.",
  bookshelf_coversync_why_removed: 'Qui hai rimosso la copertina.',
  bookshelf_coversync_why_unusable: 'La copertina online non può essere mostrata qui.',
  bookshelf_coversync_why_full: "Online non c'è più spazio.",
  bookshelf_coversync_missing:
    "Libri senza copertina su questo dispositivo: {}. L'app può cercarle online.",
};
