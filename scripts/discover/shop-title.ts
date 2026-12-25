// The title of a book as a shop writes it, without what only advertises the edition:
// "Kin: Oprah's Book Club", "It (versione italiana)". A suggestion that is added for later keeps
// its title in the reader's library.

/** These are other books than the usual edition, so the reader should see it. */
const TELLING =
  /abridged|abrevia|abrég|ridott|gekürzt|bilingu|bilingü|zweisprachig|illustr|ilustr/iu;

/** "(Enhanced Edition)", "(Edizione italiana)", "(e-book)": brackets with an edition and few words. */
const EDITION =
  /\s*\((?:[\p{L}\d'’-]+ ){0,3}(?:edition|edizione|edici[oó]n|[ée]dition|ausgabe|version|versione|versión|e-?book)(?: [\p{L}\d'’-]+){0,4}\)$/iu;

/** Without brackets only what cannot be a part of the title. */
const BARE_EDITION =
  /(?:\s*:|\s+[-–—])\s+(?:enhanced edition|e-?book|(?:version|[ée]dition) française|(?:versione|edizione) italiana|(?:versión|edición) española|deutsche ausgabe)$/iu;

const BOOK_CLUB =
  /(?:\s*:\s*|\s+[-–—]\s+|\s*\()(?:an? )?(?:(?:reese|oprah)['’]s book club(?: pick)?|gma book club pick|read with jenna(?: book club)? pick)\)?$/iu;

const PRIZE =
  /\s*\([^()]*\b(?:prize|award|medal)s?\b[^()]*\b(?:winner|winning|finalist|shortlisted|longlisted)\b[^()]*\)$/iu;

export function withoutAdvertising(title: string): string {
  let text = title.trim();
  for (;;) {
    const edition = EDITION.exec(text)?.[0] ?? '';
    const shorter = (TELLING.test(edition) ? text : text.replace(EDITION, ''))
      .replace(BARE_EDITION, '')
      .replace(BOOK_CLUB, '')
      .replace(PRIZE, '')
      .trim();
    if (shorter === text || shorter === '') return text;
    text = shorter;
  }
}
