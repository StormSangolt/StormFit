import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { createInstance } from "i18next";
import { I18nextProvider, initReactI18next } from "react-i18next";

import { defaultNS, resources } from "@/i18n/resources";
import {
  createPreferencesStore,
  type KeyValueStore,
  PreferencesProvider,
} from "@/lib/preferences";
import {
  computeYAxisTicks,
  type ExerciseListEntry,
  type ExerciseRecord,
  ExerciseRecordsCard,
  ExerciseStatsScreen,
  filterByChartPeriod,
  findNearestPointIndex,
  layoutPoints,
  StatsScreen,
} from "@/modules/stats";

const SQUAT = "f0000000-0000-4000-8000-000000000001";

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => {
      map.set(k, v);
    },
  };
}

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: "nb",
  interpolation: { escapeValue: false },
  initAsync: false,
});

const squat: ExerciseRecord = {
  exerciseId: SQUAT,
  name: "Squat (Barbell)",
  heaviestKg: 110,
  heaviestReps: 3,
  bestE1rmKg: 121,
  e1rmBodyWeightKg: null,
  workouts: 2,
  lastPerformedAt: new Date(2026, 11, 3, 17, 0),
};
const squatRow: ExerciseListEntry = {
  ...squat,
  type: "weight_reps",
  primaryMuscles: ["quadriceps"],
  mostReps: 3,
  longestDurationS: null,
  heaviestLoadKg: 110,
  longestDistanceM: null,
  leastAssistKg: null,
  leastAssistReps: null,
};
const progress = [
  {
    workoutId: "w1",
    startedAt: new Date(2026, 11, 1, 17, 0),
    heaviestKg: 100,
    bestE1rmKg: 116.7,
  },
  {
    workoutId: "w2",
    startedAt: new Date(2026, 11, 3, 17, 0),
    heaviestKg: 110,
    bestE1rmKg: 121,
  },
];

const wrap = (ui: React.ReactElement, weightUnit: "kg" | "lbs" = "kg") => {
  const store = createPreferencesStore(memoryStore());
  store.set({ weightUnit });
  return render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={store}>{ui}</PreferencesProvider>
    </I18nextProvider>,
  );
};

