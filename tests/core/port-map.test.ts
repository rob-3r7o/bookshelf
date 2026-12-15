import { describe, expect, it } from 'vitest';

// scripts/port-map.mjs has no type declarations; load it through a variable URL.
interface PortMap {
  leadingComment(source: string): string;
  portMentions(comment: string): { dartPath: string; partial: boolean }[];
  defaults(
    dartPath: string,
    info: { files: string[]; partial: boolean; targetExists: boolean },
  ): [string, string];
  resolveRow(
    generated: [string, string],
    prior?: { status: string; notes: string },
  ): { status: string; notes: string; manual: boolean };
  readExistingRows(markdown: string): Map<string, { status: string; notes: string }>;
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
