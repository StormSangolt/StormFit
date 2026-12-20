import { router } from 'expo-router';

import { resetNavigationGuard, safePush } from '@/lib/navigation';
import { startEmptyAndOpen } from '@/wiring/startRoutine';

jest.mock('@/i18n', () => ({ __esModule: true, default: { t: (k: string) => k, getFixedT: () => (k: string) => k, language: 'nb' } }));
jest.mock('@/lib/ErrorView', () => ({ notify: jest.fn() }));
jest.mock('@/lib/repositoryDeps', () => ({ repositoryDeps: { db: {} } }));
jest.mock('@/wiring/appRestTimer', () => ({ appRestTimer: {} }));
jest.mock('@/modules/routines', () => ({ getRoutine: jest.fn(), ROUTINE_ERRORS: { saveFailed: { code: 'SP-ROUTINE-001' } }, startRoutine: jest.fn() }));
jest.mock('@/modules/workout', () => ({
  askStartOverActive: jest.fn(),
  endWorkoutAndStopRest: jest.fn(),
  getWorkoutView: jest.fn(),
  startWorkoutAgain: jest.fn(),
  startWorkoutFromPlan: jest.fn(() => ({ ok: true, value: '00000000-0000-4000-8000-000000000001' })),
  WORKOUT_ERRORS: { activeExists: { code: 'SP-WORKOUT-002' }, saveFailed: { code: 'SP-WORKOUT-001' } },
}));

describe('start and open workout (#401)', () => {
  afterEach(() => resetNavigationGuard());

  test('Given another route was pushed moments ago, when an empty workout is started, then the workout screen still opens', () => {
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    try {
      safePush('/calendar');
      startEmptyAndOpen('00000000-0000-4000-8000-0000000000aa');
      expect(pushSpy).toHaveBeenLastCalledWith('/workout/active');
    } finally {
      pushSpy.mockRestore();
    }
  });
});
