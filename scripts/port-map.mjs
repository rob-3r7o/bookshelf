// Generates docs/port-map.md: every file under the Openreads Dart `lib/` directory, its TypeScript
// target, and a status. Run `node scripts/port-map.mjs` (OPENREADS_LIB points at the Dart lib dir
// when it is not at ../openreads/lib).
//
// Status comes from the TypeScript sources: every file under src/ whose leading comment block says
// "Port of lib/<path>.dart" (or "Storage half of", "the ... parts of", ...) is the port of that Dart
// file; a Dart file whose computed target exists is ported too. Plan labels ("Phase 1", ...) only
// apply to Dart files that are not ported yet. A mention that is qualified as part/parts/half/path(s)/
// only/so far/later/comes with, or "Port of the <subset> of", makes the status "partial". To keep a
// row unchanged on regeneration, edit it and put "(manual)" at the end of its Notes (the script adds
// the mark itself when it finds a hand-edited row).
import { access, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dartRoot = path.resolve(process.env.OPENREADS_LIB || path.join(root, '../openreads/lib'));
const defaultOutput = path.join(root, 'docs/port-map.md');

export const MANUAL_MARK = ' (manual)';

/** Notes written by earlier versions of this script: rows starting with one are never manual. */
export const GENERATED_NOTE_PREFIXES = [
  'Planned in plans/phase-1.md',
  'Core file planned for port',
  'Core model port planned',
  'Ported in Phase 0',
  'Source header identifies',
  'Computed TypeScript target exists',
  'State store;',
  'Statistics model;',
  'Themes and localization;',
  'Developer tools;',
  'App shell;',
  'UI screen',
  // Phrasings of the intermediate versions of this script.
  'Core model;',
  'Data operations are in Phase 1',
  'Used by application state',
  'First used by application state',
];

async function filesUnder(dir, extensions, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory())
      files.push(...(await filesUnder(path.join(dir, entry.name), extensions, relative)));
    else if (entry.isFile() && extensions.some((e) => entry.name.endsWith(e))) files.push(relative);
  }
  return files;
}

function kebab(value) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replaceAll('_', '-')
    .toLowerCase();
}

export function tsPath(dartPath) {
  return dartPath
    .replace(/^main\.dart$/, 'main.tsx')
    .replace(/\.dart$/, '.ts')
    .split('/')
    .map(kebab)
    .join('/')
    .replace(/^/, 'src/');
}

const phaseOne = new Set([
  'database/database_controler.dart',
  'resources/repository.dart',
  'resources/open_library_service.dart',
  'resources/connectivity_service.dart',
  'core/helpers/backup/csv_import_openreads.dart',
  'core/helpers/backup/csv_import_goodreads.dart',
  'core/helpers/backup/csv_import_storygraph.dart',
  'core/helpers/backup/csv_import_bookwyrm.dart',
  'core/helpers/backup/csv_export.dart',
  'core/helpers/backup/backup_import.dart',
  'model/book_from_backup_v3.dart',
  'model/year_from_backup_v3.dart',
  'model/ol_search_result.dart',
  'model/ol_edition_result.dart',
  'model/ol_work_result.dart',
  'model/ol_author_result.dart',
]);

const platformReasons = new Map([
  [
    'core/helpers/old_android_http_overrides.dart',
    'Android-only HTTP override; browsers enforce transport policy.',
  ],
  [
    'core/helpers/cross_platform/alert_dialog.dart',
    'Flutter platform dialog wrapper; web dialogs are implemented in the UI layer.',
  ],
  [
    'ui/welcome_screen/widgets/migration_notification.dart',
    'Notice of the v1 to v2 migration, which is not ported.',
  ],
  [
    'ui/welcome_screen/widgets/widgets.dart',
    'Export list of the welcome widgets; they are in welcome-screen.tsx.',
  ],
]);

/** Files only the developer screen uses (Phase 5). */
const developerFiles = new Set([
  'model/generated_cover.dart',
  'core/constants/developer_strings.dart',
  'core/constants/enums/developer_preset.dart',
]);

