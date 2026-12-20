import { configure, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ExerciseDetailScreen, ExercisePickerScreen, getExerciseListItem } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';

// The artwork is decorative and hidden from screen readers on purpose; queries must still see it.
configure({ defaultIncludeHiddenElements: true });

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const wrap = (ui: React.ReactElement) => <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>;

const BENCH = '00000000-0000-4000-8000-000000000001';

describe('123 exercise detail page', () => {
  test('Given an exercise in the local library, when the exercise page opens, then artwork, name, equipment and muscles are shown', async () => {
    const db = await createTestDb();
    db.insert(exercises)
      .values([
        {
          id: BENCH,
          hevyTemplateId: '79D0BB3A',
          name: 'Bench Press (Barbell)',
          type: 'weight_reps',
          primaryMuscles: ['chest'],
          secondaryMuscles: ['triceps', 'shoulders'],
          equipment: 'barbell',
        },
      ])
      .run();
    const exercise = getExerciseListItem(db, BENCH)!;

    await render(wrap(<ExerciseDetailScreen exercise={exercise} onBack={jest.fn()} />));

    expect(screen.getByTestId('exercise-artwork')).toBeTruthy();
    expect(screen.getAllByTestId('muscle-map').length).toBeGreaterThan(0);
    expect(screen.getByText('Bench Press (Barbell)')).toBeTruthy();
    expect(screen.getByText('Utstyr: Stang')).toBeTruthy();
    expect(screen.getByText('Primære muskler')).toBeTruthy();
    expect(screen.getByText('Bryst')).toBeTruthy();
    expect(screen.getByText('Sekundære muskler')).toBeTruthy();
    expect(screen.getByText('Triceps')).toBeTruthy();
    expect(screen.getByText('Skuldre')).toBeTruthy();
  });

  test('Given an unknown exercise id, when the exercise page opens, then the friendly error page with «Prøv igjen» and a back button is shown', async () => {
    const onBack = jest.fn();
    const onRetry = jest.fn();
    await render(wrap(<ExerciseDetailScreen exercise={null} onBack={onBack} onRetry={onRetry} />));

    expect(screen.getByText('Noe gikk galt')).toBeTruthy();
    expect(screen.getByText('Feilkode: SP-EXERCISES-001')).toBeTruthy();
    await fireEvent.press(screen.getByText('Prøv igjen'));
    expect(onRetry).toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Tilbake' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  test('Given an exercise in the picker, when I tap the info button, then the exercise page opens without selecting or adding it', async () => {
    const db = await createTestDb();
    db.insert(exercises)
      .values([
        {
          id: BENCH,
          name: 'Bench Press (Barbell)',
          type: 'weight_reps',
          primaryMuscles: ['chest'],
          secondaryMuscles: ['triceps'],
          equipment: 'barbell',
        },
      ])
      .run();
    const onShowExercise = jest.fn();
    const onConfirm = jest.fn();

    await render(
      wrap(
        <ExercisePickerScreen
          db={db}
          onShowExercise={onShowExercise}
          onConfirm={onConfirm}
          onCancel={jest.fn()}
        />,
      ),
    );

    await fireEvent.press(screen.getByTestId(`exercise-info-${BENCH}`));
    expect(onShowExercise).toHaveBeenCalledWith(BENCH);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByText('Legg til 1 øvelse')).toBeNull();
  });
});
