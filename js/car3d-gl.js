/*
 * 3D-BIL I WEBGL (studiokvalitet)
 * --------------------------------
 * Ingen biblioteker. Karosseriet bygges av ~70 tverrsnitt (lofting) med myke
 * normaler, og tegnes med en egen lakk-shader: diffust lys, glans, studiolys-
 * refleksjoner (softboxer) og Fresnel-effekt. Gulvet speiler bilen, og lys
 * (englelys, blinklys, baklys) gløder.
 *
 * Koordinater (meter): x = lengde (front +), y = opp, z = bredde (høyre +).
 * Samme grensesnitt som car3d.js: set(tilstand), setPaint, view, start, stop.
 */
(function () {
  "use strict";

  const PAINTS = {
    blaa: { name: "Blå", rgb: [0.10, 0.20, 0.42] },
    hvit: { name: "Hvit", rgb: [0.80, 0.81, 0.83] },
    svart: { name: "Svart", rgb: [0.03, 0.035, 0.045] },
    sølv: { name: "Sølv", rgb: [0.52, 0.54, 0.57] },
    rod: { name: "Rød", rgb: [0.45, 0.03, 0.04] }
  };

  /* ================= matematikk ================= */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const normalize = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; };

  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }
  function lookAt(eye, c, up) {
    const z = normalize(sub(eye, c)), x = normalize(cross(up, z)), y = cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
      -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]), -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]), -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1];
  }
  // Modellmatrise: rotasjon rundt y-aksen om et pivotpunkt
  function rotYAbout(a, p) {
    const c = Math.cos(a), s = Math.sin(a);
    const tx = p[0] - c * p[0] - s * p[2], tz = p[2] + s * p[0] - c * p[2];
    return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, tx, 0, tz, 1];
  }
  const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const normal3 = (m) => [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];

  /* ================= karosseri ================= */
  // Mål tatt fra sidebilde av en E90 sedan (lengde 4,58 m, akselavstand 2,76 m, høyde 1,42 m)
  const XF = 2.27, XR = -2.31;               // front- og bakende
  const WHEELS = [1.45, -1.31];             // akselplassering
  const WR = 0.33;                           // hjulradius
  const CAB_F = 0.67;                        // frontrute-fot
  const A_TOP = -0.22, R_END = -1.12, TRUNK = -1.74;   // takets start/slutt, bakrute-fot

  const hw = (x) => 0.905 - 0.15 * Math.pow(sm(1.5, XF, x), 1.4) - 0.13 * sm(-1.75, XR, x);
  const gw = (x) => hw(x) - 0.085;
  // Panser/beltelinje/bagasjelokk
  function deck(x) {
    if (x >= CAB_F) { const t = (XF - x) / (XF - CAB_F); return 0.71 + 0.26 * (1 - Math.pow(1 - t, 1.8)); }
    if (x > TRUNK) return lerp(0.97, 1.025, (CAB_F - x) / (CAB_F - TRUNK));
    return 1.03 - 0.10 * Math.pow(sm(-2.12, XR, x), 1.3);
  }
  // Takprofil: frontrute → tak → bakrute
  function roofLine(x) {
    if (x >= CAB_F || x <= TRUNK) return deck(x);
    if (x > A_TOP) { const t = (CAB_F - x) / (CAB_F - A_TOP); return 0.97 + 0.43 * (1 - Math.pow(1 - t, 1.6)); }
    if (x > R_END) { const t = (A_TOP - x) / (A_TOP - R_END); return 1.40 + 0.022 * Math.sin(Math.PI * t) - 0.01 * t; }
    const t = (R_END - x) / (R_END - TRUNK); return 1.39 - (1.39 - deck(x)) * Math.pow(t, 1.25);
  }
  const roof = (x) => Math.max(deck(x), roofLine(x));
  const cabin = (x) => clamp((roof(x) - deck(x)) / (1.40 - deck(x)), 0, 1);   // 0 utenfor kupeen, 1 under taket
  const rw = (x) => lerp(gw(x), 0.64, Math.pow(cabin(x), 0.6));
  const belt = deck;
  function yb(x) {
    let y = 0.2 - 0.03 * sm(1.9, XF, x) + 0.07 * sm(-1.9, XR, x);
    WHEELS.forEach(wx => { const d = Math.abs(x - wx), R = 0.37; if (d < R) y = Math.max(y, WR + Math.sqrt(R * R - d * d)); });
    return y;
  }
  const domeH = (x, z) => 0.03 * sm(CAB_F + 0.05, 1.2, x) * (1 - sm(1.8, XF, x)) * (1 - sm(0.15, 0.32, Math.abs(z)));

  // Avrunding av nese og hekk (sirkelbue de ytterste ~15 cm)
  function endRound(x) {
    const f = x > XF - 0.15 ? (x - (XF - 0.15)) / 0.15 : x < XR + 0.18 ? ((XR + 0.18) - x) / 0.18 : 0;
    return 1 - Math.sqrt(Math.max(0, 1 - f * f));
  }
  function section(x) {
    const e = endRound(x);
    const H = hw(x) - 0.07 * e, G = gw(x) - 0.07 * e, B = belt(x) - 0.05 * e, Rf = roof(x) - 0.05 * e, RW = rw(x) - 0.07 * e, Y = yb(x) + 0.06 * e;
    const low = Math.min(B - 0.1, Math.max(Y + 0.08, 0.5));
    const right = [
      [0, Y], [H - 0.16, Y], [H - 0.035, Y + 0.035], [H + 0.012, lerp(Y, low, 0.55)], [H, low],
      [H - 0.035, B - 0.025], [G, B + 0.008],
      [lerp(G, RW, 0.6), lerp(B, Rf, 0.55)], [RW + 0.03, Rf - 0.045], [RW - 0.13, Rf - 0.004], [0, Rf + 0.008]
    ];
    // panserkuppel
    right[9][1] += domeH(x, right[9][0]); right[10][1] += domeH(x, 0);
    const ring = right.slice();
    for (let i = right.length - 2; i >= 1; i--) ring.push([-right[i][0], right[i][1]]);
    return ring.map(([z, y]) => [x, y, z]);
  }

  function classify(c) {
    const [x, y, z] = c, az = Math.abs(z);
    if (y < 0.2) return "dark";
    const k = cabin(x);
    if (k < 0.04 || y < belt(x) + 0.03) return "paint";
    const side = az > rw(x) + 0.005;
    if (!side) {
      if (x < A_TOP - 0.02 && x > R_END + 0.02 && y > roof(x) - 0.06) return "paint";   // tak
      return "glass";                                                                  // front-/bakrute
    }
    if (x > 0.52 || x < -1.42) return "paint";                                          // A- og C-stolpe
    if (Math.abs(x + 0.40) < 0.045) return "trim";                                     // B-stolpe
    if (y > roof(x) - 0.03) return "trim";                                             // vinduslist
    return "glass";
  }

  /* ================= mesh-bygging ================= */
  function Builder() { this.b = {}; }
  Builder.prototype.tri = function (kind, p, n) {
    const o = this.b[kind] || (this.b[kind] = { pos: [], nor: [] });
    for (let i = 0; i < 3; i++) { o.pos.push(...p[i]); o.nor.push(...n[i]); }
  };

  // Lofting av rutenett med myke normaler; kind(c) bestemmer materiale per trekant
  function loftGrid(B, rows, kindFn, closeRing) {
    const R = rows.length, C = rows[0].length;
    const nrm = rows.map(r => r.map(() => [0, 0, 0]));
    const cols = closeRing ? C : C - 1;
    const quads = [];
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < cols; j++) {
      const j2 = (j + 1) % C;
      const a = [i, j], b = [i, j2], c = [i + 1, j2], d = [i + 1, j];
      quads.push([a, b, c, d]);
      [[a, b, c], [a, c, d]].forEach(t => {
        const P = t.map(([r, k]) => rows[r][k]);
        const n = cross(sub(P[1], P[0]), sub(P[2], P[0]));
        t.forEach(([r, k]) => { nrm[r][k][0] += n[0]; nrm[r][k][1] += n[1]; nrm[r][k][2] += n[2]; });
      });
    }
    const N = nrm.map(r => r.map(normalize));
    quads.forEach(([a, b, c, d]) => {
      const P = [a, b, c, d].map(([r, k]) => rows[r][k]);
      const cen = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2, (P[0][2] + P[2][2]) / 2];
      const kind = kindFn(cen);
      const n = [a, b, c, d].map(([r, k]) => N[r][k]);
      B.tri(kind, [P[0], P[1], P[2]], [n[0], n[1], n[2]]);
      B.tri(kind, [P[0], P[2], P[3]], [n[0], n[2], n[3]]);
    });
    return N;
  }

  function cap(B, ring, kind, dir) {
    const c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length, s[2] + p[2] / ring.length], [0, 0, 0]);
    const n = dir ? [dir, 0, 0] : [0, 0, 1];
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      B.tri(kind, [c, p, q], [n, n, n]);
    }
  }

  // Lathe rundt en akse parallell med z (hjul)
  function lathe(B, kind, cx, cy, cz, side, profile, seg) {
    const rows = profile.map(([r, w]) => Array.from({ length: seg }, (_, i) => {
      const a = i / seg * Math.PI * 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz + w * side];
    }));
    loftGrid(B, rows, () => kind, true);
  }

  function box(B, kind, x0, x1, y0, y1, z0, z1) {
    const P = (x, y, z) => [x, y, z];
    const faces = [
      [[P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], [1, 0, 0]],
      [[P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), P(x0, y0, z0)], [-1, 0, 0]],
      [[P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0)], [0, 1, 0]],
      [[P(x0, y0, z1), P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1)], [0, -1, 0]],
      [[P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], [0, 0, 1]],
      [[P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0)], [0, 0, -1]]
    ];
    faces.forEach(([q, n]) => { B.tri(kind, [q[0], q[1], q[2]], [n, n, n]); B.tri(kind, [q[0], q[2], q[3]], [n, n, n]); });
  }

  // Avrundet flate i et x-plan (lykter, grill)
  function roundRectX(B, kind, x, zc, yc, w, h, r, dir) {
    const pts = [], seg = 5;
    const corners = [[w / 2 - r, h / 2 - r, 0], [-(w / 2 - r), h / 2 - r, 90], [-(w / 2 - r), -(h / 2 - r), 180], [w / 2 - r, -(h / 2 - r), 270]];
    corners.forEach(([cz, cy, a0]) => {
      for (let i = 0; i <= seg; i++) {
        const a = (a0 + i / seg * 90) * Math.PI / 180;
        pts.push([x, yc + cy + Math.sin(a) * r, zc + cz + Math.cos(a) * r]);
      }
    });
    cap(B, pts, kind, dir);
  }

  function torusX(B, kind, x, zc, yc, R, r) {
    const seg = 28, tube = 8;
    const rows = Array.from({ length: tube + 1 }, (_, t) => {
      const b = t / tube * Math.PI * 2;
      return Array.from({ length: seg }, (_, i) => {
        const a = i / seg * Math.PI * 2, rr = R + Math.cos(b) * r;
        return [x + Math.sin(b) * r, yc + Math.sin(a) * rr, zc + Math.cos(a) * rr];
      });
    });
    loftGrid(B, rows, () => kind, true);
  }

  function buildCar() {
    const body = new Builder(), mirrorL = new Builder(), mirrorR = new Builder();

    // Karosseri: tett med snitt rundt hjulbuer og ender
    const xs = [];
    for (let x = XF; x >= XR - 1e-6;) { xs.push(x); x -= (x > XF - 0.2 || x < XR + 0.25) ? 0.025 : 0.06; }
    if (xs[xs.length - 1] > XR) xs.push(XR);
    const rows = xs.map(section);
    loftGrid(body, rows, classify, true);
    cap(body, rows[0], "paint", 1);
    cap(body, rows[rows.length - 1], "paint", -1);

    // Mørk bunn/hjulhus bak hjulene
    WHEELS.forEach(wx => [1, -1].forEach(side => {
      const ring = (z) => Array.from({ length: 25 }, (_, i) => { const a = i / 24 * Math.PI; return [wx + Math.cos(a) * 0.37, WR + Math.sin(a) * 0.37, z * side]; });
      loftGrid(body, [ring(0.97), ring(0.5)], () => "well", false);
      const inner = ring(0.5); inner.push([wx - 0.37, WR - 0.1, 0.5 * side], [wx + 0.37, WR - 0.1, 0.5 * side]);
      cap(body, inner, "well", 0);
    }));

    // Hjul: dekk, felg med 10 eiker, bremseskive
    WHEELS.forEach(wx => [1, -1].forEach(side => {
      const cz = 0.80 * side;
      lathe(body, "tire", wx, WR, cz, side, [[0.215, -0.115], [0.29, -0.12], [0.325, -0.095], [WR, 0], [0.325, 0.095], [0.29, 0.12], [0.24, 0.115]], 36);
      lathe(body, "rim", wx, WR, cz, side, [[0.24, 0.112], [0.235, 0.09], [0.225, 0.07]], 36);
      lathe(body, "disc", wx, WR, cz, side, [[0.05, 0.03], [0.19, 0.03], [0.19, 0.0], [0.05, 0.0]], 28);
      for (let k = 0; k < 10; k++) {
        const a = k / 10 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        const pts = [[0.055, -0.016], [0.228, -0.02], [0.228, 0.02], [0.055, 0.016]].map(([r, t]) =>
          [wx + c * r - s * t, WR + s * r + c * t, cz + 0.098 * side]);
        const inner = pts.map(p => [p[0], p[1], cz + 0.07 * side]);
        const n = [0, 0, side];
        body.tri("rim", [pts[0], pts[1], pts[2]], [n, n, n]); body.tri("rim", [pts[0], pts[2], pts[3]], [n, n, n]);
        for (let e = 0; e < 4; e++) {
          const p = pts[e], q = pts[(e + 1) % 4], qi = inner[(e + 1) % 4], pi = inner[e];
          const en = normalize([(p[0] + q[0]) / 2 - wx, (p[1] + q[1]) / 2 - WR, 0]);
          body.tri("rim", [p, q, qi], [en, en, en]); body.tri("rim", [p, qi, pi], [en, en, en]);
        }
      }
      lathe(body, "rim", wx, WR, cz, side, [[0.0, 0.104], [0.055, 0.1]], 20);
    }));

    // Front: lykter, englelys, nyrer, luftinntak, blinklys
    const fx = XF + 0.004;
    [1, -1].forEach(s => {
      roundRectX(body, "lamp", fx, 0.555 * s, 0.60, 0.33, 0.11, 0.035, 1);
      roundRectX(body, s > 0 ? "indR" : "indL", fx + 0.001, 0.665 * s, 0.565, 0.07, 0.03, 0.012, 1);
      roundRectX(body, "grille", fx + 0.003, 0.11 * s, 0.57, 0.14, 0.14, 0.04, 1);
      roundRectX(body, "fog", fx, 0.56 * s, 0.30, 0.12, 0.05, 0.02, 1);
    });
    roundRectX(body, "grille", fx, 0, 0.32, 0.72, 0.10, 0.03, 1);

    const angel = new Builder();
    [1, -1].forEach(s => { torusX(angel, "angel", fx + 0.006, 0.475 * s, 0.60, 0.042, 0.0065); torusX(angel, "angel", fx + 0.006, 0.625 * s, 0.60, 0.042, 0.0065); });

    // Bak: baklys, skilt
    const rx = XR - 0.004;
    [1, -1].forEach(s => {
      roundRectX(body, "tail", rx, 0.56 * s, 0.86, 0.30, 0.09, 0.03, -1);
      roundRectX(body, s > 0 ? "indR" : "indL", rx - 0.001, 0.64 * s, 0.84, 0.08, 0.03, 0.01, -1);
    });
    roundRectX(body, "plate", rx, 0, 0.62, 0.52, 0.11, 0.01, -1);

    // Speil (egne deler, så de kan felles inn)
    [[mirrorR, 1], [mirrorL, -1]].forEach(([B, s]) => {
      const MX = 0.47, z0 = (gw(MX) - 0.01) * s, z1 = (gw(MX) + 0.19) * s;
      box(B, "paint", MX - 0.07, MX + 0.06, belt(MX) + 0.04, belt(MX) + 0.15, Math.min(z0, z1), Math.max(z0, z1));
      box(B, s > 0 ? "indR" : "indL", MX + 0.06, MX + 0.066, belt(MX) + 0.05, belt(MX) + 0.07, Math.min(z0, z1) + 0.04, Math.max(z0, z1) - 0.02);
    });

    return { body, angel, mirrorL, mirrorR, mirrorPivot: (s) => [0.47, 0, gw(0.47) * s] };
  }

  /* ================= WebGL ================= */
  const VS = `
attribute vec3 aPos; attribute vec3 aNor;
uniform mat4 uProj, uView, uModel; uniform mat3 uNorm; uniform float uMirror;
varying vec3 vN; varying vec3 vW;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  w.y *= uMirror;
  vW = w.xyz;
  vec3 n = uNorm * aNor; n.y *= uMirror; vN = n;
  gl_Position = uProj * uView * w;
}`;
  const FS = `
precision mediump float;
varying vec3 vN; varying vec3 vW;
uniform vec3 uColor, uEmis, uCam; uniform float uKind, uAlpha, uMirror;
vec3 env(vec3 r) {
  float top = smoothstep(0.45, 0.95, r.y);
  float side = smoothstep(0.25, 0.0, abs(r.y - 0.18)) * smoothstep(0.2, 0.9, abs(r.x));
  float ring = smoothstep(0.06, 0.0, abs(r.y - 0.05));
  return vec3(0.012) + vec3(1.15) * top + vec3(0.55) * side + vec3(0.18) * ring;
}
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uCam - vW);
  if (dot(N, V) < 0.0) N = -N;
  vec3 L = normalize(vec3(0.25, 1.0, 0.35));
  vec3 L2 = normalize(vec3(-0.6, 0.4, -0.5));
  float dif = max(dot(N, L), 0.0) * 0.75 + max(dot(N, L2), 0.0) * 0.25 + 0.12 + 0.08 * N.y;
  vec3 H = normalize(L + V);
  float F = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  vec3 col;
  if (uKind < 0.5) {            // lakk med klarlakk
    col = uColor * dif * 0.85 + env(R) * mix(0.16, 0.9, F) + vec3(1.0) * pow(max(dot(N, H), 0.0), 90.0) * 0.9;
  } else if (uKind < 1.5) {     // glass
    col = vec3(0.004) + env(R) * mix(0.05, 0.7, F) * vec3(0.85, 0.9, 1.0) + vec3(1.0) * pow(max(dot(N, H), 0.0), 200.0);
  } else if (uKind < 2.5) {     // gummi / matt plast
    col = uColor * dif + vec3(0.25) * pow(max(dot(N, H), 0.0), 20.0) * 0.3;
  } else if (uKind < 3.5) {     // metall (felg)
    col = uColor * dif * 0.4 + env(R) * uColor * 1.3 + vec3(1.0) * pow(max(dot(N, H), 0.0), 60.0) * 0.6;
  } else {                      // lykteglass / lys
    col = uColor * dif * 0.5 + env(R) * mix(0.2, 0.9, F);
  }
  col += uEmis;
  col = col / (1.0 + col * 0.25);
  gl_FragColor = vec4(pow(col, vec3(1.0 / 1.25)), uAlpha);
}`;
  const FLOOR_FS = `
precision mediump float;
varying vec3 vN; varying vec3 vW;
uniform vec3 uColor, uEmis, uCam; uniform float uKind, uAlpha, uMirror;
void main() {
  vec2 q = vW.xz / vec2(2.55, 1.15);
  float sh = smoothstep(1.25, 0.55, length(q));
  float far = smoothstep(1.5, 7.0, length(vW.xz));
  gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(0.62 + 0.36 * far + 0.3 * sh, 0.0, 0.985));
}`;
  const GLOW_VS = `
attribute vec3 aPos; attribute vec3 aNor;
uniform mat4 uProj, uView; uniform float uScale, uMirror;
varying float vI;
void main() {
  vec4 w = vec4(aPos, 1.0); w.y *= uMirror;
  gl_Position = uProj * uView * w;
  gl_PointSize = aNor.x * uScale / gl_Position.w;
  vI = aNor.y;
}`;
  const GLOW_FS = `
precision mediump float;
uniform vec3 uColor; varying float vI;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-d * d * 5.0) * vI;
  gl_FragColor = vec4(uColor * a, a);
}`;

  function compile(gl, vs, fs) {
    const mk = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p, u, aPos: gl.getAttribLocation(p, "aPos"), aNor: gl.getAttribLocation(p, "aNor") };
  }

  function upload(gl, data) {
    const mk = (arr) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return b; };
    return { pos: mk(data.pos), nor: mk(data.nor), count: data.pos.length / 3 };
  }

  function createCarGL(canvas) {
    const gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: false });
    if (!gl) return null;
    const prog = compile(gl, VS, FS), floorProg = compile(gl, VS, FLOOR_FS), glowProg = compile(gl, GLOW_VS, GLOW_FS);

    const model = buildCar();
    const meshes = {};
    const add = (B, part) => Object.keys(B.b).forEach(k => { (meshes[part] = meshes[part] || []).push({ kind: k, buf: upload(gl, B.b[k]) }); });
    add(model.body, "body"); add(model.angel, "angel"); add(model.mirrorL, "mirrorL"); add(model.mirrorR, "mirrorR");
    const floor = upload(gl, { pos: [-12, 0, -12, 12, 0, -12, 12, 0, 12, -12, 0, -12, 12, 0, 12, -12, 0, 12], nor: Array(18).fill(0).map((_, i) => i % 3 === 1 ? 1 : 0) });

    // Glødepunkter: [x, y, z, størrelse, gruppe]
    const glowDefs = [];
    [1, -1].forEach(s => {
      glowDefs.push([XF + 0.03, 0.60, 0.475 * s, 0.11, "angel"], [XF + 0.03, 0.60, 0.625 * s, 0.11, "angel"]);
      glowDefs.push([XF + 0.03, 0.60, 0.555 * s, 0.30, "beam"]);
      glowDefs.push([XF + 0.03, 0.565, 0.665 * s, 0.14, s > 0 ? "indR" : "indL"]);
      glowDefs.push([XR - 0.03, 0.84, 0.64 * s, 0.14, s > 0 ? "indR" : "indL"]);
      glowDefs.push([XR - 0.03, 0.86, 0.52 * s, 0.24, "tail"]);
      glowDefs.push([0.54, belt(0.47) + 0.06, (gw(0.47) + 0.1) * s, 0.08, s > 0 ? "indR" : "indL"]);
    });
    const glowBuf = gl.createBuffer(), glowNor = gl.createBuffer();

    let st = {}, paint = PAINTS.sølv.rgb;
    let yaw = 0.62, pitch = 0.13, dist = 6.6, running = false, lastInteract = 0, dragging = null;

    const COLORS = {
      tire: [0.025, 0.025, 0.028], rim: [0.42, 0.43, 0.45], disc: [0.28, 0.28, 0.3], dark: [0.02, 0.02, 0.022],
      well: [0.006, 0.006, 0.007], trim: [0.012, 0.012, 0.014], grille: [0.01, 0.01, 0.012], fog: [0.25, 0.27, 0.3],
      lamp: [0.32, 0.34, 0.38], plate: [0.85, 0.86, 0.88], tail: [0.35, 0.02, 0.03], indL: [0.45, 0.25, 0.05], indR: [0.45, 0.25, 0.05], angel: [0.6, 0.62, 0.66]
    };
    const KIND = { paint: 0, glass: 1, tire: 2, dark: 2, well: 2, trim: 2, grille: 2, plate: 2, disc: 3, rim: 3, lamp: 4, fog: 4, tail: 4, indL: 4, indR: 4, angel: 4 };

    function emisFor(kind) {
      const amb = [1, 0.62, 0.1];
      if (kind === "angel") { const a = st.angelEyes || 0; return [0.9 * a, 0.95 * a, 1.0 * a]; }
      if (kind === "lamp" && st.lowBeam) return [0.85, 0.82, 0.7];
      if (kind === "fog" && st.lowBeam && st.fog) return [0.8, 0.78, 0.65];
      if (kind === "tail" && st.tail) return [0.9, 0.05, 0.06];
      if (kind === "indL" && st.indicatorLeft) return amb;
      if (kind === "indR" && st.indicatorRight) return amb;
      return [0, 0, 0];
    }

    function resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      return { w, h };
    }

    function drawMeshes(P, view, cam, mirror) {
      gl.useProgram(P.p);
      gl.uniformMatrix4fv(P.u.uProj, false, view.proj);
      gl.uniformMatrix4fv(P.u.uView, false, view.view);
      gl.uniform3fv(P.u.uCam, cam);
      gl.uniform1f(P.u.uMirror, mirror);
      const parts = [["body", IDENT], ["angel", IDENT],
        ["mirrorL", st.mirrorsFolded ? rotYAbout(0.95, model.mirrorPivot(-1)) : IDENT],
        ["mirrorR", st.mirrorsFolded ? rotYAbout(-0.95, model.mirrorPivot(1)) : IDENT]];
      // ugjennomsiktig først, glass til slutt
      [false, true].forEach(glassPass => parts.forEach(([name, M]) => (meshes[name] || []).forEach(m => {
        const isGlass = m.kind === "glass";
        if (isGlass !== glassPass) return;
        gl.uniformMatrix4fv(P.u.uModel, false, M);
        gl.uniformMatrix3fv(P.u.uNorm, false, normal3(M));
        gl.uniform3fv(P.u.uColor, m.kind === "paint" ? paint : (COLORS[m.kind] || [0.5, 0.5, 0.5]));
        gl.uniform3fv(P.u.uEmis, emisFor(m.kind));
        gl.uniform1f(P.u.uKind, KIND[m.kind] || 0);
        let alpha = 1;
        if (isGlass) alpha = st.windows ? 0.75 - 0.35 * st.windows : 1.0;
        gl.uniform1f(P.u.uAlpha, alpha * (mirror < 0 ? 1 : 1));
        if (isGlass) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); }
        gl.bindBuffer(gl.ARRAY_BUFFER, m.buf.pos); gl.enableVertexAttribArray(P.aPos); gl.vertexAttribPointer(P.aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.buf.nor); gl.enableVertexAttribArray(P.aNor); gl.vertexAttribPointer(P.aNor, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, m.buf.count);
        if (isGlass) { gl.disable(gl.BLEND); gl.depthMask(true); }
      })));
    }

    function drawGlow(view, h, mirror) {
      const groups = { angel: [0.75, 0.88, 1.0], beam: [1.0, 0.95, 0.8], tail: [1.0, 0.1, 0.1], indL: [1.0, 0.6, 0.1], indR: [1.0, 0.6, 0.1] };
      const on = { angel: st.angelEyes || 0, beam: st.lowBeam ? 1 : 0, tail: st.tail ? 0.8 : 0, indL: st.indicatorLeft ? 1 : 0, indR: st.indicatorRight ? 1 : 0 };
      gl.useProgram(glowProg.p);
      gl.uniformMatrix4fv(glowProg.u.uProj, false, view.proj);
      gl.uniformMatrix4fv(glowProg.u.uView, false, view.view);
      gl.uniform1f(glowProg.u.uMirror, mirror);
      gl.uniform1f(glowProg.u.uScale, h * 2.2);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false);
      Object.keys(groups).forEach(g => {
        if (!on[g]) return;
        const defs = glowDefs.filter(d => d[4] === g);
        const pos = [], nor = [];
        defs.forEach(d => { pos.push(d[0], d[1], d[2]); nor.push(d[3], on[g] * (mirror < 0 ? 0.35 : 1), 0); });
        gl.uniform3fv(glowProg.u.uColor, groups[g]);
        gl.bindBuffer(gl.ARRAY_BUFFER, glowBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pos), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(glowProg.aPos); gl.vertexAttribPointer(glowProg.aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, glowNor); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(nor), gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(glowProg.aNor); gl.vertexAttribPointer(glowProg.aNor, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.POINTS, 0, defs.length);
      });
      gl.disable(gl.BLEND); gl.depthMask(true);
    }

    function draw() {
      const { w, h } = resize();
      // smal skjerm (mobil): flytt kameraet bakover så hele bilen får plass
      const d = Math.max(dist, 2.75 / (Math.tan(0.26) * (w / h)));
      const cam = [Math.cos(pitch) * Math.sin(yaw) * d, 0.6 + Math.sin(pitch) * d, Math.cos(pitch) * Math.cos(yaw) * d];
      const view = { proj: perspective(0.52, w / h, 0.1, 80), view: lookAt(cam, [0, 0.6, 0], [0, 1, 0]) };
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);

      // 1) speilbilde under gulvet
      drawMeshes(prog, view, cam, -1);
      drawGlow(view, h, -1);
      // 2) gulvet over speilbildet
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(floorProg.p);
      gl.uniformMatrix4fv(floorProg.u.uProj, false, view.proj);
      gl.uniformMatrix4fv(floorProg.u.uView, false, view.view);
      gl.uniformMatrix4fv(floorProg.u.uModel, false, IDENT);
      gl.uniformMatrix3fv(floorProg.u.uNorm, false, normal3(IDENT));
      gl.uniform1f(floorProg.u.uMirror, 1);
      gl.bindBuffer(gl.ARRAY_BUFFER, floor.pos); gl.enableVertexAttribArray(floorProg.aPos); gl.vertexAttribPointer(floorProg.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, floor.nor); gl.enableVertexAttribArray(floorProg.aNor); gl.vertexAttribPointer(floorProg.aNor, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      // 3) bilen
      drawMeshes(prog, view, cam, 1);
      drawGlow(view, h, 1);
    }

    function loop(t) {
      if (!running) return;
      if (!dragging && t - lastInteract > 3000) yaw += 0.0025;
      draw();
      requestAnimationFrame(loop);
    }

    canvas.addEventListener("pointerdown", e => { dragging = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); lastInteract = performance.now(); });
    canvas.addEventListener("pointermove", e => {
      if (!dragging) return;
      yaw -= (e.clientX - dragging.x) * 0.01;
      pitch = clamp(pitch + (e.clientY - dragging.y) * 0.005, 0.02, 1.3);
      dragging = { x: e.clientX, y: e.clientY }; lastInteract = performance.now();
      if (!running) draw();
    });
    const end = () => { dragging = null; lastInteract = performance.now(); };
    canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);

    return {
      gl: true,
      set(s) { st = Object.assign({}, s); if (!running) draw(); },
      setPaint(key) { paint = (PAINTS[key] || PAINTS.sølv).rgb; if (!running) draw(); },
      view(name) {
        const v = { front: [0.62, 0.13], side: [0.0001, 0.06], back: [-2.2, 0.18], top: [0.0001, 1.25] }[name];
        if (v) { yaw = v[0]; pitch = v[1]; lastInteract = performance.now(); if (!running) draw(); }
      },
      start() { if (!running) { running = true; requestAnimationFrame(loop); } },
      stop() { running = false; }
    };
  }

  window.Car3DGL = { createCarGL, PAINTS };
})();
