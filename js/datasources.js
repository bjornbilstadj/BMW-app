/*
 * DATAKILDER
 * ----------
 * Appen snakker aldri direkte med bilen. Den snakker med en "datakilde".
 * Alle datakilder har de samme funksjonene:
 *
 *   connect()            -> Promise   Koble til
 *   disconnect()         -> void      Koble fra
 *   onData(callback)     -> void      Kalles med nye målinger (se snapshot under)
 *   readDTCs()           -> Promise<string[]>  Les feilkoder, f.eks. ["P0171"]
 *   clearDTCs()          -> Promise   Slett feilkoder
 *
 * snapshot = { rpm, coolant, voltage, speed, load, engineOn, milOn, dtcCount }
 *
 * I dag bruker vi SimulatedSource. Når vi kobler til en ekte OBD2-adapter,
 * fyller vi ut ObdSource og bytter kilde i Innstillinger. Resten av appen
 * trenger ikke endres.
 */

class SimulatedSource {
  constructor() {
    this.name = "Simulator";
    this.listeners = [];
    this.timer = null;
    this.ambient = 8; // utetemperatur i °C (norsk vinter)
    this.scenario = "idle"; // idle | city | highway
    this.faults = new Set(["P0171"]); // starter med én lagret feil for testing
    this.state = {
      rpm: 0, coolant: this.ambient, voltage: 12.6, speed: 0, load: 0,
      engineOn: false
    };
    this._t = 0;
    this._cityTarget = 1500;
    this._cityTimer = 0;
    this._startBoost = 0;
  }

  connect() {
    if (!this.timer) this.timer = setInterval(() => this._tick(0.2), 200);
    return Promise.resolve();
  }

  disconnect() {
    clearInterval(this.timer);
    this.timer = null;
  }

  onData(cb) { this.listeners.push(cb); }

  /* --- Kun for simulator --- */
  setEngine(on) {
    if (on && !this.state.engineOn) this._startBoost = 2; // kort turtallstopp ved start
    this.state.engineOn = on;
  }
  setScenario(s) { this.scenario = s; }
  injectFault(code) { this.faults.add(code); }

  readDTCs() {
    // En ekte adapter bruker litt tid på å svare, så vi venter også
    return new Promise(res => setTimeout(() => res([...this.faults]), 1200));
  }

  clearDTCs() {
    return new Promise(res => setTimeout(() => { this.faults.clear(); res(); }, 900));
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
      // Turtall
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

      s.rpm = approach(s.rpm, targetRpm, 2.5) + noise(f.has("P0300") ? 140 : 12);
      s.rpm = Math.max(0, s.rpm);
      s.speed = approach(s.speed, targetSpeed, 0.6);
      s.load = Math.min(100, Math.max(12, 18 + (s.rpm - 780) / 45 + noise(2)));

      // Kjølevæske: varmes opp (raskere enn i virkeligheten, så det er lett å teste)
      let targetTemp = 90;
      if (f.has("P0128")) targetTemp = 68;                   // termostat henger åpen
      if (f.has("P0480") && this.scenario !== "highway") targetTemp = 112; // vifte virker ikke
      const rate = s.coolant < targetTemp ? 0.035 : 0.02;
      s.coolant = approach(s.coolant, targetTemp, rate) + noise(0.05);

      // Ladespenning
      let targetV = 14.3 - s.load / 400;
      if (f.has("P0562")) targetV = 12.1;
      if (f.has("P0563")) targetV = 15.6;
      s.voltage = approach(s.voltage, targetV, 1.5) + noise(0.03);
    }

    const snapshot = {
      rpm: Math.round(s.rpm),
      coolant: s.coolant,
      voltage: s.voltage,
      speed: Math.round(s.speed),
      load: Math.round(s.load),
      engineOn: s.engineOn,
      milOn: f.size > 0,
      dtcCount: f.size
    };
    this.listeners.forEach(cb => cb(snapshot));
  }
}

/*
 * OBD2-ADAPTER (kommer senere)
 * ----------------------------
 * Plan for de fleste rimelige adaptere (ELM327-baserte):
 *  - Bluetooth LE-adapter  -> Web Bluetooth  (Chrome/Edge, Android, PC)
 *  - USB-adapter           -> Web Serial     (Chrome/Edge på PC)
 *
 * Kommandoer vi skal sende:
 *   ATZ, ATE0, ATSP0        Nullstill, slå av ekko, automatisk protokoll
 *   010C                    Turtall      -> ((A*256)+B)/4
 *   0105                    Kjølevæske   -> A-40 °C
 *   ATRV                    Batterispenning (målt av adapteren)
 *   010D                    Hastighet    -> A km/t
 *   0104                    Motorlast    -> A*100/255 %
 *   0101                    Motorlampe og antall feilkoder
 *   03                      Les feilkoder
 *   04                      Slett feilkoder
 */
class ObdSource {
  constructor() {
    this.name = "OBD2-adapter";
    this.listeners = [];
  }
  connect() {
    return Promise.reject(new Error("Tilkobling til OBD2-adapter kommer i en senere versjon."));
  }
  disconnect() {}
  onData(cb) { this.listeners.push(cb); }
  readDTCs() { return Promise.resolve([]); }
  clearDTCs() { return Promise.resolve(); }
}

window.SimulatedSource = SimulatedSource;
window.ObdSource = ObdSource;
