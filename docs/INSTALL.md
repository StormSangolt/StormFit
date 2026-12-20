# Installere og oppdatere StormFit (Android)

Kort veiledning for å installere StormFit på en Android-telefon uten Google Play.

## Første gang du installerer

1. **Last ned siste APK** fra [GitHub Releases](https://github.com/StormSangolt/StormFit/releases) på telefonen din. Velg den nyeste versjonen øverst og trykk på `.apk`-filen under **Assets**. *(TODO(Storm): bekreft at repoet/releasene er tilgjengelige for mottakeren, eller legg inn egen delingslenke.)*
2. **Tillat installasjon fra ukjent kilde.** Når du åpner `.apk`-filen første gang, vil Android spørre om nettleseren (eller Filer-appen) har lov til å installere apper. Trykk **Innstillinger** og slå på **Tillat fra denne kilden**, og gå deretter tilbake.
3. **Installer appen.** Trykk **Installer** og vent til installasjonen er ferdig.
4. **Åpne og logg inn.** Åpne **StormFit**, opprett konto eller logg inn med e-post og passord (minst 8 tegn). Første innlogging krever internett; etterpå fungerer trening og logging helt offline, og økter synkroniseres automatisk når du har nett. *(TODO(Storm): oppdater hvis e-postbekreftelse med 6-sifret kode er skrudd på.)*

## Oppdatere til ny versjon

1. Gå til [GitHub Releases](https://github.com/StormSangolt/StormFit/releases) og last ned den nye `.apk`-filen.
2. Åpne filen og trykk **Oppdater** / **Installer** rett over den gamle versjonen.
3. **Ikke avinstaller appen først.** Når du installerer over den gamle versjonen, beholdes alle lokale økter, rutiner og innstillinger.

## Hvis noe går galt

- **Installasjon blokkert (ukjent kilde):** Gå til telefonens *Innstillinger → Apper → Spesiell apptilgang → Installer ukjente apper*, finn appen du åpnet `.apk`-filen fra (f.eks. Chrome eller Filer), og slå på tillatelsen.
- **Google Play Protect advarer mot ukjent utvikler:** StormFit distribueres direkte som APK utenom Google Play. Trykk **Flere detaljer** → **Installer likevel** hvis du har hentet filen direkte fra lenken over.
- **«Appen ble ikke installert»:**
  - Sjekk at du har ledig lagringsplass på telefonen, og last ned `.apk`-filen på nytt i tilfelle nedlastingen ble avbrutt.
  - Hvis du tidligere har installert en testversjon bygget med en annen signeringsnøkkel, kan Android nekte oppdatering over den gamle. Åpne den gamle appen med nett slik at øktene rekker å synkronisere, avinstaller den gamle appen, og installer den nye `.apk`-filen. *(Advarsel: avinstallering sletter lokale data som ikke er synkronisert.)*
