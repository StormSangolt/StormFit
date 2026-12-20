import { rejectionError, STALE_AFTER_MS, summarizeSyncProblems, workoutSyncProblem } from '@/modules/sync';

const NOW = new Date('2026-12-12T20:00:00.000Z');
const JUST_NOW = new Date(NOW.getTime() - 60_000);
const OVER_A_DAY_AGO = new Date(NOW.getTime() - STALE_AFTER_MS - 1);

describe('Quiet sync status: only problems are shown', () => {
  test('Given an empty outbox, then there is no notice and no workout has a problem', () => {
    const result = summarizeSyncProblems([], NOW);
    expect(result.notice).toBeNull();
    expect(workoutSyncProblem(['w1', 'we1', 's1'], result.byEntity)).toBeUndefined();
  });

  test('Given changes that were queued a minute ago, then nothing is shown', () => {
    const rows = [
      { entityId: 'w1', attempts: 0, lastError: null, createdAt: JUST_NOW },
      { entityId: 's1', attempts: 0, lastError: null, createdAt: JUST_NOW },
    ];
    const result = summarizeSyncProblems(rows, NOW);
    expect(result.notice).toBeNull();
    expect(workoutSyncProblem(['w1', 'we1', 's1'], result.byEntity)).toBeUndefined();
  });

  test('Given a recent change that failed with a network error, then nothing is shown (it is retried on its own)', () => {
    const rows = [{ entityId: 'w1', attempts: 3, lastError: 'Network request failed', createdAt: JUST_NOW }];
    expect(summarizeSyncProblems(rows, NOW).notice).toBeNull();
  });

  test('Given changes waiting for over a day, then a waiting notice counts them and only that workout is marked', () => {
    const rows = [
      { entityId: 'w1', attempts: 0, lastError: null, createdAt: OVER_A_DAY_AGO },
      { entityId: 's1', attempts: 2, lastError: 'timeout', createdAt: OVER_A_DAY_AGO },
      { entityId: 'w2', attempts: 0, lastError: null, createdAt: JUST_NOW },
    ];
    const result = summarizeSyncProblems(rows, NOW);
    expect(result.notice).toEqual({ kind: 'stale', count: 2 });
    expect(workoutSyncProblem(['w1', 'we1', 's1'], result.byEntity)).toBe('stale');
    expect(workoutSyncProblem(['w2'], result.byEntity)).toBeUndefined();
  });

  test('Given a change the server rejected, then a failed notice wins over waiting, and only the affected workout is failed', () => {
    const rows = [
      { entityId: 's1', attempts: 1, lastError: rejectionError(400, 'row violates check constraint'), createdAt: JUST_NOW },
      { entityId: 'w2', attempts: 0, lastError: null, createdAt: OVER_A_DAY_AGO },
    ];
    const result = summarizeSyncProblems(rows, NOW);
    expect(result.notice).toEqual({ kind: 'failed', count: 1 });
    expect(workoutSyncProblem(['w1', 'we1', 's1'], result.byEntity)).toBe('failed');
    expect(workoutSyncProblem(['w2'], result.byEntity)).toBe('stale');
    expect(workoutSyncProblem(['w3'], result.byEntity)).toBeUndefined();
  });

  test('Given one set queued several times, then the notice counts it as one change', () => {
    const rows = [
      { entityId: 's1', attempts: 1, lastError: rejectionError(400, 'row violates check constraint'), createdAt: JUST_NOW },
      { entityId: 's1', attempts: 1, lastError: rejectionError(400, 'row violates check constraint'), createdAt: JUST_NOW },
    ];
    expect(summarizeSyncProblems(rows, NOW).notice).toEqual({ kind: 'failed', count: 1 });
  });
});
