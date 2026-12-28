# Treningsapp – spesifikasjon (v0.1)

Denne fila er fasiten for hva appen skal gjøre. Endres en funksjon, oppdateres SPEC i samme PR.

Hevy-lignende treningslogg for meg og vennegjengen. Læringsprosjekt, men skal brukes på ordentlig.
iOS og Android er likestilt: alt skal virke på begge, fra én kodebase.

Innhold (les bare relevant seksjon): Mål og prinsipper · Teknologi · Tjenester · Språk (i18n) · Moduler · Faner · Funksjoner (Aktiv økt, Sosialt, Statistikk, Hevy-sync) · Datamodell · Innlogging · Synk · Rekkefølge · Åpne spørsmål.

## Mål og prinsipper

- **Offline først for trening:** Alt som skjer i en økt (starte rutine, se tidligere vekter, logge sett, notater, fullføre) skal virke uten nett. Sosiale ting krever nett.
- **Løs kobling:** Tydelige moduler med egne grenser. Én ekte separat tjeneste fra start (Hevy-sync) for å lære event-drevet arkitektur. Flere tjenester skilles ut bare når det er en grunn til det.
- **Lett å utvide:** Nye features skal kunne legges til som en ny modul uten å endre de andre.
- **Ikke nå:** App Store-publisering, supersett, GIF-er.

## Teknologi

| Lag | Valg | Hvorfor |
|---|---|---|
| App | Expo (React Native) + TypeScript, expo-router | Én kodebase for Android og iOS, raskt å iterere |
| Lokal database | expo-sqlite + Drizzle ORM | Offline-logging; statistikk kan regnes lokalt |
| Backend-kjerne | Supabase (Postgres, Auth, Storage, Row Level Security) | Ingen egen server å drifte; ekte Postgres å lære av |
| Tjeneste: hevy-sync | Supabase Edge Function (eller egen liten Node-tjeneste) som konsumerer en kø | Første microservice; feil i Hevy påvirker ikke appen |
| Øvelser | Hevys øvelsesmaler (navn, template-ID, type, muskler, utstyr), hentet én gang med eierens Hevy API-nøkkel og lagret i repoet | Samme navn og ID som i Hevy, så det er kjent å bruke og Hevy-sync trenger ingen mapping for standardøvelser |
| Muskelvisning | Egen `MuscleMap` (react-native-svg) med SVG-stier tilpasset fra react-native-body-highlighter (MIT, attribusjon i `muscleAnatomy.ts`) | Samme komponent til «muskler øvelsen treffer» og heatmap; farger følger valgt aksentfarge og lys/mørk modus |
| Øvelsesbilder | KI-genererte WebP-bilder (`apps/mobile/assets/exercises/`), utstyrsikoner som SVG | Virker offline; øvelser uten bilde viser muskelkart og utstyrsikon |
| Lokal utvikling | Supabase CLI (Docker) | Hele backenden kjører lokalt |
| Språk | i18next + react-i18next + expo-localization | Norsk og engelsk fra start, lett å legge til flere |
| Hendelser | pgmq (kø i Postgres) | Tjenestene kommuniserer via hendelser, ikke delte tabeller |

## Tjenester (mikrotjenester på én Supabase-instans)

Én database, men hver tjeneste eier sitt eget Postgres-skjema. Regler:
- Ingen tjeneste leser eller skriver et annet skjema direkte. Ingen joins på tvers av skjemaer.
- Kommunikasjon skjer via hendelser (`pgmq`) eller tjenestens API (Edge Function / RPC).
- Hver tjeneste deployes separat.

| Tjeneste | Skjema | Eier | Publiserer | Lytter på |
|---|---|---|---|---|
| workout-service | `workouts` | økter, sett, rutiner, øvelser | `workout.completed`, `workout.deleted` | – |
| social-service | `social` | profiler, følging, feed (egen lesemodell) | `user.followed` | `workout.completed`, `workout.deleted` |
| hevy-sync | `hevy` | Hevy-nøkkelreferanser, sync-jobber, øvelsesmapping | – | `workout.completed` |

Feeden er social-service sin egen kopi av øktsammendrag, bygget fra hendelser. Den spør aldri workout-service direkte. Det betyr at feeden kan ligge litt etter (eventual consistency), og det er greit.

Hendelser er versjonerte (`workout.completed.v1`) og idempotente: å motta samme hendelse to ganger gir samme resultat.

Statistikk er ikke en tjeneste. Den regnes i appen fra lokal SQLite, fordi den må virke offline.

## Språk (i18n)
- Ingen hardkodede tekster i UI. All tekst går via oversettelsesnøkler, for eksempel `t('workout.finish')`.
- Oversettelsesfiler per språk og modul: `src/i18n/locales/{nb,en}/{workout,social,...}.json`.
- Standard er telefonens språk (faller tilbake til engelsk). Kan overstyres i innstillinger; valget lagres lokalt og på profilen.
- Datoer, tall og enheter formateres med `Intl` etter valgt språk.
- Øvelsesnavn: Hevys øvelser er på engelsk. Engelske navn brukes i starten (vanlig i gym uansett). Tabellen `exercise_translations` (exercise_id, locale, name, instructions) gjør det mulig å legge til norske navn gradvis, med engelsk som reserve.
- Test: CI feiler hvis en nøkkel mangler i ett av språkene.

