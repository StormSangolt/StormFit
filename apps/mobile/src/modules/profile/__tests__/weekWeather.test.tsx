import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';

import { WeekWeather } from '../WeekWeather';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

describe('Ukas vær', () => {
  test.each([
    [0, 'Vindstille', 'Ingen økter denne uka · 5 til storm'],
    [1, 'Svak vind', '1 økt denne uka · 4 til storm'],
    [3, 'Kuling', '3 økter denne uka · 2 til storm'],
    [5, 'Storm', '5 økter denne uka'],
    [8, 'Storm', '8 økter denne uka'],
  ])('Given %i workouts this week, then the weather is %s and it says %s', async (workouts, name, details) => {
    await render(
      <I18nextProvider i18n={i18n}>
        <WeekWeather workouts={workouts} onPress={jest.fn()} />
      </I18nextProvider>,
    );
    expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getByText(details)).toBeTruthy();
  });

  test('Given the card, when I press it, then the calendar opens', async () => {
    const onPress = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WeekWeather workouts={2} onPress={onPress} />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Bris. 2 økter denne uka · 3 til storm' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
