/*
 * Feilkodedatabase (OBD2 / DTC) med forklaringer på norsk.
 * Fokus på koder som er vanlige på BMW 1-serie (E81/E87, F20/F21, F40)
 * med N43/N46/N47/N13/B38/B47/B48-motorer.
 *
 * severity: "lav" | "middels" | "høy"
 */
window.DTC_DATABASE = {
  P0011: {
    title: "Kamaksel-timing for tidlig – innsug (bank 1)",
    system: "Ventilstyring (VANOS)",
    severity: "middels",
    description: "Motorstyringen registrerer at innsugskamakselen står lenger fremme enn den har bedt om. På BMW skyldes dette ofte VANOS-systemet.",
    causes: ["Defekt eller tilstoppet VANOS-magnetventil", "Lavt eller gammelt motoroljenivå", "Strukket registerkjede (kjent på N47/N13)", "Feil på kamakselgiver"],
    action: "Sjekk oljenivå og oljekvalitet først. Rens eller bytt VANOS-magnetventil. Hører du rasling ved kaldstart, bør registerkjeden kontrolleres snarest."
  },
  P0014: {
    title: "Kamaksel-timing for tidlig – eksos (bank 1)",
    system: "Ventilstyring (VANOS)",
    severity: "middels",
    description: "Eksoskamakselen står ikke der motorstyringen forventer.",
    causes: ["Defekt VANOS-magnetventil (eksos)", "Lavt oljenivå eller feil oljetype", "Slitt registerkjede"],
    action: "Kontroller olje, deretter VANOS-ventil og kamakselgiver. La et verksted måle kjedestrekk ved gjentatt feil."
  },
  P0016: {
    title: "Veivaksel/kamaksel-posisjon stemmer ikke overens",
    system: "Ventilstyring",
    severity: "høy",
    description: "Signalene fra veivakselgiver og kamakselgiver passer ikke sammen. Det kan bety at registerkjeden har hoppet eller er strukket.",
    causes: ["Strukket registerkjede eller defekt kjedestrammer", "Defekt kamaksel- eller veivakselgiver", "VANOS-feil"],
    action: "Kjør forsiktig og få bilen undersøkt raskt. En registerkjede som ryker kan gi stor motorskade."
  },
  P0101: {
    title: "Luftmassemåler – signal utenfor område",
    system: "Luftinntak",
    severity: "middels",
    description: "Målingen fra luftmassemåleren (MAF) stemmer ikke med det motorstyringen forventer ut fra turtall og last.",
    causes: ["Skitten eller defekt luftmassemåler", "Lekkasje i innsugsslanger", "Tett luftfilter"],
    action: "Kontroller luftfilter og slanger for sprekker. Rens luftmassemåleren med egnet MAF-rens, eller bytt den."
  },
  P0113: {
    title: "Innsugsluft-temperaturgiver – høyt signal",
    system: "Luftinntak",
    severity: "lav",
    description: "Giveren for innsugsluftens temperatur rapporterer en urimelig høy verdi, ofte fordi kretsen er brutt.",
    causes: ["Løs eller korrodert plugg", "Defekt temperaturgiver (ofte integrert i MAF)", "Brudd i ledning"],
    action: "Sjekk pluggen på luftmassemåleren/giveren. Bytt giver ved behov."
  },
  P0117: {
    title: "Kjølevæsketemperatur-giver – lavt signal",
    system: "Kjølesystem",
    severity: "middels",
    description: "Temperaturgiveren for kjølevæske gir et signal som er for lavt (tyder på kortslutning).",
    causes: ["Kortslutning i ledning", "Defekt temperaturgiver"],
    action: "Kontroller ledning og plugg. Bytt giveren om feilen vedvarer. Følg med på temperaturen."
  },
  P0118: {
    title: "Kjølevæsketemperatur-giver – høyt signal",
    system: "Kjølesystem",
    severity: "middels",
    description: "Temperaturgiveren gir et for høyt signal, ofte fordi kretsen er brutt.",
    causes: ["Løs plugg eller brudd i ledning", "Defekt temperaturgiver"],
    action: "Sjekk plugg og ledninger. Bytt giver ved behov. Viften kan gå konstant mens feilen er aktiv."
  },
  P0128: {
    title: "Kjølevæsketemperatur under termostatens arbeidstemperatur",
    system: "Kjølesystem",
    severity: "lav",
    description: "Motoren bruker for lang tid på å bli varm, eller holder seg under normal driftstemperatur. Det skyldes nesten alltid en termostat som henger åpen.",
    causes: ["Termostat som henger åpen (svært vanlig på BMW)", "Defekt temperaturgiver", "Lavt kjølevæskenivå"],
    action: "Bytt termostat. Kald motor gir høyere forbruk, mer slitasje og dårlig varme i kupeen."
  },
  P0171: {
    title: "For magert blandingsforhold (bank 1)",
    system: "Drivstoff / luftinntak",
    severity: "middels",
    description: "Motoren får for mye luft i forhold til drivstoff. Motorstyringen har nådd grensen for hvor mye den kan kompensere.",
    causes: ["Falsk luft / vakuumlekkasje (f.eks. veivhusventilasjon/CCV)", "Defekt eller skitten luftmassemåler", "Lavt drivstofftrykk eller tett drivstoffilter", "Lekkasje ved ventildekselpakning"],
    action: "Se etter lekkasjer i slanger og veivhusventilasjon. Kontroller luftmassemåler og drivstofftrykk."
  },
  P0172: {
    title: "For rikt blandingsforhold (bank 1)",
    system: "Drivstoff",
    severity: "middels",
    description: "Motoren får for mye drivstoff i forhold til luft.",
    causes: ["Lekkende injektor", "Defekt lambdasonde", "Feil på luftmassemåler", "For høyt drivstofftrykk"],
    action: "Kontroller injektorer og lambdasonde. Kan gi høyt forbruk og skade katalysatoren over tid."
  },
  P0234: {
    title: "Overtrykk i turbo",
    system: "Turbo",
    severity: "høy",
    description: "Ladetrykket fra turboen er høyere enn tillatt.",
    causes: ["Fastlåst wastegate eller VNT-mekanisme", "Defekt trykkgiver for ladetrykk", "Feil på trykkomformer/vakuumstyring"],
    action: "Unngå full gass. Motoren går ofte i nødprogram. Få turbostyringen kontrollert."
  },
  P0299: {
    title: "For lavt ladetrykk (turbo)",
    system: "Turbo",
    severity: "middels",
    description: "Turboen leverer mindre trykk enn motorstyringen ber om. Bilen føles ofte kraftløs.",
    causes: ["Lekkasje i ladeluftslanger eller intercooler", "Defekt turbo eller wastegate", "Vakuumlekkasje til turbostyringen"],
    action: "Se etter løse eller sprukne ladeluftslanger (vanlig). Få turboen kontrollert hvis slangene er hele."
  },
  P0300: {
    title: "Tilfeldig feiltenning / flere sylindre",
    system: "Tenning",
    severity: "høy",
    description: "Motorstyringen registrerer feiltenning på flere sylindre. Motoren kan gå ujevnt og riste.",
    causes: ["Slitte tennplugger", "Defekte tennspoler", "Falsk luft", "Drivstoffproblem"],
    action: "Unngå hard kjøring: feiltenning kan ødelegge katalysatoren. Kontroller tennplugger og tennspoler."
  },
  P0301: {
    title: "Feiltenning sylinder 1",
    system: "Tenning",
    severity: "høy",
    description: "Sylinder 1 tenner ikke som den skal.",
    causes: ["Defekt tennspole (vanlig på BMW)", "Slitt tennplugg", "Defekt injektor"],
    action: "Bytt tennspolen med en annen sylinder for å se om feilen flytter seg. Bytt det som er defekt."
  },
  P0302: {
    title: "Feiltenning sylinder 2",
    system: "Tenning",
    severity: "høy",
    description: "Sylinder 2 tenner ikke som den skal.",
    causes: ["Defekt tennspole", "Slitt tennplugg", "Defekt injektor"],
    action: "Bytt tennspolen med en annen sylinder for å se om feilen flytter seg."
  },
  P0303: {
    title: "Feiltenning sylinder 3",
    system: "Tenning",
    severity: "høy",
    description: "Sylinder 3 tenner ikke som den skal.",
    causes: ["Defekt tennspole", "Slitt tennplugg", "Defekt injektor"],
    action: "Bytt tennspolen med en annen sylinder for å se om feilen flytter seg."
  },
  P0304: {
    title: "Feiltenning sylinder 4",
    system: "Tenning",
    severity: "høy",
    description: "Sylinder 4 tenner ikke som den skal.",
    causes: ["Defekt tennspole", "Slitt tennplugg", "Defekt injektor"],
    action: "Bytt tennspolen med en annen sylinder for å se om feilen flytter seg."
  },
  P0335: {
    title: "Veivakselgiver – kretsfeil",
    system: "Motorstyring",
    severity: "høy",
    description: "Motorstyringen får ikke signal fra veivakselgiveren. Motoren kan stoppe eller la seg ikke starte.",
    causes: ["Defekt veivakselgiver", "Skadet ledning eller plugg", "Oljelekkasje inn i pluggen"],
    action: "Bytt veivakselgiver og kontroller ledningsnettet. Bilen kan stoppe uten forvarsel."
  },
  P0340: {
    title: "Kamakselgiver – kretsfeil",
    system: "Motorstyring",
    severity: "middels",
    description: "Ingen eller ugyldig signal fra kamakselgiveren.",
    causes: ["Defekt kamakselgiver", "Oljelekkasje i pluggen", "Ledningsfeil"],
    action: "Kontroller plugg og giver. Kan gi lang starttid."
  },
  P0401: {
    title: "EGR – for lav gjennomstrømning",
    system: "Eksos / EGR",
    severity: "middels",
    description: "For lite eksos resirkuleres via EGR-ventilen. Vanlig på dieselmotorer (N47/B47).",
    causes: ["Sotet EGR-ventil", "Tett EGR-kjøler", "Defekt EGR-ventil"],
    action: "Rens eller bytt EGR-ventil. Mye bykjøring øker risikoen for sotopphoping."
  },
  P0420: {
    title: "Katalysatorens virkningsgrad under grense (bank 1)",
    system: "Eksos",
    severity: "middels",
    description: "Lambdasonden etter katalysatoren viser at katalysatoren ikke renser godt nok.",
    causes: ["Slitt katalysator", "Defekt lambdasonde (bak)", "Eksoslekkasje", "Tidligere feiltenning"],
    action: "Sjekk lambdasonder og eksoslekkasjer før du bytter katalysator. Kan gi problemer på EU-kontroll."
  },
  P0455: {
    title: "Stor lekkasje i fordampingssystemet (EVAP)",
    system: "Drivstofftank / EVAP",
    severity: "lav",
    description: "Systemet som fanger opp bensindamp fra tanken har en stor lekkasje.",
    causes: ["Tanklokket er løst eller defekt", "Sprukket slange", "Defekt lekkasjepumpe (DMTL)"],
    action: "Kontroller at tanklokket er skrudd godt til. Slett koden og se om den kommer tilbake."
  },
  P0480: {
    title: "Kjølevifte – kretsfeil",
    system: "Kjølesystem",
    severity: "høy",
    description: "Elektrisk kjølevifte styres ikke riktig. Motoren kan overopphetes, særlig i kø.",
    causes: ["Defekt viftemotor eller styreenhet (vanlig på BMW)", "Brent sikring", "Ledningsfeil"],
    action: "Følg nøye med på motortemperaturen. Få viften reparert før du kjører i kø eller varmt vær."
  },
  P0505: {
    title: "Tomgangsregulering – feil",
    system: "Motorstyring",
    severity: "lav",
    description: "Motorstyringen klarer ikke å holde ønsket tomgangsturtall.",
    causes: ["Skitten gasspjeldhus", "Falsk luft", "Defekt tomgangsventil"],
    action: "Rens gasspjeldhuset og se etter vakuumlekkasjer."
  },
  P0562: {
    title: "Systemspenning lav",
    system: "Elektrisk / lading",
    severity: "middels",
    description: "Motorstyringen måler for lav spenning i det elektriske anlegget.",
    causes: ["Svakt eller gammelt batteri", "Defekt dynamo eller spenningsregulator", "Dårlig jordforbindelse", "Batteriet er ikke registrert etter bytte (BMW krever registrering)"],
    action: "Mål batterispenningen: ca. 12,6 V med motoren av og 13,8–14,8 V når den går. Bytt batteri eller sjekk dynamoen."
  },
  P0563: {
    title: "Systemspenning høy",
    system: "Elektrisk / lading",
    severity: "middels",
    description: "Spenningen i det elektriske anlegget er for høy. Det kan skade elektronikken.",
    causes: ["Defekt spenningsregulator i dynamoen", "Feil ved bruk av lader/startkabler"],
    action: "Få ladesystemet kontrollert. Over 15 V over tid kan skade batteri og styreenheter."
  },
  P0597: {
    title: "Termostat-varmeelement – åpen krets",
    system: "Kjølesystem",
    severity: "lav",
    description: "BMW bruker en elektronisk styrt termostat med varmeelement. Kretsen til varmeelementet er brutt.",
    causes: ["Defekt termostat (varmeelement)", "Plugg eller ledning skadet"],
    action: "Bytt termostaten. Dette er en kjent og vanlig feil på BMW-bensinmotorer."
  },
  P0700: {
    title: "Feil i girkasse-styring",
    system: "Automatgir",
    severity: "middels",
    description: "Girkassens styreenhet har lagret en egen feilkode og ber motorstyringen tenne motorlampen.",
    causes: ["Feil i automatgirkassen (detaljert kode ligger i girkassens styreenhet)", "Lavt girolje-nivå", "Ventilhus- eller ledningsfeil"],
    action: "Les ut koder fra girkassens styreenhet med et BMW-kompatibelt verktøy for å finne den egentlige feilen."
  },
  P2187: {
    title: "For magert ved tomgang (bank 1)",
    system: "Drivstoff / luftinntak",
    severity: "lav",
    description: "Blandingen er for mager ved tomgang. Det tyder ofte på falsk luft.",
    causes: ["Defekt membran i veivhusventilasjon (CCV)", "Lekkasje i innsugsmanifold", "Sprukket vakuumslange"],
    action: "Gjør en røyktest for å finne vakuumlekkasjer, og sjekk CCV-ventilen."
  },
  P2463: {
    title: "Dieselpartikkelfilter (DPF) – for mye sot",
    system: "Eksos / DPF",
    severity: "middels",
    description: "Partikkelfilteret er fullt av sot og må regenereres.",
    causes: ["Mye kort kjøring i by", "Regenerering har blitt avbrutt", "Defekt differansetrykkgiver"],
    action: "Kjør 20–30 minutter i jevn fart på motorvei for å regenerere filteret. Hjelper ikke det, må verkstedet tvangsregenerere."
  }
};

