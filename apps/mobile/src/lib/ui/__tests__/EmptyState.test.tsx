import { fireEvent, render, screen } from '@testing-library/react-native';

import { EmptyState } from '../EmptyState';

describe('EmptyState', () => {
  it('Given icon, title, description and action, when rendered, then all elements show and tapping calls onAction', async () => {
    const onAction = jest.fn();

    await render(
      <EmptyState
        testID="empty-state"
        icon={{ ios: 'dumbbell', android: 'fitness_center', web: 'fitness_center' }}
        title="No workouts yet"
        description="Start a workout to see it here."
        actionLabel="Start your first workout"
        onAction={onAction}
        actionTestID="empty-state-action"
      />,
    );

    expect(screen.getByTestId('empty-state')).toBeTruthy();
    expect(screen.getByText('No workouts yet')).toBeTruthy();
    expect(screen.getByText('Start a workout to see it here.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Start your first workout' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('Given only icon and title, when rendered, then no action button is shown', async () => {
    await render(
      <EmptyState
        icon={{ ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' }}
        title="No data"
      />,
    );

    expect(screen.getByText('No data')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
