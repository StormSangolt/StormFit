# Drift, sky og bygg (Operations)

Denne fila samler sjeldne drifts- og release-oppskrifter som holdes utenfor [README.md](../README.md).

## Lokal utvikling (ekstra)

- Lokale bekreftelses-e-poster fra Supabase Auth havner i Mailpit: http://127.0.0.1:54324.
- Hvis vi senere trenger en pakke med egen native kode som Expo Go ikke støtter, bygger vi en development build med EAS (`eas build --profile development --platform android`).

## Testserver til telefonen

`npm run test:server` henter nyeste `main` til `.worktrees/phone`, installerer pakker bare når `package-lock.json` er endret, stopper gamle Expo-servere for dette repoet og starter én server på port 8083 (samme adresse hver gang). Legg til PR-numre for å teste dem sammen med main: `npm run test:server -- 253 260`.

Første gang må `.worktrees/phone/apps/mobile/.env.local` finnes, med `EXPO_PUBLIC_SUPABASE_URL` og `EXPO_PUBLIC_SUPABASE_ANON_KEY` for skyprosjektet (verdiene i `apps/mobile/eas.json`) og `EXPO_PUBLIC_DEV_AUTO_SIGN_IN=0`. Kjør `npm run test:server -- --no-start` for å lage mappen.

## Merge og PR-tekst

- `npm run merge:pr -- <PR> "<tittel>" "<melding>"`: squash-merger når `CI OK` er grønn, og venter på CI på main. Med `--skip-main-ci` først (bolk-merge) venter den ikke på main: PR-en er da 0 bak main og testet grønt, så squash-commiten har samme kode. Ligger PR-en bak main, merger skriptet bare når den ikke har migreringer og ingen av filene er endret på main i mellomtiden; ellers ber det om rebase.
- `npm run scrub:attribution -- <nr> [...]`: fjerner AI-footer og sesjonslenker fra PR- eller issue-tekst.

## Sentry (krasjrapportering — valgfritt / self-hosting)

Sentry er **slått av som standard**. Ingen DSN, Sentry-organisasjon eller prosjektnavn ligger i repoet eller `apps/mobile/eas.json`. Uten `EXPO_PUBLIC_SENTRY_DSN` (eller i offline-modus) initialiseres verken JS- eller native-Sentry, og all logging blir lokalt på enheten (`@/lib/log`).

### Oppsett for self-hosting eller egne bygg

La `EXPO_PUBLIC_SENTRY_DSN` stå tom/usatt hvis du ikke vil bruke Sentry. For å sende krasj og feil til ditt eget Sentry-prosjekt, sett variablene under i `apps/mobile/.env.local` (lokalt) eller som EAS-miljøvariabler for `preview`/`production`:

| Variabel | Formål | Hvor | Hemmelig? |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SENTRY_DSN` | Aktiverer Sentry mot ditt prosjekt (tom = av) | `apps/mobile/.env.local` / EAS env (`preview`, `production`) | Nei (klient-side adresse) |
| `EXPO_PUBLIC_APP_ENV` | Sentry-miljø (`preview`/`production`; ellers `development` i dev og `production` i release) | `.env.local` / `apps/mobile/eas.json` | Nei |
| `SENTRY_ORG` | Din Sentry-organisasjon (valgfritt, kun for kildekart-opplasting) | `.env.local` / EAS env | Nei |
| `SENTRY_PROJECT` | Ditt Sentry-prosjekt (valgfritt, kun for kildekart-opplasting) | `.env.local` / EAS env | Nei |
| `SENTRY_URL` | Egen Sentry-URL ved self-hosted Sentry (standard `https://sentry.io/`) | `.env.local` / EAS env | Nei |
| `SENTRY_AUTH_TOKEN` | Auth-token for kildekart/debug-symboler ved native bygg | `.env.local` / EAS env (visibility `sensitive`) | Ja |

