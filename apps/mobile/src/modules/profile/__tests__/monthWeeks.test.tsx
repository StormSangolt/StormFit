import { render, screen, within } from '@testing-library/react-native';

import { buildMonthGrid, monthWeeks } from '@/lib/monthGrid';
import { MonthPage } from '../MonthPage';

describe('weeks in the month calendar (#316)', () => {
  it('Given December 2026, when it is split into weeks, then each has seven days and 6 December is a Sunday', () => {
    const weeks = monthWeeks(buildMonthGrid(2026, 11));

    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
    expect(weeks.at(-1)).toEqual([28, 29, 30, 31, null, null, null]);
  });

  it('Given a month page, then every week is a row of its own, so no day can wrap to the next line', async () => {
    await render(
      <MonthPage
        width={341.3}
        grid={buildMonthGrid(2026, 11)}
        trainedDays={new Set([8])}
        selectedDay={null}
        todayDay={null}
        primaryColor="blue"
        textColor="black"
        onPrimaryColor="white"
      />,
    );

    const weeks = screen.getAllByTestId('calendar-week');
    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.children.length === 7)).toBe(true);
    expect(within(weeks[0]!).getByText('6')).toBeOnTheScreen();
    expect(within(weeks[1]!).getByText('8')).toBeOnTheScreen();
  });
});
