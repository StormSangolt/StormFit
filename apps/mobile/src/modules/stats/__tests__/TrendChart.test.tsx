import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import type { ReactElement } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { TrendChart } from '@/modules/stats';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItemSync: (key) => map.get(key) ?? null,
    setItemSync: (key, value) => void map.set(key, value),
  };
}

const tree = (ui: ReactElement) => (
  <I18nextProvider i18n={i18n}>
    <PreferencesProvider store={createPreferencesStore(memoryStore())}>{ui}</PreferencesProvider>
  </I18nextProvider>
);

const tenPoints = Array.from({ length: 10 }, (_, index) => ({
  label: `P${index + 1}`,
  value: (index + 1) * 10,
}));

const fourPoints = [
  { label: 'Jan', value: 10 },
  { label: 'Feb', value: 40 },
  { label: 'Mar', value: 20 },
  { label: 'Apr', value: 30 },
];

describe('TrendChart områdegraf (#56 del 3)', () => {
  test('Given points, when TrendChart renders, then it draws an area graph with 3 Y ticks, max 6 X labels and a dashed average line', async () => {
    await render(tree(<TrendChart points={tenPoints} />));
    const plot = screen.getByTestId('trend-chart-plot');
    await fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 240, height: 180 } } });

    const area = screen.getByTestId('trend-chart-area');
    expect(area.props.d).toMatch(/^M/);
    expect(area.props.d).not.toMatch(/NaN|Infinity/);
    expect(screen.getByTestId('trend-chart-line')).toBeTruthy();

    const yTicks = screen.getAllByTestId('trend-chart-y-tick');
    expect(yTicks.map((tick) => tick.props.children)).toEqual(['100', '55', '10']);

    const xLabels = screen.getAllByTestId('trend-chart-x-label');
    expect(xLabels).toHaveLength(6);
    expect(xLabels.map((label) => label.props.children)).toEqual(['P1', 'P3', 'P5', 'P6', 'P8', 'P10']);

    const average = screen.getByTestId('trend-chart-average');
    expect(average.props.strokeDasharray).toEqual(['4', '4']);
    expect(average.props.y1).toBeCloseTo(90);
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/NaN|Infinity/);
  });

  test('Given points with dates, when TrendChart renders, then the spacing follows the dates and labels never overlap (#322)', async () => {
    const day = (label: string, date: number, value: number) => ({ label, value, x: Date.UTC(2026, 11, date) });
    await render(tree(<TrendChart points={[day('19. des.', 19, 82), day('20. des.', 20, 83), day('24. des.', 24, 81)]} />));
    await fireEvent(screen.getByTestId('trend-chart-plot'), 'layout', { nativeEvent: { layout: { width: 220, height: 180 } } });

    // 200 px between the edges for five days: one day is 40 px.
    const xs = [...String(screen.getByTestId('trend-chart-area').props.d).matchAll(/L([\d.]+),/g)].map((m) => Number(m[1]));
    expect(xs.slice(0, 3)).toEqual([10, 50, 210]);
    // «20. des.» would lie on top of «19. des.», so it is left out.
    expect(screen.getAllByTestId('trend-chart-x-label').map((label) => label.props.children)).toEqual(['19. des.', '24. des.']);
  });

  test('Given a point is tapped near, when it has a nearest point, then that point value and label are shown', async () => {
    await render(tree(<TrendChart points={fourPoints} />));
    const plot = screen.getByTestId('trend-chart-plot');
    await fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 220, height: 180 } } });

    expect(screen.getByText('Trykk på grafen for å se verdi')).toBeTruthy();

    await fireEvent(plot, 'responderGrant', { nativeEvent: { locationX: 140 } });
    const callout = within(screen.getByTestId('trend-chart-callout'));
    expect(callout.getByText('20')).toBeTruthy();
    expect(callout.getByText('Mar')).toBeTruthy();

    await fireEvent(plot, 'responderMove', { nativeEvent: { locationX: 78 } });
    const updated = within(screen.getByTestId('trend-chart-callout'));
    expect(updated.getByText('40')).toBeTruthy();
    expect(updated.getByText('Feb')).toBeTruthy();
  });

  test('Given zero or one point, when TrendChart renders, then it shows a text instead of a graph and no error', async () => {
    const view = await render(tree(<TrendChart points={[]} />));
    expect(screen.getByTestId('trend-chart-empty').props.children).toBe('Grafen trenger minst to punkter.');
    expect(screen.queryByTestId('trend-chart-plot')).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/NaN|Infinity/);

    await view.rerender(tree(<TrendChart points={[{ label: 'Jan', value: 42 }]} />));
    expect(screen.getByTestId('trend-chart-empty').props.children).toBe('Grafen trenger minst to punkter.');
    expect(screen.queryByTestId('trend-chart-plot')).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/NaN|Infinity/);
  });

  test('Given a selected point, when the metric values change or data temporarily drops below two points, then selection resets', async () => {
    const metricA = [
      { label: 'U1', value: 1200 },
      { label: 'U2', value: 0 },
    ];
    const metricB = [
      { label: 'U1', value: 12 },
      { label: 'U2', value: 0 },
    ];
    const view = await render(tree(<TrendChart points={metricA} />));
    const plot = screen.getByTestId('trend-chart-plot');
    await fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 200, height: 180 } } });
    await fireEvent(plot, 'responderGrant', { nativeEvent: { locationX: 10 } });
    expect(screen.getByTestId('trend-chart-callout')).toBeTruthy();

    // Same labels and same last value (0), different middle/first value: must still clear selection.
    await view.rerender(tree(<TrendChart points={metricB} />));
    expect(screen.queryByTestId('trend-chart-callout')).toBeNull();

    // Select again, dip to empty, then return to the same series: selection must stay cleared.
    await fireEvent(screen.getByTestId('trend-chart-plot'), 'responderGrant', { nativeEvent: { locationX: 10 } });
    expect(screen.getByTestId('trend-chart-callout')).toBeTruthy();
    await view.rerender(tree(<TrendChart points={[]} />));
    await view.rerender(tree(<TrendChart points={metricB} />));
    expect(screen.queryByTestId('trend-chart-callout')).toBeNull();
  });

  test('Given formatValue, formatTick and custom average, when rendered, then ticks, callout and average line use them', async () => {
    await render(
      tree(
        <TrendChart
          points={fourPoints}
          average={40}
          formatValue={(value) => `${value} kg`}
          formatTick={(value) => `${value}k`}
        />,
      ),
    );
    const plot = screen.getByTestId('trend-chart-plot');
    await fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 220, height: 180 } } });

    expect(screen.getAllByTestId('trend-chart-y-tick').map((tick) => tick.props.children)).toEqual(['40k', '25k', '10k']);
    expect(screen.getByTestId('trend-chart-average').props.y1).toBeCloseTo(10);

    await fireEvent(plot, 'responderGrant', { nativeEvent: { locationX: 78 } });
    expect(within(screen.getByTestId('trend-chart-callout')).getByText('40 kg')).toBeTruthy();
  });
});

