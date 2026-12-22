import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// scripts/port-map.mjs has no type declarations; load it through a variable URL.
interface PortMap {
  leadingComment(source: string): string;
  portMentions(comment: string): { dartPath: string; partial: boolean }[];
  defaults(
    dartPath: string,
    info: { files: string[]; partial: boolean; targetExists: boolean; target?: string },
  ): [string, string];
  resolveRow(
    generated: [string, string],
    prior?: { status: string; notes: string },
    alternatives?: [string, string][],
  ): { status: string; notes: string; manual: boolean };
  readExistingRows(markdown: string): Map<string, { status: string; notes: string }>;
  addMentions(
    portedBy: Map<string, { files: string[]; partial: boolean }>,
    tsFile: string,
    mentions: { dartPath: string; partial: boolean }[],
    known: Set<string>,
  ): void;
  isGeneratedNote(notes: string): boolean;
  generate(options: { dartRoot?: string; srcRoot?: string; output?: string }): Promise<void>;
}
const url = new URL('../../scripts/port-map.mjs', import.meta.url).href;
const pm = (await import(/* @vite-ignore */ url)) as PortMap;

const none = { files: [], partial: false, targetExists: false };
const mentions = (header: string) => pm.portMentions(pm.leadingComment(header));

describe('port-map: headers', () => {
  it('reads the leading // block and stops at code', () => {
    const src =
      '// Port of lib/model/reading.dart\n//\n// more\nimport x from "y";\n// not a header\n';
    expect(pm.leadingComment(src)).toBe('Port of lib/model/reading.dart more');
  });

  it('reads a leading block comment', () => {
    const src = '/**\n * Port of lib/model/a.dart\n * second line\n */\nconst x = 1;';
    expect(pm.leadingComment(src)).toBe('Port of lib/model/a.dart second line');
  });

  it('whole ports', () => {
    expect(mentions('// Port of lib/model/reading.dart\n')).toEqual([
      { dartPath: 'model/reading.dart', partial: false },
    ]);
    expect(
      mentions('// Port of lib/database/database_controler.dart (upstream name kept)\n'),
    ).toEqual([{ dartPath: 'database/database_controler.dart', partial: false }]);
  });

  it('partial ports: half, parts, "the ... of", paths, parenthesis', () => {
    expect(
      mentions('// Storage half of lib/logic/bloc/challenge_bloc/challenge_bloc.dart.'),
    ).toEqual([{ dartPath: 'logic/bloc/challenge_bloc/challenge_bloc.dart', partial: true }]);
    expect(
      mentions('// Port of the text helpers in lib/core/helpers/helpers.dart (the UI rest later)'),
    ).toEqual([{ dartPath: 'core/helpers/helpers.dart', partial: true }]);
    expect(
      mentions('// Port of the v5 path of lib/core/helpers/backup/backup_import.dart, made safe'),
    ).toEqual([{ dartPath: 'core/helpers/backup/backup_import.dart', partial: true }]);
    expect(
      mentions('// Port of lib/model/book.dart (persistence parts; covers elsewhere).'),
    ).toEqual([{ dartPath: 'model/book.dart', partial: true }]);
  });

  it('several Dart files in one header: only the qualified mention is partial', () => {
    expect(
      mentions(
        '// Port of lib/resources/repository.dart, plus the data-writing parts of\n// lib/logic/cubit/book_cubit.dart that have no repository equivalent.',
      ),
    ).toEqual([
      { dartPath: 'resources/repository.dart', partial: false },
      { dartPath: 'logic/cubit/book_cubit.dart', partial: true },
    ]);
  });

  it('accepts the openreads/lib/ prefix and ignores comments that are not about a port', () => {
    expect(mentions('// Port of openreads/lib/ui/x/y.dart.')).toEqual([
      { dartPath: 'ui/x/y.dart', partial: false },
    ]);
    expect(mentions('// Reads lib/model/reading.dart output for the tests.')).toEqual([]);
    expect(
      mentions('// Shared pieces of the backup format (lib/core/helpers/backup/backup_*.dart).'),
    ).toEqual([]);
  });
});

