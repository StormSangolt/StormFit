import { uuidv5 } from '@/lib/uuidv5';

const DNS = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

describe('uuidv5', () => {
  test('matches the standard test vector', () => {
    expect(uuidv5('www.example.com', DNS)).toBe('2ed6657d-e927-568b-95e1-2665a8aea6a2');
  });

  test('is stable for the same name and differs for another, also with non-ASCII and long names', () => {
    const long = 'Første økt, «lett» '.repeat(20);
    // Same value as Python's uuid.uuid5(uuid.NAMESPACE_DNS, long): several SHA-1 blocks and UTF-8.
    expect(uuidv5(long, DNS)).toBe('25aaafc0-4324-589f-aa0c-b232dd6ad942');
    expect(uuidv5('a', DNS)).not.toBe(uuidv5('b', DNS));
    expect(uuidv5(long, DNS)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
