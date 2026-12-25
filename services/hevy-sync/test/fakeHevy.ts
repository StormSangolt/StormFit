/** A small Hevy server for tests: keeps what it is sent, and can fail on demand. Never the real Hevy. */
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export const FAKE_KEY = 'FAKE-HEVY-KEY-FOR-TESTS-0001';

/** `status` answers without doing anything; `lost` does what was asked, but the answer never comes. */
export type Fault = { status: number } | 'lost';

export async function startFakeHevy() {
  const workouts: any[] = [];
  const templates: any[] = [
    { id: 'BENCH001', title: 'Bench Press (Barbell)', type: 'weight_reps', is_custom: false },
    { id: 'PULLUP01', title: 'Pull Up (Weighted)', type: 'bodyweight_weighted', is_custom: false },
  ];
  const faults: { path: string; fault: Fault }[] = [];
  const requests: string[] = [];

  const readBody = async (req: IncomingMessage) => {
    let text = '';
    for await (const chunk of req) text += chunk;
    return text ? JSON.parse(text) : null;
  };
  const paged = (name: string, all: unknown[], url: URL) => {
    const size = Number(url.searchParams.get('pageSize'));
    const page = Number(url.searchParams.get('page'));
    return { page, page_count: Math.max(1, Math.ceil(all.length / size)), [name]: all.slice((page - 1) * size, page * size) };
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://fake');
    const name = `${req.method} ${url.pathname}`;
    requests.push(name);
    const body = await readBody(req);
    const send = (status: number, answer: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(answer));
    };
    if (req.headers['api-key'] !== FAKE_KEY) return send(401, { error: 'Invalid api key' });
    const i = faults.findIndex((f) => f.path === name);
    const fault = i >= 0 ? faults.splice(i, 1)[0]!.fault : null;
    if (fault && fault !== 'lost') return send(fault.status, { error: 'secret text from Hevy' });

    let answer: [number, unknown] = [404, {}];
    if (name === 'GET /v1/exercise_templates') answer = [200, paged('exercise_templates', templates, url)];
    if (name === 'GET /v1/workouts/events') {
      const events = workouts.map((workout) => ({ type: 'updated', workout })).reverse();
      answer = [200, paged('events', events, url)];
    }
    if (name === 'POST /v1/exercise_templates') {
      const id = `CUSTOM${templates.length}`;
      templates.push({ id, title: body.exercise.title, type: body.exercise.exercise_type, is_custom: true, sent: body.exercise });
      answer = [200, { id }];
    }
    if (name === 'POST /v1/workouts') {
      const unknown = body.workout.exercises.some((e: any) => !templates.some((t) => t.id === e.exercise_template_id));
      if (unknown) return send(400, { error: 'Invalid exercise template id' });
      const workout = { id: `hevy-${workouts.length + 1}`, ...body.workout };
      workouts.push(workout);
      answer = [201, { workout: [workout] }];
    }
    if (fault === 'lost') return void req.socket.destroy();
    send(...answer);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    workouts,
    templates,
    requests,
    failNext: (path: string, ...next: Fault[]) => faults.push(...next.map((fault) => ({ path, fault }))),
    count: (name: string) => requests.filter((r) => r === name).length,
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