describe('port-map: status derivation', () => {
  it('ported code wins over plan labels', () => {
    for (const p of [
      'core/helpers/backup/csv_import_goodreads.dart',
      'resources/repository.dart',
      'model/ol_search_result.dart',
      'ui/some_screen.dart',
    ]) {
      const [status, notes] = pm.defaults(p, {
        files: ['src/x.ts'],
        partial: false,
        targetExists: true,
      });
      expect(status).toBe('ported');
      expect(notes).toBe('Source header identifies port in src/x.ts.');
    }
    expect(
      pm.defaults('core/helpers/helpers.dart', {
        files: ['src/h.ts'],
        partial: true,
        targetExists: true,
      })[0],
    ).toBe('partial');
  });

  it('an existing computed target counts as ported, except for main.dart', () => {
    expect(
      pm.defaults('core/helpers/backup/backup_general.dart', { ...none, targetExists: true }),
    ).toEqual([
      'ported',
      'Computed TypeScript target exists: src/core/helpers/backup/backup-general.ts.',
    ]);
    expect(pm.defaults('main.dart', { ...none, targetExists: true })[0]).toBe(
      'Phase 2 (app shell)',
    );
  });

  it('names the .tsx file when that is the target that exists', () => {
    const target = 'src/ui/trash-screen/trash-screen.tsx';
    expect(
      pm.defaults('ui/trash_screen/trash_screen.dart', { ...none, targetExists: true, target }),
    ).toEqual(['ported', `Computed TypeScript target exists: ${target}.`]);
  });

  it('plan labels apply only to files that are not ported', () => {
    expect(pm.defaults('core/helpers/backup/csv_import_goodreads.dart', none)[0]).toBe('Phase 1');
    expect(pm.defaults('logic/bloc/challenge_bloc/challenge_event.dart', none)[0]).toBe(
      'Phase 2+ (state store)',
    );
    expect(pm.defaults('model/book_read_stat.dart', none)[0]).toBe('Phase 4');
    expect(pm.defaults('core/themes/app_theme.dart', none)[0]).toBe('Phase 5');
    expect(pm.defaults('ui/books_screen/books_screen.dart', none)[0]).toBe('Phase 2–5');
    expect(pm.defaults('core/helpers/old_android_http_overrides.dart', none)[0]).toBe(
      'not needed on web',
    );
  });

  it('book_cubit and edit_book_cubit are partial (data parts only), ported or not', () => {
    expect(
      pm.defaults('logic/cubit/book_cubit.dart', {
        files: ['src/resources/repository.ts'],
        partial: true,
        targetExists: false,
      })[0],
    ).toBe('partial');
    expect(pm.defaults('logic/cubit/edit_book_cubit.dart', none)[0]).toBe('partial');
    expect(pm.defaults('logic/cubit/current_book_cubit.dart', none)[0]).toBe(
      'Phase 2+ (state store)',
    );
  });
});

describe('port-map: manual rows', () => {
  const generated: [string, string] = ['ported', 'Source header identifies port in src/x.ts.'];

  it('no prior row: the generated values', () => {
    expect(pm.resolveRow(generated)).toEqual({
      status: 'ported',
      notes: generated[1],
      manual: false,
    });
  });

  it('rows written by earlier versions of the script are never manual', () => {
    for (const notes of [
      'Planned in plans/phase-1.md; target src/x.ts.',
      'Core file planned for port; target src/x.ts.',
      'Core model port planned; target src/x.ts.',
      'Ported in Phase 0: src/x.ts.',
      'Source header identifies port of lib/x.dart.',
      'Computed TypeScript target exists: src/x.ts.',
      'State store; target src/x.ts.',
      'Statistics model; target src/x.ts.',
      'Themes and localization; target src/x.ts.',
      'Developer tools; target src/x.ts.',
      'App shell; target src/main.tsx.',
      'UI screen or widget; target src/x.ts.',
    ]) {
      const r = pm.resolveRow(generated, { status: 'Phase 1', notes });
      expect(r).toEqual({ status: 'ported', notes: generated[1], manual: false });
    }
  });

  it('a hand-edited row is kept and marked "(manual)"', () => {
    const r = pm.resolveRow(generated, {
      status: 'not needed on web',
      notes: 'Replaced by the browser.',
    });
    expect(r).toEqual({
      status: 'not needed on web',
      notes: 'Replaced by the browser. (manual)',
      manual: true,
    });
  });

  it('a row marked "(manual)" stays as it is, and the result is stable', () => {
    const prior = { status: 'partial', notes: 'Only the reader. (manual)' };
    const first = pm.resolveRow(generated, prior);
    expect(first).toEqual({ ...prior, manual: true });
    expect(pm.resolveRow(generated, { status: first.status, notes: first.notes })).toEqual(first);
  });

  it('a row identical to the generated values is not manual', () => {
    expect(pm.resolveRow(generated, { status: generated[0], notes: generated[1] }).manual).toBe(
      false,
    );
  });

  it('table rows are parsed with escaped pipes', () => {
    const md =
      '| Dart path | TS path | Status | Notes |\n| --- | --- | --- | --- |\n| lib/a.dart | src/a.ts | ported | split on a\\|b not here |\n';
    expect(pm.readExistingRows(md).get('lib/a.dart')).toEqual({
      status: 'ported',
      notes: 'split on a|b not here',
    });
  });
});

