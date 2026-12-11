# BMW Diagnose

En mobiltilpasset diagnoseapp for BMW-er med OBD-uttak. Kobles til **OBDLink CX** (eller en annen ELM327-adapter med Bluetooth LE), eller kjøres med innebygd simulator.

## Hva den kan
- **Dashboard:** turtall, kjølevæske, batterispenning, hastighet, motorlast.
- **Feilkoder:** lagrede, ventende og permanente motorkoder, fryseramme og sletting av motorkoder.
- **Alle styreenheter:** skanner BMW-styreenheter (airbag, DSC, girkasse, lys, klima osv.) på biler med D-CAN (ca. 2007 og nyere).
- **Live-data:** alle målinger bilen støtter, med favoritter.
- **Bilinfo:** VIN, årsmodell, beredskapstester (EU-kontroll), protokoll og adapter, og en diagnoserapport du kan kopiere.

Appen **leser bare** data. Den koder, programmerer og endrer ingenting i bilen.

## Bruke appen
- **I bilen (iPhone):** åpne nettadressen til GitHub Pages i **Bluefy** (Safari har ikke Bluetooth for nettsider).
- **PC / Android:** bruk Chrome eller Edge.
- **Lokalt på PC:** dobbeltklikk `Start appen.bat` (åpner `http://localhost:8080`). Merk: lokal kopi oppdateres ikke automatisk.

## Filer
| Fil | Hva den gjør |
|---|---|
| `index.html` | Sidene i appen |
| `css/style.css` | Design og farger |
| `js/obd.js` | OBD-kunnskap: måleverdier, feilkoder, BMW-styreenheter, tolking av adaptersvar |
| `js/datasources.js` | Simulatoren og Bluetooth-tilkoblingen til adapteren |
| `js/app.js` | Målere, navigasjon og alle sidene |
| `js/dtc-database.js` | Feilkoder med norske forklaringer |
| `start.ps1` / `Start appen.bat` | Starter den lokale webserveren |
