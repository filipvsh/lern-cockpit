// Einstellungen speichern (js/speichern.js): ohne Netz, mit zwei Geräten, während des Ladens · Ausführen: node --test tests/speichern.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const CODE = readFileSync(new URL("../js/speichern.js", import.meta.url), "utf8");
const pause = ms => new Promise(r => setTimeout(r, ms));
const kopie = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));

/** Nachgebaute Tabelle „einstellungen“, die sich mehrere Geräte teilen */
class Server {
  constructor(werte = {}) { this.z = {}; Object.keys(werte).forEach(k => { this.z[k] = { value: kopie(werte[k]), updated: "2026-01-01T00:00:00.000Z" }; }); this.anfragen = []; this.ablehnen = ""; }
  wert(k) { return this.z[k] && this.z[k].value; }
  /** Die Datenbank gibt Felder in anderer Reihenfolge zurück, als sie geschickt wurden */
  umsortiert(x) { const v = kopie(x); return Array.isArray(v) ? v.map(x => this.umsortiert(x)) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, this.umsortiert(v[k])])) : v; }
}
/** Ein Gerät mit eigenem Gerätespeicher. speicher mitgeben = App auf demselben Gerät neu geöffnet */
function geraet(server, speicher = {}) {
  const g = { netz: true, dauer: 0, speicher };
  const fehler = o => Object.assign(new Error(o.network ? "Keine Verbindung" : "HTTP " + o.status), { status: 0, network: false, retryable: false }, o);
  const nie = () => new Promise(() => {});   // App zu: keine Antwort kommt mehr an. Was schon unterwegs war, erreicht den Server trotzdem
  const vor = async was => { if (g.zu) return nie(); server.anfragen.push(was); await pause(g.dauer); if (g.zu && was === "GET") return nie(); if (!g.netz) throw fehler({ network: true, retryable: true }); };
  const Api = {
    isOpen: true, user: null, emit() {},
    async get(t, qs) { await vor("GET"); const k = decodeURIComponent(/key=eq\.([^&]*)/.exec(qs)[1]), z = server.z[k]; return z ? [kopie(z)] : []; },
    async request(m, pfad, o) { const k = o.body.key, bed = /updated=eq\.([^&]*)/.exec(pfad), nurNeu = /ignore-duplicates/.test(o.prefer); await vor("POST " + k); if (server.ablehnen === k || server.ohnePatch && m === "PATCH") throw fehler({ status: 400 });
      if (server.stur && m === "PATCH" || nurNeu && server.z[k] || bed && (!server.z[k] || server.z[k].updated !== decodeURIComponent(bed[1]))) return [];   // ein anderes Gerät war schneller
      server.z[k] = { value: server.umsortiert(o.body.value), updated: o.body.updated };
      if (g.zu) return nie(); if (g.antwortWeg) { g.antwortWeg = false; throw fehler({ network: true, retryable: true }); } return /return=representation/.test(o.prefer) ? [{ key: k }] : null; }   // gespeichert, aber die Antwort kommt nicht an
  };
  const STATE = { settings: {}, v2: { einstellungen: true }, loaded: true };
  const localStorage = { getItem: k => k in speicher ? speicher[k] : null, setItem(k, v) { if (g.voll) throw new Error("QuotaExceededError"); speicher[k] = v; }, removeItem: k => { delete speicher[k]; } };
  const lsGet = (k, d) => { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }, lsSet = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const module = { exports: {} };
  vm.runInNewContext(CODE, { STATE, Api, localStorage, lsGet, lsSet, module, console: { warn() {} }, setTimeout, clearTimeout, Promise, Date, JSON, Math, Object, Array, Set, String, RegExp, encodeURIComponent });
  Object.assign(g, module.exports, { STATE, lies: k => kopie(STATE.settings[k]) });
  g.sichern = (k, w) => { g.setSetting(k, w); return g.spJetzt(); };   // speichern und auf den Server warten
  g.laden = async () => { const t0 = Date.now(), von = f => Object.fromEntries(Object.keys(server.z).map(k => [k, kopie(server.z[k][f])])), alle = von("value"), stand = von("updated"); await pause(g.dauer); if (g.netz) STATE.settings = g.spGeladen(alle, stand, t0); };
  g.aendern = (k, fn) => { const w = kopie(STATE.settings[k]); fn(w); return g.sichern(k, w); };
  return g;
}