describe("Statistikk screens", () => {
  test("Given squat records, when I open Statistikk, then I see heaviest lift and estimated 1RM, and tapping opens squat", async () => {
    const open = jest.fn();
    await wrap(
      <StatsScreen
        records={[squatRow]}
        onBack={jest.fn()}
        onOpenExercise={open}
      />,
    );

    expect(screen.getByText("Squat (Barbell)")).toBeTruthy();
    expect(screen.getByText("Tyngste 110 kg × 3 · 1RM ≈ 121 kg")).toBeTruthy();
    fireEvent.press(
      screen.getByLabelText(
        "Squat (Barbell): tyngste 110 kg × 3, estimert 1RM 121 kilo",
      ),
    );
    expect(open).toHaveBeenCalledWith(SQUAT);
  });

  test("Given nothing logged, when I open Statistikk, then it shows EmptyState and tapping the button starts a workout", async () => {
    const onStartWorkout = jest.fn();
    await wrap(
      <StatsScreen
        records={[]}
        onBack={jest.fn()}
        onOpenExercise={jest.fn()}
        onStartWorkout={onStartWorkout}
      />,
    );
    expect(screen.getByTestId("stats-empty-state")).toBeTruthy();
    expect(screen.getByText(/Ingen øvelser ennå/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId("stats-empty-action"));
    expect(onStartWorkout).toHaveBeenCalledTimes(1);
  });

  test("Given two squat workouts, when I open squat, then I see the records and a graph of estimated 1RM, and can switch to heaviest weight", async () => {
    await wrap(
      <ExerciseStatsScreen
        record={squat}
        progress={progress}
        onBack={jest.fn()}
      />,
    );

    expect(screen.getByLabelText("Tyngste løft: 110 kg × 3")).toBeTruthy();
    expect(screen.getByLabelText("Beste est. 1RM: 121 kg")).toBeTruthy();
    expect(screen.getByLabelText("Økter: 2")).toBeTruthy();
    expect(
      screen.getByTestId("progress-chart").props.accessibilityLabel,
    ).toMatch(/^Estimert 1RM .* fra 116,7 til 121 kilo$/);

    await act(async () => fireEvent.press(screen.getByText("Tyngste vekt")));
    expect(
      screen.getByTestId("progress-chart").props.accessibilityLabel,
    ).toMatch(/^Tyngste vekt .* fra 100 til 110 kilo$/);
  });

  test("Given one workout with the exercise, when I open it, then it explains that the graph needs two", async () => {
    await wrap(
      <ExerciseStatsScreen
        record={{ ...squat, workouts: 1 }}
        progress={progress.slice(0, 1)}
        onBack={jest.fn()}
      />,
    );
    expect(screen.queryByTestId("progress-chart")).toBeNull();
    expect(screen.getByText(/to økter/)).toBeTruthy();
  });

  test("Given a 1RM with body weight in it, then the screens show what the number consists of (#59)", async () => {
    const pullUp = { ...squat, name: "Pull Up", heaviestKg: 10, heaviestReps: 5, bestE1rmKg: 102.7, e1rmBodyWeightKg: 78 };
    const view = await wrap(
      <ExerciseStatsScreen
        record={pullUp}
        progress={[
          { ...progress[0]!, heaviestKg: null, bestE1rmKg: 101 },
          { ...progress[1]!, heaviestKg: 10, bestE1rmKg: 102.7 },
        ]}
        onBack={jest.fn()}
      />,
    );
    expect(screen.getByTestId("stats-body-weight")).toHaveTextContent(
      /1RM 102,7 kg = 78 kg kroppsvekt \+ 24,7 kg/,
    );
    // A workout with body weight alone has no heaviest weight to plot.
    await act(async () => fireEvent.press(screen.getByText("Tyngste vekt")));
    expect(screen.queryByTestId("progress-chart")).toBeNull();
    expect(screen.getByText(/For få økter med ekstravekt/)).toBeTruthy();

    await view.unmount();
    const summary = { bestSet: null, bestSetVolumeKg: 780, bestSessionVolumeKg: 780 };
    const card = await wrap(<ExerciseRecordsCard summary={{ ...summary, bestE1rmKg: 104, e1rmBodyWeightKg: 78 }} />);
    expect(screen.getByTestId("exercise-record-body-weight")).toHaveTextContent(/= 78 kg kroppsvekt \+ 26 kg/);

    await card.unmount();
    await wrap(<ExerciseRecordsCard summary={{ ...summary, bestE1rmKg: 104, e1rmBodyWeightKg: null }} />);
    expect(screen.queryByTestId("exercise-record-body-weight")).toBeNull();
  });

  test("Given only body weight sets, when I open the exercise, then I see 1RM and the graph, and no heaviest lift (#59)", async () => {
    await wrap(
      <ExerciseStatsScreen
        record={{ ...squat, name: "Pull Up", heaviestKg: null, heaviestReps: null, bestE1rmKg: 104, e1rmBodyWeightKg: 78 }}
        progress={[
          { ...progress[0]!, heaviestKg: null, bestE1rmKg: 104 },
          { ...progress[1]!, heaviestKg: null, bestE1rmKg: 98.8 },
        ]}
        onBack={jest.fn()}
      />,
    );
    expect(screen.getByLabelText("Tyngste løft: –")).toBeTruthy();
    expect(screen.getByLabelText("Beste est. 1RM: 104 kg")).toBeTruthy();
    expect(screen.getByTestId("stats-body-weight")).toBeTruthy();
    expect(screen.getByTestId("progress-chart")).toBeTruthy();
    expect(screen.queryByText(/^0 kg|NaN|Ingen løft/)).toBeNull();
  });

  test("the graph puts the oldest point left, the newest right and the highest value at the top", () => {
    const laid = layoutPoints(
      [
        { x: 0, y: 100 },
        { x: 10, y: 120 },
        { x: 20, y: 110 },
      ],
      220,
      120,
    );
    expect(laid).toEqual([
      { px: 10, py: 110 },
      { px: 110, py: 10 },
      { px: 210, py: 60 },
    ]);
    expect(findNearestPointIndex(laid, 105)).toBe(1);
    expect(computeYAxisTicks([100, 100])).toEqual([105, 100, 95]);
  });

  test("Given workouts across 2 years, when switching chart period and tapping the graph, then period filters points and tapping reveals the exact value", async () => {
    const history = [
      {
        workoutId: "old",
        startedAt: new Date(2025, 0, 10, 17, 0),
        heaviestKg: 80,
        bestE1rmKg: 93.3,
      },
      {
        workoutId: "mid",
        startedAt: new Date(2026, 10, 15, 17, 0),
        heaviestKg: 100,
        bestE1rmKg: 116.7,
      },
      {
        workoutId: "new",
        startedAt: new Date(2026, 11, 3, 17, 0),
        heaviestKg: 110,
        bestE1rmKg: 121,
      },
    ];
    const now = new Date(2026, 11, 10, 12, 0);
    expect(
      filterByChartPeriod(history, "3m", now).map((p) => p.workoutId),
    ).toEqual(["mid", "new"]);

    await wrap(
      <ExerciseStatsScreen
        record={{ ...squat, workouts: 3 }}
        progress={history}
        onBack={jest.fn()}
        now={now}
      />,
    );

    // Switch period to 3 months -> oldest 2025 point is filtered out.
    await act(async () =>
      fireEvent.press(within(screen.getByTestId("stats-period")).getByText("3 mnd")),
    );
    expect(
      screen.getByTestId("progress-chart").props.accessibilityLabel,
    ).toMatch(/fra 116,7 til 121 kilo$/);

    // Measure plot width and tap near the right edge -> callout displays 121 kg.
    const plot = screen.getByTestId("progress-chart-plot");
    await act(async () =>
      fireEvent(plot, "layout", {
        nativeEvent: { layout: { width: 220, height: 180 } },
      }),
    );
    await act(async () =>
      fireEvent(plot, "responderGrant", { nativeEvent: { locationX: 205 } }),
    );

    expect(screen.getByTestId("progress-chart-callout")).toBeTruthy();
    expect(screen.getAllByText("121 kg").length).toBeGreaterThanOrEqual(1);
  });
  test("Given an exercise done only above 12 reps, when I open Statistikk, then its row shows the heaviest set and no 1RM (#125)", async () => {
    const curl: ExerciseListEntry = {
      ...squatRow,
      heaviestKg: 20,
      heaviestReps: 15,
      bestE1rmKg: null,
    };
    await wrap(
      <StatsScreen
        records={[curl]}
        onBack={jest.fn()}
        onOpenExercise={jest.fn()}
      />,
    );

    expect(screen.getByText("Tyngste 20 kg × 15 · 1RM –")).toBeTruthy();
    expect(screen.queryByText(/1RM ≈|NaN|\b0 kg/)).toBeNull();
    expect(
      screen.getByLabelText("Squat (Barbell): tyngste 20 kg × 15"),
    ).toBeTruthy();
  });

  test("Given workouts where some are only above 12 reps, when I open the exercise, then the e1RM graph skips them and the note says why (#125)", async () => {
    const mixed = [
      {
        workoutId: "a",
        startedAt: new Date(2026, 11, 1, 17, 0),
        heaviestKg: 100,
        bestE1rmKg: 116.7,
      },
      {
        workoutId: "b",
        startedAt: new Date(2026, 11, 2, 17, 0),
        heaviestKg: 80,
        bestE1rmKg: null,
      },
      {
        workoutId: "c",
        startedAt: new Date(2026, 11, 3, 17, 0),
        heaviestKg: 110,
        bestE1rmKg: 121,
      },
    ];
    const view = await wrap(
      <ExerciseStatsScreen
        record={{ ...squat, workouts: 3 }}
        progress={mixed}
        onBack={jest.fn()}
      />,
    );
    expect(
      screen.getByTestId("progress-chart").props.accessibilityLabel,
    ).toMatch(/fra 116,7 til 121 kilo$/);

    await view.unmount();
    await wrap(
      <ExerciseStatsScreen
        record={{ ...squat, bestE1rmKg: null, workouts: 2 }}
        progress={mixed.slice(0, 2)}
        onBack={jest.fn()}
      />,
    );
    expect(screen.queryByTestId("progress-chart")).toBeNull();
    expect(
      screen.getByText(
        "For få økter med 12 reps eller færre til en 1RM-graf i valgt periode.",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Beste est. 1RM: –")).toBeTruthy();
  });

  describe("weight unit on the exercise page (#127)", () => {
    const bench: ExerciseRecord = {
      ...squat,
      heaviestKg: 120,
      heaviestReps: 3,
      bestE1rmKg: 121,
    };
    const benchRow: ExerciseListEntry = {
      ...squatRow,
      ...bench,
      heaviestLoadKg: 120,
    };

    test("Given lbs selected, when I open the exercise from the list, then the page shows the same lbs numbers as the list row", async () => {
      const list = await wrap(
        <StatsScreen
          records={[benchRow]}
          onBack={jest.fn()}
          onOpenExercise={jest.fn()}
        />,
        "lbs",
      );
      expect(
        screen.getByText("Tyngste 264,6 lbs × 3 · 1RM ≈ 266,8 lbs"),
      ).toBeTruthy();
      await list.unmount();

      await wrap(
        <ExerciseStatsScreen
          record={bench}
          progress={progress}
          onBack={jest.fn()}
        />,
        "lbs",
      );
      expect(screen.getByLabelText("Tyngste løft: 264,6 lbs × 3")).toBeTruthy();
      expect(screen.getByLabelText("Beste est. 1RM: 266,8 lbs")).toBeTruthy();
      expect(
        screen.getByTestId("progress-chart").props.accessibilityLabel,
      ).toMatch(/fra 257,3 til 266,8 pund$/);
      expect(screen.queryByText(/kg/)).toBeNull();

      const plot = screen.getByTestId("progress-chart-plot");
      await act(async () =>
        fireEvent(plot, "layout", {
          nativeEvent: { layout: { width: 220, height: 180 } },
        }),
      );
      await act(async () =>
        fireEvent(plot, "responderGrant", { nativeEvent: { locationX: 205 } }),
      );
      expect(screen.getAllByText("266,8 lbs").length).toBeGreaterThanOrEqual(
        2,
      );
    });

    test("Given kg selected, when I open the exercise, then the page still shows kg as stored", async () => {
      await wrap(
        <ExerciseStatsScreen
          record={bench}
          progress={progress}
          onBack={jest.fn()}
        />,
        "kg",
      );
      expect(screen.getByLabelText("Tyngste løft: 120 kg × 3")).toBeTruthy();
      expect(screen.getByLabelText("Beste est. 1RM: 121 kg")).toBeTruthy();
      expect(
        screen.getByTestId("progress-chart").props.accessibilityLabel,
      ).toMatch(/fra 116,7 til 121 kilo$/);
      expect(screen.queryByText(/lbs/)).toBeNull();
    });
  });
});
