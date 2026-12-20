# Sikkerhetsmodell og modulgrenser

Oversikt over hvordan StormFit isolerer ansvar, beskytter brukerdata og holder hemmeligheter utenfor klienten. For detaljert oppstarts-, synk- og autentiseringsflyt, se [ARCHITECTURE.md](ARCHITECTURE.md).

## 1. Modulgrenser i appen

Mobilappen (`apps/mobile/src/modules/`) er delt i uavhengige moduler (`auth`, `sync`, `workout`, `routines`, `exercises`, `profile`, `stats`, `hevyImport`):

- Hver modul eksponerer et lite offentlig API i `index.ts`.
- Ingen modul får importere en annen moduls interne filer; grensene håndheves automatisk av ESLint (`no-restricted-imports`: import `@/modules/<name>`, aldri `@/modules/<name>/<file>`).
- Ren domenelogikk ligger i rene funksjoner uten React, SQLite eller nettverk, slik at den kan testes isolert.

## 2. Mikrotjenestegrenser i backend (Supabase / Postgres)

Backend følger én database med strenge skjemagrenser per tjeneste (se [services/README.md](../services/README.md)):

| Tjeneste | Postgres-skjema | Migreringsmønster |
| --- | --- | --- |
| `workout` | `workouts` | `*_workouts_*.sql` |
| `social` | `social` | `*_social_*.sql` |
| `hevy-sync` | `hevy` | `*_hevy_*.sql` |
| (plattform) | `events` | `*_events_*.sql` |

**Hvorfor denne grensen?**
- Hver tjeneste eier sitt eget skjema. Ingen tjeneste leser, skriver eller joiner rett i en annen tjenestes skjema.
- Kommunikasjon mellom tjenester går kun via versjonerte, idempotente hendelser gjennom `events.publish(name, payload)` og `pgmq`-køer (én kø per konsument).
- Delt kode er begrenset til typer i `services/contracts/`.
- Dette gir tydelig eierskap og gjør det mulig å skille ut en tjeneste senere, uten driftskompleksiteten av separate databaser i dag.

## 3. Offline-first og dataintegritet

- Treningslogging avhenger aldri av nettverket: data skrives først til lokal SQLite + `outbox`, og synkroniseres idempotent til Supabase senere.
- Brukerdata får klientgenererte UUID-er slik at gjentatte synkroniseringer (upsert) ikke lager duplikater.
- I offline-modus (`EXPO_PUBLIC_OFFLINE_MODE=1`) finnes ingen innlogging, e-post eller tokens, og appen sender ingen nettverkskall til Supabase.

## 4. Tilgangskontroll (RLS)

- **Row Level Security (RLS)** er aktivert på alle tabeller i Supabase med eksplisitte policyer.
- Kun innlogget bruker (`auth.uid()`) kan lese og endre egne rader.
- Publishable/anon key i klienten gir derfor ingen tilgang til andre brukeres data.
- Migreringer og RLS-policyer verifiseres automatisk i CI med pgTAP (`supabase test db`).

## 5. Hemmeligheter og telemetri

- **Ingen hemmeligheter i klienten:** `service_role` / `sb_secret_*`, databasepassord og tokens skal aldri inn i appkoden eller `EXPO_PUBLIC_*`.
- **Tredjepartsnøkler på server:** API-nøkler (som Hevy API-nøkler) hører kun hjemme på serversiden (Supabase Vault) og skal aldri logges.
- **Minimal logging og feilrapportering:** All logging går via `@/lib/log` (ikke direkte `console.*`) og skal ikke inneholde hemmeligheter eller persondata. Når Sentry er aktivert, sendes kun en begrenset tillatt liste med tekniske felt (`sendDefaultPii: false`, ingen skjermbilder, Session Replay eller rå feilmeldinger).

## 6. Rapportere sårbarheter

Oppdager du en sikkerhetssårbarhet, ikke legg ut detaljer i et offentlig issue. Ta kontakt direkte med vedlikeholderen privat (f.eks. via GitHub Security Advisories når repoet er offentlig).
