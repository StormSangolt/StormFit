import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ExercisePickerScreen, getExerciseListItem } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const BENCH = 'f0000000-0000-4000-8000-000000000002';
const FLY = 'f0000000-0000-4000-8000-000000000004';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';

describe('1.11e replace picker', () => {
  it('Given replace mode, when I tap an exercise, then it is confirmed at once and the replaced one is not listed', async () => {
    const db = await createTestDb();
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat', type: 'weight_reps', primaryMuscles: ['quadriceps'], equipment: 'barbell' },
        { id: BENCH, name: 'Bench Press', type: 'weight_reps', primaryMuscles: ['chest'], equipment: 'barbell' },
        { id: FLY, name: 'Chest Fly', type: 'weight_reps', primaryMuscles: ['chest'], equipment: 'machine' },
      ])
      .run();
    const onConfirm = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <ExercisePickerScreen db={db} replacing={getExerciseListItem(db, BENCH)!} onConfirm={onConfirm} onCancel={jest.fn()} />
      </I18nextProvider>,
    );

    expect(screen.getByText('Erstatt øvelse: Bench Press')).toBeTruthy();
    expect(screen.getByText('Lignende øvelser')).toBeTruthy();
    expect(screen.queryByText('Bench Press')).toBeNull(); // the title says «: Bench Press», the row is gone
    await fireEvent.press(screen.getByText('Chest Fly'));
    expect(onConfirm).toHaveBeenCalledWith([FLY]);
  });
});