/** Cubits whose data operations are in Repository (Phase 1); the state parts come with Phase 2. */
const dataPartsOnly = new Map([
  [
    'logic/cubit/book_cubit.dart',
    'Data operations ported in src/resources/repository.ts; state store ported in src/logic/cubit/book-cubit.ts.',
  ],
  [
    'logic/cubit/edit_book_cubit.dart',
    'Cover/data operations ported in src/resources/repository.ts; state store ported in src/logic/cubit/edit-book-cubit.ts.',
  ],
]);

/** Where the data parts of those cubits live, for the TS path column. */
const dataPartsTarget = 'src/resources/repository.ts';

/**
 * The text of the leading comment block of a TypeScript source (consecutive `//` lines or one
 * block comment), as one line.
 */
export function leadingComment(source) {
  const lines = source.split('\n');
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  const block = [];
  if (lines[i]?.trim().startsWith('/*')) {
    for (; i < lines.length; i++) {
      block.push(lines[i]);
      if (lines[i].includes('*/')) break;
    }
  } else {
    while (i < lines.length && lines[i].trim().startsWith('//')) block.push(lines[i++]);
  }
  return block
    .map((line) =>
      line
        .replace(/^\s*(?:\/\*+|\*\/|\*|\/\/)\s?/, '')
        .replace(/\*\/\s*$/, '')
        .trim(),
    )
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Words that say a port covers only some of the Dart file. */
const QUALIFIER = /\b(?:parts?|half|paths?|only|so far|later|comes with)\b/i;

/**
 * The Dart files a leading comment says this TypeScript file ports: `[{ dartPath, partial }]`,
 * `dartPath` relative to lib/. A mention is partial when the words before it ("Storage half of",
 * "the data-writing parts of", "Port of the text helpers in") or a parenthesis after it
 * ("(persistence parts; ...)") say so. Comments without a port/part/half word give nothing.
 */
export function portMentions(comment) {
  if (!/\b(?:port|ported|half|parts?|paths?)\b/i.test(comment)) return [];
  const mentions = [];
  let previousEnd = 0;
  for (const match of comment.matchAll(/(?<![\w/])(?:openreads\/)?lib\/([\w./-]+?\.dart)/g)) {
    const before = comment.slice(Math.max(previousEnd, match.index - 80), match.index);
    const after = comment.slice(match.index + match[0].length).match(/^\s*\(([^)]*)\)/)?.[1] ?? '';
    const partial =
      QUALIFIER.test(before) || /\bport of the\b/i.test(before) || QUALIFIER.test(after);
    mentions.push({ dartPath: match[1], partial });
    previousEnd = match.index + match[0].length;
  }
  return mentions;
}

/**
 * Status and notes of one Dart file.
 * `info`: `{ files: string[] (TS files whose header ports it), partial: boolean,
 * targetExists: boolean (the computed TS target exists), target?: string (that target, when it is
 * not the plain `.ts` path) }`.
 */
