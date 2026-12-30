/*
 * OBD-KUNNSKAP
 * ------------
 * Rene hjelpefunksjoner og tabeller som både simulatoren og den ekte
 * adapteren bruker: måleverdier (PID-er), avkoding av feilkoder,
 * beredskapstester, BMW-styreenheter, VIN-tolkning og tolking av
 * svar fra en ELM327-kompatibel adapter (OBDLink CX).
 *
 * SIKKERHET: Denne appen er KUN LESENDE.
 *   Tillatt:  OBD2 modus 01, 02, 03, 07, 09, 0A, og 04 (slett motorkoder,
 *             bare når brukeren selv ber om det).
 *             BMW UDS 0x19 (les feilkoder) og 0x22 (les data).
 *             BMW UDS 0x14 (slett feilkoder) i styreenhetene, etter eksplisitt
 *             ønske fra eieren, og bare når brukeren trykker (to trykk).
 *             Dette håndheves også i ObdSource._bmwRequest().
 *             KODING (v1.7, etter eksplisitt ønske fra eieren):
 *               les kodeblokker: KWP 0x1A 80 (identifikasjon) og 0x21 xx (les blokk),
 *               skriv kodeblokker: KWP 0x3B xx / UDS 0x2E, KUN i styreenhetene i
 *               CODING_WRITE_ADDRS, KUN blokker appen selv har lest fra bilen, KUN i en
 *               tilstand bilen allerede har hatt (lært fra backup før/etter), og KUN
 *               etter brukerens trykk. Se ObdSource.writeCoding().
 *   ALDRI:    0x31 (rutiner), 0x34–0x37 (flashing), 0x3D (skriv minne),
 *             0x27 (sikkerhetstilgang), 0x10/0x11 (økter/omstart), og aldri
 *             skriving i motor, girkasse, bremser, styring, airbag eller CAS.
 */
