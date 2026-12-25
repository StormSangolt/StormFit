<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/mobile/assets/brand/readme/stormfit-readme-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="apps/mobile/assets/brand/readme/stormfit-readme-light.png">
  <img alt="StormFit" src="apps/mobile/assets/brand/readme/stormfit-readme-light.png">
</picture>

# StormFit

Offline-først treningslogg for styrketrening (Hevy-lignende) bygget med Expo, React Native (TypeScript), SQLite/Drizzle og Supabase/Postgres. Prosjektet viser modulær apparkitektur, idempotent synkronisering via outbox, strenge skjemagrenser med RLS og pgmq-hendelser, og automatisert CI.

| Aktiv økt | Statistikk | Framgang per øvelse | Kalender |
| --- | --- | --- | --- |
| <img src="docs/screenshots/active-workout.png" width="200" alt="Aktiv økt med sett, forrige vekt og personlig rekord"> | <img src="docs/screenshots/stats.png" width="200" alt="Statistikk med volum per uke og muskelbalanse"> | <img src="docs/screenshots/exercise-progress.png" width="200" alt="Graf over estimert 1RM i benkpress"> | <img src="docs/screenshots/calendar.png" width="200" alt="Kalender med treningsdager og månedstall"> |

Bildene viser demodata.

## Nøkkelfunksjoner

- **Offline-først logging:** økter, sett og rutiner lagres lokalt i SQLite + `outbox` og synkroniseres idempotent når nett er tilgjengelig.
- **Valgfri offline-modus:** kan kjøres uten konto og Supabase (`EXPO_PUBLIC_OFFLINE_MODE=1`).
- **Sikker backend:** radnivå-tilgangskontroll (RLS) på alle tabeller, tjenestegrenser per Postgres-skjema og pgTAP-tester.
- **Tospråklig og feiltolerant:** norsk og engelsk (`i18next`), typede feilkoder (`SP-*`) og valgfri Sentry-rapportering.

## Dokumentasjon

- **Arkitektur og flyt:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Self-hosting og påkrevde CI-sjekker:** [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)
- **Sikkerhetsmodell og modulgrenser:** [docs/SECURITY.md](docs/SECURITY.md)
- **Personvern og GDPR (utkast):** [docs/PRIVACY.md](docs/PRIVACY.md)
- **Drift, sky og APK-bygg:** [docs/OPERATIONS.md](docs/OPERATIONS.md) · **Installasjon (Android):** [docs/INSTALL.md](docs/INSTALL.md)
- **Spesifikasjon:** [SPEC.md](SPEC.md) · **Utviklingsregler:** [AGENTS.md](AGENTS.md)
- **Lisens:** [LICENSE](LICENSE) (MIT for kode; tredjeparts øvelsesdata fra Hevy er unntatt, se [NOTICE](NOTICE))

## Kom i gang lokalt

Krever Node 22.13+ (`.nvmrc`), Docker Desktop og **Expo Go** på samme wifi.

```bash
npm install
npm run db:start                                      # lokal Supabase (Docker) + migreringer
npx supabase status                                   # hent lokal API URL og anon key
cp apps/mobile/.env.example apps/mobile/.env.local    # bruk Macens LAN-IP (ipconfig getifaddr en0)
cd apps/mobile && npx expo start                      # skann QR-koden med Expo Go
```

Appen starter med en liten nøytral startliste (`apps/mobile/assets/data/starter-exercises.json`). Full Hevy-øvelsesliste kan valgfritt hentes lokalt med `HEVY_API_KEY=... npm run hevy:exercises` (se [docs/OPERATIONS.md](docs/OPERATIONS.md)).

Uten Supabase/Docker (kun lokal SQLite): `cd apps/mobile && EXPO_PUBLIC_OFFLINE_MODE=1 npx expo start`.

## CI og sjekker

Påkrevd GitHub Actions-sjekk: **`CI OK`** (detaljer i [docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)). Lokalt:

```bash
npm run check          # typecheck, lint, i18n-nøkler, docs:check og Jest-tester
npx supabase test db   # RLS- og hendelsestester mot lokal database
```

## Struktur

`apps/mobile/` (Expo-app, `src/modules/` med offentlig `index.ts`, `src/db/`, `src/i18n/`) · `services/contracts/` (delte hendelsestyper) · `supabase/` (migreringer per tjeneste + pgTAP) · `docs/` (arkitektur, self-hosting, sikkerhet, personvern og drift).
