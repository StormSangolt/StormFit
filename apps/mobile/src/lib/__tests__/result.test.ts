import { APP_ERRORS, CodedError, type AppError } from '@/lib/result';
import { type LogEntry, setLogSink } from '@/lib/log';
import { reportScreenError } from '@/lib/screenError';
import { WORKOUT_ERRORS } from '@/modules/workout';

declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { existsSync, readdirSync } = require('node:fs') as {
  existsSync: (path: string) => boolean;
  readdirSync: (path: string) => string[];
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { join } = require('node:path') as { join: (...parts: string[]) => string };

const MODULES_DIR = join(__dirname, '../../modules');

/** Every module's errors.ts, discovered from the directory so new modules are covered automatically. */
function moduleErrorLists(): Record<string, AppError>[] {
  return readdirSync(MODULES_DIR)
    .sort()
    .flatMap((name) => {
      const errorsPath = join(MODULES_DIR, name, 'errors.ts');
      if (!existsSync(errorsPath)) return [];
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const exports = require(errorsPath) as Record<string, unknown>;
      const lists = Object.entries(exports)
        .filter(([exportName]) => exportName.endsWith('_ERRORS'))
        .map(([, list]) => list as Record<string, AppError>);
      if (lists.length === 0) throw new Error(`No *_ERRORS export in ${errorsPath}`);
      return lists;
    });
}

const ALL: Record<string, AppError>[] = [APP_ERRORS, ...moduleErrorLists()];

describe('1.18 error codes', () => {
  const codes = ALL.flatMap((list) => Object.values(list).map((e) => e.code));

  it('discovers every module errors.ts file', () => {
    const withErrors = readdirSync(MODULES_DIR).filter((name) => existsSync(join(MODULES_DIR, name, 'errors.ts')));
    expect(withErrors.length).toBeGreaterThan(0);
    expect(moduleErrorLists()).toHaveLength(withErrors.length);
    expect(codes).toContain(WORKOUT_ERRORS.setNotFound.code);
  });

  it('are unique', () => {
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('follow SP-<MODULE>-<NNN> and have a meaning', () => {
    for (const list of ALL) {
      for (const e of Object.values(list)) {
        expect(e.code).toMatch(/^SP-[A-Z]+-\d{3}$/);
        expect(e.meaning.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('1.18 a screen that throws', () => {
  let logged: LogEntry[];
  let restoreLog: () => void;
  beforeEach(() => {
    logged = [];
    restoreLog = setLogSink((e) => logged.push(e));
  });
  afterEach(() => restoreLog());

  it('Given a screen throws while showing, when the error page shows, then the error is logged with the code shown', () => {
    const code = reportScreenError(new Error('boom'));
    expect(code).toBe(APP_ERRORS.unexpected.code);
    expect(logged).toEqual([expect.objectContaining({ level: 'error', code })]);
  });

  it('keeps the code of a coded error', () => {
    expect(reportScreenError(new CodedError(WORKOUT_ERRORS.saveFailed))).toBe(WORKOUT_ERRORS.saveFailed.code);
  });
});
