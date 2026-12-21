# Self-hosting og CI

Guide for å kjøre StormFit med egen infrastruktur, uten å være avhengig av vedlikeholderens kontoer. For daglig drift og runbooks (nøkkelrotering, APK-bygg og EAS Update), se [OPERATIONS.md](OPERATIONS.md).

## Hva du må sette opp selv

| Komponent | Påkrevd? | Hva som trengs |
| --- | --- | --- |
| **Supabase** | Ja (for innlogging og synk) | Eget Supabase-prosjekt (lokalt via Docker/CLI eller i skyen) |
| **Expo / EAS-ID-er** | Kun for egne bygg/OTA | Egen `owner`, `extra.eas.projectId`, `updates.url` og ev. `android.package` / `ios.bundleIdentifier` |
| **Sentry** | Nei (valgfritt) | Eget Sentry-prosjekt, DSN og (for source maps) `SENTRY_AUTH_TOKEN` |

For ren lokal bruk uten konto kan appen også kjøres i offline-modus (`EXPO_PUBLIC_OFFLINE_MODE=1`): alt lagres kun lokalt i SQLite på telefonen, og appen kaller aldri Supabase.

## 1. Supabase (backend og database)

1. Opprett et nytt prosjekt i Supabase (eller kjør lokalt med `npm run db:start` etter `npm install`).
2. Kjør migreringene fra `supabase/migrations/` mot ditt eget prosjekt via Supabase CLI (`supabase link` og `supabase db push`, eller lokalt med `npm run db:reset`).
3. Kopier [apps/mobile/.env.example](../apps/mobile/.env.example) til `apps/mobile/.env.local` og sett dine egne verdier:

```env
EXPO_PUBLIC_SUPABASE_URL=https://<ditt-prosjekt>.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=<din-publishable-eller-anon-key>
```

> Bruk **kun** publishable/anon key i appen — aldri `service_role` eller `sb_secret_*`.

## 2. Expo og EAS-ID-er

Ved egne EAS-bygg eller EAS Update må du erstatte vedlikeholderens verdier i `apps/mobile/app.json` (og ev. din egen `apps/mobile/eas.json`):

- `expo.owner` — ditt eget Expo-brukernavn eller organisasjon.
- `expo.extra.eas.projectId` — prosjekt-ID fra `eas init`.
- `expo.updates.url` — tilsvarende URL for ditt EAS-prosjekt.
- `expo.android.package` / `expo.ios.bundleIdentifier` — egen app-ID dersom du publiserer eller installerer parallelt.
- Sett `EXPO_PUBLIC_SUPABASE_URL` og `EXPO_PUBLIC_SUPABASE_ANON_KEY` som miljøvariabler i EAS i stedet for å hardkode dem i repoet.

## 3. Sentry (valgfri krasjrapportering)

Sentry er valgfritt og kun ment å slås på via konfigurasjon:

- La `EXPO_PUBLIC_SENTRY_DSN` stå tom for å deaktivere feilrapportering.
- Vil du bruke eget Sentry-prosjekt, sett `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_APP_ENV` og eventuelt `SENTRY_AUTH_TOKEN` (som hemmelighet, aldri i git) for opplasting av source maps ved native bygg.
- Se [SECURITY.md](SECURITY.md) og [PRIVACY.md](PRIVACY.md) for hvilke felt som filtreres ut før sending.

## 4. Øvelsesdata og lisenser

Koden er MIT-lisensiert ([LICENSE](../LICENSE)), men tredjeparts øvelsesdata fra Hevy er unntatt (se [NOTICE](../NOTICE)). For å hente egen øvelsesliste lokalt med din egen Hevy-nøkkel brukes `npm run hevy:exercises` (krever `HEVY_API_KEY` i miljøet).

## 5. Påkrevde CI-sjekker

Repoet har **én påkrevd sjekk** for merge i GitHub Actions ([.github/workflows/ci.yml](../.github/workflows/ci.yml)):

- **`CI OK`** — grønn når alle nødvendige jobber for endringen har passert (skippede jobber er OK).

Jobbene velges grovt per mappe av `Detect changes`:

| Jobb | Kjører når | Innhold |
| --- | --- | --- |
| `Typecheck, lint, i18n` | Enhver fil som ikke er `*.md` endres | `typecheck`, `lint`, `i18n:check`, `test:scripts` |
| `Tests (1/2)` og `Tests (2/2)` | Enhver fil som ikke er `*.md` endres | Jest, delt i to halvdeler som kjører samtidig |
| `Docs check` | En hvilken som helst fil endres | `npm run docs:check` |
| `Migrations + RLS tests` | `supabase/`, `services/` eller `.github/workflows/` endres | `supabase db start`, `supabase test db` (pgTAP) |

Kjør tilsvarende sjekk lokalt før PR med:

```bash
npm run check
npx supabase test db   # ved endringer i database/migreringer
```