describe('TrendChart søyler (#114)', () => {
  const thirtyDays = Array.from({ length: 30 }, (_, index) => ({
    label: `${index + 1}.12`,
    value: index % 3 === 0 ? 10 + index : 0,
  }));

  test('Given the bar variant, when it renders, then it draws one bar per point from zero and no line or area', async () => {
    await render(tree(<TrendChart points={thirtyDays} variant="bar" />));
    await fireEvent(screen.getByTestId('trend-chart-plot'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 180 } },
    });

    expect(screen.getAllByTestId('trend-chart-bar')).toHaveLength(30);
    expect(screen.queryByTestId('trend-chart-line')).toBeNull();
    expect(screen.queryByTestId('trend-chart-area')).toBeNull();
    expect(screen.getAllByTestId('trend-chart-y-tick').map((tick) => tick.props.children)).toContain('0');
  });

  test('Given 30 daily points, when it renders, then the X axis still shows at most 6 labels', async () => {
    await render(tree(<TrendChart points={thirtyDays} variant="bar" />));

    expect(screen.getAllByTestId('trend-chart-x-label').length).toBeLessThanOrEqual(6);
  });

  test('Given bars, when I tap a bar, then its value and label are shown', async () => {
    await render(tree(<TrendChart points={thirtyDays} variant="bar" />));
    const plot = screen.getByTestId('trend-chart-plot');
    await fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 300, height: 180 } } });

    // Slot width = (300 - 20) / 30; x = 10 + 3.5 slots lands in the 4th bar (index 3).
    await fireEvent(plot, 'responderGrant', { nativeEvent: { locationX: 10 + (280 / 30) * 3.5 } });

    const callout = screen.getByTestId('trend-chart-callout');
    expect(within(callout).getByText('13')).toBeTruthy();
    expect(within(callout).getByText('4.12')).toBeTruthy();
  });

  test('Given whole-number bars with max 1, when it renders, then the Y axis is 2 / 1 / 0 and never shows half a workout', async () => {
    const days = [{ label: '1.12', value: 1 }, { label: '2.12', value: 0 }, { label: '3.12', value: 1 }];
    await render(tree(<TrendChart points={days} variant="bar" />));

    expect(screen.getAllByTestId('trend-chart-y-tick').map((tick) => tick.props.children)).toEqual(['2', '1', '0']);
  });

  test('Given only zero values, when bars render, then every bar has height 0 and nothing breaks', async () => {
    const zeros = [{ label: 'a', value: 0 }, { label: 'b', value: 0 }, { label: 'c', value: 0 }];
    await render(tree(<TrendChart points={zeros} variant="bar" />));
    await fireEvent(screen.getByTestId('trend-chart-plot'), 'layout', {
      nativeEvent: { layout: { width: 300, height: 180 } },
    });

    const bars = screen.getAllByTestId('trend-chart-bar');
    expect(bars).toHaveLength(3);
    expect(bars.every((bar) => bar.props.height === 0 || bar.props.height === '0')).toBe(true);
  });
});

