/*
 * DATAKILDER
 * ----------
 * Appen snakker aldri direkte med bilen. Den snakker med en "datakilde".
 * Begge datakildene (SimulatedSource og ObdSource) har de samme funksjonene:
 *
 *   connect() / disconnect()
 *   onStatus(cb)              cb({ state: "av"|"kobler"|"tilkoblet"|"feil", text })
 *   getSupportedPids()        -> number[]      PID-er bilen støtter (modus 01)
 *   readPids(pids)            -> { pid: verdi }
 *   readVoltage()             -> volt (målt av adapteren) eller null
 *   readStatus()              -> { mil, dtcCount, diesel, monitors[] }
 *   readDTCs()                -> { stored[], pending[], permanent[] }
 *   clearDTCs()               (modus 04, kun når brukeren ber om det)
 *   readFreezeFrame()         -> { dtc, values: { pid: verdi } } eller null
 *   readVehicleInfo()         -> { vin, ecuNames[], calIds[], protocol, adapter }
 *   canScanModules()          -> true/false
 *   scanModules(adresser, onProgress, isCancelled) -> [{ addr, dtcs: [{code, status}] , error }]
 *   readBmwData(adresse, dids, onProgress) -> { responded, dids: { did: { bytes } | { error } }, dtcs }
 *   readCoding(adresser, onProgress)        -> { modules: { addr: { ident, blocks: { "2101": [..] } } } }
 *   writeCoding(addr, ident, blocks, onProgress) -> { changed, log[] }
 *        blocks = [{ read: "2101", from: [..] | null, to: [..] }]
 *
 * SIKKERHET: les toppen av js/obd.js. Skriving bare via writeCoding(), med mange sperrer.
 */
