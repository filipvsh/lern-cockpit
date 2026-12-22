/* =====================================================================
   LERN-COCKPIT · EINSTELLUNGEN SPEICHERN
   Lernstand, Merkliste, Fehlerheft, Checklisten … liegen als Einstellungen in Supabase (Tabelle einstellungen, je Zeile ein Wert).

   setSetting(name, wert)          speichern
   setSetting(name, wert, 1200)    speichern, aber erst nach dieser Pause (ms) losschicken – für viele kleine Änderungen

   Was dabei passiert:
   1. Der neue Wert gilt sofort und liegt zusätzlich auf dem Gerät (localStorage lc_offen), bis der Server ihn hat. Ohne Netz geht
      nichts verloren: Nachgereicht wird, sobald wieder Netz da ist, alle 30 Sekunden und beim nächsten Start.
   2. Vor dem Abschicken holt sich das Gerät den Stand vom Server und führt beide zusammen (spMische). Was nur hier oder nur auf einem
      anderen Gerät geändert wurde, bleibt beides erhalten, auch tief in verschachtelten Werten. Haben beide dasselbe Feld geändert,
      gilt das Neuere. Ersetzt wird auf dem Server nur, wenn dort seit dem Holen niemand gespeichert hat, sonst noch einmal von vorn.
      So löschen sich iPad und Mac nicht gegenseitig etwas.
   setSetting wartet nicht auf den Server, die Oberfläche macht sofort weiter. Wer ihn wirklich braucht (z. B. vor einer Probe-Nachricht):
   await Api.idle(), oder await spJetzt() – das wartet höchstens SP_WARTEN Millisekunden (true = alles auf dem Server).
   ===================================================================== */
const SP_WARTEN = 900;
const SP_SUMME = /^(xp_total|lektion_xp|perfekt)$/;          // Zähler: Was auf zwei Geräten dazukam, zählt zusammen
const SP_TEXT = /^(schreiben_|extrem_szenen_)/;              // eigene Texte: Im Zweifel bleibt der längere
/* basis: was der Server zuletzt hatte (JSON je Name) · da: zuletzt angekommen · fest: vom Server abgelehnt · eng: bei diesem Stand auf dem Server hat das Ersetzen nicht geklappt
   id: drei Ziffern für dieses Gerät (die letzte nie 0, denn die lässt die Datenbank weg) */
const SP = { uid: null, lauf: null, neu: false, weg: false, nr: Date.now(), id: "" + Math.floor(10 + Math.random() * 90) + Math.floor(1 + Math.random() * 9), basis: {}, da: {}, fest: {}, eng: {}, zeit: null, mem: null };
const spUid = () => Api.isOpen ? "open" : (Api.user && Api.user.id) || "";
/** JSON mit sortierten Feldern, denn der Server gibt sie in anderer Reihenfolge zurück */
const spJs = x => JSON.stringify(x, (k, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(f => [f, v[f]])) : v);
const spKopie = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
/** Was der Server noch nicht hat: { name: { b: Stand auf dem Server, von dem aus geändert wurde, w: Wert hier, z: { Stelle: Zeit der Änderung }, n: Nummer, s: unterwegs } }
    s = [{ st: Stempel, n: Nummer, w: Wert damals, falls hier seitdem etwas dazukam }]. Steht mit auf dem Gerät: Wird die App geschlossen, bevor die
    Antwort da ist, erkennt sie beim nächsten Start am Stempel, dass es angekommen ist – sonst würden Punkte doppelt zählen */
function spLesen() { let o = null; try { o = SP.mem ? JSON.parse(SP.mem) : lsGet("lc_offen", null); } catch (e) { } return o && o.uid === spUid() && o.o ? o : { uid: spUid(), o: {} }; }
function spSchreiben(o) {
  const js = JSON.stringify(o); SP.mem = null;
  try { if (Object.keys(o.o).length) localStorage.setItem("lc_offen", js); else localStorage.removeItem("lc_offen"); }
  catch (e) { SP.mem = js; }   // Gerätespeicher voll → wenigstens bis zum Schließen behalten
}
const spZahl = () => Object.values(spLesen().o).reduce((a, p) => a + Object.keys(p.z).length, 0);

