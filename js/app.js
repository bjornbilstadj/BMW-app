/* ===================================================================
 * 1-serie Diagnose – hovedlogikk
 * =================================================================== */
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const DB = window.DTC_DATABASE;

  // Velg datakilde. Senere: new ObdSource()
  const source = new SimulatedSource();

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
      c.setAttribute("stroke-linecap", cls === "zone" || cls.startsWith("zone") ? "butt" : "round");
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
   * DASHBOARD
   * ------------------------------------------------------------- */
  let runtime = 0;
  let lastTs = performance.now();

  source.onData(d => {
    const now = performance.now();
    if (d.engineOn) runtime += (now - lastTs) / 1000;
    lastTs = now;

    gRpm(d.rpm, d);
    gTemp(d.coolant, d);
    gVolt(d.voltage, d);

    $("statSpeed").textContent = d.speed;
    $("statLoad").textContent = d.engineOn ? d.load : 0;
    const m = Math.floor(runtime / 60), s = Math.floor(runtime % 60);
    $("statRuntime").textContent = `${m}:${String(s).padStart(2, "0")}`;

    $("milBanner").hidden = !d.milOn;
    $("milText").textContent = d.dtcCount === 1 ? "1 lagret feilkode" : `${d.dtcCount} lagrede feilkoder`;
    $("tabBadge").hidden = d.dtcCount === 0;
    $("tabBadge").textContent = d.dtcCount;
  });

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
   * FEILKODER
   * ------------------------------------------------------------- */
  function dtcItemHtml(code) {
    const e = DB[code];
    const title = e ? e.title : "Ukjent kode";
    const system = e ? e.system : "Ikke i databasen";
    const sev = e ? e.severity : "ukjent";
    return `<li><button class="dtc-item" data-code="${code}">
      <span class="dtc-code">${code}</span>
      <span class="dtc-main"><div class="dtc-title">${title}</div><div class="dtc-system">${system}</div></span>
      <span class="sev ${sev}">${sev}</span>
      <span class="chev" aria-hidden="true">›</span>
    </button></li>`;
  }

  function renderDtcs(codes) {
    $("dtcList").innerHTML = codes.map(dtcItemHtml).join("");
    $("dtcEmpty").hidden = codes.length > 0;
    $("clearDtcBtn").hidden = codes.length === 0;
    const t = new Date().toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const n = codes.length;
    $("dtcReadInfo").textContent = `Lest kl. ${t} · ${n === 0 ? "ingen koder" : n === 1 ? "1 kode" : n + " koder"}`;
  }

  async function withSpinner(btn, label, fn) {
    const orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span>${label}`;
    try { await fn(); } finally { btn.disabled = false; btn.innerHTML = orig; }
  }

  async function readDtcs() {
    await withSpinner($("readDtcBtn"), "Leser…", async () => {
      renderDtcs(await source.readDTCs());
    });
  }

  $("readDtcBtn").addEventListener("click", readDtcs);

  // Bekreftelse direkte i knappen (vanlige dialogbokser er blokkert på noen mobiler/visninger)
  let clearArmed = false, clearTimer;
  const clearBtn = $("clearDtcBtn");
  clearBtn.addEventListener("click", async () => {
    if (!clearArmed) {
      clearArmed = true;
      clearBtn.textContent = "Trykk igjen for å slette alle koder";
      clearTimer = setTimeout(() => { clearArmed = false; clearBtn.textContent = "Slett feilkoder"; }, 4000);
      return;
    }
    clearTimeout(clearTimer);
    clearArmed = false;
    clearBtn.textContent = "Slett feilkoder";
    await withSpinner(clearBtn, "Sletter…", () => source.clearDTCs());
    toast("Feilkodene er slettet");
    readDtcs();
  });

  // Simulator: legg inn feil
  const faultSelect = $("faultSelect");
  faultSelect.innerHTML = Object.keys(DB).sort()
    .map(c => `<option value="${c}">${c} – ${DB[c].title}</option>`).join("");
  $("injectBtn").addEventListener("click", () => {
    source.injectFault(faultSelect.value);
    toast(`${faultSelect.value} er lagt inn. Trykk «Les feilkoder».`);
  });

  document.addEventListener("click", e => {
    const item = e.target.closest(".dtc-item");
    if (item) openSheet(item.dataset.code);
  });

  /* ---------------------------------------------------------------
   * DETALJARK (forklaring av feilkode)
   * ------------------------------------------------------------- */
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
    let html = `<div class="code-big">${code}</div>`;
    if (e) {
      html += `<h3 id="sheetTitle">${e.title}</h3>
        <div class="meta"><span class="sev ${e.severity}">Alvorlighet: ${e.severity}</span><span class="pill">${e.system}</span></div>
        <h4>Hva betyr det?</h4><p>${e.description}</p>
        <h4>Mulige årsaker</h4><ul>${e.causes.map(c => `<li>${c}</li>`).join("")}</ul>
        <h4>Hva bør du gjøre?</h4><div class="action-box">${e.action}</div>`;
    } else {
      html += `<h3 id="sheetTitle">Ukjent kode</h3>
        <p class="muted">Denne koden finnes ikke i databasen ennå. Oppbygningen av koden sier likevel noe om hvor feilen ligger:</p>`;
    }
    html += `<h4>Slik leses koden</h4>${structureHtml(code)}`;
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
   * OPPSLAG
   * ------------------------------------------------------------- */
  function renderLookup() {
    const q = $("lookupInput").value.trim();
    const ql = q.toLowerCase();
    const qc = q.toUpperCase();
    const codes = Object.keys(DB).sort().filter(c => {
      if (!q) return true;
      const e = DB[c];
      return c.includes(qc) || (e.title + " " + e.system + " " + e.description).toLowerCase().includes(ql);
    });

    const valid = explainDtcStructure(qc);
    if (valid && !DB[qc]) {
      $("lookupStructure").innerHTML = `<div class="card"><div class="label">Ikke i databasen</div>
        <p class="muted">${qc} er ikke beskrevet ennå, men koden kan tolkes slik:</p>${structureHtml(qc)}</div>`;
    } else {
      $("lookupStructure").innerHTML = "";
    }

    $("lookupList").innerHTML = codes.length
      ? codes.map(dtcItemHtml).join("")
      : (valid ? "" : `<li class="card muted">Ingen treff.</li>`);
  }
  $("lookupInput").addEventListener("input", renderLookup);
  renderLookup();

  /* ---------------------------------------------------------------
   * INNSTILLINGER
   * ------------------------------------------------------------- */
  const vehicleInput = $("vehicleInput");
  const store = {
    get: (k) => { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* lagring ikke tilgjengelig */ } }
  };
  function updateVehicleLine() {
    const v = vehicleInput.value.trim();
    $("vehicleLine").textContent = v ? `BMW ${v}` : "BMW 1-serie";
  }
  vehicleInput.value = store.get("vehicle");
  vehicleInput.addEventListener("input", () => {
    store.set("vehicle", vehicleInput.value.trim());
    updateVehicleLine();
  });
  updateVehicleLine();

  /* ---------------------------------------------------------------
   * NAVIGASJON OG HJELPEFUNKSJONER
   * ------------------------------------------------------------- */
  let dtcReadOnce = false;
  function route() {
    const name = (location.hash || "#dashboard").slice(1);
    const views = document.querySelectorAll(".view");
    let found = false;
    views.forEach(v => { const on = v.dataset.view === name; v.hidden = !on; if (on) found = true; });
    if (!found) { location.hash = "#dashboard"; return; }
    document.querySelectorAll(".tabbar a").forEach(a => a.classList.toggle("active", a.dataset.tab === name));
    closeSheet();
    window.scrollTo(0, 0);
    if (name === "dtc" && !dtcReadOnce) { dtcReadOnce = true; readDtcs(); }
  }
  window.addEventListener("hashchange", route);

  let toastTimer;
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
  }

  route();
  source.connect();
})();
