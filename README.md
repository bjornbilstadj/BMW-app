# 1-serie Diagnose

En mobiltilpasset diagnoseapp for BMW 1-serie. Foreløpig kjører den med simulerte bildata.

## Starte appen

Dobbeltklikk på **`Start appen.bat`**. Appen åpnes i nettleseren på `http://localhost:8080`.
Lukk det svarte vinduet for å stoppe appen.

Ingen installasjon er nødvendig. Appen bruker bare HTML, CSS og JavaScript, og serveren kjører med PowerShell, som allerede finnes i Windows.

## Innhold

| Fil | Hva den gjør |
|---|---|
| `index.html` | Sidene i appen |
| `css/style.css` | Design og farger |
| `js/app.js` | Målere, navigasjon, feilkodesider |
| `js/datasources.js` | Simulatoren, og plassen der OBD2-adapteren skal kobles inn |
| `js/dtc-database.js` | Feilkoder med norske forklaringer |
| `start.ps1` / `Start appen.bat` | Starter den lokale webserveren |

## Videre: OBD2-adapter

Klassen `ObdSource` i `js/datasources.js` er klargjort for en ELM327-basert adapter via
Web Bluetooth (BLE-adapter) eller Web Serial (USB-adapter) i Chrome eller Edge.
