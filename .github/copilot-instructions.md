# Instruksjoner for kodegjennomgang (StormFit)

StormFit er en styrkeløft-app (Expo/React Native, Android, Supabase). Skriv review-kommentarer på norsk. Sorter funn som **høy**, **middels** eller **lav**, og oppgi fil:linje og hvorfor.

## Alvorlighetsgrader
- **Høy:** datatap, feil i synk/database/migreringer/innlogging, sikkerhet (RLS), brudd som gir krasj eller feil data.
- **Middels:** feil oppførsel i kanttilfeller, manglende tester for det brukeren ser, brudd på prosjektvalg.
- **Lav:** stil, navn, små ryddejobber.

## Offline-først og synk
- Appen skal virke uten nett. Skriving går først til lokal SQLite, deretter via outbox til Supabase.
- Outbox: ikke slett sendte rader hvis payload er endret siden (bruk removeSent). Slå sammen køede upserts på samme rad. Feil klassifiseres etter HTTP-status, ikke feiltekst; 403 kan være RLS og skal ikke blokkere hele køen.
- Pull skal bare slette det som er tombstonet på serveren, aldri «det som mangler».
- Tider og vekt lagres alltid i kg; kg/lbs er bare visning. Ikke skriv avrundede visningsverdier tilbake uten at brukeren har endret feltet.
- Verdier må holde seg innenfor Postgres-grenser (numeric/integer).

## Database og RLS
- Alle tabeller med brukerdata har RLS. Nye tabeller og funksjoner trenger RLS-test (pgTAP).
- Migreringer ligger i supabase/migrations og skal ikke endres etter at de er merget; lag en ny.

## Oversettelser
- All brukertekst går gjennom i18n med både nb og en. Rydd bort nøkler som ikke lenger brukes.

## Brukerens UI-valg (ikke bryt uten eksplisitt ok)
- Blå farger fra PR 160 beholdes som standard. Ikke gå tilbake til indigo.
- Kompakt og rolig UI.
- Historikk vises bare på Profil, ikke på Trening-fanen.
- Notat følger øvelsen (#33). Hviletid er per bruker og øvelse.
- Ingen kobling til Apple; Android er målplattform. Google-innlogging og e-post/passord.

## Opprydding ved endring
- Når en funksjon erstattes eller fjernes: sjekk gamle parametere, returfelter, oversettelser og tester. Skill mellom bruk i appen og bruk bare i tester. Behold tester for oppførselen brukeren faktisk ser.
- Én endring per PR. Er PR-en for stor å gjennomgå, foreslå å dele den.
- Flagg duplisert logikk (uker, perioder, e1RM, volum) i stedet for en ny kopi.

## Tester og CI
- Nye funksjoner og feilrettinger skal ha fokuserte tester. `npm run check` må være grønn.

## Ikke gjør
- Ingen AI-attribusjon (Co-Authored-By, «Generated with» eller sesjonslenker) i commits, PR-er eller issues.
- Ikke legg ekte treningsdata (Hevy-eksport) i repoet.
