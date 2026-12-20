# Instruksjoner for kodegjennomgang (StormFit)

Prosjektreglene står i `AGENTS.md`; gjennomgå mot dem. Skriv review-kommentarer på norsk. Sorter funn som **høy** (datatap, feil i synk/database/migreringer/innlogging, sikkerhet/RLS, krasj eller feil data), **middels** (kanttilfeller, manglende tester for det brukeren ser, brudd på prosjektvalg) eller **lav** (stil, navn, små ryddejobber), med fil:linje og hvorfor.

Se spesielt etter:
- Outbox: sendte rader slettes ikke hvis payload er endret siden (`removeSent`); køede upserts på samme rad slås sammen; feil klassifiseres etter HTTP-status, og 403 (RLS) blokkerer ikke hele køen.
- Pull sletter bare det som er tombstonet på serveren, aldri «det som mangler».
- Avrundede visningsverdier (kg/lbs) skrives ikke tilbake uten at brukeren har endret feltet; verdier holder seg innenfor Postgres-grenser.
- Endrede migreringer etter merge, nye tabeller uten RLS og pgTAP-test.
- Hevy-data, treningseksporter, hemmeligheter eller personopplysninger i diffen (repoet er offentlig).
- Duplisert logikk (uker, perioder, e1RM, volum) i stedet for gjenbruk; PR-er som er for store til å gjennomgå.
