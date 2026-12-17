// ============================================================
// Focus: timer di concentrazione. Il tempo si calcola dall'orario di
// inizio (sopravvive a ricaricamenti e schermo bloccato). In modalità
// rigorosa (Store.cfg().focusStrict) cambiare app per più di 10 secondi
// interrompe la sessione; «Blocco lo schermo» rende innocua la prossima
// uscita (entro 60 secondi).
//
// Contratto pubblico (usato anche dalla Home):
//   Focus.init()                 riprende una sessione salvata e ascolta visibilità/uscita
//   Focus.run                    null oppure {startedAt, durationMin, link, lastSeen, ...}
//   Focus.elapsedSec()           secondi trascorsi della sessione in corso (0 se nessuna)
//   Focus.minutes                durata scelta per la prossima sessione (minuti)
//   Focus.start()                avvia una sessione con Focus.minutes e Focus.link
//   Focus.finish(success, reason) chiude la sessione (reason: "giveup" | "left") e la salva
//   Focus.render(el)             disegna la pagina Focus dentro el
// ============================================================
const Focus = {
  KEY: "kurashi-focus-run",
  GRACE_MS: 10000,
  STALE_MS: 20000,

  minutes: 25,
  tab: "over",        // scheda aperta nella pagina di un esame
  refocus: null,      // fase in cui riportare il cursore dopo aver aggiunto un argomento
  link: "",           // "g:<id>" (obiettivo), "m:<id>" (esame) oppure "h:<id>" (abitudine in minuti)
  lesson: null,       // lezione su cui parte la prossima sessione (alla fine si propone di segnarla)
  run: null,          // {startedAt, durationMin, link, lastSeen}
  result: null,       // esito dell'ultima sessione, mostrato finché non ne avvii un'altra
  timer: null,
  wake: null,
  period: "week",     // periodo dello storico: week | month | year
  diaryN: 12,         // sessioni mostrate nel diario (cresce con «Mostra altre»)

  // Se uscire dall'app interrompe la sessione (di default sì; disattivabile dalle impostazioni)
  strict() { return Store.cfg().focusStrict !== false; },

  // Il browser non dice se l'utente ha bloccato lo schermo o cambiato app: per una pagina web
  // sono lo stesso evento. Quindi si dichiara: «Blocco lo schermo» valida la prossima uscita
  // (entro LOCK_WINDOW_MS); ogni altra uscita oltre GRACE_MS interrompe la sessione.
  LOCK_WINDOW_MS: 60000,
  lockOverlay: false,

  init() {
    try { this.run = JSON.parse(localStorage.getItem(this.KEY)); } catch { this.run = null; }
    if (this.run) {
      // Ripresa dopo blocco, cambio app o ricaricamento: si valuta com'è stata l'assenza
      if (this.run.hiddenAt) this.settleAbsence();
      else if (this.strict() && Date.now() - this.run.lastSeen > this.STALE_MS) this.finish(false, "left");
      if (this.run) this.startTicker();
    }
    document.addEventListener("visibilitychange", () => (document.hidden ? this.onHide() : this.settleAbsence()));
    window.addEventListener("pagehide", () => this.onHide());
  },

  onHide() {
    const r = this.run;
    if (!r || r.hiddenAt) return;
    r.hiddenAt = Date.now();
    r.lockAbsence = !!(r.lockIntentAt && Date.now() - r.lockIntentAt < this.LOCK_WINDOW_MS);
    this.save();
  },

  // Al ritorno: assenza da schermo bloccato = nessuna conseguenza; cambio app oltre 10 secondi = sessione interrotta
  settleAbsence() {
    const r = this.run;
    if (!r) return;
    if (r.hiddenAt) {
      const away = Date.now() - r.hiddenAt, locked = r.lockAbsence;
      r.hiddenAt = null; r.lockAbsence = false; r.lockIntentAt = null;
      this.lockOverlay = false;
      this.save();
      if (this.strict() && !locked && away > this.GRACE_MS) return this.finish(false, "left");
      if (this.run) App.render();
    }
    this.requestWake();
    this.tick();
  },

  lockNow() {
    if (!this.run) return;
    this.run.lockIntentAt = Date.now();
    this.lockOverlay = true;
    this.save();
    App.render();
  },
  cancelLock() {
    if (this.run) { this.run.lockIntentAt = null; this.save(); }
    this.lockOverlay = false;
    App.render();
  },

  save() {
    try {
      if (this.run) localStorage.setItem(this.KEY, JSON.stringify(this.run));
      else localStorage.removeItem(this.KEY);
    } catch { /* ignore */ }
  },

  async requestWake() {
    try { if ("wakeLock" in navigator) this.wake = await navigator.wakeLock.request("screen"); } catch { /* non supportato */ }
  },
  releaseWake() { try { if (this.wake) this.wake.release(); } catch { /* ignore */ } this.wake = null; },

  start() {
    this.result = null;
    this.run = { startedAt: Date.now(), durationMin: this.minutes, link: this.link, lastSeen: Date.now(), lesson: this.lesson || null };
    this.lesson = null;
    this.save();
    this.startTicker();
    this.requestWake();
    App.render();
  },

  // Sessione non collegata a niente (dai widget della Home)
  startFree(min) { this.minutes = min; this.link = ""; this.start(); },

  startTicker() {
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 1000);
    this.tick();
  },

  elapsedSec() { return this.run ? (Date.now() - this.run.startedAt) / 1000 : 0; },

  tick() {
    if (!this.run) return;
    const total = this.run.durationMin * 60;
    const el = this.elapsedSec();
    if (el >= total) return this.finish(true);
    this.run.lastSeen = Date.now();
    if (this.lockOverlay && this.run.lockIntentAt && Date.now() - this.run.lockIntentAt >= this.LOCK_WINDOW_MS) {
      this.run.lockIntentAt = null; this.lockOverlay = false; this.save(); App.render();
    }
    this.save();
    this.paint(el / total, total - el);
  },

  paint(p, remaining) {
    const t = document.getElementById("f-time");
    if (!t) return;
    const s = Math.ceil(remaining);
    t.textContent = `${U.pad(Math.floor(s / 60))}:${U.pad(s % 60)}`;
    const arc = document.getElementById("f-arc");
    if (arc) { arc.setAttribute("stroke-dasharray", `${(2 * Math.PI * 46 * p).toFixed(1)} 999`); arc.setAttribute("opacity", p > 0 ? 1 : 0); }
  },

  finish(success, reason = "giveup") {
    const run = this.run;
    if (!run) return;
    clearInterval(this.timer);
    this.releaseWake();
    this.lockOverlay = false;
    this.run = null;
    this.save();
    const elapsed = (Date.now() - run.startedAt) / 1000;
    const [type, id] = (run.link || "").split(":");
    const goalId = type === "g" ? id : null, habitId = type === "h" ? id : null, milestoneId = type === "m" ? id : null;
    const base = { started_at: new Date(run.startedAt).toISOString(), duration_min: run.durationMin, goal_id: goalId, habit_id: habitId, milestone_id: milestoneId, label: null };

    if (success) {
      const row = Store.insert("focus_sessions", { ...base, completed: true });
      const habit = habitId && Store.d.habits.find((h) => h.id === habitId);
      if (habit && habit.kind === "qty" && (habit.unit || "").toLowerCase().startsWith("min")) {
        Store.setLog(habit.id, U.today(), Calc.value(habit, U.today()) + run.durationMin);
      }
      this.result = { ok: true, minutes: run.durationMin, id: row && row.id, lesson: run.lesson || null };
      if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
    } else if (elapsed >= 15) {
      Store.insert("focus_sessions", { ...base, completed: false });
      this.result = { ok: false, reason, minutes: Math.floor(elapsed / 60) };
    }
    App.render();
  },

  // ---------- esami ----------
  playBtn(m, min) { return `<button class="icon-btn study-go" data-act="study-start" data-id="${U.esc(m.id)}" ${min ? `data-min="${min}"` : ""} aria-label="Inizia a studiare ${U.esc(m.title)}">${Icon.svg("playFill", 18)}</button>`; },
  star(m) { return `<button class="icon-btn study-star ${m.exam_fav ? "on" : ""}" data-act="study-fav" data-id="${U.esc(m.id)}" aria-pressed="${!!m.exam_fav}" aria-label="${m.exam_fav ? "Togli dagli esami in preparazione" : "Metti tra gli esami in preparazione"}: ${U.esc(m.title)}">${Icon.svg("star", 20)}</button>`; },
  whenText(m) {
    const days = m.exam_date ? U.diffDays(U.today(), m.exam_date) : null;
    return !m.exam_date ? "Data da fissare" : days < 0 ? `Appello passato: ${U.fmtShort(m.exam_date)}` : days === 0 ? "Oggi" : `${U.fmtShort(m.exam_date)} · tra ${days} ${days === 1 ? "giorno" : "giorni"}`;
  },
  hoursText(m) { return `${U.fmtMin(Calc.examMin(m))}${Number(m.exam_hours) > 0 ? ` su ${U.num(Number(m.exam_hours))} h` : ""}`; },

  // Oggi: le sessioni pianificate e quanto serve per restare in pari
  todayHTML(running) {
    const today = U.today(), slots = Calc.slotsOn(today), plan = Calc.examPlan(today), due = U.sum(plan.map((x) => x.due));
    const need = plan.length ? `<p class="muted small">${due ? `Per restare in pari: ${U.fmtMin(due)} oggi` : "Sei in pari per oggi"}${plan.length > 1 ? ` su ${plan.length} esami` : ""}.</p>` : "";
    return `<section class="card study-block">
      <div class="block-head"><h2 class="h3">Oggi</h2></div>
      ${slots.length ? `<ul class="study-slots">${slots.map((s) => `<li class="${s.done ? "done" : ""}"><span class="study-time">${U.esc(s.time)}</span><span class="study-t"><b>${U.esc(s.m.title)}</b><small>${s.done ? "Fatta" : U.fmtMin(s.min)}</small></span>${running || s.done ? "" : this.playBtn(s.m, s.min)}</li>`).join("")}</ul>` : `<p class="muted small">Nessuna sessione pianificata oggi.</p>`}
      ${need}
    </section>`;
  },
  favCard(m, running) {
    const ls = Calc.lessonStats(m);
    if (ls.total) {
      const nx = ls.next || ls.nextReview;
      return `<li class="study-fav">
        <div class="study-fav-top">${this.star(m)}<button class="study-main" data-act="study-open-lessons" data-id="${U.esc(m.id)}"><span class="study-t"><b>${U.esc(m.title)}</b><small>${this.whenText(m)}</small></span></button>${running || !nx ? "" : this.lessonPlay(nx, m)}</div>
        <div class="study-fav-num"><span>${ls.seen}/${ls.total} seguite · ${ls.reviewed}/${ls.total} ripassate</span><span>${ls.leftMin ? `mancano ~${U.fmtMin(ls.leftMin)}` : "Tutto fatto"}</span></div>
        ${this.lessonBars(ls)}
        ${nx ? `<p class="muted small study-next">${ls.next ? "Prossima" : "Da ripassare"}: ${U.esc(this.lessonName(nx))}</p>` : ""}
      </li>`;
    }
    const hours = Number(m.exam_hours) || 0, pct = Math.round(Calc.msPct(m)), min = Calc.examMin(m);
    return `<li class="study-fav">
      <div class="study-fav-top">${this.star(m)}<button class="study-main" data-act="study-open" data-id="${U.esc(m.id)}"><span class="study-t"><b>${U.esc(m.title)}</b><small>${this.whenText(m)}</small></span></button>${running ? "" : this.playBtn(m)}</div>
      <div class="study-fav-num"><span>${this.hoursText(m)}</span><span>${pct}% argomenti</span></div>
      ${hours ? Charts.bar({ value: (min / (hours * 60)) * 100, color: "var(--blue-500)", h: 5 }) : ""}
    </li>`;
  },
  weekHTML() {
    const mon = U.mondayOf(U.today()), today = U.today();
    const days = U.range(mon, U.addDays(mon, 6)).map((d) => { const s = Calc.slotsOn(d); return { d, s, min: U.sum(s.map((x) => x.min)) }; });
    if (!days.some((x) => x.s.length)) return "";
    return `<section class="card study-block"><div class="block-head"><h2 class="h3">La settimana</h2><span class="muted small">${U.fmtMin(U.sum(days.map((x) => x.min)))} pianificate</span></div>
      <div class="study-week">${days.map((x) => `<div class="${x.d === today ? "today" : ""}"><b>${U.DOW_SHORT[U.dow(x.d) - 1]}</b><span>${x.min ? U.fmtMin(x.min) : "–"}</span></div>`).join("")}</div></section>`;
  },
  // In cima i preferiti, subito visibili; in fondo tutti gli esami, preferiti compresi
  boardHTML(running) {
    const all = Calc.exams(), favs = all.filter((m) => m.exam_fav), past = Calc.examsPassed();
    return `<section class="card study-block"><div class="block-head"><h2 class="h3">In preparazione</h2>${favs.length ? `<span class="muted small">${favs.length}</span>` : ""}</div>
        ${favs.length ? `<ul class="study-favs">${favs.map((m) => this.favCard(m, running)).join("")}</ul>` : `<p class="muted small">Tocca la stella sugli esami che stai preparando: li ritrovi qui.</p>`}
      </section>
      ${favs.length ? this.todayHTML(running) : ""}
      ${this.weekHTML()}
      <section class="card study-block">
        <div class="block-head"><h2 class="h3">Tutti gli esami <span class="muted small">${all.length}</span></h2>${this.importBtn()}</div>
        ${all.length ? `<ul class="study-rest">${all.map((m) => `<li>${this.star(m)}<button class="study-main" data-act="study-open" data-id="${U.esc(m.id)}"><span class="study-t"><b>${U.esc(m.title)}</b><small>${this.whenText(m)}${m.goal_id ? "" : " · Esterno"}</small></span>${Icon.svg("right", 16)}</button></li>`).join("")}</ul>` : `<p class="muted small">Nessun esame: aggiungine uno, o trasforma in esame una tappa di un obiettivo.</p>`}
        ${past.length ? `<div class="study-past"><h3>Superati</h3><div class="chips-row">${past.map((m) => `<button class="chip link" data-act="study-open" data-id="${U.esc(m.id)}">${U.esc(m.title)} · ${U.esc(m.exam_grade)}</button>`).join("")}</div></div>` : ""}
      </section>`;
  },

  // ---------- lezioni ----------
  lessonName(l) { return `${l.lesson_no} · ${l.title}`; },
  lessonBars(ls) {
    return `<div class="lesson-bars" role="img" aria-label="${ls.seen} di ${ls.total} lezioni seguite, ${ls.reviewed} ripassate">
      <span><i style="width:${ls.total ? (ls.seen / ls.total) * 100 : 0}%"></i></span><span class="rev"><i style="width:${ls.total ? (ls.reviewed / ls.total) * 100 : 0}%"></i></span></div>`;
  },
  lessonPlay(l, m) { return `<button class="icon-btn study-go" data-act="lesson-study" data-id="${U.esc(l.id)}" aria-label="Studia la lezione ${U.esc(this.lessonName(l))} per ${Calc.lessonMin(m)} minuti">${Icon.svg("playFill", 18)}</button>`; },
  lessonsPane(m) {
    const ls = Calc.lessonStats(m), list = Calc.lessonsOf(m), pace = Calc.lessonPace(m), running = !!this.run;
    const mods = [];
    for (const l of list) { const k = l.lesson_module || ""; if (!mods.length || mods[mods.length - 1].k !== k) mods.push({ k, items: [] }); mods[mods.length - 1].items.push(l); }
    const nx = ls.next || ls.nextReview;
    return `<div class="lesson-head">
        <div class="study-stats">
          <div><b>${ls.seen}<small>/${ls.total}</small></b><span>lezioni seguite</span></div>
          <div><b>${ls.reviewed}<small>/${ls.total}</small></b><span>lezioni ripassate</span></div>
          <div><b>${ls.leftMin ? "~" + U.fmtMin(ls.leftMin) : "–"}</b><span>che mancano (${ls.min} min a lezione)</span></div>
          <div><b>${pace ? `${pace.seePerDay}+${pace.revPerDay}` : "–"}</b><span>${pace ? `al giorno per l'appello (seguire + ripassare)` : "al giorno: serve la data dell'appello"}</span></div>
        </div>
        ${this.lessonBars(ls)}
        <div class="lesson-legend"><span>Seguite</span><span class="rev">Ripassate</span></div>
        ${nx ? `<div class="lesson-next"><span class="study-t"><small>${ls.next ? "Prossima da seguire" : "Prossima da ripassare"}</small><b>${U.esc(this.lessonName(nx))}</b></span>
          ${running ? "" : `<button class="btn primary sm" data-act="lesson-study" data-id="${U.esc(nx.id)}">${Icon.svg("play", 14)} ${ls.min} min</button>`}
          <button class="btn ghost sm" data-act="${ls.next ? "lesson-seen" : "lesson-rev"}" data-id="${U.esc(nx.id)}">${Icon.svg(ls.next ? "check" : "repeat", 14)} ${ls.next ? "Seguita" : "Ripassata"}</button></div>` : `<p class="result ok"><b>Tutte le lezioni seguite e ripassate</b></p>`}
      </div>
      ${mods.map(({ k, items }) => `<div class="lesson-mod">${k ? `<h3 class="mini-h">${U.esc(k)} <small class="muted">${items.filter((x) => x.done).length}/${items.length}</small></h3>` : ""}
        <ul class="lesson-list">${items.map((l) => `<li class="${l.done ? "seen" : ""} ${l.reviewed ? "rev" : ""}">
          <span class="lesson-no">${l.lesson_no}</span>
          <span class="study-t"><b>${U.esc(l.title)}</b>${l.done ? `<small>Seguita il ${U.fmtShort(U.dateOf(l.done_at || l.created_at))}${l.reviewed && l.reviewed_at ? ` · ripassata il ${U.fmtShort(U.dateOf(l.reviewed_at))}` : ""}</small>` : ""}</span>
          <button class="lesson-tog ${l.done ? "on" : ""}" data-act="lesson-seen" data-id="${U.esc(l.id)}" aria-pressed="${!!l.done}" aria-label="Seguita: ${U.esc(this.lessonName(l))}" title="Seguita">${Icon.svg("check", 16)}</button>
          <button class="lesson-tog rev ${l.reviewed ? "on" : ""}" data-act="lesson-rev" data-id="${U.esc(l.id)}" aria-pressed="${!!l.reviewed}" aria-label="Ripassata: ${U.esc(this.lessonName(l))}" title="Ripassata">${Icon.svg("repeat", 16)}</button>
        </li>`).join("")}</ul></div>`).join("")}
      <details class="lesson-bulk"><summary>Segna più lezioni insieme</summary>
        <form class="form" data-act-submit="lesson-upto" data-id="${U.esc(m.id)}">
          <label>Ho seguito tutte le lezioni fino a<select name="upto">${list.map((l) => `<option value="${U.esc(l.id)}">${U.esc((l.lesson_module ? l.lesson_module + " · " : "") + this.lessonName(l))}</option>`).join("")}</select></label>
          <label class="check"><input type="checkbox" name="rev"><span><b>E le ho anche ripassate</b></span></label>
          <button class="btn ghost sm" type="submit">Segna</button>
        </form></details>
      ${Calc.EXAM_PHASES.map((p) => (p === "preparazione" || Calc.childrenOf(m).some((k) => k.phase === p && k.lesson_no == null) ? Goals.examPhaseHTML(m, p) : "")).join("")}`;
  },

  // ---------- importazione dalla cartella Magistrale (solo l'account principale) ----------
  norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'`]/g, "'").replace(/[^a-z0-9']+/gi, " ").trim().toLowerCase(); },
  PREP_RX: /paniere|autovalutazione|\btest\b|simulazion/i,
  // files: FileList di <input webkitdirectory>. Ogni sottocartella con PDF numerati («12 - Titolo.pdf») è un esame,
  // le sue sottocartelle sono moduli; paniere e test diventano Preparazione. Modulistica e il resto si ignorano.
  planImport(files) {
    const byExam = new Map();
    for (const f of files) {
      const parts = (f.webkitRelativePath || f.name).split("/").filter(Boolean);
      if (parts.length < 3 || parts.some((x) => x.startsWith("."))) continue;   // root/Esame/[Modulo/]file
      const exam = parts[1].trim(), file = parts[parts.length - 1], module = parts.length > 3 ? parts.slice(2, -1).join(" / ").trim() : null;
      if (/^modulistica$/i.test(exam)) continue;
      const e = byExam.get(exam) || { folder: exam, lessons: [], prep: [] };
      const mm = file.match(/^(\d+)\s*[-–.]\s*(.+?)\s*\.pdf$/i);
      if (mm) e.lessons.push({ no: Number(mm[1]), title: mm[2].replace(/\s+/g, " ").trim(), module, file: parts.slice(2).join("/") });
      else if (this.PREP_RX.test(file) && !/^~\$/.test(file)) e.prep.push({ title: file.replace(/\.[^.]+$/, "").replace(/\s+/g, " ").trim(), file: parts.slice(2).join("/") });
      byExam.set(exam, e);
    }
    const exams = Store.d.milestones.filter((x) => x.is_exam && !x.parent_id);
    return [...byExam.values()].filter((e) => e.lessons.length).map((e) => {
      const m = exams.find((x) => x.exam_folder === e.folder) || exams.find((x) => this.norm(x.title) === this.norm(e.folder));
      const have = new Set(m ? Store.d.milestones.filter((x) => x.parent_id === m.id && x.lesson_file).map((x) => x.lesson_file) : []);
      return { ...e, m, newLessons: e.lessons.filter((l) => !have.has(l.file)), newPrep: e.prep.filter((p) => !have.has(p.file)) };
    });
  },
  async importFolder(files) {
    if (!Auth.isOwner()) return;
    const plan = this.planImport(files);
    if (!plan.length) return U.toast("In questa cartella non trovo lezioni (PDF che iniziano con un numero)");
    const todo = plan.filter((e) => e.newLessons.length || e.newPrep.length || !e.m);
    if (!todo.length) return U.toast("Tutto già aggiornato: nessuna lezione nuova");
    const lines = todo.map((e) => `${e.m ? e.m.title : `${e.folder} (esame nuovo)`}: ${e.newLessons.length} ${e.newLessons.length === 1 ? "lezione" : "lezioni"}${e.newPrep.length ? ` e ${e.newPrep.length} di preparazione` : ""}`);
    if (!await UI.confirm({ title: "Aggiungere le lezioni?", text: lines.join(" · "), confirmLabel: "Aggiungi" })) return;
    let n = 0;
    for (const e of todo) {
      let m = e.m;
      if (!m) m = Store.insert("milestones", { goal_id: null, title: e.folder, is_exam: true, exam_fav: true, exam_folder: e.folder, done: false, done_at: null, position: 0 });
      else if (m.exam_folder !== e.folder) Store.update("milestones", m.id, { exam_folder: e.folder });
      const pos = Calc.childrenOf(m).length;
      const rows = [
        ...e.newLessons.map((l, i) => ({ goal_id: m.goal_id, parent_id: m.id, phase: "studio", title: l.title, lesson_no: l.no, lesson_module: l.module, lesson_file: l.file, done: false, done_at: null, reviewed: false, reviewed_at: null, position: pos + i })),
        ...e.newPrep.map((p, i) => ({ goal_id: m.goal_id, parent_id: m.id, phase: "preparazione", title: p.title, lesson_file: p.file, done: false, done_at: null, position: pos + e.newLessons.length + i }))
      ];
      if (rows.length) Store.insertMany("milestones", rows);
      n += e.newLessons.length;
    }
    U.toast(`${n} ${n === 1 ? "lezione aggiunta" : "lezioni aggiunte"}`);
  },
  importBtn() {
    return Auth.isOwner() ? `<label class="btn ghost sm study-import" title="Scegli la cartella Magistrale: aggiunge solo le lezioni nuove">${Icon.svg("sync", 14)} Aggiorna dalla cartella<input type="file" webkitdirectory multiple class="sr" data-study-import></label>` : "";
  },

  // ---------- pagina del singolo esame (#/focus/<id>) ----------
  TABS: [["over", "Panoramica"], ["topics", "Argomenti"], ["slots", "Orari"], ["log", "Diario"]],
  examPage(el, m) {
    // non cancello una riga che stai scrivendo se arriva un aggiornamento di fondo
    const a = document.activeElement;
    if (a && a.matches(".study-page .inline-add input") && a.value) return;
    const pct = Math.round(Calc.msPct(m)), g = Store.d.goals.find((x) => x.id === m.goal_id), running = !!this.run;
    el.innerHTML = `<div class="study-page">
      <button class="btn ghost sm" data-act="go" data-id="focus">${Icon.svg("left", 14)} Studio</button>
      <div class="page-head study-head"><div><p class="eyebrow">${g ? U.esc(g.title) : "Esame esterno"}</p><h1 class="title">${U.esc(m.title)}</h1><p class="sub">${this.whenText(m)}</p></div>${this.star(m)}</div>
      <section class="card study-hero">
        ${Charts.ring({ value: pct / 100, size: 84, stroke: 8, color: "var(--blue-500)", inner: `<b>${pct}%</b>` })}
        <div class="study-t"><b>${this.hoursText(m)}</b><small>studiate${Calc.lessonsOf(m).length ? ` · ${Calc.lessonStats(m).seen}/${Calc.lessonStats(m).total} lezioni seguite` : ""}</small></div>
        ${running ? "" : `<button class="btn primary" data-act="study-start" data-id="${U.esc(m.id)}">${Icon.svg("play", 16)} Studia ${this.minutes} min</button>`}
      </section>
      <div class="seg tabs4">${this.TABS.map(([k, l]) => [k, k === "topics" && Calc.lessonsOf(m).length ? "Lezioni" : l]).map(([k, l]) => `<button class="${this.tab === k ? "on" : ""}" data-act="study-tab" data-id="${k}" aria-pressed="${this.tab === k}">${l}</button>`).join("")}</div>
      <section class="card study-pane">${this[this.tab + "Pane"](m)}</section>
    </div>`;
    if (this.refocus) {
      const i = el.querySelector(`[data-phase="${this.refocus}"] input`);
      this.refocus = null;
      if (i) i.focus({ preventScroll: true });
    }
  },
  overPane(m) {
    return `${Goals.examFormHTML(m)}
      <div class="btn-row">${m.goal_id ? `<button class="btn ghost danger sm" data-act="ms-exam" data-id="${U.esc(m.id)}">Non è più un esame</button>` : `<button class="btn ghost danger sm" data-act="exam-delete" data-id="${U.esc(m.id)}">Elimina l'esame</button>`}</div>`;
  },
  topicsPane(m) { return Calc.lessonsOf(m).length ? this.lessonsPane(m) : Calc.EXAM_PHASES.map((p) => Goals.examPhaseHTML(m, p)).join(""); },
  slotsPane(m) {
    const slots = [...(m.exam_slots || [])].sort((a, b) => a.dow - b.dow || a.time.localeCompare(b.time));
    const planned = U.sum(slots.map((s) => s.min)), p = Calc.examPlan().find((x) => x.m.id === m.id);
    const note = !m.exam_fav ? "Le sessioni contano quando l'esame è tra quelli in preparazione: tocca la stella."
      : p ? `Pianificate ${U.fmtMin(planned)} a settimana; per arrivare pronto ne servono circa ${U.fmtMin(p.perDay * 7)}.` : "Con data e ore previste vedi se le sessioni bastano.";
    return `<p class="hint">${note}</p>
      ${slots.length ? `<ul class="study-slots">${slots.map((s) => `<li><span class="study-time">${U.esc(s.time)}</span><span class="study-t"><b>${U.DOW_NAMES[s.dow % 7]}</b><small>${U.fmtMin(s.min)}</small></span><button class="icon-btn sm" data-act="study-slot-del" data-id="${U.esc(m.id)}" data-slot="${U.esc(s.id)}" aria-label="Elimina la sessione di ${U.DOW_NAMES[s.dow % 7]} alle ${U.esc(s.time)}">${Icon.svg("x", 16)}</button></li>`).join("")}</ul>` : ""}
      <form class="form study-slot-form" data-act-submit="study-slot-add" data-id="${U.esc(m.id)}">
        <div class="row2"><label>Giorno<select name="dow">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<option value="${d}">${U.DOW_NAMES[d % 7]}</option>`).join("")}</select></label>
        <label>Ora<input type="time" name="time" value="18:00" required></label></div>
        <label>Minuti<input type="number" name="min" min="5" max="480" step="5" value="60" inputmode="numeric" required></label>
        <button class="btn ghost sm" type="submit">${Icon.svg("plus", 14)} Aggiungi sessione</button>
      </form>`;
  },

  // Diario dell'esame: quanto, quando e cosa hai studiato
  logPane(m) {
    const mine = (s) => s.milestone_id === m.id, today = U.today();
    const list = Store.d.focus_sessions.filter(mine).sort((a, b) => b.started_at.localeCompare(a.started_at));
    const done = list.filter((s) => s.completed), first = done.length ? U.dateOf(done[done.length - 1].started_at) : null;
    const st = Calc.studyStats(first || today, today, today, mine);
    const weeks = first ? Math.max(1, (U.diffDays(first, today) + 1) / 7) : 1;
    return `<div class="study-stats">
        <div><b>${U.fmtMin(st.total)}</b><span>${done.length} ${done.length === 1 ? "sessione" : "sessioni"}</span></div>
        <div><b>${U.fmtMin(st.total / weeks)}</b><span>a settimana in media</span></div>
        <div><b>${done.length ? U.esc(this.dayName(U.dateOf(done[0].started_at))) : "–"}</b><span>ultima volta</span></div>
        <div><b>${st.streak}</b><span>${st.streak === 1 ? "giorno" : "giorni"} di fila</span></div>
      </div>
      <h3 class="mini-h study-sub">Ultimi 30 giorni</h3>
      ${this.trendHTML(30, mine)}
      <div class="block-head study-sub"><h3 class="mini-h">Sessioni</h3><button class="btn ghost sm" data-act="study-log" data-id="${U.esc(m.id)}">${Icon.svg("plus", 14)} Registra</button></div>
      ${this.diaryHTML(list, "Nessuna sessione per questo esame. Avvia il timer o registra a mano quello che hai già studiato.")}`;
  },

  // Esame indipendente: nessun obiettivo, gli argomenti si aggiungono poi nella sua scheda
  async newExam() {
    let form = null;
    const v = await Dialog.open({
      title: "Nuovo esame",
      text: "Per esami e certificazioni fuori dall'università. Quelli di un obiettivo si creano dalle sue tappe.",
      body: `<form class="form dialog-form"><label>Nome<input name="title" autofocus maxlength="120" autocomplete="off"></label>
        <div class="row2"><label>Data<input type="date" name="date"></label><label>Ore previste<input type="number" name="hours" min="0" max="2000" step="0.5" inputmode="decimal"></label></div></form>`,
      actions: `<button type="button" class="btn ghost" data-dialog-cancel>Annulla</button><button type="button" class="btn primary" data-dialog-ok>Crea esame</button>`,
      init: (box) => { form = box.querySelector("form"); },
      onKey: (k) => {
        if (k !== "ok") return null;
        const f = new FormData(form), title = String(f.get("title") || "").trim();
        if (!title) { U.toast("Scrivi il nome dell'esame"); return Dialog.KEEP; }
        return { title, date: f.get("date") || null, hours: f.get("hours") ? Number(f.get("hours")) : null };
      }
    });
    if (v) Store.insert("milestones", { goal_id: null, title: v.title, is_exam: true, exam_date: v.date, exam_hours: v.hours, done: false, done_at: null, position: 0 });
  },

  // ---------- vista ----------
  linkOptions(sel = this.link) {
    const goals = Calc.activeGoals();
    const habits = Calc.activeHabits().filter((h) => h.kind === "qty" && (h.unit || "").toLowerCase().startsWith("min"));
    const exams = Calc.exams();
    return `<option value="">Nessun collegamento</option>
      ${goals.length ? `<optgroup label="Obiettivo">${goals.map((g) => `<option value="g:${g.id}" ${sel === "g:" + g.id ? "selected" : ""}>${U.esc(g.title)}</option>`).join("")}</optgroup>` : ""}
      ${exams.length ? `<optgroup label="Esame">${exams.map((m) => `<option value="m:${m.id}" ${sel === "m:" + m.id ? "selected" : ""}>${U.esc(m.title)}</option>`).join("")}</optgroup>` : ""}
      ${habits.length ? `<optgroup label="Abitudine (aggiunge i minuti)">${habits.map((h) => `<option value="h:${h.id}" ${sel === "h:" + h.id ? "selected" : ""}>${U.esc(h.name)}</option>`).join("")}</optgroup>` : ""}`;
  },

  // Nome di ciò a cui è collegata una sessione (obiettivo, esame o abitudine)
  linkName(s) {
    const find = (list, id) => (id && list.find((x) => x.id === id)) || null;
    const g = find(Store.d.goals, s.goal_id), m = find(Store.d.milestones, s.milestone_id), h = find(Store.d.habits, s.habit_id);
    return g ? g.title : m ? m.title : h ? h.name : "";
  },

  // "m:<id>" ↔ campi della sessione
  linkFields(link) { const [t, id] = (link || "").split(":"); return { goal_id: t === "g" ? id : null, milestone_id: t === "m" ? id : null, habit_id: t === "h" ? id : null }; },
  linkOf(s) { return s.milestone_id ? "m:" + s.milestone_id : s.goal_id ? "g:" + s.goal_id : s.habit_id ? "h:" + s.habit_id : ""; },

  // ---------- storico ----------
  PERIODS: [["week", "7 giorni", 7], ["month", "30 giorni", 30], ["year", "12 mesi", 365]],
  dayName(d) { const t = U.today(); return d === t ? "Oggi" : d === U.addDays(t, -1) ? "Ieri" : `${U.DOW_NAMES[U.dow(d) % 7]} ${U.fmtShort(d)}`; },

  // Diario: sessioni raggruppate per giorno, con nota e modifica
  diaryHTML(list, empty) {
    if (!list.length) return `<p class="muted small">${empty}</p>`;
    const shown = list.slice(0, this.diaryN), days = [];
    for (const s of shown) { const d = U.dateOf(s.started_at); if (!days.length || days[days.length - 1].d !== d) days.push({ d, items: [] }); days[days.length - 1].items.push(s); }
    return `${days.map(({ d, items }) => `<div class="diary-day"><h3><span>${U.esc(this.dayName(d))}</span><small>${U.fmtMin(U.sum(items.filter((s) => s.completed).map((s) => s.duration_min)))}</small></h3>
      <ul class="study-diary">${items.map((s) => { const name = this.linkName(s); return `<li class="${s.completed ? "" : "off"}">
        <span class="diary-ico">${Icon.svg(s.completed ? "check" : "x", 14)}</span>
        <span class="study-t"><b>${U.fmtTime(s.started_at)} · ${U.fmtMin(s.duration_min)}${name ? ` · ${U.esc(name)}` : ""}</b>${s.label || !s.completed ? `<small>${s.label ? U.esc(s.label) : ""}${s.label && !s.completed ? " · " : ""}${s.completed ? "" : "interrotta"}</small>` : ""}</span>
        <button class="icon-btn sm hit" data-act="study-log-edit" data-id="${U.esc(s.id)}" aria-label="Modifica la sessione delle ${U.fmtTime(s.started_at)}">${Icon.svg("edit", 16)}</button></li>`; }).join("")}</ul></div>`).join("")}
      ${list.length > shown.length ? `<button class="btn ghost sm" data-act="study-more">Mostra altre (${list.length - shown.length})</button>` : ""}`;
  },

  // Andamento del periodo: colonne per giorno (7/30) o per mese (12 mesi)
  trendHTML(n, filter = null) {
    const today = U.today(), by = Calc.studyByDay(filter);
    let data, aria;
    if (n > 31) {
      const first = U.addMonths(today.slice(0, 8) + "01", -11);
      data = [];
      for (let i = 0; i < 12; i++) {
        const start = U.addMonths(first, i), end = U.addDays(U.addMonths(start, 1), -1);
        const min = U.sum(Object.keys(by).filter((d) => d >= start && d <= end).map((d) => by[d]));
        data.push({ label: U.MONTHS[U.parse(start).getMonth()], v: Math.round(min / 6) / 10, tip: `${U.MONTHS_LONG[U.parse(start).getMonth()]}: ${U.fmtMin(min)}`, color: i === 11 ? "var(--orange-500)" : null });
      }
      aria = `Ore di studio per mese: ${data.map((x) => `${x.label} ${U.num(x.v)}`).join(", ")}`;
      return Charts.cols({ data, h: 130, unit: " h", aria });
    }
    data = U.range(U.addDays(today, -(n - 1)), today).map((d) => ({ label: n === 7 ? U.DOW_SHORT[U.dow(d) - 1] : String(U.parse(d).getDate()), v: by[d] || 0, tip: `${U.fmtShort(d)}: ${U.fmtMin(by[d] || 0)}`, color: d === today ? "var(--orange-500)" : null }));
    aria = `Minuti di studio al giorno: ${data.map((x) => `${x.label} ${Math.round(x.v)}`).join(", ")}`;
    return Charts.cols({ data, h: 130, labelEvery: n === 7 ? 1 : 5, aria });
  },

  historyHTML() {
    const today = U.today(), n = (this.PERIODS.find((p) => p[0] === this.period) || this.PERIODS[0])[2];
    const from = U.addDays(today, -(n - 1)), st = Calc.studyStats(from, today);
    const sessions = Store.d.focus_sessions.filter((s) => U.dateOf(s.started_at) >= from && U.dateOf(s.started_at) <= today);
    // Per materia: esame, obiettivo o abitudine a cui hai dedicato il tempo
    const groups = new Map();
    for (const s of sessions.filter((x) => x.completed)) {
      const k = this.linkOf(s), g = groups.get(k) || { name: this.linkName(s) || "Senza collegamento", min: 0, n: 0 };
      g.min += Number(s.duration_min) || 0; g.n++; groups.set(k, g);
    }
    const rows = [...groups.values()].sort((a, b) => b.min - a.min), max = rows.length ? rows[0].min : 0;
    // Mappa delle ultime 15 settimane: casella piena = obiettivo giornaliero raggiunto
    const by = Calc.studyByDay(), daily = Math.max(5, (Store.cfg().focusWeeklyMin || 0) / 7) || 60, cells = {};
    U.range(U.addDays(today, -15 * 7), today).forEach((d) => { cells[d] = (by[d] || 0) / daily; });
    const list = [...sessions].sort((a, b) => b.started_at.localeCompare(a.started_at));
    return `<section class="card study-hist">
        <div class="block-head"><h2 class="h3">Il tuo studio</h2></div>
        <div class="seg study-periods">${this.PERIODS.map(([k, l]) => `<button class="${this.period === k ? "on" : ""}" data-act="study-period" data-id="${k}" aria-pressed="${this.period === k}">${l}</button>`).join("")}</div>
        <div class="study-stats">
          <div><b>${U.fmtMin(st.total)}</b><span>in totale</span></div>
          <div><b>${st.activeDays}<small>/${st.days}</small></b><span>giorni di studio</span></div>
          <div><b>${U.fmtMin(st.avg)}</b><span>media nei giorni studiati</span></div>
          <div><b>${st.streak}</b><span>${st.streak === 1 ? "giorno" : "giorni"} di fila${st.best > st.streak ? ` · record ${st.best}` : st.best && st.best === st.streak ? " · record!" : ""}</span></div>
        </div>
        ${this.trendHTML(n)}
      </section>
      <section class="card">
        <div class="block-head"><h2 class="h3">Per materia</h2><span class="muted small">${this.PERIODS.find((p) => p[0] === this.period)[1]}</span></div>
        ${rows.length ? `<ul class="study-subj">${rows.map((r) => `<li><span class="study-t"><b>${U.esc(r.name)}</b><small>${U.fmtMin(r.min)} · ${r.n} ${r.n === 1 ? "sessione" : "sessioni"} · ${Math.round((r.min / st.total) * 100) || 0}%</small></span>${Charts.bar({ value: max ? (r.min / max) * 100 : 0, color: "var(--blue-500)", h: 6 })}</li>`).join("")}</ul>`
          : `<p class="muted small">Ancora nessuna sessione in questo periodo.</p>`}
      </section>
      <section class="card">
        <div class="block-head"><h2 class="h3">Costanza</h2><span class="muted small">ultime 15 settimane</span></div>
        ${Charts.heat({ cells, weeks: 15, name: "Studio" })}
        <p class="muted small study-cap">Ogni casella è un giorno: è piena quando arrivi a ${U.fmtMin(daily)}, cioè l'obiettivo della settimana diviso per sette.</p>
      </section>
      <section class="card">
        <div class="block-head"><h2 class="h3">Diario</h2><button class="btn ghost sm" data-act="study-log">${Icon.svg("plus", 14)} Registra</button></div>
        ${this.diaryHTML(list, "Nessuna sessione in questo periodo. Usa il timer, oppure registra a mano il tempo che hai già studiato.")}
      </section>`;
  },

  // Registra a mano (o modifica) una sessione: data, ora, durata, a cosa era dedicata, nota
  openSession(id = null, preset = "") {
    const s = id ? Store.d.focus_sessions.find((x) => x.id === id) : null;
    if (id && !s) return;
    const back = new Date(Date.now() - 60 * 60000);
    const date = s ? U.dateOf(s.started_at) : U.today(), time = s ? U.fmtTime(s.started_at) : `${U.pad(back.getHours())}:${U.pad(back.getMinutes())}`;
    Sheet.open({
      title: s ? "Modifica la sessione" : "Registra lo studio",
      body: `<form class="form" id="study-log-form">
        ${s ? "" : `<p class="muted small">Per il tempo studiato senza timer: in biblioteca, a lezione, sui libri.</p>`}
        <div class="row2"><label>Giorno<input type="date" name="date" value="${date}" max="${U.today()}" required></label>
        <label>Ora di inizio<input type="time" name="time" value="${time}" required></label></div>
        <label>Minuti<input type="number" name="min" min="1" max="720" step="1" value="${s ? Number(s.duration_min) : 60}" inputmode="numeric" required></label>
        <label>Dedicata a<select name="link">${this.linkOptions(s ? this.linkOf(s) : preset)}</select></label>
        <label>Cosa hai studiato<textarea name="note" rows="2" maxlength="300" placeholder="Es. capitolo 4, esercizi sulle derivate">${U.esc((s && s.label) || "")}</textarea></label>
        ${s ? `<label class="check"><input type="checkbox" name="completed" ${s.completed ? "checked" : ""}><span><b>Completata</b><small>Solo le sessioni completate contano nelle ore studiate.</small></span></label>` : ""}
        <button class="btn primary wide" type="submit">${s ? "Salva" : "Registra"}</button>
        ${s ? `<button class="btn ghost danger wide" type="button" data-act="study-log-del" data-id="${U.esc(s.id)}">Elimina la sessione</button>` : ""}
      </form>`,
      onMount: (root) => {
        const form = root.querySelector("form");
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          const f = new FormData(form), min = Math.round(Number(f.get("min")) || 0), d = String(f.get("date") || "");
          if (!d || min < 1) return U.toast("Indica giorno e minuti");
          if (d > U.today()) return U.toast("Non puoi registrare studio nel futuro");
          const started = new Date(`${d}T${f.get("time") || "12:00"}`);
          if (isNaN(started)) return U.toast("Ora non valida");
          const row = { started_at: started.toISOString(), duration_min: min, label: String(f.get("note") || "").trim() || null, ...this.linkFields(f.get("link")) };
          if (s) Store.update("focus_sessions", s.id, { ...row, completed: f.get("completed") === "on" });
          else {
            Store.insert("focus_sessions", { ...row, completed: true });
            const habit = row.habit_id && Store.d.habits.find((h) => h.id === row.habit_id);
            if (habit && habit.kind === "qty" && (habit.unit || "").toLowerCase().startsWith("min")) Store.setLog(habit.id, d, Calc.value(habit, d) + min);
          }
          Sheet.close();
          U.toast(s ? "Sessione aggiornata" : `${U.fmtMin(min)} registrati`);
        });
      }
    });
  },

  resultHTML() {
    const r = this.result;
    if (r.ok) {
      const s = r.id && Store.d.focus_sessions.find((x) => x.id === r.id);
      const ls = r.lesson && Store.d.milestones.find((x) => x.id === r.lesson);
      const lessonBtn = !ls ? "" : !ls.done ? `<button class="btn primary sm study-lesson-done" data-act="lesson-seen" data-id="${U.esc(ls.id)}">${Icon.svg("check", 14)} Segna seguita: ${U.esc(this.lessonName(ls))}</button>`
        : !ls.reviewed ? `<button class="btn primary sm study-lesson-done" data-act="lesson-rev" data-id="${U.esc(ls.id)}">${Icon.svg("repeat", 14)} Segna ripassata: ${U.esc(this.lessonName(ls))}</button>` : "";
      return `<div class="result ok"><b>Sessione completata</b><span>${U.fmtMin(r.minutes)} di concentrazione registrati.</span>${lessonBtn}
        ${s ? (s.label ? `<span class="study-note-saved">${Icon.svg("check", 14)} «${U.esc(s.label)}»</span>`
          : `<form class="study-note-form" data-act-submit="focus-note" data-id="${U.esc(s.id)}"><input name="note" maxlength="300" autocomplete="off" placeholder="Cosa hai studiato? (facoltativo)" aria-label="Cosa hai studiato in questa sessione"><button class="btn ghost sm" type="submit">Salva</button></form>`) : ""}</div>`;
    }
    return `<div class="result bad"><b>Sessione interrotta</b><span>${r.reason === "left" ? "Sei uscito dall'app per più di 10 secondi." : "Hai interrotto il timer."} La sessione resta nello storico come non completata.</span></div>`;
  },

  render(el) {
    const examId = (location.hash.match(/^#\/focus\/([\w-]+)/) || [])[1];
    const exam = examId && Store.d.milestones.find((x) => x.id === examId && x.is_exam);
    if (exam) return this.examPage(el, exam);
    const today = U.today();
    const cfg = Store.cfg();
    const weekMin = Calc.focusMinutes(U.mondayOf(today), today);
    const todayMin = Calc.focusMinutes(today, today);
    const doneToday = Store.d.focus_sessions.filter((s) => s.completed && U.dateOf(s.started_at) === today).length;
    const running = !!this.run;
    const p = running ? U.clamp(this.elapsedSec() / (this.run.durationMin * 60), 0, 1) : 0;
    const remaining = running ? this.run.durationMin * 60 - this.elapsedSec() : this.minutes * 60;
    const rs = Math.ceil(remaining);
    const goalPct = cfg.focusWeeklyMin ? Math.round((weekMin / cfg.focusWeeklyMin) * 100) : 0;
    const runLink = running ? this.linkName({ goal_id: (this.run.link || "").startsWith("g:") ? this.run.link.slice(2) : null,
      milestone_id: (this.run.link || "").startsWith("m:") ? this.run.link.slice(2) : null,
      habit_id: (this.run.link || "").startsWith("h:") ? this.run.link.slice(2) : null }) : "";

    el.innerHTML = `
      <div class="page-head">
        <div><p class="eyebrow">Studio</p><h1 class="title">Verso gli <em>esami</em></h1></div>
        <div class="btn-row nowrap">
          <button class="btn ghost" data-act="study-log">${Icon.svg("edit", 16)}<span>Registra</span></button>
          <button class="btn ghost" data-act="exam-new">${Icon.svg("plus", 16)}<span>Nuovo esame</span></button>
        </div>
      </div>
      ${running ? "" : `<section class="card study-timer" aria-label="Timer">
        ${this.result ? this.resultHTML() : ""}
        <div class="study-timer-row">
          <div id="f-time" class="study-timer-time" role="timer" aria-live="off">${U.pad(this.minutes)}:00</div>
          <div class="dur" role="group" aria-label="Durata">
            ${[15, 25, 45, 60].map((m) => `<button class="pill ${this.minutes === m ? "on" : ""}" data-act="focus-min" data-id="${m}" aria-pressed="${this.minutes === m}" aria-label="${m} minuti">${m}</button>`).join("")}
            <span class="dur-step"><button class="round plus sm hit" data-act="focus-step" data-id="-5" aria-label="Meno 5 minuti">${Icon.svg("minus", 14)}</button>
            <button class="round plus sm hit" data-act="focus-step" data-id="5" aria-label="Più 5 minuti">${Icon.svg("plus", 14)}</button></span>
          </div>
        </div>
        <div class="study-timer-row">
          <label class="link-sel">Dedica questa sessione a<select data-act-change="focus-link">${this.linkOptions()}</select></label>
          <button class="btn primary" data-act="focus-start">${Icon.svg("play", 18)} Avvia</button>
        </div>
      </section>${this.boardHTML(false)}`}
      <div class="focus-layout ${running ? "" : "idle"}">
        ${running ? `        <section class="card timer-card ${running ? "running" : ""}" aria-label="Timer">
          <div class="timer">
            <svg viewBox="0 0 100 100" class="timer-ring" aria-hidden="true">
              <circle cx="50" cy="50" r="46" fill="none" style="stroke:var(--line)" stroke-width="3"/>
              <circle id="f-arc" cx="50" cy="50" r="46" fill="none" style="stroke:var(--orange-500)" stroke-width="3" stroke-linecap="round" transform="rotate(-90 50 50)"
                stroke-dasharray="${(2 * Math.PI * 46 * p).toFixed(1)} 999" opacity="${p > 0 ? 1 : 0}"/>
            </svg>
            <div class="timer-in">
              <div id="f-time" class="timer-time" role="timer" aria-live="off">${U.pad(Math.floor(rs / 60))}:${U.pad(rs % 60)}</div>
              <p class="muted small center">${running ? `${this.run.durationMin} min${runLink ? ` · ${U.esc(runLink)}` : ""}` : `${this.minutes} min`}</p>
            </div>
          </div>

            <p class="timer-note">${this.strict()
              ? "Se cambi app hai 10 secondi per tornare, altrimenti la sessione viene interrotta. Per bloccare lo schermo tocca prima il pulsante qui sotto: il timer va avanti."
              : "Puoi cambiare app o bloccare lo schermo: il timer va avanti comunque."}</p>
            <div class="btn-row center-row">
              ${this.strict() ? `<button class="btn primary" data-act="focus-lock">${Icon.svg("lock", 16)} Blocco lo schermo</button>` : ""}
              <button class="btn ghost" data-act="focus-giveup">Interrompi la sessione</button>
            </div>
        </section>` : ""}
        <div class="focus-side">
          <section class="card stats-mini">
            <div><b>${U.fmtMin(todayMin)}</b><span>oggi</span></div>
            <div><b>${doneToday}</b><span>${doneToday === 1 ? "sessione completata" : "sessioni completate"}</span></div>
            <div><b>${U.fmtMin(weekMin)}</b><span>questa settimana</span></div>
          </section>
          <section class="card">
            <div class="block-head"><h2 class="h3">Obiettivo della settimana</h2><span class="muted small">${goalPct}%</span></div>
            ${Charts.bar({ value: goalPct, color: "var(--blue-500)", h: 8 })}
            <p class="muted small focus-goal-note">${U.fmtMin(weekMin)} su ${U.fmtMin(cfg.focusWeeklyMin)} · si cambia in <button class="link" data-act="go" data-id="settings">Impostazioni</button></p>
          </section>
          ${this.historyHTML()}
        </div>
      </div>
      ${running ? this.boardHTML(true) : ""}
      ${this.lockOverlay && running ? `<div class="lock-overlay" role="dialog" aria-label="Blocco schermo">
        <div class="lock-card">${Icon.svg("lock", 34)}
          <h2>Blocca pure lo schermo</h2>
          <p>Premi il tasto laterale ora. Il timer va avanti e la sessione non viene interrotta. Hai 60 secondi.</p>
          <button class="btn ghost wide" data-act="focus-lock-cancel">Annulla</button>
        </div></div>` : ""}`;
  }
};

Actions["focus-start"] = () => Focus.start();
Actions["exam-new"] = () => Focus.newExam();
Actions["study-open"] = (el) => { Focus.tab = "over"; location.hash = `#/focus/${el.dataset.id}`; };
Actions["study-tab"] = (el) => { Focus.tab = el.dataset.id; App.render(); };
Actions["study-fav"] = (el) => { const m = Store.d.milestones.find((x) => x.id === el.dataset.id); if (m) Store.update("milestones", m.id, { exam_fav: !m.exam_fav }); };
Actions["study-start"] = (el) => {
  if (Focus.run) return;
  Focus.link = "m:" + el.dataset.id;
  if (el.dataset.min) Focus.minutes = Number(el.dataset.min);
  Focus.start();
  App.go("focus");
  window.scrollTo(0, 0);
};
Actions["study-slot-add"] = (form) => {
  const m = Store.d.milestones.find((x) => x.id === form.dataset.id), f = new FormData(form);
  if (!m) return;
  const slot = { id: Math.random().toString(36).slice(2, 10), dow: Number(f.get("dow")), time: f.get("time"), min: Number(f.get("min")) };
  Store.update("milestones", m.id, { exam_slots: [...(m.exam_slots || []), slot] });
};
Actions["study-slot-del"] = (el) => {
  const m = Store.d.milestones.find((x) => x.id === el.dataset.id);
  if (m) Store.update("milestones", m.id, { exam_slots: (m.exam_slots || []).filter((s) => s.id !== el.dataset.slot) });
};
Actions["study-period"] = (el) => { Focus.period = el.dataset.id; Focus.diaryN = 12; App.render(); };
Actions["study-more"] = () => { Focus.diaryN += 20; App.render(); };
Actions["study-log"] = (el) => Focus.openSession(null, el.dataset.id ? "m:" + el.dataset.id : Focus.link);
Actions["study-log-edit"] = (el) => Focus.openSession(el.dataset.id);
Actions["study-log-del"] = async (el) => {
  const s = Store.d.focus_sessions.find((x) => x.id === el.dataset.id);
  if (!s || !await UI.confirm({ title: "Eliminare la sessione?", text: `${U.fmtMin(s.duration_min)} del ${U.fmtShort(U.dateOf(s.started_at))} non conteranno più.`, confirmLabel: "Elimina", danger: true })) return;
  Store.remove("focus_sessions", s.id);
  Sheet.close();
};
Actions["focus-note"] = (form) => {
  const note = String(new FormData(form).get("note") || "").trim();
  if (note) Store.update("focus_sessions", form.dataset.id, { label: note });
};
Actions["study-open-lessons"] = (el) => { Focus.tab = "topics"; location.hash = `#/focus/${el.dataset.id}`; };
Actions["lesson-seen"] = (el) => {
  const l = Store.d.milestones.find((x) => x.id === el.dataset.id);
  if (!l) return;
  const on = !l.done;
  // togliere «seguita» toglie anche «ripassata»
  Store.update("milestones", l.id, on ? { done: true, done_at: new Date().toISOString() } : { done: false, done_at: null, reviewed: false, reviewed_at: null });
  if (on && Focus.result && Focus.result.lesson === l.id) Focus.result.lesson = null;
  Goals.syncParent(l.parent_id);
};
Actions["lesson-rev"] = (el) => {
  const l = Store.d.milestones.find((x) => x.id === el.dataset.id);
  if (!l) return;
  const on = !l.reviewed, now = new Date().toISOString();
  // ripassata implica seguita
  Store.update("milestones", l.id, on ? { reviewed: true, reviewed_at: now, ...(l.done ? {} : { done: true, done_at: now }) } : { reviewed: false, reviewed_at: null });
  if (on && Focus.result && Focus.result.lesson === l.id) Focus.result.lesson = null;
  Goals.syncParent(l.parent_id);
};
Actions["lesson-upto"] = (form) => {
  const m = Store.d.milestones.find((x) => x.id === form.dataset.id), f = new FormData(form);
  if (!m) return;
  const list = Calc.lessonsOf(m), k = list.findIndex((l) => l.id === f.get("upto")), rev = f.get("rev") === "on", now = new Date().toISOString();
  if (k < 0) return;
  let n = 0;
  list.slice(0, k + 1).forEach((l) => {
    const patch = {};
    if (!l.done) Object.assign(patch, { done: true, done_at: now });
    if (rev && !l.reviewed) Object.assign(patch, { reviewed: true, reviewed_at: now });
    if (Object.keys(patch).length) { Store.update("milestones", l.id, patch); n++; }
  });
  Goals.syncParent(m.id);
  U.toast(n ? `${n} ${n === 1 ? "lezione segnata" : "lezioni segnate"}` : "Erano già segnate");
};
Actions["lesson-study"] = (el) => {
  const l = Store.d.milestones.find((x) => x.id === el.dataset.id), m = l && Store.d.milestones.find((x) => x.id === l.parent_id);
  if (!l || !m || Focus.run) return;
  Focus.link = "m:" + m.id;
  Focus.minutes = Calc.lessonMin(m);
  Focus.lesson = l.id;
  Focus.start();
  App.go("focus");
  window.scrollTo(0, 0);
};
document.addEventListener("change", (e) => {
  const i = e.target.closest && e.target.closest("[data-study-import]");
  if (!i || !i.files || !i.files.length) return;
  Focus.importFolder([...i.files]).finally(() => { i.value = ""; });
});
Actions["focus-lock"] = () => Focus.lockNow();
Actions["focus-lock-cancel"] = () => Focus.cancelLock();
Actions["focus-giveup"] = async () => {
  if (await UI.confirm({ title: "Interrompere la sessione?", text: "Resta nello storico come non completata.", confirmLabel: "Interrompi", cancelLabel: "Continua", danger: true })) Focus.finish(false, "giveup");
};
Actions["focus-min"] = (el) => { Focus.minutes = Number(el.dataset.id); App.render(); };
Actions["focus-step"] = (el) => { Focus.minutes = U.clamp(Focus.minutes + Number(el.dataset.id), 5, 180); App.render(); };
Actions["focus-link"] = (el) => { Focus.link = el.value; };