export function defaults(dartPath, info) {
  const target = info.target ?? tsPath(dartPath);
  if (platformReasons.has(dartPath)) return ['not needed on web', platformReasons.get(dartPath)];
  // Ported (or partially ported) code always wins over the plan labels below.
  if (dataPartsOnly.has(dartPath))
    return [
      'partial',
      info.files.length > 0
        ? `Data operations ported in ${info.files.join(', ')}; state store ${info.targetExists ? 'ported' : 'planned for Phase 2'}${info.targetExists ? ` in ${target}` : ''}.`
        : dataPartsOnly.get(dartPath),
    ];
  if (info.files.length > 0)
    return [
      info.partial ? 'partial' : 'ported',
      `Source header identifies ${info.partial ? 'partial ' : ''}port in ${info.files.join(', ')}.`,
    ];
  if (/^main\.dart$/.test(dartPath)) return ['Phase 2 (app shell)', `App shell; target ${target}.`];
  if (info.targetExists) return ['ported', `Computed TypeScript target exists: ${target}.`];

  // Plan labels, for files that are not ported yet. "Phase 1" is only for files plans/phase-1.md names.
  if (dartPath.startsWith('logic/bloc/') || dartPath.startsWith('logic/cubit/'))
    return ['Phase 2+ (state store)', `State store; target ${target}.`];
  if (['model/book_read_stat.dart', 'model/book_yearly_stat.dart'].includes(dartPath))
    return ['Phase 4', `Statistics model; target ${target}.`];
  if (
    dartPath.startsWith('core/themes/') ||
    /locale|app_language/i.test(dartPath) ||
    dartPath === 'generated/locale_keys.g.dart'
  )
    return ['Phase 5', `Themes and localization; target ${target}.`];
  if (dartPath.startsWith('core/helpers/developer/') || developerFiles.has(dartPath))
    return ['Phase 5 (developer screen)', `Developer tools; target ${target}.`];
  if (phaseOne.has(dartPath)) return ['Phase 1', `Planned in plans/phase-1.md; target ${target}.`];
  if (dartPath.startsWith('ui/')) return ['Phase 2–5', `UI screen or widget; target ${target}.`];
  if (/enum|constant/i.test(dartPath))
    return ['Phase 2+', `Used by application state; target ${target}.`];
  return ['Phase 2+', `First used by application state or screens; target ${target}.`];
}

/** Adds the ports a TS file's header names to `portedBy` (Dart path -> `{ files, partial }`). */
export function addMentions(portedBy, tsFile, mentions, known) {
  for (const { dartPath, partial } of mentions) {
    if (!known.has(dartPath)) continue;
    const entry = portedBy.get(dartPath) ?? { files: [], partial: false };
    if (!entry.files.includes(tsFile)) entry.files.push(tsFile);
    entry.partial ||= partial; // any partial mention makes the Dart file partial
    portedBy.set(dartPath, entry);
  }
}

/**
 * True for Notes this script (or an earlier version of it) wrote: a known generated phrase, or a
 * fixed text it produces (platform reasons, data-parts notes).
 */
export function isGeneratedNote(notes) {
  return (
    GENERATED_NOTE_PREFIXES.some((prefix) => notes.startsWith(prefix)) ||
    /^Data operations ported in .*; state store (?:planned for Phase 2|ported in .+)\.(?: \(manual\))?$/.test(
      notes,
    ) ||
    /^Cover\/data operations ported in .*; state store (?:planned for Phase 2|ported in .+)\.(?: \(manual\))?$/.test(
      notes,
    ) ||
    /^Data operations ported in .*; state store planned for Phase 2\.$/.test(notes) ||
    /^Cover\/data operations ported in .*; state store planned for Phase 2\.$/.test(notes) ||
    [...platformReasons.values(), ...dataPartsOnly.values()].includes(notes)
  );
}

/**
 * Keeps a row from the previous document only when it was edited by hand: its Notes end with the
 * "(manual)" mark, or they are not generated text and differ from what `defaults` gives now.
 * `alternatives` are other `[status, notes]` pairs the current rules can produce for this file
 * (for another ported state); a prior row equal to one of them was generated too, so rewording
 * the generated text never turns old rows into "manual" ones. Returns `{ status, notes, manual }`.
 */
export function resolveRow(generated, priorRow, alternatives = []) {
  const [status, notes] = generated;
  if (!priorRow) return { status, notes, manual: false };
  if (priorRow.notes.endsWith(MANUAL_MARK))
    return { status: priorRow.status, notes: priorRow.notes, manual: true };
  const differs = priorRow.status !== status || priorRow.notes !== notes;
  const wasGenerated =
    isGeneratedNote(priorRow.notes) ||
    alternatives.some(([s, n]) => s === priorRow.status && n === priorRow.notes);
  if (!wasGenerated && differs)
    return { status: priorRow.status, notes: priorRow.notes + MANUAL_MARK, manual: true };
  return { status, notes, manual: false };
}