/* ---------- Zwei Stände zusammenführen ---------- */
const spObj = x => !!x && typeof x === "object" && !Array.isArray(x);
const spZeilen = l => Array.isArray(l) && l.every(x => spObj(x) && x.id != null);
const spFlach = x => Object.values(x).every(v => !v || typeof v !== "object");
/** Wert in Einträge zerlegen: Objekt → seine Felder, Liste mit ids → ihre Zeilen, sonst null (Zahl, Text, Liste ohne ids) */
const spTeile = v => spObj(v) ? v : spZeilen(v) ? Object.fromEntries(v.map(x => [String(x.id), x])) : null;
/** An welchen Stellen unterscheiden sich zwei Werte? melde("\nKlausur\nst\n3") */
function spStellen(a, b, melde, ort = "") {
  if (spJs(a) === spJs(b)) return;
  const A = spTeile(a), B = spTeile(b);
  if (A && B && spObj(a) === spObj(b)) new Set([...Object.keys(A), ...Object.keys(B)]).forEach(k => spStellen(A[k], B[k], melde, ort + "\n" + k)); else melde(ort);
}
/** Wann wurde hier an dieser Stelle (oder darüber, darunter) zuletzt etwas geändert? */
const spWann = (z, ort) => Math.max(0, ...Object.keys(z || {}).filter(k => (k + "\n").startsWith(ort + "\n") || (ort + "\n").startsWith(k + "\n")).map(k => z[k]));
/** p = { b, w, z } (siehe spLesen) mit dem Stand vom Server zusammenführen, den dort zuletzt jemand um „um“ (ms) gespeichert hat */
function spMische(name, p, server, um) {
  const geaendert = (ort, los) => los.length > 0 && spWann(p.z, ort) > 0, unseres = (s, ort, los) => geaendert(ort, los) && los.some(x => spJs(x) === spJs(s));
  const misch = (b, m, s, ort, los) => {   // los: was von hier schon einmal losgeschickt wurde, ohne dass eine Antwort kam
    if (SP_SUMME.test(name) && typeof m === "number" && typeof s === "number") return s + m - (+b || 0);
    const B = spJs(b), M = spJs(m), S = spJs(s), in_ = k => los.map(spTeile).filter(Boolean).map(x => x[k]);
    const tief = !!(spTeile(m) && spTeile(s)) && spObj(m) === spObj(s);
    if (M === S) return s;
    if (!tief && unseres(s, ort, los)) return m;   // dort steht noch, was vorhin von hier kam – seitdem hat es sich hier geändert
    if (M === B && !(tief && geaendert(ort, los))) return s;   // hier nichts geändert
    if (S === B) return m;                 // dort nichts geändert
    const neueres = () => spWann(p.z, ort) >= um ? m : s;
    if (spObj(m) && spObj(s)) {
      const alt = spObj(b) ? b : {}, aus = {};
      new Set([...Object.keys(s), ...Object.keys(m)]).forEach(k => { const w = misch(alt[k], m[k], s[k], ort + "\n" + k, in_(k)); if (w !== undefined) aus[k] = w; });
      return aus;
    }
    if (Array.isArray(m) && Array.isArray(s)) {
      const alt = Array.isArray(b) ? b : [];
      if (spZeilen(m) && spZeilen(s) && spZeilen(alt)) {
        const [bt, mt, st] = [alt, m, s].map(spTeile);
        return [...new Set([...s, ...m].map(x => String(x.id)))].map(id => {
          const ganz = mt[id] && st[id] && spFlach(mt[id]) && spFlach(st[id]) && spJs(mt[id]) !== spJs(bt[id]) && spJs(st[id]) !== spJs(bt[id]);   // einfache Zeile (z. B. im Fehlerheft): ganz von hier oder ganz von dort
          return ganz ? (unseres(st[id], ort + "\n" + id, in_(id)) || spWann(p.z, ort + "\n" + id) >= um ? mt[id] : st[id]) : misch(bt[id], mt[id], st[id], ort + "\n" + id, in_(id));
        }).filter(x => x !== undefined);
      }
      // Liste ohne ids (Test-Ergebnisse, Sammlungen): nur Ergänztes und Entferntes übertragen. Wurde sie umgebaut, gilt die neuere ganz
      const A = alt.map(spJs), I = m.map(spJs), D = s.map(spJs), weg = A.filter(x => !I.includes(x)), dazu = m.filter((x, i) => !A.includes(I[i]));
      const angehaengt = spJs(alt.slice(weg.length).concat(dazu)) === M, texte = m.concat(s).every(x => typeof x === "string");
      if (texte || m.concat(s).every(spObj) && (angehaengt || !weg.length || !dazu.length)) return s.filter((x, i) => !weg.includes(D[i])).concat(dazu.filter(x => !D.includes(spJs(x))));
    }
    if (SP_TEXT.test(name) && typeof m === "string" && typeof s === "string" && m.length !== s.length) return m.length > s.length ? m : s;
    return neueres();
  };
  return misch(p.b, p.w, server, "", (p.s || []).filter(x => "w" in x).map(x => x.w));
}
/** Neuen Wert einsetzen, ohne die Objekte auszutauschen: Offene Seiten arbeiten damit einfach weiter */
function spAngleichen(ist, soll) {
  if (ist === soll || spJs(ist) === spJs(soll)) return ist;
  if (spObj(ist) && spObj(soll)) { Object.keys(ist).forEach(k => { if (!(k in soll)) delete ist[k]; }); Object.keys(soll).forEach(k => { ist[k] = spAngleichen(ist[k], soll[k]); }); return ist; }
  if (spZeilen(ist) && spZeilen(soll)) { const alt = spTeile(ist); ist.splice(0, ist.length, ...soll.map(x => spAngleichen(alt[x.id], x))); return ist; }
  return soll;
}

