/*
 * KODEMULIGHETER
 * --------------
 * Populære kodinger for E90-familien (E90/E91/E92/E93, 2005–2012), samlet fra
 * forum og kodelister. Appen SENDER INGEN KODING til bilen: listen brukes til
 * å simulere effekten på den tegnede bilen og som en huskeliste for BimmerCode.
 *
 * sim: hvilken effekt simulatoren viser (se app.js, seksjon KODING)
 * search: hva du kan se etter i BimmerCode (navnene kan variere litt)
 */
window.CODING = {
  cars: {
    e90: {
      name: "3-serie E90 / E91 / E92 / E93 (2005–2012)",
      options: [
        { id: "digitalSpeed", title: "Digital hastighet i displayet", module: "KOMBI", sim: "lcd",
          desc: "Viser hastigheten som tall i det lille displayet i instrumentpanelet.",
          search: "Digital speed" },
        { id: "needleSweep", title: "Nålesveip ved oppstart", module: "KOMBI", sim: "sweep",
          desc: "Viserne for turtall og fart sveiper helt ut og tilbake når du starter bilen.",
          search: "Needle sweep / Gauge sweep" },
        { id: "angelDrl", title: "Englelys som kjørelys", module: "FRM", sim: "drl",
          desc: "Englelysene (ringene i frontlyktene) brukes som kjørelys på dagtid i stedet for nærlyset.",
          search: "Angel eyes as daytime running lights",
          note: "Kjørelys er påbudt i Norge. Er du usikker på om englelysene er godkjent som kjørelys på din bil, behold nærlyset." },
        { id: "comfortBlink5", title: "5 blink ved lett trykk på blinkhendelen", module: "FRM", sim: "blink",
          desc: "Komfortblink gir 5 blink i stedet for 3 – fint ved filskifte på motorvei.",
          search: "Comfort turn signal (number of flashes)" },
        { id: "flashLock", title: "Blink ved låsing og opplåsing", module: "CAS / FRM", sim: "flash",
          desc: "Blinklysene bekrefter når du låser (1 blink) og låser opp (2 blink).",
          search: "Confirmation flash lock / unlock" },
        { id: "comfortClose", title: "Lukk vinduer med fjernkontrollen", module: "CAS / FRM", sim: "windows",
          desc: "Hold inne låseknappen på nøkkelen, så lukkes alle vinduer (og soltak).",
          search: "Comfort closing with key" },
        { id: "mirrorFold", title: "Fell inn speilene ved låsing", module: "FRM", sim: "mirrors",
          desc: "Speilene felles inn når bilen låses, og ut igjen når den låses opp.",
          search: "Fold mirrors when locking",
          needs: "Krever elektrisk innfellbare speil fra fabrikken." },
        { id: "autoLock", title: "Automatisk låsing ved kjøring", module: "CAS", sim: "autolock",
          desc: "Dørene låses av seg selv når farten passerer ca. 15 km/t.",
          search: "Auto lock at speed" },
        { id: "unlockAll", title: "Lås opp alle dører med ett trykk", module: "CAS", sim: "unlockall",
          desc: "Første trykk på nøkkelen låser opp alle dører, ikke bare førerdøren.",
          search: "Unlock all doors / Single unlock" },
        { id: "followMe", title: "Lengre «følg meg hjem»-lys", module: "FRM", sim: "follow",
          desc: "Nærlyset står på lenger etter at du har låst bilen i mørket.",
          search: "Follow me home duration" }
      ],
      blocked: [
        { title: "Fjerne airbagvarsel / setesensor", why: "Setesensoren avgjør om passasjerairbagen utløses. Å kode den bort kan skade passasjeren og er manipulering ved EU-kontroll.", guide: "sbe" },
        { title: "Fjerne slitasjevarsel for bremseklosser", why: "Uten varsel kan klossene slites ned til metall, og bremseevnen svekkes.", guide: "brake" },
        { title: "Fjerne setebeltevarsel", why: "Varselet er et sikkerhetssystem. Det tas ikke med i appen." }
      ]
    }
  }
};
