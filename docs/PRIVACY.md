# Personvernerklæring for StormFit

> Kortversjonen i appen (Innstillinger og innloggingen, #36) ligger i `apps/mobile/src/i18n/locales/{nb,en}/privacy.json`. Endres det hva appen lagrer eller sender, må begge oppdateres.

## 1. Hvem som står bak

- StormFit er et privat prosjekt, ikke et firma.
- **Kontaktadresse:** stormfit.app@gmail.com

## 2. Hvilke data StormFit lagrer

### Konto (ved innlogging)
- E-postadresse, passord (kryptert) og innloggingssesjon (håndteres av Supabase Auth).
- Logger du inn med Google: navn, e-postadresse, adressen til profilbildet og Google-id-en din, i stedet for et passord.
- Profil: id, brukernavn, profilbilde hvis du velger et, om profilen er privat, opprettelsesdato og valgt språk.
- Hvem du følger, og hvem som følger deg.

### Treningsdata (synkroniseres når du er innlogget)
- **Økter:** tittel, start- og sluttidspunkt, notater og synlighetsfelt.
- **Øvelser og sett i økter:** hvilke øvelser du trener, rekkefølge, øvelsesnotater, vekt, repetisjoner, tid, distanse, settype og når settet ble fullført.
- **Rutiner:** navn på rutiner, øvelser i rekkefølge og målantall sett/reps.
- **Egne øvelser:** navn, utstyr, type og muskler.
- **Kroppsdata:** kroppsvekt, og fettprosent og kroppsmål når de importeres.

### Hevy (bare hvis du lagrer en nøkkel)
- Hevy-nøkkelen lagres kryptert på serveren (Supabase Vault) og kan ikke vises igjen.
- Status for hver økt som er sendt eller venter på å bli sendt.

### Innstillinger og lokal bruk (blir kun på telefonen)
- Appinnstillinger som tema, aksentfarge og vektenhet (`kg`/`lbs`).
- Pausetider per øvelse, det innebygde øvelsesbiblioteket og lokal synkroniseringskø (`outbox`).

## 3. Hvor dataene lagres

- StormFit er bygget offline-først: alle treningsdata lagres lokalt i en SQLite-database på telefonen din.
- Når du er innlogget og har internett, synkroniseres økter, øvelser, sett, rutiner og kroppsdata til **Supabase** (Postgres-database i skyen, region West EU).
- Bruker du appen uten innlogging (offline-modus), forlater ingen treningsdata telefonen.

## 4. Hvem som ser dataene dine

- **Følgere** ser fullførte økter som deles med følgere, med øvelser, sett, rekorder og notatet på økten. Det er standardvalget. Økter satt til «Bare meg» vises ikke til andre.
- **Åpen profil:** alle innloggede kan følge deg uten å spørre. **Privat profil:** du godkjenner følgere først.
- Innloggede brukere kan søke opp brukernavnet ditt, men ser aldri e-posten din.
- Profilbildet kan ses av alle som bruker StormFit, og av andre som får adressen til det.
- Rutiner og kroppsdata vises ikke til andre. Kroppsvekten regnes omtrentlig med i volumet følgere ser på kroppsvektøvelser.
- Tilgangen styres med radnivå-tilgangskontroll (RLS) på alle tabeller i Supabase.
- **Hevy:** har du lagret en Hevy-nøkkel, sendes nye fullførte økter til Hevy-kontoen din, med tittel, tidspunkt, notater, øvelser og sett. Økter satt til «Bare meg» sendes også, og blir private i Hevy. Fjerner du nøkkelen, stopper sendingen.
- Den som drifter StormFit, har teknisk tilgang til databasen.
- Data selges ikke og deles ikke med annonsører.

## 5. Krasj- og feilrapportering (Sentry)

For å oppdage tekniske feil og krasj bruker appen **Sentry** (EU-region) når appen kjører med nett og feilrapportering er slått på i bygget:

- **Hva som sendes:** kun en fast tillatt liste med tekniske felt — feilkode (f.eks. `SP-*`), flyt/operasjon, HTTP-statuskode, offline-status, feiltype, appversjon, plattform, en tilfeldig anonym økt-ID per appstart, samt teknisk stack trace for feilsøking.
- **Hva som ikke sendes:** e-post, brukernavn, rå feilmeldinger, treningsinnhold, skjermbilder, Session Replay og ytelsessporing (Tracing) er slått av (`sendDefaultPii: false`).

## 6. Appoppdateringer (Expo)

Appen spør Expo (EAS Update) om nye versjoner. Expo får da IP-adresse, plattform, appversjon og en tilfeldig installasjons-id, men ingen treningsdata.

## 7. Eksport, sletting og rettigheter

- **Eksport av egne data:** Innstillinger → «Eksporter til JSON (alt)» gir én fil med profil, fullførte økter, rutiner, egne øvelser, pausetider, kroppsvekt og kroppsmål. «Eksporter til CSV» gir øktene alene.
- **Slette økter, rutiner og kroppsdata:** Du kan slette enkeltøkter, rutiner og kroppsvekt direkte i appen. Importert fettprosent og importerte kroppsmål slettes samlet nederst på siden Kroppsvekt. Når du er innlogget, synkroniseres slettingen også til serveren.
- **Slette lokal data:** Avinstallering av appen fjerner den lokale databasen på telefonen.
- **Slette konto og skydata:** Innstillinger → «Slett konto» sletter kontoen, treningsdataene, profilen, profilbildet og Hevy-nøkkelen for godt. Økter som alt er sendt til Hevy, må slettes der.
- **Behandlingsgrunnlag:** konto- og treningsdata: nødvendig for å levere tjenesten du har bedt om. Kroppsvekt og kroppsmål: samtykke, siden de er frivillige. Feilrapporter: berettiget interesse i å finne og rette feil.
- **Oppbevaringstid:** til du sletter dataene eller kontoen. Inaktive kontoer slettes ikke automatisk. Det tas ingen faste sikkerhetskopier av databasen. Feilrapporter slettes etter 90 dager.