describe('port-map: qualifiers and merging', () => {
  it('"only", "so far", "later" and "comes with" make a port partial', () => {
    expect(
      mentions(
        '// Port of lib/core/constants/enums/enums.dart (only the enums needed by the data layer so far).',
      ),
    ).toEqual([{ dartPath: 'core/constants/enums/enums.dart', partial: true }]);
    expect(
      mentions(
        '// Port of lib/model/reading_time.dart (toString/i18n comes with the UI in a later phase).',
      ),
    ).toEqual([{ dartPath: 'model/reading_time.dart', partial: true }]);
    expect(mentions('// Port of lib/model/a.dart (the models so far)')).toEqual([
      { dartPath: 'model/a.dart', partial: true },
    ]);
    expect(mentions('// Only the reader is a port of lib/model/a.dart')).toEqual([
      { dartPath: 'model/a.dart', partial: true },
    ]);
  });

  it('plain whole-file headers stay whole', () => {
    expect(mentions('// Port of lib/model/a.dart: the whole file, with extra tests.')).toEqual([
      { dartPath: 'model/a.dart', partial: false },
    ]);
  });

  it('the path must not be part of a longer path', () => {
    expect(mentions('// Port of third_party/lib/model/a.dart')).toEqual([]);
    expect(mentions('// Port of openreads/lib/model/a.dart')).toEqual([
      { dartPath: 'model/a.dart', partial: false },
    ]);
  });

  it('two TS files for one Dart file: all files listed, any partial mention wins', () => {
    const known = new Set(['model/a.dart']);
    const map = new Map<string, { files: string[]; partial: boolean }>();
    pm.addMentions(map, 'src/model/a.ts', [{ dartPath: 'model/a.dart', partial: false }], known);
    expect(map.get('model/a.dart')).toEqual({ files: ['src/model/a.ts'], partial: false });
    pm.addMentions(
      map,
      'src/model/a-extra.ts',
      [{ dartPath: 'model/a.dart', partial: true }],
      known,
    );
    pm.addMentions(
      map,
      'src/model/a-extra.ts',
      [{ dartPath: 'model/a.dart', partial: true }],
      known,
    );
    pm.addMentions(
      map,
      'src/model/b.ts',
      [{ dartPath: 'model/unknown.dart', partial: false }],
      known,
    );
    expect(map.get('model/a.dart')).toEqual({
      files: ['src/model/a.ts', 'src/model/a-extra.ts'],
      partial: true,
    });
    expect(map.size).toBe(1);
  });
});

describe('port-map: plan labels', () => {
  it('"Phase 1" only for files plans/phase-1.md names', () => {
    expect(pm.defaults('model/ol_work_result.dart', none)[0]).toBe('Phase 1');
    expect(pm.defaults('model/some_unplanned_model.dart', none)[0]).toBe('Phase 2+');
    expect(pm.defaults('logic/cubit/book_cubit.dart', none)[0]).toBe('partial');
  });

  it('developer-only files are Phase 5 (developer screen)', () => {
    for (const p of [
      'model/generated_cover.dart',
      'core/constants/developer_strings.dart',
      'core/constants/enums/developer_preset.dart',
      'core/helpers/developer/book_generator.dart',
    ]) {
      expect(pm.defaults(p, none)[0], p).toBe('Phase 5 (developer screen)');
    }
  });
});

describe('port-map: generated notes are never manual', () => {
  it('the fixed texts of dataPartsOnly and platform rows round-trip', () => {
    for (const p of [
      'logic/cubit/book_cubit.dart',
      'logic/cubit/edit_book_cubit.dart',
      'core/helpers/old_android_http_overrides.dart',
    ]) {
      const generated = pm.defaults(p, none);
      const md = `| Dart path | TS path | Status | Notes |\n| --- | --- | --- | --- |\n| lib/${p} | x | ${generated[0]} | ${generated[1]} |\n`;
      const prior = pm.readExistingRows(md).get(`lib/${p}`)!;
      expect(pm.isGeneratedNote(prior.notes)).toBe(true);
      expect(pm.resolveRow(generated, prior)).toEqual({
        status: generated[0],
        notes: generated[1],
        manual: false,
      });
    }
  });

  it('an old row equal to another state the rules can produce is not manual after rewording', () => {
    const reworded: [string, string] = ['ported', 'New wording.'];
    const old = { status: 'Phase 2+', notes: 'Some earlier wording of the label.' };
    expect(pm.resolveRow(reworded, old).manual).toBe(true);
    expect(
      pm.resolveRow(reworded, old, [['Phase 2+', 'Some earlier wording of the label.']]).manual,
    ).toBe(false);
  });
});

const dartLib = path.resolve(import.meta.dirname, '../../../openreads/lib');
describe.skipIf(!existsSync(dartLib))('port-map: committed document', () => {
  it('regenerating gives exactly docs/port-map.md', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'port-map-'));
    try {
      const output = path.join(dir, 'port-map.md');
      await pm.generate({ dartRoot: dartLib, output });
      const committed = await readFile(
        path.resolve(import.meta.dirname, '../../docs/port-map.md'),
        'utf8',
      );
      expect(await readFile(output, 'utf8')).toBe(committed);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('has no manual rows and no "Phase 1" row that is ported', async () => {
    const md = await readFile(path.resolve(import.meta.dirname, '../../docs/port-map.md'), 'utf8');
    for (const [dartPath, row] of pm.readExistingRows(md)) {
      expect(row.notes.endsWith('(manual)'), dartPath).toBe(false);
      if (row.status === 'Phase 1')
        expect(row.notes, dartPath).toMatch(/^Planned in plans\/phase-1\.md/);
    }
  });
});
