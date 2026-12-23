import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { RoutinePreviewScreen, type RoutineView } from '@/modules/routines';

const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const ROUTINE: RoutineView = {
  id: '00000000-0000-4000-8000-000000000501',
  name: 'Push',
  templateDayId: null,
  exercises: [
    {
      id: '00000000-0000-4000-8000-000000000502',
      exerciseId: BENCH,
      name: 'Bench Press (Barbell)',
      type: 'weight_reps',
      artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
      position: 0,
      targetSets: 3,
    },
  ],
};

describe('routine preview opens the exercise page (#33)', () => {
  test('Given a routine with bench press, when I tap bench press in the preview, then the exercise page opens for bench press', async () => {
    const onOpenExercise = jest.fn();
    const onStart = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <RoutinePreviewScreen
          routine={ROUTINE}
          onStart={onStart}
          onEdit={jest.fn()}
          onClose={jest.fn()}
          onOpenExercise={onOpenExercise}
        />
      </I18nextProvider>,
    );

    fireEvent.press(screen.getByRole('link', { name: 'Åpne øvelsessiden for Bench Press (Barbell)' }));

    expect(onOpenExercise).toHaveBeenCalledWith(BENCH);
    expect(onStart).not.toHaveBeenCalled();
  });
});