/* ---------- Speichern ---------- */
function setSetting(name, wert, pause) {
  STATE.settings[name] = wert;
  if (!STATE.v2.einstellungen) { lsSet("lc_settings", STATE.settings); return Promise.resolve(); }   // Tabelle fehlt: nur auf dem Gerät
  const o = spLesen(), p = o.o[name], neu = spKopie(wert === undefined ? null : wert), alt = p ? p.w : SP.basis[name] === undefined ? undefined : JSON.parse(SP.basis[name]);
  if (spJs(neu) === spJs(alt)) return Promise.resolve();   // nichts geändert
  const q = o.o[name] = p || { b: alt, z: {} };
  spStellen(alt, neu, ort => { q.z[ort] = Date.now(); }); spUnterwegs(q); q.w = neu; q.n = ++SP.nr;
  spSchreiben(o); clearTimeout(SP.zeit);
  if (pause) SP.zeit = setTimeout(spSenden, pause); else spSenden();
  return Promise.resolve();
}
/** Der Wert hier ändert sich gleich: festhalten, was davon schon unterwegs ist */
const spUnterwegs = p => (p.s || []).forEach(x => { if (!("w" in x)) x.w = p.w; });
/** Der Server hat jetzt b. Was hier davon abweicht (w), bleibt offen; weicht nichts mehr ab und ist nichts mehr unterwegs, ist es erledigt */
function spAufsetzen(o, name, b, w) {
  const p = o.o[name], z = (p.s || []).length ? Object.assign({}, p.z) : {}; spStellen(b, w, ort => { z[ort] = spWann(p.z, ort); });
  if (!Object.keys(z).length && !(p.s || []).length) { delete o.o[name]; return; }
  spUnterwegs(p); Object.assign(p, { b, w, z });
}
/** l = { n, w, neu, um } ist angekommen: abhaken, aber behalten, was seit dem Abschicken dazukam */
function spAngekommen(o, name, l) {
  SP.basis[name] = spJs(l.neu); SP.da[name] = { um: l.um, neu: spKopie(l.neu), seit: Date.now() };
  const p = o.o[name]; if (!p) return;
  delete p.s; if (p.n === l.n) delete o.o[name]; else spAufsetzen(o, name, spKopie(l.neu), spMische(name, { b: l.w, w: p.w, z: p.z }, spKopie(l.neu), 0));
}
/** Stempel fürs Speichern: Zeit auf die Millionstelsekunde, die letzten drei Ziffern gehören diesem Gerät. So hat nie ein anderes denselben */
const spStempel = zeit => zeit.toISOString().slice(0, 23) + SP.id;
/** Auf dem Server liegt „wert“, gespeichert zur Zeit „updated“. Ist das genau, was hier abgeschickt wurde und wofür die Antwort fehlt? Dann ist es angekommen */
function spDochDa(o, name, wert, updated) {
  const p = o.o[name], st = String(updated || "").replace(/(Z|[+-]\d\d:?\d\d)$/, ""), x = p && (p.s || []).find(y => y.st === st);   // der Server hängt „+00:00“ an
  if (x) spAngekommen(o, name, { um: Date.parse(updated), n: x.n, w: "w" in x ? x.w : p.w, neu: wert });
  return !!x;
}
/** Alles Offene nacheinander losschicken. Läuft schon ein Durchgang, folgt danach noch einer */
function spSenden() {
  SP.neu = true; clearTimeout(SP.zeit);
  if (!SP.lauf) SP.lauf = (async () => {
    let ok = true;
    try { while (SP.neu && ok) { SP.neu = false; ok = await spRunde(); } } catch (e) { console.warn("Speichern", e); ok = false; }
    SP.lauf = null; Api.emit("offen", spZahl()); return ok;
  })();
  return SP.lauf;
}
/** Speichern, aber nur, wenn die Zeile auf dem Server noch die ist, die wir geholt haben (r). false = ein anderes Gerät war schneller */
async function spErsetzen(name, body, r) {
  const pfad = "/rest/v1/einstellungen?select=key&", neu = r.value === undefined;
  const da = neu ? await Api.request("POST", pfad + "on_conflict=key", { body, prefer: "return=representation,resolution=ignore-duplicates" })
    : await Api.request("PATCH", pfad + "key=eq." + encodeURIComponent(name) + "&updated=" + (r.updated ? "eq." + encodeURIComponent(r.updated) : "is.null"), { body, prefer: "return=representation" });
  return !!(da && da.length);
}
async function spRunde() {
  await null;   // was im selben Moment gespeichert wird, geht gemeinsam los
  let alles = true; SP.weg = false;
  for (const name of Object.keys(spLesen().o)) {
    let p = spLesen().o[name]; if (!p) continue;
    if (SP.fest[name] === p.n) { alles = false; continue; }
    try {
      const r = ((await Api.get("einstellungen", "select=value,updated&key=eq." + encodeURIComponent(name))) || [])[0] || {}, um = Date.parse(r.updated) || 0, stand = r.updated || "";
      let o = spLesen();
      if (spDochDa(o, name, r.value, r.updated)) {   // beim letzten Versuch doch angekommen, nur die Antwort ging verloren
        spSchreiben(o); if (o.o[name]) STATE.settings[name] = spAngleichen(STATE.settings[name], spKopie(o.o[name].w));   // gleich übernehmen: Scheitert das Speichern unten, löscht der nächste Haken sonst, was ein anderes Gerät ergänzt hat
      }
      p = o.o[name];
      if (p) {
        const jetzt = new Date(), neu = spMische(name, p, r.value, um), l = { n: p.n, w: p.w, neu: neu === undefined ? p.w : neu, um };
        if (spJs(l.neu) !== spJs(r.value) || (p.s || []).length) {   // auch bei gleichem Wert, wenn noch etwas unterwegs ist: Danach nimmt der Server das Alte nicht mehr an
          const st = spStempel(jetzt), body = { key: name, value: l.neu, updated: st + "Z" };
          l.um = +jetzt; p.s = (p.s || []).slice(-2).concat({ st, n: p.n }); spSchreiben(o);
          const da = await spErsetzen(name, body, r).catch(e => { if (!e || !e.status || e.retryable || e.status === 401) throw e; SP.eng[name] = stand; });   // so nicht erlaubt: gleich ohne die Bedingung
          if (!da) {
            o = spLesen(); if (o.o[name] && o.o[name].s) { o.o[name].s = o.o[name].s.filter(x => x.st !== st); spSchreiben(o); }
            if (SP.eng[name] !== stand) { SP.eng[name] = stand; SP.neu = true; continue; }   // ein anderes Gerät war schneller: gleich noch einmal holen und zusammenführen
            await Api.request("POST", "/rest/v1/einstellungen?on_conflict=key", { body, prefer: "return=minimal,resolution=merge-duplicates" });   // derselbe Stand wie beim letzten Versuch und trotzdem nicht ersetzt: dann ohne die Bedingung
          }
          delete SP.eng[name];
        }
        o = spLesen(); spAngekommen(o, name, l); spSchreiben(o);
      }
      if (o.o[name] || SP.basis[name] !== undefined) STATE.settings[name] = spAngleichen(STATE.settings[name], o.o[name] ? spKopie(o.o[name].w) : JSON.parse(SP.basis[name]));
    } catch (e) {
      if (e && (e.network || e.retryable || e.status === 401)) { SP.weg = true; return false; }   // gerade nicht erreichbar: alles bleibt liegen
      console.warn("Speichern", name, e); SP.fest[name] = p ? p.n : 0; alles = false;             // abgelehnt: erst beim nächsten Start wieder versuchen
    }
  }
  return alles;
}
/**
 * Geladene Werte übernehmen und Eigenes darüberlegen, das der Server noch nicht hat.
 * stand = wann dort jeder Wert zuletzt gespeichert wurde, t0 = Beginn des Ladens. Ohne stand: letzter Stand von diesem Gerät (Offline-Start)
 */
