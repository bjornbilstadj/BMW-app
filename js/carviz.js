/*
 * BILVISNING
 * ----------
 * En tegnet bil sett ovenfra (sedan, E90-proporsjoner) og et lite
 * instrumentpanel. Begge styres med set(tilstand) og brukes i
 * kodesimulatoren. Ingen bilder fra BMW – alt er tegnet her.
 *
 * tilstand = {
 *   locked, mirrorsFolded, windows (0 = lukket, 1 = åpen),
 *   angelEyes (0–1), lowBeam, tail, indicatorLeft, indicatorRight,
 *   ignition, speed, rpm
 * }
 */
(function () {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";

  function createCar(el) {
    el.innerHTML = `
<svg viewBox="0 0 220 420" class="carviz" role="img" aria-label="Bilen sett ovenfra">
  <defs>
    <linearGradient id="cvBody" x1="0" x2="1">
      <stop offset="0" stop-color="#2a3442"/><stop offset=".5" stop-color="#3b4859"/><stop offset="1" stop-color="#2a3442"/>
    </linearGradient>
    <linearGradient id="cvGlass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0d1622"/><stop offset="1" stop-color="#1a2a3d"/>
    </linearGradient>
    <radialGradient id="cvBeam" cx=".5" cy="1" r="1">
      <stop offset="0" stop-color="#fff6d8" stop-opacity=".55"/><stop offset="1" stop-color="#fff6d8" stop-opacity="0"/>
    </radialGradient>
    <filter id="cvGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter>
  </defs>

  <!-- lyskjegler foran -->
  <path class="cv-beam" d="M60 48 L20 -30 L95 -30 L80 48 Z M140 48 L125 -30 L200 -30 L160 48 Z" fill="url(#cvBeam)"/>

  <!-- hjul -->
  <rect x="26" y="78" width="16" height="52" rx="5" fill="#0b0f14"/>
  <rect x="178" y="78" width="16" height="52" rx="5" fill="#0b0f14"/>
  <rect x="26" y="292" width="16" height="52" rx="5" fill="#0b0f14"/>
  <rect x="178" y="292" width="16" height="52" rx="5" fill="#0b0f14"/>

  <!-- karosseri -->
  <path d="M70 30 Q110 18 150 30 Q182 40 186 80 L190 160 L190 300 Q190 372 172 392 Q110 404 48 392 Q30 372 30 300 L30 160 L34 80 Q38 40 70 30 Z"
        fill="url(#cvBody)" stroke="#55657a" stroke-width="1.2"/>
  <!-- panser-linjer -->
  <path d="M80 40 Q110 34 140 40 M74 60 L84 140 M146 60 L136 140" stroke="#4e5d70" stroke-width="1" fill="none"/>

  <!-- speil -->
  <g class="cv-mirror cv-mirror-l"><path d="M34 150 L10 142 Q4 150 10 160 L34 162 Z" fill="#3b4859" stroke="#55657a"/></g>
  <g class="cv-mirror cv-mirror-r"><path d="M186 150 L210 142 Q216 150 210 160 L186 162 Z" fill="#3b4859" stroke="#55657a"/></g>

  <!-- frontrute, tak, bakrute -->
  <path d="M58 150 Q110 132 162 150 L156 186 Q110 176 64 186 Z" fill="url(#cvGlass)" stroke="#55657a"/>
  <rect x="62" y="190" width="96" height="110" rx="10" fill="#2f3b4b" stroke="#4e5d70"/>
  <path d="M64 304 Q110 314 156 304 L160 336 Q110 348 60 336 Z" fill="url(#cvGlass)" stroke="#55657a"/>

  <!-- sidevinduer (lyse = åpne) -->
  <g class="cv-windows">
    <rect class="cv-win" x="40" y="186" width="14" height="56" rx="3"/>
    <rect class="cv-win" x="166" y="186" width="14" height="56" rx="3"/>
    <rect class="cv-win" x="40" y="248" width="14" height="50" rx="3"/>
    <rect class="cv-win" x="166" y="248" width="14" height="50" rx="3"/>
  </g>

  <!-- frontlykter med englelys -->
  <g class="cv-head">
    <path d="M48 52 Q60 38 84 40 L82 56 Q62 60 50 64 Z" fill="#1a2330" stroke="#6b7889"/>
    <path d="M172 52 Q160 38 136 40 L138 56 Q158 60 170 64 Z" fill="#1a2330" stroke="#6b7889"/>
  </g>
  <g class="cv-angel" filter="url(#cvGlow)">
    <circle cx="62" cy="51" r="5.5" fill="none" stroke="#e8f3ff" stroke-width="2"/>
    <circle cx="75" cy="48" r="5.5" fill="none" stroke="#e8f3ff" stroke-width="2"/>
    <circle cx="158" cy="51" r="5.5" fill="none" stroke="#e8f3ff" stroke-width="2"/>
    <circle cx="145" cy="48" r="5.5" fill="none" stroke="#e8f3ff" stroke-width="2"/>
  </g>
  <g class="cv-angel-crisp">
    <circle cx="62" cy="51" r="5.5" fill="none" stroke="#e8f3ff" stroke-width="1.4"/>
    <circle cx="75" cy="48" r="5.5" fill="none" stroke="#e8f3ff" stroke-width="1.4"/>
    <circle cx="158" cy="51" r="5.5" fill="none" stroke="#e8f3ff" stroke-width="1.4"/>
    <circle cx="145" cy="48" r="5.5" fill="none" stroke="#e8f3ff" stroke-width="1.4"/>
  </g>

  <!-- baklys -->
  <g class="cv-tail">
    <path d="M40 368 Q44 386 70 392 L72 380 Q52 376 46 364 Z" fill="#5a1016" stroke="#7a2a30"/>
    <path d="M180 368 Q176 386 150 392 L148 380 Q168 376 174 364 Z" fill="#5a1016" stroke="#7a2a30"/>
  </g>

  <!-- blinklys (foran og bak) -->
  <g class="cv-ind cv-ind-l">
    <circle cx="42" cy="64" r="5"/><circle cx="12" cy="151" r="3"/><circle cx="44" cy="378" r="5"/>
  </g>
  <g class="cv-ind cv-ind-r">
    <circle cx="178" cy="64" r="5"/><circle cx="208" cy="151" r="3"/><circle cx="176" cy="378" r="5"/>
  </g>

  <!-- lås -->
  <g class="cv-lock" transform="translate(110 245)">
    <circle r="17" fill="#0a0d12" stroke="#55657a"/>
    <path class="cv-shackle" d="M-6 -3 V-8 A6 6 0 0 1 6 -8 V-3" fill="none" stroke="#eef2f7" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="-8" y="-3" width="16" height="12" rx="2.5" fill="#eef2f7"/>
  </g>
</svg>`;
    const svg = el.querySelector("svg");
    const q = (s) => svg.querySelectorAll(s);

    return function set(st) {
      svg.classList.toggle("ignition", !!st.ignition);
      q(".cv-angel").forEach(g => { g.style.opacity = (st.angelEyes || 0) * 0.9; });
      q(".cv-angel-crisp").forEach(g => { g.style.opacity = st.angelEyes ? 0.4 + st.angelEyes * 0.6 : 0; });
      q(".cv-beam").forEach(g => { g.style.opacity = st.lowBeam ? 1 : 0; });
      q(".cv-tail path").forEach(p => { p.style.fill = st.tail ? "#e7222e" : "#5a1016"; });
      q(".cv-ind-l circle").forEach(c => c.classList.toggle("on", !!st.indicatorLeft));
      q(".cv-ind-r circle").forEach(c => c.classList.toggle("on", !!st.indicatorRight));
      q(".cv-win").forEach(w => { w.style.fill = st.windows ? `rgba(129,196,255,${0.15 + 0.5 * st.windows})` : "#0d1622"; });
      svg.querySelector(".cv-mirror-l").style.transform = st.mirrorsFolded ? "rotate(62deg)" : "none";
      svg.querySelector(".cv-mirror-r").style.transform = st.mirrorsFolded ? "rotate(-62deg)" : "none";
      const shackle = svg.querySelector(".cv-shackle");
      shackle.setAttribute("d", st.locked ? "M-6 -3 V-8 A6 6 0 0 1 6 -8 V-3" : "M-6 -3 V-8 A6 6 0 0 1 6 -8 V-12");
      shackle.parentNode.querySelector("rect").style.fill = st.locked ? "#3fb97a" : "#eef2f7";
      shackle.style.stroke = st.locked ? "#3fb97a" : "#eef2f7";
    };
  }

  /* Lite instrumentpanel: turteller, speedometer og display */
  function createCluster(el) {
    el.innerHTML = `
<svg viewBox="0 0 300 130" class="cluster" role="img" aria-label="Instrumentpanel">
  <rect x="2" y="2" width="296" height="126" rx="22" fill="#07090c" stroke="#243041"/>
  <g transform="translate(75 68)">
    <circle r="50" fill="#0b0f14" stroke="#243041"/>
    <g class="cl-ticks"></g>
    <text y="30" text-anchor="middle" class="cl-label">o/min ×1000</text>
    <line class="cl-needle cl-rpm" x1="0" y1="0" x2="0" y2="-40"/>
    <circle r="4" fill="#e7222e"/>
  </g>
  <g transform="translate(225 68)">
    <circle r="50" fill="#0b0f14" stroke="#243041"/>
    <g class="cl-ticks"></g>
    <text y="30" text-anchor="middle" class="cl-label">km/t</text>
    <line class="cl-needle cl-speed" x1="0" y1="0" x2="0" y2="-40"/>
    <circle r="4" fill="#e7222e"/>
  </g>
  <rect x="122" y="80" width="56" height="30" rx="5" fill="#140c05" stroke="#3a2510"/>
  <text x="150" y="101" text-anchor="middle" class="cl-lcd"></text>
</svg>`;
    const svg = el.querySelector("svg");
    svg.querySelectorAll(".cl-ticks").forEach(g => {
      for (let i = 0; i <= 10; i++) {
        const a = (-135 + i * 27) * Math.PI / 180;
        const l = document.createElementNS(NS, "line");
        l.setAttribute("x1", Math.sin(a) * 42); l.setAttribute("y1", -Math.cos(a) * 42);
        l.setAttribute("x2", Math.sin(a) * 48); l.setAttribute("y2", -Math.cos(a) * 48);
        l.setAttribute("stroke", "#6b7889"); l.setAttribute("stroke-width", i % 2 ? 1 : 2);
        g.appendChild(l);
      }
    });
    const rpmN = svg.querySelector(".cl-rpm"), spdN = svg.querySelector(".cl-speed"), lcd = svg.querySelector(".cl-lcd");
    const angle = (frac) => -135 + Math.max(0, Math.min(1, frac)) * 270;
    return function set(st) {
      rpmN.style.transform = `rotate(${angle((st.rpm || 0) / 7000)}deg)`;
      spdN.style.transform = `rotate(${angle((st.speed || 0) / 260)}deg)`;
      svg.classList.toggle("on", !!st.ignition);
      lcd.textContent = !st.ignition ? "" : st.lcd != null ? st.lcd : "";
    };
  }

  window.CarViz = { createCar, createCluster };
})();
