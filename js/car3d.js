/*
 * 3D-BIL
 * ------
 * En liten 3D-motor uten biblioteker: en lavpolygon sedan (3-serie-proporsjoner)
 * bygd av tverrsnitt, tegnet på <canvas> med perspektiv, enkel lyssetting og
 * "maleralgoritmen" (fjerneste flater tegnes først). Dra for å rotere.
 *
 * Koordinater (meter): x = lengde (fremover er +), y = opp, z = bredde (høyre er +).
 * set(tilstand) bruker samme tilstand som carviz.js.
 */
(function () {
  "use strict";

  const PAINTS = {
    blaa: { name: "Blå", rgb: [38, 78, 140] },
    hvit: { name: "Hvit", rgb: [222, 226, 230] },
    svart: { name: "Svart", rgb: [28, 30, 36] },
    sølv: { name: "Sølv", rgb: [150, 156, 164] },
    rod: { name: "Rød", rgb: [150, 24, 30] }
  };

  /* ---------- geometri-hjelpere ---------- */
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const avg = (pts) => { const c = [0, 0, 0]; pts.forEach(p => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }); return c.map(v => v / pts.length); };

  // Tverrsnitt av karosseriet: (x, halv bredde, bunn, topp)
  function bodySection(x, hw, yb, yt) {
    const r = 0.1;
    return [[x, yb + 0.06, hw], [x, yt - 0.14, hw], [x, yt, hw - r], [x, yt, -(hw - r)],
      [x, yt - 0.14, -hw], [x, yb + 0.06, -hw], [x, yb, -(hw - 0.12)], [x, yb, hw - 0.12]];
  }
  function cabinSection(x, hb, ht, yb, yt) {
    return [[x, yb, hb], [x, yt, ht], [x, yt, -ht], [x, yb, -hb]];
  }

  // Lager flater mellom påfølgende tverrsnitt. kind(i, seg) gir type for hver flate.
  function loft(sections, kind, closeEnds) {
    const faces = [];
    const n = sections[0].length;
    for (let s = 0; s < sections.length - 1; s++) {
      const A = sections[s], B = sections[s + 1];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        faces.push({ pts: [A[i], A[j], B[j], B[i]], kind: kind(i, s) });
      }
    }
    if (closeEnds) {
      faces.push({ pts: sections[0].slice(), kind: closeEnds[0] });
      faces.push({ pts: sections[sections.length - 1].slice(), kind: closeEnds[1] });
    }
    return faces;
  }

  function wheel(cx, cz) {
    const faces = [], N = 14, r = 0.33, cy = 0.33, w = 0.23;
    const outer = cz > 0 ? cz + w / 2 : cz - w / 2, inner = cz > 0 ? cz - w / 2 : cz + w / 2;
    const ring = (z, rr) => Array.from({ length: N }, (_, i) => {
      const a = i / N * Math.PI * 2; return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, z];
    });
    const o = ring(outer, r), ii = ring(inner, r);
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; faces.push({ pts: [o[i], o[j], ii[j], ii[i]], kind: "tire" }); }
    faces.push({ pts: o, kind: "tire" });
    faces.push({ pts: ring(outer + (cz > 0 ? 0.005 : -0.005), r * 0.66), kind: "rim", bias: -0.02 });
    return faces;
  }

  function quadX(x, z1, z2, y1, y2, kind, bias) {
    return { pts: [[x, y1, z1], [x, y2, z1], [x, y2, z2], [x, y1, z2]], kind, bias: bias || -0.06 };
  }
  function ringX(x, cz, cy, r, kind) {
    const pts = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * Math.PI * 2; return [x, cy + Math.sin(a) * r, cz + Math.cos(a) * r]; });
    return { pts, kind, bias: -0.08, ring: true };
  }

  function buildModel() {
    const parts = [];

    // Karosseri
    const body = [
      bodySection(2.27, 0.72, 0.28, 0.60),
      bodySection(2.12, 0.84, 0.20, 0.70),
      bodySection(1.45, 0.89, 0.17, 0.84),
      bodySection(0.92, 0.90, 0.17, 0.92),
      bodySection(-1.15, 0.90, 0.17, 0.95),
      bodySection(-1.75, 0.88, 0.19, 0.98),
      bodySection(-2.12, 0.82, 0.25, 0.95),
      bodySection(-2.26, 0.72, 0.34, 0.84)
    ];
    parts.push({ faces: loft(body, () => "paint", ["paint", "paint"]) });

    // Kupé: frontrute, tak, bakrute og sidevinduer
    const cabin = [
      cabinSection(1.05, 0.84, 0.82, 0.91, 0.92),
      cabinSection(0.05, 0.85, 0.66, 0.93, 1.41),
      cabinSection(-0.95, 0.85, 0.66, 0.95, 1.41),
      cabinSection(-1.62, 0.84, 0.80, 0.97, 0.99)
    ];
    parts.push({
      faces: loft(cabin, (i, s) => {
        if (i === 1) return s === 1 ? "roof" : "glass";   // toppflate: frontrute / tak / bakrute
        if (i === 0 || i === 2) return s === 1 ? "sideglass" : "glass";
        return "paint";
      })
    });

    // Hjul
    const wheels = [];
    [[1.38, 0.80], [1.38, -0.80], [-1.38, 0.80], [-1.38, -0.80]].forEach(([x, z]) => wheels.push(...wheel(x, z)));
    parts.push({ faces: wheels, center: null, wheels: true });

    // Lys og detaljer (front er +x)
    const lights = [
      quadX(2.2, 0.40, 0.74, 0.45, 0.58, "headlight"), quadX(2.2, -0.40, -0.74, 0.45, 0.58, "headlight"),
      quadX(2.25, 0.08, 0.28, 0.40, 0.56, "grille"), quadX(2.25, -0.08, -0.28, 0.40, 0.56, "grille"),
      quadX(2.24, -0.55, 0.55, 0.26, 0.36, "intake"),
      ringX(2.22, 0.49, 0.515, 0.05, "angel"), ringX(2.22, 0.65, 0.515, 0.05, "angel"),
      ringX(2.22, -0.49, 0.515, 0.05, "angel"), ringX(2.22, -0.65, 0.515, 0.05, "angel"),
      quadX(2.18, 0.75, 0.84, 0.45, 0.55, "indR"), quadX(2.18, -0.75, -0.84, 0.45, 0.55, "indL"),
      quadX(-2.15, 0.45, 0.82, 0.70, 0.84, "tail"), quadX(-2.15, -0.45, -0.82, 0.70, 0.84, "tail"),
      quadX(-2.16, 0.80, 0.86, 0.70, 0.80, "indR"), quadX(-2.16, -0.80, -0.86, 0.70, 0.80, "indL"),
      quadX(-2.27, -0.35, 0.35, 0.50, 0.62, "plate")
    ];
    parts.push({ faces: lights, noCenter: true });

    // Speil (egen del, roteres når de felles inn)
    const mirror = (side) => {
      const z0 = 0.86 * side, z1 = 1.06 * side, x0 = 0.72, x1 = 0.86, y0 = 0.98, y1 = 1.1;
      const P = (x, y, z) => [x, y, z];
      const box = [
        [P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)],
        [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)],
        [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)],
        [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)],
        [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)]
      ];
      return { faces: box.map(pts => ({ pts, kind: "paint" })).concat([
        { pts: [P(x0 - 0.002, y0 + 0.03, z1 - 0.05 * side), P(x0 - 0.002, y1 - 0.03, z1 - 0.05 * side), P(x0 - 0.002, y1 - 0.03, z1 - 0.01 * side), P(x0 - 0.002, y0 + 0.03, z1 - 0.01 * side)], kind: side > 0 ? "indR" : "indL", bias: -0.03 }]),
        pivot: [0.8, 1.0, 0.86 * side], side };
    };
    parts.push(mirror(1), mirror(-1));

    // Forhåndsberegn senter for hver del (brukes til å vende normaler utover)
    parts.forEach(p => {
      const all = []; p.faces.forEach(f => all.push(...f.pts));
      p.center = avg(all);
    });
    return parts;
  }

  /* ---------- rendering ---------- */
  function createCar3D(canvas) {
    const ctx = canvas.getContext("2d");
    const parts = buildModel();
    let st = {};
    let yaw = 1.0, pitch = 0.3, dist = 6.4;
    let paint = PAINTS.blaa.rgb;
    let running = false, lastInteract = 0, dragging = null;
    const LIGHT = norm([0.4, 0.9, 0.5]);

    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      return { w: canvas.width, h: canvas.height };
    }

    function rotMirror(p, part) {
      if (!part.pivot || !st.mirrorsFolded) return p;
      // Fell inn bakover rundt en vertikal akse
      const a = -0.95 * part.side;
      const dx = p[0] - part.pivot[0], dz = p[2] - part.pivot[2];
      return [part.pivot[0] + dx * Math.cos(a) - dz * Math.sin(a), p[1], part.pivot[2] + dx * Math.sin(a) + dz * Math.cos(a)];
    }

    function colorFor(kind, shade) {
      const lit = (rgb, k) => `rgb(${Math.round(rgb[0] * k)},${Math.round(rgb[1] * k)},${Math.round(rgb[2] * k)})`;
      const k = 0.62 + 0.55 * shade;
      const blink = (on) => on ? "rgb(255,176,32)" : "rgb(110,70,20)";
      switch (kind) {
        case "paint": case "roof": return lit(paint, k);
        case "glass": return lit([20, 32, 48], 0.6 + 0.5 * shade);
        case "sideglass": return st.windows ? `rgba(129,196,255,${0.25 + 0.35 * (1 - st.windows)})` : lit([20, 32, 48], 0.6 + 0.5 * shade);
        case "tire": return lit([18, 20, 24], k);
        case "rim": return lit([150, 156, 166], k);
        case "headlight": return st.lowBeam ? "rgb(255,248,220)" : lit([70, 80, 92], k);
        case "grille": return lit([12, 14, 18], 1);
        case "intake": return lit([16, 18, 22], 1);
        case "plate": return "rgb(225,228,232)";
        case "tail": return st.tail ? "rgb(240,30,40)" : "rgb(95,18,24)";
        case "indL": return blink(st.indicatorLeft);
        case "indR": return blink(st.indicatorRight);
        default: return "#888";
      }
    }

    function draw() {
      const { w, h } = resize();
      ctx.clearRect(0, 0, w, h);
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const focal = Math.min(w, h) * 1.55;
      const camWorld = [dist * cp * sy, 0.7 + dist * sp, dist * cp * cy];
      const project = (p) => {
        // Senter bilen rundt (0, 0.7, 0)
        let x = p[0], y = p[1] - 0.7, z = p[2];
        const x1 = x * cy - z * sy, z1 = x * sy + z * cy;          // gir (yaw)
        const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;        // stigning (pitch)
        const zc = dist - z2;
        return { x: w / 2 + x1 * focal / zc, y: h * 0.56 - y2 * focal / zc, z: zc };
      };
      // Kamera ser langs -z2-aksen; synsretning for bakflate-test i verden
      const viewDirTo = (c) => sub(c, camWorld);

      // Bakken: skygge og lyskjegle
      const shadow = [[2.5, 0, 1.05], [2.5, 0, -1.05], [-2.5, 0, -1.05], [-2.5, 0, 1.05]].map(project);
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.beginPath(); shadow.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath();
      ctx.filter = "blur(6px)"; ctx.fill(); ctx.filter = "none";
      if (st.lowBeam) {
        const beam = [[2.2, 0.01, 0.7], [5.5, 0.01, 1.8], [5.5, 0.01, -1.8], [2.2, 0.01, -0.7]].map(project);
        const g = ctx.createLinearGradient(beam[0].x, beam[0].y, (beam[1].x + beam[2].x) / 2, (beam[1].y + beam[2].y) / 2);
        g.addColorStop(0, "rgba(255,246,210,0.45)"); g.addColorStop(1, "rgba(255,246,210,0)");
        ctx.fillStyle = g; ctx.beginPath(); beam.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)); ctx.closePath(); ctx.fill();
      }

      const list = [];
      parts.forEach(part => {
        part.faces.forEach(f => {
          const pts = f.pts.map(p => rotMirror(p, part));
          const c = avg(pts);
          let n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
          if (!part.noCenter && dot(n, sub(c, part.center)) < 0) n = n.map(v => -v);
          if (part.noCenter && f.kind !== "plate") n = [Math.sign(c[0]) || 1, 0, 0];
          if (part.noCenter && f.kind === "plate") n = [-1, 0, 0];
          if (dot(n, viewDirTo(c)) > 0.0001) return;               // bakside
          const proj = pts.map(project);
          const shade = Math.max(0, dot(n, LIGHT));
          let bias = f.bias || 0;
          if (part.wheels && Math.abs(camWorld[2]) > 1.2) bias += Math.sign(c[2]) === Math.sign(camWorld[2]) ? -50 : 50;
          list.push({ proj, z: proj.reduce((s, q) => s + q.z, 0) / proj.length + bias, kind: f.kind, shade, ring: f.ring });
        });
      });
      list.sort((a, b) => b.z - a.z);
      list.forEach(f => {
        ctx.beginPath();
        f.proj.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
        ctx.closePath();
        if (f.kind === "angel") {
          const lvl = st.angelEyes || 0;
          ctx.lineWidth = Math.max(1.5, w / 260);
          ctx.strokeStyle = lvl ? `rgba(232,243,255,${0.45 + 0.55 * lvl})` : "rgba(120,130,145,0.7)";
          if (lvl) { ctx.shadowColor = "#cfe6ff"; ctx.shadowBlur = 14 * lvl; }
          ctx.stroke(); ctx.shadowBlur = 0;
          return;
        }
        ctx.fillStyle = colorFor(f.kind, f.shade);
        if ((f.kind === "indL" && st.indicatorLeft) || (f.kind === "indR" && st.indicatorRight) || (f.kind === "tail" && st.tail) || (f.kind === "headlight" && st.lowBeam)) {
          ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 18;
        }
        ctx.fill(); ctx.shadowBlur = 0;
        if (f.kind === "paint" || f.kind === "roof") { ctx.strokeStyle = "rgba(255,255,255,0.05)"; ctx.lineWidth = 1; ctx.stroke(); }
      });
    }

    function loop(t) {
      if (!running) return;
      if (!dragging && t - lastInteract > 2500) yaw += 0.0035;
      draw();
      requestAnimationFrame(loop);
    }

    // Dra for å rotere (mus og finger)
    canvas.addEventListener("pointerdown", e => { dragging = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); lastInteract = performance.now(); });
    canvas.addEventListener("pointermove", e => {
      if (!dragging) return;
      yaw += (e.clientX - dragging.x) * 0.01;
      pitch = Math.max(0.05, Math.min(1.2, pitch + (e.clientY - dragging.y) * 0.006));
      dragging = { x: e.clientX, y: e.clientY }; lastInteract = performance.now();
    });
    const end = () => { dragging = null; lastInteract = performance.now(); };
    canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);

    return {
      set(s) { st = Object.assign({}, s); if (!running) draw(); },
      setPaint(key) { paint = (PAINTS[key] || PAINTS.blaa).rgb; draw(); },
      view(name) { // forhåndsvalgte vinkler
        const v = { front: [Math.PI / 2 - 0.35, 0.25], back: [-Math.PI / 2 + 0.4, 0.3], side: [Math.PI, 0.1], top: [Math.PI, 1.2] }[name];
        if (v) { yaw = v[0]; pitch = v[1]; lastInteract = performance.now(); draw(); }
      },
      start() { if (!running) { running = true; requestAnimationFrame(loop); } },
      stop() { running = false; }
    };
  }

  window.Car3D = { createCar3D, PAINTS };
})();
