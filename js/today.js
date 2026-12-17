// ============================================================
// Oggi: la Home a widget (stile iOS). Ogni widget legge i dati veri
// (Store/Calc) e si ridisegna a ogni modifica. La disposizione si salva
// nelle impostazioni (homeLayout: [{ id, type, size, opts }]), quindi è la stessa
// su tutti i dispositivi; lo stesso widget può esserci più volte.
// Posizione libera: ogni widget ha la sua casella (pos: { "4": [colonna, riga], "2": [...] },
// una per numero di colonne, computer e telefono) e gli spazi vuoti restano vuoti.
// Modifica Home: col mouse trascina dove vuoi; col dito tocca un widget e poi uno spazio vuoto;
// da tastiera frecce sulla maniglia. × per togliere (con Annulla), «Formato» e «Personalizza»
// sotto ogni widget; toccando uno spazio vuoto aggiungi un widget proprio lì.
// ============================================================
// Gli strumenti comuni sono in js/home/kit.js, i widget in js/home/w-*.js.
const Today = (() => {
  const { ic, esc, reduceMotion, st, SIZE_NAMES, SIZE_ORDER, unseenNew, sizeIcon, touchUI, isPhone, defaults, head,
    empty, mmss, shapeHTML, calState, calTabs, calMinOff, calendar, focusOk, remainingSec, sectionOn, ORDER } = HomeKit;
  const W = HomeWidgets;

  // ---------- Disposizione ----------
  // Ogni voce è { id, type, size, opts? }: lo stesso tipo può comparire più volte (id diversi).
  // Le vecchie voci [tipo, formato] si convertono alla lettura (id = tipo).
  const TINTS = [["glass", "Vetro"], ["blue", "Blu"], ["orange", "Arancio"]];
  const newId = (type) => (st.layout || []).some((l) => l.id === type) ? `${type}-${Math.random().toString(36).slice(2, 7)}` : type;
  function toEntry(l) {
    const e = Array.isArray(l) ? { id: l[0], type: l[0], size: l[1] } : l && typeof l === "object" ? { id: l.id || l.type, type: l.type, size: l.size, opts: l.opts } : null;
    if (!e || !W[e.type] || !W[e.type].sizes.includes(e.size) || typeof e.id !== "string") return null;
    const opts = e.opts && typeof e.opts === "object" ? { ...e.opts } : null;
    const out = opts && Object.keys(opts).length ? { id: e.id, type: e.type, size: e.size, opts } : { id: e.id, type: e.type, size: e.size };
    const pos = {};
    if (l && l.pos && typeof l.pos === "object") for (const k of ["2", "4"]) { const v = l.pos[k]; if (Array.isArray(v) && v.length === 2 && v.every((n) => Number.isInteger(n) && n >= 0 && n < 400)) pos[k] = [v[0], v[1]]; }
    if (Object.keys(pos).length) out.pos = pos;
    return out;
  }
  function sanitize(arr) {
    if (!Array.isArray(arr)) return null;
    const seen = new Set(), out = [];
    for (const l of arr) { const e = toEntry(l); if (e && !seen.has(e.id)) { seen.add(e.id); out.push(e); } }
    return out.length ? out : null;
  }
  const clone = (l) => ({ ...l, ...(l.opts ? { opts: { ...l.opts } } : {}), ...(l.pos ? { pos: Object.fromEntries(Object.entries(l.pos).map(([k, v]) => [k, [...v]])) } : {}) });
  const optsOf = (l) => ({ ...(l.opts || {}), id: l.id });
  function syncLayout() {
    const raw = Store.cfg().homeLayout;
    const json = JSON.stringify(raw || null);
    // Prima lettura, oppure cambiata da un altro dispositivo (e non ho modifiche in sospeso)
    if (!st.layout || (json !== st.seen && !st.saveT && !st.drag)) {
      st.layout = sanitize(raw) || defaults();
      st.seen = json;
    }
  }
  function save(now = false) {
    clearTimeout(st.saveT);
    const run = () => {
      st.saveT = null;
      const data = st.layout.map(clone);
      st.seen = JSON.stringify(data);
      Store.setSettings({ homeLayout: data });
    };
    if (now) run(); else st.saveT = setTimeout(run, 700);
  }
  function commit(focusIdx) { st.focusIdx = focusIdx; save(); App.render(); }

  // ---------- Griglia a posizione libera ----------
  // Colonne come nel CSS (2 sul telefono, 4 altrove); ogni widget occupa SPAN[formato] caselle.
  const colsNow = () => (isPhone() ? 2 : 4);
  const spanOf = (l, cols = colsNow()) => { const [w, h] = SPAN[l.size] || [1, 1]; return [Math.min(w, cols), h]; };
  const fits = (occ, x, y, w, h, cols) => {
    if (x < 0 || y < 0 || x + w > cols) return false;
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (occ.has(`${c},${r}`)) return false;
    return true;
  };
  const fill = (occ, x, y, w, h) => { for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) occ.add(`${c},${r}`); };
  const firstFree = (occ, w, h, cols, fromY = 0) => { for (let y = fromY; ; y++) for (let x = 0; x + w <= cols; x++) if (fits(occ, x, y, w, h, cols)) return [x, y]; };
  // Posizione di ogni widget visibile. Chi ha già la sua casella la tiene; chi non ce l'ha
  // (disposizioni di prima, telefono la prima volta, conflitti) va nel primo spazio libero, in ordine.
  function placement(cols = colsNow()) {
    const key = String(cols), occ = new Set(), at = new Map(), list = st.layout.filter((l) => sectionOn(l.type)), later = [];
    for (const l of list) {
      const p = l.pos && l.pos[key], [w, h] = spanOf(l, cols);
      if (p && fits(occ, p[0], p[1], w, h, cols)) { fill(occ, p[0], p[1], w, h); at.set(l.id, [p[0], p[1]]); } else later.push(l);
    }
    for (const l of later) {
      const [w, h] = spanOf(l, cols), p = firstFree(occ, w, h, cols);
      fill(occ, p[0], p[1], w, h); at.set(l.id, p);
      l.pos = { ...(l.pos || {}), [key]: p };
    }
    const rows = Math.max(0, ...list.map((l) => at.get(l.id)[1] + spanOf(l, cols)[1]));
    return { at, occ, rows, cols };
  }
  // Sposta un widget in una casella; chi era lì scende nel primo spazio libero da quella riga in giù
  function moveTo(l, x, y) {
    const cols = colsNow(), key = String(cols), cur = placement(cols), [w, h] = spanOf(l, cols);
    x = U.clamp(x, 0, cols - w); y = Math.max(0, y);
    l.pos = { ...(l.pos || {}), [key]: [x, y] };
    const occ = new Set();
    fill(occ, x, y, w, h);
    const others = st.layout.filter((o) => o !== l && sectionOn(o.type)).sort((a, b) => { const pa = cur.at.get(a.id), pb = cur.at.get(b.id); return pa[1] - pb[1] || pa[0] - pb[0]; });
    const bumped = [];
    for (const o of others) { const p = cur.at.get(o.id), [ow, oh] = spanOf(o, cols); if (fits(occ, p[0], p[1], ow, oh, cols)) fill(occ, p[0], p[1], ow, oh); else bumped.push(o); }
    for (const o of bumped) { const [ow, oh] = spanOf(o, cols), p = firstFree(occ, ow, oh, cols, cur.at.get(o.id)[1]); fill(occ, p[0], p[1], ow, oh); o.pos = { ...(o.pos || {}), [key]: p }; }
    return bumped.length;
  }
  const posText = (p) => `colonna ${p[0] + 1}, riga ${p[1] + 1}`;

  // ---------- Annunci per lettori di schermo ----------
  function live(msg) {
    let l = document.getElementById("dash-live");
    if (!l) { l = document.createElement("div"); l.id = "dash-live"; l.className = "dash-sr"; l.setAttribute("aria-live", "assertive"); document.body.appendChild(l); }
    l.textContent = msg;
  }

  // ---------- Disegno ----------
  function inner(l) {
    const def = W[l.type], sz = l.size, o = optsOf(l);
    let r;
    try { r = (sz === "c" || sz === "p") && def.mini && !(l.type === "clock" && sz === "c") && l.type !== "quick" ? shapeHTML(sz, def, def.mini(o, sz)) : def.render(sz, o); }
    catch (e) { console.error(e); r = { html: head(def.icon, def.title) + `<div class="d-wb">${empty("Non riesco a mostrare questi dati.")}</div>` }; }
    // colore scelto in Personalizza ("glass" = vetro semplice)
    if (o.tint) r.cls = o.tint === "glass" ? "" : o.tint;
    return r;
  }
  const sizesOf = (def) => SIZE_ORDER.filter((x) => def.sizes.includes(x));
  const shape = (s) => `<svg class="d-shape" width="22" height="18" viewBox="0 0 24 18" aria-hidden="true">${sizeIcon(s)}</svg>`;
  const goOf = (l) => { const g = W[l.type].go; return typeof g === "function" ? W[l.type].go(optsOf(l)) : g; };

  // Ogni widget ha un pulsante "maniglia" (.d-go) che copre la scheda: fuori dalla modifica apre
  // la sezione (Invio/Spazio), in modifica si sposta con le frecce. I pulsanti interni restano
  // fermate di tabulazione separate. Il clic sulla scheda è gestito dall'ascoltatore delegato.
  function widgetHTML(l, idx, pl) {
    if (!sectionOn(l.type)) return "";
    const p = pl.at.get(l.id), [sw, sh] = spanOf(l, pl.cols), sel = st.editing && st.sel === l.id;
    const def = W[l.type], sz = l.size, r = inner(l), go = !!def.go;
    let handle = "", ctl = "";
    if (st.editing) {
      handle = `<button type="button" class="d-go" aria-pressed="${sel}" aria-label="${def.title}, ${SIZE_NAMES[sz].toLowerCase()}, ${posText(p)}. Frecce per spostare, Canc per rimuovere"></button>`;
      ctl = `<button type="button" class="d-x" data-dash-remove aria-label="Rimuovi ${def.title}">${ic("x", 15, 2.6)}</button><div class="d-ectl">`
        + (def.sizes.length > 1 ? `<button type="button" class="d-ebtn" data-dash-fmt aria-haspopup="menu" aria-expanded="false" aria-label="Formato di ${def.title}: ${SIZE_NAMES[sz]}">Formato</button>` : "")
        + `<button type="button" class="d-ebtn" data-dash-custom aria-haspopup="dialog" aria-label="Personalizza ${def.title}">Personalizza</button></div>`;
    } else if (go) handle = `<button type="button" class="d-go" aria-label="${def.title}: apri la sezione"></button>`;
    const style = `grid-column:${p[0] + 1} / span ${sw};grid-row:${p[1] + 1} / span ${sh};${st.editing ? `--jd:-${((idx * 37) % 14) / 100}s` : ""}`;
    return `<article class="d-w d-glass ${r.cls || ""} ${go ? "" : "nogo"} ${sel ? "d-sel" : ""}" data-idx="${idx}" data-id="${esc(l.id)}" data-size="${sz}" data-type="${l.type}" aria-label="${def.title}" style="${style}">${handle}${ctl}${r.html}</article>`;
  }

  function render(el) {
    syncLayout();
    bindOnce();
    // un ridisegno "di fondo" (sincronizzazione, orologio) non deve chiudere il menu Formato aperto
    const open = document.getElementById("dash-fmt"), reopen = open && open._btn && open._btn.closest(".d-w").dataset.id;
    const refocus = open && open.contains(document.activeElement) ? document.activeElement.dataset.size : null;
    closeFmt(false);
    const fresh = unseenNew().length, pl = placement();
    if (st.sel && !st.layout.some((l) => l.id === st.sel)) st.sel = null;
    // in modifica gli spazi vuoti si vedono (più due righe in fondo, per spostare più giù)
    let slots = "";
    if (st.editing) for (let y = 0; y < pl.rows + 2; y++) for (let x = 0; x < pl.cols; x++) if (!pl.occ.has(`${x},${y}`))
      slots += `<button type="button" class="d-slot" data-slot="${x},${y}" style="grid-column:${x + 1};grid-row:${y + 1}" aria-label="Spazio vuoto, ${posText([x, y])}: ${st.sel ? "sposta qui il widget scelto" : "aggiungi un widget qui"}">${ic("plus", 18, 2.4)}</button>`;
    const tools = st.editing
      ? `<button class="d-btn glassy" type="button" data-dash-tool="reset">${ic("reset", 16)}Ripristina</button><button class="d-btn glassy" type="button" data-dash-tool="add">${ic("plus", 16)}Widget</button><button class="d-btn deep" type="button" data-dash-tool="done">Fine</button>`
      : `${fresh ? `<button class="d-btn orange-btn" type="button" data-dash-tool="add">${ic("star", 16)}${fresh} widget nuovi</button>` : ""}<button class="d-btn glassy" type="button" data-act="look-open">${ic("image", 16)}Aspetto</button><button class="d-btn deep" type="button" data-dash-tool="edit">${ic("edit", 16)}Modifica Home</button>`;
    el.innerHTML = `<div class="dash">
      <div class="d-bar"><h2>${st.editing ? "Modifica la Home" : "La tua giornata"}</h2><div class="d-tools">${tools}</div></div>
      ${st.editing ? `<p class="d-hint">${st.sel ? `Ora tocca uno spazio vuoto per spostare <b>${esc(W[st.layout.find((l) => l.id === st.sel).type].title)}</b>, o toccalo di nuovo per lasciarlo dov'è.` : touchUI() ? "Tocca un widget, poi lo spazio dove vuoi metterlo. Gli spazi vuoti restano vuoti." : "Trascina i widget dove vuoi, anche lasciando spazi vuoti. Tocca uno spazio vuoto per aggiungere un widget lì."}</p>` : ""}
      <section class="d-grid ${st.editing ? "editing" : ""} ${st.sel ? "picking" : ""}" aria-label="Widget della Home">${st.layout.map((l, i) => widgetHTML(l, i, pl)).join("")}${slots}</section>
    </div>`;
    if (st.focusIdx != null) {
      const w = el.querySelector(`.d-w[data-idx="${st.focusIdx}"]`);
      const f = w && (st.focusFmt && w.querySelector("[data-dash-fmt]") || w.querySelector(".d-go"));
      st.focusIdx = null; st.focusFmt = false;
      if (f) f.focus();
    }
    if (reopen && st.editing) {
      const b = el.querySelector(`.d-w[data-id="${CSS.escape(reopen)}"] [data-dash-fmt]`);
      if (b) openFmt(b, refocus);
    }
    startTicker();
  }

  // Il timer si aggiorna ogni secondo senza ridisegnare la pagina
  function startTicker() {
    if (st.timerI) return;
    st.timerI = setInterval(() => {
      const dash = document.querySelector(".view-today .dash");
      if (!dash || App.view !== "today") { clearInterval(st.timerI); st.timerI = null; return; }
      const now = new Date();
      dash.querySelectorAll(".d-clock").forEach((c) => {
        const h = now.getHours() % 12, m = now.getMinutes(), s2 = now.getSeconds();
        c.querySelector('[data-hand="h"]').setAttribute("transform", `rotate(${h * 30 + m / 2} 50 50)`);
        c.querySelector('[data-hand="m"]').setAttribute("transform", `rotate(${m * 6 + s2 / 10} 50 50)`);
        c.querySelector('[data-hand="s"]').setAttribute("transform", `rotate(${s2 * 6} 50 50)`);
      });
      const nodes = dash.querySelectorAll("[data-dash-timer]");
      if (!nodes.length) return;
      const running = focusOk() && !!Focus.run;
      if (nodes[0].dataset.running !== String(running)) return App.render();
      if (!running) return;
      const txt = mmss(remainingSec());
      nodes.forEach((n) => { if (n.textContent !== txt) n.textContent = txt; });
    }, 1000);
  }

  function setEditing(v) {
    st.editing = v;
    st.sel = null;
    App.render();
    if (!v && st.saveT) save(true);
  }
  function removeAt(i) {
    const [item] = st.layout.splice(i, 1);
    commit(Math.min(i, st.layout.length - 1));
    U.toast(`${W[item.type].title} rimosso`, { action: "Annulla", fn: () => { st.layout.splice(Math.min(i, st.layout.length), 0, item); commit(i); } });
  }
  function resetLayout() {
    const prev = st.layout.map(clone);
    st.layout = defaults();
    commit();
    U.toast("Disposizione iniziale ripristinata", { action: "Annulla", fn: () => { st.layout = prev; commit(); } });
  }

  // ---------- Menu "Formato" (uno per widget, sotto la scheda) ----------
  function closeFmt(refocus) {
    const m = document.getElementById("dash-fmt");
    if (!m) return;
    const b = m._btn;
    m.remove();
    if (b && b.isConnected) { b.setAttribute("aria-expanded", "false"); if (refocus) b.focus(); }
  }
  // sotto il pulsante (o sopra, se sotto non c'è spazio), dentro la finestra
  function placeMenu(m) {
    const r = m._btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
    const below = r.bottom + 8 + mh <= window.innerHeight || r.top - 8 - mh < 0;
    m.style.left = `${U.clamp(r.left + r.width / 2 - mw / 2, 8, document.documentElement.clientWidth - mw - 8) + window.scrollX}px`;
    m.style.top = `${(below ? r.bottom + 8 : r.top - 8 - mh) + window.scrollY}px`;
  }
  function openFmt(btn, focusSize) {
    closeFmt(false);
    const i = Number(btn.closest(".d-w").dataset.idx), l = st.layout[i], def = W[l.type];
    const m = document.createElement("div");
    m.id = "dash-fmt"; m.className = "dash-menu"; m.setAttribute("role", "menu"); m.setAttribute("aria-label", `Formato di ${def.title}`);
    m.innerHTML = sizesOf(def).map((s) => `<button type="button" role="menuitemradio" tabindex="-1" aria-checked="${s === l.size}" data-size="${s}">${shape(s)}<span>${SIZE_NAMES[s]}</span>${s === l.size ? ic("check", 16, 2.4) : ""}</button>`).join("");
    m._btn = btn;
    document.body.appendChild(m);
    placeMenu(m);
    btn.setAttribute("aria-expanded", "true");
    const items = [...m.querySelectorAll("button")];
    (items.find((b) => b.dataset.size === focusSize) || items.find((b) => b.getAttribute("aria-checked") === "true") || items[0]).focus();
    m.addEventListener("click", (e) => {
      const b = e.target.closest("[data-size]");
      if (!b) return;
      l.size = b.dataset.size;
      const p = placement().at.get(l.id);
      if (p) moveTo(l, p[0], p[1]);   // se ora è più grande, chi sta sotto si sposta
      st.focusFmt = true;
      closeFmt(false);
      commit(st.layout.indexOf(l));
      live(`${def.title}: ${SIZE_NAMES[l.size].toLowerCase()}`);
    });
    m.addEventListener("keydown", (e) => {
      const k = items.indexOf(document.activeElement);
      const to = { ArrowDown: k + 1, ArrowRight: k + 1, ArrowUp: k - 1, ArrowLeft: k - 1, Home: 0, End: items.length - 1 }[e.key];
      if (to != null) { e.preventDefault(); items[(to + items.length) % items.length].focus(); }
      else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); closeFmt(true); }
    });
  }

  // ---------- Foglio "Personalizza": colore e opzioni del singolo widget ----------
  const radios = (name, legend, list, cur) => `<fieldset class="d-field"><legend>${legend}</legend><div class="d-seg">${list.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}" ${String(v) === String(cur) ? "checked" : ""}><span>${t}</span></label>`).join("")}</div></fieldset>`;
  const select = (name, legend, list, cur) => `<label class="d-field"><span class="d-lg">${legend}</span><select name="${name}">${list.map(([v, t]) => `<option value="${esc(v)}" ${v === (cur || "") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
  const checks = (name, legend, note, list, cur) => `<fieldset class="d-field"><legend>${legend}</legend>${note ? `<p class="d-note">${note}</p>` : ""}<div class="d-seg wrap">${list.map(([v, t]) => `<label><input type="checkbox" name="${name}" value="${esc(v)}" ${(cur || []).includes(v) ? "checked" : ""}><span>${esc(t)}</span></label>`).join("")}</div></fieldset>`;
  const textIn = (name, legend, cur, attrs = "") => `<label class="d-field"><span class="d-lg">${legend}</span><input name="${name}" value="${esc(cur || "")}" ${attrs}></label>`;
  function customFields(l) {
    const o = l.opts || {}, t = l.type;
    const base = inner({ ...l, opts: { ...o, tint: "" } }).cls || "glass";
    let h = radios("tint", "Colore", TINTS, o.tint || base);
    const habits = Calc.activeHabits().map((x) => [x.id, x.name]);
    const goals = Calc.activeGoals().map((x) => [x.id, x.title]);
    if (t === "habits") {
      const used = [...new Set(Calc.activeHabits().map((x) => x.area).filter((a) => AREAS[a]))];
      h += select("area", "Area", [["", "Tutte le aree"], ...used.map((a) => [a, `Solo ${AREAS[a].label}`])], o.area);
      if (habits.length) h += checks("habits", "Abitudini da mostrare", "Nessuna scelta = tutte quelle dell'area.", habits, o.habits);
    }
    if (t === "habit") h += select("habit", "Abitudine", [["", "Automatica (la prossima da fare)"], ...habits], o.habit);
    if (t === "reading") {
      const books = Store.d.reading_items.filter((x) => x.kind === "book" && x.status === "reading").map((x) => [x.id, x.title + (x.author ? ` · ${x.author}` : "")]);
      h += select("book", "Libro", [["", "Automatico (l'ultimo che hai aggiornato)"], ...books], o.book);
      if (!books.length) h += `<p class="d-note">Nessun libro in corso: aggiungine uno in Lettura.</p>`;
    }
    if (t === "books") h += radios("which", "Libri da mostrare", [["", "Quelli che sto leggendo"], ["all", "Anche quelli da leggere"]], o.which || "");
    if (t === "nextLesson" || t === "lessonPace") {
      const list = Calc.lessonExams().filter((m) => t === "nextLesson" || Calc.lessonPace(m)).map((m) => [m.id, m.title]);
      h += select("exam", "Esame", [["", t === "nextLesson" ? "Automatico (il primo con la stella)" : "Automatico (l'appello più vicino)"], ...list], o.exam);
    }
    if (t === "exam") {
      const exams = Store.d.milestones.filter((x) => x.is_exam && (Calc.msPct(x) < 100 || x.id === o.exam))
        .sort((a, b) => (a.exam_date || "9999").localeCompare(b.exam_date || "9999"))
        .map((x) => [x.id, x.title + (x.exam_date ? ` · ${U.fmtShort(x.exam_date)}` : " · data da fissare")]);
      h += select("exam", "Esame", [["", "Automatico (il prossimo appello)"], ...exams], o.exam);
    }
    if (t === "countdown") {
      h += textIn("label", "Titolo", o.label, `maxlength="40" placeholder="Es. Viaggio a Kyoto" autocomplete="off"`);
      h += textIn("date", "Data", o.date, `type="date"`);
      h += `<label class="d-check"><input type="checkbox" name="yearly" ${o.yearly ? "checked" : ""}><span>Ogni anno (compleanni, anniversari)</span></label>`;
    }
    if (t === "nextHabit" || t === "streak") h += select("habit", "Abitudine", [["", t === "streak" ? "Automatica (la serie più lunga)" : "Automatica (la prossima da fare)"], ...habits], o.habit);
    if (t === "goals" || t === "deadline") h += select("goal", "Obiettivo", [["", t === "goals" ? "Tutti gli obiettivi attivi" : "Automatico (la scadenza più vicina)"], ...goals], o.goal);
    if (t === "finGroup") h += select("finGroup", "Macro area", [["", "Automatica (la più alta del mese)"], ...Finance.groups().map((g) => [g.id, g.label])], o.finGroup);
    if (t === "timer") h += radios("min", "Durata della sessione", [["", "Come in Focus"], ...[15, 25, 45, 60].map((m) => [m, `${m} min`])], o.min || "");
    if (t === "meals" && typeof Food !== "undefined") h += `<fieldset class="d-field"><legend>Pasti da mostrare</legend><p class="d-note">Nessuno scelto = tutti.</p><div class="d-seg wrap">${Food.SLOTS.map(([k, n]) => `<label><input type="checkbox" name="slots" value="${k}" ${(o.slots || []).includes(k) ? "checked" : ""}><span>${n}</span></label>`).join("")}</div></fieldset>`;
    if (t === "calendar") { calState(optsOf(l)); const tabs = calTabs().tabs; if (tabs.length > 1) h += radios("tab", "Scheda all'apertura", tabs, o.tab || "habits"); }
    return h;
  }
  // after: cosa fare alla chiusura (la lista «Riordina» si riapre); di base il focus torna al widget
  function openCustom(i, after) {
    const l = st.layout[i], def = W[l.type];
    Sheet.open({
      title: `Personalizza · ${def.title}`,
      body: `<form class="dash-sheet d-form" data-dash-custom-form>${customFields(l)}<p class="d-note">Le modifiche si vedono subito nella Home. Per tornare qui senza passare da Modifica Home, tieni premuto il widget (sul Mac: clic destro).</p></form>`,
      onMount: (root) => {
        const f = root.querySelector("form");
        f.addEventListener("submit", (e) => e.preventDefault());
        f.addEventListener("change", () => {
          const fd = new FormData(f), o = {};
          for (const k of ["tint", "area", "habit", "goal", "min", "tab", "finGroup", "book", "exam", "date", "which"]) { const v = fd.get(k); if (v) o[k] = k === "min" ? Number(v) : v; }
          const label = String(fd.get("label") || "").trim().slice(0, 40);
          if (label) o.label = label;
          if (fd.get("yearly")) o.yearly = true;
          // conto alla rovescia: la barra parte dal giorno in cui scegli la data
          if (o.date) o.since = l.opts && l.opts.date === o.date && l.opts.since ? l.opts.since : U.today();
          for (const k of ["slots", "habits"]) { const v = fd.getAll(k); if (v.length) o[k] = v; }
          if (o.tint === (inner({ ...l, opts: { ...o, tint: "" } }).cls || "glass")) delete o.tint; // il colore di serie non si salva
          if (Object.keys(o).length) l.opts = o; else delete l.opts;
          if (st.cal[l.id]) st.cal[l.id].tab = o.tab || "habits";
          save(); App.render();
        });
        const h = root.querySelector(".sheet-head h2");
        if (h) { h.tabIndex = -1; setTimeout(() => h.focus(), 30); }
      },
      // alla chiusura il focus torna al pulsante Personalizza di quel widget
      onClose: after || (() => setTimeout(() => { const w = document.querySelector(`.view-today .d-w[data-id="${CSS.escape(l.id)}"] [data-dash-custom]`); if (w) w.focus(); }, 0))
    });
  }

  // ---------- Foglio "Aggiungi un widget", con un'anteprima viva di ciascuno ----------
  const addSize = (k) => (W[k].sizes.includes("c") ? "c" : W[k].sizes[0]);
  const SPAN = { c: [1, 1], s: [1, 1], p: [2, 1], mh: [2, 1], mv: [1, 2], lh: [4, 2], lv: [2, 4] };
  function preview(k) {
    const sz = addSize(k), [cw, rh] = SPAN[sz], cell = 176, gap = 16;
    const w = cw * cell + (cw - 1) * gap, h = rh * cell + (rh - 1) * gap, f = Math.min(168 / w, 104 / h);
    const r = inner({ id: `preview-${k}`, type: k, size: sz });
    return `<div class="d-prev" aria-hidden="true" inert><div class="dash" style="width:${Math.round(w * f)}px;height:${Math.round(h * f)}px"><article class="d-w d-glass ${r.cls || ""}" data-size="${sz}" data-type="${k}" style="width:${w}px;height:${h}px;transform:scale(${f.toFixed(4)})">${r.html}</article></div></div>`;
  }
  // Macroargomenti del foglio «Aggiungi un widget»: dalla sezione che il widget apre (go), con qualche eccezione
  const GROUPS = [["studio", "Studio", "cap"], ["reading", "Lettura", "book"], ["habits", "Abitudini", "habit"], ["goals", "Obiettivi", "goal"],
    ["body", "Benessere", "heart"], ["food", "Alimentazione", "bowl"], ["finance", "Finanze", "wallet"], ["day", "Giornata", "sun"]];
  const GROUP_OF = { exam: "studio", focus: "studio", recall: "reading", insights: "day" };
  const groupOf = (k) => { const g = GROUP_OF[k] || (typeof W[k].go === "string" ? GROUP_OF[W[k].go] || W[k].go : null); return GROUPS.some((x) => x[0] === g) ? g : "day"; };
  function openAdd(after, cell = null) {
    const used = new Set(st.layout.map((l) => l.type));
    const fresh = unseenNew();
    // prima i nuovi, poi quelli non ancora in Home; anche quelli già presenti si possono aggiungere di nuovo
    const rank = (k) => (fresh.includes(k) ? 0 : used.has(k) ? 2 : 1);
    const keys = [...ORDER.filter((k) => W[k]), ...Object.keys(W).filter((k) => !ORDER.includes(k))];
    const all = keys.map((k) => [k, W[k]]).filter(([k]) => sectionOn(k)).sort((a, b) => rank(a[0]) - rank(b[0]));
    // divisi per macroargomento, nell'ordine di GROUPS; dentro ogni gruppo prima i nuovi
    const card = ([k, d]) => d.available && !d.available() ? `<div class="d-pick off"><div class="d-pickbtn" aria-disabled="true"><span class="d-ic">${ic(d.icon, 17)}</span><span class="d-pt"><b>${d.title}</b><small>${d.unavailable || "Non disponibile per ora"}</small></span></div></div>` : `<div class="d-pick">${preview(k)}<button class="d-pickbtn" type="button" data-pick="${k}"><span class="d-ic">${ic(d.icon, 17)}</span><span class="d-pt"><b>${d.title}${fresh.includes(k) ? ` <em class="d-new">Nuovo</em>` : ""}</b><small>${used.has(k) ? "Già nella Home · aggiungine un altro" : sizesOf(d).map((x) => SIZE_NAMES[x]).join(" · ")}</small></span></button></div>`;
    const groups = GROUPS.map(([gk, label, icon]) => ({ k: gk, label, icon, items: all.filter(([k]) => groupOf(k) === gk) })).filter((g) => g.items.length);
    if (fresh.length) Store.setSettings({ seenWidgets: [...new Set([...(Store.cfg().seenWidgets || []), ...fresh])] });
    Sheet.open({
      title: "Aggiungi un widget",
      onClose: after,
      body: `<div class="dash-sheet">${groups.length > 1 ? `<nav class="d-gnav" aria-label="Macroargomenti">${groups.map((g) => `<button type="button" class="chip" data-gjump="${g.k}">${g.label}</button>`).join("")}</nav>` : ""}${groups.map((g) => `<section class="d-group" id="d-group-${g.k}"><h3 class="d-gh">${ic(g.icon, 16)}${g.label}<small>${g.items.length}</small></h3><div class="d-picks">${g.items.map(card).join("")}</div></section>`).join("")}</div>`,
      onMount: (root) => {
        root.addEventListener("click", (e) => {
          const j = e.target.closest("[data-gjump]");
          if (j) { const sec = root.querySelector(`#d-group-${j.dataset.gjump}`); if (sec) sec.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" }); return; }
          const p = e.target.closest("[data-pick]");
          if (!p) return;
          const k = p.dataset.pick;
          const l = { id: newId(k), type: k, size: addSize(k) };
          const pl = placement();
          st.layout.push(l);
          // nello spazio toccato, altrimenti in fondo (mai a tappare un buco lasciato apposta)
          moveTo(l, cell ? cell[0] : 0, cell ? cell[1] : pl.rows);
          Sheet.close();
          commit(st.layout.length - 1);
          U.toast(`${W[k].title} aggiunto ${cell ? "nello spazio scelto" : "in fondo"}`);
        });
        // il focus va al titolo del foglio, non alla prima scheda (sembrerebbe già scelta)
        const h = root.querySelector(".sheet-head h2");
        if (h) { h.tabIndex = -1; setTimeout(() => h.focus(), 30); }
      }
    });
  }
  function goTo(i) {
    const l = st.layout[i];
    if (l && W[l.type].go) App.go(goOf(l));
  }

  // ---------- Eventi (delegati, installati una volta sola) ----------
  function bindOnce() {
    if (st.bound) return;
    st.bound = true;
    const inDash = (t) => t && t.closest && t.closest(".view-today .dash");

    // copertine che non si caricano: via l'immagine, resta il titolo (niente onerror inline, per la CSP)
    document.addEventListener("error", (e) => {
      const t = e.target;
      if (t && t.tagName === "IMG" && t.closest(".dash, .dash-sheet")) t.remove();
    }, true);

    // Tocco lungo (o clic destro) su un widget: si apre Personalizza, anche fuori da Modifica Home.
    // Il foglio si apre quando alzi il dito; il clic che segue viene ignorato (non segna l'abitudine).
    let lp = null;
    const lpEnd = () => { if (!lp) return; clearTimeout(lp.t); lp.w.classList.remove("d-press"); lp = null; };
    document.addEventListener("pointerdown", (e) => {
      st.skipClick = false;
      if (st.editing || e.pointerType === "mouse" || !inDash(e.target)) return;
      const w = e.target.closest(".d-w[data-idx]");
      if (!w) return;
      lpEnd();
      lp = { w, x: e.clientX, y: e.clientY, ready: false };
      lp.t = setTimeout(() => { lp.ready = true; w.classList.add("d-press"); if (navigator.vibrate) navigator.vibrate(12); }, 500);
    }, true);
    window.addEventListener("pointermove", (e) => { if (lp && !lp.ready && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) lpEnd(); });
    window.addEventListener("pointercancel", lpEnd);
    window.addEventListener("pointerup", () => {
      if (!lp) return;
      const { ready, w } = lp;
      lpEnd();
      if (ready && w.isConnected) { st.skipClick = true; openCustom(Number(w.dataset.idx)); }
    });
    document.addEventListener("contextmenu", (e) => {
      if (st.editing || !inDash(e.target)) return;
      const w = e.target.closest(".d-w[data-idx]");
      if (!w) return;
      e.preventDefault(); // su telefono il tocco lungo lo gestisce già pointerup
      if (e.pointerType === "touch" || lp) return;
      openCustom(Number(w.dataset.idx));
    });

    document.addEventListener("click", (e) => {
      if (st.skipClick) { st.skipClick = false; e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (!inDash(e.target)) return;
      const t = e.target.closest("button");
      if (t && t.dataset.dashTool) {
        const k = t.dataset.dashTool;
        if (k === "edit") return setEditing(true);
        if (k === "done") return setEditing(false);
        if (k === "reset") return resetLayout();
        if (k === "add") return openAdd();
      }
      if (t && t.dataset.slot && st.editing) {
        const [x, y] = t.dataset.slot.split(",").map(Number), l = st.sel && st.layout.find((o) => o.id === st.sel);
        if (!l) return openAdd(null, [x, y]);
        moveTo(l, x, y);
        st.sel = null;
        commit(st.layout.indexOf(l));
        return live(`${W[l.type].title} spostato in ${posText(placement().at.get(l.id))}`);
      }
      const w = e.target.closest(".d-w[data-idx]");
      if (!w) return;
      const i = Number(w.dataset.idx);
      if (st.editing && (!t || t.classList.contains("d-go")) && !e.target.closest("[data-act], a, input, select")) {
        const id = st.layout[i].id;
        st.sel = st.sel === id ? null : id;
        st.focusIdx = i;
        return App.render();
      }
      if (t && !t.classList.contains("d-go")) {
        if (t.hasAttribute("data-dash-remove")) return removeAt(i);
        if (t.hasAttribute("data-dash-custom")) return openCustom(i);
        if (t.hasAttribute("data-dash-fmt")) return document.getElementById("dash-fmt") && t.getAttribute("aria-expanded") === "true" ? closeFmt(true) : openFmt(t);
        if (t.dataset.dashTab || t.dataset.dashCal) {
          calState(optsOf(st.layout[i]));
          if (t.dataset.dashTab) { st.cs.tab = t.dataset.dashTab; st.cs.off = 0; }
          else st.cs.off = U.clamp(st.cs.off + Number(t.dataset.dashCal), Math.min(0, calMinOff()), 0);
          return App.render();
        }
        return; // gli altri pulsanti hanno data-act e li gestisce App
      }
      if (e.target.closest("[data-act], a, input, select")) return;
      if (!st.editing) goTo(i);
    }, true);

    document.addEventListener("keydown", (e) => {
      const g = e.target.closest && e.target.closest(".view-today .dash .d-go");
      if (!g || !st.editing) return;
      const i = Number(g.closest(".d-w").dataset.idx);
      const mv = { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1] }[e.key];
      if (mv) {
        e.preventDefault();
        const l = st.layout[i], p = placement().at.get(l.id);
        if (!p) return;
        moveTo(l, p[0] + mv[0], p[1] + mv[1]);
        commit(i);
        live(`${W[l.type].title}: ${posText(placement().at.get(l.id))}`);
      }
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeAt(i); }
      if (e.key === "Escape") { e.preventDefault(); setEditing(false); }
    });

    // il menu Formato si chiude toccando altrove; se la finestra cambia misura si riposiziona
    document.addEventListener("pointerdown", (e) => {
      const m = document.getElementById("dash-fmt");
      if (m && !m.contains(e.target) && !(m._btn && m._btn.contains(e.target))) closeFmt(false);
    }, true);
    window.addEventListener("resize", () => { const m = document.getElementById("dash-fmt"); if (m && m._btn.isConnected) placeMenu(m); });

    // trascinamento col mouse: il widget segue il puntatore e una sagoma mostra dove andrà.
    // Col dito si sceglie toccando (widget, poi spazio vuoto), così la pagina continua a scorrere.
    document.addEventListener("pointerdown", (e) => {
      if (!inDash(e.target) || !st.editing || e.pointerType !== "mouse" || e.button !== 0) return;
      const w = e.target.closest(".d-w[data-idx]");
      if (!w || (e.target.closest("button") && !e.target.closest(".d-go"))) return;
      e.preventDefault();
      const r = w.getBoundingClientRect();
      st.drag = { el: w, grid: w.parentElement, l: st.layout[Number(w.dataset.idx)], dx: e.clientX - r.left, dy: e.clientY - r.top, x0: e.clientX, y0: e.clientY, moved: false, cell: null, ghost: null };
    });
    window.addEventListener("pointermove", (e) => { if (st.drag) moveDrag(e); });
    window.addEventListener("pointerup", () => {
      const d = st.drag;
      if (!d) return;
      st.drag = null;
      if (!d.moved) return;   // era un clic: lo gestisce l'ascoltatore dei clic (sceglie il widget)
      st.skipClick = true;
      setTimeout(() => { st.skipClick = false; }, 0);
      if (d.ghost) d.ghost.remove();
      if (!d.el.isConnected || !d.cell) return App.render();
      const before = placement().at.get(d.l.id);
      if (before && before[0] === d.cell[0] && before[1] === d.cell[1]) return App.render();
      moveTo(d.l, d.cell[0], d.cell[1]);
      st.sel = null;
      commit(st.layout.indexOf(d.l));
      live(`${W[d.l.type].title} spostato in ${posText(placement().at.get(d.l.id))}`);
    });
    window.addEventListener("pointercancel", () => { if (st.drag) { st.drag = null; App.render(); } });
  }

  function moveDrag(e) {
    const d = st.drag, el = d.el;
    if (!el.isConnected) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
      d.moved = true;
      el.classList.add("dragging");
      d.ghost = document.createElement("div");
      d.ghost.className = "d-ghost";
      d.grid.appendChild(d.ghost);
    }
    el.style.transform = "none";
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${e.clientX - d.dx - r.left}px, ${e.clientY - d.dy - r.top}px) scale(1.03)`;
    // casella sotto l'angolo in alto a sinistra del widget trascinato
    const g = d.grid.getBoundingClientRect(), cs = getComputedStyle(d.grid);
    const gap = parseFloat(cs.columnGap) || 0, rowH = parseFloat(cs.gridAutoRows) || 176, cols = colsNow();
    const colW = (g.width - gap * (cols - 1)) / cols, [w, h] = spanOf(d.l, cols);
    const x = U.clamp(Math.round((e.clientX - d.dx - g.left) / (colW + gap)), 0, cols - w);
    const y = Math.max(0, Math.round((e.clientY - d.dy - g.top) / (rowH + gap)));
    d.cell = [x, y];
    d.ghost.style.gridColumn = `${x + 1} / span ${w}`;
    d.ghost.style.gridRow = `${y + 1} / span ${h}`;
  }

  return { render };
})();

Actions["go"] = (el) => App.go(el.dataset.id);
// Pasti dal widget: un tocco segna mangiati (o di nuovo da mangiare) i piatti in programma di quel pasto
Actions["dash-meal"] = (el) => {
  const today = U.today(), es = Food.entriesOn(today, el.dataset.slot), planned = es.filter((e) => !e.extra);
  const list = planned.length ? planned : es, all = list.every((e) => e.eaten);
  list.forEach((e) => { if (!!e.eaten === all) Store.update("meal_entries", e.id, { eaten: !all }); });
  Food.syncHabit([today]);
};
// Sessione di focus dal widget, con la durata scelta per quel widget
// Dalla Home la sessione è libera, mai collegata a un esame.
// Con la durata già nota parte subito; nei formati piccoli, senza il pulsante dei minuti, si sceglie prima.
const dashMinutes = (act, label) => Sheet.open({
  title: "Quanti minuti?",
  body: `<div class="dur">${[15, 25, 45, 60].map((m) => `<button class="pill ${Focus.minutes === m ? "on" : ""}" data-act="${act}" data-min="${m}" data-close="1">${m} min</button>`).join("")}</div>
    <form class="inline-add dash-min-form" data-act-submit="dash-focus-custom" data-then="${act}"><input type="number" name="min" min="1" max="180" inputmode="numeric" placeholder="Altri minuti" aria-label="Altri minuti"><button class="btn ghost sm" type="submit">${label}</button></form>`
});
Actions["dash-focus"] = (el) => (el.dataset.min ? Focus.startFree(Number(el.dataset.min)) : dashMinutes("dash-focus-min", "Avvia"));
Actions["dash-focus-min"] = (el) => Focus.startFree(Number(el.dataset.min));
Actions["dash-focus-pick"] = () => dashMinutes("dash-focus-set", "Imposta");
Actions["dash-focus-set"] = (el) => { Focus.minutes = Number(el.dataset.min); App.render(); };
Actions["dash-focus-custom"] = (form) => {
  const m = Math.round(Number(form.elements.min.value));
  if (!(m >= 1 && m <= 180)) return U.toast("Scegli tra 1 e 180 minuti");
  Sheet.close();
  Actions[form.dataset.then]({ dataset: { min: m } });
};