(function () {
  "use strict";
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const { PIDS, decodeStatus, decodeDtc, hex2, parseResponse } = window.OBD;

  /* =================================================================
   * SIMULATOR
   * ================================================================= */
  class SimulatedSource {
    constructor() {
      this.kind = "sim";
      this.name = "Simulator";
      this.statusListeners = [];
      this.timer = null;
      this.ambient = 8; // utetemperatur i °C (norsk vinter)
      this.scenario = "idle"; // idle | city | highway
      this.faults = new Set(["P0171"]); // starter med én lagret feil for testing
      this.pendingFaults = new Set(["P0128"]);
      this.permanent = new Set(["P0171"]);
      this.state = { rpm: 0, coolant: this.ambient, voltage: 12.6, speed: 0, load: 0, engineOn: false, runtime: 0, fuel: 63, odo: 84213.4 };
      this._t = 0;
      this._cityTarget = 1500;
      this._cityTimer = 0;
      this._startBoost = 0;
      this._sinceClear = 0;
    }

    onStatus(cb) { this.statusListeners.push(cb); }
    _status(state, text) { this.statusListeners.forEach(cb => cb({ state, text })); }

    connect() {
      if (!this.timer) this.timer = setInterval(() => this._tick(0.2), 200);
      this._status("tilkoblet", "Simulator");
      return Promise.resolve();
    }
    disconnect() {
      clearInterval(this.timer);
      this.timer = null;
      this._status("av", "Frakoblet");
    }

    /* --- Kun for simulator --- */
    setEngine(on) {
      if (on && !this.state.engineOn) { this._startBoost = 2; this.state.runtime = 0; }
      this.state.engineOn = on;
    }
    setScenario(s) { this.scenario = s; }
    injectFault(code) { this.faults.add(code); if (code.startsWith("P0")) this.permanent.add(code); }

    _delay(v, ms) { return new Promise(res => setTimeout(() => res(v), ms)); }

    getSupportedPids() {
      return Promise.resolve([0x04, 0x05, 0x06, 0x07, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x1F, 0x21, 0x2F, 0x31,
        0x33, 0x42, 0x46, 0x49, 0x51, 0x5C, 0xA6]);
    }

    _value(pid) {
      const s = this.state, f = this.faults, on = s.engineOn;
      const n = (a) => (Math.random() - 0.5) * 2 * a;
      switch (pid) {
        case 0x04: return on ? s.load : 0;
        case 0x05: return s.coolant;
        case 0x06: return on ? (f.has("P0171") ? 6 : 0) + n(2) : 0;
        case 0x07: return f.has("P0171") ? 14.8 : f.has("P0172") ? -12.5 : 1.6;
        case 0x0B: return on ? 30 + s.load * 0.7 : 101;
        case 0x0C: return s.rpm;
        case 0x0D: return s.speed;
        case 0x0E: return on ? 8 + s.rpm / 400 + n(1) : 0;
        case 0x0F: return this.ambient + (on ? 14 : 0);
        case 0x10: return on ? s.rpm * s.load / 2600 : 0;
        case 0x11: return on ? 12 + s.load * 0.5 : 0;
        case 0x1F: return Math.round(s.runtime);
        case 0x21: return f.size ? 152 : 0;
        case 0x2F: return s.fuel;
        case 0x31: return Math.round(this._sinceClear / 60) + 412;
        case 0x33: return 101;
        case 0x42: return s.voltage;
        case 0x46: return this.ambient;
        case 0x49: return on ? Math.min(100, s.load * 0.6) : 0;
        case 0x51: return "Bensin";
        case 0x5C: return Math.max(this.ambient, s.coolant - 6);
        case 0xA6: return s.odo;
        default: return null;
      }
    }

    readPids(pids) {
      const out = {};
      pids.forEach(p => { out[p] = this._value(p); });
      return Promise.resolve(out);
    }
    readVoltage() { return Promise.resolve(this.state.voltage); }

    readStatus() {
      // B: gnisttenning, alle tre felles tester tilgjengelig; C/D: tester tilgjengelig/ikke ferdig
      const A = (this.faults.size ? 0x80 : 0) | Math.min(this.faults.size, 0x7F);
      const notDone = this._sinceClear < 60 ? 0x25 : 0x00;
      return this._delay(decodeStatus([A, 0x07, 0x65, notDone]), 300);
    }

    readDTCs() {
      return this._delay({ stored: [...this.faults], pending: [...this.pendingFaults], permanent: [...this.permanent] }, 1200);
    }
    clearDTCs() {
      return this._delay(null, 900).then(() => {
        this.faults.clear(); this.pendingFaults.clear(); this._sinceClear = 0;
      });
    }

    readFreezeFrame() {
      const first = [...this.faults][0];
      if (!first) return this._delay(null, 600);
      return this._delay({
        dtc: first,
        values: { 0x04: 34, 0x05: 87, 0x06: 7.8, 0x07: 14.8, 0x0B: 46, 0x0C: 1840, 0x0D: 62, 0x0F: 21, 0x10: 9.4, 0x11: 19 }
      }, 900);
    }

    readVehicleInfo() {
      return this._delay({
        vin: "WBA1S510705A12345",
        ecuNames: ["ECM-EngineControl"],
        calIds: ["8635749 SIM"],
        protocol: "CAN 11-bit 500 kbit/s (simulert)",
        adapter: "Simulator"
      }, 900);
    }

    canScanModules() { return true; }

    async clearBmwDtcs(addr) {
      if (!window.OBD.canClearModule(addr)) throw new Error("Ugyldig styreenhet.");
      await sleep(700);
      // Aktive feil (status bit 0) kommer tilbake med en gang, som i en ekte bil
      const left = (this.simModules && this.simModules[addr] || []).filter(d => d.status & 0x01);
      if (this.simModules) this.simModules[addr] = left;
      return { dtcs: left };
    }

    /* ----- Simulert koding (så alle tre stegene kan prøves uten bil) ----- */
    _simCodingInit() {
      if (this.simCoding) return;
      const mk = (seed, n) => { const b = []; let x = seed; for (let i = 0; i < n - 1; i++) { x = (x * 73 + 41) & 0xFF; b.push(x); } b.push(b.reduce((a, v) => a ^ v, 0)); return b; };
      this.simCoding = {
        0x00: { ident: [0x0A, 0x31, 0x52, 0x04], blocks: { "2101": mk(3, 24), "2102": mk(9, 16) } },
        0x60: { ident: [0x0B, 0x60, 0x17, 0x02], blocks: { "2101": mk(5, 32), "2102": mk(11, 24) } },
        0x72: { ident: [0x0C, 0x72, 0x33, 0x01], blocks: { "2101": mk(7, 32), "2102": mk(13, 32), "2103": mk(17, 16) } }
      };
    }
    _simFix(block) { block[block.length - 1] = block.slice(0, -1).reduce((a, v) => a ^ v, 0); }

    // Bare i simulatoren: later som om BimmerCode endret én koding (snur én bit + kontrollsum)
    simulateExternalCoding(optionId, module) {
      this._simCodingInit();
      const addr = /KOMBI/.test(module) ? 0x60 : /FRM/.test(module) ? 0x72 : 0x00;
      const m = this.simCoding[addr], reqs = Object.keys(m.blocks);
      let h = 0; for (const c of optionId) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      const blk = m.blocks[reqs[h % reqs.length]];
      blk[h % (blk.length - 1)] ^= 1 << (h % 8);
      this._simFix(blk);
      return addr;
    }

    async readCoding(addrs, onProgress) {
      this._simCodingInit();
      const out = { modules: {} };
      for (let i = 0; i < addrs.length; i++) {
        onProgress && onProgress(i + 1, addrs.length, addrs[i]);
        await sleep(350);
        const m = this.simCoding[addrs[i]];
        if (m) out.modules[addrs[i]] = { ident: m.ident.slice(), blocks: Object.fromEntries(Object.entries(m.blocks).map(([k, v]) => [k, v.slice()])) };
      }
      return out;
    }

    async writeCoding(addr, ident, blocks, onProgress) {
      const { canWriteCoding, sameBytes } = window.OBD;
      if (!canWriteCoding(addr)) throw new Error("Blokkert: appen koder ikke denne styreenheten.");
      this._simCodingInit();
      if (this.state.engineOn) throw new Error("Motoren går. Slå av motoren (tenning på) før koding.");
      const m = this.simCoding[addr];
      if (!m) throw new Error("Styreenheten svarte ikke.");
      if (ident && !sameBytes(ident, m.ident)) throw new Error("Styreenheten har en annen programvare enn i backupen. Ingenting er skrevet.");
      const log = [], plan = [];
      for (const b of blocks) {
        const cur = m.blocks[b.read];
        if (!cur) throw new Error("Fant ikke blokken " + b.read + ". Ingenting er skrevet.");
        if (sameBytes(cur, b.to)) { log.push(b.read + ": er allerede riktig"); continue; }
        if (b.from && !sameBytes(cur, b.from)) throw new Error("Kodingen i bilen er ikke slik appen forventet (endret siden backupen?). Ingenting er skrevet.");
        plan.push(b);
      }
      for (let i = 0; i < plan.length; i++) {
        onProgress && onProgress(i + 1, plan.length);
        await sleep(600);
        m.blocks[plan[i].read] = plan[i].to.slice();
        log.push(plan[i].read + ": skrevet og kontrollest");
      }
      return { changed: plan.length, log };
    }

    // Simulert høyvoltsbatteri (omtrent som en i4 M50)
    async readBmwData(addr, dids, onProgress) {
      const be = (n, len) => { const out = []; for (let i = len - 1; i >= 0; i--) out.push((n >>> (8 * i)) & 0xFF); return out; };
      const s16 = (n) => be(n < 0 ? n + 0x10000 : n, 2);
      const t = 22 + (this.state.engineOn ? 4 : 0);
      const amps = this.state.engineOn ? -(this.state.load * 1.6) : 0.4;
      const data = {
        0x6335: be(93, 4),
        0xDDBC: [...be(728, 2), ...be(1000, 2), ...be(0, 2)],
        0xDD68: be(39124, 2),
        0xDD69: be((Math.round(-amps * 100)) >>> 0, 4),
        0xDDC0: [...s16(Math.round((t - 1.5) * 100)), ...s16(Math.round((t + 1.8) * 100)), ...s16(t * 100)],
        0xDDBF: [...be(4061, 2), ...be(4078, 2)],
        0xDFA0: [...be(6420, 2), ...be(6512, 2), ...be(6470, 2), ...be(40610, 2), ...be(40780, 2), ...be(40700, 2),
          ...s16((t - 1.5) * 100), ...s16((t + 1.8) * 100), ...s16(t * 100)],
        0xE554: Array.from({ length: 108 }, (_, i) => be(4070 + Math.round(4 * Math.sin(i * 1.7) + 3 * Math.sin(i * 0.37)) - (i === 62 ? 3 : 0), 2)).flat()
      };
      const out = { responded: addr === 0x07, dids: {}, dtcs: [] };
      for (let i = 0; i < dids.length; i++) {
        onProgress && onProgress(i + 1, dids.length + 1, dids[i]);
        await sleep(150);
        out.dids[dids[i]] = addr === 0x07 && data[dids[i]] ? { bytes: data[dids[i]] } : { error: "Ingen svar" };
      }
      return out;
    }

    async scanModules(addrs, onProgress, isCancelled) {
      if (!this.simModules) this.simModules = {
        0x00: [], 0x01: [{ code: "930C34", status: 0x08 }], 0x12: [{ code: "1F2B01", status: 0x08 }],
        0x18: [], 0x29: [{ code: "5E2C30", status: 0x08 }], 0x30: [], 0x40: [], 0x60: [{ code: "801C20", status: 0x01 }],
        0x63: [], 0x72: [], 0x78: []
      };
      const present = this.simModules;
      const out = [];
      for (let i = 0; i < addrs.length; i++) {
        if (isCancelled && isCancelled()) break;
        const a = addrs[i];
        onProgress && onProgress(i + 1, addrs.length, a);
        await sleep(110);
        if (present[a]) out.push({ addr: a, dtcs: present[a] });
      }
      return out;
    }

    _tick(dt) {
      const s = this.state;
      const f = this.faults;
      this._t += dt;
      const noise = (amp) => (Math.random() - 0.5) * 2 * amp;
      const approach = (cur, target, rate) => cur + (target - cur) * Math.min(1, rate * dt);

      if (!s.engineOn) {
        s.rpm = approach(s.rpm, 0, 6);
        s.speed = approach(s.speed, 0, 1.5);
        s.load = 0;
        s.voltage = approach(s.voltage, f.has("P0562") ? 11.9 : 12.55, 2) + noise(0.01);
        s.coolant = approach(s.coolant, this.ambient, 0.01);
      } else {
        s.runtime += dt;
        this._sinceClear += dt;
        let targetRpm, targetSpeed;
        if (this.scenario === "idle") {
          targetRpm = 780; targetSpeed = 0;
        } else if (this.scenario === "city") {
          this._cityTimer -= dt;
          if (this._cityTimer <= 0) {
            this._cityTarget = 900 + Math.random() * 2300;
            this._cityTimer = 2 + Math.random() * 3;
          }
          targetRpm = this._cityTarget;
          targetSpeed = Math.max(0, (targetRpm - 900) / 2300 * 60);
        } else {
          targetRpm = 2350 + Math.sin(this._t / 6) * 250;
          targetSpeed = 110 + Math.sin(this._t / 6) * 10;
        }
        if (this._startBoost > 0) { targetRpm = 1250; this._startBoost -= dt; }
        if (s.coolant < 40 && this.scenario === "idle") targetRpm += 250; // kaldtomgang

        s.rpm = Math.max(0, approach(s.rpm, targetRpm, 2.5) + noise(f.has("P0300") ? 140 : 12));
        s.speed = approach(s.speed, targetSpeed, 0.6);
        s.load = Math.min(100, Math.max(12, 18 + (s.rpm - 780) / 45 + noise(2)));
        s.odo += s.speed * dt / 3600;
        s.fuel = Math.max(0, s.fuel - s.load * dt / 200000);

        let targetTemp = 90;
        if (f.has("P0128")) targetTemp = 68;                   // termostat henger åpen
        if (f.has("P0480") && this.scenario !== "highway") targetTemp = 112; // vifte virker ikke
        const rate = s.coolant < targetTemp ? 0.035 : 0.02;
        s.coolant = approach(s.coolant, targetTemp, rate) + noise(0.05);

        let targetV = 14.3 - s.load / 400;
        if (f.has("P0562")) targetV = 12.1;
        if (f.has("P0563")) targetV = 15.6;
        s.voltage = approach(s.voltage, targetV, 1.5) + noise(0.03);

        // Permanente koder forsvinner etter en stund med feilfri kjøring
        if (this._sinceClear > 60) [...this.permanent].forEach(c => { if (!f.has(c)) this.permanent.delete(c); });
      }
    }
  }

  /* =================================================================
   * OBD2-ADAPTER VIA WEB BLUETOOTH (OBDLink CX og andre ELM327 BLE)
   * ================================================================= */

  // Kjente BLE-tjenester for OBD-adaptere (OBDLink CX bruker FFF0)
  const BLE_SERVICES = [
    "0000fff0-0000-1000-8000-00805f9b34fb",
    "0000ffe0-0000-1000-8000-00805f9b34fb",
    "000018f0-0000-1000-8000-00805f9b34fb",
    "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
    "49535343-fe7d-4ae5-8fa9-9fafd205e455"
  ];

  const PROTOCOLS = {
    1: "SAE J1850 PWM", 2: "SAE J1850 VPW", 3: "ISO 9141-2 (K-linje)",
    4: "ISO 14230 KWP2000 (K-linje, 5 baud)", 5: "ISO 14230 KWP2000 (K-linje, rask)",
    6: "CAN 11-bit 500 kbit/s", 7: "CAN 29-bit 500 kbit/s", 8: "CAN 11-bit 250 kbit/s", 9: "CAN 29-bit 250 kbit/s"
  };

  class ObdSource {
    constructor() {
      this.kind = "obd";
      this.name = "OBD2-adapter";
      this.statusListeners = [];
      this.device = null;
      this.rx = null; this.tx = null;
      this._queue = Promise.resolve();
      this._buf = "";
      this._resolve = null;
      this._discard = false;
      this.protocol = 0;
      this.adapter = "";
      this.supported = [];
      this._onNotify = this._onNotify.bind(this);
    }

    onStatus(cb) { this.statusListeners.push(cb); }
    _status(state, text) { this.statusListeners.forEach(cb => cb({ state, text })); }

    get isCan() { return this.protocol >= 6; }
    get _parseOpts() { return { can: this.isCan, can29: this.protocol === 7 || this.protocol === 9 }; }

    async connect() {
      if (!navigator.bluetooth) {
        throw new Error("Denne nettleseren har ikke Bluetooth-støtte. På iPhone: bruk Bluefy. På PC og Android: bruk Chrome eller Edge.");
      }
      this._status("kobler", "Velg adapter…");
      let device;
      try {
        device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SERVICES });
      } catch (e) {
        this._status("av", "Ikke tilkoblet");
        throw new Error("Ingen adapter ble valgt.");
      }
      this.device = device;
      this.limited = false;
      this._connecting = true;
      this._closed = false;
      if (!device._bmwListener) {
        device._bmwListener = true;
        device.addEventListener("gattserverdisconnected", () => {
          if (this.device !== device) return;
          this.rx = this.tx = null;
          this._abortPending("Adapteren ble koblet fra.");
          if (!this._connecting && !this._closed) this._status("av", "Adapteren ble koblet fra");
        });
      }

      let step = "Bluetooth";
      try {
        await this._openLink(device);

        step = "oppstart av adapter";
        this._status("kobler", "Starter adapteren…");
        // Ikke ATZ: full omstart kan bryte Bluetooth-forbindelsen. ATD setter standardoppsett.
        for (const c of ["ATD", "ATE0", "ATL0", "ATS1", "ATH1", "ATAT1", "ATSP0"]) await this._cmd(c);
        this.adapter = (await this._cmd("ATI")).trim();
        const sti = (await this._cmd("STI").catch(() => "?")).trim();
        if (sti && !sti.includes("?")) this.adapter = sti;

        step = "kontakt med bilen";
        this._status("kobler", "Søker etter bilens protokoll…");
        const r = await this._cmd("0100", 30000);
        const dp = (await this._cmd("ATDPN")).trim().toUpperCase().replace(/^A/, "");
        this.protocol = parseInt(dp, 16) || 0;
        if (this.protocol > 9) this.protocol = 6; // brukerdefinert CAN – behandles som 11-bit
        const first = parseResponse(r, this._parseOpts);
        if (first.ecus.length) {
          this.supported = await this._readSupported(first);
        } else {
          // Elbiler svarer ikke alltid på standard OBD2. Behold forbindelsen, og bruk CAN 11-bit
          // så skanning av styreenheter og batteritest kan prøves. Koding er sperret i app.js.
          this.limited = true;
          this.supported = [];
          await this._cmd("ATSP6");
          this.protocol = 6;
        }
        if (!device.gatt.connected) throw new Error("Adapteren ble koblet fra.");
        this._connecting = false;
        this._status("tilkoblet", (device.name || "Adapter") + " · " +
          (this.limited ? "bilen svarte ikke på standard OBD2" : (PROTOCOLS[this.protocol] || "OBD2")));
      } catch (e) {
        this.disconnect();
        const err = new Error("Stoppet ved " + step + ": " + ((e && e.message) || e));
        this._status("feil", err.message);
        throw err;
      } finally {
        this._connecting = false;
      }
    }

    // Åpne Bluetooth og vent til adapteren svarer. iPhone kan bryte forbindelsen mens
    // paringen pågår, så hele oppkoblingen prøves inntil tre ganger.
    async _openLink(device) {
      let lastErr;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          this._status("kobler", "Kobler til " + (device.name || "adapter") + (attempt > 1 ? " (forsøk " + attempt + ")" : "") + "…");
          const server = await device.gatt.connect();
          await this._findCharacteristics(server);
          this.rx.addEventListener("characteristicvaluechanged", this._onNotify);
          await this._waitForAdapter(device);
          return;
        } catch (e) {
          lastErr = e;
          this.rx = this.tx = null;
          if (device.gatt.connected) break;   // forbindelsen står, men adapteren er stum – nytt forsøk hjelper ikke
          if (attempt < 3) await sleep(1500);
        }
      }
      throw lastErr;
    }

    // Send ATI til adapteren svarer. Gir tid til å godta paring / taste PIN.
    async _waitForAdapter(device) {
      const end = Date.now() + 45000;
      let lastErr = null, notifying = false;
      this._status("kobler", "Venter på adapteren. Godta paring hvis iPhonen spør (PIN 123456)…");
      while (Date.now() < end) {
        if (!device.gatt.connected || !this.rx) throw new Error("Adapteren ble koblet fra under paringen.");
        try {
          if (!notifying) { await this.rx.startNotifications(); notifying = true; }
          this._discard = false;
          await this._cmd("ATI", 3000);
          await sleep(400);          // la eventuelle forsinkede svar komme inn, og kast dem
          this._discard = false;
          this._buf = "";
          return;
        } catch (e) { lastErr = e; await sleep(700); }
      }
      throw lastErr || new Error("Adapteren svarte ikke.");
    }

    // Avbryt kommandoen som venter på svar når forbindelsen er borte
    _abortPending(message) {
      this._buf = "";
      this._discard = false;
      clearTimeout(this._timer);
      const rej = this._reject;
      this._resolve = this._reject = null;
      if (rej) rej(new Error(message));
    }

    disconnect() {
      this._closed = true;
      try { if (this.device && this.device.gatt.connected) this.device.gatt.disconnect(); } catch (e) { /* ignorer */ }
      this.rx = this.tx = null;
      this._abortPending("Adapteren ble koblet fra.");
      this._status("av", "Ikke tilkoblet");
    }

    async _findCharacteristics(server) {
      // Spør etter kjente OBD-tjenester først (OBDLink CX: FFF0), ellers let i alle
      let services = [];
      for (const uuid of BLE_SERVICES) {
        try { services = [await server.getPrimaryService(uuid)]; break; } catch (e) { /* finnes ikke */ }
      }
      if (!services.length) services = await server.getPrimaryServices();
      for (const svc of services) {
        let rx = null, tx = null;
        for (const ch of await svc.getCharacteristics()) {
          const p = ch.properties;
          if (!rx && (p.notify || p.indicate)) rx = ch;
          if (!tx && (p.write || p.writeWithoutResponse)) tx = ch;
        }
        if (rx && tx) { this.rx = rx; this.tx = tx; return; }
      }
      throw new Error("Fant ikke OBD-tjenesten på enheten. Er det riktig adapter?");
    }

    _onNotify(e) {
      const v = e.target.value;
      this._buf += new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      let i;
      while ((i = this._buf.indexOf(">")) >= 0) {
        const out = this._buf.slice(0, i).replace(/\0/g, "");
        this._buf = this._buf.slice(i + 1);
        if (this._discard) { this._discard = false; continue; }
        if (this._resolve) {
          const r = this._resolve;
          this._resolve = null;
          clearTimeout(this._timer);
          r(out);
        }
      }
    }

    async _write(text) {
      const bytes = new TextEncoder().encode(text);
      for (let i = 0; i < bytes.length; i += 20) {
        const chunk = bytes.slice(i, i + 20);
        if (this.tx.properties.writeWithoutResponse && this.tx.writeValueWithoutResponse) await this.tx.writeValueWithoutResponse(chunk);
        else await this.tx.writeValue(chunk);
      }
    }

    // Send én kommando. Kommandoene går i kø, så de aldri blandes.
    _cmd(cmd, timeout) {
      const run = () => new Promise((resolve, reject) => {
        if (!this.tx) { reject(new Error("Adapteren er ikke tilkoblet.")); return; }
        this._buf = "";
        this._resolve = resolve;
        this._reject = reject;
        this._timer = setTimeout(() => {
          this._resolve = null;
          this._discard = true;
          reject(new Error("Adapteren svarte ikke (" + cmd + ")."));
        }, timeout || 4000);
        this._write(cmd + "\r").catch(e => { clearTimeout(this._timer); this._resolve = null; reject(e); });
      });
      const p = this._queue.then(run, run);
      this._queue = p.catch(() => {});
      return p;
    }

    async _request(cmd, timeout, opts) {
      return parseResponse(await this._cmd(cmd, timeout), Object.assign({}, this._parseOpts, opts));
    }

    // Finn første melding (fra motorstyringen først) som starter med gitte byte
    _find(res, prefix) {
      for (const ecu of res.ecus) {
        for (const m of ecu.msgs) {
          if (prefix.every((b, i) => m[i] === b)) return m;
        }
      }
      return null;
    }

    async _readSupported(first) {
      const sup = new Set();
      let res = first;
      for (let base = 0x00; base <= 0xC0; base += 0x20) {
        if (base > 0) res = await this._request("01" + hex2(base));
        let any = false, more = false;
        res.ecus.forEach(ecu => ecu.msgs.forEach(m => {
          if (m[0] !== 0x41 || m[1] !== base || m.length < 6) return;
          any = true;
          for (let i = 0; i < 32; i++) {
            if (m[2 + (i >> 3)] & (0x80 >> (i & 7))) sup.add(base + i + 1);
          }
          if (m[5] & 1) more = true;
        }));
        if (!any || !more) break;
      }
      return [...sup].filter(p => p % 0x20 !== 0).sort((a, b) => a - b);
    }

    getSupportedPids() { return Promise.resolve(this.supported.slice()); }

    async readPids(pids) {
      const out = {};
      for (const pid of pids) {
        const def = PIDS[pid];
        try {
          const m = this._find(await this._request("01" + hex2(pid)), [0x41, pid]);
          out[pid] = m && def ? def.f(m.slice(2)) : null;
        } catch (e) { out[pid] = null; }
      }
      return out;
    }

    async readVoltage() {
      try {
        const v = parseFloat((await this._cmd("ATRV")).replace(/[^0-9.]/g, ""));
        return isNaN(v) ? null : v;
      } catch (e) { return null; }
    }

    async readStatus() {
      const m = this._find(await this._request("0101"), [0x41, 0x01]);
      return m ? decodeStatus(m.slice(2)) : null;
    }

    async _readDtcMode(mode, resp) {
      let res;
      try { res = await this._request(mode, 6000); } catch (e) { return []; }
      const codes = new Set();
      res.ecus.forEach(ecu => ecu.msgs.forEach(m => {
        if (m[0] !== resp) return;
        const bytes = this.isCan ? m.slice(2) : m.slice(1);
        for (let i = 0; i + 1 < bytes.length; i += 2) {
          if (bytes[i] || bytes[i + 1]) codes.add(decodeDtc(bytes[i], bytes[i + 1]));
        }
      }));
      return [...codes];
    }

    async readDTCs() {
      return {
        stored: await this._readDtcMode("03", 0x43),
        pending: await this._readDtcMode("07", 0x47),
        permanent: await this._readDtcMode("0A", 0x4A)
      };
    }

    async clearDTCs() {
      const res = await this._request("04", 8000);
      if (!this._find(res, [0x44])) throw new Error("Bilen godtok ikke slettingen. Tenningen må være på og motoren av.");
    }

    async readFreezeFrame() {
      const head = this._find(await this._request("020200"), [0x42, 0x02, 0x00]);
      if (!head || !(head[3] || head[4])) return null;
      const values = {};
      for (const pid of [0x04, 0x05, 0x06, 0x07, 0x0B, 0x0C, 0x0D, 0x0F, 0x10, 0x11]) {
        try {
          const m = this._find(await this._request("02" + hex2(pid) + "00"), [0x42, pid, 0x00]);
          if (m) values[pid] = PIDS[pid].f(m.slice(3));
        } catch (e) { /* ikke støttet */ }
      }
      return { dtc: decodeDtc(head[3], head[4]), values };
    }

    // Modus 09: samler databyte fra alle ECU-er
    async _mode09(pid) {
      let res;
      try { res = await this._request("09" + hex2(pid), 6000); } catch (e) { return []; }
      return res.ecus.map(ecu => {
        const bytes = [];
        ecu.msgs.forEach(m => {
          if (m[0] === 0x49 && m[1] === pid) bytes.push(...m.slice(3));
        });
        return bytes;
      }).filter(b => b.length);
    }

    async readVehicleInfo() {
      const ascii = (bytes) => bytes.filter(b => b >= 0x20 && b < 0x7F).map(b => String.fromCharCode(b)).join("").trim();
      const vinBytes = (await this._mode09(0x02))[0] || [];
      const vin = ascii(vinBytes).replace(/[^A-HJ-NPR-Z0-9]/g, "").slice(-17);
      const ecuNames = (await this._mode09(0x0A)).map(ascii).filter(Boolean);
      const calIds = [];
      (await this._mode09(0x04)).forEach(b => {
        for (let i = 0; i < b.length; i += 16) { const s = ascii(b.slice(i, i + 16)); if (s) calIds.push(s); }
      });
      return { vin: vin.length === 17 ? vin : "", ecuNames, calIds, protocol: PROTOCOLS[this.protocol] || "Ukjent", adapter: this.adapter };
    }

    canScanModules() { return this.protocol === 6; }

    /*
     * BMW-styreenheter via D-CAN med utvidet adressering:
     *   avsender 0x6F1 (oss), første databyte = styreenhetens adresse,
     *   svar kommer fra 0x600 + adresse.
     */
    async _bmwSession(fn) {
      if (!this.canScanModules()) {
        throw new Error("Dette krever D-CAN (BMW fra ca. 2007). Denne bilen bruker " + (PROTOCOLS[this.protocol] || "en annen protokoll") + ".");
      }
      this._bmwAddr = null;
      try {
        // Rekkefølgen er viktig: adapteren avviser ATFCSM1 ("?") til både ATFCSH og ATFCSD er satt.
        // Uten ATFCSM1 får bilen aldri klarsignal, og lange svar stopper etter første del.
        for (const c of ["ATSH6F1", "ATFCSH6F1", "ATFCSD00300000", "ATST64"]) await this._cmd(c);
        this.diag = ["Adapter: " + this.adapter];
        this._fcTried = false;
        this._alive = new Set();
        await this._setFlowControl(0, this._fcMode || 0);
        const cea = await this._cmd("ATCEA00");
        if (cea.includes("?")) throw new Error("Adapteren støtter ikke BMW-adressering (ATCEA).");
        return await fn();
      } finally {
        // Tilbake til vanlig OBD2-oppsett
        this._bmwAddr = null;
        for (const c of ["ATCEA", "ATCRA", "ATFCSM0", "ATSH7DF", "ATAT1", "ATST32"]) await this._cmd(c).catch(() => {});
      }
    }

    // Klarsignal (flytkontroll) for lange svar. Adaptere håndterer utvidet adressering ulikt,
    // så appen prøver flere oppsett til lange svar kommer helt fram, og husker det som virket.
    //   0: egen melding med styreenhetens adresse   1: adapterens automatikk
    //   2: egen melding uten adresse                3: som 0, men med lang ventetid
    async _setFlowControl(addr, mode) {
      const cmds = mode === 1 ? ["ATFCSM0"] : ["ATFCSH6F1", "ATFCSD" + (mode === 2 ? "" : hex2(addr)) + "300000", "ATFCSM1"];
      cmds.push(...(mode === 3 ? ["ATAT0", "ATSTFF"] : ["ATAT1", "ATST64"]));
      const bad = [];
      for (const c of cmds) if ((await this._cmd(c)).includes("?")) bad.push(c);
      if (bad.length) this._note("Oppsett " + mode + " avvist: " + bad.join(", "));
      this._fcMode = mode;
    }

    _note(text) { if (this.diag && this.diag.length < 14) this.diag.push(text); }

    async _readRaw(req) {
      const raw = await this._cmd(req, 6000).catch(e => { this._note(req + ": " + e.message); return null; });
      return raw == null ? null : Object.assign(parseResponse(raw, Object.assign({}, this._parseOpts, { extended: true })), { raw: raw.trim().replace(/[\r\n]+/g, " | ") });
    }

    // Avkuttet lesesvar: vent til styreenheten har gitt opp forrige svar (ca. 1 s), og prøv neste oppsett.
    async _retryIncomplete(addr, req, res) {
      const start = this._fcMode;
      this._note("Oppsett " + start + ", " + req + ": " + res.raw);
      await sleep(1200);
      if (this._fcTried) return res;                    // alle oppsett er alt prøvd i denne økten
      for (const mode of [0, 1, 2, 3].filter(m => m !== start)) {
        await this._setFlowControl(addr, mode);
        const r = await this._readRaw(req);
        this._note("Oppsett " + mode + ", " + req + ": " + (r ? r.raw || "(tomt)" : "ikke svar"));
        if (r && r.ecus.length && !r.incomplete) return r;
        await sleep(1200);
      }
      this._fcTried = true;
      await this._setFlowControl(addr, 0);
      return res;
    }

    // Én forespørsel til én styreenhet.
    // SIKKERHET: lesing (0x19, 0x22, 0x1A, 0x21) er alltid lov. Sletting (0x14) bare med mode "clear"/true.
    // Skriving av kodeblokk (0x3B, 0x2E) bare med mode "write" og bare i OBD.canWriteCoding()-styreenheter.
    async _bmwRequest(addr, req, mode) {
      const isRead = /^(19|22|1A|21)[0-9A-F]*$/i.test(req);
      const isClear = /^14[0-9A-F]*$/i.test(req) && (mode === true || mode === "clear") && window.OBD.canClearModule(addr);
      const isWrite = /^(3B|2E)[0-9A-F]+$/i.test(req) && mode === "write" && window.OBD.canWriteCoding(addr);
      if (!isRead && !isClear && !isWrite) throw new Error("Blokkert: appen sender ikke denne kommandoen.");
      if (this._bmwAddr !== addr) {
        const a = hex2(addr);
        await this._cmd("ATCEA" + a);
        if (this._fcMode === 0 || this._fcMode === 3) await this._cmd("ATFCSD" + a + "300000");
        await this._cmd("ATCRA6" + a);
        this._bmwAddr = addr;
      }
      let res = await this._readRaw(req);
      if (isRead && (!res || !res.ecus.length) && this._alive.has(addr)) {
        await sleep(1200);                              // styreenheten har svart før – gi den en ny sjanse
        res = await this._readRaw(req);
      }
      if (res && res.ecus.length) this._alive.add(addr);
      if (res && this._find(res, [0x7F, parseInt(req.slice(0, 2), 16), 0x78])) {
        // Styreenheten ba om mer tid – prøv igjen med lengre ventetid
        await this._cmd("ATSTFF");
        res = await this._readRaw(req);
        await this._cmd(this._fcMode === 3 ? "ATSTFF" : "ATST64");
      }
      // Avkuttet svar på en lesekommando: prøv på nytt (aldri for sletting eller skriving)
      if (isRead && res && res.incomplete) res = await this._retryIncomplete(addr, req, res);
      return res && res.ecus.length ? res : null;
    }

    _parseDtcs(res) {
      if (res.incomplete) return { dtcs: [], error: "Ufullstendig svar – feilkodene ble ikke lest" };
      const ok = this._find(res, [0x59, 0x02]);
      if (!ok) {
        const neg = this._find(res, [0x7F, 0x19]);
        return { dtcs: [], error: neg ? "Styreenheten avviste forespørselen (kode " + hex2(neg[2]) + ")" : "Uventet svar" };
      }
      const dtcs = [];
      for (let j = 3; j + 3 < ok.length; j += 4) {
        dtcs.push({ code: hex2(ok[j]) + hex2(ok[j + 1]) + hex2(ok[j + 2]), status: ok[j + 3] });
      }
      return { dtcs, mask: ok[2], len: ok.length, rest: (ok.length - 3) % 4 };
    }

    // Les feilkoder (UDS 19 02 0C: lagrede og ventende) fra en liste styreenheter
    scanModules(addrs, onProgress, isCancelled) {
      return this._bmwSession(async () => {
        const out = [];
        for (let i = 0; i < addrs.length; i++) {
          if (isCancelled && isCancelled()) break;
          onProgress && onProgress(i + 1, addrs.length, addrs[i]);
          const res = await this._bmwRequest(addrs[i], "19020C");
          if (res) out.push(Object.assign({ addr: addrs[i] }, this._parseDtcs(res)));
        }
        return out;
      });
    }

    /*
     * Slett feilkoder i én styreenhet (UDS 0x14 ClearDiagnosticInformation).
     * Tillatt for alle styreenheter (OBD.canClearModule), etter ønske fra eieren, kun ved brukerens trykk.
     * Leser feilkodene på nytt etterpå, så brukeren ser om noe kom tilbake.
     */
    clearBmwDtcs(addr) {
      if (!window.OBD.canClearModule(addr)) return Promise.reject(new Error("Ugyldig styreenhet."));
      return this._bmwSession(async () => {
        let res = await this._bmwRequest(addr, "14FFFFFF", true);          // UDS: alle feilgrupper
        if (res && this._find(res, [0x7F, 0x14, 0x13])) res = await this._bmwRequest(addr, "14FFFF", true); // eldre KWP2000 på D-CAN
        if (!res) throw new Error("Styreenheten svarte ikke.");
        if (!this._find(res, [0x54])) {
          const neg = this._find(res, [0x7F, 0x14]);
          throw new Error(neg ? (neg[2] === 0x22 ? "Styreenheten nektet å slette nå. Slå på tenningen (motor av) og prøv igjen." : "Styreenheten avviste slettingen (kode " + hex2(neg[2]) + ").") : "Uventet svar fra styreenheten.");
        }
        await sleep(1500);
        const again = await this._bmwRequest(addr, "19020C");
        return again ? this._parseDtcs(again) : { dtcs: [] };
      });
    }

    /*
     * KODING – steg 1: backup. Bare lesing (1A 80 identifikasjon, 21 xx kodeblokker).
     */
    readCoding(addrs, onProgress) {
      return this._bmwSession(async () => {
        const out = { modules: {} };
        for (let i = 0; i < addrs.length; i++) {
          const addr = addrs[i];
          onProgress && onProgress(i + 1, addrs.length, addr);
          const mod = { ident: null, blocks: {} };
          for (const req of window.OBD.CODING_READ_REQS) {
            const data = await this._readCodingBlock(addr, req);
            if (!data) continue;
            if (req === "1A80") mod.ident = data; else mod.blocks[req] = data;
          }
          if (mod.ident || Object.keys(mod.blocks).length) out.modules[addr] = mod;
        }
        return out;
      });
    }

    async _readCodingBlock(addr, req) {
      const res = await this._bmwRequest(addr, req);
      if (!res || res.incomplete) return null;            // aldri bruk en avkuttet kodeblokk
      const sid = parseInt(req.slice(0, 2), 16) + 0x40;
      const idLen = req.length / 2 - 1;                 // 1A80 → 1, 21xx → 1, 22xxxx → 2
      const prefix = [sid]; for (let i = 0; i < idLen; i++) prefix.push(parseInt(req.substr(2 + i * 2, 2), 16));
      const m = this._find(res, prefix);
      return m ? m.slice(prefix.length) : null;
    }

    /*
     * KODING – steg 3: skriv kodeblokker. Sperrer:
     *  - bare styreenheter i OBD.CODING_WRITE_ADDRS (aldri motor/bremser/airbag/CAS)
     *  - styreenhetens identifikasjon må være lik den i backupen
     *  - blokken i bilen må være nøyaktig lik «from» (ellers skrives ingenting)
     *  - «to» er alltid en blokk bilen selv har hatt (fra en backup), inkl. kontrollsum
     *  - hver blokk leses tilbake; ved feil skrives den gamle blokken tilbake
     */
    writeCoding(addr, ident, blocks, onProgress) {
      const { canWriteCoding, sameBytes, codingWriteReq } = window.OBD;
      if (!canWriteCoding(addr)) return Promise.reject(new Error("Blokkert: appen koder ikke denne styreenheten."));
      const hex = (arr) => arr.map(hex2).join("");
      return this._bmwSession(async () => {
        const log = [];
        if (ident) {
          const cur = await this._readCodingBlock(addr, "1A80");
          if (!cur) throw new Error("Fikk ikke lest identifikasjonen til styreenheten. Ingenting er skrevet.");
          if (!sameBytes(cur, ident)) throw new Error("Styreenheten har en annen programvare enn i backupen. Ingenting er skrevet.");
        }
        const plan = [];
        for (const b of blocks) {
          if (!codingWriteReq(b.read)) throw new Error("Ukjent blokk " + b.read + ". Ingenting er skrevet.");
          const cur = await this._readCodingBlock(addr, b.read);
          if (!cur) throw new Error("Fikk ikke lest blokken " + b.read + ". Ingenting er skrevet.");
          if (sameBytes(cur, b.to)) { log.push(b.read + ": er allerede riktig"); continue; }
          if (b.from && !sameBytes(cur, b.from)) throw new Error("Kodingen i bilen er ikke slik appen forventet (endret siden backupen?). Ingenting er skrevet.");
          plan.push(Object.assign({ cur }, b));
        }
        if (!plan.length) return { changed: 0, log };

        // Lange meldinger (over 6 byte) må deles opp – OBDLink (STN) gjør det med STCSEGT1
        const seg = await this._cmd("STCSEGT1");
        if (seg.includes("?")) throw new Error("Adapteren kan ikke sende lange meldinger (STCSEGT). Ingenting er skrevet.");
        const written = [];
        const writeBlock = async (read, data) => {
          const w = codingWriteReq(read);
          const res = await this._bmwRequest(addr, w + hex(data), "write");
          if (res && this._find(res, [parseInt(w.slice(0, 2), 16) + 0x40])) return null;
          const neg = res && this._find(res, [0x7F, parseInt(w.slice(0, 2), 16)]);
          return neg ? "styreenheten avviste skrivingen (kode " + hex2(neg[2]) + ")" : "ingen svar på skrivingen";
        };
        const rollback = async () => {
          for (const p of written.reverse()) {
            const e = await writeBlock(p.read, p.cur);
            log.push(p.read + (e ? ": KUNNE IKKE skrive tilbake (" + e + ")" : ": skrevet tilbake til det gamle"));
          }
        };
        try {
          for (let i = 0; i < plan.length; i++) {
            const p = plan[i];
            onProgress && onProgress(i + 1, plan.length);
            const err = await writeBlock(p.read, p.to);
            if (err) { log.push(p.read + ": " + err); await rollback(); throw Object.assign(new Error("Kodingen feilet: " + err + "."), { log }); }
            written.push(p);
            await sleep(300);
            const back = await this._readCodingBlock(addr, p.read);
            if (!sameBytes(back, p.to)) {
              log.push(p.read + ": kontrollesingen viste feil verdi");
              await rollback();
              throw Object.assign(new Error("Kontrollesingen stemte ikke. Appen har prøvd å skrive tilbake det gamle."), { log });
            }
            log.push(p.read + ": skrevet og kontrollest");
          }
        } finally {
          await this._cmd("STCSEGT0").catch(() => {});
        }
        return { changed: written.length, log };
      });
    }

    // Les data-identifikatorer (UDS 22 xxxx) fra én styreenhet, og feilkodene dens.
    // Svar: { responded, dids: { did: { bytes } | { error } }, dtcs, dtcError }
    readBmwData(addr, dids, onProgress) {
      return this._bmwSession(async () => {
        const out = { responded: false, dids: {}, dtcs: [] };
        for (let i = 0; i < dids.length; i++) {
          const did = dids[i];
          onProgress && onProgress(i + 1, dids.length + 1, did);
          const res = await this._bmwRequest(addr, "22" + did.toString(16).toUpperCase().padStart(4, "0"));
          if (!res) { out.dids[did] = { error: "Ingen svar" }; continue; }
          out.responded = true;
          const m = this._find(res, [0x62, did >> 8, did & 0xFF]);
          if (m && res.incomplete) { out.dids[did] = { error: "Ufullstendig svar (" + m.slice(3).map(hex2).join(" ") + " …)" }; continue; }
          if (m) { out.dids[did] = { bytes: m.slice(3) }; continue; }
          const neg = this._find(res, [0x7F, 0x22]);
          out.dids[did] = { error: neg ? (neg[2] === 0x31 ? "Finnes ikke på denne bilen" : "Avvist (kode " + hex2(neg[2]) + ")") : "Uventet svar" };
        }
        onProgress && onProgress(dids.length + 1, dids.length + 1, null);
        const res = await this._bmwRequest(addr, "19020C");
        if (res) { out.responded = true; const r = this._parseDtcs(res); out.dtcs = r.dtcs; out.dtcError = r.error; }
        else out.dtcError = "Fikk ikke svar – feilkodene ble ikke lest";
        out.diag = this.diag.concat("Oppsett til slutt: " + this._fcMode);
        return out;
      });
    }
  }

  window.SimulatedSource = SimulatedSource;
  window.ObdSource = ObdSource;
})();
