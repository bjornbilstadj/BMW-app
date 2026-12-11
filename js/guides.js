/*
 * VEILEDNINGER
 * ------------
 * Steg-for-steg-reparasjoner med egne tegninger (ikke kopier fra BMW).
 * Henviser til instruksjonsboken der det er nyttig.
 * Kilder: BMW Service Information (fukt i setematte, flytte setet), BMW-forum.
 */
(function () {
  "use strict";

  const C = { line: "#6b7889", body: "#2f3b4b", acc: "#e8b33a", red: "#f0524a", blue: "#81c4ff", text: "#9aa7b8" };
  const svg = (inner, vb) => `<svg viewBox="${vb || "0 0 300 170"}" class="guide-svg" role="img">${inner}</svg>`;
  const label = (x, y, t, col, anchor) => `<text x="${x}" y="${y}" fill="${col || C.text}" font-size="11" text-anchor="${anchor || "start"}" font-family="Segoe UI, sans-serif">${t}</text>`;
  const arrow = (x1, y1, x2, y2, col) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col || C.acc}" stroke-width="2"/><circle cx="${x2}" cy="${y2}" r="3.5" fill="${col || C.acc}"/>`;

  const ART = {
    // Batteriet i bagasjerommet (E90: under gulvet, høyre side)
    battery: svg(`
      <path d="M30 140 L60 50 L240 50 L270 140 Z" fill="${C.body}" stroke="${C.line}"/>
      <path d="M60 50 L80 20 L220 20 L240 50" fill="none" stroke="${C.line}" stroke-dasharray="4 4"/>
      <rect x="175" y="85" width="62" height="38" rx="4" fill="#1a222e" stroke="${C.acc}" stroke-width="2"/>
      <rect x="185" y="78" width="10" height="7" fill="${C.red}"/><rect x="217" y="78" width="10" height="7" fill="${C.line}"/>
      ${label(190, 109, "12V", C.acc)}
      ${arrow(110, 75, 186, 80)}
      ${label(40, 165, "Bagasjerom: løft gulvplaten på høyre side")}
      ${label(20, 72, "Minus (−) løsnes først")}`),

    // Sete sett fra siden med gul plugg under
    seat: svg(`
      <path d="M90 115 L200 115 Q210 115 210 105 L210 95 Q210 88 200 88 L100 88 Q88 88 88 100 Z" fill="${C.body}" stroke="${C.line}"/>
      <path d="M200 88 L232 20 Q236 12 226 10 L214 10 Q206 10 204 18 L182 88" fill="${C.body}" stroke="${C.line}"/>
      <rect x="95" y="122" width="120" height="8" rx="3" fill="#1a222e" stroke="${C.line}"/>
      <line x1="60" y1="140" x2="250" y2="140" stroke="${C.line}"/>
      <rect x="130" y="126" width="18" height="11" rx="2" fill="${C.acc}"/>
      <path d="M139 126 Q139 112 150 104" stroke="${C.acc}" stroke-width="2" fill="none"/>
      ${arrow(70, 60, 132, 128)}
      ${label(20, 52, "Gul plugg under setet")}
      ${label(20, 160, "Passasjersete sett fra siden")}`),

    // Setet sett ovenfra med sensormatte og fukt
    mat: svg(`
      <rect x="95" y="20" width="110" height="130" rx="16" fill="${C.body}" stroke="${C.line}"/>
      <rect x="110" y="62" width="80" height="74" rx="8" fill="none" stroke="${C.blue}" stroke-dasharray="5 4"/>
      <path d="M150 74 Q160 88 150 96 Q140 88 150 74 Z" fill="${C.blue}"/>
      ${label(150, 120, "sensormatte", C.blue, "middle")}
      ${label(20, 40, "Fukt i setet kan")}
      ${label(20, 54, "gi airbagfeil")}
      ${label(215, 90, "Tørk setet")}
      ${label(215, 104, "godt")}`),

    // Instrumentpanel med knapp
    cluster: svg(`
      <rect x="20" y="20" width="260" height="110" rx="26" fill="#07090c" stroke="#243041"/>
      <circle cx="80" cy="75" r="40" fill="#0b0f14" stroke="#243041"/><circle cx="220" cy="75" r="40" fill="#0b0f14" stroke="#243041"/>
      <rect x="125" y="88" width="50" height="24" rx="4" fill="#140c05" stroke="#3a2510"/>
      ${label(150, 104, "CBS", "#ffb347", "middle")}
      <circle cx="248" cy="122" r="7" fill="${C.acc}"/>
      ${arrow(270, 160, 252, 127)}
      ${label(150, 162, "Knappen for trippteller (nede til høyre)", C.text, "middle")}`, "0 0 300 170"),

    // Hjul med kaliper og slitasjesensor
    caliper: svg(`
      <circle cx="120" cy="85" r="68" fill="#0b0f14" stroke="${C.line}"/>
      <circle cx="120" cy="85" r="50" fill="none" stroke="#3b4859" stroke-width="10"/>
      <circle cx="120" cy="85" r="14" fill="#1a222e" stroke="${C.line}"/>
      <path d="M150 30 Q185 50 185 85 Q185 120 150 140 L160 150 Q200 125 200 85 Q200 45 160 20 Z" fill="${C.red}" opacity=".85"/>
      <rect x="168" y="70" width="6" height="30" fill="${C.acc}"/>
      <path d="M174 85 Q220 85 240 60" stroke="${C.acc}" stroke-width="2" fill="none"/>
      <rect x="236" y="50" width="16" height="12" rx="2" fill="${C.acc}"/>
      ${label(214, 44, "sensor + plugg")}
      ${label(20, 165, "Klossen bør være minst ca. 3–4 mm tykk")}`),

    // Bil ovenfra med sensorplassering
    sensors: svg(`
      <rect x="110" y="15" width="80" height="140" rx="30" fill="${C.body}" stroke="${C.line}"/>
      <rect x="98" y="35" width="12" height="28" rx="3" fill="#0b0f14"/><rect x="190" y="35" width="12" height="28" rx="3" fill="#0b0f14"/>
      <rect x="98" y="108" width="12" height="28" rx="3" fill="#0b0f14"/><rect x="190" y="108" width="12" height="28" rx="3" fill="#0b0f14"/>
      <circle cx="104" cy="49" r="7" fill="none" stroke="${C.acc}" stroke-width="2.5"/>
      <circle cx="196" cy="122" r="7" fill="none" stroke="${C.acc}" stroke-width="2.5"/>
      ${label(150, 10, "FRAM", C.text, "middle")}
      ${label(20, 52, "Venstre foran", C.acc)}
      ${label(212, 126, "Høyre bak", C.acc)}`)
  };

  window.GUIDES_ART = ART;
  window.GUIDES = {
    sbe: {
      title: "Airbaglampe: setesensor i passasjersetet",
      car: "E90 / E91 / E92 / E93",
      intro: "Lyser airbaglampen, og feilen gjelder setesensoren (SBE / setebelegg) på passasjersiden, er årsaken ofte en løs plugg, fukt eller en defekt sensormatte. Du skal ikke kode bort sensoren – den bestemmer om passasjerairbagen utløses.",
      manual: "Instruksjonsboken (hanskerommet, eller BMW Driver's Guide-appen) har tegninger av airbagene og kontrollampen under kapittelet om sikkerhet / airbager.",
      safety: "Airbager kan utløses ved feil arbeid. Koble alltid fra 12V-batteriet før du rører pluggene under setet. Mål aldri med multimeter på airbagplugger.",
      steps: [
        { title: "Les feilkoden", text: "Bruk appen: Feilkoder → Alle styreenheter → Skann. Se på ACSM (airbag). Skriv ned kodene – de viser om feilen er i plugg, ledning eller matte.", art: null, link: "#dtc" },
        { title: "Koble fra 12V-batteriet", text: "Tenning av og nøkkelen ut. Batteriet står i bagasjerommet under gulvplaten på høyre side. Løsne minuspolen (−) først, og vent minst 5 minutter.", art: "battery" },
        { title: "Sjekk den gule pluggen under setet", text: "Skyv passasjersetet helt frem og se under det bakfra. Finn den gule pluggen. Trekk den forsiktig fra hverandre, se etter grønt belegg (irr), og trykk den godt sammen igjen til den klikker. Sjekk at ledningen ikke er klemt av setets skinner.", art: "seat" },
        { title: "Sjekk for fukt", text: "BMW har selv beskrevet at fukt i setet (søl, våte klær, vann fra en lekk dør) kan gi denne feilen. Tørk setet godt, gjerne over natten med varme i bilen.", art: "mat" },
        { title: "Koble til batteriet og test", text: "Koble til minus (−) igjen. Sett deg i passasjersetet og flytt setet litt frem og tilbake – BMW nevner dette som en løsning i noen tilfeller. Slå på tenningen og se om lampen slukker." },
        { title: "Slett feilkoden", text: "En lagret airbagkode kan holde lampen tent selv etter at feilen er borte. Tenning på, motor av. Gå til Feilkoder → Alle styreenheter → Skann, og trykk «Slett airbagkoder» under ACSM (to trykk). Appen leser kodene på nytt etterpå: kommer koden tilbake med en gang, er feilen fortsatt der.", link: "#dtc" },
        { title: "Hjelper ikke dette?", text: "Da er sensormatten i setet trolig defekt og må byttes. Det krever at setetrekket tas av, og bør gjøres av et verksted eller en med erfaring. Ikke bruk «emulatorer» som lurer airbagstyringen." }
      ]
    },
    brake: {
      title: "Bremseklosser: slitasjevarsel og nullstilling",
      car: "E90 / E91 / E92 / E93",
      intro: "Bilen bruker CBS (behovsstyrt service). En slitasjesensor i bremseklossen gir beskjed når klossene nærmer seg slitegrensen. Når varselet kommer, har klossene vanligvis noen hundre kilometer igjen.",
      manual: "Se instruksjonsboken under «Servicebehov» / CBS for hvordan servicemeldingene vises i instrumentpanelet.",
      safety: "Bremser er et sikkerhetssystem. Er du usikker på bytte av klosser, la et verksted gjøre det.",
      steps: [
        { title: "Se hvilken aksel det gjelder", text: "Instrumentpanelet viser om det er bremseklossene foran eller bak. Du kan også se dette i servicemenyen (se steg 5)." },
        { title: "Finn sensoren", text: "På E90 sitter slitasjesensoren vanligvis ved venstre forhjul og høyre bakhjul.", art: "sensors" },
        { title: "Sjekk klossene", text: "Se gjennom felgen. Klossen bør ha minst ca. 3–4 mm friksjonsmateriale igjen. Er den tynnere, bytt klosser på begge sider av akselen.", art: "caliper" },
        { title: "Bytt klosser og sensor", text: "Sensoren kan bare brukes én gang. Den er billig (ca. 100–200 kr) – kjøp en ny sammen med klossene. Klikk pluggen godt sammen og legg ledningen i holderne." },
        { title: "Nullstill servicevarselet", text: "Tenning på (trykk start uten å trå på bremsen). Vent til displayet bare viser klokken. Hold inne knappen for tripptelleren i ca. 10 sekunder til servicemenyen vises. Trykk kort for å bla til bremseklosser (foran eller bak). Hold inne til «Nullstille?» vises, slipp, og hold inne igjen til den bekrefter. Fremgangsmåten kommer fra BMW-forum og kan variere litt mellom årsmodeller.", art: "cluster" },
        { title: "Kommer varselet tilbake?", text: "Da er sensoren eller pluggen ikke koblet riktig, eller ledningen er skadet. Sjekk pluggen bak hjulet. Varsel rett etter bytte betyr nesten alltid plugg/sensor." }
      ]
    }
  };
})();