function spGeladen(werte, stand, t0) {
  if (SP.uid !== spUid()) Object.assign(SP, { uid: spUid(), da: {}, fest: {} });
  const o = spLesen(), um = n => Date.parse(stand && stand[n]) || 0, ist = STATE.settings || {}, fremd = n => /^kursdb_/.test(n);   // Lernkurse ändert die App nie
  if (stand) Object.keys(SP.da).forEach(n => { const d = SP.da[n]; if (d.seit >= (t0 || 0) && um(n) < d.um) werte[n] = spKopie(d.neu); });   // geholt, kurz bevor die eigene Änderung ankam
  SP.basis = {}; Object.keys(werte).forEach(n => { if (!fremd(n)) SP.basis[n] = spJs(werte[n]); });
  Object.keys(o.o).forEach(n => {
    if (stand) {
      spDochDa(o, n, werte[n], stand[n]);
      if (o.o[n]) spAufsetzen(o, n, spKopie(werte[n]), spKopie(spMische(n, o.o[n], werte[n], um(n))));
    }
    if (o.o[n]) werte[n] = spKopie(o.o[n].w);
  });
  if (stand) spSchreiben(o);
  Object.keys(werte).forEach(n => { if (!fremd(n) && n in ist) werte[n] = spAngleichen(ist[n], werte[n]); });
  return werte;
}
const spOhneNetz = () => SP.weg || (typeof navigator !== "undefined" && navigator.onLine === false);
/** Liegt noch etwas auf dem Gerät? Dann jetzt nachreichen. spJetzt wartet darauf höchstens SP_WARTEN Millisekunden */
const spNachreichen = () => SP.lauf || (!STATE.loaded || STATE.needAuth || !STATE.v2.einstellungen || !Object.keys(spLesen().o).length ? Promise.resolve(true) : spSenden());
const spJetzt = () => Promise.race([spNachreichen(), new Promise(r => setTimeout(() => r(false), SP_WARTEN))]);
if (typeof window !== "undefined") {
  window.addEventListener("online", () => spNachreichen());
  document.addEventListener("visibilitychange", () => { spNachreichen(); });
  setInterval(spNachreichen, 30000);
}
if (typeof module !== "undefined") module.exports = { SP, spJs, spTeile, spMische, spAngleichen, spLesen, spSchreiben, spZahl, spGeladen, spSenden, spNachreichen, spJetzt, setSetting };
