# 1-serie Diagnose – project notes for Claude

## Owner
- The owner has **no programming experience**. Explain in plain **Norwegian (bokmål)**, short and step by step.
- All UI text in the app is Norwegian.
- They often work from the **Claude iPhone app while sitting in the car**. Never suggest doing anything while driving.

## What this is
A mobile-first OBD2 diagnostics web app, BMW-inspired dark design (no BMW logo).
Cars: a BMW 1-series and a 2022 BMW i4 M50 (G26). Adapter: **OBDLink CX** (Bluetooth 5.1 LE, STN chip, ELM327-compatible AT commands).

## Architecture
- **No build step, no dependencies.** Plain HTML/CSS/JS. Keep it that way unless the owner agrees otherwise.
- `index.html` – all views (dashboard, dtc, lookup, innstillinger), hash routing.
- `js/app.js` – gauges (SVG), views, DTC list, lookup, settings.
- `js/datasources.js` – data source interface. `SimulatedSource` works today. `ObdSource` is a stub to be implemented with **Web Bluetooth** (ELM327 commands are listed in the file comments).
- `js/dtc-database.js` – DTC explanations in Norwegian + `explainDtcStructure()`.
- `start.ps1` / `Start appen.bat` – local PowerShell web server for the Windows PC (localhost:8080).

## Hosting and testing
- Live via **GitHub Pages** (HTTPS is required for Web Bluetooth). Every push to `main` redeploys in ~1 minute.
- **Commit and push finished changes directly to `main`** (the owner tests the live GitHub Pages site from the car and cannot merge pull requests). If pushing to `main` is refused, say so plainly and explain how to fix it.
- iPhone testing uses the **Bluefy** browser (Safari has no Web Bluetooth).
- A copy also exists as a private claude.ai artifact, but artifact pages **cannot use Bluetooth** – use GitHub Pages for adapter tests.
- Avoid `alert/confirm/prompt` and the hash `#settings` (the claude.ai artifact copy blocks/reserves them).

## Safety rules for car communication
- **Read-only.** Only OBD2 mode 01/03/04 (04 = clear DTCs, only on explicit user action) and read-only BMW UDS requests (e.g. 0x22 ReadDataByIdentifier).
- **Never** send coding/flashing/write requests (UDS 0x2E, 0x31 routines, 0x34–0x37, 0x3B, security access 0x27). For coding the owner uses BimmerCode.

## Roadmap
1. Implement `ObdSource` (Web Bluetooth → OBDLink CX): RPM 010C, coolant 0105, voltage ATRV, speed 010D, load 0104, MIL 0101, DTCs 03, clear 04.
2. Settings: choose Simulator / OBD2 adapter, connect button, connection status.
3. Later: i4 high-voltage battery data (SoC, voltage, temps, cell min/max, SoH if the BMW DIDs can be found) – uncertain, research needed.
4. Later maybe: wrap as a native iOS app with Capacitor.
