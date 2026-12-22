import { render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { SetRow, type WorkoutSet } from '@/modules/workout';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const SET: WorkoutSet = {
  id: 's1',
  position: 0,
  setKind: 'normal',
  weightKg: null,
  reps: null,
  durationS: null,
  distanceM: null,
  completedAt: null,
};

describe("an exercise's last set", () => {
  it('Given an exercise with only one set, then that set has no ✕', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={0}
          set={SET}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete={false}
          onChange={() => ok()}
          onDelete={jest.fn()}
        />
      </I18nextProvider>,
    );
    expect(screen.getByTestId(/^set-number-/).props.accessibilityActions).toBeUndefined();
  });
});
