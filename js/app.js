/* ===================================================================
 * BMW Diagnose – hovedlogikk
 * =================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const DB = window.DTC_DATABASE;
  const { PIDS, PID_GROUPS, formatPid, udsStatusText, bmwDtcInfo, BMW_MODULES, moduleInfo, decodeVin, hex2,
    SME_ADDR, BATTERY_DIDS, decodeBattery, assessBattery } = window.OBD;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const store = {
    get: (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* lagring ikke tilgjengelig */ } }
  };

  /* ---------------------------------------------------------------
   * DATAKILDE
   * ------------------------------------------------------------- */
  const sources = { sim: new SimulatedSource(), obd: new ObdSource() };
  let source = sources.sim;
  let connected = false;
  const APP_VERSION = "1.10";
  let supported = [];
  let currentView = "dashboard";

  // Siste resultater (brukes også i rapporten)
  const last = { dtcs: null, freeze: null, modules: null, status: null, info: null, voltage: null, values: {}, battery: null };

  Object.values(sources).forEach(s => s.onStatus(st => {
    if (s !== source) return;
    const wasConnected = connected;
    connected = st.state === "tilkoblet";
    renderConnection(st);
    if (connected && !wasConnected) onConnected();
    if (!connected && wasConnected) stopPolling();
  }));

  function renderConnection(st) {
    const chip = $("connStatus");
    chip.className = "conn " + st.state;
    $("connText").textContent = source.kind === "sim" ? "Simulator"
      : st.state === "tilkoblet" ? "Tilkoblet" : st.state === "kobler" ? "Kobler til…" : "Ikke tilkoblet";
    $("obdState").textContent = st.text;
    $("connectBtn").textContent = source.kind === "obd" && connected ? "Koble fra" : "Koble til";
    $("connectBtn").disabled = st.state === "kobler";
    $("connectCard").hidden = source.kind === "sim" || connected;
    $("dashNote").textContent = source.kind === "sim" ? "Verdiene er simulerte. Ingen bil er tilkoblet."
      : connected ? "Live-verdier fra bilen." : "Ikke tilkoblet.";
    renderConnKv();
  }

  async function onConnected() {
    supported = await source.getSupportedPids();
    renderLive();
    startPolling();
  }

  function setSource(kind) {
    if (source.kind === kind) return;
    stopPolling();
    if (connected) source.disconnect();
    connected = false;
    source = sources[kind];
    store.set("source", kind);
    document.querySelectorAll('input[name="source"]').forEach(r => { r.checked = r.value === kind; });
    const sim = kind === "sim";
    $("simEngineCard").hidden = !sim;
    $("simTools").hidden = !sim;
    $("obdBox").hidden = sim;
    $("simExternalBtn").hidden = !sim;
    resetResults();
    if (sim) source.connect();
    else renderConnection({ state: "av", text: "Ikke tilkoblet" });
  }

  async function connectObd() {
    if (source.kind !== "obd") return;
    if (connected) { source.disconnect(); return; }
    try {
      await source.connect();
      if (source.limited) toast("Adapteren er tilkoblet, men bilen svarte ikke på standard OBD2. Er tenningen på? Elbiler: prøv skanning av styreenheter.", 9000);
      else toast("Tilkoblet bilen");
    } catch (e) {
      toast(e.message, 12000);
    }
  }
  document.addEventListener("click", e => {
    if (e.target.closest('[data-action="connect"]')) connectObd();
  });

  document.querySelectorAll('input[name="source"]').forEach(r => r.addEventListener("change", () => {
    if (r.checked) setSource(r.value);
  }));

  if (!navigator.bluetooth) {
    $("btWarning").hidden = false;
    $("btWarning").textContent = "Denne nettleseren har ikke Bluetooth-støtte. På iPhone: åpne appen i Bluefy. På PC og Android: bruk Chrome eller Edge.";
  }

  /* ---------------------------------------------------------------
   * MÅLERE (SVG-buer)
   * ------------------------------------------------------------- */
  const R = 80, CX = 100, CY = 100;
  const CIRC = 2 * Math.PI * R;
  const ARC = CIRC * 0.75; // 270 grader

  function createGauge(el, o) {
    const frac = (v) => Math.max(0, Math.min(1, (v - o.min) / (o.max - o.min)));
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 200 172");

    const arc = (cls, start, end, width) => {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", CX); c.setAttribute("cy", CY); c.setAttribute("r", R);
      c.setAttribute("fill", "none");
      c.setAttribute("stroke-width", width);
      c.setAttribute("stroke-linecap", cls.startsWith("zone") ? "butt" : "round");
      c.setAttribute("transform", `rotate(135 ${CX} ${CY})`);
      c.setAttribute("class", cls);
      c.setAttribute("stroke-dasharray", `${ARC * (end - start)} ${CIRC}`);
      c.setAttribute("stroke-dashoffset", `${-ARC * start}`);
      svg.appendChild(c);
      return c;
    };

    arc("track", 0, 1, 10);
    (o.zones || []).forEach(z => arc("zone " + (z.cls || ""), frac(z.from), frac(z.to), 4));
    const valueArc = arc("value", 0, 0, 10);

    (o.ticks || []).forEach(t => {
      const a = (135 + frac(t) * 270) * Math.PI / 180;
      const line = document.createElementNS(ns, "line");
      line.setAttribute("x1", CX + Math.cos(a) * 64); line.setAttribute("y1", CY + Math.sin(a) * 64);
      line.setAttribute("x2", CX + Math.cos(a) * 69); line.setAttribute("y2", CY + Math.sin(a) * 69);
      line.setAttribute("class", "tick"); line.setAttribute("stroke-width", "1.5");
      svg.appendChild(line);
      if (o.tickLabel) {
        const txt = document.createElementNS(ns, "text");
        txt.setAttribute("x", CX + Math.cos(a) * 55); txt.setAttribute("y", CY + Math.sin(a) * 55 + 3);
        txt.setAttribute("text-anchor", "middle"); txt.setAttribute("class", "tick-label");
        txt.textContent = o.tickLabel(t);
        svg.appendChild(txt);
      }
    });

    const wrap = document.createElement("div");
    wrap.className = "gauge-wrap";
    wrap.appendChild(svg);
    const readout = document.createElement("div");
    readout.className = "gauge-readout";
    readout.innerHTML = `<div><span class="num">–</span><span class="unit">${o.unit}</span></div><div class="name">${o.name}</div>`;
    wrap.appendChild(readout);
    el.appendChild(wrap);

    const status = document.createElement("div");
    status.className = "status";
    status.innerHTML = `<i></i><span></span>`;
    el.appendChild(status);

    const numEl = readout.querySelector(".num");
    const statusText = status.querySelector("span");
    const colors = { good: "var(--m-light)", cold: "var(--m-light)", warn: "var(--warn)", crit: "var(--crit)", off: "var(--text-3)" };

    return function update(v, ctx) {
      if (v === null || v === undefined) {
        valueArc.setAttribute("stroke-dasharray", `0 ${CIRC}`);
        numEl.textContent = "–";
        status.className = "status off";
        statusText.textContent = ctx.connected ? "Ikke støttet" : "Ingen data";
        return;
      }
      valueArc.setAttribute("stroke-dasharray", `${ARC * frac(v)} ${CIRC}`);
      numEl.textContent = o.format(v);
      const st = o.status(v, ctx);
      status.className = "status " + st.cls;
      statusText.textContent = st.text;
      valueArc.style.stroke = colors[st.cls] || colors.good;
    };
  }

  const gRpm = createGauge($("gaugeRpm"), {
    min: 0, max: 7000, unit: "", name: "Turtall · o/min",
    ticks: [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000],
    tickLabel: t => t / 1000,
    zones: [{ from: 6000, to: 7000 }],
    format: v => Math.round(v).toLocaleString("nb-NO"),
    status: (v, c) => !c.engineOn ? { cls: "off", text: "Motor av" }
      : v > 6000 ? { cls: "crit", text: "Rødt felt" }
      : v > 4500 ? { cls: "warn", text: "Høyt turtall" }
      : { cls: "good", text: "Normal" }
  });

  const gTemp = createGauge($("gaugeTemp"), {
    min: 0, max: 130, unit: "°C", name: "Kjølevæske",
    ticks: [0, 50, 90, 130],
    tickLabel: t => t,
    zones: [{ from: 0, to: 60, cls: "cold" }, { from: 110, to: 130 }],
    format: v => Math.round(v),
    status: (v) => v > 110 ? { cls: "crit", text: "For varm!" }
      : v > 103 ? { cls: "warn", text: "Varm" }
      : v < 60 ? { cls: "cold", text: "Kald motor" }
      : v < 80 ? { cls: "cold", text: "Varmes opp" }
      : { cls: "good", text: "Normal" }
  });

  const gVolt = createGauge($("gaugeVolt"), {
    min: 10, max: 16, unit: "V", name: "Batteri",
    ticks: [10, 12, 14, 16],
    tickLabel: t => t,
    zones: [{ from: 10, to: 11.8 }, { from: 15, to: 16 }],
    format: v => v.toFixed(1).replace(".", ","),
    status: (v, c) => c.engineOn
      ? (v > 15 ? { cls: "crit", text: "For høy" }
        : v < 13.2 ? { cls: "crit", text: "Lader ikke" }
        : { cls: "good", text: "Lader" })
      : (v < 11.8 ? { cls: "crit", text: "Svært lavt" }
        : v < 12.3 ? { cls: "warn", text: "Lavt batteri" }
        : { cls: "good", text: "OK" })
  });

  /* ---------------------------------------------------------------
   * AVLESNING I BAKGRUNNEN
   * ------------------------------------------------------------- */
  let loopToken = 0, paused = 0, cycleRunning = false, runtime = 0, lastTs = performance.now();
  let liveCursor = 0;

  function startPolling() {
    const token = ++loopToken;
    (async () => {
      let lastStatus = 0;
      while (token === loopToken && connected) {
        if (paused) { await sleep(150); continue; }
        cycleRunning = true;
        try {
          if (currentView === "live") await pollLive();
          else await pollCore();
          if (Date.now() - lastStatus > 15000) {
            lastStatus = Date.now();
            const st = await source.readStatus().catch(() => null);
            if (st) { last.status = st; renderStatusBadges(); }
          }
        } catch (e) { await sleep(500); }
        cycleRunning = false;
        await sleep(source.kind === "sim" ? 250 : 60);
      }
    })();
  }
  function stopPolling() { loopToken++; }

  // Pause avlesningen mens vi gjør diagnose (adapteren kan bare gjøre én ting om gangen)
  async function withPause(fn) {
    paused++;
    while (cycleRunning) await sleep(50);
    try { return await fn(); } finally { paused--; }
  }

  const CORE = [0x0C, 0x05, 0x0D, 0x04, 0x1F];
  async function pollCore() {
    const want = source.kind === "sim" ? CORE : CORE.filter(p => supported.includes(p));
    const vals = await source.readPids(want);
    Object.assign(last.values, vals);
    last.voltage = await source.readVoltage();
    renderDashboard();
  }

  function favorites() { return store.get("favPids").split(",").filter(Boolean).map(Number); }

  async function pollLive() {
    const fav = favorites().filter(p => supported.includes(p));
    const rest = supported.filter(p => PIDS[p] && !fav.includes(p));
    const batch = rest.slice(liveCursor, liveCursor + 4);
    liveCursor = liveCursor + 4 >= rest.length ? 0 : liveCursor + 4;
    const vals = await source.readPids([...fav, ...batch]);
    Object.assign(last.values, vals);
    updateLiveValues(vals);
  }

  /* ---------------------------------------------------------------
   * DASHBOARD
   * ------------------------------------------------------------- */
  function renderDashboard() {
    const v = last.values;
    const sim = source.kind === "sim";
    const rpm = v[0x0C];
    const engineOn = sim ? source.state.engineOn : (rpm == null ? true : rpm > 300);
    const ctx = { engineOn, connected };

    const now = performance.now();
    if (engineOn) runtime += (now - lastTs) / 1000;
    lastTs = now;

    gRpm(rpm, ctx);
    gTemp(v[0x05], ctx);
    gVolt(last.voltage, ctx);

    $("statSpeed").textContent = v[0x0D] == null ? "–" : Math.round(v[0x0D]);
    $("statLoad").textContent = v[0x04] == null ? "–" : (engineOn ? Math.round(v[0x04]) : 0);
    const secs = v[0x1F] != null && !sim ? v[0x1F] : runtime;
    const m = Math.floor(secs / 60), s = Math.floor(secs % 60);
    $("statRuntime").textContent = `${m}:${String(s).padStart(2, "0")}`;
  }

  function renderStatusBadges() {
    const st = last.status;
    const n = st ? st.dtcCount : 0;
    $("milBanner").hidden = !(st && st.mil);
    $("milText").textContent = n === 1 ? "1 lagret feilkode" : `${n} lagrede feilkoder`;
    $("tabBadge").hidden = n === 0;
    $("tabBadge").textContent = n;
    renderMonitors();
  }

  const engineBtn = $("engineBtn");
  engineBtn.addEventListener("click", () => {
    const on = !source.state.engineOn;
    source.setEngine(on);
    if (on) runtime = 0;
    engineBtn.textContent = on ? "Stopp motor" : "Start motor";
    engineBtn.classList.toggle("primary", !on);
    engineBtn.classList.toggle("running", on);
    $("engineState").textContent = on ? "Går" : "Av";
    $("engineState").classList.toggle("on", on);
  });

  $("scenarioSeg").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    source.setScenario(b.dataset.scenario);
    document.querySelectorAll("#scenarioSeg button").forEach(x => {
      x.classList.toggle("active", x === b);
      x.setAttribute("aria-checked", x === b);
    });
  });

  /* ---------------------------------------------------------------
   * FEILKODER (OBD2)
   * ------------------------------------------------------------- */
  function dtcItemHtml(code, tag) {
    const e = DB[code];
    const title = e ? e.title : "Ukjent kode";
    const system = e ? e.system : "Ikke i databasen";
    const sev = e ? e.severity : "ukjent";
    return `<li><button class="dtc-item" data-code="${esc(code)}">
      <span class="dtc-code">${esc(code)}</span>
      <span class="dtc-main"><div class="dtc-title">${esc(title)}</div><div class="dtc-system">${esc(system)}${tag ? ` · <span class="tag ${tag.key}">${tag.text}</span>` : ""}</div></span>
      <span class="sev ${sev}">${sev}</span>
      <span class="chev" aria-hidden="true">›</span>
    </button></li>`;
  }

  const DTC_GROUPS = [
    { key: "stored", title: "Lagrede", tag: { key: "lagret", text: "Lagret" }, help: "Bekreftede feil. Tenner ofte motorlampen." },
    { key: "pending", title: "Ventende", tag: { key: "ventende", text: "Ventende" }, help: "Feil som er sett én gang. Blir lagret hvis de kommer igjen." },
    { key: "permanent", title: "Permanente", tag: { key: "permanent", text: "Permanent" }, help: "Kan ikke slettes. Forsvinner av seg selv når bilen har bekreftet at feilen er borte." }
  ];

  function renderDtcs(d) {
    last.dtcs = d;
    $("dtcGroups").innerHTML = DTC_GROUPS.filter(g => d[g.key].length).map(g => `
      <div class="group">
        <div class="group-head"><span class="label">${g.title} (${d[g.key].length})</span><span class="muted small">${g.help}</span></div>
        <ul class="dtc-list">${d[g.key].map(c => dtcItemHtml(c, g.tag)).join("")}</ul>
      </div>`).join("");
    const total = d.stored.length + d.pending.length + d.permanent.length;
    $("dtcEmpty").hidden = total > 0;
    $("clearDtcBtn").hidden = d.stored.length + d.pending.length === 0;
    $("clearNote").hidden = $("clearDtcBtn").hidden;
    const n = d.stored.length;
    $("dtcReadInfo").textContent = `Lest kl. ${timeNow()} · ${n === 0 ? "ingen lagrede" : n === 1 ? "1 lagret kode" : n + " lagrede koder"}`;
    $("tabBadge").hidden = n === 0;
    $("tabBadge").textContent = n;
  }

  function renderFreeze(ff) {
    last.freeze = ff;
    $("freezeCard").hidden = !ff;
    if (!ff) return;
    $("freezeInfo").textContent = `Slik var forholdene da ${ff.dtc} ble lagret:`;
    $("freezeList").innerHTML = Object.keys(ff.values).map(Number).map(p =>
      `<dt>${esc(PIDS[p].name)}</dt><dd>${formatPid(p, ff.values[p])} ${PIDS[p].unit}</dd>`).join("");
  }

  async function withSpinner(btn, label, fn) {
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span>${label}`;
    try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = orig; }
  }

  function needConnection() {
    if (connected) return false;
    toast("Koble til adapteren først (Innstillinger).", 4000);
    return true;
  }

  async function readDtcs() {
    if (needConnection()) return;
    await withSpinner($("readDtcBtn"), "Leser…", () => withPause(async () => {
      try {
        renderDtcs(await source.readDTCs());
        renderFreeze(await source.readFreezeFrame().catch(() => null));
      } catch (e) { toast(e.message, 5000); }
    }));
  }
  $("readDtcBtn").addEventListener("click", readDtcs);

  // Bekreftelse direkte i knappen (vanlige dialogbokser er blokkert på noen visninger)
  function armedButton(btn, armedText, action) {
    let armed = false, timer;
    const orig = btn.textContent;
    btn.addEventListener("click", async () => {
      if (!armed) {
        armed = true;
        btn.textContent = armedText;
        timer = setTimeout(() => { armed = false; btn.textContent = orig; }, 4000);
        return;
      }
      clearTimeout(timer);
      armed = false;
      btn.textContent = orig;
      await action();
    });
  }

  armedButton($("clearDtcBtn"), "Trykk igjen for å slette motorfeilkodene", async () => {
    if (needConnection()) return;
    try {
      await withSpinner($("clearDtcBtn"), "Sletter…", () => withPause(() => source.clearDTCs()));
      toast("Feilkodene er slettet");
    } catch (e) { toast(e.message, 5000); }
    readDtcs();
  });

  // Simulator: legg inn feil
  const faultSelect = $("faultSelect");
  faultSelect.innerHTML = Object.keys(DB).sort()
    .map(c => `<option value="${c}">${c} – ${esc(DB[c].title)}</option>`).join("");
  $("injectBtn").addEventListener("click", () => {
    source.injectFault(faultSelect.value);
    toast(`${faultSelect.value} er lagt inn. Trykk «Les feilkoder».`);
  });

  /* ---------------------------------------------------------------
   * BMW-STYREENHETER
   * ------------------------------------------------------------- */
  let scanning = false, cancelScan = false;

  async function scanModules() {
    if (scanning) { cancelScan = true; return; }
    if (needConnection()) return;
    if (!source.canScanModules()) {
      toast("Skanning av styreenheter krever D-CAN (BMW fra ca. 2007). Motorkodene over fungerer likevel.", 6000);
      return;
    }
    const full = $("fullScan").checked;
    const addrs = full ? Array.from({ length: 0x80 }, (_, i) => i) : Object.keys(BMW_MODULES).map(Number);
    scanning = true; cancelScan = false;
    const btn = $("scanBtn");
    btn.textContent = "Avbryt";
    const bar = $("scanProgress");
    bar.hidden = false;
    $("moduleList").innerHTML = "";
    try {
      const res = await withPause(() => source.scanModules(addrs, (i, n, a) => {
        bar.firstElementChild.style.width = (i / n * 100) + "%";
        $("scanInfo").textContent = `Sjekker ${moduleInfo(a).short} (${i} av ${n})…`;
      }, () => cancelScan));
      renderModules(res, cancelScan);
    } catch (e) {
      toast(e.message, 6000);
      $("scanInfo").textContent = "Skanningen ble ikke fullført";
    } finally {
      scanning = false;
      btn.textContent = "Skann";
      bar.hidden = true;
    }
  }
  $("scanBtn").addEventListener("click", scanModules);

  // Slett feilkoder i airbagstyringen (to trykk for å bekrefte)
  let clearArmedAddr = null, clearArmTimer;
  $("moduleList").addEventListener("click", async e => {
    const btn = e.target.closest("[data-clear]");
    if (!btn) return;
    const addr = Number(btn.dataset.clear);
    const origText = btn.textContent;
    if (clearArmedAddr !== addr) {
      clearArmedAddr = addr;
      btn.textContent = "Trykk igjen for å slette";
      clearTimeout(clearArmTimer);
      clearArmTimer = setTimeout(() => { clearArmedAddr = null; btn.textContent = origText; }, 4000);
      return;
    }
    clearTimeout(clearArmTimer); clearArmedAddr = null;
    if (needConnection()) return;
    try {
      const after = await withSpinner(btn, "Sletter…", () => withPause(() => source.clearBmwDtcs(addr)));
      const mod = (last.modules || []).find(m => m.addr === addr);
      if (mod) { mod.dtcs = after.dtcs; mod.error = after.error; }
      renderModules(last.modules || [], false);
      const name = moduleInfo(addr).short;
      if (after.error) toast(`${name}: sletting er sendt, men appen fikk ikke bekreftet resultatet. Skann på nytt.`, 7000);
      else toast(after.dtcs.length
        ? `${name}: slettet, men ${after.dtcs.length === 1 ? "1 kode kom" : after.dtcs.length + " koder kom"} tilbake med en gang. Feilen er fortsatt der.`
        : `${name}: feilkodene er slettet.` + (addr === 0x01 ? " Airbaglampen skal slukke etter neste start." : ""), 7000);
    } catch (err) { toast(err.message, 6000); }
  });

  armedButton($("clearAllModulesBtn"), "Trykk igjen for å slette i alle styreenheter", async () => {
    if (needConnection()) return;
    const targets = (last.modules || []).filter(m => m.dtcs.length && window.OBD.canClearModule(m.addr));
    if (!targets.length) return toast("Ingen styreenheter har feilkoder.");
    const btn = $("clearAllModulesBtn");
    let back = 0, failed = 0;
    await withSpinner(btn, "Sletter…", () => withPause(async () => {
      for (const m of targets) {
        $("scanInfo").textContent = `Sletter i ${moduleInfo(m.addr).short}…`;
        try { const after = await source.clearBmwDtcs(m.addr); m.dtcs = after.dtcs; back += after.dtcs.length; }
        catch (e) { failed++; m.error = e.message; }
      }
    }));
    renderModules(last.modules, false);
    toast(`Slettet i ${targets.length - failed} av ${targets.length} styreenheter.` +
      (back ? ` ${back} kode(r) kom tilbake med en gang – de feilene er fortsatt der.` : "") +
      (failed ? ` ${failed} styreenhet(er) avviste slettingen.` : ""), 8000);
  });

  // Én BMW-kode med merkelapp og kort forklaring
  function bmwCodeHtml(d) {
    const st = udsStatusText(d.status), i = bmwDtcInfo(d.code);
    return `<li><span class="dtc-code">${d.code}</span><span class="tag ${st.key}">${st.text}</span>
      <p class="code-text"><b>${esc(i.kind)}.</b> ${esc(i.text)}${i.known ? "" : ` <i>Nøyaktig forklaring mangler.</i>`}</p></li>`;
  }
  const isActive = (d) => udsStatusText(d.status).key === "aktiv";

  function renderModules(res, cancelled) {
    last.modules = res;
    const nAct = (m) => m.dtcs.filter(isActive).length;
    const active = res.reduce((s, m) => s + nAct(m), 0), all = res.reduce((s, m) => s + m.dtcs.length, 0);
    $("scanInfo").textContent = `${cancelled ? "Avbrutt · " : ""}Lest kl. ${timeNow()} · ${res.length} styreenheter svarte · Aktive feil nå: ${active} · Andre: ${all - active}`;
    $("copyDtcBtn").hidden = $("copyDtcNote").hidden = !res.length;
    last.modulesInfo = { time: new Date(), cancelled: !!cancelled };
    $("moduleNote").hidden = !res.some(m => m.dtcs.length);
    $("clearAllModulesBtn").hidden = !res.some(m => m.dtcs.length);
    $("clearAllNote").hidden = $("clearAllModulesBtn").hidden;
    const sorted = res.slice().sort((a, b) => nAct(b) - nAct(a) || b.dtcs.length - a.dtcs.length || a.addr - b.addr);
    $("moduleList").innerHTML = sorted.map(m => {
      const info = moduleInfo(m.addr);
      const n = m.dtcs.length;
      const state = m.error ? `<span class="tag historikk">Ingen data</span>`
        : nAct(m) ? `<span class="tag aktiv">${nAct(m)} aktiv${nAct(m) > 1 ? "e" : ""}</span>`
        : n ? `<span class="tag historikk">${n} eldre</span>` : `<span class="tag ok">OK</span>`;
      const act = m.dtcs.filter(isActive), old = m.dtcs.filter(d => !isActive(d));
      const codes = n ? (act.length ? `<ul class="module-codes">${act.map(bmwCodeHtml).join("")}</ul>` : "") +
        (old.length ? `<details class="old-codes"><summary>Vis ${old.length} ${old.length > 1 ? "andre koder" : "annen kode"}</summary><ul class="module-codes">${old.map(bmwCodeHtml).join("")}</ul></details>` : "") : (m.error ? `<p class="muted small">${esc(m.error)}</p>` : "");
      return `<li class="module ${nAct(m) ? "has-faults" : ""}">
        <div class="module-head"><span class="module-short">${esc(info.short)}</span>
        <span class="dtc-main"><div class="dtc-title">${esc(info.name)}</div><div class="dtc-system">Adresse 0x${hex2(m.addr)}</div></span>${state}</div>
        ${codes}${n && m.addr === 0x01 ? `<a class="module-guide" href="#guide-sbe">Airbaglampe? Se veiledning for setesensor ›</a>` : ""}
        ${n && window.OBD.canClearModule(m.addr) ? `<button class="btn danger small block clear-module" data-clear="${m.addr}">Slett feilkoder i ${esc(info.short)}</button>` : ""}</li>`;
    }).join("") || `<li class="card muted">Ingen styreenheter svarte.</li>`;
  }

  /* ---------------------------------------------------------------
   * DETALJARK (forklaring av feilkode)
   * ------------------------------------------------------------- */
  document.addEventListener("click", e => {
    const item = e.target.closest(".dtc-item");
    if (item) openSheet(item.dataset.code);
  });

  function structureHtml(code) {
    const s = explainDtcStructure(code);
    if (!s) return "";
    return `<div class="structure">
      <div><b>${s.code[0]}</b><span>${s.system}</span></div>
      <div><b>${s.code[1]}</b><span>${s.type}</span></div>
      <div><b>${s.code[2]}</b><span>${s.subsystem}</span></div>
      <div><b>${s.code.slice(3)}</b><span>Den spesifikke feilen</span></div>
    </div>`;
  }

  function openSheet(code) {
    const e = DB[code];
    let html = `<div class="code-big">${esc(code)}</div>`;
    if (e) {
      html += `<h3 id="sheetTitle">${e.title}</h3>
        <div class="meta"><span class="sev ${e.severity}">Alvorlighet: ${e.severity}</span><span class="pill">${e.system}</span></div>`;
      if (e.description) html += `<h4>Hva betyr det?</h4><p>${e.description}</p>`;
      if (e.causes && e.causes.length) html += `<h4>Mulige årsaker</h4><ul>${e.causes.map(c => `<li>${c}</li>`).join("")}</ul>`;
      if (e.action) html += `<h4>Hva bør du gjøre?</h4><div class="action-box">${e.action}</div>`;
    } else {
      html += `<h3 id="sheetTitle">Ukjent kode</h3>
        <p class="muted">Denne koden finnes ikke i databasen ennå. Oppbygningen av koden sier likevel noe om hvor feilen ligger:</p>`;
    }
    html += `<h4>Slik leses koden</h4>${structureHtml(code)}`;
    showSheet(html);
  }

  function showSheet(html) {
    $("sheetBody").innerHTML = html;
    $("sheet").hidden = false;
    $("sheetBackdrop").hidden = false;
    $("sheetClose").focus();
  }
  function closeSheet() {
    $("sheet").hidden = true;
    $("sheetBackdrop").hidden = true;
  }
  $("sheetClose").addEventListener("click", closeSheet);
  $("sheetBackdrop").addEventListener("click", closeSheet);
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

  /* ---------------------------------------------------------------
   * LIVE-DATA
   * ------------------------------------------------------------- */
  function liveRow(p, fav) {
    const d = PIDS[p];
    return `<li class="live-row" data-pid="${p}">
      <button class="star ${fav ? "on" : ""}" data-star="${p}" aria-label="${fav ? "Fjern fra favoritter" : "Legg til i favoritter"}">★</button>
      <span class="live-name">${esc(d.name)}</span>
      <span class="live-val"><b>${formatPid(p, last.values[p])}</b> <small>${d.unit}</small></span>
    </li>`;
  }

  function renderLive() {
    const known = supported.filter(p => PIDS[p]);
    if (!connected || !known.length) {
      $("liveGroups").innerHTML = `<div class="card muted">${connected ? "Bilen rapporterte ingen kjente målinger." : "Koble til adapteren for å se live-data."}</div>`;
      return;
    }
    const fav = favorites().filter(p => known.includes(p));
    let html = "";
    if (fav.length) html += `<div class="group"><div class="group-head"><span class="label">Favoritter</span></div><ul class="live-list">${fav.map(p => liveRow(p, true)).join("")}</ul></div>`;
    Object.keys(PID_GROUPS).forEach(g => {
      const list = known.filter(p => PIDS[p].group === g && !fav.includes(p));
      if (list.length) html += `<div class="group"><div class="group-head"><span class="label">${PID_GROUPS[g]}</span></div><ul class="live-list">${list.map(p => liveRow(p, false)).join("")}</ul></div>`;
    });
    $("liveGroups").innerHTML = html;
    $("liveInfo").textContent = `${known.length} målinger støttes av bilen. Trykk på stjernen for å flytte en måling til toppen.`;
  }

  function updateLiveValues(vals) {
    Object.keys(vals).forEach(p => {
      const el = document.querySelector(`.live-row[data-pid="${p}"] .live-val b`);
      if (el) el.textContent = formatPid(Number(p), vals[p]);
    });
  }

  $("liveGroups").addEventListener("click", e => {
    const b = e.target.closest("[data-star]");
    if (!b) return;
    const p = Number(b.dataset.star);
    let fav = favorites();
    fav = fav.includes(p) ? fav.filter(x => x !== p) : [...fav, p];
    store.set("favPids", fav.join(","));
    renderLive();
  });

  /* ---------------------------------------------------------------
   * BILINFO
   * ------------------------------------------------------------- */
  function kv(rows) {
    return rows.filter(r => r[1] !== undefined && r[1] !== null && r[1] !== "")
      .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("") || `<dt class="muted">Ingen data ennå</dt><dd></dd>`;
  }

  function renderVehicle() {
    const i = last.info;
    const vin = i && i.vin;
    const dec = decodeVin(vin);
    $("vehicleKv").innerHTML = kv([
      ["VIN (understellsnummer)", vin || (i ? "Ikke tilgjengelig" : "")],
      ["Produsent", dec && dec.maker],
      ["Årsmodell (fra VIN)", dec && dec.year],
      ["Drivstoff", last.values[0x51]],
      ["Kilometerstand", last.values[0xA6] != null ? formatPid(0xA6, last.values[0xA6]) + " km" : ""],
      ["Styreenhet(er)", i && i.ecuNames.join(", ")],
      ["Programvare-ID", i && i.calIds.join(", ")]
    ]);
  }

  function renderConnKv() {
    const i = last.info;
    $("connKv").innerHTML = kv([
      ["Datakilde", source.name],
      ["Status", connected ? "Tilkoblet" : "Ikke tilkoblet"],
      ["Adapter", i && i.adapter],
      ["Protokoll", i && i.protocol],
      ["Batterispenning", last.voltage != null ? last.voltage.toFixed(1).replace(".", ",") + " V" : ""],
      ["Støttede målinger", connected ? String(supported.filter(p => PIDS[p]).length) : ""],
      ["Skanning av styreenheter", connected ? (source.canScanModules() ? "Mulig (D-CAN)" : "Ikke mulig på denne bilen") : ""]
    ]);
  }

  function renderMonitors() {
    const st = last.status;
    if (!st) { $("monitorList").innerHTML = ""; return; }
    const head = `<li class="monitor ${st.mil ? "bad" : "good"}"><span>Motorlampe</span><b>${st.mil ? "Tent" : "Av"}</b></li>`;
    $("monitorList").innerHTML = head + st.monitors.map(m =>
      `<li class="monitor ${m.complete ? "good" : "wait"}"><span>${esc(m.name)}</span><b>${m.complete ? "Klar" : "Ikke klar"}</b></li>`).join("");
    const notReady = st.monitors.filter(m => !m.complete).length;
    $("readinessInfo").textContent = notReady === 0
      ? "Alle utslippstester er ferdige. Bilen er klar for EU-kontroll med tanke på OBD."
      : `${notReady} av ${st.monitors.length} tester er ikke ferdige. Kjør bilen jevnt både i by og på landevei i noen dager, så blir de klare.`;
  }

  async function readInfo() {
    if (needConnection()) return;
    await withSpinner($("readInfoBtn"), "Leser…", () => withPause(async () => {
      try {
        last.info = await source.readVehicleInfo();
        last.status = await source.readStatus();
        const extra = [0x51, 0xA6].filter(p => source.kind === "sim" || supported.includes(p));
        Object.assign(last.values, await source.readPids(extra));
        last.voltage = await source.readVoltage();
        renderVehicle(); renderConnKv(); renderStatusBadges();
        $("infoReadInfo").textContent = `Lest kl. ${timeNow()}`;
      } catch (e) { toast(e.message, 5000); }
    }));
  }
  $("readInfoBtn").addEventListener("click", readInfo);


  /* ---------------------------------------------------------------
   * BATTERITEST (høyvoltsbatteri, BMW SME)
   * ------------------------------------------------------------- */
  const gSoh = createGauge($("gaugeSoh"), {
    min: 0, max: 100, unit: "%", name: "Batterihelse (SoH)",
    ticks: [0, 25, 50, 75, 100],
    tickLabel: t => t,
    zones: [{ from: 0, to: 70 }],
    format: v => Math.round(v),
    status: (v) => v >= 95 ? { cls: "good", text: "Utmerket" } : v >= 90 ? { cls: "good", text: "God" }
      : v >= 80 ? { cls: "warn", text: "Normal slitasje" } : v >= 70 ? { cls: "warn", text: "Svekket" } : { cls: "crit", text: "Bør sjekkes" }
  });

  const batKwhInput = $("batNetKwh");
  batKwhInput.value = store.get("batNetKwh");
  batKwhInput.addEventListener("input", () => { store.set("batNetKwh", batKwhInput.value.trim()); if (last.battery) renderBattery(); });
  const netKwh = () => parseFloat((batKwhInput.value || "80.7").replace(",", ".")) || 80.7;

  const f = (x, d) => x.toLocaleString("nb-NO", { minimumFractionDigits: d, maximumFractionDigits: d });

  async function batteryTest() {
    if (needConnection()) return;
    if (!source.canScanModules()) {
      toast("Batteritesten krever D-CAN (BMW fra ca. 2007).", 5000);
      return;
    }
    const bar = $("batProgress");
    bar.hidden = false;
    await withSpinner($("batTestBtn"), "Tester batteriet…", () => withPause(async () => {
      try {
        const dids = Object.keys(BATTERY_DIDS).map(Number);
        const raw = await source.readBmwData(SME_ADDR, dids, (i, n) => {
          bar.firstElementChild.style.width = (i / n * 100) + "%";
          $("batInfo").textContent = `Leser fra batteristyringen (${i} av ${n})…`;
        });
        if (!raw.responded) {
          last.battery = null;
          $("batResult").hidden = true;
          $("batInfo").textContent = "Batteristyringen (SME) svarte ikke. Er dette en elbil eller ladbar hybrid, og er tenningen på?";
          return;
        }
        last.battery = { raw, time: new Date() };
        $("batInfo").textContent = `Testet kl. ${timeNow()}`;
        renderBattery();
      } catch (e) {
        toast(e.message, 6000);
        $("batInfo").textContent = "Testen ble ikke fullført.";
      } finally { bar.hidden = true; }
    }));
  }
  $("batTestBtn").addEventListener("click", batteryTest);

  function renderBattery() {
    const raw = last.battery.raw;
    const v = decodeBattery(raw.dids);
    const a = assessBattery(v, netKwh());
    if (raw.dtcs.length && (a.overall === "good" || a.overall === "unknown")) a.overall = "warn";
    last.battery.values = v; last.battery.assessment = a;
    $("batResult").hidden = false;

    gSoh(v.soh == null ? null : v.soh, { connected: true });

    const headline = { good: "Batteriet ser friskt ut", warn: raw.dtcs.length && !a.items.some(i => i.level === "warn" || i.level === "crit") ? "Batteriet ser friskt ut, men har feilkoder" : "Batteriet bør følges med på", crit: "Batteriet bør sjekkes av verksted", unknown: "Fikk ikke nok data til en vurdering" }[a.overall];
    $("batVerdict").className = "card verdict " + a.overall;
    $("batVerdict").innerHTML = `<h3>${headline}</h3>` + a.items.map(i =>
      `<div class="verdict-item ${i.level}"><i></i><div><b>${esc(i.key)}</b>${esc(i.text)}</div></div>`).join("") +
      (raw.dtcs.length ? `<div class="verdict-item crit"><i></i><div><b>Feilkoder</b>Batteristyringen har ${raw.dtcs.length} feilkode(r). Se under.</div></div>` : "");

    $("batKv").innerHTML = kv([
      ["Restkapasitet (SoH)", v.soh != null ? f(v.soh, v.soh % 1 ? 1 : 0) + " %" : ""],
      ["Energi nå / maks", v.energyNow != null && v.energyMax != null ? `${f(v.energyNow, 1)} / ${f(v.energyMax, 1)} kWh` : ""],
      ["Beregnet brukbar kapasitet", v.soh != null ? f(netKwh() * v.soh / 100, 1) + " kWh" : ""],
      ["Ladenivå (som i bilens display)", v.socUsable != null ? "ca. " + f(v.socUsable, 0) + " %" : ""],
      ["Ladenivå for hele batteriet (SoC)", v.soc != null ? f(v.soc, 1) + " %" : ""],
      ["Ladevindu (min–maks)", v.socMin != null && v.socMax != null ? f(v.socMin, 0) + "–" + f(v.socMax, 0) + " %" : ""],
      ["Batterispenning", v.packV != null ? f(v.packV, 1) + " V" : ""],
      ["Strøm", v.current != null ? f(v.current, 1) + " A" : ""],
      ["Effekt", v.powerKw != null ? f(v.powerKw, 1) + " kW" : ""],
      ["Laveste celle", v.cellMin != null ? f(v.cellMin, 3) + " V" : ""],
      ["Høyeste celle", v.cellMax != null ? f(v.cellMax, 3) + " V" : ""],
      ["Forskjell mellom celler", v.spreadMv != null ? v.spreadMv + " mV" : ""],
      ["Snitt cellespenning", v.cellAvg != null ? f(v.cellAvg, 3) + " V" : ""],
      ["Cellekapasitet (min / snitt / maks)", v.capMin != null ? `${f(v.capMin, 1)} / ${f(v.capAvg, 1)} / ${f(v.capMax, 1)} Ah` : ""],
      ["Temperatur (min / maks)", v.tMin != null ? `${f(v.tMin, 1)} / ${f(v.tMax, 1)} °C` : ""],
      ["Temperatur snitt", v.tAvg != null ? f(v.tAvg, 1) + " °C" : ""]
    ]);

    renderCells(v);

    $("batDtcs").innerHTML = raw.dtcs.length
      ? `<ul class="module-codes">${raw.dtcs.map(bmwCodeHtml).join("")}</ul>`
      : `<p class="muted">${raw.dtcError ? esc(raw.dtcError) : "Ingen feilkoder."}</p>`;

    $("batRaw").innerHTML = Object.keys(BATTERY_DIDS).map(Number).map(did => {
      const r = raw.dids[did] || {};
      const val = r.bytes ? (r.bytes.map(hex2).join(" ") || "(tomt)") : (r.error || "–");
      return `<dt>22 ${did.toString(16).toUpperCase()} · ${esc(BATTERY_DIDS[did].name)}</dt><dd>${esc(val)}</dd>`;
    }).join("");
  }

  // Spenning per celle: avvik fra snittet som stolper (36 per rad, samme skala), og en tabell med alle
  const mv = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + f(Math.abs(x), 1) + " mV";
  function renderCells(v) {
    const card = $("batCellsCard");
    card.hidden = !v.cells;
    if (!v.cells) return;
    const c = v.cells, PER = 36, W = 360, H = 84, mid = 38, half = 30;
    const dev = c.map(x => x === null ? null : (x - v.cellMean) * 1000);
    const scale = Math.max(5, Math.ceil(Math.max(...dev.map(x => Math.abs(x || 0))) / 5) * 5);
    $("batCellsInfo").textContent = `${c.length} celler. Snitt ${f(v.cellMean, 3)} V. Lavest er celle ${v.cellLow + 1} (${f(c[v.cellLow], 3)} V), høyest er celle ${v.cellHigh + 1} (${f(c[v.cellHigh], 3)} V).`;
    $("batCellsScale").textContent = `Stolpene viser avviket fra snittet. Full høyde er ${scale} mV. Trykk på en stolpe for å se cellen.`;
    let html = "";
    for (let s = 0; s < c.length; s += PER) {
      const n = Math.min(PER, c.length - s), step = W / PER;
      let g = `<line x1="0" x2="${W}" y1="${mid}" y2="${mid}" class="cell-base"/>`;
      for (let i = 0; i < n; i++) {
        const k = s + i, x = i * step + 1, d = dev[k];
        if (d === null) { g += `<text x="${x + 4}" y="${mid - 3}" class="cell-tick">?</text>`; continue; }
        const h = Math.max(1, Math.abs(d) / scale * half);
        g += `<rect x="${x}" y="${d >= 0 ? mid - h : mid}" width="${step - 2}" height="${h}" rx="1.5" class="cell-bar${k === v.cellLow || k === v.cellHigh ? " ext" : ""}" data-bar="${k}"/>`;
      }
      for (let i = 0; i < n; i++) if (i === 0 || (i + 1) % 6 === 0) g += `<text x="${i * step + step / 2}" y="${H - 3}" text-anchor="${i === 0 ? "start" : i === PER - 1 ? "end" : "middle"}" class="cell-tick">${s + i + 1}</text>`;
      html += `<svg viewBox="0 0 ${W} ${H}" data-start="${s}" data-n="${n}" role="img" aria-label="Avvik fra snittet for celle ${s + 1} til ${s + n}">${g}</svg>`;
    }
    $("batCellsChart").innerHTML = html;
    $("batCellsTable").innerHTML = c.map((x, i) =>
      `<li class="${i === v.cellLow || i === v.cellHigh ? "ext" : ""}"><span>${i + 1}</span><b>${x === null ? "–" : f(x, 3)}</b>${i === v.cellLow ? "<em>lavest</em>" : i === v.cellHigh ? "<em>høyest</em>" : ""}</li>`).join("");
    const pick = (k) => {
      $("batCellsChart").querySelectorAll(".sel").forEach(e => e.classList.remove("sel"));
      const bar = $("batCellsChart").querySelector(`[data-bar="${k}"]`);
      if (bar) bar.classList.add("sel");
      $("batCellPick").textContent = c[k] === null ? `Celle ${k + 1}: ingen verdi` : `Celle ${k + 1}: ${f(c[k], 3)} V (${mv(dev[k])} fra snittet)`;
    };
    $("batCellsChart").onpointerdown = $("batCellsChart").onpointermove = (e) => {
      const svg = e.target.closest("svg"); if (!svg) return;
      const r = svg.getBoundingClientRect();
      const i = Math.floor((e.clientX - r.left) / r.width * PER);
      if (i >= 0 && i < +svg.dataset.n) pick(+svg.dataset.start + i);
    };
    pick(v.cellLow);
  }

  function batteryReportLines() {
    const b = last.battery;
    if (!b || !b.values) return ["Høyvoltsbatteri: ikke testet"];
    const v = b.values, a = b.assessment;
    const L = ["HØYVOLTSBATTERI (testet " + b.time.toLocaleString("nb-NO") + ")"];
    a.items.forEach(i => L.push("  " + i.key + ": " + i.text));
    if (v.soc != null) L.push("  Ladenivå: " + f(v.soc, 1) + " %");
    if (v.energyNow != null && v.energyMax != null) L.push("  Energi: " + f(v.energyNow, 1) + " av " + f(v.energyMax, 1) + " kWh");
    if (v.packV != null) L.push("  Spenning: " + f(v.packV, 1) + " V");
    if (v.cellMin != null) L.push("  Celler: " + f(v.cellMin, 3) + "–" + f(v.cellMax, 3) + " V");
    if (v.socUsable != null) L.push("  Ladenivå som i displayet: ca. " + f(v.socUsable, 0) + " %");
    if (v.cells) {
      L.push(`  Per celle (${v.cells.length} celler, snitt ${f(v.cellMean, 3)} V, lavest nr. ${v.cellLow + 1}, høyest nr. ${v.cellHigh + 1}), i mV:`);
      for (let i = 0; i < v.cells.length; i += 12) L.push(`    ${i + 1}–${Math.min(i + 12, v.cells.length)}: ` + v.cells.slice(i, i + 12).map(x => x === null ? "–" : Math.round(x * 1000)).join(" "));
    }
    L.push("  Feilkoder SME: " + (b.raw.dtcs.length ? b.raw.dtcs.map(d => d.code + " (" + udsStatusText(d.status).text.toLowerCase() + ")").join(", ") : (b.raw.dtcError || "ingen")));
    L.push("  Rådata:");
    Object.keys(BATTERY_DIDS).map(Number).forEach(did => {
      const r = b.raw.dids[did] || {};
      L.push("    22" + did.toString(16).toUpperCase() + ": " + (r.bytes ? r.bytes.map(hex2).join(" ") : (r.error || "–")));
    });
    if (b.raw.diag) { L.push("  Teknisk:"); b.raw.diag.forEach(x => L.push("    " + x)); }
    return L;
  }

  $("batReportBtn").addEventListener("click", () => copyText(batteryReportLines().join("\n") + (source.kind === "sim" ? "\n(Data fra simulator)" : "")));

  /* ---------------------------------------------------------------
   * RAPPORT
   * ------------------------------------------------------------- */
  function buildReport() {
    const L = [];
    const i = last.info;
    L.push("DIAGNOSERAPPORT – " + new Date().toLocaleString("nb-NO"));
    L.push("Bil: " + ($("vehicleLine").textContent || "–"));
    if (i && i.vin) L.push("VIN: " + i.vin);
    if (last.values[0xA6] != null) L.push("Kilometerstand: " + formatPid(0xA6, last.values[0xA6]) + " km");
    if (last.voltage != null) L.push("Batterispenning: " + last.voltage.toFixed(1) + " V");
    if (i) L.push("Protokoll: " + i.protocol + " · Adapter: " + i.adapter);
    L.push("");
    if (last.status) {
      L.push("Motorlampe: " + (last.status.mil ? "TENT" : "av"));
      L.push("Beredskap: " + last.status.monitors.map(m => m.name + " " + (m.complete ? "OK" : "ikke klar")).join(", "));
      L.push("");
    }
    if (last.dtcs) {
      DTC_GROUPS.forEach(g => {
        const list = last.dtcs[g.key];
        L.push(g.title + " motorkoder: " + (list.length ? "" : "ingen"));
        list.forEach(c => L.push("  " + c + " – " + (DB[c] ? DB[c].title : "ukjent")));
      });
      if (last.freeze) {
        L.push("Fryseramme (" + last.freeze.dtc + "): " + Object.keys(last.freeze.values).map(Number)
          .map(p => PIDS[p].name + " " + formatPid(p, last.freeze.values[p]) + " " + PIDS[p].unit).join(", "));
      }
      L.push("");
    } else L.push("Motorkoder: ikke lest", "");
    if (last.modules) {
      L.push("Styreenheter (" + last.modules.length + " svarte):");
      last.modules.forEach(m => {
        const info = moduleInfo(m.addr);
        L.push("  " + info.short + " (0x" + hex2(m.addr) + ") " + info.name + ": " +
          (m.error ? "ingen data" : m.dtcs.length ? m.dtcs.map(d => d.code + " " + udsStatusText(d.status).text.toLowerCase()).join(", ") : "OK"));
      });
    } else L.push("Styreenheter: ikke skannet");
    L.push("", ...batteryReportLines());
    if (source.kind === "sim") L.push("", "(Data fra simulator)");
    return L.join("\n");
  }

  // Rapport med bare feilkoder (uten VIN). Statusbyten tas med, så tolkningen kan kontrolleres.
  function dtcReport() {
    const mods = last.modules || [], info = last.modulesInfo || {}, L = [];
    const all = mods.flatMap(m => m.dtcs), act = all.filter(isActive).length;
    L.push("FEILKODERAPPORT – " + (info.time || new Date()).toLocaleString("nb-NO") + " · app " + APP_VERSION + (info.cancelled ? " · AVBRUTT, ikke alle er sjekket" : ""));
    L.push("Bil: " + ($("vehicleLine").textContent || "–"));
    L.push(`Styreenheter som svarte: ${mods.length} · Aktive koder: ${act} · Andre: ${all.length - act}`);
    if (last.dtcs) DTC_GROUPS.forEach(g => L.push(g.title + " motorkoder: " + (last.dtcs[g.key].join(", ") || "ingen")));
    L.push("", "Kode [status] merkelapp");
    mods.slice().sort((a, b) => a.addr - b.addr).forEach(m => {
      L.push("0x" + hex2(m.addr) + " " + moduleInfo(m.addr).short + ": " + (m.error || (m.dtcs.length ? "" : "ingen koder")) +
        (m.rest ? " (OBS: " + m.rest + " byte til overs i svaret)" : ""));
      m.dtcs.forEach(d => L.push("  " + d.code + " [" + hex2(d.status) + "] " + udsStatusText(d.status).text.toLowerCase() + (bmwDtcInfo(d.code).known ? " – " + bmwDtcInfo(d.code).text : "")));
    });
    if (source.kind === "sim") L.push("", "(Data fra simulator)");
    return L.join("\n");
  }
  $("copyDtcBtn").addEventListener("click", () => copyText(dtcReport()));

  $("reportBtn").addEventListener("click", () => copyText(buildReport()));

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Rapporten er kopiert. Lim den inn i en melding eller e-post.");
    } catch (e) {
      showSheet(`<h3 id="sheetTitle">Diagnoserapport</h3><p class="muted">Kopiering ble blokkert. Merk teksten og kopier den manuelt.</p>
        <textarea class="report" readonly>${esc(text)}</textarea>`);
      const ta = document.querySelector(".report");
      ta.focus(); ta.select();
    }
  }


  /* ---------------------------------------------------------------
   * KODING (simulator + kodeliste for BimmerCode)
   * Appen sender ingen koding til bilen.
   * ------------------------------------------------------------- */
  const CAR = window.CODING.cars.e90;
  const drawTop = CarViz.createCar($("carViz"));
  // Ny WebGL-bil (studiolys, speilgulv). Faller tilbake til den enkle canvas-bilen uten WebGL.
  let car3d = null, PAINTS3D = Car3D.PAINTS;
  try { car3d = window.Car3DGL && Car3DGL.createCarGL($("car3d")); } catch (e) { car3d = null; }
  if (car3d) { PAINTS3D = Car3DGL.PAINTS; $("car3dWrap").classList.add("studio"); }
  else {
    const old = $("car3d"), fresh = old.cloneNode(false);   // ny canvas i tilfelle WebGL-konteksten ble opprettet
    old.replaceWith(fresh);
    car3d = Car3D.createCar3D(fresh);
  }
  const cssRgb = (rgb) => rgb.map(v => Math.round(v <= 1 ? v * 255 : v)).join(",");
  const drawCar = (st) => { drawTop(st); car3d.set(st); };
  let viewMode = store.get("carView") || "3d";
  function setViewMode(m) {
    viewMode = m; store.set("carView", m);
    $("car3dWrap").hidden = m !== "3d"; $("carViz").hidden = m === "3d";
    document.querySelectorAll("#viewMode button").forEach(b => b.classList.toggle("active", b.dataset.mode === m));
    update3dLoop();
  }
  function update3dLoop() { if (currentView === "koding" && viewMode === "3d") car3d.start(); else car3d.stop(); }
  $("viewMode").addEventListener("click", e => { const b = e.target.closest("[data-mode]"); if (b) setViewMode(b.dataset.mode); });
  $("camViews").addEventListener("click", e => { const b = e.target.closest("[data-cam]"); if (b) car3d.view(b.dataset.cam); });
  const paintKey = store.get("carPaint") || "sølv";
  $("paints").innerHTML = Object.entries(PAINTS3D).map(([k, p]) =>
    `<button data-paint="${k}" title="${p.name}" aria-label="Farge ${p.name}" class="${k === paintKey ? "active" : ""}" style="background:rgb(${cssRgb(p.rgb)})"></button>`).join("");
  car3d.setPaint(paintKey);
  $("paints").addEventListener("click", e => {
    const b = e.target.closest("[data-paint]"); if (!b) return;
    store.set("carPaint", b.dataset.paint); car3d.setPaint(b.dataset.paint);
    document.querySelectorAll("#paints button").forEach(x => x.classList.toggle("active", x === b));
  });
  const drawCluster = CarViz.createCluster($("clusterViz"));
  const enabled = new Set(store.get("codingOn").split(",").filter(Boolean));
  const on = (id) => enabled.has(id);
  const cs = { locked: true, mirrorsFolded: false, windows: 0, angelEyes: 0, lowBeam: false, tail: false,
    indicatorLeft: false, indicatorRight: false, ignition: false, speed: 0, rpm: 0, lcd: "" };
  let driving = false, animBusy = false;
  $("codingCar").textContent = CAR.name;

  function drawAll() {
    cs.lcd = !cs.ignition ? "" : cs.testMenu ? "88°C 14,2V" : on("digitalSpeed") ? `${Math.round(cs.speed)} km/t` : "84 213 km";
    drawCar(cs); drawCluster(cs);
    const chips = [
      [cs.locked ? "Låst" : "Ulåst", cs.locked ? "ok" : "warn"],
      [cs.ignition ? "Tenning på" : "Tenning av", cs.ignition ? "ok" : ""],
      [cs.windows ? "Vinduer åpne" : "Vinduer lukket", cs.windows ? "warn" : ""],
      [cs.mirrorsFolded ? "Speil inne" : "Speil ute", ""],
      [Math.round(cs.speed) + " km/t", ""]
    ];
    $("carChips").innerHTML = chips.map(([t, c]) => `<span class="chip ${c}">${t}</span>`).join("");
  }
  const simLog = (msg) => { $("simLog").textContent = msg; };

  function beep() {
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      const ac = beep.ac || (beep.ac = new A()); const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 2400; g.gain.value = 0.08; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.12);
    } catch (e) { /* lyd ikke tilgjengelig */ }
  }

  async function flash(times, left, right) {
    for (let i = 0; i < times; i++) {
      cs.indicatorLeft = left; cs.indicatorRight = right; drawAll(); await sleep(380);
      cs.indicatorLeft = cs.indicatorRight = false; drawAll(); await sleep(320);
    }
  }
  async function animate(key, to, ms) {
    const from = cs[key], steps = Math.max(1, Math.round(ms / 50));
    for (let i = 1; i <= steps; i++) { cs[key] = from + (to - from) * i / steps; drawAll(); await sleep(50); }
  }

  const SIM = {
    async lock() {
      if (cs.ignition) return simLog("Slå av tenningen før du låser.");
      if (cs.locked) return simLog("Bilen er allerede låst.");
      const msg = ["Bilen er låst."];
      cs.locked = true; drawAll();
      if (on("mirrorFold")) { cs.mirrorsFolded = true; msg.push("Speilene felles inn."); }
      if (on("lockBeep")) { msg.push("Pip!"); beep(); }
      if (on("flashLock")) { msg.push("1 bekreftelsesblink."); simLog(msg.join(" ")); await flash(1, true, true); }
      if (cs.windows > 0) {
        if (on("comfortClose")) { msg.push("Vinduene lukkes (komfortlukking)."); simLog(msg.join(" ")); await animate("windows", 0, 1500); }
        else msg.push("Vinduene står åpne – uten koding må de lukkes med nøkkelen i tenningen.");
      }
      if (on("followMe")) {
        msg.push("Lysene står på en stund (følg meg hjem).");
        simLog(msg.join(" ")); cs.lowBeam = true; cs.tail = true; drawAll(); await sleep(3500);
        cs.lowBeam = false; cs.tail = false;
      }
      simLog(msg.join(" ")); drawAll();
    },
    async unlock() {
      if (!cs.locked) return simLog("Bilen er allerede låst opp.");
      cs.locked = false; cs.mirrorsFolded = false; drawAll();
      const msg = [on("unlockAll") ? "Alle dører er låst opp." : "Bare førerdøren er låst opp (trykk en gang til for resten)."];
      if (on("flashLock")) { msg.push("2 bekreftelsesblink."); simLog(msg.join(" ")); await flash(2, true, true); }
      if (on("comfortOpen") && !cs.windows) { msg.push("Du holder inne knappen: vinduene åpnes (komfortåpning)."); simLog(msg.join(" ")); await animate("windows", 1, 1500); }
      simLog(msg.join(" "));
    },
    async start() {
      if (cs.ignition) {
        driving = false;
        Object.assign(cs, { ignition: false, angelEyes: 0, lowBeam: false, tail: false, rpm: 0, speed: 0, testMenu: false });
        let m = "Motoren er stoppet.";
        if (on("autoUnlock") && cs.locked) { cs.locked = false; m += " Dørene låses opp automatisk."; }
        drawAll(); return simLog(m);
      }
      if (cs.locked) return simLog("Lås opp bilen først.");
      cs.ignition = true;
      if (on("angelDrl")) { cs.angelEyes = 1; cs.lowBeam = false; cs.tail = on("tailDrl"); } else { cs.angelEyes = 0.5; cs.lowBeam = true; cs.tail = true; }
      const msg = ["Motoren går.", on("angelDrl") ? "Englelysene er kjørelys" + (on("tailDrl") ? " sammen med baklysene." : " (baklysene er av).") : "Nærlyset er kjørelys."];
      if (on("kombiTest")) { cs.testMenu = true; msg.push("Testmenyen viser kjølevæske og spenning."); }
      if (on("digitalSpeed")) msg.push("Displayet viser farten digitalt.");
      simLog(msg.join(" ")); drawAll();
      if (on("needleSweep")) {
        simLog(msg.join(" ") + " Nålesveip!");
        cs.rpm = 7000; cs.speed = 260; drawAll(); await sleep(650);
        cs.rpm = 0; cs.speed = 0; drawAll(); await sleep(500);
      }
      cs.rpm = 780; drawAll();
    },
    async drive() {
      if (!cs.ignition) return simLog("Start bilen først.");
      if (driving) {
        driving = false; simLog("Bilen bremser ned.");
        await Promise.all([animate("speed", 0, 1500), animate("rpm", 780, 1500)]);
        return simLog("Bilen står stille.");
      }
      driving = true;
      simLog("Bilen kjører…");
      for (let v = cs.speed; v <= 50 && driving; v += 2) {
        cs.speed = v; cs.rpm = 900 + v * 30; drawAll();
        if (v >= 16 && !cs.locked && on("autoLock")) { cs.locked = true; drawAll(); simLog("Dørene låste seg automatisk ved 15 km/t."); }
        await sleep(80);
      }
      if (driving && !cs.locked) simLog("Bilen kjører i 50 km/t. Dørene er ulåst (ingen automatisk låsing).");
      else if (driving) simLog("Bilen kjører i 50 km/t med låste dører.");
    },
    async blink() {
      if (!cs.ignition) return simLog("Slå på tenningen først.");
      const n = on("comfortBlink5") ? 5 : 3;
      const msg = [`Lett trykk på blinkhendelen: ${n} blink.`];
      const eyes = cs.angelEyes;
      if (eyes && !on("angelNoDim")) { cs.angelEyes = eyes * 0.35; msg.push("Englelyset dempes mens det blinker."); }
      else if (eyes) msg.push("Englelyset lyser fullt.");
      if (on("fogCorner") && cs.speed < 40) { cs.lowBeam = true; msg.push("Tåkelyset lyser opp i svingen."); }
      simLog(msg.join(" "));
      const beamBefore = cs.lowBeam;
      await flash(n, true, false);
      cs.angelEyes = eyes; if (on("fogCorner")) cs.lowBeam = on("angelDrl") ? false : true; drawAll();
      void beamBefore;
    },
    async windows() {
      if (cs.windows) return simLog("Vinduene er allerede åpne.");
      await animate("windows", 1, 800);
      simLog("Vinduene er åpne. Lås bilen for å se om de lukkes.");
    }
  };

  $("simButtons").addEventListener("click", async e => {
    const b = e.target.closest("[data-sim]");
    if (!b || animBusy) return;
    animBusy = true;
    document.querySelectorAll("#simButtons .btn").forEach(x => { x.disabled = true; });
    try { await SIM[b.dataset.sim](); } finally {
      animBusy = false;
      document.querySelectorAll("#simButtons .btn").forEach(x => { x.disabled = false; });
    }
    // Kjøring kan stanses mens den pågår
  });

  function renderCoding() {
    $("codeList").innerHTML = CAR.options.map(o => `
      <li class="code-item ${on(o.id) ? "on" : ""}">
        <div class="code-top">
          <div class="dtc-main"><div class="dtc-title">${esc(o.title)}</div><div class="dtc-system"><span class="tag">${esc(o.module)}</span></div></div>
          <label class="switch" aria-label="${esc(o.title)}"><input type="checkbox" data-code="${o.id}" ${on(o.id) ? "checked" : ""}><span></span></label>
        </div>
        <p>${esc(o.desc)}</p>
        ${o.needs ? `<p class="needs">${esc(o.needs)}</p>` : ""}
        ${o.note ? `<p class="needs">${esc(o.note)}</p>` : ""}
      </li>`).join("");
    const chosen = CAR.options.filter(o => on(o.id));
    $("codePlan").innerHTML = chosen.length
      ? `<ol class="plan-list">${chosen.map(o => `<li>${esc(o.title)}<small>BimmerCode: ${esc(o.module)} → se etter «${esc(o.search)}»</small></li>`).join("")}</ol>
         <p class="muted small" style="margin-top:10px">Før du koder: koble til batterilader, ta backup i BimmerCode, og gjør én endring om gangen.</p>`
      : `<p class="muted">Ingen kodinger valgt ennå.</p>`;
    $("blockedList").innerHTML = CAR.blocked.map(b => `<li><strong>${esc(b.title)}</strong><small>${esc(b.why)}</small>${b.guide ? `<a href="#guide-${b.guide}">Se veiledning for å fikse feilen i stedet ›</a>` : ""}</li>`).join("");
  }

  $("codeList").addEventListener("change", e => {
    const id = e.target.dataset.code;
    if (!id) return;
    if (e.target.checked) enabled.add(id); else enabled.delete(id);
    store.set("codingOn", [...enabled].join(","));
    renderCoding(); drawAll(); setViewMode(viewMode);
    const o = CAR.options.find(x => x.id === id);
    simLog(e.target.checked ? `«${o.title}» er slått på i simulatoren. Prøv knappene over.` : `«${o.title}» er slått av.`);
  });

  $("copyPlanBtn").addEventListener("click", () => {
    const chosen = CAR.options.filter(o => on(o.id));
    if (!chosen.length) return toast("Slå på minst én koding først.");
    copyText(["KODELISTE – " + CAR.name, "Før du starter: batterilader, backup i BimmerCode, én endring om gangen.", "",
      ...chosen.map((o, i) => `${i + 1}. ${o.title}\n   BimmerCode: ${o.module} → «${o.search}»${o.needs ? "\n   " + o.needs : ""}`)].join("\n"));
  });

  /* ---------------------------------------------------------------
   * EKTE KODING (v1.7): 1 backup → 2 lær fra før/etter → 3 skriv
   * Sperrene ligger i ObdSource.writeCoding() og OBD.canWriteCoding().
   * ------------------------------------------------------------- */
  const { CODING_WRITE_ADDRS, diffBackups, hex2: h2 } = window.OBD;
  const loadJson = (k, d) => { try { return JSON.parse(store.get(k)) || d; } catch (e) { return d; } };
  let backups = loadJson("codingBackups", []);
  let patches = loadJson("codingPatches", {});
  const saveBackups = () => store.set("codingBackups", JSON.stringify(backups));
  const savePatches = () => store.set("codingPatches", JSON.stringify(patches));
  const fmtTime = (t) => new Date(t).toLocaleString("nb-NO", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const hexStr = (a) => (a || []).map(h2).join(" ");
  const bin8 = (n) => n === undefined ? "–" : n.toString(2).padStart(8, "0");
  let pendingLearn = null;

  function codingLog(lines) {
    const el = $("codingLog");
    el.hidden = !lines;
    el.textContent = lines ? lines.join("\n") : "";
  }

  // To trykk på knapper i lister (data-arm)
  let armedKey = null, armTimer;
  function secondTap(btn, text) {
    const key = btn.dataset.arm;
    if (armedKey !== key) {
      armedKey = key;
      const orig = btn.textContent;
      btn.dataset.orig = orig;
      btn.textContent = text;
      clearTimeout(armTimer);
      armTimer = setTimeout(() => { armedKey = null; btn.textContent = orig; }, 4000);
      return false;
    }
    clearTimeout(armTimer); armedKey = null;
    if (btn.dataset.orig) btn.textContent = btn.dataset.orig;
    return true;
  }

  function renderRealCoding() {
    $("simExternalBtn").hidden = source.kind !== "sim";
    $("backupList").innerHTML = backups.length ? backups.slice().reverse().map(b => {
      const mods = Object.keys(b.modules).map(a => moduleInfo(+a).short).join(", ");
      return `<li><strong>${esc(b.name)}</strong> <span class="muted small">${esc(fmtTime(b.time))}${b.vin ? " · " + esc(b.vin) : ""}</span>
        <div class="muted small">${esc(mods || "ingen styreenheter svarte")}</div>
        <div class="row-btns">
          <button class="btn ghost" data-bk-copy="${b.id}">Kopier</button>
          <button class="btn ghost" data-arm="restore-${b.id}" data-bk-restore="${b.id}">Skriv tilbake</button>
          <button class="btn ghost" data-arm="del-${b.id}" data-bk-del="${b.id}">Slett</button>
        </div></li>`;
    }).join("") : `<li class="muted small">Ingen backup ennå.</li>`;

    const opts = (sel, list, keep) => { const v = sel.value; sel.innerHTML = list; if (keep && [...sel.options].some(o => o.value === v)) sel.value = v; };
    opts($("learnOption"), CAR.options.map(o => `<option value="${o.id}">${esc(o.title)} (${esc(o.module)})</option>`).join(""), true);
    const bl = backups.slice().reverse().map(b => `<option value="${b.id}">${esc(b.name)} – ${esc(fmtTime(b.time))}</option>`).join("") || `<option value="">Ingen backup</option>`;
    opts($("learnBefore"), bl, true); opts($("learnAfter"), bl, true);
    if (backups.length > 1 && $("learnBefore").value === $("learnAfter").value) {
      $("learnAfter").value = backups[backups.length - 1].id; $("learnBefore").value = backups[backups.length - 2].id;
    }

    const learned = Object.values(patches);
    $("learnedList").innerHTML = learned.length ? learned.map(p => `
      <li><strong>${esc(p.title)}</strong>
        <div class="muted small">${esc(moduleInfo(p.addr).short)} · ${p.blocks.length} blokk(er) · lært ${esc(fmtTime(p.time))}${p.vin ? " · " + esc(p.vin) : ""}</div>
        <div class="row-btns">
          <button class="btn" data-arm="on-${p.optionId}" data-pt-on="${p.optionId}">Kod inn</button>
          <button class="btn ghost" data-arm="off-${p.optionId}" data-pt-off="${p.optionId}">Angre (tilbake til før)</button>
          <button class="btn ghost" data-arm="forget-${p.optionId}" data-pt-forget="${p.optionId}">Glem</button>
        </div></li>`).join("")
      : `<li class="muted small">Ingen lærte kodinger ennå. Gjør steg 1 og 2 først.</li>`;
  }

  // Steg 1: backup
  $("backupBtn").addEventListener("click", async () => {
    if (needConnection()) return;
    const bar = $("backupProgress");
    bar.hidden = false;
    try {
      const res = await withSpinner($("backupBtn"), "Leser kodingen…", () => withPause(() =>
        source.readCoding(CODING_WRITE_ADDRS, (i, n) => { bar.firstElementChild.style.width = Math.round(i / n * 100) + "%"; })));
      const n = Object.keys(res.modules).length;
      if (!n) { toast("Ingen styreenheter svarte med koding. Send meg gjerne en skjermdump.", 6000); return; }
      const b = { id: String(Date.now()), name: "Backup " + (backups.length + 1), time: Date.now(), vin: (last.info && last.info.vin) || "", modules: res.modules };
      backups.push(b);
      if (backups.length > 20) backups = backups.slice(-20);
      saveBackups();
      renderRealCoding();
      toast(`Backup lagret: ${n} styreenhet(er).`);
    } catch (e) { toast(e.message, 6000); } finally { bar.hidden = true; }
  });

  $("backupList").addEventListener("click", async e => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const find = (id) => backups.find(b => b.id === id);
    if (btn.dataset.bkCopy) {
      const b = find(btn.dataset.bkCopy);
      copyText(["KODEBACKUP – " + b.name + " – " + new Date(b.time).toISOString() + (b.vin ? " – " + b.vin : ""),
        ...Object.entries(b.modules).flatMap(([a, m]) => [moduleInfo(+a).short + " (0x" + h2(+a) + ")  ident: " + hexStr(m.ident),
          ...Object.entries(m.blocks).map(([r, d]) => "  " + r + ": " + hexStr(d))])].join("\n"));
    }
    if (btn.dataset.bkDel) {
      if (!secondTap(btn, "Trykk igjen for å slette")) return;
      backups = backups.filter(b => b.id !== btn.dataset.bkDel); saveBackups(); renderRealCoding();
    }
    if (btn.dataset.bkRestore) {
      if (!secondTap(btn, "Trykk igjen for å skrive tilbake")) return;
      const b = find(btn.dataset.bkRestore);
      const jobs = Object.entries(b.modules).filter(([a]) => window.OBD.canWriteCoding(+a)).map(([a, m]) => ({
        addr: +a, ident: m.ident, blocks: Object.entries(m.blocks).map(([read, d]) => ({ read, from: null, to: d }))
      }));
      await runWrite(btn, jobs, "Backupen er skrevet tilbake");
    }
  });

  // Steg 2: lær
  $("simExternalBtn").addEventListener("click", () => {
    if (source.kind !== "sim") return;
    const o = CAR.options.find(x => x.id === $("learnOption").value);
    source.simulateExternalCoding(o.id, o.module);
    toast(`Simulert: «${o.title}» er endret i bilen. Ta en ny backup.`);
  });

  $("learnBtn").addEventListener("click", () => {
    const before = backups.find(b => b.id === $("learnBefore").value);
    const after = backups.find(b => b.id === $("learnAfter").value);
    const o = CAR.options.find(x => x.id === $("learnOption").value);
    const box = (cls, html) => { $("learnResult").innerHTML = `<div class="diff-box ${cls}">${html}</div>`; };
    pendingLearn = null;
    if (!before || !after) return box("bad", "Du trenger to backuper: én før og én etter endringen.");
    if (before.id === after.id) return box("bad", "Velg to forskjellige backuper.");
    if (before.time > after.time) return box("bad", "«Før» må være den eldste backupen.");
    if (before.vin && after.vin && before.vin !== after.vin) return box("bad", "Backupene er fra to forskjellige biler.");
    const d = diffBackups(before, after);
    if (!d.length) return box("bad", "Fant ingen endring. Sjekk at du endret kodingen i BimmerCode mellom de to backupene.");
    if (d.length > 1) return box("bad", "Endringer i flere styreenheter (" + d.map(x => moduleInfo(x.addr).short).join(", ") + "). Gjør én endring om gangen og prøv igjen.");
    const m = d[0], nBytes = m.changes.reduce((n, c) => n + c.bytes.length, 0);
    const detail = m.changes.map(c => `<div><strong>Blokk ${esc(c.read)}</strong>${c.bytes.map(x =>
      `<div><code>byte ${x.i}: ${h2(x.old ?? 0)} → ${h2(x.new ?? 0)}  (${bin8(x.old)} → ${bin8(x.new)})</code></div>`).join("")}</div>`).join("");
    const head = `<p><strong>${esc(moduleInfo(m.addr).short)}</strong>: ${nBytes} byte endret i ${m.changes.length} blokk(er). Den siste endrede byten i en blokk er ofte kontrollsummen.</p>${detail}`;
    if (!window.OBD.canWriteCoding(m.addr)) return box("bad", head + "<p>Denne styreenheten kodes ikke fra appen (sikkerhet). Bruk BimmerCode.</p>");
    if (!m.sameIdent) return box("bad", head + "<p>Programvaren i styreenheten endret seg mellom backupene. Kan ikke brukes.</p>");
    if (m.changes.some(c => !c.sameLength)) return box("bad", head + "<p>Blokkene har ulik lengde. Kan ikke brukes.</p>");
    if (nBytes > 8) return box("bad", head + "<p>For mange endringer for én koding. Gjør én endring om gangen.</p>");
    pendingLearn = { optionId: o.id, title: o.title, addr: m.addr, ident: m.ident, vin: after.vin || before.vin || "",
      time: Date.now(), blocks: m.changes.map(c => ({ read: c.read, before: c.before, after: c.after })) };
    box("", head + `<button class="btn block" id="saveLearnBtn" style="margin-top:10px">Lagre som «${esc(o.title)}»</button>`);
  });

  $("learnResult").addEventListener("click", e => {
    if (!e.target.closest("#saveLearnBtn") || !pendingLearn) return;
    patches[pendingLearn.optionId] = pendingLearn; savePatches();
    toast(`«${pendingLearn.title}» er lært. Nå kan du kode den i steg 3.`, 5000);
    pendingLearn = null; $("learnResult").innerHTML = ""; renderRealCoding();
  });

  // Steg 3: skriv
  async function preWriteChecks() {
    if (needConnection()) return false;
    if (!$("codingRiskOk").checked) { toast("Kryss av for at du forstår risikoen (steg 3) først.", 5000); return false; }
    if (source.kind === "obd") {
      if (source.limited) { toast("Koding er sperret: appen får ikke bekreftet at motoren er av, fordi bilen ikke svarer på standard OBD2.", 7000); return false; }
      const v = await source.readVoltage().catch(() => null);
      if (v && v < 12.2) { toast(`Batterispenningen er ${v.toFixed(1)} V. Koble til batterilader før koding (minst 12,2 V).`, 7000); return false; }
      const rpm = (await source.readPids([0x0C]).catch(() => ({})))[0x0C];
      if (rpm > 0) { toast("Motoren går. Slå av motoren (tenning på) før koding.", 6000); return false; }
    }
    return true;
  }

  async function runWrite(btn, jobs, okText) {
    if (!jobs.length) return toast("Ingenting å skrive.");
    codingLog(null);
    try {
      const lines = [];
      await withSpinner(btn, "Koder… ikke slå av tenningen", () => withPause(async () => {
        if (!(await preWriteChecks())) throw Object.assign(new Error(""), { silent: true });
        for (const j of jobs) {
          lines.push(moduleInfo(j.addr).short + ":");
          const r = await source.writeCoding(j.addr, j.ident, j.blocks);
          r.log.forEach(l => lines.push("  " + l));
        }
      }));
      lines.push("", "Ferdig. Slå tenningen av, vent 30 sekunder, og slå den på igjen.");
      codingLog(lines);
      toast(okText + ". Slå tenningen av og på.", 7000);
    } catch (e) {
      if (e.silent) return;
      codingLog(["FEIL: " + e.message, ...(e.log || [])]);
      toast(e.message, 8000);
    }
  }

  $("learnedList").addEventListener("click", async e => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const id = btn.dataset.ptOn || btn.dataset.ptOff || btn.dataset.ptForget;
    const p = patches[id];
    if (!p) return;
    if (btn.dataset.ptForget) {
      if (!secondTap(btn, "Trykk igjen for å glemme")) return;
      delete patches[id]; savePatches(); renderRealCoding(); return;
    }
    const on = !!btn.dataset.ptOn;
    if (!secondTap(btn, on ? "Trykk igjen for å kode bilen" : "Trykk igjen for å angre")) return;
    const vin = last.info && last.info.vin;
    if (p.vin && vin && p.vin !== vin) return toast("Denne kodingen ble lært på en annen bil (" + p.vin + ").", 6000);
    const blocks = p.blocks.map(b => on ? { read: b.read, from: b.before, to: b.after } : { read: b.read, from: b.after, to: b.before });
    await runWrite(btn, [{ addr: p.addr, ident: p.ident, blocks }], on ? `«${p.title}» er kodet` : `«${p.title}» er angret`);
  });

  renderRealCoding();

  renderCoding(); drawAll(); setViewMode(viewMode);

  /* ---------------------------------------------------------------
   * VEILEDNINGER
   * ------------------------------------------------------------- */
  const GUIDES = window.GUIDES;
  $("guideList").innerHTML = Object.keys(GUIDES).map(id => `<li><a class="card" href="#guide-${id}">
    <div><strong>${esc(GUIDES[id].title)}</strong><span class="muted small">${esc(GUIDES[id].car)}</span></div><span class="chev">›</span></a></li>`).join("");

  function renderGuide(id) {
    const g = GUIDES[id];
    if (!g) { $("guideBody").innerHTML = `<div class="card muted">Fant ikke veiledningen.</div>`; return; }
    $("guideBody").innerHTML = `
      <div class="card"><h2>${esc(g.title)}</h2><p class="muted small">${esc(g.car)}</p><p style="margin:10px 0 0">${esc(g.intro)}</p></div>
      <div class="warn-box"><strong>Sikkerhet:</strong> ${esc(g.safety)}</div>
      ${g.steps.map((st, i) => `<div class="card guide-step">
        <div class="step-head"><span class="step-num">${i + 1}</span><h3>${esc(st.title)}</h3></div>
        ${st.art ? GUIDE_ART(st.art) : ""}
        <p>${esc(st.text)}</p>
        ${st.link ? `<a class="btn ghost small" href="${st.link}">Åpne i appen</a>` : ""}
      </div>`).join("")}
      <div class="manual-box"><strong>Instruksjonsboken:</strong> ${esc(g.manual)}</div>`;
  }
  function GUIDE_ART(key) { return (window.GUIDES_ART || {})[key] || ""; }

  /* ---------------------------------------------------------------
   * OPPSLAG
   * ------------------------------------------------------------- */
  function renderLookup() {
    const q = $("lookupInput").value.trim();
    const ql = q.toLowerCase();
    const qc = q.toUpperCase();
    const codes = Object.keys(DB).sort().filter(c => {
      if (!q) return true;
      const e = DB[c];
      return c.includes(qc) || (e.title + " " + e.system + " " + (e.description || "")).toLowerCase().includes(ql);
    });

    const valid = explainDtcStructure(qc);
    if (valid && !DB[qc]) {
      $("lookupStructure").innerHTML = `<div class="card"><div class="label">Ikke i databasen</div>
        <p class="muted">${esc(qc)} er ikke beskrevet ennå, men koden kan tolkes slik:</p>${structureHtml(qc)}</div>`;
    } else {
      $("lookupStructure").innerHTML = "";
    }

    $("lookupList").innerHTML = codes.length
      ? codes.map(c => dtcItemHtml(c)).join("")
      : (valid ? "" : `<li class="card muted">Ingen treff.</li>`);
  }
  $("lookupInput").addEventListener("input", renderLookup);
  renderLookup();

  /* ---------------------------------------------------------------
   * INNSTILLINGER
   * ------------------------------------------------------------- */
  const vehicleInput = $("vehicleInput");
  function updateVehicleLine() {
    const v = vehicleInput.value.trim();
    $("vehicleLine").textContent = v ? `BMW ${v}` : "BMW";
  }
  vehicleInput.value = store.get("vehicle");
  vehicleInput.addEventListener("input", () => {
    store.set("vehicle", vehicleInput.value.trim());
    updateVehicleLine();
  });
  updateVehicleLine();

  function resetResults() {
    Object.assign(last, { dtcs: null, freeze: null, modules: null, status: null, info: null, voltage: null, values: {}, battery: null });
    $("batResult").hidden = true; $("batInfo").textContent = "";
    supported = [];
    $("dtcGroups").innerHTML = ""; $("dtcEmpty").hidden = true; $("freezeCard").hidden = true;
    $("clearDtcBtn").hidden = true; $("clearNote").hidden = true;
    $("dtcReadInfo").textContent = "Ikke lest ennå";
    $("moduleList").innerHTML = ""; $("moduleNote").hidden = true;
    $("copyDtcBtn").hidden = $("copyDtcNote").hidden = $("clearAllModulesBtn").hidden = true; $("clearAllNote").hidden = true;
    $("scanInfo").textContent = "Airbag, bremser, girkasse, lys, klima og mer";
    $("infoReadInfo").textContent = "Ikke lest ennå";
    renderStatusBadges(); renderVehicle(); renderLive(); renderDashboard();
    dtcReadOnce = false;
  }

  /* ---------------------------------------------------------------
   * NAVIGASJON OG HJELPEFUNKSJONER
   * ------------------------------------------------------------- */
  let dtcReadOnce = false;
  function route() {
    let name = (location.hash || "#dashboard").slice(1);
    if (name.startsWith("guide-")) { renderGuide(name.slice(6)); name = "guide"; }
    const views = document.querySelectorAll(".view");
    let found = null;
    views.forEach(v => { const on = v.dataset.view === name; v.hidden = !on; if (on) found = v; });
    if (!found) { location.hash = "#dashboard"; return; }
    currentView = name;
    const tab = found.dataset.tabParent || name;
    document.querySelectorAll(".tabbar a").forEach(a => a.classList.toggle("active", a.dataset.tab === tab));
    closeSheet();
    window.scrollTo(0, 0);
    if (name === "live") renderLive();
    if (typeof update3dLoop === "function") update3dLoop();
    if (name === "dtc" && !dtcReadOnce && connected) { dtcReadOnce = true; readDtcs(); }
  }
  window.addEventListener("hashchange", route);

  function timeNow() {
    return new Date().toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  let toastTimer;
  function toast(msg, ms) {
    const t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2800);
  }

  // Oppstart
  const startKind = store.get("source") === "obd" ? "obd" : "sim";
  if (startKind === "obd") setSource("obd");
  else {
    document.querySelector('input[name="source"][value="sim"]').checked = true;
    $("obdBox").hidden = true;
    source.connect();
  }
  renderVehicle(); renderConnKv();
  route();
})();
