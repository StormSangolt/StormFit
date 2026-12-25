/** The parts of Hevy's public API the worker uses (https://developers.hevy.com/docs). */

export interface HevyTemplate {
  id: string;
  title: string;
  type: string;
}

export interface HevySet {
  type: 'warmup' | 'normal' | 'failure' | 'dropset';
  weight_kg: number | null;
  reps: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  custom_metric: number | null;
}

export interface HevyWorkout {
  title: string;
  description: string | null;
  start_time: string;
  end_time: string;
  is_private: boolean;
  exercises: { exercise_template_id: string; superset_id: null; pinned_notes: { content: string }[]; sets: HevySet[] }[];
}

export interface HevyCustomExercise {
  title: string;
  exercise_type: string;
  equipment_category: string;
  muscle_group: string;
  other_muscles: string[];
}

/** Hevy did not do what was asked. `status` is null without an answer: the request may still have been carried out. */
export class HevyError extends Error {
  readonly status: number | null;
  constructor(status: number | null) {
    super(status === null ? 'Hevy did not answer' : `Hevy answered ${status}`);
    this.status = status;
  }
  /** True when Hevy has refused the request, so nothing was made. */
  get refused(): boolean {
    return this.status !== null && this.status >= 400 && this.status < 500 && this.status !== 408;
  }
}

export interface HevyClientOptions {
  apiKey: string;
  baseUrl: string;
  fetch: typeof fetch;
  timeoutMs?: number;
}

const MAX_PAGES = 50;

export function createHevyClient({ apiKey, baseUrl, fetch, timeoutMs = 15_000 }: HevyClientOptions) {
  /** Never puts the key, the request or Hevy's own text in an error. */
  async function request(method: 'GET' | 'POST', path: string, body?: unknown): Promise<unknown> {
    let response: Response;
    try {
      response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'api-key': apiKey, accept: 'application/json', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new HevyError(null);
    }
    const text = await response.text().catch(() => '');
    if (!response.ok) throw new HevyError(response.status);
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  /** Every page of a list. A list that never ends counts as no answer: a part of it could hide a duplicate. */
  async function pages(path: string, onPage: (page: Record<string, unknown>) => boolean): Promise<void> {
    for (let page = 1; page <= MAX_PAGES; page++) {
      let answer: Record<string, unknown>;
      try {
        answer = (await request('GET', `${path}&page=${page}`)) as Record<string, unknown>;
      } catch (error) {
        if (error instanceof HevyError && error.status === 404 && page > 1) return; // past the last page
        throw error;
      }
      if (typeof answer !== 'object' || answer === null) throw new HevyError(null);
      if (onPage(answer) || page >= Number(answer.page_count ?? page)) return;
    }
    throw new HevyError(null);
  }

  return {
    /** Every exercise on the account: Hevy's own and the user's. */
    async listTemplates(): Promise<HevyTemplate[]> {
      const templates: HevyTemplate[] = [];
      await pages('/v1/exercise_templates?pageSize=100', (page) => {
        for (const t of (page.exercise_templates ?? []) as HevyTemplate[]) {
          templates.push({ id: String(t.id), title: String(t.title), type: String(t.type) });
        }
        return false;
      });
      return templates;
    },

    async createCustomExercise(exercise: HevyCustomExercise): Promise<string> {
      const answer = await request('POST', '/v1/exercise_templates', { exercise }).catch((error: unknown) => {
        // Here 403 means too many custom exercises, not a wrong key.
        throw error instanceof HevyError && error.status === 403 ? new HevyError(422) : error;
      });
      // The documentation says `{ id }`; a bare id is accepted too.
      const id = typeof answer === 'object' && answer !== null ? (answer as { id?: unknown }).id : answer;
      if ((typeof id !== 'string' && typeof id !== 'number') || String(id).trim() === '') throw new HevyError(null);
      return String(id).trim();
    },

    /** The id of a workout with these times that was made or changed in Hevy after `since`, or null. */
    async findWorkout(startTime: string, endTime: string, since: Date): Promise<string | null> {
      const near = (a: unknown, b: string) => Math.abs(Date.parse(String(a)) - Date.parse(b)) <= 1000;
      let found: string | null = null;
      await pages(`/v1/workouts/events?pageSize=10&since=${encodeURIComponent(since.toISOString())}`, (page) => {
        for (const event of (page.events ?? []) as { workout?: { id: unknown; start_time: unknown; end_time: unknown } }[]) {
          const w = event.workout;
          if (w && near(w.start_time, startTime) && near(w.end_time, endTime)) found = String(w.id);
        }
        return found !== null;
      });
      return found;
    },

    /** Sends the workout and returns its id in Hevy, or null when Hevy took it without telling the id. */
    async createWorkout(workout: HevyWorkout): Promise<string | null> {
      const answer = (await request('POST', '/v1/workouts', { workout })) as { workout?: unknown } | string;
      const made = typeof answer === 'object' && answer !== null ? answer.workout : null;
      const first = (Array.isArray(made) ? made[0] : made) as { id?: unknown } | null | undefined;
      return first?.id === undefined || first.id === null ? null : String(first.id);
    },
  };
}

export type HevyClient = ReturnType<typeof createHevyClient>;
