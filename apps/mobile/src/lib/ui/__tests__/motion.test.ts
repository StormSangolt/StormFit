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

describe('Shared animation values (#214)', () => {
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
