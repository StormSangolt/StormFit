import { resolveLanguage } from '../language';

describe('resolveLanguage', () => {
  it('uses the stored choice first', () => {
    expect(resolveLanguage('en', ['nb'])).toBe('en');
  });

  it('maps Norwegian device languages to nb', () => {
    expect(resolveLanguage(null, ['no'])).toBe('nb');
    expect(resolveLanguage(null, ['nn'])).toBe('nb');
    expect(resolveLanguage(null, ['NB'])).toBe('nb');
  });

  it('picks the first supported device language', () => {
    expect(resolveLanguage(null, ['de', null, 'nb', 'en'])).toBe('nb');
  });

  it('falls back to English', () => {
    expect(resolveLanguage('xx', ['de', 'fr'])).toBe('en');
    expect(resolveLanguage(undefined, [])).toBe('en');
  });
});
