// Spanish for the texts that exist only in Bookshelf (`bookshelf_*` in en.ts); the others come from
// Openreads (languages/es-ES.json). Loaded with that file. Same words as Openreads' translation:
// portada, etiqueta, calificación, lectura, copia de seguridad; informal "tú". `{}` stand in the same
// order as in English. Written for Spain, kept understandable in Latin America.
import type { BookshelfTexts } from './en';

export const bookshelfEs: BookshelfTexts = {
  bookshelf_language_load_failed:
    'No se ha podido cargar el idioma. Comprueba tu conexión, recarga la página e inténtalo de nuevo.',
  bookshelf_scanner_torch_on: 'Encender linterna',
  bookshelf_scanner_torch_off: 'Apagar linterna',
  bookshelf_scanner_close: 'Cerrar escáner',
  bookshelf_scanner_manual_label: 'O escribe el ISBN',
  bookshelf_scanner_invalid_isbn:
    'Introduce un ISBN válido de 13 dígitos que empiece por 978 o 979',
  bookshelf_scanner_use: 'Usar',
  bookshelf_scanner_scanning: 'Escaneando…',
  bookshelf_scanner_scanned: 'ISBN escaneado: {}',
  bookshelf_scanner_hint:
    '¿Aún no lo lee? Mantén quieto el código de barras dentro del recuadro, enciende la linterna si tienes o escribe el ISBN abajo.',
  bookshelf_scanner_preview: 'Vista previa de la cámara',
  bookshelf_scanner_permission_denied:
    'Se ha denegado el permiso de la cámara. Permite que este sitio acceda a la cámara en la configuración del navegador o escribe el ISBN abajo.',
  bookshelf_scanner_no_camera:
    'No se ha encontrado ninguna cámara utilizable en este dispositivo. Escribe el ISBN abajo.',
  bookshelf_scanner_unsupported:
    'La cámara no está disponible aquí (requiere HTTPS). Escribe el ISBN abajo.',
  bookshelf_scanner_failed: 'No se ha podido iniciar la cámara. Escribe el ISBN abajo.',
  bookshelf_scanner_decoder_failed:
    'No se ha podido cargar el lector de códigos de barras. Comprueba tu conexión y recarga la página, o escribe el ISBN abajo.',
  bookshelf_scanner_capture_failed:
    'En este dispositivo, el lector de códigos de barras no puede leer la imagen de la cámara. Escribe el ISBN abajo.',
  bookshelf_filtered_empty: 'Ningún libro coincide con los filtros actuales.',
  bookshelf_clear_filters: 'Quitar filtros',
  bookshelf_unsaved_changes_title: '¿Descartar los cambios?',
  bookshelf_unsaved_changes_body: 'Tus cambios no están guardados y se perderán.',
  bookshelf_unsaved_discard: 'Descartar',
  bookshelf_unsaved_keep: 'Seguir editando',
  // The book form that was open when the app was closed.
  bookshelf_unfinished_form: 'No terminaste de introducir un libro',
  bookshelf_unfinished_not_saved: 'Aún sin guardar: {}',
  bookshelf_unfinished_continue: 'Continuar',
  bookshelf_unfinished_discard: 'Descartar',
  bookshelf_unfinished_discarded: 'Libro sin guardar descartado',
  bookshelf_unfinished_deleted:
    'Este libro se ha eliminado. Si guardas, se añade como libro nuevo.',
  bookshelf_remove_cover: 'Quitar portada',
  bookshelf_not_found: 'Este libro no existe (puede que se haya eliminado).',
  bookshelf_go_home: 'Volver a tus libros',
  bookshelf_aria_sort_direction: 'Sentido del orden',
  bookshelf_aria_clear_field: 'Borrar campo',
  bookshelf_aria_remove_tag: 'Quitar etiqueta {}',
  bookshelf_aria_favourite: 'Favorito',
  bookshelf_db_opening: 'Abriendo tu biblioteca',
  bookshelf_db_in_use_title: 'Bookshelf está abierto en otra pestaña',
  bookshelf_db_in_use_body: 'Cierra esa pestaña y vuelve a intentarlo aquí.',
  bookshelf_db_private:
    'Bookshelf no puede guardar tu biblioteca en esta ventana del navegador (¿navegación privada?). Ábrelo en una ventana normal.',
  bookshelf_db_unavailable: 'El almacenamiento local no está disponible en este navegador: {}',
  bookshelf_db_failed: 'No se ha podido abrir tu biblioteca: {}',
  bookshelf_app_name: 'Bookshelf',
  bookshelf_welcome_title: 'Te damos la bienvenida a Bookshelf',
  bookshelf_welcome_intro: 'Bookshelf te ayudará a llevar el control de tus libros.',
  bookshelf_welcome_storage:
    'Tus libros se guardan solo en este navegador, en este dispositivo, así que haz una copia de seguridad de vez en cuando.',
  bookshelf_trash: 'Papelera',
  bookshelf_more_actions: 'Más acciones',
  bookshelf_main_navigation: 'Navegación principal',
  bookshelf_screen_pending: 'Esta pantalla aún no está disponible.',
  bookshelf_page_not_found: 'Esta página no existe.',
  bookshelf_back: 'Atrás',
  bookshelf_close: 'Cerrar',
  bookshelf_shortcuts_title: 'Atajos de teclado',
  bookshelf_book_count: 'Libros: {}',
  bookshelf_selected_count: 'Seleccionados: {}',
  bookshelf_selected_hidden: '(no visibles: {})',
  bookshelf_clear_selection: 'Anular selección',
  bookshelf_select: 'Seleccionar',
  bookshelf_select_book: 'Seleccionar {}',
  bookshelf_aria_book_list: 'Libros de esta lista',
  bookshelf_sort_ascending: 'Ascendente',
  bookshelf_sort_descending: 'Descendente',
  bookshelf_filters_active: 'Hay filtros activos',
  bookshelf_bulk_hidden_note:
    'También se aplica a los libros seleccionados que no se ven con la lista y los filtros actuales: {}.',
  bookshelf_publisher_cannot_be_empty: 'La editorial no puede estar vacía',
  bookshelf_shortcut_help: 'Mostrar atajos de teclado',
  bookshelf_show_full_text: 'Mostrar todo el texto',
  bookshelf_loading: 'Cargando…',
  bookshelf_screen_load_failed:
    'No se ha podido cargar esta página. Comprueba tu conexión e inténtalo de nuevo.',
  bookshelf_screen_crashed: 'Algo ha salido mal en esta página.',
  bookshelf_loading_book: 'Cargando el libro',
  bookshelf_action_failed: 'No se ha podido guardar el cambio. Inténtalo de nuevo.',
  bookshelf_load_failed: 'No se ha podido cargar este libro.',
  bookshelf_no_books_found: 'No se han encontrado libros.',
  bookshelf_search_results: 'Resultados de la búsqueda',
  bookshelf_loading_deleted_books: 'Cargando libros eliminados',
  bookshelf_deleted_books_load_failed: 'No se han podido cargar los libros eliminados.',
  bookshelf_loading_books: 'Cargando libros',
  bookshelf_books_load_failed: 'No se han podido cargar estos libros.',
  bookshelf_save_failed:
    'No se ha podido guardar el libro. Tus cambios siguen aquí; inténtalo de nuevo.',
  bookshelf_saving: 'Guardando',
  bookshelf_conflict_title: 'Este libro ha cambiado mientras tanto',
  bookshelf_conflict_body:
    'El libro guardado ha cambiado desde que lo abriste. Sobrescríbelo con tus cambios o recárgalo y descártalos.',
  bookshelf_conflict_reload: 'Recargar libro',
  bookshelf_conflict_overwrite: 'Sobrescribir',
  bookshelf_missing_title: 'Este libro ya no existe',
  bookshelf_missing_body:
    'Se ha eliminado mientras lo editabas. Tus cambios siguen en esta página, así que puedes copiar lo que necesites.',
  bookshelf_status_label: 'Estado',
  bookshelf_rating_of_five: '{} de 5',
  bookshelf_rating_none: 'Sin valorar',
  bookshelf_reading_heading: 'Lectura {}',
  bookshelf_remove_reading: 'Quitar lectura {}',
  bookshelf_clear_named: 'Borrar: {}',
  bookshelf_clear_reading_time: 'Borrar tiempo de lectura personalizado',
  bookshelf_add_tag: 'Añadir etiqueta',
  bookshelf_tags_selected: 'Etiquetas seleccionadas',
  bookshelf_change_cover: 'Cambiar portada',
  bookshelf_cover_preparing: 'Preparando la portada',
  bookshelf_cover_unreadable: 'Este archivo no se puede usar como portada. Elige una imagen.',
  bookshelf_cover_preview: 'Vista previa de la portada',
  bookshelf_cover_section: 'Portada',
  bookshelf_ol_search_label: 'Buscar en Open Library',
  bookshelf_ol_results_for: 'Resultados de {}',
  bookshelf_ol_search_instead: 'Buscar {} en su lugar',
  bookshelf_ol_did_you_mean: '¿Querías decir {}?',
  bookshelf_ol_suggestions: 'Sugerencias: {}',
  bookshelf_ol_suggestions_label: 'Sugerencias',
  bookshelf_ol_search_type: 'Buscar por',
  bookshelf_ol_searching: 'Buscando en Open Library',
  bookshelf_ol_load_more: 'Cargar más',
  bookshelf_ol_loading_more: 'Cargando más resultados',
  bookshelf_ol_offline: 'Estás sin conexión. Open Library necesita conexión a internet.',
  bookshelf_ol_unreachable:
    'No se ha podido conectar con Open Library. Comprueba tu conexión a internet e inténtalo de nuevo.',
  bookshelf_ol_busy: 'Open Library está saturada ahora mismo. Inténtalo más tarde.',
  bookshelf_ol_error: 'Open Library no ha respondido como se esperaba. Inténtalo de nuevo.',
  bookshelf_cover_options: 'Opciones de portada',
  bookshelf_cover_downloading: 'Descargando la portada',
  bookshelf_cover_load_failed: 'No se ha podido leer la portada actual.',
  bookshelf_crop_loading: 'Cargando la imagen',
  bookshelf_crop_rotate_left: 'Girar a la izquierda',
  bookshelf_crop_rotate_right: 'Girar a la derecha',
  bookshelf_crop_shape: 'Forma del recorte',
  bookshelf_crop_free: 'Libre',
  bookshelf_crop_original: 'Original',
  bookshelf_crop_ratio_1_1: '1:1',
  bookshelf_crop_ratio_2_3: '2:3',
  bookshelf_crop_ratio_3_4: '3:4',
  bookshelf_crop_apply: 'Aplicar',
  bookshelf_crop_area: 'Área de recorte. Las flechas la mueven; con Mayús se mueve más.',
  bookshelf_crop_handle_nw: 'Redimensionar desde la esquina superior izquierda',
  bookshelf_crop_handle_n: 'Redimensionar desde el borde superior',
  bookshelf_crop_handle_ne: 'Redimensionar desde la esquina superior derecha',
  bookshelf_crop_handle_e: 'Redimensionar desde el borde derecho',
  bookshelf_crop_handle_se: 'Redimensionar desde la esquina inferior derecha',
  bookshelf_crop_handle_s: 'Redimensionar desde el borde inferior',
  bookshelf_crop_handle_sw: 'Redimensionar desde la esquina inferior izquierda',
  bookshelf_crop_handle_w: 'Redimensionar desde el borde izquierdo',
  bookshelf_editions_list: 'Ediciones',
  bookshelf_editions_loading: 'Cargando ediciones',
  bookshelf_editions_untitled: 'Edición sin título',
  bookshelf_editions_count: 'Ediciones mostradas: {}',
  bookshelf_editions_count_of: 'Ediciones mostradas: {} de {}',
  bookshelf_editions_empty: 'Open Library no tiene ninguna edición de este libro.',
  bookshelf_editions_no_covers: 'Ninguna edición de este libro tiene portada.',
  bookshelf_editions_no_covers_yet: 'Ninguna de las ediciones cargadas hasta ahora tiene portada.',
  bookshelf_editions_not_found: 'Open Library no conoce este libro.',
  bookshelf_form_cover_failed:
    'No se ha podido descargar la portada. Aún puedes añadir una manualmente.',
  bookshelf_cover_editions: 'Portadas de otras ediciones',
  bookshelf_cover_editions_no_id:
    'Para buscar otras ediciones, introduce antes un ISBN o un ID de Open Library para este libro.',
  bookshelf_cover_editions_finding: 'Buscando el libro',
  // Search online for the cover (P11-2)
  bookshelf_cover_search_notice_title: 'Antes de buscar',
  bookshelf_cover_search_notice_sent:
    'Para encontrar portadas, Bookshelf envía el ISBN del libro y su título y autor, o las palabras que escribas, a:',
  bookshelf_cover_search_notice_web:
    'Un buscador web (DuckDuckGo, Google o Bing) recibe tus palabras solo cuando pulsas su botón.',
  bookshelf_cover_search_notice_ip:
    'Como cualquier sitio web, también pueden ver tu dirección de internet (dirección IP).',
  bookshelf_cover_search_field: 'Título, autor o ISBN',
  bookshelf_cover_search_searching: 'Buscando portadas',
  bookshelf_cover_search_count: 'Portadas encontradas: {}',
  bookshelf_cover_search_results: 'Resultados de la búsqueda',
  bookshelf_cover_search_more: 'Mostrar más portadas',
  bookshelf_cover_search_same_isbn: 'Mismo ISBN',
  bookshelf_cover_search_some_failed: 'Sin respuesta de: {}.',
  bookshelf_cover_search_failed:
    'La búsqueda no ha funcionado. Comprueba tu conexión a internet e inténtalo de nuevo.',
  bookshelf_cover_search_offline:
    'Estás sin conexión. Para buscar se necesita internet. Aun así puedes pegar una imagen.',
  bookshelf_cover_search_none:
    'No se han encontrado portadas. Prueba con otras palabras o busca en la web más abajo.',
  bookshelf_cover_search_words_needed: 'Escribe un título, un autor o un ISBN y pulsa «{}».',
  bookshelf_cover_search_web_title: '¿No la encuentras? Busca en la web',
  bookshelf_cover_search_web_how:
    'Busca imágenes en una pestaña nueva. Copia la imagen que quieras (la imagen, no su dirección), vuelve aquí y pulsa «{}».',
  bookshelf_cover_search_engine: 'Buscador',
  bookshelf_cover_search_web_open: 'Buscar con {}',
  bookshelf_cover_search_new_tab: 'se abre en una pestaña nueva',
  bookshelf_cover_search_paste: 'Pegar portada',
  bookshelf_cover_search_drop_hint:
    'También puedes pegar con el teclado o arrastrar aquí una imagen.',
  bookshelf_cover_search_paste_empty:
    'No hay ninguna imagen que pegar. Copia primero una imagen y pulsa «{}».',
  bookshelf_cover_search_paste_refused:
    'El navegador no ha dejado a Bookshelf ver lo que has copiado. Pulsa «{}» otra vez y permítelo.',
  bookshelf_cover_search_paste_unsupported:
    'Este navegador no puede pegar con este botón. Guarda la imagen en tu dispositivo y elige «{}» en las opciones de portada. En un ordenador puedes pulsar Ctrl+V aquí.',
  bookshelf_cover_search_paste_address:
    'Has copiado una dirección web y ese sitio no deja que Bookshelf tome la imagen. Copia la imagen, no su dirección.',
  bookshelf_cover_search_unusable: 'Esta imagen no se puede usar como portada. Elige otra.',
  bookshelf_cover_search_download_failed:
    'No se ha podido descargar la portada. Comprueba tu conexión a internet e inténtalo de nuevo.',
  bookshelf_share_cover_title: '¿De qué libro es esta portada?',
  bookshelf_share_cover_picture: 'Imagen compartida',
  bookshelf_share_cover_open_form: 'El formulario que tienes abierto',
  bookshelf_share_cover_unfinished: 'El libro que no terminaste de introducir',
  bookshelf_share_cover_no_title: 'Aún sin título',
  bookshelf_share_cover_missing: 'Libros sin portada',
  bookshelf_share_cover_more: 'Mostrar más libros',
  bookshelf_share_cover_has_one: 'Ya tiene portada',
  bookshelf_share_cover_new: 'Un libro nuevo',
  bookshelf_share_cover_gone: 'Esta imagen ya no está aquí. Compártela otra vez con Bookshelf.',
  bookshelf_share_cover_too_big:
    'Esta imagen es demasiado grande para una portada: el máximo son {} MB. Comparte una más pequeña.',
  bookshelf_share_cover_not_stored:
    'Bookshelf no ha podido guardar esta imagen. Puede que tu dispositivo esté lleno. Libera algo de espacio y compártela otra vez.',
  bookshelf_share_cover_missed:
    'Bookshelf aún no estaba listo y lo que has compartido no ha llegado. Compártelo otra vez.',
  bookshelf_share_cover_elsewhere_title: 'Continúa en la otra ventana',
  bookshelf_share_cover_elsewhere:
    'Bookshelf ya está abierto en otra ventana o pestaña. Tu imagen está allí: elige el libro al que pertenece. Puedes cerrar esta página.',
  bookshelf_stats_loading: 'Cargando estadísticas',
  bookshelf_stats_updating: 'Actualizando estadísticas…',
  bookshelf_stats_retry: 'Volver a cargar las estadísticas',
  bookshelf_stats_error: 'No se han podido cargar las estadísticas.',
  bookshelf_stats_no_dated_readings: 'No hay lecturas terminadas en este año.',
  bookshelf_stats_all_explanation:
    'Solo cuentan los libros que ahora están en «Terminado». «Todo» cuenta cada lectura con fecha de finalización y suma una por cada libro sin lecturas. Las lecturas sin terminar no suman nada a estos totales.',
  bookshelf_stats_select_year: 'Año',
  bookshelf_stats_invalid_year:
    'Las estadísticas de ese año no están disponibles. Se muestran todos los años.',
  bookshelf_stats_chart_data_show: 'Mostrar tabla de datos mensuales',
  bookshelf_stats_chart_data_hide: 'Ocultar tabla de datos mensuales',
  bookshelf_stats_chart_month: 'Mes',
  bookshelf_stats_chart_format: 'Formato',
  bookshelf_stats_chart_total: 'Total',
  bookshelf_month_january: 'Enero',
  bookshelf_month_february: 'Febrero',
  bookshelf_month_march: 'Marzo',
  bookshelf_month_april: 'Abril',
  bookshelf_month_may: 'Mayo',
  bookshelf_month_june: 'Junio',
  bookshelf_month_july: 'Julio',
  bookshelf_month_august: 'Agosto',
  bookshelf_month_september: 'Septiembre',
  bookshelf_month_october: 'Octubre',
  bookshelf_month_november: 'Noviembre',
  bookshelf_month_december: 'Diciembre',
  bookshelf_stats_chart_inspect:
    '{}: libros en papel {}, libros electrónicos {}, audiolibros {}, total {}.',
  bookshelf_stats_chart_pages_empty:
    'Los totales mensuales de páginas son cero en todos los formatos. Los libros sin número de páginas no suman páginas.',
  bookshelf_stats_chart_empty: 'No hay lecturas terminadas en estos meses.',
  bookshelf_stats_chart_accessible_summary:
    '{}: gráfico mensual. Usa las flechas para recorrer los meses o abre la tabla de datos para ver todos los valores.',
  bookshelf_stats_chart_books_explanation:
    'Cada lectura terminada cuenta una vez en el mes en que se terminó, agrupada por formato del libro. Las relecturas cuentan aparte.',
  bookshelf_stats_chart_pages_explanation:
    'En cada lectura se usa el número de páginas actual del libro. Los totales positivos de cada formato se apilan por encima de cero y los negativos, por debajo.',
  bookshelf_stats_status_explanation:
    'El recuento por estado refleja el estado actual de cada libro, no su historial.',
  bookshelf_goal_set: 'Fijar objetivo',
  bookshelf_goal_edit: 'Editar objetivo',
  bookshelf_goal_increase_books: 'Aumentar el objetivo de libros',
  bookshelf_goal_decrease_books: 'Reducir el objetivo de libros',
  bookshelf_goal_increase_pages: 'Aumentar el objetivo de páginas',
  bookshelf_goal_decrease_pages: 'Reducir el objetivo de páginas',
  bookshelf_goal_valid_range: 'Introduce un número entero entre 0 y 999999.',
  bookshelf_goal_save_failed:
    'No se ha podido guardar el objetivo. Tus cambios siguen aquí; inténtalo de nuevo.',
  bookshelf_goal_restored_conflict:
    'La biblioteca ha cambiado mientras editabas este objetivo. Recarga los objetivos actuales antes de volver a intentarlo.',
  bookshelf_goal_progress: '{} de {}',
  bookshelf_goal_percentage: '{}%',
  bookshelf_goal_on_schedule: 'Al día',
  bookshelf_goal_ahead: '{} de adelanto (previsto hasta hoy: {})',
  bookshelf_goal_behind: '{} de retraso (previsto hasta hoy: {})',
  bookshelf_compare_with: 'Comparar con',
  bookshelf_compare_none: 'Ningún otro año',
  bookshelf_compare_title: '{} frente a {}',
  bookshelf_compare_difference: 'Diferencia',
  bookshelf_compare_so_far: 'Libros terminados hasta este día del año',
  bookshelf_goal_attained: 'Objetivo cumplido',
  bookshelf_summary_filtered_count: 'Lecturas coincidentes: {}',
  bookshelf_summary_shown_count: 'Casillas del póster: {} (lecturas coincidentes: {})',
  bookshelf_summary_tile_limit:
    'El póster muestra como máximo 52 lecturas coincidentes. Los totales incluyen el año entero.',
  bookshelf_summary_cover_filter_help:
    'Incluye los libros que constan con portada. Si no se puede leer el archivo de una portada, se muestra el título.',
  bookshelf_summary_download_png: 'Descargar PNG',
  bookshelf_summary_prepare_image: 'Preparar imagen',
  bookshelf_summary_preparing: 'Preparando la imagen del póster',
  bookshelf_summary_image_ready: 'La imagen del póster está lista',
  bookshelf_summary_export_failed: 'No se ha podido preparar el póster. Inténtalo de nuevo.',
  bookshelf_summary_share_failed:
    'No se ha podido compartir. Inténtalo de nuevo o descarga el PNG.',
  bookshelf_summary_sort_ascending: 'Primero lo más antiguo o bajo',
  bookshelf_summary_sort_descending: 'Primero lo más reciente o alto',
  bookshelf_summary_no_matching_covers: 'Ningún libro con portada coincide con estas opciones.',
  bookshelf_summary_reset_filters: 'Restablecer opciones',
  bookshelf_summary_preview: 'Vista previa del póster del año',
  bookshelf_summary_year_unavailable:
    'Este año no está disponible. Vuelve a las estadísticas para elegir uno.',
  bookshelf_summary_no_matches: 'Ninguna lectura terminada coincide con estas opciones.',
  bookshelf_summary_sort_direction: 'Sentido del orden',
  bookshelf_summary_image_theme: 'Tema del póster',
  bookshelf_summary_brand: 'Bookshelf',
  bookshelf_licence_name: 'GNU General Public License v2.0',
  bookshelf_third_party_licences: 'Licencias de terceros',
  bookshelf_licences_load_failed: 'No se han podido cargar las licencias.',
  bookshelf_licences_notice: 'Aviso',
  bookshelf_based_on_openreads: 'Basado en Openreads',
  bookshelf_openreads_repository: 'Código fuente de Openreads',
  bookshelf_openreads_sponsor: 'Apoyar al autor de Openreads',
  bookshelf_move_up: 'Subir {}',
  bookshelf_move_down: 'Bajar {}',
  bookshelf_drag_to_reorder: 'Arrastra para reordenar {}',
  bookshelf_moved_to_position: '{}: ahora en la posición {} de {}',
  bookshelf_default_tag_added: 'Etiqueta {} añadida',
  bookshelf_default_tag_removed: 'Etiqueta {} quitada',
  bookshelf_default_color: 'Color predeterminado',
  bookshelf_color_red: 'Rojo',
  bookshelf_color_pink: 'Rosa',
  bookshelf_color_purple: 'Morado',
  bookshelf_color_deep_purple: 'Morado oscuro',
  bookshelf_color_indigo: 'Índigo',
  bookshelf_color_blue: 'Azul',
  bookshelf_color_light_blue: 'Azul claro',
  bookshelf_color_cyan: 'Cian',
  bookshelf_color_teal: 'Verde azulado',
  bookshelf_color_green: 'Verde',
  bookshelf_color_light_green: 'Verde claro',
  bookshelf_color_lime: 'Lima',
  bookshelf_color_yellow: 'Amarillo',
  bookshelf_color_amber: 'Ámbar',
  bookshelf_color_orange: 'Naranja',
  bookshelf_color_deep_orange: 'Naranja oscuro',
  bookshelf_color_brown: 'Marrón',
  bookshelf_color_blue_grey: 'Gris azulado',
  bookshelf_color_grey: 'Gris',
  bookshelf_hex_color: 'Código de color',
  bookshelf_invalid_hex_color: 'Introduce un código de color como #6750A4.',
  bookshelf_font_loading: 'Cargando tipo de letra…',
  bookshelf_font_not_offline: 'Este tipo de letra aún no está disponible sin conexión.',
  bookshelf_font_load_failed: 'No se ha podido cargar este tipo de letra.',
  bookshelf_storage_title: 'Almacenamiento',
  bookshelf_storage_granted:
    'Tu navegador ha aceptado no borrar tu biblioteca por su cuenta. Aun así, guarda una copia de seguridad.',
  bookshelf_storage_denied:
    'Tu navegador puede borrar tu biblioteca para liberar espacio. Haz copias de seguridad con frecuencia.',
  bookshelf_storage_unsupported:
    'Este navegador no garantiza que vaya a conservar tu biblioteca. Haz copias de seguridad con frecuencia.',
  bookshelf_creating_backup: 'Creando la copia de seguridad…',
  bookshelf_exporting_csv: 'Creando el archivo CSV…',
  bookshelf_restoring: 'Restaurando. No cierres esta página.',
  bookshelf_merging: 'Combinando. No cierres esta página.',
  bookshelf_merged: 'Copia de seguridad combinada',
  bookshelf_merge_failed:
    'No se ha podido combinar. La página de copias de seguridad explica por qué.',
  bookshelf_reading_file: 'Leyendo el archivo…',
  bookshelf_importing: 'Importando. No cierres esta página.',
  bookshelf_backup_created:
    'Archivo de copia de seguridad creado. Después de guardarlo o compartirlo, comprueba que esté ahí.',
  bookshelf_csv_created:
    'Archivo CSV creado. Después de guardarlo o compartirlo, comprueba que esté ahí.',
  bookshelf_download: 'Descargar',
  bookshelf_save_as: 'Guardar como…',
  bookshelf_save_safety_copy_as: 'Guardar copia previa como…',
  bookshelf_save_done: 'Guardado como {}.',
  bookshelf_save_downloaded:
    'La ventana para elegir el lugar no se ha abierto, así que el archivo ha ido a tus descargas.',
  bookshelf_save_as_failed:
    'No se ha podido guardar el archivo ahí. Inténtalo de nuevo o elige otro lugar.',
  bookshelf_save_hint:
    'Tu navegador guarda el archivo con sus descargas. Para elegir tú el lugar, activa en sus ajustes que pregunte dónde guardar cada archivo.',
  bookshelf_save_hint_share:
    'Tu navegador guarda el archivo con sus descargas. Para elegir tú el lugar, usa Compartir (en un iPhone o iPad: "Guardar en Archivos") o los ajustes de descargas del navegador.',
  bookshelf_create_again: 'Crear de nuevo',
  bookshelf_share_failed: 'Tu navegador no ha podido compartir este archivo. Guárdalo.',
  bookshelf_file_outdated: 'Tu biblioteca ha cambiado desde que se creó este archivo.',
  bookshelf_report_books: 'Libros: {}',
  bookshelf_report_covers: 'Portadas: {}',
  bookshelf_backup_missing_covers:
    'Portadas que no se han podido leer y no están en la copia de seguridad: {}',
  bookshelf_restore_confirm_file: '¿Restaurar «{}»? Libros que tienes ahora: {}.',
  bookshelf_restore_confirm_safety_copy:
    '¿Restaurar la copia previa del {}? Libros que tienes ahora: {}.',
  bookshelf_restore_replaces_copy:
    'Tu biblioteca actual reemplazará la copia previa del {}. Si aún necesitas esa copia, guárdala antes.',
  bookshelf_restore_without_copy: 'Restaurar sin copia',
  bookshelf_restore_without_copy_warning: 'No podrás recuperar tu biblioteca actual.',
  bookshelf_safety_copy: 'Copia previa',
  bookshelf_safety_copy_description:
    'Tu biblioteca tal como estaba antes de la última restauración o combinación, guardada el {}. Solo se conserva en este navegador.',
  bookshelf_download_safety_copy: 'Descargar copia previa',
  bookshelf_restore_safety_copy: 'Restaurar copia previa',
  bookshelf_restore_missing_covers: 'Portadas que faltan en el archivo: {}',
  bookshelf_restore_regenerated_ids: 'Libros con un nuevo ID interno: {}',
  bookshelf_restore_goals_restored:
    'Objetivos de lectura: restaurados desde la copia de seguridad.',
  bookshelf_restore_goals_cleared:
    'Objetivos de lectura: borrados, porque la copia de seguridad no tiene ninguno.',
  bookshelf_restore_goals_kept: 'Objetivos de lectura: sin cambios.',
  bookshelf_restore_settings_restored:
    'Configuración de la aplicación: restaurada desde la copia de seguridad.',
  bookshelf_restore_failed_title: 'La restauración ha fallado',
  bookshelf_restore_covers_lost_title: 'Restaurado, pero faltan algunas portadas',
  bookshelf_restore_covers_lost: 'Libros cuya portada no está en la copia de seguridad: {}',
  bookshelf_show_details: 'Mostrar detalles',
  bookshelf_restore_interrupted_completed:
    'La última restauración se interrumpió, pero ya había terminado. Tu biblioteca es la restaurada.',
  bookshelf_restore_interrupted_not_completed:
    'La última restauración se interrumpió y no llegó a terminar. Tu biblioteca no ha cambiado.',
  bookshelf_error_too_large:
    'Es demasiado grande para ser una copia de seguridad. Tu biblioteca no ha cambiado.',
  bookshelf_error_zip_failed:
    'No se ha podido comprimir o descomprimir la copia de seguridad. Tu biblioteca no ha cambiado.',
  bookshelf_error_file_unreadable:
    'No se ha podido leer el archivo. Vuelve a elegirlo. Tu biblioteca no ha cambiado.',
  bookshelf_error_version_unsupported:
    'Esta copia de seguridad es de la versión {} y no se puede restaurar. Tu biblioteca no ha cambiado.',
  bookshelf_error_books_missing:
    'Esta copia de seguridad no tiene lista de libros. Tu biblioteca no ha cambiado.',
  bookshelf_error_books_unreadable:
    'No se pueden leer los libros de esta copia de seguridad. Tu biblioteca no ha cambiado.',
  bookshelf_error_entries_unreadable:
    'Libros ilegibles en esta copia de seguridad: {}. No se ha restaurado nada y tu biblioteca no ha cambiado.',
  bookshelf_error_challenges_damaged:
    'Los objetivos de lectura de esta copia de seguridad están dañados. Tu biblioteca no ha cambiado.',
  bookshelf_error_separator_in_book:
    'Estos libros contienen «@@@@@», que una copia de seguridad no puede guardar: {}. Quita ese texto e inténtalo de nuevo.',
  bookshelf_error_v3_unsupported:
    'Este navegador no puede leer copias de seguridad de Openreads 1.x. Tu biblioteca no ha cambiado.',
  bookshelf_error_safety_copy_failed:
    'No se ha podido guardar una copia previa de tu biblioteca actual, así que no se ha restaurado nada.',
  bookshelf_error_storage_full:
    'No hay suficiente espacio de almacenamiento. Libera espacio e inténtalo de nuevo. Tu biblioteca no ha cambiado.',
  bookshelf_error_write_failed:
    'No se ha podido guardar la biblioteca restaurada. Tu biblioteca no ha cambiado.',
  bookshelf_error_result_unknown:
    'La aplicación ha perdido el contacto con su almacenamiento, así que puede que la restauración se haya completado o no. Recarga la página y revisa tu biblioteca.',
  bookshelf_error_generic:
    'Algo ha salido mal. Recarga la página y revisa tu biblioteca antes de volver a intentarlo.',
  bookshelf_entry_unreadable: 'Libro {}: no se ha podido leer.',
  bookshelf_entry_duplicate_id: 'Libro {}: tiene el mismo ID que otro libro.',
  bookshelf_csv_error_not_text:
    'Este archivo no es un archivo de texto en UTF-8. No se ha importado nada.',
  bookshelf_csv_error_empty: 'Este archivo no contiene libros. No se ha importado nada.',
  bookshelf_csv_error_short_row: 'La fila {} está incompleta. No se ha importado nada.',
  bookshelf_csv_error_unclosed_quote:
    'Las comillas abiertas en la fila {} no se cierran. No se ha importado nada.',
  bookshelf_csv_error_too_large:
    'Este archivo supera los {} MB y es demasiado grande para importarlo. No se ha importado nada.',
  bookshelf_csv_row_missing_column: 'Fila {}: falta la columna «{}».',
  bookshelf_csv_row_missing_value: 'Fila {}: no hay ningún valor en «{}».',
  bookshelf_csv_row_unreadable: 'Fila {}: no se ha podido leer.',
  bookshelf_csv_row_separator:
    'Fila {}: el texto contiene «@@@@@», que una copia de seguridad no puede guardar.',
  bookshelf_csv_row_titled: '{} Título: {}',
  bookshelf_import_summary: 'Resumen de la importación',
  bookshelf_import_found: 'Libros encontrados: {}',
  bookshelf_import_skipped_rows: 'Filas que no se pueden importar: {}',
  bookshelf_import_present: 'Libros que parecen estar ya en tu biblioteca: {}',
  bookshelf_import_skip_present: 'Omitir los libros que ya tienes',
  bookshelf_import_trashed: 'Marcados como eliminados en el archivo; van a la papelera: {}',
  bookshelf_import_shelf: 'Los libros de la estantería «{}» se importan como no terminados.',
  bookshelf_import_no_not_finished: 'No se ha elegido ninguna estantería de libros no terminados.',
  bookshelf_import_confirm: 'Importar',
  bookshelf_import_no_shelf: 'Ninguna de estas',
  bookshelf_import_added: 'Libros añadidos: {}',
  bookshelf_import_left_out: 'Libros omitidos porque ya están en la biblioteca: {}',
  bookshelf_covers_running: 'Descargando portadas…',
  bookshelf_covers_waiting: 'En espera por el límite de Open Library. Se reanudará en {}.',
  bookshelf_covers_waiting_online:
    'Estás sin conexión. La descarga continuará cuando vuelvas a conectarte.',
  bookshelf_covers_rate_limited: 'Detenido por el límite de Open Library. Inténtalo más tarde.',
  bookshelf_covers_finished: 'Descarga de portadas terminada.',
  bookshelf_covers_cancelled: 'Se ha cancelado la descarga.',
  bookshelf_covers_restored: 'Detenido porque se ha restaurado tu biblioteca.',
  bookshelf_covers_failed: 'No se han podido descargar las portadas. Inténtalo de nuevo.',
  bookshelf_covers_offline: 'Estás sin conexión. Conéctate a internet para descargar portadas.',
  bookshelf_covers_progress: 'Libros revisados: {} de {}',
  bookshelf_covers_found: 'Portadas descargadas: {}',
  bookshelf_covers_not_found: 'Portadas no encontradas: {}',
  bookshelf_covers_skipped: 'Omitidos: {}',
  bookshelf_covers_errors: 'Con errores: {}',
  bookshelf_covers_remaining: 'Pendientes: {}',
  bookshelf_covers_continue_now: 'Continuar ahora',
  bookshelf_covers_go_to_books: 'Ir a los libros',
  bookshelf_covers_shops: 'Preguntar también a Amazon, Penguin Random House y Casa del Libro',
  bookshelf_covers_shops_hint:
    'Para los libros sin portada en Open Library. Sus ISBN se envían a estas librerías, que también ven tu dirección IP.',
  bookshelf_covers_expected_time: 'Esto tardará al menos {}.',
  bookshelf_covers_nothing:
    'Ningún libro sin portada tiene un ISBN o una edición de Open Library con los que buscarla.',
  bookshelf_reminder_message: 'Haz una copia de seguridad de tus libros para no perderlos.',
  bookshelf_reminder_backup_now: 'Hacer copia ahora',
  bookshelf_reminder_later: 'Más tarde',
  bookshelf_reminder_setting: 'Recordarme hacer copias',
  bookshelf_diagnostics_title: 'Diagnóstico',
  bookshelf_diagnostics_tile: 'Comprueba que tus datos estén a salvo',
  bookshelf_diagnostics_intro:
    'Comprueba que tus datos estén a salvo. Si algo va mal, copia el informe y envíalo con tu consulta. Solo contiene información de la aplicación y cifras: ningún título ni otros detalles de tus libros.',
  bookshelf_diagnostics_app_heading: 'Esta aplicación',
  bookshelf_diagnostics_browser: 'Navegador',
  bookshelf_diagnostics_opened_as: 'Abierta como',
  bookshelf_diagnostics_installed: 'Aplicación instalada',
  bookshelf_diagnostics_tab: 'Pestaña del navegador',
  bookshelf_diagnostics_connection: 'Conexión',
  bookshelf_diagnostics_online: 'En línea',
  bookshelf_diagnostics_offline: 'Sin conexión',
  bookshelf_diagnostics_offline_use: 'Uso sin internet',
  bookshelf_diagnostics_offline_ready: 'Listo',
  bookshelf_diagnostics_offline_not_ready: 'Aún no está listo',
  bookshelf_diagnostics_storage_used: 'Espacio usado',
  bookshelf_diagnostics_storage_available: 'Espacio disponible',
  bookshelf_diagnostics_ask: 'Pedir al navegador que conserve mis datos',
  bookshelf_diagnostics_ask_refused:
    'El navegador no ha aceptado. Instalar la aplicación puede ayudar. Guarda una copia de seguridad.',
  bookshelf_diagnostics_library_heading: 'Tu biblioteca',
  bookshelf_diagnostics_books: 'Libros',
  bookshelf_diagnostics_covers_expected: 'Libros con portada',
  bookshelf_diagnostics_covers_missing: 'Imágenes de portada que faltan',
  bookshelf_diagnostics_goals: 'Objetivos de lectura',
  bookshelf_diagnostics_check_heading: 'Comprobación de la base de datos',
  bookshelf_diagnostics_check_about: 'Busca daños en el lugar donde se guardan tus libros.',
  bookshelf_diagnostics_check: 'Comprobar la base de datos',
  bookshelf_diagnostics_check_running: 'Comprobando la base de datos…',
  bookshelf_diagnostics_check_ok: 'Correcto. No se han encontrado problemas.',
  bookshelf_diagnostics_check_problems:
    'Se han encontrado problemas. Haz una copia de seguridad ahora.',
  bookshelf_diagnostics_check_failed:
    'No se ha podido hacer la comprobación. Recarga la página e inténtalo de nuevo.',
  bookshelf_diagnostics_report_heading: 'Informe',
  bookshelf_diagnostics_copy: 'Copiar informe',
  bookshelf_diagnostics_copied: 'Informe copiado.',
  bookshelf_diagnostics_copy_failed:
    'No se ha podido copiar el informe. Selecciona el texto de abajo y cópialo.',
  bookshelf_diagnostics_report_label: 'Texto del informe',
  bookshelf_diagnostics_checking: 'Comprobando…',
  bookshelf_diagnostics_unavailable: 'No disponible',
  // Reading progress: the page or percentage reached, and the day the book will probably be finished.
  bookshelf_progress_title: 'Progreso de lectura',
  bookshelf_progress_add: 'Añadir progreso',
  bookshelf_progress_update: 'Actualizar progreso',
  bookshelf_progress_page: 'Página {}',
  bookshelf_progress_page_of: 'Página {} de {}',
  bookshelf_progress_estimate: 'A este ritmo terminarás el {}.',
  bookshelf_progress_unit: 'Contar en',
  bookshelf_progress_unit_page: 'Páginas',
  bookshelf_progress_unit_percent: 'Porcentaje',
  bookshelf_progress_page_label: 'Página actual',
  bookshelf_progress_percent_label: 'Porcentaje leído',
  bookshelf_progress_range: 'Introduce un número entero entre 0 y {}.',
  bookshelf_progress_meanwhile:
    'Mientras tanto, tu progreso ha cambiado: {}. Pulsa Guardar otra vez para anotar el tuyo.',
  // Series. A numbered book: series name, number in it.
  bookshelf_series: 'Serie',
  bookshelf_series_all: 'Series',
  bookshelf_series_number: 'Número en la serie',
  bookshelf_series_numbered: '{}, n.º {}',
  bookshelf_series_finished: '{} de {} terminados',
  bookshelf_series_next: 'Siguiente: {}',
  bookshelf_series_current: 'Leyendo ahora: {}',
  bookshelf_series_complete: 'Los has terminado todos.',
  bookshelf_series_empty:
    'Aún no hay series. Edita un libro e indica su serie, o selecciona varios libros y ponla en todos.',
  bookshelf_series_change: 'Cambiar la serie',
  bookshelf_series_enter: 'Introduce la serie',
  bookshelf_series_cannot_be_empty: 'La serie no puede estar vacía',
  // More statistics. Streaks: the longest and the one that still goes on, in months or days.
  bookshelf_stats_top_authors: 'Autores más leídos',
  bookshelf_stats_top_tags: 'Etiquetas más leídas',
  bookshelf_stats_pages_per_day: 'Páginas por día de lectura',
  bookshelf_stats_pages_per_day_about:
    'De los libros con páginas, fecha de inicio y fecha de finalización.',
  bookshelf_stats_months_in_a_row: 'Meses seguidos con un libro terminado',
  bookshelf_stats_days_in_a_row: 'Días seguidos con progreso anotado',
  bookshelf_stats_streak_longest: 'Récord: {}',
  bookshelf_stats_streak_now: 'Ahora: {}',
  // Quotes: passages saved from a book, and the page that searches them.
  bookshelf_quotes: 'Citas',
  bookshelf_quote_add: 'Añadir cita',
  bookshelf_quote_edit: 'Editar cita',
  bookshelf_quote_text: 'Cita',
  bookshelf_quote_page: 'Página (opcional)',
  bookshelf_quote_empty: 'Introduce primero la cita.',
  bookshelf_quote_delete: 'Eliminar cita',
  bookshelf_quote_deleted: 'Cita eliminada.',
  bookshelf_undo: 'Deshacer',
  bookshelf_quotes_search: 'Buscar en las citas',
  bookshelf_quotes_count: 'Citas: {}',
  bookshelf_quotes_empty: 'Aún no hay citas. Abre un libro y añade una.',
  bookshelf_quotes_not_found: 'No se han encontrado citas.',
  bookshelf_quotes_show_more: 'Mostrar más',
  // Monthly goals: the editor, this month's progress and the months reached (of the months that count).
  bookshelf_goal_add_monthly: 'Añadir un objetivo mensual',
  bookshelf_goal_books_a_month: 'Libros al mes',
  bookshelf_goal_pages_a_month: 'Páginas al mes',
  bookshelf_goal_increase_monthly_books: 'Aumentar el objetivo mensual de libros',
  bookshelf_goal_decrease_monthly_books: 'Reducir el objetivo mensual de libros',
  bookshelf_goal_increase_monthly_pages: 'Aumentar el objetivo mensual de páginas',
  bookshelf_goal_decrease_monthly_pages: 'Reducir el objetivo mensual de páginas',
  bookshelf_goal_month_title: 'Objetivo mensual: {}',
  bookshelf_goal_month_books: 'Libros terminados este mes',
  bookshelf_goal_month_pages: 'Páginas terminadas este mes',
  bookshelf_goal_months_books: 'Meses con el objetivo de libros cumplido: {}\u00a0de\u00a0{}',
  bookshelf_goal_months_pages: 'Meses con el objetivo de páginas cumplido: {}\u00a0de\u00a0{}',
  // Undoing the last CSV import: the question (its date, what goes, what stays) and the report.
  bookshelf_undo_import: 'Deshacer la última importación',
  bookshelf_undo_import_question: '¿Eliminar los libros importados el {}?',
  bookshelf_undo_import_removes: 'Libros que se eliminarán para siempre: {}',
  bookshelf_undo_import_keeps: 'Libros que se quedan porque se han modificado después: {}',
  bookshelf_undo_import_again: 'Puedes volver a importar el archivo cuando quieras.',
  bookshelf_undoing_import: 'Deshaciendo la importación…',
  bookshelf_import_undone: 'Importación deshecha',
  bookshelf_import_undone_removed: 'Libros eliminados para siempre: {}',
  // Discover (the English ones are in discover.ts).
  bookshelf_discover_about: 'Acerca de estas sugerencias',
  // The Discover section and the choice of the page the app opens with.
  bookshelf_discover: 'Descubrir',
  bookshelf_start_page: 'Al abrir, mostrar',
  // Phase 10: "Similar books" in the menu of a book.
  bookshelf_similar_books: 'Libros similares',
  // The pages of Discover: shelves and where they come from, reasons, actions, filters, states.
  bookshelf_discover_shelf_foryou: 'Para ti',
  bookshelf_discover_shelf_series: 'Sigue con tus series',
  bookshelf_discover_shelf_later: 'Ya en tu lista',
  bookshelf_discover_shelf_authors: 'Más de tus autores',
  bookshelf_discover_shelf_new: 'Novedades a tu gusto',
  bookshelf_discover_shelf_climbing: 'Subiendo en las listas',
  bookshelf_discover_shelf_charts: 'Los más vendidos',
  bookshelf_discover_shelf_trending: 'Populares esta semana',
  bookshelf_discover_shelf_popular: 'Muy leídos',
  bookshelf_discover_from_foryou: 'A partir de tus libros y calificaciones',
  bookshelf_discover_from_series: 'El siguiente libro de cada serie que has empezado',
  bookshelf_discover_from_later: 'Los libros que guardaste, primero los que más van contigo',
  bookshelf_discover_from_authors: 'Libros que aún no tienes',
  bookshelf_discover_from_new: 'Publicados este año o en los dos anteriores',
  bookshelf_discover_from_trending: 'Buscados en Open Library',
  bookshelf_discover_from_popular: 'Los libros que más gente ha leído',
  bookshelf_discover_how: 'Cómo funciona',
  bookshelf_discover_show_all: 'Ver todos',
  bookshelf_discover_show_all_of: 'Ver todos: {}',
  bookshelf_discover_because_liked: 'Porque te gustó {}',
  bookshelf_discover_because_read: 'Porque leíste {}',
  bookshelf_discover_because_reading: 'Porque estás leyendo {}',
  bookshelf_discover_because_later: 'Porque quieres leer {}',
  bookshelf_discover_because_series: 'Libro {} de {}',
  bookshelf_discover_because_author: 'Porque te gusta {}',
  bookshelf_discover_because_genre: 'Un género que te gusta: {}',
  bookshelf_discover_because_popular: 'Muy leído',
  bookshelf_discover_rank: 'N.º {}',
  bookshelf_discover_rank_up: 'N.º {} · sube {}',
  bookshelf_discover_rank_down: 'N.º {} · baja {}',
  bookshelf_discover_rank_new: 'N.º {} · nuevo',
  bookshelf_discover_chart_place: 'N.º {} en la lista de Apple Books: {}, {}',
  bookshelf_discover_chart_only_genre: 'En una lista de género de Apple Books: {}, {}',
  bookshelf_discover_later_of: 'Para más tarde: {}',
  bookshelf_discover_not_interested: 'No me interesa',
  bookshelf_discover_not_interested_of: 'No me interesa: {}',
  bookshelf_discover_in_library: 'En tu biblioteca',
  bookshelf_discover_in_library_of: 'En tu biblioteca: {}',
  bookshelf_discover_added: 'Guardado para más tarde: {}',
  bookshelf_discover_present: 'Ya está en tu biblioteca: {}',
  bookshelf_discover_undo_changed:
    'Has modificado este libro entretanto, así que se queda en tu biblioteca.',
  bookshelf_discover_hidden: 'No se volverá a sugerir: {}',
  bookshelf_discover_shown_again: 'Se podrá volver a sugerir: {}',
  bookshelf_discover_filters: 'Filtros',
  bookshelf_discover_remove_filter: 'Quitar el filtro: {}',
  bookshelf_discover_genres: 'Géneros',
  bookshelf_discover_length: 'Extensión',
  bookshelf_discover_length_short: 'Hasta 250 páginas',
  bookshelf_discover_length_medium: 'De 251 a 500 páginas',
  bookshelf_discover_length_long: 'Más de 500 páginas',
  bookshelf_discover_length_exact: 'Número exacto de páginas',
  bookshelf_discover_years: 'Publicación',
  bookshelf_discover_years_new: 'Últimos tres años',
  bookshelf_discover_years_recent: 'Desde 2000',
  bookshelf_discover_years_modern: 'De 1950 a 1999',
  bookshelf_discover_years_old: 'Antes de 1950',
  bookshelf_discover_years_exact: 'Año exacto',
  bookshelf_discover_new_authors: 'Solo autores nuevos para mí',
  bookshelf_discover_country: 'País de las listas',
  bookshelf_discover_world: 'Todo el mundo',
  bookshelf_discover_none: 'Ningún libro cumple todos estos filtros.',
  bookshelf_discover_relax: 'Con un filtro menos sí hay:',
  bookshelf_discover_relax_genre: 'Todos los géneros',
  bookshelf_discover_relax_length: 'Cualquier extensión',
  bookshelf_discover_relax_years: 'Cualquier año',
  bookshelf_discover_relax_authors: 'También autores que conozco',
  bookshelf_discover_shelf_empty: 'Aquí no hay nada por ahora.',
  bookshelf_discover_back_to_discover: 'Volver a Descubrir',
  bookshelf_discover_offline:
    'No tienes conexión. Descubrir necesita Internet la primera vez; después funciona sin conexión.',
  bookshelf_discover_failed:
    'No se han podido cargar las sugerencias. Comprueba la conexión e inténtalo de nuevo.',
  bookshelf_discover_loading: 'Buscando libros para ti…',
  bookshelf_discover_charts_failed:
    'No se han podido cargar las listas de Apple Books de este país: {}',
  bookshelf_discover_other_country: 'Elegir otro país',
  bookshelf_discover_start_empty_title: 'Haz tuyas estas sugerencias',
  bookshelf_discover_start_empty:
    'Añade libros que hayas leído y califícalos: a partir de ahí, esta página elegirá para ti. Mientras tanto, aquí tienes libros que gustan a mucha gente.',
  bookshelf_discover_start_unknown_title: '¿Qué te gusta?',
  bookshelf_discover_start_unknown:
    'Tus libros dicen todavía poco de tus gustos. Califica algunos que hayas leído o marca tus favoritos, y las sugerencias serán de verdad para ti.',
  bookshelf_discover_start_rate: 'Calificar tus libros',
  bookshelf_discover_start_add: 'Añadir libros',
  bookshelf_discover_start_import: 'Importar de Goodreads u otra aplicación',
  bookshelf_discover_footer: 'Hechas en este dispositivo: no se envía nada sobre tus libros.',
  bookshelf_discover_similar: 'A sus lectores también les gustó',
  bookshelf_discover_i_read_it: 'Ya lo he leído',
  bookshelf_discover_reading_now: 'Lo estoy leyendo',
  bookshelf_discover_suggest_again: 'Volver a sugerirlo',
  bookshelf_discover_is_hidden: 'Has dicho que este libro no te interesa, así que no se sugiere.',
  bookshelf_discover_open_book: 'Abrir el libro en tu biblioteca',
  bookshelf_discover_source: 'Fuente: {}',
  bookshelf_discover_more: 'Mostrar más',
  bookshelf_discover_less: 'Mostrar menos',
  bookshelf_discover_description_failed: 'No se ha podido cargar la descripción.',
  bookshelf_discover_ebook_released: 'Publicación del e-book: {}',
  bookshelf_discover_on_site: 'Ver en {}',
  bookshelf_discover_unknown_title: 'Este libro ya no está aquí',
  bookshelf_discover_unknown:
    'Las sugerencias y las listas cambian, y este libro ya no está en ellas.',
  bookshelf_discover_hidden_title: 'Libros ocultos',
  bookshelf_discover_hidden_intro:
    'Has dicho que estos libros no te interesan. No se sugieren, y dicen algo de tus gustos.',
  bookshelf_discover_hidden_empty:
    'Ningún libro oculto. Cuando una sugerencia no te interese, dilo: quedará aquí y podrás recuperarla.',
  bookshelf_discover_hidden_count: 'Libros ocultos: {}',
  bookshelf_discover_show_again: 'Volver a mostrar',
  bookshelf_discover_show_again_of: 'Volver a mostrar: {}',
  bookshelf_discover_about_how: 'Cómo funciona',
  bookshelf_discover_about_how_1:
    'Descubrir compara tus libros con lo que ha gustado a miles de lectores: a quienes les gustaron los mismos libros que a ti, a menudo les gustaron también estos.',
  bookshelf_discover_about_how_2:
    'Lo que más cuenta son tus calificaciones y favoritos, y un poco más los libros que acabaste hace poco. Una nota baja o un libro abandonado cuentan en contra de los parecidos.',
  bookshelf_discover_about_how_3:
    'También cuentan los géneros y autores que te gustan y cuánta gente lee un libro: cuanto menos se sabe de tus gustos, más pesa esto último.',
  bookshelf_discover_about_how_4:
    'Nunca se sugieren los libros que ya tienes, los de la papelera ni los ocultos. Algunas sugerencias cambian de un día para otro.',
  bookshelf_discover_about_basis: 'En qué se basan ahora',
  bookshelf_discover_about_basis_books: 'Libros en tu biblioteca: {}',
  bookshelf_discover_about_basis_known: 'Reconocidos en el catálogo: {}',
  bookshelf_discover_about_basis_strongest: 'Los libros que más cuentan',
  bookshelf_discover_about_basis_genres: 'Tus géneros: {}',
  bookshelf_discover_about_basis_nothing:
    'En nada todavía: añade libros que hayas leído y califícalos.',
  bookshelf_discover_about_privacy: 'Tu privacidad',
  bookshelf_discover_about_privacy_1:
    'Las sugerencias se hacen en este dispositivo. Tus libros, calificaciones y listas nunca salen de él.',
  bookshelf_discover_about_privacy_2:
    'Lo que se descarga es igual para todos: el catálogo y las listas, del sitio de datos de Bookshelf.',
  bookshelf_discover_about_privacy_3:
    'Las portadas y las descripciones llegan de Open Library y de Apple cuando las miras. Como cualquier sitio web, estos ven qué portadas y qué libros les pide tu dispositivo, pero no la lista de tus libros.',
  bookshelf_discover_about_dates: 'Última actualización',
  bookshelf_discover_about_date_catalogue: 'Catálogo de libros: {}',
  bookshelf_discover_about_date_charts: 'Listas, {}: {}',
  bookshelf_discover_about_date_trending: 'Populares esta semana: {}',
  bookshelf_discover_about_date_none: 'aún sin cargar',
  bookshelf_discover_about_sources: 'Fuentes',
  bookshelf_discover_about_source_goodbooks:
    'Calificaciones: goodbooks-10k de Zygmunt Zając, licencia CC BY-SA 4.0, modificado para Bookshelf',
  bookshelf_discover_about_source_ol:
    'Libros, portadas y lo popular de la semana: Open Library, un proyecto de Internet Archive',
  bookshelf_discover_about_source_wikidata: 'Títulos en otros idiomas: Wikidata, licencia CC0',
  bookshelf_discover_about_source_apple: 'Listas, con sus portadas y descripciones: Apple Books',
  bookshelf_discover_genre_fantasy: 'Fantasía',
  bookshelf_discover_genre_scifi: 'Ciencia ficción',
  bookshelf_discover_genre_crime: 'Policíaca y thriller',
  bookshelf_discover_genre_romance: 'Romántica',
  bookshelf_discover_genre_horror: 'Terror',
  bookshelf_discover_genre_historical: 'Novela histórica',
  bookshelf_discover_genre_fiction: 'Narrativa',
  bookshelf_discover_genre_classics: 'Clásicos',
  bookshelf_discover_genre_youngadult: 'Juvenil',
  bookshelf_discover_genre_children: 'Infantil',
  bookshelf_discover_genre_comics: 'Cómic y manga',
  bookshelf_discover_genre_poetry: 'Poesía y teatro',
  bookshelf_discover_genre_humour: 'Humor',
  bookshelf_discover_genre_biography: 'Biografías',
  bookshelf_discover_genre_history: 'Historia',
  bookshelf_discover_genre_science: 'Ciencia y naturaleza',
  bookshelf_discover_genre_mind: 'Psicología y autoayuda',
  bookshelf_discover_genre_business: 'Economía y negocios',
  bookshelf_discover_genre_society: 'Sociedad y política',
  bookshelf_discover_genre_philosophy: 'Filosofía y religión',
  bookshelf_discover_genre_leisure: 'Cocina, viajes y ocio',
  bookshelf_discover_shelf_start: 'Para empezar bien',
  bookshelf_discover_updated: 'Sugerencias actualizadas',
  bookshelf_discover_shelf_start_new: 'Novedades',
  // The control that sets a rating, in tenths of a star (rating.ts).
  bookshelf_rating_optional: 'Tu valoración (opcional)',
  bookshelf_rating_field: 'Valoración sobre 5',
  bookshelf_rating_decrease: 'Bajar la valoración 0,1',
  bookshelf_rating_increase: 'Subir la valoración 0,1',
  bookshelf_rating_clear_short: 'Quitar',
  bookshelf_clear_rating: 'Quitar valoración',
  bookshelf_rating_reset: 'Restablecer',
  bookshelf_rating_reset_choice: 'Restablecer la valoración elegida',
  bookshelf_rating_wrong: 'Escribe una valoración de 0,1 a 5, con un decimal como máximo.',
  bookshelf_rating_previous: 'Valoración anterior: {}. Si la omites, se mantiene.',
  // The account and the privacy page (account.ts); the two first are the tiles that lead there.
  bookshelf_account: 'Cuenta',
  bookshelf_sync_attention: 'La sincronización te espera',
  bookshelf_privacy: 'Privacidad',
  bookshelf_account_optional:
    'La cuenta es opcional: Bookshelf funciona sin ella. Con una cuenta puedes sincronizar tus libros entre tus dispositivos.',
  bookshelf_account_google: 'Iniciar sesión con Google',
  bookshelf_account_privacy_link: 'Qué hace Bookshelf con tus datos',
  bookshelf_account_signed_out_title: 'No has iniciado sesión',
  bookshelf_account_checking: 'Comprobando la sesión…',
  bookshelf_account_opening: 'Abriendo Google…',
  bookshelf_account_code_title: 'Esperando el código',
  bookshelf_account_code_how:
    'Si la página de Google muestra un código de 8 cifras, escríbelo aquí. El código vale 2 minutos.',
  bookshelf_account_code_mark: 'La página con el código muestra la misma marca: {}',
  bookshelf_account_code_warning: 'No le des nunca este código a nadie.',
  bookshelf_account_code_field: 'Código de 8 cifras',
  bookshelf_account_code_send: 'Continuar',
  bookshelf_account_code_digits: 'El código tiene 8 cifras.',
  bookshelf_account_code_wrong: 'Ese no es el código. Intentos restantes: {}',
  bookshelf_account_over: 'Este inicio de sesión ya no es válido. Empieza de nuevo.',
  bookshelf_account_full:
    'Ahora mismo no se pueden crear cuentas nuevas. Bookshelf funciona sin cuenta.',
  bookshelf_account_too_many:
    'Se han iniciado demasiadas sesiones. Inténtalo de nuevo dentro de unos minutos.',
  bookshelf_account_unavailable:
    'El servicio de cuentas no está disponible ahora. Bookshelf funciona como siempre.',
  bookshelf_account_confirm_title: '¿Iniciar sesión como {}?',
  bookshelf_account_confirm_how: 'Continúa solo si es tu propia cuenta de Google.',
  bookshelf_account_confirm_yes: 'Sí, iniciar sesión',
  bookshelf_account_confirm_no: 'No, no iniciar sesión',
  bookshelf_account_signed_in: 'Has iniciado sesión',
  bookshelf_account_email: 'Cuenta de Google: {}',
  bookshelf_account_sign_out: 'Cerrar sesión',
  bookshelf_account_sign_out_all: 'Cerrar sesión en todos los dispositivos',
  bookshelf_account_signed_out: 'Has cerrado sesión. Tus libros siguen en este dispositivo.',
  bookshelf_account_signed_out_here:
    'Has cerrado sesión en este dispositivo, pero no en los demás: aquí la sesión ya había terminado. Vuelve a iniciar sesión para cerrarla en ellos.',
  bookshelf_account_signed_out_all:
    'Has cerrado sesión en todos los dispositivos. Tus libros siguen en este dispositivo.',
  bookshelf_account_sign_out_other:
    'No se ha cerrado la sesión: este navegador tiene ahora la sesión iniciada en otra cuenta.',
  bookshelf_account_displaced:
    'En este navegador se ha empezado un inicio de sesión más reciente, en otra pestaña o ventana. No has perdido ningún intento. Sigue allí o empieza de nuevo aquí.',
  bookshelf_account_delete: 'Eliminar la cuenta',
  bookshelf_account_delete_title: '¿Eliminar la cuenta?',
  bookshelf_account_delete_body:
    'Se eliminan la cuenta, todos sus inicios de sesión y las copias en línea de tu biblioteca y de las portadas, y este dispositivo deja de sincronizar. Los libros de este dispositivo se quedan.',
  bookshelf_account_deleted:
    'Tu cuenta se ha eliminado, con las copias en línea de tu biblioteca y de las portadas. Tus libros siguen en este dispositivo.',
  bookshelf_account_delete_signed_out:
    'Has cerrado sesión y no se ha podido confirmar si la cuenta se eliminó. Si vuelves a iniciar sesión podrás eliminarla; si ya estaba eliminada, al iniciar sesión se crea una nueva y vacía.',
  bookshelf_account_delete_other:
    'No se ha eliminado nada: este navegador tiene ahora la sesión iniciada en otra cuenta.',
  bookshelf_account_delete_recent:
    'No se ha eliminado nada: tu último inicio de sesión tiene más de 10 minutos. Vuelve a iniciar sesión y luego elimina la cuenta.',
  bookshelf_account_sign_in_again: 'Volver a iniciar sesión',
  bookshelf_privacy_updated: 'Última actualización: 30 de diciembre de 2026',
  bookshelf_privacy_intro:
    'Bookshelf no tiene anuncios ni analítica. Esta página explica adónde van tus datos.',
  bookshelf_privacy_device_title: 'Lo que se queda en tu dispositivo',
  bookshelf_privacy_device_library:
    'Tus libros, valoraciones, notas, portadas y ajustes se guardan en este navegador, en este dispositivo. Bookshelf solo envía tu biblioteca a su servidor si empiezas a sincronizar.',
  bookshelf_privacy_device_files:
    'Las copias de seguridad y las exportaciones son archivos que tú guardas o compartes. El lector de códigos de barras analiza la imagen de la cámara en tu dispositivo.',
  bookshelf_privacy_account_title: 'Si inicias sesión con Google',
  bookshelf_privacy_account_asked:
    'La cuenta es opcional. Bookshelf pide a Google solo tu dirección de correo y el número con el que Google identifica tu cuenta, y no guarda ningún token de Google.',
  bookshelf_privacy_server: 'El servidor guarda:',
  bookshelf_privacy_server_number:
    'el número con el que Google identifica tu cuenta y un número de cuenta aleatorio propio, con la fecha en que se creó la cuenta',
  bookshelf_privacy_server_sessions:
    'por cada inicio de sesión, el hash de un token aleatorio (no el token), con las fechas en que se creó y en que termina',
  bookshelf_privacy_server_attempt:
    'para un inicio de sesión en curso, algunos valores de un solo uso, durante unos minutos',
  bookshelf_privacy_server_email:
    'en un inicio de sesión que necesita un código, tu dirección de correo cifrada, mientras espera el código o tu confirmación (unos minutos); las copias de recuperación de la base de datos pueden conservar esa forma cifrada hasta 30 días',
  bookshelf_privacy_server_address:
    'tu dirección de red (IP) solo como hash con clave, durante 10 minutos, para limitar cuántos inicios de sesión pueden empezarse desde ella',
  bookshelf_privacy_server_not:
    'El servidor no recibe ni tu nombre ni tu foto, y ninguno de tus libros si no empiezas a sincronizar.',
  bookshelf_privacy_cookies:
    'El inicio de sesión usa solo las cookies que necesita: una para el inicio en curso (unos minutos), una que pasa tu dirección de correo a la aplicación (5 minutos) y una que mantiene tu sesión (400 días, que vuelven a empezar mientras usas la aplicación). La aplicación guarda tu dirección de correo en este dispositivo hasta que cierras sesión, para mostrártela.',
  bookshelf_privacy_sync_title: 'Si sincronizas tu biblioteca',
  bookshelf_privacy_sync_what:
    'Se envía una copia completa de tu biblioteca si algo ha cambiado: cuando empiezas a sincronizar, cuando pulsas «Sincronizar ahora» y, mientras «Sincronizar automáticamente» esté activado en este dispositivo, también por sí sola después de los cambios y cuando abres la aplicación o vuelves a ella. Entonces la aplicación también pregunta al servidor por los cambios de tus otros dispositivos, sin enviar nada. La copia contiene todos tus libros, también los de la papelera, con valoraciones, notas, reseñas, citas, géneros, etiquetas, fechas y progreso de lectura, y las otras versiones guardadas con un libro; tus objetivos de lectura; y los números aleatorios de los libros eliminados, con la fecha. Los ajustes de la aplicación no se envían, y las portadas solo como se explica abajo.',
  bookshelf_privacy_sync_kept:
    'El servidor guarda hasta tres de las copias más recientes y la última de cada uno de los últimos siete días, 12 MB en total: cuando no hay sitio, las más antiguas se eliminan primero. Las copias superadas se eliminan cuando se guarda una nueva. También guarda un nombre aleatorio para cada dispositivo que sincroniza, cuándo se vio por última vez y cuántas veces se sincronizó ese día.',
  bookshelf_privacy_sync_read:
    'Las copias no están cifradas con una clave que solo tengas tú: técnicamente, Cloudflare y quien gestiona Bookshelf podrían leerlas. Solo sirven para sincronizar tus dispositivos.',
  bookshelf_privacy_sync_covers:
    'Las portadas solo se envían si activas también su sincronización, en Sincronización. Entonces se envían las imágenes de las portadas de tus libros, también tus propias fotos. Elegir o recortar una imagen de este dispositivo borra lo que la cámara escribió en ella; una portada que vino en una copia de seguridad, de Openreads por ejemplo, se envía tal cual y todavía puede contener cuándo y dónde se tomó. Cada una se guarda con el número aleatorio de su libro, en Cloudflare junto a tu biblioteca; no está cifrada con una clave que solo tengas tú. Se quedan hasta que pulses «Eliminar las portadas en línea» o elimines la cuenta (copias de recuperación: hasta 30 días): también si desactivas las portadas o la sincronización, quitas la portada a un libro o eliminas el libro. Una portada que sustituyes por otra se sobrescribe. Una cuenta puede tener hasta 60 MB y 2000 portadas, 1 MB por imagen; solo las 40 primeras cuentas pueden sincronizar portadas. El servidor también cuenta cuántas veces se pidieron ese día.',
  bookshelf_privacy_sync_stop:
    'Si desactivas «Sincronizar automáticamente», dejas de sincronizar en un dispositivo o cierras sesión, las copias siguen en línea. Se eliminan con la cuenta.',
  bookshelf_privacy_host_title: 'El alojamiento: Cloudflare',
  bookshelf_privacy_host:
    'El sitio, su servidor y su base de datos funcionan en Cloudflare. Como todo alojamiento, ve tu dirección de red y lo que se pide, puede llevar sus propios registros y técnicamente podría leer lo que contiene la base de datos.',
  bookshelf_privacy_host_copies:
    'Además, conserva copias de recuperación de la base de datos durante un máximo de 30 días: lo borrado puede seguir en ellas ese tiempo, también la dirección de correo cifrada de un inicio de sesión que necesitó un código.',
  bookshelf_privacy_outside_title: 'Otros servicios',
  bookshelf_privacy_outside_how:
    'Algunas cosas llegan a tu dispositivo directamente desde otros servicios. Cada uno ve tu dirección de red y lo que se le pide.',
  bookshelf_privacy_outside_ol:
    'Open Library e Internet Archive: búsquedas de libros (las palabras o el ISBN que escribes o escaneas), ediciones, descripciones, portadas y géneros; al descargar las portadas que faltan y al buscar los géneros que faltan, solo cuando tú lo inicias, también los ISBN y los ID de Open Library de tus libros a los que les faltan',
  bookshelf_privacy_outside_apple:
    'Apple: búsquedas de portadas en línea (ISBN, título y autor, o tus palabras), y las portadas y descripciones que se muestran en Descubrir; y lo que buscas en Open Library cuando los resultados no encajan, para encontrar errores al escribir',
  bookshelf_privacy_outside_shops:
    'Amazon, Penguin Random House y Casa del Libro: una portada por el ISBN del libro, cuando buscas una portada en línea o descargas las portadas que faltan con las librerías activadas',
  bookshelf_privacy_outside_data:
    'El sitio de datos de Bookshelf (data.bookshelf-1ep.pages.dev): el catálogo y las listas de éxitos de Descubrir, archivos iguales para todos los lectores',
  bookshelf_privacy_outside_web:
    'DuckDuckGo, Google o Bing: solo cuando pulsas el botón que busca una portada en la web; tus palabras se abren allí en una pestaña nueva',
  bookshelf_privacy_outside_google:
    'Google: cuando inicias sesión, en la propia página de Google y según sus normas',
  bookshelf_privacy_delete_title: 'Borrado',
  bookshelf_privacy_delete_account:
    '«Eliminar la cuenta», en Ajustes y después Cuenta, quita del servidor tu número de cuenta, el número de Google, todos tus inicios de sesión y las copias de tu biblioteca y de sus portadas (copias de recuperación: hasta 30 días). La cuenta termina de inmediato; si en ese momento el servidor no puede quitar las copias, vuelve a intentarlo hasta que desaparezcan. Pide haber iniciado sesión en los últimos 10 minutos.',
  bookshelf_privacy_delete_google:
    'También puedes quitar Bookshelf de las aplicaciones conectadas de tu cuenta de Google.',
  bookshelf_privacy_delete_device:
    'Eliminar la cuenta no toca los libros de tus dispositivos. Para quitarlos, borra los datos de este sitio en el navegador o elimina la aplicación instalada junto con sus datos.',
  bookshelf_privacy_contact_title: 'Contacto',
  bookshelf_privacy_contact:
    'Las preguntas y peticiones van a la página de incidencias (issues) del proyecto en GitHub. Es pública: no escribas allí nada privado.',
  bookshelf_privacy_contact_link: 'Incidencias de Bookshelf en GitHub',
  // Merging a backup, and a book's other versions (merge.ts).
  bookshelf_merge_action: 'Combinar',
  bookshelf_merge_hint:
    'O combina: se añade de la copia lo que aquí falta y no se elimina nada. Antes ves qué va a cambiar.',
  bookshelf_merge_title: 'Combinar la copia de seguridad',
  bookshelf_merge_nothing: 'Tu biblioteca ya tiene todo lo que hay en esta copia de seguridad.',
  bookshelf_merge_new: 'Libros nuevos: {}',
  bookshelf_merge_new_trashed: 'De ellos, ya en la papelera en la copia: {}',
  bookshelf_merge_gained: 'Libros a los que se añade algo: {}',
  bookshelf_merge_two_versions: 'Libros distintos en la copia: {}',
  bookshelf_merge_two_versions_how:
    'Se muestra la versión modificada en último lugar. La otra queda en la página del libro, donde puedes elegirla.',
  bookshelf_merge_equal: 'Libros a los que no les falta nada: {}',
  bookshelf_merge_other_covers: 'Portadas de la copia que son distintas y no se toman: {}',
  bookshelf_merge_in_trash: 'Libros de la copia que tienes en la papelera y se quedan allí: {}',
  bookshelf_merge_goals_added: 'Objetivos de lectura añadidos para: {}',
  bookshelf_merge_goals_question: 'Objetivos de lectura distintos',
  bookshelf_merge_goals_mine: 'Conservar los míos: {}',
  bookshelf_merge_goals_theirs: 'Usar los de la copia: {}',
  bookshelf_merge_settings_stay: 'Los ajustes de la aplicación no cambian.',
  bookshelf_merge_copy: 'Antes se guarda tu biblioteca actual como copia previa.',
  bookshelf_merge_questions: '¿El mismo libro u otro ejemplar? Libros por revisar: {}',
  bookshelf_merge_questions_how:
    'Estos libros de la copia se parecen a libros que ya tienes. Un libro aparte se añade junto al tuyo.',
  bookshelf_merge_all: 'Para todos',
  bookshelf_merge_all_same: 'El mismo libro',
  bookshelf_merge_all_separate: 'Libros aparte',
  bookshelf_merge_all_suggested: 'Como se sugiere',
  bookshelf_merge_in_backup: 'En la copia: {}',
  bookshelf_merge_same_as: 'El mismo libro que: {}',
  bookshelf_merge_separate: 'Libro aparte',
  bookshelf_merge_added_on: 'añadido el {}',
  bookshelf_merge_freed: 'Ahora es un libro aparte: {}',
  bookshelf_merge_show_more: 'Mostrar más ({})',
  bookshelf_merge_changed: 'Libros modificados: {}',
  bookshelf_merge_other_versions: 'Libros con otras versiones: {}',
  bookshelf_merge_goals_changed: 'Objetivos de lectura: añadidos de la copia.',
  bookshelf_merge_without_copy: 'Combinar sin copia',
  bookshelf_merge_error_safety_copy:
    'No se ha podido guardar una copia previa de tu biblioteca actual, así que no se ha combinado nada.',
  bookshelf_merge_error_write:
    'No se ha podido guardar la biblioteca combinada. Tu biblioteca no ha cambiado.',
  bookshelf_merge_error_unknown:
    'La aplicación ha perdido el contacto con su almacenamiento, así que puede que la combinación se haya completado o no. Recarga la página y vuelve a combinar la copia: lo que ya está no se añade dos veces.',
  bookshelf_merge_error_changed:
    'Tu biblioteca ha cambiado mientras mirabas la vista previa, así que no se ha combinado nada. Vuelve a elegir la copia de seguridad.',
  bookshelf_merge_error_entries:
    'Libros de esta copia que no se pueden leer: {}. No se ha combinado nada y tu biblioteca no ha cambiado.',
  bookshelf_version_title: 'Otras versiones',
  bookshelf_version_how:
    'Una copia de seguridad combinada decía otra cosa. Tu libro muestra la versión modificada en último lugar.',
  bookshelf_version_changed: 'de un libro modificado el {}',
  bookshelf_version_use: 'Usar esta versión',
  bookshelf_version_used: 'Versión cambiada',
  bookshelf_version_delete: 'Eliminar esta versión',
  bookshelf_version_deleted: 'Versión eliminada',
  bookshelf_version_subtitle: 'Subtítulo',
  bookshelf_version_status: 'Estado',
  bookshelf_version_readings: 'Lecturas',
  bookshelf_version_genres: 'Géneros',
  bookshelf_genres_one: 'Género',
  bookshelf_genres_add: 'Añadir género',
  bookshelf_genres_enter: 'Introduce los géneros',
  bookshelf_genres_typed: 'Añadir «{}»',
  bookshelf_genres_chosen: 'Géneros del libro',
  bookshelf_genres_remove_one: 'Quitar género: {}',
  bookshelf_genres_suggested: 'Sugeridos por Open Library. Puedes cambiarlos.',
  bookshelf_genres_from_discover: 'Sugeridos por «Descubrir». Puedes cambiarlos.',
  bookshelf_genres_too_many: 'Un libro puede tener {} géneros como máximo.',
  bookshelf_genres_invalid: 'Esto no puede ser el nombre de un género.',
  bookshelf_genres_too_long: 'El nombre de un género puede tener {} caracteres como máximo.',
  bookshelf_genres_none: 'Sin género',
  bookshelf_genres_group: 'Agrupar por género',
  bookshelf_genres_group_hint: 'Un libro con varios géneros aparece una vez en cada uno.',
  bookshelf_genres_bulk: 'Cambiar los géneros',
  bookshelf_genres_choose: 'Elige al menos un género.',
  bookshelf_genres_bulk_add: 'Añadir géneros',
  bookshelf_genres_bulk_remove: 'Quitar géneros',
  bookshelf_genres_damaged: 'Libros con un género ilegible: {}',
  bookshelf_genres_search: 'Buscar géneros',
  bookshelf_genres_most_read: 'Géneros más leídos',
  bookshelf_genres_find: 'Buscar géneros que faltan',
  bookshelf_find_genres_explanation:
    'Bookshelf pregunta a Open Library por tus libros sin género, uno tras otro, con su ID de Open Library o su ISBN. Mientras tanto puedes usar la aplicación. No se guarda nada hasta que hayas visto las sugerencias.',
  bookshelf_find_genres_running: 'Buscando géneros…',
  bookshelf_find_genres_waiting_online:
    'Estás sin conexión. La búsqueda continuará cuando vuelvas a conectarte.',
  bookshelf_find_genres_finished: 'La búsqueda ha terminado.',
  bookshelf_find_genres_stopped: 'Se ha detenido la búsqueda.',
  bookshelf_find_genres_failed: 'La búsqueda no ha funcionado. Inténtalo de nuevo.',
  bookshelf_find_genres_offline: 'Estás sin conexión. Conéctate a internet para buscar géneros.',
  bookshelf_find_genres_found: 'Libros con una sugerencia: {}',
  bookshelf_find_genres_not_found: 'Sin género encontrado: {}',
  bookshelf_find_genres_nothing:
    'Ningún libro sin género tiene un ISBN o un ID de Open Library con los que buscarlo.',
  bookshelf_find_genres_stop: 'Detener',
  bookshelf_find_genres_suggestions: 'Géneros sugeridos',
  bookshelf_find_genres_choose: 'Solo los libros marcados reciben sus géneros.',
  bookshelf_find_genres_save: 'Guardar para los libros seleccionados: {}',
  bookshelf_find_genres_saved: 'Libros que ahora tienen géneros: {}',
  bookshelf_find_genres_changed: 'Omitidos porque han cambiado entretanto: {}',
  bookshelf_find_genres_save_failed: 'No se han podido guardar los géneros. Inténtalo de nuevo.',
  bookshelf_version_favourite: 'Favorito',
  bookshelf_version_cover: 'Portada',
  // Syncing (sync.ts).
  bookshelf_sync_title: 'Sincronización',
  bookshelf_sync_what:
    'La sincronización mantiene tu biblioteca igual en tus dispositivos: libros, notas, valoraciones, citas y objetivos de lectura. Las portadas solo se sincronizan si lo activas también, y los ajustes de la aplicación se quedan en cada dispositivo.',
  bookshelf_sync_consent:
    'Al empezar, se envía una copia de tu biblioteca al servidor de Bookshelf en Cloudflare. Técnicamente, Cloudflare podría leerla. A partir de entonces, este dispositivo sincroniza automáticamente, después de los cambios y cuando abres la aplicación; puedes desactivarlo aquí.',
  bookshelf_sync_privacy_link: 'Qué se envía y cuánto tiempo se guarda',
  bookshelf_sync_start: 'Empezar a sincronizar',
  bookshelf_sync_auto: 'Sincronizar automáticamente',
  bookshelf_sync_auto_how:
    'Después de los cambios y cuando abres la aplicación o vuelves a ella. Si está desactivado, este dispositivo solo sincroniza cuando pulsas «Sincronizar ahora», y lo que está en línea se queda allí.',
  bookshelf_sync_auto_refused:
    'El navegador no ha podido guardar el ajuste «Sincronizar automáticamente», así que este dispositivo no sincroniza por sí solo. Pulsa «Sincronizar ahora» después de los cambios o prueba otra vez con el interruptor.',
  bookshelf_sync_no_covers:
    'Libros sin portada en este dispositivo: {}. También puedes sincronizar las portadas, o la aplicación puede buscarlas en internet.',
  bookshelf_sync_auto_missing:
    'No se ha podido cargar la sincronización automática, así que por ahora nada se sincroniza solo. Vuelve a cargar la página cuando tengas conexión o pulsa «Sincronizar ahora».',
  bookshelf_sync_hint_attention:
    'Ahora mismo nada se sincroniza automáticamente, porque hace falta que intervengas. Pulsa «Sincronizar ahora» para ver qué hay que decidir.',
  bookshelf_sync_open: 'Abrir',
  bookshelf_sync_last: 'Última sincronización: {}',
  bookshelf_sync_never: 'Aún sin sincronizar',
  bookshelf_sync_now: 'Sincronizar ahora',
  bookshelf_sync_stop: 'Dejar de sincronizar en este dispositivo',
  bookshelf_sync_running: 'Sincronizando…',
  bookshelf_sync_comparing: 'Comparando las dos bibliotecas…',
  bookshelf_sync_joining: 'Combinando las dos bibliotecas…',
  bookshelf_sync_stopping: 'Deteniendo…',
  bookshelf_sync_done_nothing: 'Todo está al día.',
  bookshelf_sync_done_received: 'Hecho. Los cambios de tus otros dispositivos ya están aquí.',
  bookshelf_sync_done_sent: 'Hecho. Tus cambios ya están en línea.',
  bookshelf_sync_done_both:
    'Hecho. Tus cambios ya están en línea, y los de tus otros dispositivos están aquí.',
  bookshelf_sync_stopped:
    'Este dispositivo ya no sincroniza. Tus libros siguen aquí, y la copia en línea se queda hasta que elimines la cuenta.',
  bookshelf_sync_rests:
    'La biblioteca de este dispositivo se sincroniza con una cuenta. La sincronización queda en pausa hasta que vuelvas a iniciar sesión en ella.',
  bookshelf_sync_hint_restored:
    'Una copia de seguridad ha sustituido la biblioteca de aquí. Pulsa «Sincronizar ahora» y se te preguntará qué debe valer.',
  bookshelf_sync_hint_replaced:
    'La biblioteca en línea se sustituyó en otro dispositivo. Pulsa «Sincronizar ahora» para decidir qué pasa aquí.',
  bookshelf_sync_hint_joining:
    'Esta biblioteca y la que está en línea aún no se han combinado. Pulsa «Sincronizar ahora».',
  bookshelf_sync_again:
    'Algo ha cambiado desde tu respuesta, así que no se ha hecho nada. Vuelve a mirarlo.',
  bookshelf_sync_not_now: 'Ahora no',
  bookshelf_sync_continue: 'Continuar',
  bookshelf_sync_join_question: 'Tanto esta biblioteca como la que está en línea tienen libros',
  bookshelf_sync_join_question_only_goals:
    'Aquí solo hay objetivos de lectura, y en línea hay libros',
  bookshelf_sync_join_question_no_books: 'La biblioteca en línea no tiene libros',
  bookshelf_sync_join_how:
    'Compáralas primero: verás qué coincide y qué se añade. Nada cambia hasta que estés de acuerdo.',
  bookshelf_sync_compare: 'Comparar las dos bibliotecas',
  bookshelf_sync_join_title: 'Combinar las dos bibliotecas',
  bookshelf_sync_join_action: 'Combinar',
  bookshelf_sync_join_again:
    'Una de las dos bibliotecas ha cambiado desde la última vista previa. Esta es nueva y aún no se ha hecho nada.',
  bookshelf_sync_join_sends: 'Lo que solo está en esta biblioteca también pasa a estar en línea.',
  bookshelf_sync_join_nothing: 'La biblioteca en línea no tiene nada que no esté ya aquí.',
  bookshelf_sync_join_new_trashed: 'De ellos, en la papelera en línea: {}',
  bookshelf_sync_join_two_versions: 'Libros distintos de los que están en línea: {}',
  bookshelf_sync_join_in_trash:
    'Libros de tu papelera que en línea están en uso y vuelven a tus estanterías: {}',
  bookshelf_sync_join_deleted:
    'Libros eliminados en otro dispositivo, que aquí van a la papelera: {}',
  bookshelf_sync_join_goals_theirs: 'Usar los que están en línea: {}',
  bookshelf_sync_join_questions_how:
    'Estos libros en línea se parecen a libros que tienes. Un libro aparte se añade junto al tuyo.',
  bookshelf_sync_join_online: 'En línea: {}',
  bookshelf_sync_join_done: 'Las dos bibliotecas son ahora una',
  bookshelf_sync_join_goals_changed: 'Objetivos de lectura: añadidos desde la biblioteca en línea.',
  bookshelf_sync_join_without_copy: 'Combinar sin copia',
  bookshelf_sync_restored_title:
    'Una copia de seguridad ha sustituido la biblioteca de aquí. ¿Qué debe valer?',
  bookshelf_sync_restored_empty:
    'Una copia de seguridad ha sustituido la biblioteca de aquí y todavía no hay nada en línea. ¿Quieres ponerla en línea?',
  bookshelf_sync_restored_empty_how:
    'Una copia de esta biblioteca se envía al servidor de Bookshelf. Mientras no aceptes, se queda solo en este dispositivo.',
  bookshelf_sync_restored_send: 'Poner en línea',
  bookshelf_bulk_meanwhile:
    'Mientras tanto, algunos de estos libros ({}) se han modificado o eliminado, así que no se ha guardado nada: {}. Pulsa «Guardar» otra vez para cambiarlos de todos modos.',
  bookshelf_bulk_none_left:
    'Ninguno de estos libros está ya en tu biblioteca, así que no se ha guardado nada: {}.',
  bookshelf_sync_take_add: 'Las dos juntas',
  bookshelf_sync_take_add_how:
    'La biblioteca de aquí y la que está en línea se comparan y se convierten en una.',
  bookshelf_sync_take_online: 'La biblioteca en línea',
  bookshelf_sync_take_online_how:
    'Ocupa el lugar de la biblioteca de aquí, que antes se guarda como copia previa.',
  bookshelf_sync_take_mine: 'Esta biblioteca, en todos los dispositivos',
  bookshelf_sync_take_mine_how:
    'Esta sustituye a la biblioteca en línea, y tus otros dispositivos la toman al sincronizarse.',
  bookshelf_sync_replace_title: '¿Sustituir la biblioteca en línea?',
  bookshelf_sync_replace_body:
    'La biblioteca de este dispositivo ocupa su lugar. Los libros que solo están en línea desaparecen de allí, y de tus otros dispositivos cuando se sincronicen.',
  bookshelf_sync_replace: 'Sustituir',
  bookshelf_sync_replaced_title:
    'La biblioteca en línea se sustituyó en otro dispositivo, y aquí hay cambios sin enviar',
  bookshelf_sync_replaced_unknown:
    'La biblioteca en línea se sustituyó en otro dispositivo, y la aplicación no puede saber qué ha cambiado aquí desde la última sincronización',
  bookshelf_sync_replaced_only: 'La biblioteca en línea se sustituyó en otro dispositivo',
  bookshelf_sync_replaced_only_how:
    'Ocupa el lugar de la biblioteca de aquí. Aquí no hay cambios sin enviar.',
  bookshelf_sync_replaces_copy:
    'Antes, la biblioteca de aquí se guarda como copia previa. Sustituye a una copia previa anterior.',
  bookshelf_sync_unsent_add: 'Tomarla y añadir mis cambios',
  bookshelf_sync_unsent_add_how:
    'Se le añade lo que aquí se añadió o cambió desde la última sincronización. Lo que se eliminó aquí no se elimina allí.',
  bookshelf_sync_unsent_drop: 'Tomarla tal como está',
  bookshelf_sync_unsent_drop_how:
    'Ocupa el lugar de la biblioteca de aquí. Los cambios sin enviar quedan entonces solo en la copia previa.',
  bookshelf_sync_leaving_title: 'Libros que saldrían de tus estanterías aquí: {}',
  bookshelf_sync_leaving_how:
    'Se eliminaron o se pusieron en la papelera en otro dispositivo. Si estás de acuerdo, antes se guarda tu biblioteca de aquí como copia previa.',
  bookshelf_sync_leaving_trash: 'a la papelera',
  bookshelf_sync_leaving_gone: 'eliminado para siempre',
  bookshelf_sync_leaving_agree: 'Quitarlos también aquí',
  bookshelf_sync_newer:
    'La biblioteca en línea la guardó una versión más reciente de Bookshelf. Recarga la página para actualizar esta.',
  bookshelf_sync_reload: 'Recargar la página',
  bookshelf_sync_too_big:
    'Tu biblioteca es demasiado grande para enviarla: comprimida, una copia puede tener 5 MB. Las notas y descripciones muy largas son lo que más ocupa.',
  bookshelf_sync_damaged:
    'La biblioteca en línea no se puede leer. La de este dispositivo puede ocupar su lugar.',
  bookshelf_sync_damaged_here:
    'Algo de esta biblioteca no se puede enviar. No ha cambiado nada, ni aquí ni en línea.',
  bookshelf_sync_busy:
    'Tu biblioteca no dejaba de cambiar mientras tanto. Inténtalo de nuevo en un momento.',
  bookshelf_sync_unavailable:
    'Ahora mismo no se puede contactar con el servidor. No se ha perdido nada: inténtalo más tarde.',
  bookshelf_sync_too_many:
    'Se ha alcanzado el límite de sincronización de un día. No se ha perdido nada: inténtalo mañana.',
  bookshelf_sync_signed_out:
    'Ya no has iniciado sesión. Vuelve a iniciarla para seguir sincronizando.',
  bookshelf_sync_elsewhere: 'Bookshelf ya está sincronizando en otra pestaña o ventana.',
  bookshelf_sync_failed:
    'Algo ha fallado al sincronizar. Inténtalo de nuevo; si vuelve a pasar, recarga la página.',
  bookshelf_sync_failed_copy:
    'No se ha podido guardar una copia previa de tu biblioteca de aquí, así que no ha cambiado nada.',
  bookshelf_sync_other:
    'La biblioteca de este dispositivo se sincroniza con otra cuenta, no con la que tienes iniciada. No se sincroniza nada hasta que decidas.',
  bookshelf_sync_other_how:
    'Para seguir con la otra cuenta, cierra sesión e inicia sesión con ella. O empieza con esta cuenta: los libros de aquí se le envían y se combinan con los que tiene.',
  bookshelf_sync_other_start: 'Dejarlo y empezar con esta cuenta',
  bookshelf_older_title: 'Libros de copias anteriores',
  bookshelf_older_how:
    'Mientras sincronizas, las copias anteriores de tu biblioteca siguen en línea unos días. Elige una para ver cuáles de sus libros faltan aquí. Los libros solo se añaden: nada de lo que hay aquí se cambia ni se quita.',
  bookshelf_older_looking: 'Buscando copias anteriores…',
  bookshelf_older_none: 'Todavía no hay copias anteriores en línea.',
  bookshelf_older_behind:
    'Otro dispositivo ha guardado algo más reciente que todavía no está aquí. Llega con «Sincronizar ahora».',
  bookshelf_older_only_newer:
    'Todavía no se puede mostrar nada anterior: lo que hay en línea es más reciente que la biblioteca de aquí, o es igual. Pulsa «Sincronizar ahora» y vuelve a mirar.',
  bookshelf_older_unknown_size:
    'Lo que este dispositivo ha guardado de la última sincronización no se puede leer, así que no se sabe si estos libros caben todavía. No se ha añadido nada. Pulsa primero «Sincronizar ahora».',
  bookshelf_older_reading: 'Leyendo la copia…',
  bookshelf_older_copy: 'Copia del {}',
  bookshelf_older_missing: 'Libros de la copia que no están aquí: {}',
  bookshelf_older_trash:
    'Los libros que aquí están en la papelera no aparecen en esta lista: la papelera tiene su propio «{}».',
  bookshelf_older_double: 'Quizá esté repetido: ya hay un libro parecido aquí o en la papelera.',
  bookshelf_older_add: 'Añadir a mi biblioteca: {}',
  bookshelf_older_added: 'Libros añadidos: {}',
  bookshelf_older_others: 'Otras copias',
  bookshelf_older_pruned: 'Esa copia ya no está en línea. Esta es la lista actual.',
  bookshelf_older_damaged: 'Esta copia no se puede leer. Elige otra.',
  bookshelf_older_newer:
    'Esta copia la guardó una versión más reciente de Bookshelf. Recarga la página para actualizar esta.',
  bookshelf_older_too_big:
    'Con estos libros, tu biblioteca sería demasiado grande para sincronizarse, así que no se ha añadido nada. Elige menos.',
  bookshelf_older_outdated:
    'Mientras tanto ha cambiado la cuenta o la sincronización de este dispositivo, así que no se ha hecho nada. Cierra esto y vuelve a abrirlo.',
  bookshelf_older_failed:
    'Algo ha fallado. Inténtalo de nuevo; si vuelve a pasar, recarga la página.',
  bookshelf_older_no_covers:
    'Estas copias no contienen portadas. También se pueden sincronizar: mira «Portadas» en la página de detrás.',
  bookshelf_coversync_title: 'Portadas',
  bookshelf_coversync_off:
    'Las portadas no se sincronizan. Actívalo para tenerlas también en tus otros dispositivos.',
  bookshelf_coversync_off_here:
    'La sincronización de portadas está desactivada en este dispositivo. Las portadas en línea siguen allí.',
  bookshelf_coversync_deleted:
    'Las portadas en línea se eliminaron. La sincronización de portadas está desactivada.',
  bookshelf_coversync_unconfirmed:
    'La sincronización de portadas está desactivada, pero no se pudo confirmar que las portadas en línea se hayan eliminado.',
  bookshelf_coversync_not_possible:
    'Solo las 40 primeras cuentas pueden sincronizar portadas, y la tuya no es una de ellas.',
  bookshelf_coversync_switch_on: 'Sincronizar también las portadas…',
  bookshelf_coversync_ask_title: '¿Sincronizar también las portadas?',
  bookshelf_coversync_ask_deleted:
    'Las portadas en línea se eliminaron en uno de tus dispositivos.',
  bookshelf_coversync_ask_body:
    'Se envían todas las portadas de este dispositivo, también tus propias fotos. Una foto que vino en una copia de seguridad puede contener cuándo y dónde se tomó; elegir o recortar una imagen de este dispositivo lo borra. Se quedan en Cloudflare junto a tus libros hasta que las elimines aquí o elimines la cuenta, también cuando quitas la portada a un libro.',
  bookshelf_coversync_ask_size: 'Por enviar: unos {} MB.',
  bookshelf_coversync_ask_day:
    'Por sí solo, este dispositivo mueve como máximo 10 MB de portadas al día.',
  bookshelf_coversync_ask_yes: 'Sincronizar portadas',
  bookshelf_coversync_counts: 'Portadas aquí: {}. En línea: {}.',
  bookshelf_coversync_room: 'Espacio usado en línea: {} de {} MB',
  bookshelf_coversync_switching: 'Activando…',
  bookshelf_coversync_on: 'La sincronización de portadas está activada.',
  bookshelf_coversync_running: 'Sincronizando portadas…',
  bookshelf_coversync_deleting: 'Eliminando las portadas en línea…',
  bookshelf_coversync_left: 'Aún por transferir: {} (unos {} MB)',
  bookshelf_coversync_get_all: 'Transferir todas las portadas ahora (unos {} MB)',
  bookshelf_coversync_stop_all: 'Detener la transferencia de portadas',
  bookshelf_coversync_all_done: 'Todas las portadas están sincronizadas.',
  bookshelf_coversync_stop: 'Dejar de sincronizar las portadas',
  bookshelf_coversync_delete: 'Eliminar las portadas en línea…',
  bookshelf_coversync_delete_title: '¿Eliminar las portadas en línea?',
  bookshelf_coversync_delete_body:
    'Las portadas en línea se eliminan. Cada dispositivo conserva las suyas, y la sincronización de portadas se desactiva en todos.',
  bookshelf_coversync_delete_yes: 'Eliminar',
  bookshelf_coversync_delete_done: 'Las portadas en línea se han eliminado.',
  bookshelf_coversync_today_server: 'Por hoy es suficiente. Las portadas siguen después del {}.',
  bookshelf_coversync_today_device:
    'Por sí solo, este dispositivo mueve como máximo 10 MB de portadas al día. El resto llega después del {}; «Transferir todas las portadas ahora» no espera.',
  bookshelf_coversync_space:
    'No hay suficiente espacio en este dispositivo. Libera espacio y pulsa «Transferir todas las portadas ahora».',
  bookshelf_coversync_full:
    'No queda espacio en línea. Eliminar las portadas en línea y volver a enviarlas libera también el espacio de los libros que ya no existen.',
  bookshelf_coversync_offline: 'Estás sin conexión. Las portadas siguen cuando vuelvas a tenerla.',
  bookshelf_coversync_elsewhere: 'Otra pestaña o ventana está sincronizando las portadas.',
  bookshelf_coversync_unavailable:
    'Ahora no se puede conectar con el servidor. Las portadas siguen más tarde.',
  bookshelf_coversync_busy:
    'Tus otros dispositivos también están sincronizando portadas. Inténtalo de nuevo en un momento.',
  bookshelf_coversync_failed:
    'Algo ha fallado con las portadas. Inténtalo de nuevo; si vuelve a pasar, recarga la página.',
  bookshelf_coversync_differ: 'Libros cuya portada aquí es distinta de la que hay en línea: {}',
  bookshelf_coversync_kept: 'Libros con portadas distintas que se dejan como están: {}',
  bookshelf_coversync_compare: 'Comparar',
  bookshelf_coversync_compare_title: 'Comparar las portadas',
  bookshelf_coversync_compare_how:
    'Elige qué portada tendrá cada libro. Nada cambia hasta que guardes tus elecciones.',
  bookshelf_coversync_all_online: 'Seleccionar las de en línea para todos',
  bookshelf_coversync_all_mine: 'Seleccionar las de este dispositivo para todos',
  bookshelf_coversync_all_left: 'Seleccionar «Dejarla como está» para todos',
  bookshelf_coversync_here: 'Aquí',
  bookshelf_coversync_online: 'En línea',
  bookshelf_coversync_alt_here: 'Portada aquí: {}',
  bookshelf_coversync_alt_online: 'Portada en línea: {}',
  bookshelf_coversync_pick_mine: 'Usar la de aquí',
  bookshelf_coversync_pick_online: 'Usar la de en línea',
  bookshelf_coversync_pick_left: 'Dejarla como está',
  bookshelf_coversync_apply: 'Guardar mis elecciones: {}',
  bookshelf_coversync_no_picture: 'No se puede mostrar esta imagen.',
  bookshelf_coversync_loading: 'Cargando las imágenes…',
  bookshelf_coversync_not_loaded: 'No se han podido cargar las imágenes.',
  bookshelf_coversync_changed:
    'Algo ha cambiado entretanto y no se ha respondido nada. Vuelve a mirar.',
  bookshelf_coversync_counted:
    'Algo ha cambiado entretanto: han contado {} de {} respuestas. Vuelve a mirar las demás.',
  bookshelf_coversync_size_failed: 'No se pudo calcular cuánto se enviaría.',
  bookshelf_coversync_counts_here: 'Portadas aquí: {}.',
  bookshelf_coversync_selected: 'Seleccionado para {} libros: {}',
  bookshelf_coversync_previous: 'Libros anteriores',
  bookshelf_coversync_next: 'Libros siguientes',
  bookshelf_coversync_range: '{} a {} de {}',
  bookshelf_coversync_saving: 'Guardando tus elecciones…',
  bookshelf_coversync_counting: 'Calculando cuánto se enviaría…',
  bookshelf_coversync_selected_one: 'Seleccionado para 1 libro: {}',
  bookshelf_coversync_unseen_one: 'Entre ellos hay 1 libro que no has mirado.',
  bookshelf_coversync_unseen: 'Entre ellos hay {} libros que no has mirado.',
  bookshelf_coversync_dropped_one: '1 de tus elecciones ya no sirve y se ha quitado.',
  bookshelf_coversync_dropped: '{} de tus elecciones ya no sirven y se han quitado.',
  bookshelf_coversync_book_of: '{}, {} de {}',
  bookshelf_coversync_answered: 'Tu elección se ha guardado.',
  bookshelf_coversync_exceptions: 'Libros cuya portada no se sincroniza: {}',
  bookshelf_coversync_show: 'Mostrar los libros',
  bookshelf_coversync_hide: 'Ocultar los libros',
  bookshelf_coversync_why_too_big: 'La imagen supera 1 MB.',
  bookshelf_coversync_why_unsupported: 'Este navegador no puede leer la imagen.',
  bookshelf_coversync_why_removed: 'Quitaste la portada aquí.',
  bookshelf_coversync_why_unusable: 'La portada en línea no se puede mostrar aquí.',
  bookshelf_coversync_why_full: 'No queda espacio en línea.',
  bookshelf_coversync_missing:
    'Libros sin portada en este dispositivo: {}. La aplicación puede buscarlas en internet.',
};
