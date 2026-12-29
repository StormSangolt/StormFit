# Architecture

How the pieces fit together and how data moves. This is a map, not a copy of the code.
Behaviour lives in [SPEC.md](../SPEC.md), workflow in [PLAN.md](PLAN.md), runbooks in
[OPERATIONS.md](OPERATIONS.md) and rules in [AGENTS.md](../AGENTS.md).

**Update this file in the same PR when a change touches:** boot or auth flow, outbox/push/pull
order or conflict rules, which tables or entities sync, module boundaries, or server schemas and
events.

## Kort fortalt (på norsk)

Resten av fila er en detaljert referanse på engelsk, skrevet for den som endrer synk, innlogging eller databasen. Her er hovedtrekkene i enkelt språk.

**Tre deler:**
1. **Appen** (`apps/mobile`) viser skjermene og har en lokal SQLite-database på telefonen.
2. **Serveren** (Supabase, Postgres) lagrer alt på nett, passer på at hver bruker bare ser sine egne data, og har innlogging.
3. **Hendelser** (`services/` og køer i Postgres) bruker serveren til å gi beskjed til andre deler, for eksempel feeden og sendingen til Hevy.

**Slik går en trening:**
1. Du logger et sett. Appen skriver det til SQLite med en gang, og legger samtidig en melding i en kø kalt *outbox*. Dette virker uten nett.
2. Når telefonen er på nett, sender appen outbox-køen til serveren. Hver rad har en id laget på telefonen, så å sende den to ganger gir ingen duplikater.
3. Appen henter også endringer fra serveren (for eksempel fra en annen telefon). Er en rad endret på telefonen og ikke sendt ennå, beholdes telefonens versjon. Ellers vinner serveren. Slettinger huskes som «slettemerker» så de også når de andre telefonene dine.
4. Når en økt er ferdig, legger serveren en hendelse i køene. Én kø bygger feeden til vennene dine, en annen sender økten til Hevy hvis du har lagt inn nøkkelen din.

**Viktige regler:**
- Å logge en økt skal aldri kreve nett.
- Hver modul i appen (`src/modules/<navn>`) har én åpen inngang, `index.ts`. Andre moduler bruker bare den, aldri filene inni.
- Hver tabell på serveren har tilgangsregler (RLS). Appen har aldri en hemmelig servernøkkel.
- Sosiale ting (følge, feed) og Hevy-nøkkelen krever nett og lagres ikke i SQLite.

**Hvor ser jeg etter hva:** tabellen «Where to look» nederst peker til riktig fil. `docs/CODEMAP.md` har alle appfilene på én linje hver.

## System map

```
┌──────────────────────────── Expo app (apps/mobile) ────────────────────────────┐
│  src/app/ (routes) + src/wiring/  →  src/modules/<name>/ (public index.ts)    │
│                            │                       │                           │
│                    src/db/ (SQLite + outbox)   src/lib/ (infrastructure)       │
│                            │                                                   │
│            outbox (SQLite) ── push / pull ── Supabase Auth + PostgREST         │
└────────────────────────────┼───────────────────────────────────────────────────┘
                             ▼
               Supabase Postgres
  schemas: workouts (app data) · social · hevy · events (pgmq)
  triggers: server_updated_at, tombstones, event publishing
```

## Layers and directories