- `apps/mobile/app.config.js` legger bare til `@sentry/react-native/expo`-pluggen når `EXPO_PUBLIC_SENTRY_DSN` er satt (og offline-modus er av). Kildekart-opplasting slås bare på når alle tre av `SENTRY_ORG`, `SENTRY_PROJECT` og `SENTRY_AUTH_TOKEN` er satt; ellers settes `disableAutoUpload: true` slik at native bygg fungerer uten Sentry-konto.
- Anbefaling for eget Sentry-prosjekt: sett en lav rate limit og eventuelt et inbound filter for release `stormfit@*` på din offentlige DSN-nøkkel.
- For å teste eget oppsett: bygg en dev-build/APK med `EXPO_PUBLIC_SENTRY_DSN` satt, utløs en feil (midlertidig testrute e.l.) og verifiser at den dukker opp i Sentry under Issues. Fjern testruten etterpå. Test også en native krasj i en native build (JS-feil i Expo Go dekker ikke native crash-handling).

### Personvern: hva Sentry samler inn når det er slått på

- **Når `EXPO_PUBLIC_SENTRY_DSN` er tom (standard) eller i offline-modus:** ingenting sendes til Sentry; all logging blir lokalt på enheten.
- **Hva som samles inn når du selv slår på Sentry (JS):** `log.error` og `log.warn` fra `@/lib/log` sendes strukturert (`warn` maks én gang per kode/flyt/operasjon per økt, pluss breadcrumb); `info`/`debug` blir alltid lokalt. Bare allowlist-feltene i `crashReporting.ts` forlater enheten: `code` (f.eks. `SP-*`, eller `SP-APP-004` for ufangede JS-feil), `flow`, `operation`, `http_status`, `offline`, `error_type`, appversjon/build, plattform, en tilfeldig anonym økt-ID per appstart, samt renset stack trace for feilsøking.
- **Hva som samles inn ved native krasj:** `plugins/withSentryNativeScrub.js` genererer `sentry.options.json` (ignorert av git) av `EXPO_PUBLIC_SENTRY_DSN`, og `AppDelegate`/`MainApplication` starter native Sentry før JS med en native allowlist-scrubber som kun beholder `SP-APP-003`, appversjon, plattform, feiltype og renset stack trace/symboler.
- **Hva som aldri sendes:** e-post, bruker-ID, treningsdata, rå loggmeldinger, exception-verdier, request-URL-er, contexts, vilkårlige `fields`, stack-variabler/registre, native sessions, hangs, ANR, watchdog, skjermbilder, view hierarchy, auto-capture av console, tracing/spans, Session Replay og Feedback (`sendDefaultPii: false`).

## Supabase i skyen

Produksjon kjører på et Supabase-prosjekt i skyen (gratisnivå, region West EU). APK-ene fra EAS Build peker dit via `apps/mobile/eas.json` (`env` i `apk`, `preview` og `production`). `npx expo start` på Macen bruker fortsatt lokal Supabase fra `.env.local`.

### Hvor nøkler og verdier ligger

| Hva | Hvor | Hemmelig? |
| --- | --- | --- |
| Project URL og publishable key | `apps/mobile/eas.json` | Nei (ligger i appen; tilgang styres av RLS) |
| Databasepassord | GitHub-secret `SUPABASE_DB_PASSWORD` + passordbehandler | Ja |
| Access token for CLI | GitHub-secret `SUPABASE_ACCESS_TOKEN` | Ja |
| Project ref | GitHub-secret `SUPABASE_PROJECT_ID` | Nei |
| Secret / service-role key | Ingen steder (appen bruker den aldri) | Ja |

### Migreringer mot skyen

