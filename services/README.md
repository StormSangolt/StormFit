# Services

Each service owns one Postgres schema. No service reads, writes or joins
another service's schema; they talk through versioned events (pgmq, see
`contracts/`) or the owning service's API.

| Service     | Schema     | Migrations (in `supabase/migrations/`) |
|-------------|------------|----------------------------------------|
| workout     | `workouts` | `*_workouts_*.sql`                      |
| social      | `social`   | `*_social_*.sql`                        |
| hevy-sync   | `hevy`     | `*_hevy_*.sql`                          |
| (platform)  | `events`   | `*_events_*.sql` – event fan-out to queues |

Why migrations aren't in `services/<name>/migrations`: the Supabase CLI
applies migrations from a single folder in timestamp order. We keep that
folder and name each file after the service that owns it. Edge Functions for
each service live in `services/<name>/functions` and are wired up in
`supabase/config.toml`. The first is `hevy-sync/functions/hevy-send-workouts`; its
tests run against a fake Hevy server (`npm run test:scripts`).

`contracts/` is the only shared code: event and API types.