| Where | Owns | Notes |
| --- | --- | --- |
| `apps/mobile/src/app/` | expo-router routes | Thin. Pick a module screen and pass deps and user id. Auth guard in `_layout.tsx`. |
| `apps/mobile/src/modules/<name>/` | Feature screens, domain logic, local writes | Import another module only through its `index.ts` (enforced by ESLint). Inside a module, relative imports. |
| `apps/mobile/src/wiring/` | App wiring shared between routes | Starts a routine/workout (dialogs, navigation) and owns the rest timer. May import modules; modules never import wiring. |
| `apps/mobile/src/db/` | SQLite client, schema, change listener | All local tables and the outbox live in `schema.ts`. `dbChanges`/`useDbQuery` refresh screens. |
| `apps/mobile/src/lib/` | Shared infrastructure | `Result`/`AppError`, log, theme, preferences, Supabase client, injected deps. Never imports modules. |
| `apps/mobile/src/i18n/` | i18next setup, `locales/{nb,en}` | Every UI string has a key in both languages. |
| `services/contracts/` | Versioned event types | Only shared code between the app and future services. |
| `supabase/migrations/` | Postgres schemas, RLS, triggers | Named after the owning service (`*_workouts_*`, `*_social_*`, `*_hevy_*`, `*_events_*`). Tests in `supabase/tests/`. |
| `scripts/` | Developer and agent tools | Docs check, PR tools, i18n check, seed, audit. |

## Modules