Når endringer i `supabase/` merges til `main`, kjører GitHub-workflowen *Deploy database*:
1. `supabase db push` mot skyprosjektet.
2. Eksponerer skjemaene `workouts` og `social` i Data API (samme som `[api] schemas` i `supabase/config.toml`).
3. Setter innloggingsinnstillingene (Site URL `stormfit://`, ingen ekstra redirect-URL-er, passord minst 8 tegn, e-postmalene med 6-sifret kode for ny konto og glemt passord fra `supabase/templates/`). Supabase gratis tillater ikke egen e-postmal uten egen SMTP. Inntil SMTP er satt opp og repo-variabelen `AUTH_CUSTOM_SMTP` er `true`, bekreftes kontoer uten e-post (`mailer_autoconfirm`). En endret mal trenger en ny deploy. Tokenet `SUPABASE_ACCESS_TOKEN` må ha *Auth config: write* og *Project admin: write*.
4. Kjører pgTAP/RLS-testene i en transaksjon som rulles tilbake.

Supabase sin innebygde e-post sender bare til medlemmer av Supabase-organisasjonen, og bare noen få e-poster i timen. Før andre enn Storm skal opprette konto, må vi sette opp egen SMTP.

`seed.sql` kjøres aldri mot skyen. Workflowen kan også kjøres manuelt under **Actions → Deploy database → Run workflow**, eller lokalt fra Macen:

```bash
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase test db --linked
```

### Hevy-worker

Edge Function-en `hevy-send-workouts` sender økter til Hevy. Migreringene alene sender ingenting: det skjer først når adressen og hemmeligheten ligger i Vault. Funksjonen deployes for hånd, også etter endringer i `services/hevy-sync`:

```bash
npx supabase link --project-ref <ref>
SECRET=$(openssl rand -hex 32)
npx supabase secrets set HEVY_WORKER_SECRET="$SECRET"
npx supabase functions deploy hevy-send-workouts
```

Slå på sendingen i SQL-editoren (samme hemmelighet; ikke lagre spørringen):

```sql
select vault.create_secret('https://<ref>.supabase.co/functions/v1/hevy-send-workouts', 'hevy_worker_url');
select vault.create_secret('<SECRET>', 'hevy_worker_secret');
```

- **Se hva som venter, før du slår på:** `select workout_id, status, attempts, last_error, next_attempt_at, payload ->> 'title' from hevy.sync_jobs order by created_at desc;`
- **Stopp all sending:** `delete from vault.secrets where name = 'hevy_worker_url';`
- **Lokalt:** `npx supabase functions serve --env-file <fil>` med `HEVY_WORKER_SECRET` og `HEVY_API_URL` satt til en falsk server (`services/hevy-sync/test/fakeHevy.ts`). Uten `HEVY_API_URL` går det til den ekte Hevy.

### Rotere nøkler

- **Databasepassord:** Project Settings → Database → Reset database password, og oppdater `SUPABASE_DB_PASSWORD` i GitHub-secrets.
- **Access token:** Lag ny på supabase.com/dashboard/account/tokens, oppdater `SUPABASE_ACCESS_TOKEN` i GitHub-secrets, og slett den gamle.
- **Publishable key:** Lag ny under Project Settings → API Keys, oppdater `apps/mobile/eas.json`, bygg ny APK / send EAS Update, og slett den gamle først når appene på telefonene er oppdatert.

*Gratisnivået i Supabase pauses etter én uke uten bruk — trykk **Restore project** i dashboardet. Data går ikke tapt.*

## APK til telefonen (GitHub Release)

Byggeprofilen `apk` i `apps/mobile/eas.json` peker mot Supabase i skyen (innlogging én gang med nett; trening og logging fungerer helt offline etterpå). Sett `version` i `apps/mobile/app.json` til samme versjon som release-taggen før bygg:

```bash
cd apps/mobile && npx eas-cli build --profile apk --platform android
```

EAS oppbevarer signeringsnøkkelen (keystore) — den skal aldri i Git, og må beholdes slik at nye APK-er kan installeres over gamle uten å miste lokale data.

Når APK-en er prøvd på en telefon, legg den ut. Fila må hete `StormFit.apk`, for `docs/INSTALL.md` lenker fast til `releases/latest/download/StormFit.apk`:

