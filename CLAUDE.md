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
- `index.html` – all views (dashboard, dtc, live, bil, lookup, innstillinger), hash routing.
- `js/obd.js` – pure helpers: mode 01 PID table, DTC decoding, readiness monitors, BMW module address list, VIN decode, ELM327 response parser (ATH1/ATS1, ISO-TP reassembly, BMW extended addressing).
- `js/app.js` – gauges (SVG), polling loop (paused during diagnostics), views, DTC/module scan, live data, vehicle info, report.
- `js/datasources.js` – `SimulatedSource` and `ObdSource` (Web Bluetooth → ELM327/OBDLink CX) with the same interface (documented at the top of the file).
- `js/dtc-database.js` – DTC explanations in Norwegian + `explainDtcStructure()`.
- `js/carviz.js` – drawn car (top view, E90 proportions) + mini instrument cluster, driven by `set(state)`.
- `js/car3d.js` – dependency-free 3D car (lofted low-poly sedan on canvas, painter's algorithm, drag to rotate, paint colours). Same `set(state)` as carviz; render loop only runs while `#koding` is visible in 3D mode.
- `js/car3d-gl.js` (v1.6) – WebGL studio car used by default: body lofted from sections measured from an E90 side photo (profile functions deck/roofLine/yb), paint/clearcoat shader with softbox reflections, mirrored floor, glowing lights. `app.js` falls back to `car3d.js` when WebGL is missing (paint rgb here is 0–1, in car3d.js 0–255).
- `js/coding.js` – 17 popular E90 coding options (simulation + BimmerCode checklist) and the blocked list.
- `js/guides.js` – repair guides with own SVG drawings (`#veiledninger`, `#guide-<id>`).
- `start.ps1` / `Start appen.bat` – local PowerShell web server for the Windows PC (localhost:8080).

## Hosting and testing
- Live via **GitHub Pages** (HTTPS is required for Web Bluetooth). Every push to `main` redeploys in ~1 minute.
- **Commit and push finished changes directly to `main`** (the owner tests the live GitHub Pages site from the car and cannot merge pull requests). If pushing to `main` is refused, say so plainly and explain how to fix it.
- iPhone testing uses the **Bluefy** browser (Safari has no Web Bluetooth).
- A copy also exists as a private claude.ai artifact, but artifact pages **cannot use Bluetooth** – use GitHub Pages for adapter tests.
- Avoid `alert/confirm/prompt` and the hash `#settings` (the claude.ai artifact copy blocks/reserves them).

## Safety rules for car communication
- **Read-only.** Only OBD2 modes 01/02/03/07/09/0A and 04 (04 = clear engine DTCs, only on explicit user action), and read-only BMW UDS requests (0x19 ReadDTCInformation, 0x22 ReadDataByIdentifier). UDS 0x14 (clear module DTCs) in **all modules on D-CAN (0x00–0x7F)** – the owner explicitly asked for this (v1.5). Only on explicit user action (two taps), checked by `OBD.canClearModule()` and enforced in `_bmwRequest()`. DTCs are re-read after clearing.
- **Coding (v1.7, owner explicitly asked for all three steps and accepted the risk):** read coding with KWP `1A 80` (ident) and `21 01–04` (blocks); write with `3B xx` (or `2E` for a `22` block) **only** in `OBD.CODING_WRITE_ADDRS` (JBE 0x00, KOMBI 0x60, HU 0x63, FRM 0x72, IHKA 0x78), only via `ObdSource.writeCoding()`: ident must match the backup, the current block must equal the expected `from` exactly, `to` is always a block the car itself had (learned by diffing two backups, or a backup restore), each block is read back and the old one is written back on failure. Long messages use STN `STCSEGT1`. App also checks RPM = 0 and voltage ≥ 12.2 V and requires a risk checkbox + two taps. **Not yet tested on a real car.**
- **Never** send flashing/programming or other write requests (0x31 routines, 0x34–0x37, 0x3D, security access 0x27, session/reset 0x10/0x11), and never write to engine, gearbox, brakes, steering, airbag or CAS.

## Done (v1.0)
- `ObdSource` via Web Bluetooth, auto protocol, supported-PID detection, live data, DTCs 03/07/0A, freeze frame 02, readiness 0101, VIN/ECU name/cal ID 09, clear 04.
- BMW module scan over D-CAN (protocol 6): header 6F1, ATCEA <addr>, flow control ATFCSH/ATFCSD/ATFCSM1, filter ATCRA 6<addr>, request **UDS 19 02 0C only**. Tested against a mock adapter, **not yet on a real car**.

## HV battery test (v1.1)
- View `#batteri` (linked from Bilinfo). Reads SME (address 0x07) with UDS 0x22 only, via `ObdSource.readBmwData()`; `_bmwRequest()` rejects anything that is not 0x19/0x22.
- DIDs and scaling come from OVMS `vehicle_bmwi3` (i3/Mini SE): 6335 SoH (uint32 %), DDBC SoC/max/min (/10), DD68 pack V (/100), DD69 current (-sint32/100), DDC0 temps (sint16/100), DDBF cell min/max (/1000), DFA0 cell state (cap /100 Ah, cell V /10000, temps /100).
- **Real i4 result (2026-12-30, OBDLink CX via Bluefy):** connection and SME reads work. DDC0 (temps) is valid; DDBC answers only zeros (ignored); 6335/DD68/DD69/DDBF/DFA0 do not exist. v1.7.2 adds Gen5 DIDs from Battery-Emulator `BMW-IX-BATTERY` (E545 SoH, E5CE SoC, E5C7 energy, E553 cell min/max, E54D pack V, E561 current) – the i4 answers E545/E553/E561 (first frame seen), full values not confirmed yet. **Flow control:** `ATFCSM1` is refused ("?") until `ATFCSH` and `ATFCSD` are set; before v1.7.3 the order was wrong, so the first session after connecting got truncated multi-frame replies (and falsely "no DTCs"). A second run on the i4 was also truncated, so the order may not be the only cause: v1.7.3 tries four flow-control setups (`_setFlowControl`) and adds a «Teknisk» section with raw replies to the battery report. SME had DTC CAD450 (per a public code list: message from the charger unit, CombinedChargerUnit10msNo2, missing).
- **v1.7.3 confirmed on the real i4 (2026-12-30):** full replies with setup 0. SoH 91.0 % (E545 bytes 0–1 and 10–11 look like nominal/actual capacity 210.6/191.7 Ah = 91 %), 399.7 V = 108 cells, E5C7 26.7/69.2 kWh = 39 % = what the car display shows, E5CE 45.2 % is raw SoC of the whole pack.
- **v1.8:** E554 = voltage per cell (2 bytes each, mV); chart + table in `renderCells()`. Owner reports it works on the i4; physical position of cell numbers is unknown. The parser rejects multi-frame replies with a missing part.
- Values not listed as confirmed above are unconfirmed for the i4. Each value is range-checked in `decodeBattery()`; the raw bytes are shown and included in the copied report so they can be checked.

## Coding tab (v1.2)
- `#koding`: simulator + BimmerCode checklist, and since v1.7 the card «Ekte koding i bilen (beta)»: 1) backup (localStorage `codingBackups`, max 20), 2) learn an option from a before/after diff (`OBD.diffBackups`, one module, same ident, ≤ 8 bytes; saved in `codingPatches`), 3) «Kod inn» / «Angre» / «Skriv tilbake» backup. The simulator has fake coding blocks and a button that fakes a BimmerCode change.
- Never add options that disable safety systems (airbag/seat occupancy, brake pad wear, seat belt warning). They are listed as blocked with links to repair guides.
- Owner's other car: E90-family 3-series, VIN WBAVU31090AE84089 (production date unknown → D-CAN or not is unknown).

## Roadmap
1. Test v1.0 on the real cars (F20 and i4) and fix what the real adapter does differently.
2. Explanations for BMW module fault codes (6-hex-digit codes): v1.9 shows a general category (`bmwDtcInfo()` in obd.js) and splits active from non-active; add exact texts to `BMW_DTC` for the codes the owner actually sends, only with a known source. **Module scan confirmed on the real i4 (2026-12-30):** 24 modules, 58 codes, all status bytes match the 0C mask; v1.10 explains all 58 (source: carcoding.app). Status with bits 0x41 = failed earlier, not re-tested this cycle, shown as «Ikke sjekket på nytt».
3. Verify the HV battery test on the real i4 (see below) and adjust DIDs/scaling from the raw data the owner sends.
4. Later maybe: wrap as a native iOS app with Capacitor.

## Releases
- CSS/JS are loaded with `?v=<version>` in `index.html` to defeat GitHub Pages/browser caching (max-age 10 min). **Bump the `?v=` on every change**, together with `APP_VERSION` in `js/app.js` and the version text in Innstillinger → Om appen.