| Module | Role |
| --- | --- |
| `auth` | Session startup, sign-in/out, auth actions. |
| `sync` | Outbox queue, push, pull, remote (PostgREST), server health, sync status. |
| `workout` | Active and saved workouts, sets, rest timer, finish/edit/delete. Finish drops unfinished sets and the exercises removed in the incomplete-sets sheet (outbox deletes in the same transaction). |
| `routines` | Routine list/editor, start routine. |
| `exercises` | Exercise library (`starter-exercises.json`, or local `hevy-exercises.json` via Metro), search/filter, picker, own exercises («Ny øvelse», `createCustomExercise` via `writeAndQueue`, #26). |
| `profile` | Profile, history, calendar, settings, language, data export, privacy statement (`/privacy`, also open without a session), body weight log (`body_measurements` via `writeAndQueue`). |
| `stats` | Local statistics: muscle counts, trends, records, comparison. |
| `social` | Find users by username, show a profile (#6), follow it (#7), make the own profile private and answer follow requests (#8), the feed on Hjem (#11), a workout opened from it with its sets (#270), and the workouts and numbers on the profile of someone the user follows (#271). Goes straight to `social.profiles`, `social.follows` and `social.feed_items` over PostgREST: needs the network, not stored in SQLite, not part of sync. |
| `hevyImport` | Import workouts or body measurements from a Hevy CSV. |
| `hevySync` | Save, replace and remove the user's Hevy key on the server (#18). Online only: the key is never in SQLite or the outbox. |

Dependency rules:

- Modules talk only through their public `index.ts`; never import another module's internals.
- Prefer wiring in `src/app/` or `src/wiring/` over adding a new cross-module import.

Cross-module imports in non-test source (generated from the code; `npm run docs:arch`):

<!-- BEGIN GENERATED:module-graph -->
- `exercises` → `sync`
- `hevyImport` → `exercises`, `routines`, `stats`, `sync`, `workout`
- `profile` → `auth`, `hevyImport`, `routines`, `stats`, `sync`, `workout`
- `routines` → `exercises`, `sync`, `workout`
- `social` → `stats`, `workout`
- `stats` → `exercises`, `workout`
- `workout` → `exercises`, `sync`

Leaves (no imports from other modules): `auth`, `hevySync`, `sync`.
<!-- END GENERATED:module-graph -->

## Runtime flows

### Startup

1. `app/_layout.tsx`: `PreferencesProvider` → `RootShell`.
2. `useLocalDbMigrations` (Drizzle migrations in `apps/mobile/drizzle`) and
   `useExerciseLibrarySeed` finish before the UI renders.
3. `AuthProvider` loads the saved session offline-first (`modules/auth/startup.ts`): a saved
   session is enough to start, renewal runs in the background, and failures become a coded
   `ErrorView` instead of a hang.
4. `Stack.Protected` shows tabs and modals when signed in, the sign-in screen when not.
   «Glemt passord» checks the emailed code and saves the new password with a separate in-memory client; the app
   signs in after that, and then signs out the user's other phones.
5. `TabsLayout` starts persistence wiring: `useAdoptLocalUser` (moves offline-mode data to the
   account at first sign-in, queued changes included), `useOutboxSync`, and the active-workout resume bubble.

### Reading (local only)

- Screens read SQLite through `useDbQuery(query, deps, tables)`; one shared listener batches
  changes and refreshes each screen once (`db/dbChanges.ts`, `db/useDbQuery.ts`). Outbox-only
  changes do not refresh screens.
- Statistics, history and comparisons are pure local computations over SQLite (`modules/stats`).
  Nothing on the read path needs the network. The exception is other users' profiles and the feed (`modules/social`),
  which are read from the server and show a normal error without network. Following (#7) is also online
  only, never in the outbox: the server decides the status (`accepted` or `pending`) and the button shows its answer.
  The same goes for the private-profile switch and the answers to follow requests (#8).

### Writing (offline-first)

1. A screen calls a module function with `RepositoryDeps` (`db`, `now`, `newId`) and often wraps
   it in `attempt`, so expected failures return `Result` with a module error code.
2. In one SQLite transaction: write each changed local row through `writeAndQueue`
   (`sync/writes.ts`), which upserts the row and queues its outbox upsert via `enqueue`
   (`sync/outbox.ts`). `enqueue` merges a new upsert into an already waiting upsert for the
   same entity and id (keeping its queue position), and `seq` gives the queue a fixed order.
   Every queue row has the `user_id` of the user who made the change: upserts take it from the row
   or its parent (`ownerOf`), deletes are told it by the caller.
3. The outbox payload is the remote (Postgres) row shape: snake_case, ISO dates, built from
   the local row by `toRemoteRow` using the entity description in `sync/entities.ts`.
4. Local writes never wait for the network. Logging works with no signal and no session.

### Push

- `sync/useOutboxSync.ts` runs on start, 3 s after local writes, on foreground, every 60 s, and
  on an explicit «Sync now» / «Retry».
- `sync/push.ts` `pushOutbox`: drops stale upserts (local row gone), collapses waiting upserts
  (#172), reads the signed-in user's due rows by `nextRetryAt`, and `planBatches` sends upserts grouped per table,
  parents first in `SYNCED_ENTITIES` order (`sync/entities.ts`); deletes keep queue order, at most 100 per request. Sent rows
  are removed only if their payload did not change meanwhile. After the outbox drains, `pushOutbox`
  flushes the signed-in user's `pending_completed_publishes` in `app_meta` (queued by
  `finishWorkout`, by `saveWorkoutEdits` when something changed (#12), and on workout resurrection in
  `pull.ts` #242) through the
  `workouts.publish_workouts_completed` RPC once all queued writes for that workout, its exercises
  and its sets have succeeded (#37). A workout edited while that call runs stays pending. Editing a
  private Hevy import does not queue it; sharing it does.
- Only the user who made a change sends it. Another user's rows stay queued on the phone, are not
  counted in sync status and do not hold back `workout.completed.v1`. A round still running at
  sign-out stops before its next request, so nothing goes out with the next user's session.
- Rows queued before `user_id` existed got their user in local migration `0012`. A delete whose user
  could not be found has `user_id` null and is not sent; pull claims it for the user whose server
  data still has the row (a set also when its exercise is deleted here), and `enqueue` for the user who
  writes the same row again. Until a user's first full pull has claimed theirs, such a delete of an
  exercise or set holds back their `workout.completed.v1` (#169). The migration also clears the pull cursors, so every user pulls everything once.
- A delete is sent before a newer upsert of the same row: `enqueue` makes the delete due at once, and
  while it is in backoff push holds the upsert and the rows under it (`readSendable`, #169).
- HTTP handling: rejected rows (4xx, including RLS 403) are isolated and backed off; 401 renews
  the session once and signs out locally only if the server refuses the renewal; offline,
  408, 429 and 5xx leave rows untouched and pause automatic rounds (`sync/serverHealth.ts`).
- UI sync problems (rejected or stale rows) come from `sync/status.ts`.

### Pull and conflicts

- `sync/pull.ts` `pullOwnData` fetches own custom exercises, routines, workouts, workout
  exercises, sets and body measurements plus tombstones via `RemoteStore`/`PullSource` (`sync/remote.ts` → PostgREST). The fetch reads the
  synced entity list and owner columns from `sync/entities.ts`; each remote row is parsed into
  a local row by `fromRemoteRow` from the same mapping, then merged.
- An app built with only the starter list (the public APK) first fetches the shared exercise library from
  `workouts.exercises` (`exercises/remoteLibrary.ts`, `useOutboxSync`'s `beforePull`, #365), so pulled rows find their
  exercises. At most once a week, on «Synk nå», and at once when a pull left out rows with an unknown exercise
  (they are then pulled again). It only adds and updates. A failure does not stop the pull.
- Incremental cursor in `app_meta`: `server_updated_at` of the newest pulled change, with an
  overlap window before it is settled (`PullCursor` in `pull.ts`). Raise `CURSOR_VERSION` when pull
  starts using data older app versions skipped; every phone then pulls everything once.
- Merge rules in one transaction:
  - only the signed-in user's rows;
  - rows with pending local outbox changes are never overwritten; the queue is read in the merge
    transaction, so a change made while the request was under way counts;
  - a row that was queued when the request started but sent before the merge is left alone and the
    cursor stays, since the answer may be older than what was sent;
  - otherwise the server's version wins, whatever `updated_at` says. The server keeps the write that
    reached it last, so phones agree on every row the server has;
  - a row merely missing from the response is kept; deletions apply only from
    `workouts.tombstones`. Triggers write one for each deleted workout, routine, body measurement,
    routine exercise, workout exercise and set (#64), one per user and row. Rows that go because their parent was deleted
    get none; the parent's covers them. Inserting the row again clears its tombstone,
    except for a workout exercise;
  - an active workout is never deleted remotely, and neither are its exercises and sets: the cursor
    stays, so those tombstones are pulled again and applied once the workout is finished;
  - deleted on another phone but edited here → the whole workout is queued again and push runs
    in the same sync round (#242). Same for a deleted workout exercise that has unsent changes, or
    a set with unsent changes: the exercise is queued again with all its sets (#64).
    Push runs before pull, so the exercise may already be back without its sets: a workout exercise
    stored on the server after its tombstone gets the sets missing on the server queued;
  - a routine deleted on another phone → its workouts here lose `routine_id`, in SQLite and in
    their waiting outbox upserts, which are due again and pushed in the same sync round (#65). A
    routine with its own change waiting keeps its workouts, since push brings it back;
  - an incomplete pull (unknown exercise) is retried next time.
- Starter exercises (#142): once the Hevy list has replaced the starter list,
  `wiring/moveStarterExercises.ts` points finished workouts, routines and rest times at the Hevy
  exercise. It runs at start (before adoption) and after each successful pull (`useOutboxSync`'s
  `afterPull`). It is local only: nothing is queued and `updated_at` stays, so a phone that is behind
  cannot overwrite the server. The server keeps the starter exercise until the row is edited. Replaced
  starter exercises stay in SQLite, hidden in the picker, so pull can store rows that name them.

- Values the server refuses (#166): Hevy imports before #160 could store negative or too large numbers
  and titles over 200 characters. `wiring/clearRejectedValues.ts` runs at start, before adoption and
  sync: in finished workouts still waiting in the outbox it empties those numbers and cuts the titles,
  queues the rows again (`workout/rejectedValues.ts`) and makes the user's refused rows due.

### Auth

- Supabase Auth via `@supabase/supabase-js`; only the publishable/anon key is in the app. The
  session is stored in SQLite-backed localStorage under `sb-<project-ref>-auth-token`.
- The username is chosen at sign-up and sent as metadata; `social.handle_new_user` stores it in the transaction
  that creates the account, so a taken name (unique constraint) gives no account. Auth has no code for this, so the
  app then asks `public.is_username_taken`. Accounts without one choose it in Settings (`auth/username.ts`, #255).
- «Fortsett med Google» (`auth/google.ts`, #3) opens `/auth/v1/authorize` in the system's sign-in browser with a PKCE
  challenge, returns to `stormfit:///sign-in` with a one-time code, swaps it for tokens and hands them to
  `supabase.auth.setSession`. A new Google user gets a profile without a username and chooses it in Settings.
- Expired saved sessions still start the app offline; token refresh runs only in the
  foreground. Sign-out works offline.
- «Slett konto» (`profile/deleteAccount.ts`, #28) needs the network and goes in this order: the RPC
  `public.delete_own_account`, then `sync/clearUser.ts` removes the user's local rows, queue and
  `app_meta` keys (`…:<user or row id>`), then sign-out, then the local removal once more in case a
  pull was under way. Without a confirmed answer nothing local is touched; asking again is safe.
- `EXPO_PUBLIC_OFFLINE_MODE=1` uses a fixed local user (`OFFLINE_USER_ID`), never talks to
  Supabase, and never syncs. Data from offline mode is adopted by the account at first sign-in.
  Hevy imports (workouts and measurements) get the ids the account would have given them, so the
  same file imported on two phones is one set of rows (`sync/adopt.ts`);
  copies that differ are all kept, each with an id of its own, also when the file is moved again.

### Logging and crash reporting

- App code logs only through `@/lib/log` (`log.debug/info/warn/error`). Entries carry `timestamp`,
  `flow`, `operation`, `code`, optional `status`/`offline` and safe scalar `fields`; never
  secrets, personal data, tokens or payloads.
- `lib/crashReporting.ts` initialises `@sentry/react-native` when `EXPO_PUBLIC_SENTRY_DSN` is set
  and offline mode is off (dev-build/prod; tests, missing DSN and offline mode are a no-op).
  Only an allowlist leaves the device: `code`, `flow`, `operation`, `http_status`, `offline`,
  `error_type`, app version/build, platform and an anonymous per-launch session id. Raw log
  messages are replaced by a fixed message from code/flow/operation; exceptions keep a
  token-checked type and stack but the value is replaced by the code; user, extra, request,
  contexts, arbitrary tags, transaction/spans and non-`app` breadcrumbs are dropped. Stack
  traces/frame symbols and `debugMeta` stay for symbolication (no user data); Sentry scope
  attributes are not used because core merges them into logs after `beforeSendLog`. `log.error`
  becomes both a Sentry structured log and an issue; uncaught JS errors/rejections without a log
  code get `SP-APP-004` and version/platform/session tags in `beforeSend`; `warn` goes to Sentry
  structured logs once per code/flow/operation per app session plus a breadcrumb; `info`/`debug`
  stay local. `sendDefaultPii: false`, Sentry console auto-capture is off, transactions are
  dropped, and Tracing, Session Replay and Feedback are off (URLs and workout content are
  personal). `Sentry.wrap` runs only when reporting is enabled.
- Native crash reporting is opt-in and off by default: `app.config.js` and `metro.config.js`
  only enable `@sentry/react-native/expo` and Sentry Metro bundling when `EXPO_PUBLIC_SENTRY_DSN`
  is set and offline mode is off. When enabled, native crash reporting is initialised before JS
  from a generated `sentry.options.json` (`plugins/withSentryNativeScrub.js`, paired with
  `useNativeInit`); the native SDK runs the same allowlist scrub in native
  `beforeSend`/`beforeBreadcrumb` and tags events with `SP-APP-003`, version and platform. Native
  sessions, hangs, ANR, watchdog, screenshots, view hierarchy, logging and native breadcrumbs stay
  off. Offline mode and missing DSN skip both native init and JS init.
- Sentry opt-in setup, privacy scope and optional build variables are documented in `OPERATIONS.md`.

### Server (Supabase/Postgres)

- Schemas: `workouts` (exercises, routines, routine_exercises, workouts, workout_exercises, sets,
  body_measurements, tombstones), `social` (profiles, follows, feed_items, deleted_workouts,
  processed_events), `hevy` (links,
  sync_jobs, exercise_mappings, processed_events), `events` (subscriptions and pgmq publish).
- Today the app reads/writes `workouts` through PostgREST and calls the
  `workouts.publish_workouts_completed` RPC after pushing a finished or edited workout's rows, which stamps
  the server-guarded `workouts.workouts.completed_published_at` column atomically and fans out
  the workout through `events.publish` (#37): `workout.completed.v2` with the ticked sets to `social_workout_events`
  (#270), and `workout.completed.v3` to `hevy_workout_events` (#20). v3 also has the title, the notes on exercises and
  what is needed to find or make each exercise in Hevy; those notes must never go to `social`. Each queue gets one event per change. Body weight counts in its `totalVolumeKg`, but rounded to 10 kg and moved by up to
  7 kg at random (`workouts.shared_body_weight_kg`), so followers cannot work out the exact weight (#259, #276).
  It is drawn once per event, so everyone who sees the workout gets the same volume.
  The user's own screens use the exact, local number.
  The events are sent again when times, note, visibility, exercises or ticked sets differ from the last one
  (`completed_published_content` and `completed_published_sets`, fingerprints); an unchanged workout gives no new event. `workouts.publish_missing_sets()` sent v2 once for workouts published before it; those with
  changes not yet published wait for the app's own call. A published workout
  that becomes `private` is published by a trigger as soon as its row arrives, so a refused set cannot
  keep it visible (#12). `social` and `events` are ready for phases 3–5 and the
  future Edge Functions. Event shapes live in `services/contracts/src/events.ts`.
- Hevy jobs (#19): pg_cron runs `hevy.consume_workout_events()` every minute. It reads `hevy_workout_events` and
  keeps one `hevy.sync_jobs` row per workout with the payload of `workout.completed.v3`, because `hevy` may not read
  `workouts`. No job is made without an enabled key, for a workout imported from Hevy (version 5 id), or for one that
  ended over a day before the key was first saved. A newer event replaces the payload until the workout may have been
  sent; after that a change does not reach Hevy. `workout.deleted.v1` makes a job that is not sent `skipped`.
  Handled messages are deleted; one that fails 60 times (about an hour) goes to `pgmq.a_hevy_workout_events`; after
  fixing the cause, send its `message` again with `pgmq.send('hevy_workout_events', message)`.
- Hevy worker (#20, #21): `hevy.wake_worker()` runs every minute and, when a job is due, calls the Edge Function
  `hevy-send-workouts` (`services/hevy-sync/functions/`) through pg_net with a shared secret. Without the address and
  secret in Vault nothing is sent. The function takes one job at a time per user (`hevy.claim_job`, locked for five
  minutes), finds each exercise in Hevy (Hevy's own id, the one used last time in `hevy.exercise_mappings`, the same
  name and type, else a new custom exercise), calls `hevy.mark_sending` and posts the workout.
  Hevy has no idempotency key. `mark_sending` therefore sets `uncertain_since`, which only a refusal (4xx) or success
  clears; while it is set, the next try first looks for the workout in Hevy's `/v1/workouts/events` by its times.
  Network faults, 429 and 5xx are tried again after 1, 2, 4 … minutes (at most 6 hours, 20 tries). 401/403 and other
  4xx fail at once; a new key starts those stopped by the old one. Removing the key deletes the jobs that are not sent,
  but one Hevy may have is kept as `skipped` without its payload, so it is never sent twice. The payload is null once the workout is sent.
- Hevy status (#22): the app asks `public.hevy_sync_status()` for the workouts Hevy did not get at the first try, when
  Profile or the Hevy screen shows, and `public.retry_hevy_sync()` makes them due now. Nothing is stored on the phone.
- Deleting a row in `auth.users` cascades to everything the user owns in `workouts`, `social` and
  `hevy`, tombstones included. `routine_exercises.exercise_id` and `workout_exercises.exercise_id`
  are checked at commit, so the cascade can remove a custom exercise together with the rows that use
  it. Deleting only an exercise that is in use still fails (23503) (#231).
- `public.delete_own_account()` takes no argument and deletes only the caller (`auth.uid()`) and
  the rows about them in Supabase Auth's log (`auth.audit_log_entries`, which has the email), then
  calls `events.forget_user`, which removes every message where a field directly in the payload is
  the user's id, from all queues and archives. Never nest user ids deeper in an event (#28).
- `social.profiles`: every signed-in user can find every profile, but the column grant gives only id, username,
  display name, avatar and whether it is private (#6). Workouts of others come only through `social.feed_items`.
- Profile pictures (#2): bucket `avatars`, one JPEG per picture at `<user id>/<random id>.jpg`. The bucket is public, so
  whoever has the address can open a picture; only the owner can list, add and remove, and nobody can overwrite.
  `avatar_url` holds that path, and a check keeps it in the user's own folder. The app uploads, points the profile to the
  new file and then removes old ones. Files do not go with the account, so the app removes them before `delete_own_account()`.
- `social.follows` (#7): the app inserts only the two ids; a trigger sets `accepted` for an open profile and
  `pending` for a private one. Only the two users can see or remove a follow.
  Only the followee can accept (`pending` → `accepted`, never back); declining or withdrawing deletes the row (#8).
  Making a profile private keeps its followers, and opening it leaves waiting requests `pending`.
- RLS is enabled on every table with explicit policies. Never a service-role key in the app.
  A workout or routine exercise can only name a shared exercise or the user's own; anything else is
  refused with 403, which push treats as a rejected row (#233).
- Hevy key (#18): the app calls `public.save_hevy_key`, `remove_hevy_key` and `has_hevy_key` (`hevy` is
  not exposed to the API). The key is stored only in Supabase Vault, `hevy.links` holds its id, and the
  functions answer yes/no or nothing, so no user can read a key back. A trigger on `hevy.links` deletes
  the secret when the link is replaced or removed, also when the account is deleted.
- Feed (#9, #10): pg_cron runs `social.consume_workout_events()` every minute, one run at a time. From
  `social_workout_events` it reads `workout.completed.v2` (and any v1 left from before #270) and keeps one `social.feed_items` row per
  workout, with the sets in `exercises` (null after a v1). The app reads that column only when a workout is
  opened, under the same RLS policy. `social.processed_events` makes a repeated event harmless; of several events about the
  same workout the newest wins. Private workouts get a row too, which RLS shows only to the owner.
  Handled messages are deleted; one that fails 60 times (about an hour) goes to
  `pgmq.a_social_workout_events`; after fixing the cause, send its `message` again with
  `pgmq.send('social_workout_events', message)`.
  `workout.deleted.v1` removes the user's own row and is remembered in `social.deleted_workouts` (per
  workout and user), so an older `workout.completed` event that comes late does not bring the workout
  back. A newer one does: the workout was pushed again after the deletion.
- Numbers on a profile (#271): the app calls `social.profile_stats`, which counts workouts, volume, workouts per week and
  records per exercise from `social.feed_items`. It runs as the caller, so the feed's RLS policy decides what counts, and
  private workouts are left out for the owner too. Records use the logged weight and reps only, never body weight.
- Migrations are applied to cloud by the *Deploy database* workflow; see `OPERATIONS.md`.

## Local vs remote data

- `apps/mobile/src/db/schema.ts` mirrors the `workouts` tables the app syncs. Source of truth
  for entity order, local tables and column mapping: `sync/entities.ts` (`SYNCED_ENTITIES`,
  `ENTITIES`).

Synced entities, in push order (generated from the code; `npm run docs:arch`):

<!-- BEGIN GENERATED:synced-entities -->
| Synced entity | Local SQLite table |
| --- | --- |
| `workouts.exercises` | `exercises` |
| `workouts.routines` | `routines` |
| `workouts.routine_exercises` | `routine_exercises` |
| `workouts.workouts` | `workouts` |
| `workouts.workout_exercises` | `workout_exercises` |
| `workouts.sets` | `sets` |
| `workouts.body_measurements` | `body_measurements` |
<!-- END GENERATED:synced-entities -->

- Of `exercises`, only the user's own are synced (both ways, no deletes yet); they go first, so rows
  naming them never arrive before them.
- Local-only: the exercise library (seeded from `apps/mobile/assets/data/starter-exercises.json`, or from the gitignored local `apps/mobile/assets/data/hevy-exercises.json` when present via Metro resolver; see [LICENSE](../LICENSE) and [NOTICE](../NOTICE); `workouts.exercises` on the server must hold the same UUIDs: migrations seed only the starter list, a Hevy list is loaded with `npm run db:exercise-library`), `exercise_rest`, `app_meta` (pull
  cursor, bookkeeping), `outbox`.
- The column mapping between local and remote rows lives only in `sync/entities.ts`: one entry
  per synced entity (local table, field kinds, owner, parent, remote-only columns). Outbox
  payloads (`toRemoteRow`), pull parsing (`fromRemoteRow`), `requeueWorkout`, stale-upsert
  pruning and push order all read it. A new synced column or table starts there, with its
  migration and the schema contract test.
- `routines.template_day_id` (#75) names the ready-made day a routine was copied from (null for the
  user's own). Set when it is created, kept through later edits, synced like any other column.
- Local migrations: edit `schema.ts`, then `npm run db:generate -w @stormfit/mobile`.
  Remote migrations: add a timestamped file in `supabase/migrations/` and pgTAP tests in
  `supabase/tests/`.

## Where to look

| Topic | File |
| --- | --- |
| Every app file in one line, module exports | `docs/CODEMAP.md` (generated) |
| Behaviour and product rules | `SPEC.md` |
| Local schema and outbox table | `apps/mobile/src/db/schema.ts` |
| Sync (push, pull, remote, status) | `apps/mobile/src/modules/sync/` |
| App wiring (routine start, rest timer) | `apps/mobile/src/wiring/` |
| Sync entity mapping and write helper | `apps/mobile/src/modules/sync/entities.ts`, `writes.ts` |
| Workout writes | `apps/mobile/src/modules/workout/writes.ts`, `workouts.ts` |
| Auth startup and offline mode | `apps/mobile/src/modules/auth/`, `lib/offlineMode.ts` |
| Postgres schema, RLS, triggers | `supabase/migrations/`, `supabase/tests/` |
| Events and queues | `services/contracts/src/events.ts`, `supabase/migrations/20261209000100_events_pgmq.sql` |
| Errors and results | `apps/mobile/src/lib/result.ts`, `apps/mobile/src/modules/*/errors.ts` |
| Logging and crash reporting | `apps/mobile/src/lib/log.ts`, `apps/mobile/src/lib/crashReporting.ts`, `apps/mobile/plugins/withSentryNativeScrub.js` |
| Checks and CI | `AGENTS.md`, `.github/workflows/ci.yml` |

## Updating this file

- Change code and this file in the same PR; keep it short and link to files and symbols instead
  of copying details that already live in schema or SPEC.
- Regenerate structural details with `npm run docs:arch`; `npm run docs:check` verifies blocks
  and local links (it runs in `npm run check` and the script tests).