```bash
V=0.5.0                                                  # samme som version i app.json
npx eas-cli build:list --platform android --limit 1      # gir lenken til APK-en; last den ned som StormFit.apk
unzip -p StormFit.apk assets/index.android.bundle | grep -ac 'starter-001'   # 1 = bare startlisten; 0 = Hevy-lista er med, ikke legg ut
gh release create "v$V" StormFit.apk --target main --title "StormFit $V" --notes "Hva som er nytt"
```

Vanlige utgivelser skal ikke merkes som «pre-release», for da følger ikke den faste lenken med. APK-en er åpen for alle: den skal bygges med profilen `apk`, aldri `preview` eller `production`, som har Hevy-lista i seg.

## EAS Update (Expo Go uten Mac)

Publiser en JS-oppdatering for iOS og Android til Expo Go-kanalen `go`:

```bash
cd apps/mobile && npm run update:go -- "hva som er nytt"
```

Merk: `eas update` leser ikke `env` i `eas.json` — skal oppdateringen peke mot sky-Supabase må `EXPO_PUBLIC_SUPABASE_URL` og `EXPO_PUBLIC_SUPABASE_ANON_KEY` sendes med eksplisitt, ellers brukes `.env.local`. `runtimeVersion` står på `exposdk:58.0.0` for Expo Go.

