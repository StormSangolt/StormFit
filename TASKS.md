# Oppgaver

Planen ligger nå i **GitHub Issues** (én issue per oppgave, gruppert i milepæler); nye ideer legges inn som issues med merket `idé`. Denne fila er historikk over oppgavene som var ferdige da planen ble flyttet, og blir ikke oppdatert videre.

Akseptkriteriet i hver issue er Gitt/Når/Så, og en PR lukker issuen med `Closes #N`.

## Fase 0: Oppsett ✅

- [x] Expo-app, Supabase lokalt, auth, i18n (nb/en) med språkvelger, skjemaer, pgmq, CI.

## Fase 1: Offline-logging

Mål: Jeg kan gjennomføre og lagre en hel treningsøkt på telefonen uten nett.

- [x] **1.1 Appen kjører mot lokal backend** (`phase1/dev-build`)
  Bekreft at appen kjører i Expo Go på en Android-telefon og snakker med lokal Supabase. Rett det som mangler i oppsett og README.
  *Gitt* lokal Supabase kjører, *når* jeg registrerer en ny bruker i appen på telefonen, *så* kommer jeg til fanene, og brukeren har en rad i `social.profiles`.

- [x] **1.2 Automatisk innlogging i utvikling** (`phase1/dev-auto-sign-in`)
  En seedet testbruker i `supabase/seed.sql`, og appen logger den inn automatisk, men bare når den er et utviklingsbygg (`__DEV__`), `EXPO_PUBLIC_DEV_AUTO_SIGN_IN=1` er satt og Supabase-URL-en er lokal (localhost eller privat IP). Beslutningen ligger i en ren funksjon. Ingen testpassord i produksjonsbygg. Skrus av ved å fjerne variabelen, for eksempel når innloggingsskjermen skal testes.
  *Gitt* et produksjonsbygg, eller en Supabase-URL som ikke er lokal, *når* appen starter, *så* logges ingen inn automatisk, og en test feiler hvis noen endrer det.

- [x] **1.3 Lokale tabeller for treningsdata** (`phase1/local-schema`)
  SQLite-tabeller (Drizzle) for øvelser, økter, økt-øvelser og sett, speilet fra `workouts`-skjemaet. Et repository-lag i `workout`-modulen som tar databasen inn som parameter, og som skriver data og outbox-rad i samme transaksjon.
  *Gitt* en tom database, *når* jeg lagrer en økt med én øvelse og ett sett, *så* kan jeg lese den tilbake likt, og outbox har én `upsert`-rad per lagret rad.

### MVP: logg en økt

Første brukbare versjon: start en økt, velg øvelser fra samme liste som Hevy, skriv inn kg og reps, legg til sett, avslutt og lagre.

- [x] **1.4 Øvelsesbibliotek fra Hevy** (`phase1/hevy-exercises`)
  Et skript henter Hevys øvelsesmaler (navn, template-ID, type, muskler, utstyr) med eierens Hevy API-nøkkel og lagrer dem som JSON i repoet. Appen seeder dem lokalt ved første oppstart. Hver øvelse får `hevy_template_id`, og øvelsestypene utvides til Hevys typer (`weight_reps`, `reps_only`, `bodyweight_weighted`, `bodyweight_assisted`, `duration`, `distance_duration`, `short_distance_weight`, `floors_duration`, `steps_duration`), lokalt og i Postgres. API-nøkkelen brukes bare av skriptet og lagres aldri i repoet.
  *Gitt* en fersk installasjon uten nett, *når* appen starter, *så* finnes alle Hevys standardøvelser lokalt med Hevys navn og template-ID (for eksempel «Bench Press (Barbell)» med `79D0BB3A`), og en ny oppstart lager ingen duplikater.

- [x] **1.5 Velg øvelser fra listen** (`phase1/exercise-picker`)
  Liste med søk på navn og filter på muskelgruppe og utstyr. Flere øvelser kan velges på én gang.
  *Gitt* biblioteket er seedet, *når* jeg søker «bench» og filtrerer på bryst, *så* vises «Bench Press (Barbell)», og ingen øvelser uten bryst som primær- eller sekundærmuskel.

- [x] **1.6 Start en tom økt** (`phase1/active-workout`)
  «Start tom økt» på Trening-fanen, legg til øvelser fra listen, aktiv økt-skjerm med klokke.
  *Gitt* ingen aktiv økt, *når* jeg starter en tom økt, legger til knebøy og lukker og åpner appen, *så* er økten fortsatt aktiv med knebøy.

- [x] **1.7 Logg sett** (`phase1/log-sets`)
  Settfelt etter øvelsestype (kg × reps, bare reps, tid, distanse). «+ Legg til sett» kopierer forrige sett, så neste sett er ett trykk. Endre, slette og huke av sett.
  *Gitt* en aktiv økt med knebøy (`weight_reps`) og et sett på 100 kg × 5, *når* jeg trykker «+ Legg til sett», *så* får jeg et nytt sett forhåndsutfylt med 100 kg × 5, og huker jeg det av, lagres det med `completed_at`.

- [x] **1.8 Fullfør og lagre økten** (`phase1/finish-workout`)
  «Fullfør» setter `ended_at`, lagrer lokalt og legger økten i outbox. Sett som ikke er huket av, forkastes etter bekreftelse. «Forkast økt» sletter hele økten etter bekreftelse. Enkel liste over lagrede økter.
  *Gitt* flymodus og en aktiv økt med to fullførte sett, *når* jeg trykker Fullfør, *så* vises økten i listen over lagrede økter med riktig varighet og volum, og outbox har radene for økten.

**MVP ferdig her.** Test en ekte økt på gymmen før vi går videre.

### Etter første test av MVP-en

Ønsker fra eierens første test, før rutinene.

- [x] **1.9 Endre rekkefølgen på øvelsene** (`phase1/reorder-exercises`)
  Flytt en øvelse opp eller ned i den aktive økten.
  *Gitt* en økt med benk, knebøy, *når* jeg flytter knebøy øverst og lukker og åpner appen, *så* ligger knebøy øverst med settene sine.

### Rutiner og hjelp under økten

## Fase 2: Synk og profil

Mål: Øktene havner på serveren når det er nett, og jeg ser historikken min på profilen.

## Fase 3: Sosialt

Mål: Jeg kan følge venner og se øktene deres i feeden.

## Fase 4: Statistikk

Mål: Jeg ser hva jeg har trent og hvordan jeg utvikler meg, også uten nett.

## Fase 5: Hevy-sync

Mål: Øktene mine dukker opp i Hevy automatisk hvis jeg slår det på.

## Fase 6: Senere

Supersett, dropsett, iOS-bygg, App Store. Brytes ned når vi kommer dit.