describe('TrendChart with a smoothed trend (#212)', () => {
  const swinging = [
    { label: '1. des.', value: 80, trend: 80 },
    { label: '2. des.', value: 82, trend: 81 },
    { label: '3. des.', value: 78, trend: 80 },
  ];
  const trendLabels = { measured: 'Målt', trend: '7-dagers snitt', callout: (value: string) => `snitt ${value}` };

  test('Given points with a trend, when it renders, then the bold line is the trend, the values are a thin line and the average line is gone', async () => {
    await render(tree(<TrendChart points={swinging} trendLabels={trendLabels} />));
    await fireEvent(screen.getByTestId('trend-chart-plot'), 'layout', {
      nativeEvent: { layout: { width: 220, height: 180 } },
    });

    // Axis 78 to 82 over 160 px from y = 10: 80 is in the middle, 81 a quarter down.
    expect(screen.getByTestId('trend-chart-area').props.d).toBe('M10,170 L10,90 L110,50 L210,90 L210,170 Z');
    expect(screen.getByTestId('trend-chart-values')).toBeTruthy();
    expect(screen.queryByTestId('trend-chart-average')).toBeNull();
    const legend = within(screen.getByTestId('trend-chart-legend'));
    expect(legend.getByText('Målt')).toBeTruthy();
    expect(legend.getByText('7-dagers snitt')).toBeTruthy();
  });

  test('Given a point is tapped, when the chart has a trend, then both the value and its trend are shown', async () => {
    await render(tree(<TrendChart points={swinging} trendLabels={trendLabels} />));
    const plot = screen.getByTestId('trend-chart-plot');
    await fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 220, height: 180 } } });
    await fireEvent(plot, 'responderGrant', { nativeEvent: { locationX: 110 } });

    const callout = within(screen.getByTestId('trend-chart-callout'));
    expect(callout.getByText('82')).toBeTruthy();
    expect(callout.getByText('snitt 81')).toBeTruthy();
    expect(callout.getByText('2. des.')).toBeTruthy();
  });
});