export function readExistingRows(markdown) {
  const rows = new Map();
  for (const line of markdown.split('\n')) {
    if (!line.startsWith('|') || line.includes('Dart path') || /^\|\s*[-| ]+\|$/.test(line))
      continue;
    const cells = line
      .split(/(?<!\\)\|/)
      .slice(1, -1)
      .map((cell) => cell.trim().replaceAll('\\|', '|'));
    if (cells.length === 4) rows.set(cells[0], { status: cells[2], notes: cells[3] });
  }
  return rows;
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * Writes the port map. Options (all default to the repository's): `dartRoot`, `srcRoot`,
 * `output`. The previous document at `output` is read for hand-edited rows.
 */
export async function generate({
  dartRoot: dartDir = dartRoot,
  srcRoot = path.join(root, 'src'),
  output = defaultOutput,
} = {}) {
  if (!(await exists(dartDir))) {
    throw new Error(
      `Openreads Dart library not found at ${dartDir}. Set OPENREADS_LIB to the directory containing the Dart lib files.`,
    );
  }
  const dartPaths = (await filesUnder(dartDir, ['.dart'])).sort();
  const known = new Set(dartPaths);

  // Which TypeScript files port which Dart files, from their leading comments.
  const portedBy = new Map();
  for (const file of (await filesUnder(srcRoot, ['.ts', '.tsx'])).sort()) {
    const source = await readFile(path.join(srcRoot, file), 'utf8');
    addMentions(portedBy, `src/${file}`, portMentions(leadingComment(source)), known);
  }

  const prior = await readFile(output, 'utf8').catch(() => '');
  const priorRows = readExistingRows(prior);

  const rows = [];
  for (const relativePath of dartPaths) {
    const plain = tsPath(relativePath);
    const plainTsx = plain.replace(/\.ts$/, '.tsx');
    // A component may be the .tsx variant of the computed path: show the file that exists.
    const computed =
      !(await exists(path.join(root, plain))) && (await exists(path.join(root, plainTsx)))
        ? plainTsx
        : plain;
    const targetExists = await exists(path.join(root, computed));
    const mapped = portedBy.get(relativePath);
    const info = {
      files: mapped?.files ?? [],
      partial: mapped?.partial ?? false,
      targetExists,
      target: computed,
    };
    const dartCell = `lib/${relativePath}`;
    const { status, notes } = resolveRow(
      defaults(relativePath, info),
      priorRows.get(dartCell) ?? priorRows.get(relativePath),
      [
        defaults(relativePath, { files: [], partial: false, targetExists: false }),
        defaults(relativePath, { files: [], partial: false, targetExists: true }),
      ],
    );
    rows.push({
      dartPath: dartCell,
      tsPath:
        info.files.length > 0
          ? info.files.join(', ')
          : dataPartsOnly.has(relativePath)
            ? dataPartsTarget
            : computed,
      status,
      notes,
    });
  }

  const markdown = [
    '# Dart → TypeScript port map',
    '',
    'Generated by `node scripts/port-map.mjs`. Status is derived from the leading comments of the TypeScript sources ("Port of lib/…") and computed targets. Put "(manual)" at the end of Notes to keep a row unchanged.',
    '',
    '| Dart path | TS path | Status | Notes |',
    '| --- | --- | --- | --- |',
    ...rows.map(
      ({ dartPath, tsPath: target, status, notes }) =>
        `| ${dartPath} | ${target} | ${status} | ${notes.replaceAll('|', '\\|')} |`,
    ),
    '',
  ].join('\n');
  await writeFile(output, markdown);
  await new Promise((resolve, reject) => {
    const prettier = spawn(
      'npx',
      ['prettier', '--config', path.join(root, '.prettierrc'), '--write', output],
      { cwd: root, stdio: 'inherit' },
    );
    prettier.on('error', reject);
    prettier.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`prettier exited with code ${code}`)),
    );
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await generate();
}
