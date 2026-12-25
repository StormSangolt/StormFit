import type { AppDb } from '@/db';
import { pushOutbox, queueDelete, readOutbox, type RemoteStore } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-0000000000aa';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const SET_IDS = Array.from({ length: 250 }, (_, i) => id(i + 1));

/** Records the ids of each delete; `after` runs when a request has been answered. */
function recordingRemote(after: (requests: number) => void = () => {}) {
  const requests: string[][] = [];
  const remote: RemoteStore = {
    upsert: async () => ({ ok: true }),
    async remove(_entity, ids) {
      requests.push(ids);
      after(requests.length);
      return { ok: true };
    },
  };
  return { remote, requests };
}

describe('#283 many deleted rows', () => {
  let db: AppDb;

  beforeEach(async () => {
    db = await createTestDb();
    let n = 1000;
    const deps = { db, now: () => T0, newId: () => id(++n) };
    db.transaction((tx) => {
      for (const setId of SET_IDS) queueDelete(tx, deps, USER, 'workouts.sets', setId);
    });
  });

  test('Given many deleted rows in the queue, when they are sent, then each is sent once and no request address gets too long', async () => {
    const { remote, requests } = recordingRemote();
    expect(await pushOutbox(db, remote, () => T0, USER)).toEqual({ pushed: 250 });
    expect(requests.flat()).toEqual(SET_IDS);
    // The ids are part of the address; servers commonly refuse one over 8 KB.
    for (const ids of requests) expect(ids.join(',').length).toBeLessThan(6000);
    expect(readOutbox(db)).toHaveLength(0);
  });

  test('Given the user signs out between two requests, when many rows are deleted, then the rest stays queued', async () => {
    let active = true;
    const { remote, requests } = recordingRemote(() => (active = false));
    await pushOutbox(db, remote, () => T0, USER, () => active);
    expect(requests).toHaveLength(1);
    expect(requests[0]!.length).toBeLessThan(SET_IDS.length);
    expect(readOutbox(db).map((r) => r.entityId)).toEqual(SET_IDS.slice(requests[0]!.length));
  });
});