/* Forklarer oppbygningen av en hvilken som helst OBD2-kode, også ukjente. */
window.explainDtcStructure = function (code) {
  const c = (code || "").toUpperCase().trim();
  if (!/^[PCBU][0-3][0-9A-F]{3}$/.test(c)) return null;

  const systems = {
    P: "Drivlinje (motor og girkasse)",
    C: "Understell (bremser, ABS, styring)",
    B: "Karosseri (airbag, klima, lys)",
    U: "Nettverk / kommunikasjon mellom styreenheter"
  };
  const types = {
    "0": "Generisk kode (lik for alle bilmerker)",
    "1": "Produsentspesifikk kode (BMW-egen betydning)",
    "2": "Generisk (P2xxx) / produsentspesifikk (andre)",
    "3": "Generisk (P3xxx) / produsentspesifikk (andre)"
  };
  const pSub = {
    "0": "Drivstoff, luft og utslipp",
    "1": "Drivstoff- og luftmåling",
    "2": "Drivstoff- og luftmåling (injektorkrets)",
    "3": "Tenning og feiltenning",
    "4": "Ekstra utslippskontroll (EGR, EVAP, katalysator)",
    "5": "Fart, tomgang og hjelpesystemer",
    "6": "Motorstyringsenhet og utganger",
    "7": "Girkasse",
    "8": "Girkasse",
    "9": "Girkasse",
    "A": "Hybrid / elektrisk drift",
    "B": "Hybrid / elektrisk drift",
    "C": "Hybrid / elektrisk drift"
  };

  return {
    code: c,
    system: systems[c[0]],
    type: types[c[1]],
    subsystem: c[0] === "P" ? (pSub[c[2]] || "Ukjent undergruppe") : "Se produsentens dokumentasjon"
  };
};