test("Speichern: Zahl, Liste und Aufgaben-Stand kommen auf dem Server an, danach liegt nichts mehr auf dem Gerät", async () => {
  const s = new Server({ stand: { a: 1 } }), g = geraet(s); await g.laden();
  assert.equal(await g.sichern("ziel", 20), true); assert.equal(await g.sichern("stand", { a: 1, b: 2 }), true); await g.sichern("noten", [1, 2]);
  assert.equal(s.wert("ziel"), 20); assert.deepEqual(s.wert("stand"), { a: 1, b: 2 }); assert.deepEqual(s.wert("noten"), [1, 2]);
  assert.equal(g.spZahl(), 0); assert.equal("lc_offen" in g.speicher, false);
});
test("Speichern: unveränderter Wert löst keine Anfrage aus", async () => {
  const s = new Server({ stand: { a: 1 } }), g = geraet(s); await g.laden(); await g.sichern("stand", { a: 1 }); assert.deepEqual(s.anfragen, []);
});
test("Speichern: ohne Netz bleibt alles auf dem Gerät und kommt nach, auch nach einem Neustart der App", async () => {
  const s = new Server({ stand: { a: 1 }, ziel: 10 }), g = geraet(s); await g.laden(); g.netz = false;
  assert.equal(await g.sichern("stand", { a: 1, i4: { s: "ok" } }), false); assert.equal(await g.sichern("ziel", 50), false);
  assert.deepEqual(g.lies("stand"), { a: 1, i4: { s: "ok" } }); assert.deepEqual(s.wert("stand"), { a: 1 }); assert.equal(g.spZahl(), 2);
  const neu = geraet(s, g.speicher); await neu.laden();
  assert.deepEqual(neu.lies("stand"), { a: 1, i4: { s: "ok" } }, "nach dem Neustart noch zu sehen"); assert.equal(neu.lies("ziel"), 50);
  assert.equal(await neu.spNachreichen(), true); assert.deepEqual(s.wert("stand"), { a: 1, i4: { s: "ok" } }); assert.equal(s.wert("ziel"), 50); assert.equal(neu.spZahl(), 0);
});
test("Speichern: iPad und Mac löschen sich nichts – jeder schickt nur seine Änderung, auch beim Entfernen", async () => {
  const s = new Server({ stand: { a: 1, weg: 1 } }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden();
  await pad.sichern("stand", { a: 1, weg: 1, vomPad: 2 }); await mac.sichern("stand", { a: 1, vomMac: 3 });
  assert.deepEqual(s.wert("stand"), { a: 1, vomPad: 2, vomMac: 3 }); assert.deepEqual(mac.lies("stand"), { a: 1, vomPad: 2, vomMac: 3 }, "der Mac kennt jetzt auch die Aufgabe vom iPad");
  await pad.sichern("stand", Object.assign(pad.lies("stand"), { nochwas: 4 })); assert.deepEqual(s.wert("stand"), { a: 1, vomPad: 2, vomMac: 3, nochwas: 4 });
});
test("Speichern: Fehlerheft (Liste mit ids) wird zeilenweise zusammengeführt", async () => {
  const s = new Server({ heft: [{ id: "a", n: 1 }, { id: "b", n: 1 }] }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden();
  await pad.sichern("heft", [{ id: "b", n: 1 }, { id: "a", n: 2 }]); await mac.sichern("heft", [{ id: "a", n: 1 }, { id: "c", n: 1 }]);
  assert.deepEqual(s.wert("heft"), [{ id: "a", n: 2 }, { id: "c", n: 1 }], "a mit neuem Zähler vom iPad, b vom Mac erledigt, c neu");
  const leer = geraet(new Server()); await leer.laden(); await leer.sichern("heft", [{ id: "x" }]); await leer.sichern("heft", []); assert.deepEqual(leer.lies("heft"), []);
});
test("Speichern: an und gleich wieder aus, während die erste Anfrage noch läuft → am Ende aus", async () => {
  const s = new Server({ merk: {} }), g = geraet(s); await g.laden(); g.dauer = 15;
  const eins = g.sichern("merk", { x: 1 }); await pause(5); const zwei = g.sichern("merk", {}); await eins; await zwei;
  assert.deepEqual(s.wert("merk"), {}); assert.deepEqual(g.lies("merk"), {}); assert.equal(g.spZahl(), 0);
});
test("Speichern: was während des Ladens gespeichert wird, verschwindet danach nicht vom Bildschirm", async () => {
  const s = new Server({ stand: { a: 1 }, ziel: 1 }), g = geraet(s); await g.laden(); g.dauer = 20;
  const laedt = g.laden(); await pause(2); await g.sichern("stand", { a: 1, neu: 1 }); await g.sichern("ziel", 9); await laedt;
  assert.deepEqual(g.lies("stand"), { a: 1, neu: 1 }); assert.equal(g.lies("ziel"), 9); assert.deepEqual(s.wert("stand"), { a: 1, neu: 1 });
});
test("Speichern: Lag eine Zahl lange auf dem Gerät und ein anderes Gerät hat inzwischen neu gespeichert, gilt das Neuere", async () => {
  const s = new Server({ ziel: 1 }), g = geraet(s); await g.laden(); g.netz = false; await g.sichern("ziel", 5);
  const o = JSON.parse(g.speicher.lc_offen); o.o.ziel.z[""] -= 3600e3; g.speicher.lc_offen = JSON.stringify(o); s.z.ziel = { value: 7, updated: new Date(Date.now() - 60e3).toISOString() };
  g.netz = true; await g.spNachreichen(); assert.equal(s.wert("ziel"), 7); assert.equal(g.spZahl(), 0); assert.equal(g.lies("ziel"), 7, "gilt auch hier sofort");
  await g.sichern("ziel", 9); assert.equal(s.wert("ziel"), 9, "und lässt sich danach normal ändern");
});
test("Speichern: lehnt der Server einen Wert ab, wird der Rest trotzdem gespeichert und nichts endlos wiederholt", async () => {
  const s = new Server(), g = geraet(s); await g.laden(); s.ablehnen = "kaputt"; await g.sichern("kaputt", 1); await g.sichern("gut", 2);
  assert.equal(s.wert("gut"), 2); const n = s.anfragen.length; await g.spNachreichen(); await g.spNachreichen(); assert.equal(s.anfragen.length, n); assert.equal(g.spZahl(), 1);
});
test("Speichern: viele kleine Änderungen mit Pause gehen zusammen los; bei langsamem Netz geht es trotzdem sofort weiter", async () => {
  const s = new Server({ drill: {} }), g = geraet(s); await g.laden();
  g.setSetting("drill", { a: 1 }, 40); g.setSetting("drill", { a: 1, b: 1 }, 40); assert.ok(g.speicher.lc_offen, "liegt sofort sicher auf dem Gerät"); assert.deepEqual(s.anfragen, []);
  await pause(80); assert.deepEqual(s.wert("drill"), { a: 1, b: 1 }); assert.equal(s.anfragen.filter(x => x.startsWith("POST")).length, 1);
  g.dauer = 1500; const t = Date.now(); await g.setSetting("drill", { a: 2 }); assert.ok(Date.now() - t < 100, "die Oberfläche wartet nicht"); assert.equal(await g.spJetzt(), false); assert.ok(Date.now() - t < 1200, "auch spJetzt gibt nach einer Sekunde auf"); assert.deepEqual(g.lies("drill"), { a: 2 }); await pause(3300); assert.deepEqual(s.wert("drill"), { a: 2 });
});
test("Speichern: Ist der Gerätespeicher voll, geht die Änderung trotzdem auf den Server", async () => {
  const s = new Server({ stand: {} }), g = geraet(s); await g.laden(); g.voll = true; await g.sichern("stand", { a: 1 }); assert.deepEqual(s.wert("stand"), { a: 1 }); assert.equal(g.spZahl(), 0);
});

/* ---------- Mehrere Geräte: Es darf nichts verschwinden, auch nicht tief in verschachtelten Werten ---------- */
const CL = { k1: { titel: "Mathe", items: [{ nr: "1" }, { nr: "2" }, { nr: "3" }], st: {} }, k2: { titel: "Bio", items: [{ nr: "1" }], st: { 1: "no" } } };
test("Zwei Geräte: Checkliste – iPad hakt ohne Netz Punkt 1 ab, der Mac danach 2 und 3 → alle drei bleiben", async () => {
  const s = new Server({ checklisten: CL }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden();
  pad.netz = false; await pad.aendern("checklisten", c => { c.k1.st[1] = "ok"; }); await mac.aendern("checklisten", c => { c.k1.st[2] = "ok"; }); await mac.aendern("checklisten", c => { c.k1.st[3] = "mid"; delete c.k2.st[1]; });
  pad.netz = true; await pad.spNachreichen(); assert.deepEqual(s.wert("checklisten").k1.st, { 1: "ok", 2: "ok", 3: "mid" }); assert.deepEqual(s.wert("checklisten").k2.st, {}, "am Mac zurückgenommen bleibt zurückgenommen");
  assert.deepEqual(pad.lies("checklisten").k1.st, { 1: "ok", 2: "ok", 3: "mid" }, "steht sofort auch auf dem iPad"); await mac.laden(); assert.deepEqual(mac.lies("checklisten"), pad.lies("checklisten"));
});
test("Zwei Geräte: Klausur-Analyse – eine neue Analyse vom Mac bleibt, wenn das iPad später einen alten Fehler abhakt", async () => {
  const e1 = { id: "a", titel: "Mathe 1", themen: [{ t: "x" }], fehler: [{ id: "f1", status: 0 }, { id: "f2", status: 0 }, { id: "f3", status: 0 }] };
  const s = new Server({ wiederholung: { entries: [e1] } }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden(); pad.netz = false;
  await mac.aendern("wiederholung", d => { d.entries.push({ id: "b", titel: "Bio 1", fehler: [{ id: "g1", status: 0 }] }); d.entries[0].fehler[2].status = 1; }); await pad.aendern("wiederholung", d => { d.entries[0].fehler[0].status = 1; }); pad.netz = true; await pad.spNachreichen();
  const d = s.wert("wiederholung").entries; assert.deepEqual(d.map(e => e.id), ["a", "b"]); assert.deepEqual(d[0].fehler, [{ id: "f1", status: 1 }, { id: "f2", status: 0 }, { id: "f3", status: 1 }], "Reihenfolge der Fehler bleibt");
});
test("Zwei Geräte: Test-Ergebnisse und Sammlungen (Listen ohne ids) von beiden bleiben, auch wenn die Liste gekürzt wird", async () => {
  const s = new Server({ tests: [{ d: "1", pts: 14 }], archiv: ["a", "b"], voll: [1, 2, 3].map(n => ({ n })) }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden(); pad.netz = false;
  await mac.aendern("tests", l => l.push({ d: "2", pts: 20 })); await pad.aendern("tests", l => l.push({ pts: 6, d: "2" }));
  await mac.sichern("archiv", ["a", "b", "c"]); await pad.sichern("archiv", ["b", "d"]); await mac.sichern("voll", [2, 3, 4].map(n => ({ n }))); await pad.sichern("voll", [2, 3, 5].map(n => ({ n })));
  pad.netz = true; await pad.spNachreichen(); assert.deepEqual(s.wert("tests").map(x => x.pts), [14, 20, 6]); assert.deepEqual(s.wert("archiv"), ["b", "c", "d"]); assert.deepEqual(s.wert("voll").map(x => x.n), [2, 3, 4, 5]);
});
test("Zwei Geräte: XP von beiden zählen zusammen, auch wenn eine Antwort des Servers verloren geht", async () => {
  const s = new Server({ xp_total: 100, lektion_xp: { h: 10 }, xp_ziel: 30 }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden(); pad.netz = false;
  await pad.sichern("xp_total", 160); await pad.sichern("lektion_xp", { h: 70 }); await pad.sichern("xp_ziel", 20); await mac.sichern("xp_total", 180); await mac.sichern("lektion_xp", { h: 90 }); await pause(5); await mac.sichern("xp_ziel", 50);
  pad.netz = true; await pad.spNachreichen(); assert.equal(s.wert("xp_total"), 240); assert.deepEqual(s.wert("lektion_xp"), { h: 150 }); assert.equal(s.wert("xp_ziel"), 50, "ein Ziel wird nicht addiert, da gilt das neuere"); assert.equal(pad.lies("xp_total"), 240);
  pad.antwortWeg = true; assert.equal(await pad.sichern("xp_total", 250), false); assert.equal(s.wert("xp_total"), 250); pad.setSetting("xp_total", 255); await pad.spNachreichen(); assert.equal(s.wert("xp_total"), 255, "nicht doppelt gezählt"); assert.equal(pad.spZahl(), 0);
  pad.antwortWeg = true; await pad.sichern("xp_total", 260); await pad.laden(); assert.equal(pad.lies("xp_total"), 260, "auch nicht nach einem Abgleich"); await pad.spNachreichen(); assert.equal(s.wert("xp_total"), 260);
});
test("Zwei Geräte: Beide ändern dieselbe Aufgabe → das Neuere gilt, egal wer zuerst wieder Netz hat", async () => {
  const s = new Server({ stand: { a: { s: "nochmal", d: "1" } } }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden(); pad.netz = false;
  await pad.sichern("stand", { a: { s: "nochmal", d: "2" }, b: { s: "ok", d: "2" } }); await pause(5); await mac.sichern("stand", { a: { s: "ok", d: "2" } }); pad.netz = true; await pad.spNachreichen();
  assert.deepEqual(s.wert("stand"), { a: { s: "ok", d: "2" }, b: { s: "ok", d: "2" } }, "ok vom Mac war später, b vom iPad kommt dazu"); assert.deepEqual(pad.lies("stand"), s.wert("stand"));
  mac.netz = false; await pad.aendern("stand", x => { x.b.s = "nochmal"; }); await pause(5); await mac.laden(); await mac.aendern("stand", x => { x.b = { s: "ok", d: "3" }; }); mac.netz = true; await mac.spNachreichen(); assert.deepEqual(s.wert("stand").b, { s: "ok", d: "3" }, "diesmal war der Mac ohne Netz und trotzdem später dran");
});
test("Zwei Geräte speichern im selben Moment → keins überschreibt das andere, auch nicht beim allerersten Mal", async () => {
  const s = new Server({ stand: { a: 1 } }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden(); pad.dauer = 10; mac.dauer = 12;
  await Promise.all([pad.sichern("stand", { a: 1, p: 1 }), mac.sichern("stand", { a: 1, m: 1 }), pad.sichern("neu", { p: 1 }), mac.sichern("neu", { m: 1 })]); await pad.spNachreichen(); await mac.spNachreichen();
  assert.deepEqual(s.wert("stand"), { a: 1, m: 1, p: 1 }); assert.deepEqual(s.wert("neu"), { m: 1, p: 1 }); assert.equal(pad.spZahl() + mac.spZahl(), 0);
  s.stur = true; await pad.sichern("stand", { a: 2, m: 1, p: 1 }); await pad.spNachreichen(); assert.equal(s.wert("stand").a, 2, "auch wenn die Bedingung nie zutrifft, wird irgendwann gespeichert");
});
test("Speichern: Lässt der Server das bedingte Ersetzen nicht zu, wird trotzdem gespeichert", async () => {
  const s = new Server({ stand: { a: 1 } }), g = geraet(s); s.ohnePatch = true; await g.laden(); assert.equal(await g.sichern("stand", { a: 1, b: 2 }), true); assert.deepEqual(s.wert("stand"), { a: 1, b: 2 }); assert.equal(g.spZahl(), 0); assert.equal(s.anfragen.length, 3, "holen, ein Versuch, dann normal");
});
test("Zwei Geräte: Ein kurzer Anfang ersetzt keinen fertigen Text", async () => {
  const s = new Server({ schreiben_k: {} }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden(); mac.netz = false; const lang = "Salut Léa, merci pour ta lettre. Je vais très bien et toi ?";
  await mac.sichern("schreiben_k", { brief: lang }); await pause(5); await pad.sichern("schreiben_k", { brief: "Salut Léa,", film: "Le film" }); mac.netz = true; await mac.spNachreichen();
  assert.deepEqual(s.wert("schreiben_k"), { brief: lang, film: "Le film" }); await pad.laden(); assert.deepEqual(pad.lies("schreiben_k"), { brief: lang, film: "Le film" });
});
test("Zwei Geräte: Fehlerheft – dieselbe Aufgabe mit anderen Zahlen bleibt eine ganze Zeile (Frage und Lösung gehören zusammen)", async () => {
  const z = (f, a, n) => ({ id: "m", prompt: f, answer: a, n }), s = new Server({ heft: [z("2+2", "4", 1)] }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden(); pad.netz = false;
  await pad.sichern("heft", [z("1+3", "4", 2)]); await pause(5); await mac.sichern("heft", [z("5+5", "10", 2)]); pad.netz = true; await pad.spNachreichen(); assert.deepEqual(s.wert("heft"), [z("5+5", "10", 2)]);
});
test("Speichern: Haken setzen, während geladen wird, und danach wieder wegnehmen → bleibt weg", async () => {
  const s = new Server({ merk: { alt: 1 } }), g = geraet(s); await g.laden(); g.dauer = 20; const laedt = g.laden(); await pause(2); g.dauer = 0; await g.sichern("merk", { alt: 1, x: 1 }); await laedt;
  assert.deepEqual(g.lies("merk"), { alt: 1, x: 1 }); await g.sichern("merk", { alt: 1 }); assert.deepEqual(s.wert("merk"), { alt: 1 }); await g.laden(); assert.deepEqual(g.lies("merk"), { alt: 1 });
});
test("Speichern: Gerätespeicher voll und zwei Änderungen kurz nacheinander → beide kommen an", async () => {
  const s = new Server({ stand: {} }), g = geraet(s); await g.laden(); g.voll = true; g.dauer = 10; g.setSetting("stand", { x: 1 }); await pause(15); g.setSetting("stand", { x: 1, y: 1 }); await g.spNachreichen(); await g.spNachreichen();
  assert.deepEqual(s.wert("stand"), { x: 1, y: 1 }); assert.deepEqual(g.lies("stand"), { x: 1, y: 1 }); assert.equal(g.spZahl(), 0);
});
test("Speichern: Eine offene Seite behält ihre Objekte, auch wenn ein anderes Gerät etwas geändert hat", async () => {
  const s = new Server({ checklisten: CL }), pad = geraet(s), mac = geraet(s); await pad.laden(); await mac.laden(); const offen = pad.STATE.settings.checklisten.k1;   // Seite zeigt Klausur 1
  await mac.aendern("checklisten", c => { c.k1.st[2] = "ok"; }); await pad.laden(); assert.equal(offen, pad.STATE.settings.checklisten.k1); assert.equal(offen.st[2], "ok");
  offen.st[1] = "ok"; await pad.sichern("checklisten", Object.assign({}, pad.STATE.settings.checklisten, { k1: offen })); assert.deepEqual(s.wert("checklisten").k1.st, { 1: "ok", 2: "ok" });
});
test("Speichern: Start ohne Netz zeigt den letzten Stand einmal, nicht doppelt gezählt", async () => {
  const s = new Server({ xp_total: 100 }), g = geraet(s); await g.laden(); g.netz = false; await g.sichern("xp_total", 110); const foto = kopie(g.STATE.settings);
  const neu = geraet(s, g.speicher); neu.netz = false; neu.STATE.settings = neu.spGeladen(foto); assert.equal(neu.lies("xp_total"), 110); await neu.sichern("xp_total", 120); neu.netz = true; await neu.laden(); assert.equal(neu.lies("xp_total"), 120); await neu.spNachreichen(); assert.equal(s.wert("xp_total"), 120);
});
test("Speichern: App zu, während etwas unterwegs ist → danach zählen XP nicht doppelt, und ein zurückgenommener Haken bleibt weg", async () => {
  for (const [wie, warten] of [["Antwort verpasst", 60], ["kommt erst nach dem nächsten Öffnen an", 0]]) {
    const s = new Server({ xp_total: 100, haken: {} }), g = geraet(s); await g.laden(); const foto = kopie(g.STATE.settings); g.dauer = 40;
    g.setSetting("xp_total", 110); await pause(60); g.zu = true; await pause(warten);   // geholt nach 40 ms, abgeschickt, beim Server nach 80 ms
    const neu = geraet(s, g.speicher); await neu.laden(); assert.equal(neu.lies("xp_total"), 110, wie); await pause(60); await neu.spNachreichen();
    assert.equal(s.wert("xp_total"), 110, wie); assert.equal(neu.spZahl(), 0); neu.dauer = 40;
    neu.setSetting("haken", { 1: "ok" }); await pause(60); neu.zu = true; await pause(warten);
    const drei = geraet(s, neu.speicher); drei.STATE.settings = drei.spGeladen(Object.assign(foto, { xp_total: 110 }));   // ohne Netz geöffnet: letzter Stand von diesem Gerät
    drei.setSetting("xp_total", 125); await drei.sichern("haken", {}); await pause(60); await drei.spNachreichen(); await drei.laden();
    assert.deepEqual(s.wert("haken"), {}, wie + ": Haken bleibt weg"); assert.deepEqual(drei.lies("haken"), {}); assert.equal(s.wert("xp_total"), 125); assert.equal(drei.spZahl(), 0);
  }
});
test("Zufall: drei Geräte, mal mit und mal ohne Netz, die App zwischendurch zu – am Ende haben alle alles", async () => {
  for (let lauf = 1; lauf <= 60; lauf++) {
    let samen = lauf * 7919; const rnd = n => { samen = (samen * 1103515245 + 12345) % 2147483648; return Math.floor(samen / 2147483648 * n); };
    const s = new Server({ baum: { k0: { st: {}, zeilen: [] } }, xp_total: 0, liste: [] }), gs = [geraet(s), geraet(s), geraet(s)]; for (const g of gs) await g.laden();
    const soll = { st: {}, zeilen: {}, xp: 0, liste: new Set() }, mitZu = lauf % 2 === 1; let nr = 0;
    for (let i = 0; i < 30; i++) {
      const w = rnd(3), g = gs[w], was = rnd(9); nr++;
      if (was === 0) g.netz = !g.netz; else if (was === 1 && (!mitZu || rnd(2))) await g.laden();
      else if (was === 1) { await pause(rnd(5)); g.zu = true; gs[w] = geraet(s, g.speicher); await gs[w].laden(); continue; }
      else if (was <= 4) { const k = "k" + rnd(3), f = w + "-" + rnd(3), weg = rnd(4) === 0; const b = kopie(g.STATE.settings.baum); b[k] = b[k] || { st: {}, zeilen: [] }; if (weg) { delete b[k].st[f]; delete soll.st[k + f]; } else { b[k].st[f] = nr; soll.st[k + f] = nr; } g.setSetting("baum", b); }
      else if (was <= 6) { const b = kopie(g.STATE.settings.baum), z = b.k0.zeilen, id = w + "z" + rnd(2), alt = z.findIndex(x => x.id === id); if (alt >= 0 && rnd(3) === 0) { z.splice(alt, 1); delete soll.zeilen[id]; } else { if (alt >= 0) z[alt].v = nr; else z.push({ id, v: nr }); soll.zeilen[id] = nr; } g.setSetting("baum", b); }
      else if (was === 7) { g.setSetting("xp_total", g.STATE.settings.xp_total + nr); soll.xp += nr; }
      else { g.setSetting("liste", g.STATE.settings.liste.concat([{ d: nr }])); soll.liste.add(nr); }
      if (rnd(3)) await g.spJetzt();
    }
    for (const g of gs) { g.netz = true; for (let i = 0; i < 4 && g.speicher.lc_offen; i++) await g.spNachreichen(); } for (const g of gs) { await g.laden(); assert.equal(g.spZahl(), 0); }
    for (const [wer, w] of [["Server", { baum: s.wert("baum"), xp: s.wert("xp_total"), liste: s.wert("liste") }], ...gs.map((g, i) => ["Gerät " + i, { baum: g.lies("baum"), xp: g.lies("xp_total"), liste: g.lies("liste") }])]) {
      const st = {}; Object.keys(w.baum).forEach(k => Object.keys(w.baum[k].st || {}).forEach(f => { st[k + f] = w.baum[k].st[f]; }));
      assert.deepEqual(st, Object.fromEntries(Object.keys(st).map(k => [k, soll.st[k]])), wer + " Lauf " + lauf); assert.equal(Object.keys(st).length, Object.keys(soll.st).length, wer + " Lauf " + lauf);
      assert.deepEqual(Object.fromEntries(w.baum.k0.zeilen.map(x => [x.id, x.v]).sort()), Object.fromEntries(Object.entries(soll.zeilen).sort()), wer + " Zeilen, Lauf " + lauf); assert.ok(mitZu ? w.xp >= soll.xp : w.xp === soll.xp, wer + " XP, Lauf " + lauf + ": " + w.xp + " statt " + soll.xp);   // Grenze: App zu, Antwort verpasst und davor noch ein anderes Gerät → XP können doppelt zählen, aber nie fehlen
      assert.deepEqual(w.liste.map(x => x.d).sort((a, b) => a - b), [...soll.liste].sort((a, b) => a - b), wer + " Liste, Lauf " + lauf);
    }
  }
});
