// French for the texts that exist only in Bookshelf (`bookshelf_*` in en.ts); the others come from
// Openreads (languages/fr-FR.json). Loaded with that file. Same words as Openreads' translation:
// couverture, étiquette, note, lecture, sauvegarde; formal "vous". `{}` stand in the same order as
// in English. `\u00a0` is the no-break space of French punctuation.
import type { BookshelfTexts } from './en';

export const bookshelfFr: BookshelfTexts = {
  bookshelf_language_load_failed:
    'Impossible de charger la langue. Vérifiez votre connexion, rechargez la page et réessayez.',
  bookshelf_scanner_torch_on: 'Allumer la lampe',
  bookshelf_scanner_torch_off: 'Éteindre la lampe',
  bookshelf_scanner_close: 'Fermer le scanner',
  bookshelf_scanner_manual_label: "Ou saisissez l'ISBN",
  bookshelf_scanner_invalid_isbn:
    'Saisissez un ISBN valide à 13 chiffres commençant par 978 ou 979',
  bookshelf_scanner_use: 'Utiliser',
  bookshelf_scanner_scanning: 'Analyse en cours…',
  bookshelf_scanner_scanned: 'ISBN scanné\u00a0: {}',
  bookshelf_scanner_hint:
    "Rien n'est détecté\u00a0? Tenez le code-barres immobile dans le cadre, allumez la lampe si vous en avez une, ou saisissez l'ISBN ci-dessous.",
  bookshelf_scanner_preview: "Aperçu de l'appareil photo",
  bookshelf_scanner_permission_denied:
    "L'accès à l'appareil photo a été refusé. Autorisez-le pour ce site dans les paramètres du navigateur, ou saisissez l'ISBN ci-dessous.",
  bookshelf_scanner_no_camera:
    "Aucun appareil photo utilisable sur cet appareil. Saisissez l'ISBN ci-dessous.",
  bookshelf_scanner_unsupported:
    "L'appareil photo n'est pas disponible ici (HTTPS requis). Saisissez l'ISBN ci-dessous.",
  bookshelf_scanner_failed: "Impossible de démarrer l'appareil photo. Saisissez l'ISBN ci-dessous.",
  bookshelf_scanner_decoder_failed:
    "Impossible de charger le lecteur de codes-barres. Vérifiez votre connexion et rechargez la page, ou saisissez l'ISBN ci-dessous.",
  bookshelf_scanner_capture_failed:
    "Sur cet appareil, le lecteur de codes-barres ne peut pas lire l'image de l'appareil photo. Saisissez l'ISBN ci-dessous.",
  bookshelf_filtered_empty: 'Aucun livre ne correspond aux filtres actuels.',
  bookshelf_clear_filters: 'Effacer les filtres',
  bookshelf_unsaved_changes_title: 'Abandonner les modifications\u00a0?',
  bookshelf_unsaved_changes_body: 'Vos modifications ne sont pas enregistrées et seront perdues.',
  bookshelf_unsaved_discard: 'Abandonner',
  bookshelf_unsaved_keep: 'Continuer à modifier',
  // The book form that was open when the app was closed.
  bookshelf_unfinished_form: "Vous n'avez pas fini de saisir un livre",
  bookshelf_unfinished_not_saved: 'Pas encore enregistré\u00a0: {}',
  bookshelf_unfinished_continue: 'Continuer',
  bookshelf_unfinished_discard: 'Abandonner',
  bookshelf_unfinished_discarded: 'Livre non enregistré abandonné',
  bookshelf_unfinished_deleted:
    'Ce livre a été supprimé. Si vous enregistrez, il est ajouté comme nouveau livre.',
  bookshelf_remove_cover: 'Retirer la couverture',
  bookshelf_not_found: "Ce livre n'existe pas (il a peut-être été supprimé).",
  bookshelf_go_home: 'Retour à vos livres',
  bookshelf_aria_sort_direction: 'Sens du tri',
  bookshelf_aria_clear_field: 'Vider le champ',
  bookshelf_aria_remove_tag: "Retirer l'étiquette {}",
  bookshelf_aria_favourite: 'Favori',
  bookshelf_db_opening: 'Ouverture de votre bibliothèque',
  bookshelf_db_in_use_title: 'Bookshelf est ouvert dans un autre onglet',
  bookshelf_db_in_use_body: "Fermez l'autre onglet, puis réessayez ici.",
  bookshelf_db_private:
    'Bookshelf ne peut pas enregistrer vos livres dans cette fenêtre (navigation privée\u00a0?). Ouvrez-le dans une fenêtre normale.',
  bookshelf_db_unavailable: "Le stockage local n'est pas disponible dans ce navigateur\u00a0: {}",
  bookshelf_db_failed: "Impossible d'ouvrir votre bibliothèque\u00a0: {}",
  bookshelf_app_name: 'Bookshelf',
  bookshelf_welcome_title: 'Bienvenue dans Bookshelf',
  bookshelf_welcome_intro: 'Bookshelf vous aidera à suivre vos livres.',
  bookshelf_welcome_storage:
    'Vos livres sont enregistrés uniquement dans ce navigateur, sur cet appareil\u00a0: pensez à faire une sauvegarde de temps en temps.',
  bookshelf_trash: 'Corbeille',
  bookshelf_more_actions: "Plus d'actions",
  bookshelf_main_navigation: 'Navigation principale',
  bookshelf_screen_pending: "Cet écran n'est pas encore disponible.",
  bookshelf_page_not_found: "Cette page n'existe pas.",
  bookshelf_back: 'Retour',
  bookshelf_close: 'Fermer',
  bookshelf_shortcuts_title: 'Raccourcis clavier',
  bookshelf_book_count: 'Livres\u00a0: {}',
  bookshelf_selected_count: 'Sélection\u00a0: {}',
  bookshelf_selected_hidden: '(masqués\u00a0: {})',
  bookshelf_clear_selection: 'Tout désélectionner',
  bookshelf_select: 'Sélectionner',
  bookshelf_select_book: 'Sélectionner {}',
  bookshelf_aria_book_list: 'Livres de cette liste',
  bookshelf_sort_ascending: 'Croissant',
  bookshelf_sort_descending: 'Décroissant',
  bookshelf_filters_active: 'Des filtres sont actifs',
  bookshelf_bulk_hidden_note:
    "S'applique aussi aux livres sélectionnés que la liste et les filtres actuels n'affichent pas\u00a0: {}.",
  bookshelf_publisher_cannot_be_empty: "L'éditeur ne peut être vide",
  bookshelf_shortcut_help: 'Afficher les raccourcis clavier',
  bookshelf_show_full_text: 'Afficher tout le texte',
  bookshelf_loading: 'Chargement…',
  bookshelf_screen_load_failed:
    'Impossible de charger cette page. Vérifiez votre connexion et réessayez.',
  bookshelf_screen_crashed: 'Un problème est survenu sur cette page.',
  bookshelf_loading_book: 'Chargement du livre',
  bookshelf_action_failed: "Impossible d'enregistrer la modification. Veuillez réessayer.",
  bookshelf_load_failed: 'Impossible de charger ce livre.',
  bookshelf_no_books_found: 'Aucun livre trouvé.',
  bookshelf_search_results: 'Résultats de la recherche',
  bookshelf_loading_deleted_books: 'Chargement des livres supprimés',
  bookshelf_deleted_books_load_failed: 'Impossible de charger les livres supprimés.',
  bookshelf_loading_books: 'Chargement des livres',
  bookshelf_books_load_failed: 'Impossible de charger ces livres.',
  bookshelf_save_failed:
    "Impossible d'enregistrer le livre. Vos modifications sont conservées, veuillez réessayer.",
  bookshelf_saving: 'Enregistrement',
  bookshelf_conflict_title: 'Ce livre a changé entre-temps',
  bookshelf_conflict_body:
    "Le livre enregistré a changé depuis que vous l'avez ouvert. Écrasez-le avec vos modifications, ou rechargez-le et abandonnez-les.",
  bookshelf_conflict_reload: 'Recharger le livre',
  bookshelf_conflict_overwrite: 'Écraser',
  bookshelf_missing_title: "Ce livre n'existe plus",
  bookshelf_missing_body:
    "Il a été supprimé pendant que vous le modifiiez. Vos modifications sont toujours sur cette page, vous pouvez donc copier ce qu'il vous faut.",
  bookshelf_status_label: 'Statut',
  bookshelf_rating_of_five: '{} sur 5',
  bookshelf_rating_none: 'Aucune note',
  bookshelf_reading_heading: 'Lecture {}',
  bookshelf_remove_reading: 'Retirer la lecture {}',
  bookshelf_clear_named: 'Effacer le champ «\u00a0{}\u00a0»',
  bookshelf_clear_reading_time: 'Effacer le temps de lecture personnalisé',
  bookshelf_add_tag: 'Ajouter une étiquette',
  bookshelf_tags_selected: 'Étiquettes sélectionnées',
  bookshelf_change_cover: 'Changer de couverture',
  bookshelf_cover_preparing: 'Préparation de la couverture',
  bookshelf_cover_unreadable:
    "Impossible d'utiliser ce fichier comme couverture. Veuillez choisir une image.",
  bookshelf_cover_preview: 'Aperçu de la couverture',
  bookshelf_cover_section: 'Couverture',
  bookshelf_ol_search_label: 'Rechercher dans Open Library',
  bookshelf_ol_results_for: 'Résultats pour {}',
  bookshelf_ol_search_instead: 'Rechercher plutôt {}',
  bookshelf_ol_did_you_mean: 'Vouliez-vous dire {} ?',
  bookshelf_ol_suggestions: 'Suggestions : {}',
  bookshelf_ol_suggestions_label: 'Suggestions',
  bookshelf_ol_search_type: 'Rechercher par',
  bookshelf_ol_searching: 'Recherche dans Open Library',
  bookshelf_ol_load_more: 'Afficher plus',
  bookshelf_ol_loading_more: "Chargement d'autres résultats",
  bookshelf_ol_offline: 'Vous êtes hors ligne. Open Library nécessite une connexion à Internet.',
  bookshelf_ol_unreachable:
    'Impossible de joindre Open Library. Vérifiez votre connexion à Internet et réessayez.',
  bookshelf_ol_busy: 'Open Library est surchargé pour le moment. Veuillez réessayer plus tard.',
  bookshelf_ol_error: "Open Library n'a pas répondu comme prévu. Veuillez réessayer.",
  bookshelf_cover_options: 'Options de couverture',
  bookshelf_cover_downloading: 'Téléchargement de la couverture',
  bookshelf_cover_load_failed: 'Impossible de lire la couverture actuelle.',
  bookshelf_crop_loading: "Chargement de l'image",
  bookshelf_crop_rotate_left: 'Pivoter à gauche',
  bookshelf_crop_rotate_right: 'Pivoter à droite',
  bookshelf_crop_shape: 'Format du recadrage',
  bookshelf_crop_free: 'Libre',
  bookshelf_crop_original: 'Original',
  bookshelf_crop_ratio_1_1: '1:1',
  bookshelf_crop_ratio_2_3: '2:3',
  bookshelf_crop_ratio_3_4: '3:4',
  bookshelf_crop_apply: 'Appliquer',
  bookshelf_crop_area:
    'Zone de recadrage. Les flèches la déplacent\u00a0; avec Maj, elle se déplace davantage.',
  bookshelf_crop_handle_nw: 'Redimensionner depuis le coin supérieur gauche',
  bookshelf_crop_handle_n: 'Redimensionner depuis le bord supérieur',
  bookshelf_crop_handle_ne: 'Redimensionner depuis le coin supérieur droit',
  bookshelf_crop_handle_e: 'Redimensionner depuis le bord droit',
  bookshelf_crop_handle_se: 'Redimensionner depuis le coin inférieur droit',
  bookshelf_crop_handle_s: 'Redimensionner depuis le bord inférieur',
  bookshelf_crop_handle_sw: 'Redimensionner depuis le coin inférieur gauche',
  bookshelf_crop_handle_w: 'Redimensionner depuis le bord gauche',
  bookshelf_editions_list: 'Éditions',
  bookshelf_editions_loading: 'Chargement des éditions',
  bookshelf_editions_untitled: 'Édition sans titre',
  bookshelf_editions_count: 'Éditions affichées\u00a0: {}',
  bookshelf_editions_count_of: 'Éditions affichées\u00a0: {} sur {}',
  bookshelf_editions_empty: "Open Library n'a aucune édition de ce livre.",
  bookshelf_editions_no_covers: "Aucune édition de ce livre n'a de couverture.",
  bookshelf_editions_no_covers_yet:
    "Aucune des éditions chargées pour l'instant n'a de couverture.",
  bookshelf_editions_not_found: 'Open Library ne connaît pas ce livre.',
  bookshelf_form_cover_failed:
    'Impossible de télécharger la couverture. Vous pouvez toujours en ajouter une vous-même.',
  bookshelf_cover_editions: "Couvertures d'autres éditions",
  bookshelf_cover_editions_no_id:
    "Pour trouver d'autres éditions, saisissez d'abord un ISBN ou un ID Open Library pour ce livre.",
  bookshelf_cover_editions_finding: 'Recherche du livre',
  // Search online for the cover (P11-2)
  bookshelf_cover_search_notice_title: 'Avant de chercher',
  bookshelf_cover_search_notice_sent:
    "Pour trouver des couvertures, Bookshelf envoie l'ISBN du livre, et son titre et son auteur ou les mots que vous saisissez, à\u00a0:",
  bookshelf_cover_search_notice_web:
    'Un moteur de recherche (DuckDuckGo, Google ou Bing) ne reçoit vos mots que lorsque vous appuyez sur son bouton.',
  bookshelf_cover_search_notice_ip:
    'Comme tout site web, ils peuvent aussi voir votre adresse Internet (adresse IP).',
  bookshelf_cover_search_field: 'Titre, auteur ou ISBN',
  bookshelf_cover_search_searching: 'Recherche de couvertures',
  bookshelf_cover_search_count: 'Couvertures trouvées\u00a0: {}',
  bookshelf_cover_search_results: 'Résultats de la recherche',
  bookshelf_cover_search_more: 'Afficher plus de couvertures',
  bookshelf_cover_search_same_isbn: 'Même ISBN',
  bookshelf_cover_search_some_failed: 'Aucune réponse de\u00a0: {}.',
  bookshelf_cover_search_failed:
    "La recherche n'a pas fonctionné. Vérifiez votre connexion à Internet et réessayez.",
  bookshelf_cover_search_offline:
    'Vous êtes hors ligne. La recherche nécessite une connexion à Internet. Vous pouvez quand même coller une image.',
  bookshelf_cover_search_none:
    "Aucune couverture trouvée. Essayez d'autres mots ou cherchez sur le web ci-dessous.",
  bookshelf_cover_search_words_needed:
    'Saisissez un titre, un auteur ou un ISBN, puis appuyez sur «\u00a0{}\u00a0».',
  bookshelf_cover_search_web_title: 'Introuvable\u00a0? Cherchez sur le web',
  bookshelf_cover_search_web_how:
    "Cherchez des images dans un nouvel onglet. Copiez l'image voulue (l'image, pas son adresse), revenez ici et appuyez sur «\u00a0{}\u00a0».",
  bookshelf_cover_search_engine: 'Moteur de recherche',
  bookshelf_cover_search_web_open: 'Chercher avec {}',
  bookshelf_cover_search_new_tab: 'ouvre un nouvel onglet',
  bookshelf_cover_search_paste: 'Coller la couverture',
  bookshelf_cover_search_drop_hint:
    'Vous pouvez aussi coller avec le clavier ou déposer une image ici.',
  bookshelf_cover_search_paste_empty:
    "Il n'y a aucune image à coller. Copiez d'abord une image, puis appuyez sur «\u00a0{}\u00a0».",
  bookshelf_cover_search_paste_refused:
    "Le navigateur n'a pas permis à Bookshelf de voir ce que vous avez copié. Appuyez de nouveau sur «\u00a0{}\u00a0» et autorisez-le.",
  bookshelf_cover_search_paste_unsupported:
    "Ce navigateur ne peut pas coller avec ce bouton. Enregistrez l'image sur votre appareil, puis choisissez «\u00a0{}\u00a0» dans les options de couverture. Sur un ordinateur, vous pouvez appuyer sur Ctrl+V ici.",
  bookshelf_cover_search_paste_address:
    "Vous avez copié une adresse web et ce site ne permet pas à Bookshelf de prendre l'image. Copiez l'image elle-même, pas son adresse.",
  bookshelf_cover_search_unusable:
    'Cette image ne peut pas être utilisée comme couverture. Veuillez en choisir une autre.',
  bookshelf_cover_search_download_failed:
    'Impossible de télécharger la couverture. Vérifiez votre connexion à Internet et réessayez.',
  bookshelf_share_cover_title: 'De quel livre est-ce la couverture\u00a0?',
  bookshelf_share_cover_picture: 'Image partagée',
  bookshelf_share_cover_open_form: 'Le formulaire que vous avez ouvert',
  bookshelf_share_cover_unfinished: "Le livre que vous n'avez pas fini de saisir",
  bookshelf_share_cover_no_title: 'Pas encore de titre',
  bookshelf_share_cover_missing: 'Livres sans couverture',
  bookshelf_share_cover_more: 'Afficher plus de livres',
  bookshelf_share_cover_has_one: 'A déjà une couverture',
  bookshelf_share_cover_new: 'Un nouveau livre',
  bookshelf_share_cover_gone: "Cette image n'est plus là. Partagez-la de nouveau avec Bookshelf.",
  bookshelf_share_cover_too_big:
    'Cette image est trop grande pour une couverture\u00a0: {} Mo au maximum. Partagez-en une plus petite.',
  bookshelf_share_cover_not_stored:
    "Bookshelf n'a pas pu conserver cette image. Votre appareil est peut-être plein. Libérez un peu de place et partagez-la de nouveau.",
  bookshelf_share_cover_missed:
    "Bookshelf n'était pas encore prêt, et ce que vous avez partagé n'est pas arrivé. Partagez-le de nouveau.",
  bookshelf_share_cover_elsewhere_title: "Continuez dans l'autre fenêtre",
  bookshelf_share_cover_elsewhere:
    "Bookshelf est déjà ouvert dans une autre fenêtre ou un autre onglet. Votre image s'y trouve\u00a0: choisissez le livre auquel elle appartient. Vous pouvez fermer cette page.",
  bookshelf_stats_loading: 'Chargement des statistiques',
  bookshelf_stats_updating: 'Mise à jour des statistiques…',
  bookshelf_stats_retry: 'Recharger les statistiques',
  bookshelf_stats_error: 'Impossible de charger les statistiques.',
  bookshelf_stats_no_dated_readings: "Il n'y a aucune lecture terminée pour cette année.",
  bookshelf_stats_all_explanation:
    "Seuls les livres actuellement au statut «\u00a0Fini\u00a0» comptent. «\u00a0Tout\u00a0» compte chaque lecture ayant une date de fin et en ajoute une pour chaque livre sans lecture. Les lectures inachevées n'ajoutent rien à ces totaux.",
  bookshelf_stats_select_year: 'Année',
  bookshelf_stats_invalid_year:
    'Les statistiques de cette année sont indisponibles. Toutes les années sont affichées.',
  bookshelf_stats_chart_data_show: 'Afficher les données mensuelles',
  bookshelf_stats_chart_data_hide: 'Masquer les données mensuelles',
  bookshelf_stats_chart_month: 'Mois',
  bookshelf_stats_chart_format: 'Format',
  bookshelf_stats_chart_total: 'Total',
  bookshelf_month_january: 'Janvier',
  bookshelf_month_february: 'Février',
  bookshelf_month_march: 'Mars',
  bookshelf_month_april: 'Avril',
  bookshelf_month_may: 'Mai',
  bookshelf_month_june: 'Juin',
  bookshelf_month_july: 'Juillet',
  bookshelf_month_august: 'Août',
  bookshelf_month_september: 'Septembre',
  bookshelf_month_october: 'Octobre',
  bookshelf_month_november: 'Novembre',
  bookshelf_month_december: 'Décembre',
  bookshelf_stats_chart_inspect:
    '{}\u00a0: livres papier {}, livres numériques {}, livres audio {}, total {}.',
  bookshelf_stats_chart_pages_empty:
    "Les totaux mensuels de pages sont à zéro pour tous les formats. Les livres sans nombre de pages n'ajoutent aucune page.",
  bookshelf_stats_chart_empty: "Aucune lecture terminée n'est enregistrée pour ces mois.",
  bookshelf_stats_chart_accessible_summary:
    '{}\u00a0: graphique mensuel. Utilisez les flèches pour parcourir les mois, ou ouvrez le tableau des données pour voir toutes les valeurs.',
  bookshelf_stats_chart_books_explanation:
    'Chaque lecture terminée compte une fois dans son mois de fin, selon le format du livre. Les relectures comptent à part.',
  bookshelf_stats_chart_pages_explanation:
    "Chaque lecture utilise le nombre de pages actuel du livre. Les totaux positifs des formats s'empilent au-dessus de zéro, les négatifs en dessous.",
  bookshelf_stats_status_explanation:
    "Les nombres par statut reflètent le statut actuel de chaque livre, et non l'historique des statuts.",
  bookshelf_goal_set: 'Fixer un objectif',
  bookshelf_goal_edit: "Modifier l'objectif",
  bookshelf_goal_increase_books: "Augmenter l'objectif de livres",
  bookshelf_goal_decrease_books: "Diminuer l'objectif de livres",
  bookshelf_goal_increase_pages: "Augmenter l'objectif de pages",
  bookshelf_goal_decrease_pages: "Diminuer l'objectif de pages",
  bookshelf_goal_valid_range: 'Saisissez un nombre entier de 0 à 999999.',
  bookshelf_goal_save_failed:
    "Impossible d'enregistrer l'objectif. Vos modifications sont conservées, veuillez réessayer.",
  bookshelf_goal_restored_conflict:
    'La bibliothèque a changé pendant que vous modifiiez cet objectif. Rechargez les objectifs actuels avant de réessayer.',
  bookshelf_goal_progress: '{} sur {}',
  bookshelf_goal_percentage: '{}\u00a0%',
  bookshelf_goal_on_schedule: 'Dans les temps',
  bookshelf_goal_ahead: "{} d'avance (prévu à ce jour\u00a0: {})",
  bookshelf_goal_behind: '{} de retard (prévu à ce jour\u00a0: {})',
  bookshelf_compare_with: 'Comparer avec',
  bookshelf_compare_none: 'Aucune autre année',
  bookshelf_compare_title: '{} par rapport à {}',
  bookshelf_compare_difference: 'Écart',
  bookshelf_compare_so_far: "Livres finis jusqu'à ce jour de l'année",
  bookshelf_goal_attained: 'Objectif atteint',
  bookshelf_summary_filtered_count: 'Lectures correspondantes\u00a0: {}',
  bookshelf_summary_shown_count:
    "Vignettes de l'affiche\u00a0: {} (lectures correspondantes\u00a0: {})",
  bookshelf_summary_tile_limit:
    "L'affiche montre jusqu'à 52 lectures correspondantes. Les totaux portent sur toute l'année.",
  bookshelf_summary_cover_filter_help:
    "Inclut les livres indiqués comme ayant une couverture. Si un fichier de couverture est illisible, le titre s'affiche à la place.",
  bookshelf_summary_download_png: 'Télécharger en PNG',
  bookshelf_summary_prepare_image: "Préparer l'image",
  bookshelf_summary_preparing: "Préparation de l'image de l'affiche",
  bookshelf_summary_image_ready: "L'image de l'affiche est prête",
  bookshelf_summary_export_failed: "Impossible de préparer l'affiche. Réessayez.",
  bookshelf_summary_share_failed: 'Échec du partage. Réessayez ou téléchargez le PNG.',
  bookshelf_summary_sort_ascending: "Plus anciens ou plus bas d'abord",
  bookshelf_summary_sort_descending: "Plus récents ou plus élevés d'abord",
  bookshelf_summary_no_matching_covers: 'Aucun livre avec couverture ne correspond à ces options.',
  bookshelf_summary_reset_filters: 'Réinitialiser les options',
  bookshelf_summary_preview: "Aperçu de l'affiche de l'année",
  bookshelf_summary_year_unavailable:
    "Cette année n'est pas disponible. Revenez aux statistiques pour en choisir une.",
  bookshelf_summary_no_matches: 'Aucune lecture terminée ne correspond à ces options.',
  bookshelf_summary_sort_direction: 'Sens du tri',
  bookshelf_summary_image_theme: "Thème de l'affiche",
  bookshelf_summary_brand: 'Bookshelf',
  bookshelf_licence_name: 'GNU General Public License v2.0',
  bookshelf_third_party_licences: 'Licences tierces',
  bookshelf_licences_load_failed: 'Impossible de charger les licences.',
  bookshelf_licences_notice: 'Avis',
  bookshelf_based_on_openreads: 'Basé sur Openreads',
  bookshelf_openreads_repository: "Code source d'Openreads",
  bookshelf_openreads_sponsor: "Soutenir l'auteur d'Openreads",
  bookshelf_move_up: 'Monter {}',
  bookshelf_move_down: 'Descendre {}',
  bookshelf_drag_to_reorder: 'Faites glisser pour réordonner {}',
  bookshelf_moved_to_position: '{}\u00a0: position {} sur {}',
  bookshelf_default_tag_added: 'Étiquette {} ajoutée',
  bookshelf_default_tag_removed: 'Étiquette {} retirée',
  bookshelf_default_color: 'Couleur par défaut',
  bookshelf_color_red: 'Rouge',
  bookshelf_color_pink: 'Rose',
  bookshelf_color_purple: 'Violet',
  bookshelf_color_deep_purple: 'Violet foncé',
  bookshelf_color_indigo: 'Indigo',
  bookshelf_color_blue: 'Bleu',
  bookshelf_color_light_blue: 'Bleu clair',
  bookshelf_color_cyan: 'Cyan',
  bookshelf_color_teal: 'Bleu canard',
  bookshelf_color_green: 'Vert',
  bookshelf_color_light_green: 'Vert clair',
  bookshelf_color_lime: 'Vert citron',
  bookshelf_color_yellow: 'Jaune',
  bookshelf_color_amber: 'Ambre',
  bookshelf_color_orange: 'Orange',
  bookshelf_color_deep_orange: 'Orange foncé',
  bookshelf_color_brown: 'Marron',
  bookshelf_color_blue_grey: 'Gris bleu',
  bookshelf_color_grey: 'Gris',
  bookshelf_hex_color: 'Code couleur',
  bookshelf_invalid_hex_color: 'Saisissez un code couleur, par exemple #6750A4.',
  bookshelf_font_loading: 'Chargement de la police…',
  bookshelf_font_not_offline: "Cette police n'est pas encore disponible hors ligne.",
  bookshelf_font_load_failed: 'Impossible de charger cette police.',
  bookshelf_storage_title: 'Stockage',
  bookshelf_storage_granted:
    "Votre navigateur s'est engagé à ne pas supprimer votre bibliothèque de lui-même. Gardez tout de même une sauvegarde.",
  bookshelf_storage_denied:
    "Votre navigateur peut supprimer votre bibliothèque pour libérer de l'espace. Sauvegardez régulièrement.",
  bookshelf_storage_unsupported:
    'Ce navigateur ne peut pas garantir la conservation de votre bibliothèque. Sauvegardez régulièrement.',
  bookshelf_creating_backup: 'Création de la sauvegarde…',
  bookshelf_exporting_csv: 'Création du fichier CSV…',
  bookshelf_restoring: 'Restauration en cours. Gardez cette page ouverte.',
  bookshelf_merging: 'Fusion en cours. Gardez cette page ouverte.',
  bookshelf_merged: 'Sauvegarde fusionnée',
  bookshelf_merge_failed:
    "La fusion n'a pas fonctionné. La page des sauvegardes explique pourquoi.",
  bookshelf_reading_file: 'Lecture du fichier…',
  bookshelf_importing: 'Importation en cours. Gardez cette page ouverte.',
  bookshelf_backup_created:
    "Fichier de sauvegarde créé. Après l'avoir enregistré ou partagé, vérifiez qu'il est bien là.",
  bookshelf_csv_created:
    "Fichier CSV créé. Après l'avoir enregistré ou partagé, vérifiez qu'il est bien là.",
  bookshelf_download: 'Télécharger',
  bookshelf_save_as: 'Enregistrer sous…',
  bookshelf_save_safety_copy_as: 'Enregistrer la copie de sécurité sous…',
  bookshelf_save_done: 'Enregistré sous {}.',
  bookshelf_save_downloaded:
    "La fenêtre de choix de l'endroit ne s'est pas ouverte, le fichier est donc allé dans vos téléchargements.",
  bookshelf_save_as_failed:
    "Impossible d'enregistrer le fichier à cet endroit. Réessayez ou choisissez un autre endroit.",
  bookshelf_save_hint:
    "Votre navigateur enregistre le fichier avec ses téléchargements. Pour choisir vous-même l'endroit, activez dans ses paramètres la demande d'emplacement pour chaque fichier.",
  bookshelf_save_hint_share:
    'Votre navigateur enregistre le fichier avec ses téléchargements. Pour choisir vous-même l\'endroit, utilisez Partager (sur iPhone ou iPad\u00a0: "Enregistrer dans Fichiers") ou les paramètres de téléchargement du navigateur.',
  bookshelf_create_again: 'Recréer',
  bookshelf_share_failed: "Votre navigateur n'a pas pu partager ce fichier. Enregistrez-le plutôt.",
  bookshelf_file_outdated: 'Votre bibliothèque a changé depuis la création de ce fichier.',
  bookshelf_report_books: 'Livres\u00a0: {}',
  bookshelf_report_covers: 'Couvertures\u00a0: {}',
  bookshelf_backup_missing_covers: 'Couvertures illisibles, absentes de la sauvegarde\u00a0: {}',
  bookshelf_restore_confirm_file:
    'Restaurer «\u00a0{}\u00a0»\u00a0? Livres actuellement dans votre bibliothèque\u00a0: {}.',
  bookshelf_restore_confirm_safety_copy:
    'Restaurer la copie de sécurité du {}\u00a0? Livres actuellement dans votre bibliothèque\u00a0: {}.',
  bookshelf_restore_replaces_copy:
    "Votre bibliothèque actuelle remplacera la copie de sécurité du {}. Enregistrez d'abord cette copie si vous en avez encore besoin.",
  bookshelf_restore_without_copy: 'Restaurer sans copie',
  bookshelf_restore_without_copy_warning:
    'Vous ne pourrez pas récupérer votre bibliothèque actuelle.',
  bookshelf_safety_copy: 'Copie de sécurité',
  bookshelf_safety_copy_description:
    "Votre bibliothèque telle qu'elle était avant la dernière restauration ou fusion, enregistrée le {}. Elle n'est conservée que dans ce navigateur.",
  bookshelf_download_safety_copy: 'Télécharger la copie de sécurité',
  bookshelf_restore_safety_copy: 'Restaurer la copie de sécurité',
  bookshelf_restore_missing_covers: 'Couvertures absentes du fichier\u00a0: {}',
  bookshelf_restore_regenerated_ids: 'Livres ayant reçu un nouvel ID interne\u00a0: {}',
  bookshelf_restore_goals_restored: 'Objectifs de lecture\u00a0: restaurés depuis la sauvegarde.',
  bookshelf_restore_goals_cleared:
    "Objectifs de lecture\u00a0: effacés, car la sauvegarde n'en contient aucun.",
  bookshelf_restore_goals_kept: 'Objectifs de lecture\u00a0: inchangés.',
  bookshelf_restore_settings_restored:
    "Paramètres de l'application\u00a0: restaurés depuis la sauvegarde.",
  bookshelf_restore_failed_title: 'La restauration a échoué',
  bookshelf_restore_covers_lost_title: 'Restauration terminée, mais des couvertures manquent',
  bookshelf_restore_covers_lost: "Livres dont la couverture n'est pas dans la sauvegarde\u00a0: {}",
  bookshelf_show_details: 'Afficher les détails',
  bookshelf_restore_interrupted_completed:
    'La dernière restauration a été interrompue, mais elle était déjà terminée. Votre bibliothèque est la version restaurée.',
  bookshelf_restore_interrupted_not_completed:
    "La dernière restauration a été interrompue avant la fin. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_too_large:
    "C'est trop volumineux pour un fichier de sauvegarde. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_zip_failed:
    "Impossible de compresser ou décompresser le fichier de sauvegarde. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_file_unreadable:
    "Impossible de lire le fichier. Veuillez le choisir à nouveau. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_version_unsupported:
    "Cette sauvegarde est en version {}, qui ne peut pas être restaurée. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_books_missing:
    "Cette sauvegarde ne contient pas de liste de livres. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_books_unreadable:
    "Impossible de lire les livres de cette sauvegarde. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_entries_unreadable:
    "Livres illisibles dans cette sauvegarde\u00a0: {}. Rien n'a été restauré et votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_challenges_damaged:
    "Les objectifs de lecture de cette sauvegarde sont endommagés. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_separator_in_book:
    "Ces livres contiennent «\u00a0@@@@@\u00a0», qu'une sauvegarde ne peut pas enregistrer\u00a0: {}. Retirez-le et réessayez.",
  bookshelf_error_v3_unsupported:
    "Ce navigateur ne peut pas lire les sauvegardes d'Openreads 1.x. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_safety_copy_failed:
    "Impossible d'enregistrer une copie de sécurité de votre bibliothèque actuelle\u00a0: rien n'a été restauré.",
  bookshelf_error_storage_full:
    "L'espace de stockage est insuffisant. Libérez de l'espace et réessayez. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_write_failed:
    "Impossible d'enregistrer la bibliothèque restaurée. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_error_result_unknown:
    "L'application a perdu le contact avec son stockage\u00a0: la restauration a peut-être abouti, ou non. Rechargez la page et vérifiez votre bibliothèque.",
  bookshelf_error_generic:
    'Un problème est survenu. Rechargez la page et vérifiez votre bibliothèque avant de réessayer.',
  bookshelf_entry_unreadable: 'Livre {}\u00a0: lecture impossible.',
  bookshelf_entry_duplicate_id: "Livre {}\u00a0: même ID qu'un autre livre.",
  bookshelf_csv_error_not_text:
    "Ce fichier n'est pas un fichier texte en UTF-8. Rien n'a été importé.",
  bookshelf_csv_error_empty: "Ce fichier ne contient aucun livre. Rien n'a été importé.",
  bookshelf_csv_error_short_row: "La ligne {} est incomplète. Rien n'a été importé.",
  bookshelf_csv_error_unclosed_quote:
    "Un guillemet ouvert à la ligne {} n'est jamais fermé. Rien n'a été importé.",
  bookshelf_csv_error_too_large:
    "Ce fichier dépasse {}\u00a0Mo, il est trop volumineux pour être importé. Rien n'a été importé.",
  bookshelf_csv_row_missing_column: 'Ligne {}\u00a0: la colonne «\u00a0{}\u00a0» est absente.',
  bookshelf_csv_row_missing_value: "Ligne {}\u00a0: il n'y a pas de valeur pour «\u00a0{}\u00a0».",
  bookshelf_csv_row_unreadable: 'Ligne {}\u00a0: lecture impossible.',
  bookshelf_csv_row_separator:
    "Ligne {}\u00a0: le texte contient «\u00a0@@@@@\u00a0», qu'une sauvegarde ne peut pas enregistrer.",
  bookshelf_csv_row_titled: '{} Titre\u00a0: {}',
  bookshelf_import_summary: "Résumé de l'importation",
  bookshelf_import_found: 'Livres trouvés\u00a0: {}',
  bookshelf_import_skipped_rows: 'Lignes impossibles à importer\u00a0: {}',
  bookshelf_import_present: 'Livres qui semblent déjà être dans votre bibliothèque\u00a0: {}',
  bookshelf_import_skip_present: 'Ignorer les livres déjà présents',
  bookshelf_import_trashed:
    'Marqués comme supprimés dans le fichier, ils vont dans la corbeille\u00a0: {}',
  bookshelf_import_shelf: "Les livres de l'étagère «\u00a0{}\u00a0» sont importés comme inachevés.",
  bookshelf_import_no_not_finished: "Aucune étagère n'a été choisie pour les livres inachevés.",
  bookshelf_import_confirm: 'Importer',
  bookshelf_import_no_shelf: 'Aucune de celles-ci',
  bookshelf_import_added: 'Livres ajoutés\u00a0: {}',
  bookshelf_import_left_out: 'Livres ignorés car déjà présents\u00a0: {}',
  bookshelf_covers_running: 'Téléchargement des couvertures…',
  bookshelf_covers_waiting: "En attente à cause de la limite d'Open Library. Reprise dans {}.",
  bookshelf_covers_waiting_online:
    'Vous êtes hors ligne. Le téléchargement reprendra à votre retour en ligne.',
  bookshelf_covers_rate_limited: "Arrêté par la limite d'Open Library. Réessayez plus tard.",
  bookshelf_covers_finished: 'Téléchargement des couvertures terminé.',
  bookshelf_covers_cancelled: 'Le téléchargement a été annulé.',
  bookshelf_covers_restored: 'Arrêté, car votre bibliothèque a été restaurée.',
  bookshelf_covers_failed: 'Impossible de télécharger les couvertures. Veuillez réessayer.',
  bookshelf_covers_offline:
    'Vous êtes hors ligne. Connectez-vous à Internet pour télécharger les couvertures.',
  bookshelf_covers_progress: 'Livres vérifiés\u00a0: {} sur {}',
  bookshelf_covers_found: 'Couvertures téléchargées\u00a0: {}',
  bookshelf_covers_not_found: 'Aucune couverture trouvée\u00a0: {}',
  bookshelf_covers_skipped: 'Ignorés\u00a0: {}',
  bookshelf_covers_errors: 'Échecs\u00a0: {}',
  bookshelf_covers_remaining: 'Restants\u00a0: {}',
  bookshelf_covers_continue_now: 'Continuer maintenant',
  bookshelf_covers_go_to_books: 'Voir les livres',
  bookshelf_covers_shops: 'Demander aussi à Amazon, Penguin Random House et Casa del Libro',
  bookshelf_covers_shops_hint:
    "Pour les livres dont Open Library n'a pas la couverture. Leurs ISBN sont envoyés à ces librairies, qui voient aussi votre adresse IP.",
  bookshelf_covers_expected_time: 'Cela prendra au moins {}.',
  bookshelf_covers_nothing:
    "Aucun livre sans couverture n'a d'ISBN ni d'édition Open Library permettant d'en chercher une.",
  bookshelf_reminder_message: 'Sauvegardez vos livres pour ne pas les perdre.',
  bookshelf_reminder_backup_now: 'Sauvegarder',
  bookshelf_reminder_later: 'Plus tard',
  bookshelf_reminder_setting: 'Me rappeler de sauvegarder',
  bookshelf_diagnostics_title: 'Diagnostic',
  bookshelf_diagnostics_tile: 'Vérifiez que vos données sont en sécurité',
  bookshelf_diagnostics_intro:
    "Vérifiez que vos données sont en sécurité. En cas de problème, copiez le rapport et envoyez-le avec votre question. Il ne contient que des informations sur l'application et des nombres\u00a0: aucun titre ni autre détail de vos livres.",
  bookshelf_diagnostics_app_heading: 'Cette application',
  bookshelf_diagnostics_browser: 'Navigateur',
  bookshelf_diagnostics_opened_as: "Mode d'ouverture",
  bookshelf_diagnostics_installed: 'Application installée',
  bookshelf_diagnostics_tab: 'Onglet du navigateur',
  bookshelf_diagnostics_connection: 'Connexion',
  bookshelf_diagnostics_online: 'En ligne',
  bookshelf_diagnostics_offline: 'Hors ligne',
  bookshelf_diagnostics_offline_use: 'Utilisation sans Internet',
  bookshelf_diagnostics_offline_ready: 'Prête',
  bookshelf_diagnostics_offline_not_ready: 'Pas encore prête',
  bookshelf_diagnostics_storage_used: 'Espace utilisé',
  bookshelf_diagnostics_storage_available: 'Espace disponible',
  bookshelf_diagnostics_ask: 'Demander au navigateur de garder mes données',
  bookshelf_diagnostics_ask_refused:
    "Le navigateur a refusé. Installer l'application peut aider. Gardez une sauvegarde.",
  bookshelf_diagnostics_library_heading: 'Votre bibliothèque',
  bookshelf_diagnostics_books: 'Livres',
  bookshelf_diagnostics_covers_expected: 'Livres avec une couverture',
  bookshelf_diagnostics_covers_missing: 'Images de couverture manquantes',
  bookshelf_diagnostics_goals: 'Objectifs de lecture',
  bookshelf_diagnostics_check_heading: 'Vérification de la base de données',
  bookshelf_diagnostics_check_about: 'Recherche des dommages là où vos livres sont stockés.',
  bookshelf_diagnostics_check: 'Vérifier la base de données',
  bookshelf_diagnostics_check_running: 'Vérification de la base de données…',
  bookshelf_diagnostics_check_ok: "OK. Aucun problème n'a été trouvé.",
  bookshelf_diagnostics_check_problems:
    'Des problèmes ont été trouvés. Faites une sauvegarde maintenant.',
  bookshelf_diagnostics_check_failed:
    "Impossible d'effectuer la vérification. Rechargez la page et réessayez.",
  bookshelf_diagnostics_report_heading: 'Rapport',
  bookshelf_diagnostics_copy: 'Copier le rapport',
  bookshelf_diagnostics_copied: 'Rapport copié.',
  bookshelf_diagnostics_copy_failed:
    'Impossible de copier le rapport. Sélectionnez le texte ci-dessous et copiez-le.',
  bookshelf_diagnostics_report_label: 'Texte du rapport',
  bookshelf_diagnostics_checking: 'Vérification…',
  bookshelf_diagnostics_unavailable: 'Non disponible',
  // Reading progress: the page or percentage reached, and the day the book will probably be finished.
  bookshelf_progress_title: 'Progression de lecture',
  bookshelf_progress_add: 'Ajouter la progression',
  bookshelf_progress_update: 'Mettre à jour la progression',
  bookshelf_progress_page: 'Page {}',
  bookshelf_progress_page_of: 'Page {} sur {}',
  bookshelf_progress_estimate: 'À ce rythme, vous finirez le {}.',
  bookshelf_progress_unit: 'Compter en',
  bookshelf_progress_unit_page: 'Pages',
  bookshelf_progress_unit_percent: 'Pourcentage',
  bookshelf_progress_page_label: 'Page actuelle',
  bookshelf_progress_percent_label: 'Pourcentage lu',
  bookshelf_progress_range: 'Saisissez un nombre entier de 0 à {}.',
  bookshelf_progress_meanwhile:
    'Entre-temps, votre progression a changé\u00a0: {}. Appuyez de nouveau sur «\u00a0Sauvegarder\u00a0» pour noter la vôtre.',
  // Series. A numbered book: series name, number in it.
  bookshelf_series: 'Série',
  bookshelf_series_all: 'Séries',
  bookshelf_series_number: 'Numéro dans la série',
  bookshelf_series_numbered: '{}, tome {}',
  bookshelf_series_finished: 'Finis\u00a0: {} sur {}',
  bookshelf_series_next: 'À suivre\u00a0: {}',
  bookshelf_series_current: 'En cours de lecture\u00a0: {}',
  bookshelf_series_complete: 'Vous les avez tous finis.',
  bookshelf_series_empty:
    'Pas encore de série. Modifiez un livre et indiquez sa série, ou sélectionnez plusieurs livres et définissez-la pour tous.',
  bookshelf_series_change: 'Changer la série',
  bookshelf_series_enter: 'Saisissez la série',
  bookshelf_series_cannot_be_empty: 'La série ne peut pas être vide',
  // More statistics. Streaks: the longest and the one that still goes on, in months or days.
  bookshelf_stats_top_authors: 'Auteurs les plus lus',
  bookshelf_stats_top_tags: 'Étiquettes les plus lues',
  bookshelf_stats_pages_per_day: 'Pages par jour de lecture',
  bookshelf_stats_pages_per_day_about:
    "D'après les livres avec pages, date de début et date de fin.",
  bookshelf_stats_months_in_a_row: "Mois d'affilée avec un livre fini",
  bookshelf_stats_days_in_a_row: "Jours d'affilée avec une progression notée",
  bookshelf_stats_streak_longest: 'Record\u00a0: {}',
  bookshelf_stats_streak_now: 'En ce moment\u00a0: {}',
  // Quotes: passages saved from a book, and the page that searches them.
  bookshelf_quotes: 'Citations',
  bookshelf_quote_add: 'Ajouter une citation',
  bookshelf_quote_edit: 'Modifier la citation',
  bookshelf_quote_text: 'Citation',
  bookshelf_quote_page: 'Page (facultative)',
  bookshelf_quote_empty: "Saisissez d'abord la citation.",
  bookshelf_quote_delete: 'Supprimer la citation',
  bookshelf_quote_deleted: 'Citation supprimée.',
  bookshelf_undo: 'Annuler',
  bookshelf_quotes_search: 'Rechercher dans les citations',
  bookshelf_quotes_count: 'Citations\u00a0: {}',
  bookshelf_quotes_empty: 'Pas encore de citation. Ouvrez un livre et ajoutez-en une.',
  bookshelf_quotes_not_found: 'Aucune citation trouvée.',
  bookshelf_quotes_show_more: 'Afficher plus',
  // Monthly goals: the editor, this month's progress and the months reached (of the months that count).
  bookshelf_goal_add_monthly: 'Ajouter un objectif mensuel',
  bookshelf_goal_books_a_month: 'Livres par mois',
  bookshelf_goal_pages_a_month: 'Pages par mois',
  bookshelf_goal_increase_monthly_books: "Augmenter l'objectif mensuel de livres",
  bookshelf_goal_decrease_monthly_books: "Diminuer l'objectif mensuel de livres",
  bookshelf_goal_increase_monthly_pages: "Augmenter l'objectif mensuel de pages",
  bookshelf_goal_decrease_monthly_pages: "Diminuer l'objectif mensuel de pages",
  bookshelf_goal_month_title: 'Objectif mensuel\u00a0: {}',
  bookshelf_goal_month_books: 'Livres finis ce mois-ci',
  bookshelf_goal_month_pages: 'Pages finies ce mois-ci',
  bookshelf_goal_months_books: "Mois avec l'objectif de livres atteint\u00a0: {}\u00a0sur\u00a0{}",
  bookshelf_goal_months_pages: "Mois avec l'objectif de pages atteint\u00a0: {}\u00a0sur\u00a0{}",
  // Undoing the last CSV import: the question (its date, what goes, what stays) and the report.
  bookshelf_undo_import: 'Annuler la dernière importation',
  bookshelf_undo_import_question: 'Supprimer les livres importés le {}\u00a0?',
  bookshelf_undo_import_removes: 'Livres qui seront supprimés définitivement\u00a0: {}',
  bookshelf_undo_import_keeps: 'Livres conservés car modifiés depuis\u00a0: {}',
  bookshelf_undo_import_again: 'Vous pourrez importer à nouveau le fichier à tout moment.',
  bookshelf_undoing_import: "Annulation de l'importation…",
  bookshelf_import_undone: 'Importation annulée',
  bookshelf_import_undone_removed: 'Livres supprimés définitivement\u00a0: {}',
  // Discover (the English ones are in discover.ts).
  bookshelf_discover_about: 'À propos de ces suggestions',
  // The Discover section and the choice of the page the app opens with.
  bookshelf_discover: 'Découvrir',
  bookshelf_start_page: "À l'ouverture, afficher",
  // Phase 10: "Similar books" in the menu of a book.
  bookshelf_similar_books: 'Livres similaires',
  // The pages of Discover: shelves and where they come from, reasons, actions, filters, states.
  bookshelf_discover_shelf_foryou: 'Pour vous',
  bookshelf_discover_shelf_series: 'La suite de vos séries',
  bookshelf_discover_shelf_later: 'Déjà sur votre liste',
  bookshelf_discover_shelf_authors: 'De vos auteurs préférés',
  bookshelf_discover_shelf_new: 'Nouveautés à votre goût',
  bookshelf_discover_shelf_climbing: 'En forte hausse',
  bookshelf_discover_shelf_charts: 'Meilleures ventes',
  bookshelf_discover_shelf_trending: 'Populaires cette semaine',
  bookshelf_discover_shelf_popular: 'Très lus',
  bookshelf_discover_from_foryou: "D'après vos livres et vos notes",
  bookshelf_discover_from_series: 'Le prochain tome de chaque série commencée',
  bookshelf_discover_from_later: "Vos livres mis de côté, les plus proches de vos goûts d'abord",
  bookshelf_discover_from_authors: "Des livres que vous n'avez pas encore",
  bookshelf_discover_from_new: 'Parus cette année ou les deux précédentes',
  bookshelf_discover_from_trending: 'Recherchés sur Open Library',
  bookshelf_discover_from_popular: 'Les livres que le plus de monde a lus',
  bookshelf_discover_how: 'Comment ça marche',
  bookshelf_discover_show_all: 'Tout afficher',
  bookshelf_discover_show_all_of: 'Tout afficher\u00a0: {}',
  bookshelf_discover_because_liked: 'Parce que vous avez aimé {}',
  bookshelf_discover_because_read: 'Parce que vous avez lu {}',
  bookshelf_discover_because_reading: 'Parce que vous lisez {}',
  bookshelf_discover_because_later: 'Parce que vous voulez lire {}',
  bookshelf_discover_because_series: 'Tome {} de {}',
  bookshelf_discover_because_author: 'Parce que vous aimez {}',
  bookshelf_discover_because_genre: 'Un genre que vous aimez\u00a0: {}',
  bookshelf_discover_because_popular: 'Très lu',
  bookshelf_discover_rank: 'N° {}',
  bookshelf_discover_rank_up: 'N° {} · +{}',
  bookshelf_discover_rank_down: 'N° {} · −{}',
  bookshelf_discover_rank_new: 'N° {} · nouveau',
  bookshelf_discover_chart_place: 'N° {} au classement Apple Books\u00a0: {}, {}',
  bookshelf_discover_chart_only_genre: "Dans un classement par genre d'Apple Books\u00a0: {}, {}",
  bookshelf_discover_later_of: 'Pour plus tard\u00a0: {}',
  bookshelf_discover_not_interested: 'Pas pour moi',
  bookshelf_discover_not_interested_of: 'Pas pour moi\u00a0: {}',
  bookshelf_discover_in_library: 'Dans votre bibliothèque',
  bookshelf_discover_in_library_of: 'Dans votre bibliothèque\u00a0: {}',
  bookshelf_discover_added: 'Mis de côté\u00a0: {}',
  bookshelf_discover_present: 'Déjà dans votre bibliothèque\u00a0: {}',
  bookshelf_discover_undo_changed:
    'Vous avez modifié ce livre entre-temps\u00a0: il reste dans votre bibliothèque.',
  bookshelf_discover_hidden: 'Ne sera plus proposé\u00a0: {}',
  bookshelf_discover_shown_again: 'Pourra être proposé à nouveau\u00a0: {}',
  bookshelf_discover_filters: 'Filtres',
  bookshelf_discover_remove_filter: 'Retirer le filtre\u00a0: {}',
  bookshelf_discover_genres: 'Genres',
  bookshelf_discover_length: 'Longueur',
  bookshelf_discover_length_short: "Jusqu'à 250 pages",
  bookshelf_discover_length_medium: 'De 251 à 500 pages',
  bookshelf_discover_length_long: 'Plus de 500 pages',
  bookshelf_discover_length_exact: 'Nombre exact de pages',
  bookshelf_discover_years: 'Parution',
  bookshelf_discover_years_new: 'Trois dernières années',
  bookshelf_discover_years_recent: 'Depuis 2000',
  bookshelf_discover_years_modern: 'De 1950 à 1999',
  bookshelf_discover_years_old: 'Avant 1950',
  bookshelf_discover_years_exact: 'Année exacte',
  bookshelf_discover_new_authors: 'Seulement des auteurs que je ne connais pas',
  bookshelf_discover_country: 'Pays des classements',
  bookshelf_discover_world: 'Le monde entier',
  bookshelf_discover_none: 'Aucun livre ne correspond à tous ces filtres.',
  bookshelf_discover_relax: 'Il y en a avec un filtre de moins\u00a0:',
  bookshelf_discover_relax_genre: 'Tous les genres',
  bookshelf_discover_relax_length: 'Toutes les longueurs',
  bookshelf_discover_relax_years: 'Toutes les années',
  bookshelf_discover_relax_authors: 'Aussi des auteurs que je connais',
  bookshelf_discover_shelf_empty: "Il n'y a rien ici pour le moment.",
  bookshelf_discover_back_to_discover: 'Revenir à Découvrir',
  bookshelf_discover_offline:
    "Vous êtes hors ligne. Découvrir a besoin d'Internet la première fois\u00a0; ensuite, il fonctionne sans.",
  bookshelf_discover_failed:
    'Impossible de charger les suggestions. Vérifiez la connexion et réessayez.',
  bookshelf_discover_loading: 'Recherche de livres pour vous…',
  bookshelf_discover_charts_failed:
    'Impossible de charger les classements Apple Books de ce pays\u00a0: {}',
  bookshelf_discover_other_country: 'Choisir un autre pays',
  bookshelf_discover_start_empty_title: 'Des suggestions qui vous ressemblent',
  bookshelf_discover_start_empty:
    'Ajoutez les livres que vous avez lus et notez-les\u00a0: cette page choisira alors pour vous. En attendant, voici des livres que beaucoup de gens aiment.',
  bookshelf_discover_start_unknown_title: "Qu'aimez-vous\u00a0?",
  bookshelf_discover_start_unknown:
    'Vos livres en disent encore peu sur vos goûts. Notez-en quelques-uns que vous avez lus, ou marquez vos favoris, et les suggestions vous ressembleront.',
  bookshelf_discover_start_rate: 'Noter vos livres',
  bookshelf_discover_start_add: 'Ajouter des livres',
  bookshelf_discover_start_import: 'Importer depuis Goodreads ou une autre application',
  bookshelf_discover_footer:
    "Suggestions établies sur cet appareil\u00a0: aucune information sur vos livres n'est envoyée.",
  bookshelf_discover_similar: 'Ses lecteurs ont aussi aimé',
  bookshelf_discover_i_read_it: "Je l'ai lu",
  bookshelf_discover_reading_now: 'Je le lis en ce moment',
  bookshelf_discover_suggest_again: 'Le proposer à nouveau',
  bookshelf_discover_is_hidden:
    "Vous avez dit que ce livre ne vous intéresse pas\u00a0: il n'est donc pas proposé.",
  bookshelf_discover_open_book: 'Ouvrir le livre dans votre bibliothèque',
  bookshelf_discover_source: 'Source\u00a0: {}',
  bookshelf_discover_more: 'Afficher la suite',
  bookshelf_discover_less: 'Réduire',
  bookshelf_discover_description_failed: 'Impossible de charger la description.',
  bookshelf_discover_ebook_released: "Parution de l'e-book\u00a0: {}",
  bookshelf_discover_on_site: 'Voir sur {}',
  bookshelf_discover_unknown_title: "Ce livre n'est plus ici",
  bookshelf_discover_unknown:
    "Les suggestions et les classements changent, et ce livre n'en fait plus partie.",
  bookshelf_discover_hidden_title: 'Livres masqués',
  bookshelf_discover_hidden_intro:
    'Vous avez dit que ces livres ne vous intéressent pas. Ils ne sont pas proposés, et en disent un peu sur vos goûts.',
  bookshelf_discover_hidden_empty:
    'Aucun livre masqué. Quand une suggestion ne vous intéresse pas, dites-le\u00a0: vous la retrouverez ici et pourrez la rétablir.',
  bookshelf_discover_hidden_count: 'Livres masqués\u00a0: {}',
  bookshelf_discover_show_again: 'Afficher à nouveau',
  bookshelf_discover_show_again_of: 'Afficher à nouveau\u00a0: {}',
  bookshelf_discover_about_how: 'Comment ça marche',
  bookshelf_discover_about_how_1:
    "Découvrir compare vos livres à ce que des milliers d'autres lecteurs ont aimé\u00a0: ceux qui ont aimé les mêmes livres que vous ont souvent aimé ceux-ci aussi.",
  bookshelf_discover_about_how_2:
    'Vos notes et vos favoris comptent le plus, et les livres terminés récemment un peu plus. Une mauvaise note ou un livre abandonné joue contre les livres semblables.',
  bookshelf_discover_about_how_3:
    "Les genres et les auteurs que vous aimez comptent aussi, ainsi que le nombre de lecteurs d'un livre\u00a0: moins on en sait sur vos goûts, plus ce dernier point compte.",
  bookshelf_discover_about_how_4:
    "Les livres que vous avez déjà, ceux de la corbeille et les livres masqués ne sont jamais proposés. Quelques suggestions changent d'un jour à l'autre.",
  bookshelf_discover_about_basis: "Sur quoi elles reposent aujourd'hui",
  bookshelf_discover_about_basis_books: 'Livres dans votre bibliothèque\u00a0: {}',
  bookshelf_discover_about_basis_known: 'Reconnus dans le catalogue\u00a0: {}',
  bookshelf_discover_about_basis_strongest: 'Les livres qui comptent le plus',
  bookshelf_discover_about_basis_genres: 'Vos genres\u00a0: {}',
  bookshelf_discover_about_basis_nothing:
    "Sur rien pour l'instant\u00a0: ajoutez les livres que vous avez lus et notez-les.",
  bookshelf_discover_about_privacy: 'Votre vie privée',
  bookshelf_discover_about_privacy_1:
    'Les suggestions sont établies sur cet appareil. Vos livres, notes et listes ne le quittent jamais.',
  bookshelf_discover_about_privacy_2:
    'Ce qui est chargé est le même pour tout le monde\u00a0: le catalogue et les classements, depuis le site de données de Bookshelf.',
  bookshelf_discover_about_privacy_3:
    "Les couvertures et les descriptions viennent d'Open Library et d'Apple quand vous les regardez. Comme tout site web, ceux-ci voient quelles couvertures et quels livres votre appareil leur demande, mais pas la liste de vos livres.",
  bookshelf_discover_about_dates: 'Dernière mise à jour',
  bookshelf_discover_about_date_catalogue: 'Catalogue des livres\u00a0: {}',
  bookshelf_discover_about_date_charts: 'Classements, {}\u00a0: {}',
  bookshelf_discover_about_date_trending: 'Populaires cette semaine\u00a0: {}',
  bookshelf_discover_about_date_none: 'pas encore chargé',
  bookshelf_discover_about_sources: 'Sources',
  bookshelf_discover_about_source_goodbooks:
    'Notes\u00a0: goodbooks-10k de Zygmunt Zając, licence CC BY-SA 4.0, modifié pour Bookshelf',
  bookshelf_discover_about_source_ol:
    "Livres, couvertures et succès de la semaine\u00a0: Open Library, un projet d'Internet Archive",
  bookshelf_discover_about_source_wikidata:
    "Titres dans d'autres langues\u00a0: Wikidata, licence CC0",
  bookshelf_discover_about_source_apple:
    'Classements, avec leurs couvertures et descriptions\u00a0: Apple Books',
  bookshelf_discover_genre_fantasy: 'Fantasy',
  bookshelf_discover_genre_scifi: 'Science-fiction',
  bookshelf_discover_genre_crime: 'Policiers et thrillers',
  bookshelf_discover_genre_romance: 'Romances',
  bookshelf_discover_genre_horror: 'Horreur',
  bookshelf_discover_genre_historical: 'Romans historiques',
  bookshelf_discover_genre_fiction: 'Romans',
  bookshelf_discover_genre_classics: 'Classiques',
  bookshelf_discover_genre_youngadult: 'Young adult',
  bookshelf_discover_genre_children: 'Livres pour enfants',
  bookshelf_discover_genre_comics: 'BD et mangas',
  bookshelf_discover_genre_poetry: 'Poésie et théâtre',
  bookshelf_discover_genre_humour: 'Humour',
  bookshelf_discover_genre_biography: 'Biographies',
  bookshelf_discover_genre_history: 'Histoire',
  bookshelf_discover_genre_science: 'Sciences et nature',
  bookshelf_discover_genre_mind: 'Psychologie et développement personnel',
  bookshelf_discover_genre_business: 'Économie et finance',
  bookshelf_discover_genre_society: 'Société et politique',
  bookshelf_discover_genre_philosophy: 'Philosophie et religion',
  bookshelf_discover_genre_leisure: 'Cuisine, voyages et loisirs',
  bookshelf_discover_shelf_start: 'Pour bien commencer',
  bookshelf_discover_updated: 'Suggestions mises à jour',
  bookshelf_discover_shelf_start_new: 'Nouveautés',
  // The control that sets a rating, in tenths of a star (rating.ts).
  bookshelf_rating_optional: 'Votre note (facultative)',
  bookshelf_rating_field: 'Note sur 5',
  bookshelf_rating_decrease: 'Diminuer la note de 0,1',
  bookshelf_rating_increase: 'Augmenter la note de 0,1',
  bookshelf_rating_clear_short: 'Effacer',
  bookshelf_clear_rating: 'Effacer la note',
  bookshelf_rating_reset: 'Réinitialiser',
  bookshelf_rating_reset_choice: 'Réinitialiser le choix de la note',
  bookshelf_rating_wrong: 'Saisissez une note de 0,1 à 5, avec une seule décimale au plus.',
  bookshelf_rating_previous:
    'Note précédente\u00a0: {}. Si vous ignorez cette étape, elle est conservée.',
  // The account and the privacy page (account.ts); the two first are the tiles that lead there.
  bookshelf_account: 'Compte',
  bookshelf_sync_attention: 'La synchronisation vous attend',
  bookshelf_privacy: 'Confidentialité',
  bookshelf_account_optional:
    'Le compte est facultatif\u00a0: Bookshelf fonctionne sans. Avec un compte, vous pouvez synchroniser vos livres entre vos appareils.',
  bookshelf_account_google: 'Se connecter avec Google',
  bookshelf_account_privacy_link: 'Ce que Bookshelf fait de vos données',
  bookshelf_account_signed_out_title: "Vous n'êtes pas connecté",
  bookshelf_account_checking: 'Vérification de la connexion…',
  bookshelf_account_opening: 'Ouverture de Google…',
  bookshelf_account_code_title: 'En attente du code',
  bookshelf_account_code_how:
    'Si la page de Google affiche un code à 8 chiffres, saisissez-le ici. Le code est valable 2 minutes.',
  bookshelf_account_code_mark: 'La page avec le code affiche le même repère : {}',
  bookshelf_account_code_warning: 'Ne donnez jamais ce code à personne.',
  bookshelf_account_code_field: 'Code à 8 chiffres',
  bookshelf_account_code_send: 'Continuer',
  bookshelf_account_code_digits: 'Le code comporte 8 chiffres.',
  bookshelf_account_code_wrong: "Ce n'est pas le code. Essais restants : {}",
  bookshelf_account_over: "Cette connexion n'est plus valable. Veuillez recommencer.",
  bookshelf_account_full:
    'Aucun nouveau compte ne peut être créé pour le moment. Bookshelf fonctionne sans.',
  bookshelf_account_too_many:
    'Trop de connexions ont été lancées. Réessayez dans quelques minutes.',
  bookshelf_account_unavailable:
    "Le service des comptes n'est pas disponible pour le moment. Bookshelf fonctionne comme d'habitude.",
  bookshelf_account_confirm_title: 'Se connecter en tant que {} ?',
  bookshelf_account_confirm_how: "Continuez seulement s'il s'agit de votre propre compte Google.",
  bookshelf_account_confirm_yes: 'Oui, me connecter',
  bookshelf_account_confirm_no: 'Non, ne pas me connecter',
  bookshelf_account_signed_in: 'Vous êtes connecté',
  bookshelf_account_email: 'Compte Google : {}',
  bookshelf_account_sign_out: 'Se déconnecter',
  bookshelf_account_sign_out_all: 'Se déconnecter de tous les appareils',
  bookshelf_account_signed_out: 'Vous êtes déconnecté. Vos livres sont toujours sur cet appareil.',
  bookshelf_account_signed_out_here:
    "Vous êtes déconnecté sur cet appareil, mais pas sur les autres : la connexion d'ici avait déjà pris fin. Reconnectez-vous pour les déconnecter.",
  bookshelf_account_signed_out_all:
    'Vous êtes déconnecté de tous les appareils. Vos livres sont toujours sur cet appareil.',
  bookshelf_account_sign_out_other:
    "Vous n'avez pas été déconnecté : ce navigateur est maintenant connecté à un autre compte.",
  bookshelf_account_displaced:
    "Une connexion plus récente a été lancée dans ce navigateur, dans un autre onglet ou une autre fenêtre. Aucun essai n'a été perdu. Continuez là-bas, ou recommencez ici.",
  bookshelf_account_delete: 'Supprimer le compte',
  bookshelf_account_delete_title: 'Supprimer le compte ?',
  bookshelf_account_delete_body:
    'Le compte, toutes ses connexions et les copies en ligne de votre bibliothèque et des couvertures sont supprimés, et cet appareil ne synchronise plus. Les livres de cet appareil restent.',
  bookshelf_account_deleted:
    'Votre compte a été supprimé, avec les copies en ligne de votre bibliothèque et des couvertures. Vos livres sont toujours sur cet appareil.',
  bookshelf_account_delete_signed_out:
    "Vous êtes déconnecté, et il n'a pas été possible de confirmer que le compte a été supprimé. En vous reconnectant, vous pourrez le supprimer ; s'il l'était déjà, la connexion en crée un nouveau, vide.",
  bookshelf_account_delete_other:
    "Rien n'a été supprimé : ce navigateur est maintenant connecté à un autre compte.",
  bookshelf_account_delete_recent:
    "Rien n'a été supprimé : votre dernière connexion date de plus de 10 minutes. Reconnectez-vous, puis supprimez le compte.",
  bookshelf_account_sign_in_again: 'Se reconnecter',
  bookshelf_privacy_updated: 'Dernière mise à jour : 30 décembre 2026',
  bookshelf_privacy_intro:
    "Bookshelf n'a ni publicité ni mesure d'audience. Cette page indique où vont vos données.",
  bookshelf_privacy_device_title: 'Ce qui reste sur votre appareil',
  bookshelf_privacy_device_library:
    "Vos livres, notes, commentaires, couvertures et réglages sont conservés dans ce navigateur, sur cet appareil. Bookshelf n'envoie votre bibliothèque à son serveur que si vous commencez à synchroniser.",
  bookshelf_privacy_device_files:
    "Les sauvegardes et les exports sont des fichiers que vous enregistrez ou partagez vous-même. Le lecteur de codes-barres analyse l'image de la caméra sur votre appareil.",
  bookshelf_privacy_account_title: 'Si vous vous connectez avec Google',
  bookshelf_privacy_account_asked:
    'Le compte est facultatif. Bookshelf demande à Google uniquement votre adresse e-mail et le numéro que Google attribue à votre compte, et ne conserve aucun jeton de Google.',
  bookshelf_privacy_server: 'Le serveur conserve :',
  bookshelf_privacy_server_number:
    'le numéro que Google attribue à votre compte et un numéro de compte aléatoire qui lui est propre, avec la date de création du compte',
  bookshelf_privacy_server_sessions:
    "pour chaque connexion, l'empreinte d'un jeton aléatoire (pas le jeton lui-même), avec les dates de début et de fin",
  bookshelf_privacy_server_attempt:
    'pour une connexion en cours, quelques valeurs à usage unique, pendant quelques minutes',
  bookshelf_privacy_server_email:
    "pour une connexion qui demande un code, votre adresse e-mail sous forme chiffrée, pendant qu'elle attend le code ou votre accord (quelques minutes) ; les copies de récupération de la base peuvent conserver cette forme chiffrée pendant 30 jours au maximum",
  bookshelf_privacy_server_address:
    "votre adresse réseau (IP) seulement sous forme d'empreinte à clé, pendant 10 minutes, pour limiter le nombre de connexions lancées depuis celle-ci",
  bookshelf_privacy_server_not:
    'Le serveur ne reçoit ni votre nom ni votre photo, et aucun de vos livres tant que vous ne commencez pas à synchroniser.',
  bookshelf_privacy_cookies:
    "La connexion n'utilise que les cookies nécessaires : un pour la connexion en cours (quelques minutes), un qui transmet votre adresse e-mail à l'application (5 minutes) et un qui vous garde connecté (400 jours, qui repartent tant que vous utilisez l'application). L'application conserve votre adresse e-mail sur cet appareil jusqu'à votre déconnexion, pour vous l'afficher.",
  bookshelf_privacy_sync_title: 'Si vous synchronisez votre bibliothèque',
  bookshelf_privacy_sync_what:
    "Une copie complète de votre bibliothèque est envoyée si quelque chose a changé\u00a0: quand vous commencez à synchroniser, quand vous appuyez sur «\u00a0Synchroniser maintenant\u00a0» et, tant que «\u00a0Synchroniser automatiquement\u00a0» est activé sur cet appareil, aussi toute seule après des modifications et quand vous ouvrez l'application ou y revenez. L'application demande alors aussi au serveur les modifications de vos autres appareils, sans rien envoyer. La copie contient tous vos livres, y compris ceux de la corbeille, avec notes, commentaires, critiques, citations, genres, étiquettes, dates et progression de lecture, et les autres versions conservées avec un livre\u00a0; vos objectifs de lecture\u00a0; et les numéros aléatoires des livres supprimés, avec la date. Les réglages de l'application ne sont pas envoyés, et les couvertures seulement comme indiqué ci-dessous.",
  bookshelf_privacy_sync_kept:
    "Le serveur conserve jusqu'à trois des copies les plus récentes et la dernière de chacun des sept derniers jours, 12\u00a0Mo en tout\u00a0: quand la place manque, les plus anciennes partent en premier. Les copies dépassées sont supprimées quand une nouvelle est enregistrée. Il conserve aussi un nom aléatoire pour chaque appareil qui synchronise, la date de son dernier passage et le nombre de synchronisations du jour.",
  bookshelf_privacy_sync_read:
    "Les copies ne sont pas chiffrées avec une clé que vous seul possédez\u00a0: techniquement, Cloudflare et la personne qui gère Bookshelf pourraient les lire. Elles ne servent qu'à synchroniser vos appareils.",
  bookshelf_privacy_sync_covers:
    "Les couvertures ne sont envoyées que si vous activez aussi leur synchronisation, dans Synchronisation. Les images des couvertures de vos livres sont alors envoyées, vos propres photos aussi. Choisir ou rogner une image de cet appareil efface ce que l'appareil photo y avait inscrit\u00a0; une couverture venue d'une sauvegarde, d'Openreads par exemple, est envoyée telle quelle et peut encore contenir le moment et le lieu de la prise de vue. Chacune est conservée avec le numéro aléatoire de son livre, chez Cloudflare à côté de votre bibliothèque\u00a0; elle n'est pas chiffrée avec une clé que vous seul possédez. Elles restent jusqu'à ce que vous appuyiez sur «\u00a0Supprimer les couvertures en ligne\u00a0» ou supprimiez le compte (copies de récupération\u00a0: 30 jours au maximum)\u00a0: même si vous désactivez les couvertures ou la synchronisation, retirez la couverture d'un livre ou supprimez le livre. Une couverture que vous remplacez par une autre est écrasée. Un compte peut avoir jusqu'à 60\u00a0Mo et 2\u202f000 couvertures, 1\u00a0Mo par image\u00a0; seuls les 40 premiers comptes peuvent synchroniser les couvertures. Le serveur compte aussi combien de fois elles ont été demandées dans la journée.",
  bookshelf_privacy_sync_stop:
    'Si vous désactivez «\u00a0Synchroniser automatiquement\u00a0», arrêtez de synchroniser sur un appareil ou vous déconnectez, les copies restent en ligne. Elles sont supprimées avec le compte.',
  bookshelf_privacy_host_title: "L'hébergeur : Cloudflare",
  bookshelf_privacy_host:
    'Le site, son serveur et sa base de données fonctionnent chez Cloudflare. Comme tout hébergeur, il voit votre adresse réseau et ce qui est demandé, peut tenir ses propres journaux et pourrait techniquement lire le contenu de la base.',
  bookshelf_privacy_host_copies:
    "Il conserve aussi des copies de récupération de la base pendant 30 jours au maximum : ce qui a été supprimé peut y rester pendant cette durée, y compris l'adresse e-mail chiffrée d'une connexion qui a demandé un code.",
  bookshelf_privacy_outside_title: 'Autres services',
  bookshelf_privacy_outside_how:
    "Certaines choses arrivent directement d'autres services sur votre appareil. Chacun d'eux voit votre adresse réseau et ce qu'on lui demande.",
  bookshelf_privacy_outside_ol:
    "Open Library et Internet Archive : recherches de livres (les mots ou l'ISBN que vous saisissez ou scannez), éditions, descriptions, couvertures et genres ; pour télécharger les couvertures manquantes et trouver les genres manquants, uniquement quand vous le lancez, aussi les ISBN et les identifiants Open Library de vos livres auxquels ils manquent",
  bookshelf_privacy_outside_apple:
    'Apple : recherches de couvertures en ligne (ISBN, titre et auteur, ou vos mots), ainsi que les couvertures et descriptions affichées dans Découvrir ; et ce que vous cherchez dans Open Library quand les résultats ne correspondent pas, pour trouver les fautes de frappe',
  bookshelf_privacy_outside_shops:
    "Amazon, Penguin Random House et Casa del Libro : une couverture d'après l'ISBN du livre, quand vous cherchez une couverture en ligne ou téléchargez les couvertures manquantes avec les librairies activées",
  bookshelf_privacy_outside_data:
    'Le site de données de Bookshelf (data.bookshelf-1ep.pages.dev) : le catalogue et les classements de Découvrir, des fichiers identiques pour tous les lecteurs',
  bookshelf_privacy_outside_web:
    "DuckDuckGo, Google ou Bing : seulement quand vous appuyez sur le bouton qui cherche une couverture sur le web ; vos mots s'y ouvrent dans un nouvel onglet",
  bookshelf_privacy_outside_google:
    'Google : quand vous vous connectez, sur la page de Google et selon ses règles',
  bookshelf_privacy_delete_title: 'Suppression',
  bookshelf_privacy_delete_account:
    "«\u00a0Supprimer le compte\u00a0», dans Paramètres puis Compte, retire du serveur votre numéro de compte, le numéro de Google, toutes vos connexions et les copies de votre bibliothèque et de ses couvertures (copies de récupération\u00a0: 30 jours au maximum). Le compte prend fin aussitôt\u00a0; si le serveur ne peut pas supprimer les copies à ce moment-là, il réessaie jusqu'à ce qu'elles aient disparu. Il faut s'être connecté au cours des 10 dernières minutes.",
  bookshelf_privacy_delete_google:
    'Vous pouvez aussi retirer Bookshelf des applications associées à votre compte Google.',
  bookshelf_privacy_delete_device:
    "La suppression du compte ne touche pas aux livres de vos appareils. Pour les retirer, effacez les données de ce site dans le navigateur, ou supprimez l'application installée avec ses données.",
  bookshelf_privacy_contact_title: 'Contact',
  bookshelf_privacy_contact:
    "Les questions et demandes vont sur la page des tickets (issues) du projet sur GitHub. Elle est publique : n'y écrivez rien de privé.",
  bookshelf_privacy_contact_link: 'Tickets de Bookshelf sur GitHub',
  // Merging a backup, and a book's other versions (merge.ts).
  bookshelf_merge_action: 'Fusionner',
  bookshelf_merge_hint:
    "Ou fusionnez\u00a0: ce qui manque ici est ajouté depuis la sauvegarde, et rien n'est supprimé. Vous voyez d'abord ce qui va changer.",
  bookshelf_merge_title: 'Fusionner la sauvegarde',
  bookshelf_merge_nothing:
    'Votre bibliothèque contient déjà tout ce qui est dans cette sauvegarde.',
  bookshelf_merge_new: 'Nouveaux livres\u00a0: {}',
  bookshelf_merge_new_trashed: 'Dont déjà dans la corbeille dans la sauvegarde\u00a0: {}',
  bookshelf_merge_gained: 'Livres complétés\u00a0: {}',
  bookshelf_merge_two_versions: 'Livres différents dans la sauvegarde\u00a0: {}',
  bookshelf_merge_two_versions_how:
    "La version modifiée en dernier est affichée. L'autre reste sur la page du livre, où vous pouvez la choisir.",
  bookshelf_merge_equal: 'Livres auxquels il ne manque rien\u00a0: {}',
  bookshelf_merge_other_covers:
    'Couvertures de la sauvegarde qui sont différentes et ne sont pas reprises\u00a0: {}',
  bookshelf_merge_in_trash:
    'Livres de la sauvegarde qui sont dans votre corbeille et y restent\u00a0: {}',
  bookshelf_merge_goals_added: 'Objectifs de lecture ajoutés pour\u00a0: {}',
  bookshelf_merge_goals_question: 'Objectifs de lecture différents',
  bookshelf_merge_goals_mine: 'Garder les miens\u00a0: {}',
  bookshelf_merge_goals_theirs: 'Prendre ceux de la sauvegarde\u00a0: {}',
  bookshelf_merge_settings_stay: "Les paramètres de l'application ne changent pas.",
  bookshelf_merge_copy:
    "Votre bibliothèque actuelle est d'abord enregistrée comme copie de sécurité.",
  bookshelf_merge_questions:
    'Le même livre ou un autre exemplaire\u00a0? Livres à vérifier\u00a0: {}',
  bookshelf_merge_questions_how:
    'Ces livres de la sauvegarde ressemblent à des livres que vous avez. Un livre distinct est ajouté à côté du vôtre.',
  bookshelf_merge_all: 'Pour tous',
  bookshelf_merge_all_same: 'Même livre',
  bookshelf_merge_all_separate: 'Livres distincts',
  bookshelf_merge_all_suggested: 'Comme suggéré',
  bookshelf_merge_in_backup: 'Dans la sauvegarde\u00a0: {}',
  bookshelf_merge_same_as: 'Même livre que\u00a0: {}',
  bookshelf_merge_separate: 'Livre distinct',
  bookshelf_merge_added_on: 'ajouté le {}',
  bookshelf_merge_freed: 'Devient un livre distinct\u00a0: {}',
  bookshelf_merge_show_more: 'Afficher plus ({})',
  bookshelf_merge_changed: 'Livres modifiés\u00a0: {}',
  bookshelf_merge_other_versions: "Livres avec d'autres versions\u00a0: {}",
  bookshelf_merge_goals_changed: 'Objectifs de lecture\u00a0: ajoutés depuis la sauvegarde.',
  bookshelf_merge_without_copy: 'Fusionner sans copie',
  bookshelf_merge_error_safety_copy:
    "Impossible d'enregistrer une copie de sécurité de votre bibliothèque actuelle\u00a0: rien n'a été fusionné.",
  bookshelf_merge_error_write:
    "Impossible d'enregistrer la bibliothèque fusionnée. Votre bibliothèque n'a pas été modifiée.",
  bookshelf_merge_error_unknown:
    "L'application a perdu le contact avec son stockage\u00a0: la fusion a peut-être abouti, ou non. Rechargez la page et fusionnez à nouveau la sauvegarde\u00a0: ce qui est déjà là n'est pas ajouté deux fois.",
  bookshelf_merge_error_changed:
    "Votre bibliothèque a été modifiée pendant que vous regardiez l'aperçu\u00a0: rien n'a été fusionné. Choisissez à nouveau la sauvegarde.",
  bookshelf_merge_error_entries:
    "Livres illisibles dans cette sauvegarde\u00a0: {}. Rien n'a été fusionné et votre bibliothèque n'a pas été modifiée.",
  bookshelf_version_title: 'Autres versions',
  bookshelf_version_how:
    'Une sauvegarde fusionnée disait autre chose. Votre livre affiche la version modifiée en dernier.',
  bookshelf_version_changed: "d'un livre modifié le {}",
  bookshelf_version_use: 'Utiliser cette version',
  bookshelf_version_used: 'Version changée',
  bookshelf_version_delete: 'Supprimer cette version',
  bookshelf_version_deleted: 'Version supprimée',
  bookshelf_version_subtitle: 'Sous-titre',
  bookshelf_version_status: 'Statut',
  bookshelf_version_readings: 'Lectures',
  bookshelf_version_genres: 'Genres',
  bookshelf_genres_one: 'Genre',
  bookshelf_genres_add: 'Ajouter un genre',
  bookshelf_genres_enter: 'Saisir les genres',
  bookshelf_genres_typed: 'Ajouter «\u00a0{}\u00a0»',
  bookshelf_genres_chosen: 'Genres du livre',
  bookshelf_genres_remove_one: 'Retirer le genre\u00a0: {}',
  bookshelf_genres_suggested: 'Proposés par Open Library. Vous pouvez les modifier.',
  bookshelf_genres_from_discover: 'Proposés par «\u00a0Découvrir\u00a0». Vous pouvez les modifier.',
  bookshelf_genres_too_many: 'Un livre peut avoir {} genres au maximum.',
  bookshelf_genres_invalid: 'Ceci ne peut pas être un nom de genre.',
  bookshelf_genres_too_long: "Le nom d'un genre peut avoir {} caractères au maximum.",
  bookshelf_genres_none: 'Sans genre',
  bookshelf_genres_group: 'Grouper par genre',
  bookshelf_genres_group_hint: 'Un livre qui a plusieurs genres figure une fois sous chacun.',
  bookshelf_genres_bulk: 'Modifier les genres',
  bookshelf_genres_choose: 'Choisissez au moins un genre.',
  bookshelf_genres_bulk_add: 'Ajouter des genres',
  bookshelf_genres_bulk_remove: 'Retirer des genres',
  bookshelf_genres_damaged: 'Livres dont un genre est illisible\u00a0: {}',
  bookshelf_genres_search: 'Rechercher un genre',
  bookshelf_genres_most_read: 'Genres les plus lus',
  bookshelf_genres_find: 'Trouver les genres manquants',
  bookshelf_find_genres_explanation:
    "Bookshelf interroge Open Library sur vos livres sans genre, l'un après l'autre, par leur identifiant Open Library ou leur ISBN. Vous pouvez utiliser l'application pendant ce temps. Rien n'est enregistré avant que vous ayez vu les suggestions.",
  bookshelf_find_genres_running: 'Recherche des genres…',
  bookshelf_find_genres_waiting_online:
    'Vous êtes hors ligne. La recherche reprendra à votre retour en ligne.',
  bookshelf_find_genres_finished: 'La recherche est terminée.',
  bookshelf_find_genres_stopped: 'La recherche a été arrêtée.',
  bookshelf_find_genres_failed: "La recherche n'a pas fonctionné. Veuillez réessayer.",
  bookshelf_find_genres_offline:
    'Vous êtes hors ligne. Connectez-vous à Internet pour chercher des genres.',
  bookshelf_find_genres_found: 'Livres avec une suggestion\u00a0: {}',
  bookshelf_find_genres_not_found: 'Aucun genre trouvé\u00a0: {}',
  bookshelf_find_genres_nothing:
    "Aucun livre sans genre n'a d'ISBN ni d'identifiant Open Library permettant de le rechercher.",
  bookshelf_find_genres_stop: 'Arrêter',
  bookshelf_find_genres_suggestions: 'Genres suggérés',
  bookshelf_find_genres_choose: 'Seuls les livres cochés reçoivent leurs genres.',
  bookshelf_find_genres_save: 'Enregistrer pour les livres sélectionnés\u00a0: {}',
  bookshelf_find_genres_saved: 'Livres qui ont maintenant des genres\u00a0: {}',
  bookshelf_find_genres_changed: 'Laissés de côté, car ils ont changé entre-temps\u00a0: {}',
  bookshelf_find_genres_save_failed: "Impossible d'enregistrer les genres. Veuillez réessayer.",
  bookshelf_version_favourite: 'Favori',
  bookshelf_version_cover: 'Couverture',
  // Syncing (sync.ts).
  bookshelf_sync_title: 'Synchronisation',
  bookshelf_sync_what:
    "La synchronisation garde votre bibliothèque identique sur vos appareils\u00a0: livres, commentaires, notes, citations et objectifs de lecture. Les couvertures ne sont synchronisées que si vous l'activez aussi, et les réglages de l'application restent sur chaque appareil.",
  bookshelf_sync_consent:
    "Quand vous commencez, une copie de votre bibliothèque est envoyée au serveur de Bookshelf chez Cloudflare. Techniquement, Cloudflare pourrait la lire. Ensuite, cet appareil synchronise automatiquement, après des modifications et quand vous ouvrez l'application\u00a0; vous pouvez désactiver cela ici.",
  bookshelf_sync_privacy_link: "Ce qui est envoyé, et combien de temps c'est conservé",
  bookshelf_sync_start: 'Commencer à synchroniser',
  bookshelf_sync_auto: 'Synchroniser automatiquement',
  bookshelf_sync_auto_how:
    "Après des modifications et quand vous ouvrez l'application ou y revenez. Si c'est désactivé, cet appareil ne synchronise que lorsque vous appuyez sur «\u00a0Synchroniser maintenant\u00a0», et ce qui est en ligne y reste.",
  bookshelf_sync_auto_refused:
    "Le navigateur n'a pas pu enregistrer le réglage «\u00a0Synchroniser automatiquement\u00a0», donc cet appareil ne synchronise pas tout seul. Appuyez sur «\u00a0Synchroniser maintenant\u00a0» après des modifications, ou réessayez avec l'interrupteur.",
  bookshelf_sync_no_covers:
    "Livres sans couverture sur cet appareil\u00a0: {}. Les couvertures peuvent aussi être synchronisées, ou l'application peut les chercher en ligne.",
  bookshelf_sync_auto_missing:
    "La synchronisation automatique n'a pas pu être chargée, donc rien ne se synchronise tout seul pour le moment. Rechargez la page quand vous êtes en ligne, ou appuyez sur «\u00a0Synchroniser maintenant\u00a0».",
  bookshelf_sync_hint_attention:
    "Rien ne se synchronise automatiquement pour le moment, car on a besoin de vous. Appuyez sur «\u00a0Synchroniser maintenant\u00a0» pour voir ce qu'il faut décider.",
  bookshelf_sync_open: 'Ouvrir',
  bookshelf_sync_last: 'Dernière synchronisation\u00a0: {}',
  bookshelf_sync_never: 'Pas encore synchronisée',
  bookshelf_sync_now: 'Synchroniser maintenant',
  bookshelf_sync_stop: 'Ne plus synchroniser sur cet appareil',
  bookshelf_sync_running: 'Synchronisation en cours…',
  bookshelf_sync_comparing: 'Comparaison des deux bibliothèques…',
  bookshelf_sync_joining: 'Fusion des deux bibliothèques…',
  bookshelf_sync_stopping: 'Arrêt en cours…',
  bookshelf_sync_done_nothing: 'Tout est à jour.',
  bookshelf_sync_done_received:
    "C'est fait. Les modifications de vos autres appareils sont maintenant ici.",
  bookshelf_sync_done_sent: "C'est fait. Vos modifications sont maintenant en ligne.",
  bookshelf_sync_done_both:
    "C'est fait. Vos modifications sont en ligne, et celles de vos autres appareils sont ici.",
  bookshelf_sync_stopped:
    "Cet appareil ne synchronise plus. Vos livres sont toujours ici, et la copie en ligne reste jusqu'à la suppression du compte.",
  bookshelf_sync_rests:
    "La bibliothèque de cet appareil est synchronisée avec un compte. La synchronisation est en pause jusqu'à votre prochaine connexion à ce compte.",
  bookshelf_sync_hint_restored:
    "La bibliothèque d'ici a été remplacée par une sauvegarde. Appuyez sur «\u00a0Synchroniser maintenant\u00a0»\u00a0: il vous sera demandé ce qui doit compter.",
  bookshelf_sync_hint_replaced:
    'La bibliothèque en ligne a été remplacée sur un autre appareil. Appuyez sur «\u00a0Synchroniser maintenant\u00a0» pour décider de la suite ici.',
  bookshelf_sync_hint_joining:
    "Cette bibliothèque et celle en ligne n'ont pas encore été fusionnées. Appuyez sur «\u00a0Synchroniser maintenant\u00a0».",
  bookshelf_sync_again:
    "Quelque chose a changé depuis votre réponse\u00a0: rien n'a été fait. Veuillez vérifier à nouveau.",
  bookshelf_sync_not_now: 'Pas maintenant',
  bookshelf_sync_continue: 'Continuer',
  bookshelf_sync_join_question:
    'Cette bibliothèque et celle en ligne contiennent toutes deux des livres',
  bookshelf_sync_join_question_only_goals:
    "Il n'y a ici que des objectifs de lecture, et en ligne il y a des livres",
  bookshelf_sync_join_question_no_books: 'La bibliothèque en ligne ne contient aucun livre',
  bookshelf_sync_join_how:
    "Comparez-les d'abord\u00a0: vous verrez ce qui correspond et ce qui s'ajoute. Rien ne change avant votre accord.",
  bookshelf_sync_compare: 'Comparer les deux bibliothèques',
  bookshelf_sync_join_title: 'Fusionner les deux bibliothèques',
  bookshelf_sync_join_action: 'Fusionner',
  bookshelf_sync_join_again:
    "L'une des deux bibliothèques a changé depuis le dernier aperçu. Celui-ci est nouveau, et rien n'a encore été fait.",
  bookshelf_sync_join_sends: "Ce qui n'est que dans cette bibliothèque est aussi mis en ligne.",
  bookshelf_sync_join_nothing: "La bibliothèque en ligne n'a rien qui ne soit déjà ici.",
  bookshelf_sync_join_new_trashed: 'Dont dans la corbeille en ligne\u00a0: {}',
  bookshelf_sync_join_two_versions: 'Livres différents de ceux en ligne\u00a0: {}',
  bookshelf_sync_join_in_trash:
    'Livres de votre corbeille utilisés en ligne, qui reviennent sur vos étagères\u00a0: {}',
  bookshelf_sync_join_deleted:
    'Livres supprimés sur un autre appareil, qui vont ici dans la corbeille\u00a0: {}',
  bookshelf_sync_join_goals_theirs: 'Prendre ceux en ligne\u00a0: {}',
  bookshelf_sync_join_questions_how:
    'Ces livres en ligne ressemblent à des livres que vous avez. Un livre distinct est ajouté à côté du vôtre.',
  bookshelf_sync_join_online: 'En ligne\u00a0: {}',
  bookshelf_sync_join_done: "Les deux bibliothèques n'en font plus qu'une",
  bookshelf_sync_join_goals_changed:
    'Objectifs de lecture\u00a0: ajoutés depuis la bibliothèque en ligne.',
  bookshelf_sync_join_without_copy: 'Fusionner sans copie',
  bookshelf_sync_restored_title:
    "La bibliothèque d'ici a été remplacée par une sauvegarde. Qu'est-ce qui doit compter\u00a0?",
  bookshelf_sync_restored_empty:
    "La bibliothèque d'ici a été remplacée par une sauvegarde, et rien n'est encore en ligne. Voulez-vous la mettre en ligne\u00a0?",
  bookshelf_sync_restored_empty_how:
    "Une copie de cette bibliothèque est envoyée au serveur de Bookshelf. Tant que vous n'acceptez pas, elle reste seulement sur cet appareil.",
  bookshelf_sync_restored_send: 'Mettre en ligne',
  bookshelf_bulk_meanwhile:
    "Entre-temps, certains de ces livres ({}) ont été modifiés ou supprimés, donc rien n'a été enregistré\u00a0: {}. Appuyez de nouveau sur «\u00a0Sauvegarder\u00a0» pour les modifier quand même.",
  bookshelf_bulk_none_left:
    "Plus aucun de ces livres n'est dans votre bibliothèque, donc rien n'a été enregistré\u00a0: {}.",
  bookshelf_sync_take_add: 'Les deux ensemble',
  bookshelf_sync_take_add_how:
    "La bibliothèque d'ici et celle en ligne sont comparées et n'en font plus qu'une.",
  bookshelf_sync_take_online: 'La bibliothèque en ligne',
  bookshelf_sync_take_online_how:
    "Elle prend la place de celle d'ici, qui est d'abord enregistrée comme copie de sécurité.",
  bookshelf_sync_take_mine: 'Cette bibliothèque, sur tous les appareils',
  bookshelf_sync_take_mine_how:
    'La bibliothèque en ligne est remplacée par celle-ci, et vos autres appareils la prennent en se synchronisant.',
  bookshelf_sync_replace_title: 'Remplacer la bibliothèque en ligne\u00a0?',
  bookshelf_sync_replace_body:
    "La bibliothèque de cet appareil prend sa place. Les livres qui ne sont qu'en ligne en disparaissent, et de vos autres appareils quand ils se synchronisent.",
  bookshelf_sync_replace: 'Remplacer',
  bookshelf_sync_replaced_title:
    'La bibliothèque en ligne a été remplacée sur un autre appareil, et il y a ici des modifications non envoyées',
  bookshelf_sync_replaced_unknown:
    "La bibliothèque en ligne a été remplacée sur un autre appareil, et l'application ne peut pas savoir ce qui a changé ici depuis la dernière synchronisation",
  bookshelf_sync_replaced_only: 'La bibliothèque en ligne a été remplacée sur un autre appareil',
  bookshelf_sync_replaced_only_how:
    "Elle prend la place de celle d'ici. Il n'y a ici aucune modification non envoyée.",
  bookshelf_sync_replaces_copy:
    "La bibliothèque d'ici est d'abord enregistrée comme copie de sécurité. Elle remplace une copie de sécurité précédente.",
  bookshelf_sync_unsent_add: 'La prendre et ajouter mes modifications',
  bookshelf_sync_unsent_add_how:
    "Ce qui a été ajouté ou modifié ici depuis la dernière synchronisation y est ajouté. Ce qui a été supprimé ici n'y est pas supprimé.",
  bookshelf_sync_unsent_drop: 'La prendre telle quelle',
  bookshelf_sync_unsent_drop_how:
    "Elle prend la place de celle d'ici. Les modifications non envoyées ne sont alors plus que dans la copie de sécurité.",
  bookshelf_sync_leaving_title: 'Livres qui quitteraient vos étagères ici\u00a0: {}',
  bookshelf_sync_leaving_how:
    "Ils ont été supprimés ou mis à la corbeille sur un autre appareil. Si vous acceptez, votre bibliothèque d'ici est d'abord enregistrée comme copie de sécurité.",
  bookshelf_sync_leaving_trash: 'à la corbeille',
  bookshelf_sync_leaving_gone: 'supprimé définitivement',
  bookshelf_sync_leaving_agree: 'Les retirer ici aussi',
  bookshelf_sync_newer:
    'La bibliothèque en ligne a été enregistrée par une version plus récente de Bookshelf. Rechargez la page pour mettre celle-ci à jour.',
  bookshelf_sync_reload: 'Recharger la page',
  bookshelf_sync_too_big:
    'Votre bibliothèque est trop grande pour être envoyée\u00a0: compressée, une copie peut faire 5 Mo. Les commentaires et descriptions très longs prennent le plus de place.',
  bookshelf_sync_damaged:
    'La bibliothèque en ligne est illisible. Celle de cet appareil peut prendre sa place.',
  bookshelf_sync_damaged_here:
    "Quelque chose dans cette bibliothèque ne peut pas être envoyé. Rien n'a changé, ni ici ni en ligne.",
  bookshelf_sync_busy:
    "Votre bibliothèque n'a cessé de changer pendant ce temps. Réessayez dans un instant.",
  bookshelf_sync_unavailable:
    "Le serveur est injoignable pour le moment. Rien n'est perdu\u00a0: réessayez plus tard.",
  bookshelf_sync_too_many:
    "La limite de synchronisation pour une journée est atteinte. Rien n'est perdu\u00a0: réessayez demain.",
  bookshelf_sync_signed_out:
    "Vous n'êtes plus connecté. Reconnectez-vous pour continuer à synchroniser.",
  bookshelf_sync_elsewhere: 'Bookshelf synchronise déjà dans un autre onglet ou une autre fenêtre.',
  bookshelf_sync_failed:
    'Un problème est survenu pendant la synchronisation. Réessayez\u00a0; si cela se reproduit, rechargez la page.',
  bookshelf_sync_failed_copy:
    "Une copie de sécurité de votre bibliothèque d'ici n'a pas pu être enregistrée\u00a0: rien n'a été changé.",
  bookshelf_sync_other:
    "La bibliothèque de cet appareil est synchronisée avec un autre compte que celui auquel vous êtes connecté. Rien n'est synchronisé avant votre décision.",
  bookshelf_sync_other_how:
    "Pour continuer avec l'autre compte, déconnectez-vous et connectez-vous à celui-là. Ou commencez avec ce compte\u00a0: les livres d'ici lui sont alors envoyés et fusionnés avec ceux qu'il a.",
  bookshelf_sync_other_start: 'Arrêter, et commencer avec ce compte',
  bookshelf_older_title: 'Livres de copies précédentes',
  bookshelf_older_how:
    "Quand vous synchronisez, des copies précédentes de votre bibliothèque restent en ligne quelques jours. Choisissez-en une pour voir lesquels de ses livres manquent ici. Les livres sont seulement ajoutés\u00a0: rien de ce qui est ici n'est modifié ni supprimé.",
  bookshelf_older_looking: 'Recherche des copies précédentes…',
  bookshelf_older_none: "Il n'y a pas encore de copies précédentes en ligne.",
  bookshelf_older_behind:
    "Un autre appareil a enregistré quelque chose de plus récent, qui n'est pas encore ici. «\u00a0Synchroniser maintenant\u00a0» l'apporte.",
  bookshelf_older_only_newer:
    "Rien de plus ancien ne peut encore être affiché\u00a0: ce qui est en ligne est plus récent que la bibliothèque d'ici, ou identique. Appuyez sur «\u00a0Synchroniser maintenant\u00a0», puis regardez à nouveau.",
  bookshelf_older_unknown_size:
    "Ce que cet appareil a gardé de la dernière synchronisation est illisible\u00a0: on ne sait donc pas s'il y a encore de la place pour ces livres. Rien n'a été ajouté. Appuyez d'abord sur «\u00a0Synchroniser maintenant\u00a0».",
  bookshelf_older_reading: 'Lecture de la copie…',
  bookshelf_older_copy: 'Copie du {}',
  bookshelf_older_missing: 'Livres de la copie qui ne sont pas ici\u00a0: {}',
  bookshelf_older_trash:
    'Les livres qui sont ici dans la corbeille ne figurent pas dans cette liste\u00a0: la corbeille a son propre «\u00a0{}\u00a0».',
  bookshelf_older_double:
    'Peut-être un doublon\u00a0: un livre semblable est déjà ici ou dans la corbeille.',
  bookshelf_older_add: 'Ajouter à ma bibliothèque\u00a0: {}',
  bookshelf_older_added: 'Livres ajoutés\u00a0: {}',
  bookshelf_older_others: 'Autres copies',
  bookshelf_older_pruned: "Cette copie n'est plus en ligne. Voici la liste actuelle.",
  bookshelf_older_damaged: 'Cette copie est illisible. Choisissez-en une autre.',
  bookshelf_older_newer:
    'Cette copie a été enregistrée par une version plus récente de Bookshelf. Rechargez la page pour mettre celle-ci à jour.',
  bookshelf_older_too_big:
    "Avec ces livres, votre bibliothèque serait trop grande pour être synchronisée\u00a0: rien n'a été ajouté. Choisissez-en moins.",
  bookshelf_older_outdated:
    "Entre-temps, le compte ou la synchronisation de cet appareil a changé\u00a0: rien n'a été fait. Fermez cette fenêtre et rouvrez-la.",
  bookshelf_older_failed:
    'Un problème est survenu. Réessayez\u00a0; si cela se reproduit, rechargez la page.',
  bookshelf_older_no_covers:
    'Ces copies ne contiennent pas de couvertures. Elles peuvent aussi être synchronisées\u00a0: voyez «\u00a0Couvertures\u00a0» sur la page derrière.',
  bookshelf_coversync_title: 'Couvertures',
  bookshelf_coversync_off:
    'Les couvertures ne sont pas synchronisées. Activez-le pour les avoir aussi sur vos autres appareils.',
  bookshelf_coversync_off_here:
    'La synchronisation des couvertures est désactivée sur cet appareil. Les couvertures en ligne y restent.',
  bookshelf_coversync_deleted:
    'Les couvertures en ligne ont été supprimées. La synchronisation des couvertures est désactivée.',
  bookshelf_coversync_unconfirmed:
    "La synchronisation des couvertures est désactivée, mais il n'a pas été possible de confirmer que les couvertures en ligne ont été supprimées.",
  bookshelf_coversync_not_possible:
    "Seuls les 40 premiers comptes peuvent synchroniser les couvertures, et le vôtre n'en fait pas partie.",
  bookshelf_coversync_switch_on: 'Synchroniser aussi les couvertures…',
  bookshelf_coversync_ask_title: 'Synchroniser aussi les couvertures\u00a0?',
  bookshelf_coversync_ask_deleted:
    "Les couvertures en ligne ont été supprimées sur l'un de vos appareils.",
  bookshelf_coversync_ask_body:
    "Toutes les couvertures de cet appareil sont envoyées, vos propres photos aussi. Une photo venue d'une sauvegarde peut contenir le moment et le lieu de la prise de vue\u00a0; choisir ou rogner une image de cet appareil les efface. Elles restent chez Cloudflare à côté de vos livres jusqu'à ce que vous les supprimiez ici ou que vous supprimiez le compte, même quand vous retirez la couverture d'un livre.",
  bookshelf_coversync_ask_size: 'À envoyer\u00a0: environ {}\u00a0Mo.',
  bookshelf_coversync_ask_day:
    'De lui-même, cet appareil transfère au plus 10\u00a0Mo de couvertures par jour.',
  bookshelf_coversync_ask_yes: 'Synchroniser les couvertures',
  bookshelf_coversync_counts: 'Couvertures ici\u00a0: {}. En ligne\u00a0: {}.',
  bookshelf_coversync_room: 'Place utilisée en ligne\u00a0: {} sur {}\u00a0Mo',
  bookshelf_coversync_switching: 'Activation…',
  bookshelf_coversync_on: 'La synchronisation des couvertures est activée.',
  bookshelf_coversync_running: 'Synchronisation des couvertures…',
  bookshelf_coversync_deleting: 'Suppression des couvertures en ligne…',
  bookshelf_coversync_left: 'Encore à transférer\u00a0: {} (environ {}\u00a0Mo)',
  bookshelf_coversync_get_all: 'Transférer toutes les couvertures maintenant (environ {}\u00a0Mo)',
  bookshelf_coversync_stop_all: 'Arrêter le transfert des couvertures',
  bookshelf_coversync_all_done: 'Toutes les couvertures sont synchronisées.',
  bookshelf_coversync_stop: 'Ne plus synchroniser les couvertures',
  bookshelf_coversync_delete: 'Supprimer les couvertures en ligne…',
  bookshelf_coversync_delete_title: 'Supprimer les couvertures en ligne\u00a0?',
  bookshelf_coversync_delete_body:
    'Les couvertures en ligne sont supprimées. Chaque appareil garde les siennes, et la synchronisation des couvertures est désactivée sur tous.',
  bookshelf_coversync_delete_yes: 'Supprimer',
  bookshelf_coversync_delete_done: 'Les couvertures en ligne ont été supprimées.',
  bookshelf_coversync_today_server:
    "Assez pour aujourd'hui. Les couvertures reprennent après le {}.",
  bookshelf_coversync_today_device:
    "De lui-même, cet appareil transfère au plus 10\u00a0Mo de couvertures par jour. La suite vient après le {}\u00a0; «\u00a0Transférer toutes les couvertures maintenant\u00a0» n'attend pas.",
  bookshelf_coversync_space:
    "Il n'y a pas assez de place sur cet appareil. Libérez de la place, puis appuyez sur «\u00a0Transférer toutes les couvertures maintenant\u00a0».",
  bookshelf_coversync_full:
    "Il n'y a plus de place en ligne. Supprimer les couvertures en ligne et les renvoyer libère aussi la place des livres qui ne sont plus là.",
  bookshelf_coversync_offline:
    'Vous êtes hors ligne. Les couvertures reprennent à votre retour en ligne.',
  bookshelf_coversync_elsewhere:
    'Un autre onglet ou une autre fenêtre synchronise les couvertures.',
  bookshelf_coversync_unavailable:
    'Le serveur est injoignable pour le moment. Les couvertures reprennent plus tard.',
  bookshelf_coversync_busy:
    'Vos autres appareils synchronisent aussi des couvertures. Réessayez dans un instant.',
  bookshelf_coversync_failed:
    'Un problème est survenu avec les couvertures. Réessayez\u00a0; si cela se reproduit, rechargez la page.',
  bookshelf_coversync_differ: 'Livres dont la couverture ici diffère de celle en ligne\u00a0: {}',
  bookshelf_coversync_kept: 'Livres aux couvertures différentes, laissées telles quelles\u00a0: {}',
  bookshelf_coversync_compare: 'Comparer',
  bookshelf_coversync_compare_title: 'Comparer les couvertures',
  bookshelf_coversync_compare_how:
    'Choisissez la couverture de chaque livre. Rien ne change avant que vous enregistriez vos choix.',
  bookshelf_coversync_all_online: 'Sélectionner celles en ligne pour tous',
  bookshelf_coversync_all_mine: 'Sélectionner celles de cet appareil pour tous',
  bookshelf_coversync_all_left: 'Sélectionner «\u00a0La laisser telle quelle\u00a0» pour tous',
  bookshelf_coversync_here: 'Ici',
  bookshelf_coversync_online: 'En ligne',
  bookshelf_coversync_alt_here: 'Couverture ici\u00a0: {}',
  bookshelf_coversync_alt_online: 'Couverture en ligne\u00a0: {}',
  bookshelf_coversync_pick_mine: "Prendre celle d'ici",
  bookshelf_coversync_pick_online: 'Prendre celle en ligne',
  bookshelf_coversync_pick_left: 'La laisser telle quelle',
  bookshelf_coversync_apply: 'Enregistrer mes choix\u00a0: {}',
  bookshelf_coversync_no_picture: "Impossible d'afficher cette image.",
  bookshelf_coversync_loading: 'Chargement des images…',
  bookshelf_coversync_not_loaded: 'Impossible de charger les images.',
  bookshelf_coversync_changed:
    'Quelque chose a changé entre-temps, et aucune réponse n’a été donnée. Regardez à nouveau.',
  bookshelf_coversync_counted:
    'Quelque chose a changé entre-temps\u00a0: {} réponses sur {} ont compté. Regardez à nouveau les autres.',
  bookshelf_coversync_size_failed: 'Impossible de calculer ce qui serait envoyé.',
  bookshelf_coversync_counts_here: 'Couvertures ici\u00a0: {}.',
  bookshelf_coversync_selected: 'Sélectionné pour {} livres\u00a0: {}',
  bookshelf_coversync_previous: 'Livres précédents',
  bookshelf_coversync_next: 'Livres suivants',
  bookshelf_coversync_range: '{} à {} sur {}',
  bookshelf_coversync_saving: 'Enregistrement de vos choix…',
  bookshelf_coversync_counting: 'Calcul de ce qui serait envoyé…',
  bookshelf_coversync_selected_one: 'Sélectionné pour 1 livre\u00a0: {}',
  bookshelf_coversync_unseen_one: 'Parmi eux, 1 livre que vous n’avez pas regardé.',
  bookshelf_coversync_unseen: 'Parmi eux, {} livres que vous n’avez pas regardés.',
  bookshelf_coversync_dropped_one: '1 de vos choix ne convient plus et a été retiré.',
  bookshelf_coversync_dropped: '{} de vos choix ne conviennent plus et ont été retirés.',
  bookshelf_coversync_book_of: '{}, {} sur {}',
  bookshelf_coversync_answered: 'Votre choix est enregistré.',
  bookshelf_coversync_exceptions: "Livres dont la couverture n'est pas synchronisée\u00a0: {}",
  bookshelf_coversync_show: 'Afficher les livres',
  bookshelf_coversync_hide: 'Masquer les livres',
  bookshelf_coversync_why_too_big: "L'image dépasse 1\u00a0Mo.",
  bookshelf_coversync_why_unsupported: "Ce navigateur ne peut pas lire l'image.",
  bookshelf_coversync_why_removed: 'Vous avez retiré la couverture ici.',
  bookshelf_coversync_why_unusable: 'La couverture en ligne ne peut pas être affichée ici.',
  bookshelf_coversync_why_full: "Il n'y a plus de place en ligne.",
  bookshelf_coversync_missing:
    "Livres sans couverture sur cet appareil\u00a0: {}. L'application peut les chercher en ligne.",
};
