import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { RestPicker } from '@/modules/workout';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

describe('rest picker, tapped like on the phone', () => {
  it('Given the timer is off, when I tap 2:00, then +15 s, then «Bruk 2:15», then 135 seconds are saved', async () => {
    const onChange = jest.fn(() => ok());
    const onClose = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <RestPicker exerciseName="Knebøy" value={null} onChange={onChange} onClose={onClose} />
      </I18nextProvider>,
    );

    // Off: only «Av» is marked and ±15 s cannot be tapped.
    expect(screen.getByRole('radio', { name: '✓ Av' })).toBeSelected();
    expect(screen.getByRole('button', { name: '+15 s' })).toBeDisabled();
    expect(screen.getByText('Slå av timer')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('2:00'));
    expect(screen.getByRole('button', { name: '+15 s' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: '+15 s' }));
    expect(onChange).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText('Bruk 2:15'));
    expect(onChange).toHaveBeenCalledWith(135);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