Ikke send en oppdatering til kanalen `apk` hvis koden bruker en innebygd del som APK-ene ute hos folk mangler. `runtimeVersion` er lik for alle, så gamle APK-er henter den og krasjer. APK 0.5.0 mangler `expo-image-picker` og `expo-image-manipulator` (#2): alt etter det krever ny APK.

## Oppdatere øvelseslisten fra Hevy

Alt i én kommando (henter lista, skriver server-SQL, gzipper og laster opp til EAS; databasen røres bare med `--local` eller `--db`):

```bash
HEVY_API_KEY=din-nøkkel npm run hevy:update -- --db "$SUPABASE_DB_URL"   # sky
npm run hevy:update -- --skip-fetch --local --no-eas                      # lokal DB fra eksisterende liste
npm run hevy:update -- --dry-run --skip-fetch                             # vis stegene
```

Stegene enkeltvis:

Appen faller automatisk tilbake til den nøytrale startlisten i `apps/mobile/assets/data/starter-exercises.json`. `apps/mobile/assets/data/hevy-exercises.json` ligger i `.gitignore` og committes ikke. For å hente/oppdatere full øvelsesliste fra Hevy lokalt (krever Hevy Pro API-nøkkel; lagres ikke):

```bash
HEVY_API_KEY=din-nøkkel npm run hevy:exercises
```

Kjør `npx expo start --clear` etter at fila er lagt til eller fjernet, så Metro oppdaterer resolver-cachen. EAS-bygg med profilene `preview` og `production` får lista fra EAS-fil-variabelen `HEVY_EXERCISES_JSON`: `eas-build-pre-install` (`scripts/eas-hevy-exercises.mjs`) kopierer den til `assets/data/hevy-exercises.json` før bygget. Profilene setter `REQUIRE_HEVY_EXERCISES=1`, så bygget feiler hvis lista mangler. EAS-filer kan være maks 32 KiB, så lista lastes opp gzippet (ca. 20 KB); hooken pakker den ut.

Profilen `apk` er for åpen nedlasting på GitHub og får bare startlisten (`STARTER_EXERCISES_ONLY=1`). Bygget stopper hvis Hevy-lista likevel ligger der. Ikke kjør `eas update` mot kanalen `apk` fra en mappe der `hevy-exercises.json` finnes: sperren gjelder bare bygg, og lista ville blitt med. Appen henter hele biblioteket fra serveren etter innlogging (#365), og på nytt hver uke, så nye øvelser når telefonene uten ny APK.

Last opp eller oppdater lista (fra `apps/mobile`):

```bash
gzip -9 -c assets/data/hevy-exercises.json > /tmp/hevy-exercises.json.gz
npx eas-cli@latest env:create --name HEVY_EXERCISES_JSON --type file --visibility secret \
  --value /tmp/hevy-exercises.json.gz --environment preview --environment production --force
```

EAS Update (`npm run update:go`) bygger på Macen og bruker den lokale fila.

Serveren må ha de samme øvelsene, ellers avvises synkede økter (fremmednøkkel til `workouts.exercises`). Migreringene legger bare inn startlisten. Etter at Hevy-lista er hentet eller oppdatert:

```bash
npm run db:exercise-library                                    # skriver supabase/hevy-exercises.local.sql (gitignored)
psql "$SUPABASE_DB_URL" -f supabase/hevy-exercises.local.sql   # sky; idempotent upsert
docker exec -i supabase_db_stormfit psql -U postgres -d postgres < supabase/hevy-exercises.local.sql   # lokalt
```

Skyprosjektet har allerede Hevy-øvelsene fra før #433 og trenger dette bare når lista endres. Lokalt fjerner `npm run db:reset` Hevy-radene, så kjør innlastingen på nytt etter hver reset.

## Hjelpescripts for agenter
- `npm run pr:status -- <PR>`: kort status (CI, merge, review-kommentarer, AI-footer, label og milepæl på issuen).
- `npm run issue:brief -- <N>`: issuen i én kort utskrift: tittel, labels, milepæl, tekst og alle kommentarer (byggebrief, «Ikke gjør») uten HTML-kommentarer og bilder, og filene den nevner.
- `npm run pr:brief -- <PR>`: PR-en uten full diff: issue, CI, +/− per fil, berørte moduler og hvilken review den trenger (uavhengig for sync, outbox, schema, migreringer, auth eller endrede outbox-kall; ellers én Claude-sjekk; ingen for docs/test-only).
- `npm run pr:guard -- <PR>`: avgjør om PR-en kan auto-merges etter reglene i `AGENTS.md` (docs-only eller trygg test-only med grønn CI).
- `npm run check:migrations`: nye migreringer må ha nyere tidsstempel enn den nyeste på `main`, og merget migreringer kan ikke endres eller slettes. Kjører i CI-jobben for migreringer på PR-er. Unntak (fjerne data som ikke skal publiseres, med review): label `migration-edit` og kjør jobben på nytt.
- `npm run check:public`: stopper Hevy-lista, `*.local.sql`, env- og nøkkelfiler og filer som ser ut som en øvelseskatalog (over 60 rader). CI-jobben «Public repo guard» kjører den alltid, pluss gitleaks med `.gitleaks.toml`.
- `npm run wt -- <gren>` / `--list` / `--remove <navn>`: worktrees i `.worktrees/` med symlenket `node_modules` (ignorert, kan ikke committes) og kopi av lokal Hevy-liste og `.env.local`. `--remove` nekter ved ulagrede endringer og sletter bare grenen når den er pushet og borte på origin, eller allerede i `main`.
- `npm run check:full`: kjører `npm run check` og skriver bare resultat, og de siste 40 linjene ved feil.
- `npm run audit`: lister oversettelsesnøkler som ser ubrukte ut. **Heuristikk:** dynamiske nøkler (`t(\`a.${x}\`)`) gir falske funn, og et felles sluttsegment kan skjule en ubrukt nøkkel. Sjekk hver nøkkel for hånd før den slettes.
- `npm run docs:arch` / `npm run docs:check`: oppdaterer og sjekker de genererte blokkene i `docs/ARCHITECTURE.md`, `docs/CODEMAP.md` og lokale lenker i markdown-filene. `docs:check` kjører i CI-jobben `Docs check` når en fil endres.
- `npm run docs:codemap`: skriver `docs/CODEMAP.md` på nytt (hver fil i `apps/mobile/src` med første setning fra toppkommentaren, og eksportene fra hver moduls `index.ts`). Kjør den når `docs:check` sier at kartet er utdatert.
- Testene for scriptene ligger i `scripts/*.test.mjs` og kjøres av `npm test`.
