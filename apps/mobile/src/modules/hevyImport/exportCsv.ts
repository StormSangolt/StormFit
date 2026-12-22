import { kgToDisplayWeight, type WeightUnit } from '@/lib/weight';
import type { WorkoutView } from '@/modules/workout';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Local wall-clock time without a zone, e.g. «2026-12-01T17:30». The zone goes
 * in its own column, so this text (and the import id made from it) is the same
 * with and without it.
 */
function formatTime(date: Date): string {
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = date.getSeconds();
  return `${year}-${month}-${day}T${hours}:${minutes}${seconds ? `:${pad(seconds)}` : ''}`;
}

/** The phone's UTC offset at `date` (it differs across DST), e.g. «+01:00». */
function formatOffset(date: Date): string {
  const minutes = -date.getTimezoneOffset();
  const abs = Math.abs(minutes);
  return `${minutes < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

function numberText(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '';
  return String(Number(value.toFixed(6)));
}

/** RFC 4180 field: quote when it holds a comma, quote or line break, and double inner quotes. */
function csvField(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * Turns finished workouts into a Hevy-like CSV, one row per set (#85).
 * The import parser reads the same columns, so the output can be re-imported.
 * Weight uses `unit`; empty values stay empty fields rather than 0.
 */
export function workoutsToCsv(workouts: readonly WorkoutView[], unit: WeightUnit = 'kg'): string {
  const weightColumn = unit === 'lbs' ? 'weight_lbs' : 'weight_kg';
  const header = [
    'title',
    'start_time',
    'end_time',
    'description',
    'exercise_title',
    'exercise_notes',
    'set_index',
    'set_type',
    weightColumn,
    'reps',
    'distance_km',
    'duration_seconds',
    'start_utc_offset',
    'end_utc_offset',
  ];
  const lines = [header.join(',')];

  for (const workout of workouts) {
    const title = workout.title ?? '';
    const startTime = formatTime(workout.startedAt);
    const endTime = workout.endedAt ? formatTime(workout.endedAt) : '';
    const startOffset = formatOffset(workout.startedAt);
    const endOffset = workout.endedAt ? formatOffset(workout.endedAt) : '';

    for (const exercise of workout.exercises) {
      exercise.sets.forEach((set, setIndex) => {
        const weight =
          set.weightKg === null ? null : unit === 'kg' ? set.weightKg : kgToDisplayWeight(set.weightKg, unit);
        const setType = set.setKind === 'drop' ? 'dropset' : set.setKind;
        const row = [
          title,
          startTime,
          endTime,
          workout.notes ?? '',
          exercise.name,
          exercise.notes ?? '',
          String(setIndex),
          setType,
          numberText(weight),
          numberText(set.reps),
          set.distanceM === null ? '' : numberText(set.distanceM / 1000),
          numberText(set.durationS),
          startOffset,
          endOffset,
        ];
        lines.push(row.map(csvField).join(','));
      });
    }
  }

  return lines.join('\n');
}