## Moduler

```
apps/mobile/
  src/modules/
    auth/         innlogging, sesjon
    exercises/    øvelsesbibliotek (lokal kopi, søk, filter, detaljside m/ bilde + muskelkart)
    routines/     planer: opprette, redigere, ferdiglagde maler
    workout/      aktiv økt, sett-logging, hviletimer, notater, fullfør
    sync/         outbox-kø, push/pull mot Supabase
    social/       følg, følgeforespørsler, feed
    profile/      profil, kalender, kroppsvekt, innstillinger, eksport
    stats/        heatmap, grafer, historikk per øvelse
    hevyImport/   import av Hevy-CSV og eksport av egne data
    hevySync/     Hevy API-nøkkel og status for sending til Hevy
  src/i18n/       oppsett + locales/{nb,en}/
services/
  hevy-sync/      Edge Function som sender økter til Hevy (skjema `hevy`: se supabase/migrations/*_hevy_*)
  contracts/      delte TypeScript-typer for hendelser og API-er (eneste delte kode)
```

Regel: moduler snakker bare med hverandre via eksporterte funksjoner/typer, aldri ved å importere hverandres interne filer.

## Faner (MVP)

1. **Hjem (feed):** økter fra folk du følger, med varighet, volum, øvelser og notater. Volumet andre ser, tar med kroppsvekten, men rundet til nærmeste 10 kg og flyttet tilfeldig inntil 7 kg, så den ikke kan regnes ut (#259, #276). Alle som ser økten, ser samme volum. Et trykk åpner økten med settene (type, vekt, reps, tid, distanse), uten kroppsvekt, øvelsesnotater og sett som ikke er krysset av (#270).
2. **Trening:** liste over egne planer og ferdiglagde planer → «Start rutine» → aktiv økt.
3. **Profil:** profilbilde, statistikk-snarvei og alle egne økter når du blar nedover.

## Funksjoner

### Aktiv økt
- Starte fra rutine eller tom økt.
- For hver øvelse vises forrige gangs vekt og reps.
- Settfelter styres av øvelsestypen (samme typer som Hevy):
  - `weight_reps` – kg × reps
  - `reps_only` – reps
  - `bodyweight_weighted` – reps (valgfri ekstravekt)
  - `bodyweight_assisted` – reps (valgfri assistansevekt)
  - `duration` – tid
  - `distance_duration` – distanse + tid
  - `short_distance_weight` – kg + distanse
  - `floors_duration` – etasjer + tid
  - `steps_duration` – skritt + tid
- «+ Legg til sett» kopierer forrige sett, så neste sett er ett trykk.
- Hviletimer starter automatisk etter et fullført sett. Hviletiden settes per bruker og øvelse og er den samme i alle rutiner (rutiner overstyrer den ikke).
- Notat per økt og per øvelse.
- Rekkefølgen på øvelsene kan endres under økten.
- En øvelse kan erstattes på samme plass; velgeren foreslår lignende øvelser (samme primærmuskel, så utstyr).
- Øvelsesvelgeren merker øvelser som allerede er i økten, og de kan ikke velges på nytt (#146).
- «Fullfør» viser en oppsummering (varighet, volum, sett) med tittel og notat før økten lagres. Har øvelsene vært logget før, vises også volum mot forrige gang og hvilke øvelser som har fremgang eller ny rekord (#154). Regnes lokalt.
- Et avkrysset sett som slår tidligere økter merkes som personlig rekord (PR), live og i historikken (#30): tyngste vekt, flest reps på en vekt, beste estimerte 1RM. Kroppsvektøvelser uten ekstravekt (ingen vekt eller 0 kg; `bodyweight_weighted`, `reps_only`) får rekord på flest reps (#120). Første økt med øvelsen gir ingen PR, regnet for seg med og uten ekstravekt. Oppvarmingssett teller som andre sett for rekorder (#145), men ikke i volumrekorder, volum, antall sett, «forrige sett» eller grafene. Assisterte øvelser gir aldri PR. Volum og estimert 1RM regner med kroppsvekten på øktdagen (siste måling til og med dagen, ellers første etter) for `bodyweight_weighted` (kroppsvekt + ekstravekt), og volum for `bodyweight_assisted` (kroppsvekt − hjelp); tyngste vekt og flest reps følger bare ekstravekten, og uten registrert kroppsvekt teller bare ekstravekten (#59). Økt kroppsvekt alene gir aldri 1RM-rekord: settet må også slå det tidligere sett ville gitt med dagens kroppsvekt, og en 1RM som bare skyldes kroppsvekten hever ikke lista (#223). Er et sett flere rekorder, nevnes tyngste vekt først, så flest reps, så 1RM. Et kort varsel vises når settet blir PR, enten det krysses av eller et avkrysset sett rettes opp (#137).
- Lagrede økter kan åpnes, redigeres og slettes.
- Mens en økt er aktiv, viser en liten boble nederst klokken og tar deg tilbake til økten.
- Bilder på økter (senere, #13).
- «Ferdig» lagrer lokalt og legger økten i outbox-køen.

### Sosialt
- Brukernavn velges når kontoen opprettes: 3–20 tegn (a–z, 0–9, _), små bokstaver, unikt. Kontoer uten velger det i Innstillinger (#255).
- Standard er åpen profil: man kan følge direkte.
- Privat profil: følging blir en forespørsel som må godtas.
- Feeden viser økter fra dem du følger (respekterer privat profil via RLS).
- Profilen til en du følger viser øktene, nyeste først, og litt statistikk: antall økter, omtrentlig volum siste 30 dager, økter per uke og de mest trente øvelsene med rekorder (tyngste vekt og flest reps, bare det som er logget). Private økter teller ikke med. Kroppsvekt, kroppsmål og estimert 1RM vises ikke (#271).

### Statistikk
- Heatmap over muskler trent siste 7/30 dager. Telling: primærmuskel = 1 sett, sekundærmuskel = 0,5 sett.
- Grafer: sett per muskelgruppe per uke, volum over tid.
- Historikk per øvelse: beste sett, estimert 1RM og vekt over tid.
- Regnes lokalt fra SQLite, så det virker også offline.

### Hevy-sync (valgfritt per bruker)
- Brukeren legger inn sin Hevy API-nøkkel (krever Hevy Pro). Nøkkelen lagres kun på serveren (Supabase Vault), aldri i klartekst i appen eller i logger.
- Når en økt er synket til Supabase: en DB-trigger legger en jobb i en kø → hevy-sync henter jobben → mapper øvelser → `POST` til Hevy → lagrer status.
- Øvelsesmapping: standardøvelser har allerede Hevys `exercise_template_id` (`exercises.hevy_template_id`). Øvelser uten Hevy-ID kobles til en øvelse med samme navn og type i Hevy; finnes ingen, opprettes en egen øvelse der. En økt sendes én gang: endringer etterpå kommer ikke til Hevy.
- Idempotent: samme økt skal aldri publiseres to ganger.

## Datamodell (Postgres; speiles delvis i SQLite)

- `profiles` (id = auth.uid, username, display_name, avatar_url, is_private)
- `follows` (follower_id, followee_id, status: `pending` | `accepted`, created_at)
- `exercises` (id, hevy_template_id null, name, type, primary_muscles[], secondary_muscles[], equipment, image_urls[], default_rest_sec, is_custom, owner_id null)
- `routines` (id, owner_id, name, is_template, template_day_id null)
- `routine_exercises` (routine_id, exercise_id, position, target_sets)
- `workouts` (id UUID generert på klienten, user_id, routine_id, title, started_at, ended_at, notes, visibility)
- `workout_exercises` (id, workout_id, exercise_id, position, notes)
- `sets` (id, workout_exercise_id, position, set_kind: `normal` | `warmup` | `drop` | `failure`, weight_kg, reps, duration_s, distance_m, completed_at)
- `hevy_links` (user_id, vault_secret_id, enabled)
- `hevy_sync_jobs` (workout_id, status, hevy_workout_id, attempts, last_error)

UUID-er genereres på klienten, slik at synk er idempotent og offline-opprettede rader ikke krasjer.

## Innlogging
- Produksjon: «Fortsett med Google» er hovedvalget på Android. E-post og passord via Supabase finnes også, som reserve.
- Ingen «Logg inn med Apple» (krever betalt Apple Developer-konto). Merk: kommer appen på iPhone med Google-innlogging, krever Apple at «Logg inn med Apple» også tilbys. Det avgjøres før et iOS-bygg.
- Lokalt og i test: e-post og passord med en seedet testbruker.
- Automatisk innlogging finnes bare i utviklingsbygg mot lokal Supabase, aldri i produksjonsbygg.
- Passord og innlogging håndteres av Supabase Auth; appen lagrer aldri passord selv.

## Synk (offline-først)
- Alle skrivinger går til SQLite først, pluss en rad i `outbox` med brukeren som gjorde endringen.
- Usendte endringer sendes bare når brukeren som gjorde dem er logget inn. Logger en annen inn på samme telefon, blir de liggende til eieren er tilbake, og den andre ser ingen synkvarsler om dem.
- Sync-modulen pusher outbox når enheten er på nett (upsert på UUID), og puller feed og profil når den er online.
- Konflikter: en rad med usendte lokale endringer beholdes og sendes. Ellers vinner serverens versjon, uansett tidsstempel, så enhetene blir enige om alle rader serveren har. Serveren har den skrivingen som kom frem sist; det holder fordi én bruker eier sine egne økter.

## Rekkefølge
Hva som bygges når, står i GitHub-milepælene og [docs/PLAN.md](docs/PLAN.md).

Senere, ikke planlagt: supersett, TestFlight og App Store.

## Åpne spørsmål
- Ferdiglagde planer: lager jeg dem selv, eller skal brukere kunne dele planer?
- Kg bare, eller også lbs?
