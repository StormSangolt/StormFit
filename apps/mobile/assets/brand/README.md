# StormFit – merkevare

Alle SVG-mastere for navn, ikon og README-bilder. SVG er kilde; PNG er eksport for flater som ikke støtter SVG eller der teksten må være låst.

## Mappeoversikt

- `mark/` – lynmerket alene (transparent bakgrunn, inkl. hvit monokrom versjon)
- `icon/` – app-ikon, mørk/lys og Android adaptive-lag
- `wordmark/` – «StormFit» uten lyn, mørk og lys
- `lockup/` – lyn + «StormFit», horisontal/stablet, mørk/lys og monokrom
- `readme/` – README-banner 1280×640, SVG + PNG
- `social/` – GitHub social preview 1280×640, PNG
- `og/` – Open Graph-bilde 1200×630, SVG + PNG
- `play/` – Google Play feature graphic 1024×500, SVG + PNG
- `fonts/` – lisens for skrifttypen Manrope

## Farger

| Bruk | Verdi |
|---|---|
| Mørk bakgrunn | `#112240 → #0A1428` |
| Lys bakgrunn | `#FFFFFF → #EAF3FF` |
| Lyn, mørk bakgrunn | `#00B4FF → #007BFF → #0055E6` |
| Lyn, lys bakgrunn | `#007BFF → #0055E6 → #0037A8` |
| Wordmark på mørk | `#FFFFFF` |
| Wordmark på lys | `#0A1428` |

## Regler

- Wordmark er alltid én farge: hvit på mørk bakgrunn, navy på lys. Ikke tofarget, ikke gradient på teksten.
- Lynet bærer blåfargen; bruk mørk eller lys variant etter bakgrunnen, og monokrom når farge ikke er mulig.
- Tagline er ikke en del av banneret foreløpig.

## Eksport til appen

PNG-ene i `apps/mobile/assets/images/` er generert fra SVG-masterne:

| App-fil | Kilde | Krav |
|---|---|---|
| `icon.png` | `icon/stormfit-icon-dark.svg` | 1024×1024, RGB uten alpha |
| `android-icon-foreground.png` | `icon/stormfit-icon-adaptive-foreground.svg` | 1024×1024, transparent, innenfor safe zone |
| `android-icon-background.png` | `icon/stormfit-icon-adaptive-background.svg` | 1024×1024, RGB |
| `android-icon-monochrome.png` | `icon/stormfit-icon-adaptive-monochrome.svg` | 1024×1024, transparent |
| `splash-icon.png` | `mark/stormfit-bolt.svg` | 1024×1024, transparent |
| `favicon.png` | `icon/stormfit-icon-dark.svg` | 64×64, RGB |
| `notification-icon.png` | `mark/stormfit-bolt-mono-white.svg` | 96×96, hvit på transparent |

## Teknisk

- Teksten i wordmark, lockups, README-banner og OG-bilde er gjort om til paths med Manrope (ExtraBold 800 / Medium 500), så SVG-ene er uavhengige av installerte fonter.
- PNG-ene i `readme/`, `social/`, `og/` og `play/` er eksportert med `rsvg-convert`.
- Manrope er lisensiert under SIL Open Font License; se `fonts/OFL-Manrope.txt`.
