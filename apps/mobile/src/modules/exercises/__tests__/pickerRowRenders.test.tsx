import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ExercisePickerScreen } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';

// Each row draws its artwork once per render, so the calls count the rows drawn.
const mockArtwork = jest.fn((_props: object) => null);
jest.mock('../ExerciseArtwork', () => ({ ExerciseArtwork: (props: object) => mockArtwork(props) }));

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

test('Given a list of exercises, when I choose one, then only its own row is drawn again (#225)', async () => {
  const db = await createTestDb();
  const ids = [1, 2, 3, 4, 5].map((n) => `f0000000-0000-4000-8000-00000000000${n}`);
  db.insert(exercises)
    .values(ids.map((id, i) => ({ id, name: `Exercise ${i}`, type: 'weight_reps' as const, primaryMuscles: ['chest'], secondaryMuscles: [] })))
    .run();
  await render(
    <I18nextProvider i18n={i18n}>
      <ExercisePickerScreen db={db} onShowExercise={jest.fn()} onConfirm={jest.fn()} onCancel={jest.fn()} />
    </I18nextProvider>,
  );
  mockArtwork.mockClear();

  await fireEvent.press(screen.getByTestId(`exercise-row-${ids[2]}`));

  expect(screen.getByText('Legg til 1 øvelse')).toBeTruthy();
  expect(mockArtwork.mock.calls.length).toBeLessThanOrEqual(1);
});