(function () {
  "use strict";

  const u16 = (d) => d[0] * 256 + d[1];

  /* ---------------------------------------------------------------
   * MÅLEVERDIER (OBD2 modus 01)
   * group: motor | drivstoff | luft | eksos | el | tur
   * ------------------------------------------------------------- */
  const FUEL_TYPES = {
    1: "Bensin", 2: "Metanol", 3: "Etanol", 4: "Diesel", 5: "LPG", 6: "CNG",
    8: "Elektrisk", 9: "Bi-fuel bensin", 16: "Hybrid bensin", 17: "Hybrid etanol",
    18: "Hybrid diesel", 19: "Hybrid elektrisk", 20: "Hybrid blandet", 21: "Hybrid regenerativ"
  };

  const PIDS = {
    0x04: { name: "Motorlast", unit: "%", group: "motor", dec: 0, f: d => d[0] * 100 / 255 },
    0x05: { name: "Kjølevæsketemperatur", unit: "°C", group: "motor", dec: 0, f: d => d[0] - 40 },
    0x06: { name: "Drivstoffjustering kort, bank 1", unit: "%", group: "drivstoff", dec: 1, f: d => (d[0] - 128) * 100 / 128 },
    0x07: { name: "Drivstoffjustering lang, bank 1", unit: "%", group: "drivstoff", dec: 1, f: d => (d[0] - 128) * 100 / 128 },
    0x08: { name: "Drivstoffjustering kort, bank 2", unit: "%", group: "drivstoff", dec: 1, f: d => (d[0] - 128) * 100 / 128 },
    0x09: { name: "Drivstoffjustering lang, bank 2", unit: "%", group: "drivstoff", dec: 1, f: d => (d[0] - 128) * 100 / 128 },
    0x0A: { name: "Drivstofftrykk", unit: "kPa", group: "drivstoff", dec: 0, f: d => d[0] * 3 },
    0x0B: { name: "Innsugstrykk (MAP)", unit: "kPa", group: "luft", dec: 0, f: d => d[0] },
    0x0C: { name: "Turtall", unit: "o/min", group: "motor", dec: 0, f: d => u16(d) / 4 },
    0x0D: { name: "Hastighet", unit: "km/t", group: "tur", dec: 0, f: d => d[0] },
    0x0E: { name: "Tenningsforskudd", unit: "°", group: "motor", dec: 1, f: d => d[0] / 2 - 64 },
    0x0F: { name: "Innsugsluft-temperatur", unit: "°C", group: "luft", dec: 0, f: d => d[0] - 40 },
    0x10: { name: "Luftmasse (MAF)", unit: "g/s", group: "luft", dec: 1, f: d => u16(d) / 100 },
    0x11: { name: "Gasspjeld", unit: "%", group: "luft", dec: 0, f: d => d[0] * 100 / 255 },
    0x1F: { name: "Tid siden motorstart", unit: "s", group: "tur", dec: 0, f: d => u16(d) },
    0x21: { name: "Kjørt med motorlampe tent", unit: "km", group: "tur", dec: 0, f: d => u16(d) },
    0x22: { name: "Rail-trykk (relativt)", unit: "kPa", group: "drivstoff", dec: 0, f: d => u16(d) * 0.079 },
    0x23: { name: "Rail-trykk", unit: "bar", group: "drivstoff", dec: 0, f: d => u16(d) * 10 / 100 },
    0x2C: { name: "EGR kommandert", unit: "%", group: "eksos", dec: 0, f: d => d[0] * 100 / 255 },
    0x2F: { name: "Drivstoffnivå", unit: "%", group: "drivstoff", dec: 0, f: d => d[0] * 100 / 255 },
    0x31: { name: "Kjørt siden koder ble slettet", unit: "km", group: "tur", dec: 0, f: d => u16(d) },
    0x33: { name: "Lufttrykk (barometer)", unit: "kPa", group: "luft", dec: 0, f: d => d[0] },
    0x3C: { name: "Katalysatortemperatur, bank 1", unit: "°C", group: "eksos", dec: 0, f: d => u16(d) / 10 - 40 },
    0x42: { name: "Spenning styreenhet", unit: "V", group: "el", dec: 2, f: d => u16(d) / 1000 },
    0x43: { name: "Absolutt last", unit: "%", group: "motor", dec: 0, f: d => u16(d) * 100 / 255 },
    0x44: { name: "Lambda kommandert", unit: "λ", group: "eksos", dec: 3, f: d => u16(d) * 2 / 65536 },
    0x45: { name: "Gasspjeld relativt", unit: "%", group: "luft", dec: 0, f: d => d[0] * 100 / 255 },
    0x46: { name: "Utetemperatur", unit: "°C", group: "tur", dec: 0, f: d => d[0] - 40 },
    0x49: { name: "Gasspedal", unit: "%", group: "motor", dec: 0, f: d => d[0] * 100 / 255 },
    0x4C: { name: "Gasspjeld kommandert", unit: "%", group: "luft", dec: 0, f: d => d[0] * 100 / 255 },
    0x4D: { name: "Tid med motorlampe tent", unit: "min", group: "tur", dec: 0, f: d => u16(d) },
    0x4E: { name: "Tid siden koder ble slettet", unit: "min", group: "tur", dec: 0, f: d => u16(d) },
    0x51: { name: "Drivstofftype", unit: "", group: "drivstoff", text: true, f: d => FUEL_TYPES[d[0]] || `Type ${d[0]}` },
    0x52: { name: "Etanolandel", unit: "%", group: "drivstoff", dec: 0, f: d => d[0] * 100 / 255 },
    0x5A: { name: "Gasspedal relativt", unit: "%", group: "motor", dec: 0, f: d => d[0] * 100 / 255 },
    0x5B: { name: "Høyvoltsbatteri gjenstående", unit: "%", group: "el", dec: 0, f: d => d[0] * 100 / 255 },
    0x5C: { name: "Motoroljetemperatur", unit: "°C", group: "motor", dec: 0, f: d => d[0] - 40 },
    0x5E: { name: "Drivstofforbruk", unit: "l/t", group: "drivstoff", dec: 1, f: d => u16(d) / 20 },
    0x61: { name: "Ønsket motormoment", unit: "%", group: "motor", dec: 0, f: d => d[0] - 125 },
    0x62: { name: "Faktisk motormoment", unit: "%", group: "motor", dec: 0, f: d => d[0] - 125 },
    0x63: { name: "Referansemoment", unit: "Nm", group: "motor", dec: 0, f: d => u16(d) },
    0xA6: { name: "Kilometerstand", unit: "km", group: "tur", dec: 0, f: d => ((d[0] * 16777216) + (d[1] << 16) + (d[2] << 8) + d[3]) / 10 }
  };

  const PID_GROUPS = {
    motor: "Motor", drivstoff: "Drivstoff", luft: "Luftinntak",
    eksos: "Eksos og utslipp", el: "Elektrisk", tur: "Tur og kjørelengde"
  };

  function formatPid(pid, v) {
    const p = PIDS[pid];
    if (v === null || v === undefined) return "–";
    if (!p || p.text) return String(v);
    return Number(v).toLocaleString("nb-NO", { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec });
  }

  /* ---------------------------------------------------------------
   * FEILKODER
   * ------------------------------------------------------------- */
  // To byte -> "P0171"
  function decodeDtc(a, b) {
    const letter = "PCBU"[a >> 6];
    const hex = (n) => n.toString(16).toUpperCase();
    return letter + ((a >> 4) & 3) + hex(a & 0xF) + hex(b >> 4) + hex(b & 0xF);
  }

  // Statusbyte fra BMW-styreenhet (UDS 0x19)
  function udsStatusText(s) {
    // Bit 6: ikke sjekket på nytt denne turen, så vi vet ikke om feilen er der nå
    if ((s & 0x41) === 0x41) return { key: "ventende", text: "Ikke sjekket på nytt" };
    if (s & 0x01) return { key: "aktiv", text: "Aktiv nå" };
    if (s & 0x08) return { key: "lagret", text: "Lagret" };
    if (s & 0x04) return { key: "ventende", text: "Ventende" };
    return { key: "historikk", text: "Historikk" };
  }

  /* ---------------------------------------------------------------
   * FORKLARING AV BMW-KODER (seks tegn fra styreenhetene)
   * BMW_DTC: bare koder med kjent kilde. Andre koder får en generell forklaring ut fra
   * de to øverste bitene i koden (ISO 15031-6: P drivlinje, C understell, B karosseri, U nettverk).
   * ------------------------------------------------------------- */
  const BMW_DTC = {
    CAD450: "Melding fra ladeenheten mangler. Batteristyringen hørte ikke fra ladeenheten en stund. Det er en kommunikasjonsfeil, ikke en feil på battericellene.",
    // Kodene fra eierens i4 (30.12.2026). Betydning fra den åpne kodelisten på carcoding.app, omskrevet på norsk.
    "801C10": "Bilen ba om å koble strømkretsen 30F av og på igjen. Hendelse i strømstyringen.",
    "CE1714": "Meldingen «bilens tilstand» mangler.",
    "CE1738": "En melding fra parkeringssperren mangler.",
    "CE1409": "Meldingen om sentrallås og luker mangler. Mottaker er ladekontrollen (LIM).",
    "CE1405": "Meldingen om tenningsstatus mangler. Mottaker er ladekontrollen (LIM).",
    "80337A": "For lav spenning internt i styreenheten. Kan henge sammen med lav 12-voltsspenning.",
    "031D14": "Brudd på ledningen til venstre basshøyttaler (sentralbass).",
    "B7F500": "Feil på diskanthøyttaleren i høyre bakdør.",
    "03219F": "AC-lading: for høy temperatur i ladekontakten på bilen. Ladeeffekten ble satt ned. Sjekk ladekabel og kontakt hvis den kommer igjen.",
    "D79714": "Meldingen «bilens tilstand» mangler.",
    "D7984A": "Meldingen om kjølevæskenivå mangler.",
    "22404B": "Aktiv luftklaff 2 (spjeldene i fronten): faktisk stilling stemmer ikke med ønsket stilling.",
    "033DC5": "Girvelger: bilen rullet i feil retning da den gikk automatisk i N.",
    "0318EA": "AC-lading, modul 2: for lav spenning fra strømnettet.",
    "0300B0": "Vindu på passasjersiden: feil på bryteren i døren.",
    "804081": "Bilen ble ikke kjøreklar som den skulle.",
    "8040D2": "Overgangen til parkeringstilstand gikk ikke som den skulle.",
    "804136": "CKT er slått av.",
    "804164": "Dørkontakt på passasjersiden: brudd på ledningen eller defekt.",
    "804246": "Venstre sidespeil: feil på varme eller automatisk nedblending.",
    "804415": "Nøkkelen har lavt batteri.",
    "8044D7": "Innvendig lys: antallet lysmoduler stemmer ikke.",
    "8049A0": "Setebryter på førersiden: intern feil.",
    "D90C1F": "Ingen kontakt på en intern datalinje (LIN K).",
    "D90D0D": "Fikk ikke kontakt med høyre sidespeil.",
    "801A55": "Tyverialarmen har gått. Detaljene ligger i alarmminnet.",
    "026172": "Feil i den krypterte forbindelsen mellom styreenheter (IPsec).",
    "026372": "Feil i den krypterte forbindelsen mellom styreenheter (IPsec).",
    "031786": "Servicemelding: gjelder siste statusanrop.",
    "031789": "Servicemelding: gjelder fjerntjenester.",
    "03178A": "Servicemelding: generell feil med mobilnettet.",
    "031791": "Servicemelding: gjelder Bluetooth-tilkobling.",
    "031793": "Servicemelding: gjelder wifi-tilkobling.",
    "031795": "Servicemelding: gjelder telefonboken.",
    "031798": "Servicemelding: gjelder musikk over Bluetooth.",
    "031799": "Servicemelding: gjelder tilkobling til app.",
    "03179A": "Servicemelding: gjelder CarPlay-tilkobling.",
    "B7F312": "Registrering i mobilnettet med SIM-profilen mislyktes.",
    "B7F379": "Registrering i mobilnettet med kundens SIM-profil (CSIM) mislyktes.",
    "B7F321": "Styreenheten startet programvaren på nytt.",
    "B7F338": "Livstegn fra airbagstyringen manglet.",
    "B7F35F": "Nødanrop var ikke tilgjengelig. Sjekk at bilen ikke viser varsel om nødanrop.",
    "E14602": "Ethernet i bilen: dårlig signalkvalitet.",
    "E14603": "Ethernet i bilen: brudd fordi en styreenhet startet på nytt.",
    "E14618": "Ethernet i bilen: kommunikasjonsfeil.",
    "E14700": "Klokken i styreenheten er ikke synkronisert med resten av bilen.",
    "B7F8C3": "Midtskjermen svarte ikke.",
    "B7F8F9": "Infotainmentsystemet startet seg selv på nytt etter en intern feil.",
    "E1C600": "Ethernet i bilen: forbindelsen var nede.",
    "E1C602": "Ethernet i bilen: dårlig signalkvalitet.",
    "E4D714": "Meldingen «bilens tilstand» mangler.",
    "E4D738": "En melding fra parkeringssperren mangler.",
    "E4D409": "Meldingen om turtall for forakselen var utdatert.",
    "E4D405": "Meldingen om turtall for bakakselen var utdatert.",
    "802803": "Tilhenger, venstre baklys: overbelastning eller kortslutning.",
    "802831": "Tilhengerkontakten: feil på mikrobryter eller ledning.",
    "E554F6": "Signalet om kilometerstand og rekkevidde var ugyldig."
  };
  const BMW_DTC_KIND = [
    { kind: "Drivlinje", text: "Gjelder motor, batteri, lading eller kraftoverføring." },
    { kind: "Understell", text: "Gjelder bremser, styring, hjul eller fjæring." },
    { kind: "Karosseri", text: "Gjelder karosseri, komfort, lys eller sikkerhetsutstyr." },
    { kind: "Kommunikasjon", text: "En styreenhet fikk ikke, eller fikk ugyldig, melding fra en annen. Er den bare lagret, er det ofte et kort avbrudd." }
  ];
  function bmwDtcInfo(code) {
    const k = BMW_DTC_KIND[parseInt(code.slice(0, 2), 16) >> 6] || BMW_DTC_KIND[0];
    return BMW_DTC[code] ? { kind: k.kind, text: BMW_DTC[code], known: true } : { kind: k.kind, text: k.text, known: false };
  }

  /* ---------------------------------------------------------------
   * BEREDSKAPSTESTER (modus 01 PID 01)
   * ------------------------------------------------------------- */
  const MONITORS_SPARK = ["Katalysator", "Oppvarmet katalysator", "Fordampningsanlegg (EVAP)", "Sekundærluft",
    "Klimaanlegg-kjølemiddel", "Lambdasonde", "Lambdasonde-varmer", "EGR / VVT"];
  const MONITORS_DIESEL = ["NMHC-katalysator", "NOx / SCR (AdBlue)", null, "Ladetrykk",
    null, "Eksosgassensor", "Partikkelfilter (DPF)", "EGR / VVT"];

  function decodeStatus(d) {
    const [A, B, C, D] = d;
    const diesel = !!(B & 0x08);
    const monitors = [];
    const common = ["Feiltenning", "Drivstoffsystem", "Komponenter"];
    common.forEach((name, i) => {
      if (B & (1 << i)) monitors.push({ name, complete: !(B & (1 << (i + 4))) });
    });
    const names = diesel ? MONITORS_DIESEL : MONITORS_SPARK;
    names.forEach((name, i) => {
      if (name && (C & (1 << i))) monitors.push({ name, complete: !(D & (1 << i)) });
    });
    return { mil: !!(A & 0x80), dtcCount: A & 0x7F, diesel, monitors };
  }

  /* ---------------------------------------------------------------
   * BMW-STYREENHETER (diagnoseadresser på D-CAN)
   * Gjelder E-serie med D-CAN (ca. 2007+), F-serie og G-serie.
   * Navnene er de vanligste; enkelte adresser brukes ulikt mellom modeller.
   * ------------------------------------------------------------- */
  const BMW_MODULES = {
    0x00: { short: "JBE/ZGM", name: "Karosseri / sentral gateway" },
    0x01: { short: "ACSM", name: "Airbag og kollisjonssikkerhet" },
    0x02: { short: "SZL", name: "Rattstamme (blinklys, vindusvisker)" },
    0x07: { short: "SME", name: "Høyvoltsbatteri (elbil/hybrid)" },
    0x10: { short: "ZGM", name: "Sentral gateway" },
    0x12: { short: "DME/DDE", name: "Motorstyring" },
    0x13: { short: "DME2", name: "Motorstyring 2" },
    0x14: { short: "LIM", name: "Ladekontroll (elbil)" },
    0x17: { short: "EKPS", name: "Drivstoffpumpe" },
    0x18: { short: "EGS", name: "Girkasse" },
    0x29: { short: "DSC", name: "Bremser, ABS og stabilitet" },
    0x30: { short: "EPS", name: "Elektrisk servostyring" },
    0x37: { short: "AMP", name: "Lydforsterker" },
    0x3A: { short: "Lader", name: "Ladeenhet (elbil)" },
    0x40: { short: "CAS/FEM/BDC", name: "Tilgang, nøkkel og karosseri" },
    0x56: { short: "FZD", name: "Takfunksjoner" },
    0x5D: { short: "KAFAS", name: "Kamera / førerassistanse" },
    0x60: { short: "KOMBI", name: "Instrumentpanel" },
    0x61: { short: "TEL", name: "Mobilnett og nettjenester" },
    0x63: { short: "HU", name: "Infotainment / navigasjon" },
    0x64: { short: "PDC", name: "Parkeringssensorer" },
    0x71: { short: "AHM", name: "Tilhenger" },
    0x72: { short: "FRM", name: "Lys (fotromsmodul)" },
    0x78: { short: "IHKA", name: "Klimaanlegg" }
  };

  function moduleInfo(addr) {
    return BMW_MODULES[addr] || { short: "0x" + hex2(addr), name: "Styreenhet 0x" + hex2(addr) };
  }

  /* ---------------------------------------------------------------
   * VIN
   * ------------------------------------------------------------- */
  const WMI = {
    WBA: "BMW", WBS: "BMW M", WBY: "BMW i", WBX: "BMW (SUV)", "5UX": "BMW (USA)",
    "5YM": "BMW M (USA)", "4US": "BMW (USA)", WMW: "MINI"
  };
  function decodeVin(vin) {
    if (!vin || vin.length !== 17) return null;
    const yc = vin[9];
    const codes = "ABCDEFGHJKLMNPRSTVWXY123456789";
    let year = null;
    const i = codes.indexOf(yc);
    if (i >= 0) {
      year = 2010 + i;
      if (year > new Date().getFullYear() + 1) year -= 30;
    }
    return { maker: WMI[vin.slice(0, 3)] || "Ukjent produsent", year, serial: vin.slice(10) };
  }

  /* ---------------------------------------------------------------
   * TOLKING AV ADAPTERSVAR (ELM327 med ATH1 og ATS1)
   * Returnerer { error, ecus: [{ id, msgs: [[byte, ...], ...] }] }
   *   - CAN: hver melding er satt sammen fra ISO-TP-rammer.
   *   - K-linje / J1850: hver linje er en melding (uten header og sjekksum).
   * ------------------------------------------------------------- */
  const ERRORS = ["NO DATA", "CAN ERROR", "UNABLE TO CONNECT", "BUS ERROR", "BUS BUSY", "STOPPED",
    "BUFFER FULL", "DATA ERROR", "FB ERROR", "LV RESET", "ACT ALERT", "ERR"];

  function hex2(n) { return n.toString(16).toUpperCase().padStart(2, "0"); }

  function parseResponse(text, opts) {
    const o = opts || {};
    const lines = String(text).split(/[\r\n]+/).map(l => l.trim()).filter(Boolean);
    const ecus = new Map();
    const pending = new Map();
    let error = null;

    const ecu = (id) => {
      if (!ecus.has(id)) ecus.set(id, { id, msgs: [] });
      return ecus.get(id);
    };

    for (const line of lines) {
      const up = line.toUpperCase();
      if (up.startsWith("SEARCHING") || up.startsWith("BUS INIT")) continue;
      if (up === "?" || ERRORS.some(e => up.includes(e))) { error = error || up; continue; }
      const tokens = up.split(/\s+/);
      if (!tokens.every(t => /^[0-9A-F]+$/.test(t))) continue;

      if (o.can) {
        let id, data;
        if (tokens[0].length === 3) { id = tokens[0]; data = tokens.slice(1); }
        else if (o.can29 && tokens.length > 4) { id = tokens.slice(0, 4).join(""); data = tokens.slice(4); }
        else continue;
        data = data.map(t => parseInt(t, 16));
        // BMW utvidet adressering: første byte er mottakeradressen (F1 = oss)
        if (o.extended && data[0] === 0xF1 && (data[1] >> 4) <= 3) data = data.slice(1);
        if (!data.length) continue;
        const type = data[0] >> 4;
        if (type === 0) {
          const len = data[0] & 0x0F;
          ecu(id).msgs.push(data.slice(1, 1 + len));
        } else if (type === 1) {
          const len = ((data[0] & 0x0F) << 8) | data[1];
          pending.set(id, { len, bytes: data.slice(2), next: 1 });
        } else if (type === 2) {
          const p = pending.get(id);
          if (!p || p.broken) continue;
          // Mangler en del midt i svaret, ville alt etter den blitt forskjøvet: behandle det som avkuttet
          if ((data[0] & 0x0F) !== p.next) { p.broken = true; continue; }
          p.next = (p.next + 1) & 0x0F;
          p.bytes.push(...data.slice(1));
          if (p.bytes.length >= p.len) { ecu(id).msgs.push(p.bytes.slice(0, p.len)); pending.delete(id); }
        }
      } else {
        if (tokens.length < 5) continue;
        const id = tokens.slice(0, 3).join("");
        ecu(id).msgs.push(tokens.slice(3, -1).map(t => parseInt(t, 16)));
      }
    }
    // Ufullstendige flerrammemeldinger tas med som de er
    const incomplete = pending.size > 0;
    pending.forEach((p, id) => ecu(id).msgs.push(p.bytes));

    const list = [...ecus.values()].sort((a, b) => a.id.localeCompare(b.id));
    if (list.length) error = null;
    return { error, ecus: list, incomplete };
  }


  /* ---------------------------------------------------------------
   * HØYVOLTSBATTERI (BMW SME, adresse 0x07) – UDS 0x22 ReadDataByIdentifier
   * Tolkning fra åpen kildekode (OVMS, BMW i3/Mini SE). For G-serie (i4/iX)
   * er de samme identifikatorene forventet, men ikke offisielt bekreftet:
   * hver verdi sjekkes mot et rimelig område før den vises.
   * ------------------------------------------------------------- */
  const SME_ADDR = 0x07;
  // Eieren har bedt om å kunne slette feilkoder (UDS 0x14) i alle styreenheter på D-CAN (adresse 0x00–0x7F).
  // Sletting skjer bare når brukeren trykker to ganger på en sletteknapp.
  const canClearModule = (addr) => Number.isInteger(addr) && addr >= 0x00 && addr <= 0x7F;

  /* ---------------------------------------------------------------
   * KODING (backup → lær fra før/etter → skriv)
   * ------------------------------------------------------------- */
  // Bare komfort-styreenheter. Aldri motor, girkasse, bremser, styring, airbag eller CAS (nøkkel/start).
  const CODING_WRITE_ADDRS = [0x00, 0x60, 0x63, 0x72, 0x78];   // JBE, KOMBI, HU, FRM, IHKA
  const canWriteCoding = (addr) => CODING_WRITE_ADDRS.includes(addr);
  // Lesekommandoer for backup: identifikasjon + kodeblokker (KWP2000 readDataByLocalIdentifier)
  const CODING_READ_REQS = ["1A80", "2101", "2102", "2103", "2104"];
  // Skrivekommando som hører til en lesekommando (standardpar i KWP2000/UDS)
  function codingWriteReq(readReq) {
    if (/^21[0-9A-F]{2}$/i.test(readReq)) return "3B" + readReq.slice(2).toUpperCase();
    if (/^22[0-9A-F]{4}$/i.test(readReq)) return "2E" + readReq.slice(2).toUpperCase();
    return null;
  }
  const sameBytes = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);

  // Sammenlign to backuper: hvilke blokker og byte er endret?
  // backup = { modules: { addr: { ident: [..], blocks: { "2101": [..] } } } }
  function diffBackups(before, after) {
    const out = [];
    Object.keys(after.modules || {}).forEach(k => {
      const a = (before.modules || {})[k], b = after.modules[k];
      if (!a) return;
      const changes = [];
      Object.keys(b.blocks || {}).forEach(req => {
        const x = (a.blocks || {})[req], y = b.blocks[req];
        if (!x || sameBytes(x, y)) return;
        const bytes = [];
        for (let i = 0; i < Math.max(x.length, y.length); i++) if (x[i] !== y[i]) bytes.push({ i, old: x[i], new: y[i] });
        changes.push({ read: req, before: x, after: y, bytes, sameLength: x.length === y.length });
      });
      if (changes.length) out.push({ addr: +k, sameIdent: sameBytes(a.ident, b.ident) || (!a.ident && !b.ident), ident: b.ident || null, changes });
    });
    return out;
  }
  const u16at = (d, i) => d[i] * 256 + d[i + 1];
  const s16at = (d, i) => { const v = u16at(d, i); return v >= 0x8000 ? v - 0x10000 : v; };
  const u32at = (d, i) => ((d[i] * 16777216) + (d[i + 1] << 16) + (d[i + 2] << 8) + d[i + 3]);
  const s32at = (d, i) => { const v = u32at(d, i); return v >= 0x80000000 ? v - 0x100000000 : v; };
  const inRange = (v, lo, hi) => (typeof v === "number" && isFinite(v) && v >= lo && v <= hi) ? v : null;

  const BATTERY_DIDS = {
    0x6335: { name: "Restkapasitet (SoH)", min: 4, f: d => ({ soh: inRange(u32at(d, 0), 30, 110) }) },
    0xDDBC: { name: "Ladenivå (SoC)", min: 2, f: d => d.every(b => b === 0) ? {} : ({   // i4 svarer bare nuller her
      soc: inRange(u16at(d, 0) / 10, 0, 100),
      socMax: d.length >= 4 ? inRange(u16at(d, 2) / 10, 0, 100) : null,
      socMin: d.length >= 6 ? inRange(u16at(d, 4) / 10, 0, 100) : null }) },
    0xDD68: { name: "Batterispenning", min: 2, f: d => ({ packV: inRange(u16at(d, 0) / 100, 100, 1000) }) },
    0xDD69: { name: "Batteristrøm", min: 4, f: d => ({ current: inRange(-s32at(d, 0) / 100, -1500, 1500) }) },
    0xDDC0: { name: "Temperaturer", min: 6, f: d => ({
      tMin: inRange(s16at(d, 0) / 100, -40, 90), tMax: inRange(s16at(d, 2) / 100, -40, 90), tAvg: inRange(s16at(d, 4) / 100, -40, 90) }) },
    0xDDBF: { name: "Cellespenning min/maks", min: 4, f: d => ({
      cellMin: inRange(u16at(d, 0) / 1000, 2, 4.6), cellMax: inRange(u16at(d, 2) / 1000, 2, 4.6) }) },
    0xDFA0: { name: "Celletilstand", min: 18, f: d => ({
      capMin: inRange(u16at(d, 0) / 100, 1, 1000), capMax: inRange(u16at(d, 2) / 100, 1, 1000), capAvg: inRange(u16at(d, 4) / 100, 1, 1000),
      cellMin2: inRange(u16at(d, 6) / 10000, 2, 4.6), cellMax2: inRange(u16at(d, 8) / 10000, 2, 4.6), cellAvg: inRange(u16at(d, 10) / 10000, 2, 4.6),
      ctMin: inRange(s16at(d, 12) / 100, -40, 90), ctMax: inRange(s16at(d, 14) / 100, -40, 90) }) },
    // Femte generasjon (i4, iX, iX3, iX1, i7). Tolkning fra åpen kildekode (Battery-Emulator, BMW-IX-BATTERY).
    0xE545: { name: "Gen5: Restkapasitet (SoH)", min: 8, f: d => ({
      sohMin: inRange(u16at(d, 2) / 100, 30, 110), soh: inRange(u16at(d, 4) / 100, 30, 110), sohMax: inRange(u16at(d, 6) / 100, 30, 110) }) },
    0xE5CE: { name: "Gen5: Ladenivå (SoC)", min: 6, f: d => ({ soc: inRange(u16at(d, 0) / 100, 0.01, 100) }) },
    0xE5C7: { name: "Gen5: Energi nå / maks", min: 4, f: d => ({
      energyNow: inRange(u16at(d, 0) / 100 - 50, 0, 150), energyMax: inRange(u16at(d, 2) / 100 - 50, 5, 150) }) },
    0xE553: { name: "Gen5: Cellespenning min/maks", min: 4, f: d => ({
      cellMin: inRange(u16at(d, 0) / 1000, 2, 4.6), cellMax: inRange(u16at(d, 2) / 1000, 2, 4.6) }) },
    0xE54D: { name: "Gen5: Batterispenning", min: 2, f: d => ({ packV: inRange(u16at(d, 0) / 100, 100, 600) }) },
    0xE561: { name: "Gen5: Batteristrøm", min: 4, f: d => ({ current: inRange(s32at(d, 0) / 100, -1500, 1500) }) },
    0xE554: { name: "Gen5: Spenning per celle", min: 20, f: d => ({ cells: cellList(d) }) }
  };
  // Cellespenninger i mV, to byte per celle. Tomme plasser på slutten tas bort; ugyldige midt i blir null.
  function cellList(d) {
    const c = [];
    for (let i = 0; i + 1 < d.length; i += 2) { const v = inRange(u16at(d, i) / 1000, 2, 4.6); c.push(v); }
    while (c.length && c[c.length - 1] === null) c.pop();
    return c.length >= 10 ? c : null;
  }

  // Samler alle verdier fra rådata { did: { bytes } } til ett objekt
  function decodeBattery(raw) {
    const v = {};
    Object.keys(BATTERY_DIDS).map(Number).forEach(did => {
      const r = raw[did];
      const def = BATTERY_DIDS[did];
      if (!r || !r.bytes || r.bytes.length < def.min) return;
      try { Object.entries(def.f(r.bytes)).forEach(([k, x]) => { if (x !== null) v[k] = x; }); } catch (e) { /* ugyldig */ }
    });
    // Cellespenning: bruk DDBF, ellers DFA0
    if (v.cellMin == null && v.cellMin2 != null) v.cellMin = v.cellMin2;
    if (v.cellMax == null && v.cellMax2 != null) v.cellMax = v.cellMax2;
    if (v.cellMin != null && v.cellMax != null && v.cellMax >= v.cellMin) v.spreadMv = Math.round((v.cellMax - v.cellMin) * 1000);
    if (v.tMin == null && v.ctMin != null) { v.tMin = v.ctMin; v.tMax = v.ctMax; }
    if (v.energyNow != null && v.energyMax) v.socUsable = Math.min(100, v.energyNow / v.energyMax * 100); // som i bilens display
    if (v.cells) {
      const ok = v.cells.filter(x => x !== null);
      v.cellMean = ok.reduce((a, b) => a + b, 0) / ok.length;
      v.cellLow = v.cells.indexOf(Math.min(...ok)); v.cellHigh = v.cells.indexOf(Math.max(...ok));
      if (v.cellMin == null) { v.cellMin = Math.min(...ok); v.cellMax = Math.max(...ok); v.spreadMv = Math.round((v.cellMax - v.cellMin) * 1000); }
    }
    if (v.packV != null && v.current != null) v.powerKw = v.packV * v.current / 1000;
    return v;
  }

  // Vurdering i klartekst. level: good | warn | crit | unknown
  function assessBattery(v, netKwh) {
    const items = [];
    if (v.soh != null) {
      const lvl = v.soh >= 90 ? "good" : v.soh >= 80 ? "warn" : "crit";
      const word = v.soh >= 95 ? "Utmerket" : v.soh >= 90 ? "God" : v.soh >= 80 ? "Normal slitasje" : v.soh >= 70 ? "Svekket" : "Bør sjekkes";
      items.push({ key: "Kapasitet", level: lvl, text: `${word}: ${v.soh % 1 ? fmt1(v.soh) : v.soh} % av opprinnelig kapasitet` +
        (netKwh ? ` (ca. ${(netKwh * v.soh / 100).toFixed(1).replace(".", ",")} kWh brukbart).` : ".") });
    } else items.push({ key: "Kapasitet", level: "unknown", text: "Bilen oppga ikke restkapasitet (SoH)." });

    if (v.spreadMv != null) {
      const lvl = v.spreadMv <= 30 ? "good" : v.spreadMv <= 60 ? "warn" : "crit";
      const text = v.spreadMv <= 30 ? "Cellene er godt balansert" : v.spreadMv <= 60 ? "Noe ubalanse mellom cellene" : "Stor forskjell mellom cellene";
      items.push({ key: "Cellebalanse", level: lvl, text: `${text} (${v.spreadMv} mV forskjell).` +
        (lvl !== "good" ? " Mål på nytt etter at bilen har stått i ro i minst 30 minutter." : "") });
    } else items.push({ key: "Cellebalanse", level: "unknown", text: "Fikk ikke lest cellespenninger." });

    if (v.tMin != null && v.tMax != null) {
      const d = v.tMax - v.tMin;
      const lvl = v.tMax > 55 || d > 10 ? "crit" : v.tMax > 45 || d > 6 ? "warn" : "good";
      items.push({ key: "Temperatur", level: lvl, text: lvl === "good" ? `Jevn temperatur (${fmt1(v.tMin)}–${fmt1(v.tMax)} °C).`
        : `Temperatur ${fmt1(v.tMin)}–${fmt1(v.tMax)} °C. ${v.tMax > 45 ? "Høy temperatur." : "Ujevn temperatur i batteriet."}` });
    } else items.push({ key: "Temperatur", level: "unknown", text: "Fikk ikke lest batteritemperatur." });

    const known = items.filter(i => i.level !== "unknown");
    const overall = !known.length ? "unknown" : known.some(i => i.level === "crit") ? "crit" : known.some(i => i.level === "warn") ? "warn" : "good";
    return { overall, items };
  }
  function fmt1(x) { return x.toFixed(1).replace(".", ","); }

  window.OBD = {
    PIDS, PID_GROUPS, formatPid, decodeDtc, udsStatusText, bmwDtcInfo, decodeStatus,
    BMW_MODULES, moduleInfo, decodeVin, parseResponse, hex2, FUEL_TYPES,
    SME_ADDR, BATTERY_DIDS, decodeBattery, assessBattery, canClearModule,
    CODING_WRITE_ADDRS, canWriteCoding, CODING_READ_REQS, codingWriteReq, diffBackups, sameBytes
  };
})();
