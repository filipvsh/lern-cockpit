/* Begriffe-Modi für jeden Lernkurs mit Fachbegriffen/Vokabeln (Version 41):
   Karteikarten zum Umdrehen · Zuordnen (Begriff ↔ Erklärung) · nur die schweren Begriffe.
   Der Stand je Begriff liegt nur auf diesem Gerät (localStorage "kb_<kurs>"), keine Datenbank-Änderung. */
const KB = (() => {
  const E = s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const load = id => { try { return JSON.parse(localStorage.getItem("kb_" + id) || "{}") || {}; } catch (e) { return {}; } };
  const save = (id, st) => { try { localStorage.setItem("kb_" + id, JSON.stringify(st)); } catch (e) { } };
  const mark = (id, term, ok) => { const st = load(id), s = st[term] || { r: 0, w: 0, l: 1 }; if (ok) s.r++; else s.w++; s.l = ok ? 1 : 0; st[term] = s; save(id, st); };
  /** alle Begriffe eines Kurses: {t: Begriff, d: Erklärung, ch: Kapitel-Id, short} */
  const termsOf = (c, chId) => c.chapters.filter(ch => ch.terms && (!chId || ch.id === chId)).flatMap(ch => ch.terms.map(t => ({ t: t[0], d: t[1], ch: ch.id, short: ch.short })));
  /** schwer = zuletzt falsch oder öfter falsch als richtig */
  const hard = c => { const st = load(c.id); return termsOf(c).filter(x => { const s = st[x.t]; return s && (s.l === 0 || s.w > s.r); }); };
  const label = c => c.termLabel || "Fachbegriffe";
  const css = '<style id="kb_css">.kb-tools{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 16px}.kb-tool{display:flex;flex-direction:column;gap:2px;padding:14px;border-radius:14px;border:1px solid var(--line-2);background:var(--surface);text-decoration:none;color:inherit}.kb-tool span{font-size:22px}.kb-tool small{color:var(--text-2)}.kb-tool:hover{border-color:var(--accent)}' +
    '.kb-top{display:flex;align-items:center;gap:12px;margin:0 0 14px}.kb-bar{flex:1;height:8px;border-radius:4px;background:rgba(0,0,0,.08);overflow:hidden}.kb-bar i{display:block;height:100%;background:var(--accent);transition:width .25s}.kb-top small{color:var(--text-2);white-space:nowrap}' +
    '.kb-card{min-height:230px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px;padding:26px 20px;border-radius:18px;border:1px solid var(--line-2);background:var(--surface);cursor:pointer;user-select:none;-webkit-user-select:none}.kb-card .kb-k{font-size:12.5px;color:var(--text-2);text-transform:uppercase;letter-spacing:.04em}.kb-card .kb-f{font-size:26px;font-weight:700;line-height:1.2}.kb-card .kb-b{font-size:18px;line-height:1.4}.kb-card .kb-h{font-size:13px;color:var(--text-2)}.kb-card.flip{border-color:var(--accent);background:var(--accent-weak)}' +
    '.kb-act[hidden]{display:none}.kb-act{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}.kb-act .btn{justify-content:center;min-height:48px}.kb-no{background:var(--red-weak)!important;color:var(--red)!important}.kb-yes{background:var(--green-weak)!important;color:var(--green)!important}' +
    '.kb-pairs{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,3fr);gap:10px}.kb-col{display:flex;flex-direction:column;gap:8px}.kb-p{padding:11px 12px;border-radius:12px;border:1.5px solid var(--line-2);background:var(--surface);text-align:left;font:inherit;color:inherit;cursor:pointer;line-height:1.3;min-height:48px}.kb-col.l .kb-p{font-weight:650}.kb-col.r .kb-p{font-size:14px}.kb-p.sel{border-color:var(--accent);background:var(--accent-weak)}.kb-p.ok{border-color:var(--green);background:var(--green-weak);opacity:.55;pointer-events:none}.kb-p.bad{border-color:var(--red);background:var(--red-weak)}' +
    '.kb-end{text-align:center;padding:26px 18px}.kb-end h2{margin:6px 0}.kb-end .btn{margin:6px 4px 0}.kb-list{text-align:left;margin:14px auto 4px;max-width:520px}.kb-list li{margin:4px 0}</style>';
  const ensureCss = () => { if (!document.getElementById("kb_css")) document.head.insertAdjacentHTML("beforeend", css); };

  /** Kacheln auf der Begriffe-Seite */
  function tools(c) {
    const n = hard(c).length, base = "#/kurs/" + c.id + "?k=begriffe&m=";
    return css.replace(' id="kb_css"', "") + '<div class="kb-tools"><a class="kb-tool" href="' + base + 'karten"><span>🃏</span><b>Karteikarten</b><small>umdrehen · gewusst oder nochmal</small></a>' +
      '<a class="kb-tool" href="' + base + 'paare"><span>🔗</span><b>Zuordnen</b><small>Begriff ↔ Erklärung antippen</small></a>' +
      '<a class="kb-tool" href="' + base + 'schwer"><span>🎯</span><b>Nur die schweren</b><small>' + (n ? n + " Begriff" + (n === 1 ? "" : "e") + " offen" : "noch keine – erst eine Runde spielen") + '</small></a></div>';
  }
  /** Seite eines Modus (Inhalt füllt bind) */
  function view(c, m) {
    const names = { karten: "🃏 Karteikarten", paare: "🔗 Zuordnen", schwer: "🎯 Nur die schweren" };
    if (!names[m]) m = "karten";
    return '<a class="backlink" href="#/kurs/' + c.id + '?k=begriffe">' + (typeof ICO !== "undefined" ? ICO.back : "‹ ") + E(label(c)) + '</a><header class="ph"><div><h1 class="t-large">' + names[m] + '</h1><p class="lead">' + E(c.title) + '</p></div></header><div id="kb_stage" data-m="' + m + '"></div>';
  }

  function runCards(c, el, deck, title) {
    let queue = shuffle(deck), done = 0, again = [], flipped = false; const total = queue.length, missed = new Set();
    const end = () => { if (typeof addXP === "function") addXP(5);
      el.innerHTML = '<div class="card kb-end"><div style="font-size:40px">' + (missed.size ? "💪" : "🎉") + '</div><h2>' + total + ' Karten durch</h2><p class="t-sub">' + (missed.size ? missed.size + " davon brauchten mehr als einen Anlauf:" : "Alle beim ersten Mal gewusst.") + '</p>' +
        (missed.size ? '<ul class="kb-list">' + deck.filter(x => missed.has(x.t)).map(x => "<li><b>" + E(x.t) + "</b> – " + E(x.d) + "</li>").join("") + "</ul>" : "") +
        '<button class="btn primary" id="kb_re">Noch eine Runde</button>' + (missed.size ? '<a class="btn" href="#/kurs/' + c.id + '?k=begriffe&m=schwer">🎯 Nur die schweren</a>' : "") + '<a class="btn" href="#/kurs/' + c.id + '?k=begriffe">Fertig</a></div>';
      const re = el.querySelector("#kb_re"); if (re) re.onclick = () => runCards(c, el, deck, title); };
    const draw = () => { if (!queue.length) { if (!again.length) return end(); queue = shuffle(again); again = []; }
      const x = queue[0]; flipped = false;
      el.innerHTML = '<div class="kb-top"><div class="kb-bar"><i style="width:' + Math.round(done / total * 100) + '%"></i></div><small>' + done + " / " + total + '</small></div>' +
        '<div class="kb-card" id="kb_card" role="button" tabindex="0"><span class="kb-k">' + E(x.short) + '</span><div class="kb-f">' + E(x.t) + '</div><span class="kb-h">Erst selbst erklären – dann antippen zum Umdrehen</span></div>' +
        '<div class="kb-act" id="kb_act" hidden><button class="btn kb-no" id="kb_no">✗ Nochmal</button><button class="btn kb-yes" id="kb_yes">✓ Gewusst</button></div>';
      const card = el.querySelector("#kb_card"), act = el.querySelector("#kb_act");
      const flip = () => { flipped = !flipped; card.classList.toggle("flip", flipped); card.innerHTML = flipped ? '<span class="kb-k">' + E(x.t) + '</span><div class="kb-b">' + E(x.d) + '</div>' : '<span class="kb-k">' + E(x.short) + '</span><div class="kb-f">' + E(x.t) + '</div><span class="kb-h">antippen zum Umdrehen</span>'; act.hidden = false; };
      card.onclick = flip; card.onkeydown = ev => { if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); flip(); } };
      el.querySelector("#kb_yes").onclick = () => { if (!missed.has(x.t)) mark(c.id, x.t, true); /* erst beim ersten Versuch gewusst zählt als sicher */ queue.shift(); done++; draw(); };
      el.querySelector("#kb_no").onclick = () => { mark(c.id, x.t, false); missed.add(x.t); again.push(queue.shift()); draw(); }; };
    draw();
  }

  function runPairs(c, el, all) {
    const SIZE = 5, ROUNDS = Math.min(3, Math.floor(all.length / SIZE) || 1); const pool = shuffle(all); let round = 0, wrong = 0; const missed = new Set();
    const end = () => { if (typeof addXP === "function") addXP(5);
      el.innerHTML = '<div class="card kb-end"><div style="font-size:40px">' + (wrong ? "💪" : "🎉") + '</div><h2>' + ROUNDS * SIZE + ' Paare zugeordnet</h2><p class="t-sub">' + (wrong ? wrong + " Fehlgriff" + (wrong === 1 ? "" : "e") + " – diese Begriffe noch einmal ansehen:" : "Ohne Fehler!") + '</p>' +
        (missed.size ? '<ul class="kb-list">' + all.filter(x => missed.has(x.t)).map(x => "<li><b>" + E(x.t) + "</b> – " + E(x.d) + "</li>").join("") + "</ul>" : "") +
        '<button class="btn primary" id="kb_re">Noch eine Runde</button>' + (missed.size ? '<a class="btn" href="#/kurs/' + c.id + '?k=begriffe&m=schwer">🎯 Nur die schweren</a>' : "") + '<a class="btn" href="#/kurs/' + c.id + '?k=begriffe">Fertig</a></div>';
      el.querySelector("#kb_re").onclick = () => runPairs(c, el, all); };
    const draw = () => { if (round >= ROUNDS) return end();
      const set = pool.slice(round * SIZE, round * SIZE + SIZE), right = shuffle(set); let sel = null, left = set.length; const bad = new Set();
      el.innerHTML = '<div class="kb-top"><div class="kb-bar"><i style="width:' + Math.round(round / ROUNDS * 100) + '%"></i></div><small>Runde ' + (round + 1) + " / " + ROUNDS + '</small></div><p class="t-sub" style="margin:0 0 10px">Erst links einen Begriff antippen, dann rechts die passende Erklärung.</p>' +
        '<div class="kb-pairs"><div class="kb-col l">' + set.map((x, i) => '<button class="kb-p" data-l="' + i + '">' + E(x.t) + '</button>').join("") + '</div><div class="kb-col r">' + right.map(x => '<button class="kb-p" data-r="' + set.indexOf(x) + '">' + E(x.d) + '</button>').join("") + '</div></div>';
      el.querySelectorAll("[data-l]").forEach(b => b.onclick = () => { el.querySelectorAll("[data-l]").forEach(o => o.classList.remove("sel")); b.classList.add("sel"); sel = +b.dataset.l; });
      el.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { if (sel == null) return;
        const lb = el.querySelector('[data-l="' + sel + '"]'), x = set[sel];
        if (+b.dataset.r === sel) { lb.classList.remove("sel"); lb.classList.add("ok"); b.classList.add("ok"); mark(c.id, x.t, !bad.has(sel)); sel = null; left--; if (!left) { round++; setTimeout(draw, 450); } }
        else { wrong++; bad.add(sel); missed.add(x.t); b.classList.add("bad"); setTimeout(() => b.classList.remove("bad"), 500); } }); };
    draw();
  }

  /** nach dem Rendern aufrufen (bindKurs) */
  function bind(c) {
    const el = document.getElementById("kb_stage"); if (!el) return; ensureCss();
    const m = el.dataset.m, all = termsOf(c, typeof ROUTE !== "undefined" && ROUTE.query ? ROUTE.query.ch : "");
    if (m === "paare") return runPairs(c, el, all.length >= 5 ? all : termsOf(c));
    if (m === "schwer") { const h = hard(c);
      if (!h.length) { el.innerHTML = '<div class="card kb-end"><div style="font-size:40px">🎯</div><h2>Noch keine schweren Begriffe</h2><p class="t-sub">Hier landen alle Begriffe, die du bei den Karteikarten mit „Nochmal“ markierst oder beim Zuordnen falsch antippst. Spiel erst eine Runde.</p><a class="btn primary" href="#/kurs/' + c.id + '?k=begriffe&m=karten">🃏 Karteikarten</a><a class="btn" href="#/kurs/' + c.id + '?k=begriffe&m=paare">🔗 Zuordnen</a></div>'; return; }
      return runCards(c, el, h); }
    /* ganze Kurse: höchstens 20 Karten je Runde – zuerst die unsicheren und die noch nie gesehenen */
    const st = load(c.id), rank = x => { const s = st[x.t]; return !s ? 1 : s.l === 0 || s.w > s.r ? 0 : 2 + s.r - s.w; };
    return runCards(c, el, all.length > 20 ? shuffle(all).sort((a, b) => rank(a) - rank(b)).slice(0, 20) : all);
  }
  return { tools, view, bind, termsOf, hard, mark, load };
})();
if (typeof module !== "undefined") module.exports = KB;
