const { readdirSync, readFileSync } = jest.requireActual('fs') as {
  readdirSync: (path: string, options: { recursive: true }) => string[];
  readFileSync: (path: string, encoding: 'utf8') => string;
};

/** The celebration of a record and the shake on an error stand out on purpose (#214). */
const OWN_MOTION = ['lib/ui/motion.ts', 'lib/ui/useShake.ts', 'modules/workout/PrNotice.tsx'];
const OWN_NUMBERS = [
  /\b(damping|stiffness|dampingRatio):\s*[\d.]/,
  /with(Timing|Spring)\([^;]*\bduration:\s*(?!FAST_MS|NORMAL_MS)\w/,
  /\b(LinearTransition|Fade\w*|Slide\w*|Zoom\w*)\s*\.(duration|springify)\(/,
  /\bAnimated\.(timing|spring|Value)\b/,
];

/** A held button that dims by its own amount, or shrinks in one jump. */
const OWN_PRESS = /\b(pressed\w*|\w+Pressed): \{\s*(opacity|transform)/;
/** Sign-in is being rebuilt with Google sign-in (#3). */
const OWN_PRESS_ALLOWED = 'modules/auth/';

describe('Shared animation values (#214)', () => {
  test('Given something is pressed, then it dims as much as everything else in the app', () => {
    const files = readdirSync('src', { recursive: true })
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => file.endsWith('.tsx') && !file.includes('__tests__') && !file.startsWith(OWN_PRESS_ALLOWED));
    expect(files).toContain('modules/routines/RoutineList.tsx');

    expect(files.filter((file) => OWN_PRESS.test(readFileSync(`src/${file}`, 'utf8')))).toEqual([]);
  });

  test('Given something is animated, then its duration and spring come from lib/ui/motion.ts', () => {
    const files = readdirSync('src', { recursive: true }).map((file) => file.replaceAll('\\', '/')).filter(
      (file) => /\.tsx?$/.test(file) && !file.includes('__tests__') && !file.startsWith('test/') && !OWN_MOTION.includes(file),
    );
    expect(files).toContain('modules/stats/StatsScreen.tsx');

    const offenders = files.filter((file) => {
      const source = readFileSync(`src/${file}`, 'utf8');
      return OWN_NUMBERS.some((pattern) => pattern.test(source));
    });

    expect(offenders).toEqual([]);
  });
});
