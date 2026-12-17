// ============================================================
// Abitudini automatiche: un'abitudine con auto = { src, n?, kind?, since } si completa da sola
// quando i dati dell'app soddisfano la condizione (pasti mangiati, pagine lette, lezioni seguite,
// minuti di focus, allenamento, peso, umore, sonno).
// Si guarda solo al cambiamento: quando la condizione diventa vera l'abitudine si spunta, quando
// torna falsa si toglie; una spunta messa a mano resta finché la condizione non cambia.
// L'ultimo stato visto per abitudine e giorno sta nelle impostazioni (autoSeen), ultimi 14 giorni.
// Prima di «since» (il giorno in cui hai collegato l'abitudine) non si tocca niente.
// ============================================================
const AutoHabits = {
  SOURCES: [
    ["", "No, la segno io"],
    ["meals", "Tutti i pasti del giorno sono segnati mangiati"],
    ["reading", "Leggo almeno N pagine (libri)"],
    ["lessons", "Seguo almeno N lezioni"],
    ["focus", "Faccio almeno N minuti di focus"],
    ["workout", "Registro un allenamento"],
    ["weight", "Segno il peso"],
    ["mood", "Compilo l'umore"],
    ["sleep", "Segno il sonno"]
  ],
  WITH_N: { reading: [10, "pagine"], lessons: [3, "lezioni"], focus: [30, "minuti"] },
  DAYS_BACK: 7,

  of(h) { const a = h && h.auto; return a && a.src && this.SOURCES.some(([k]) => k === a.src) ? a : null; },
  n(a) { return Math.max(1, Number(a.n) || (this.WITH_N[a.src] || [1])[0]); },

  // Quantità del giorno per la fonte (pagine, lezioni, minuti, allenamenti, 0/1)
  amount(a, d) {
    const s = Store.d;
    switch (a.src) {
      case "meals": return typeof Food !== "undefined" && Food.dayState(d) === true ? 1 : 0;
      case "reading": return U.sum((s.reading_items || []).map((r) => Number((r.page_log || {})[d]) || 0));
      case "lessons": return (s.milestones || []).filter((m) => m.lesson_no != null && m.done && m.done_at && U.dateOf(m.done_at) === d).length;
      case "focus": return Calc.focusMinutes(d, d);
      case "workout": return (s.workouts || []).filter((w) => w.workout_date === d && (!a.kind || String(w.kind).toLowerCase() === String(a.kind).toLowerCase())).length;
      case "weight": return (s.weight_logs || []).some((w) => w.log_date === d) ? 1 : 0;
      case "mood": return (s.mood_logs || []).some((m) => U.dateOf(m.logged_at) === d) ? 1 : 0;
      case "sleep": return (s.sleep_logs || []).some((x) => x.sleep_date === d) ? 1 : 0;
      default: return 0;
    }
  },
  met(a, d) { return this.amount(a, d) >= (this.WITH_N[a.src] ? this.n(a) : 1); },

  // Valore da scrivere nel registro: per le quantità i numeri veri (pagine, minuti…), per sì/no 1 o 0
  want(h, a, d) {
    if (h.kind === "qty" && this.WITH_N[a.src]) return Math.round(this.amount(a, d) * 100) / 100;
    return this.met(a, d) ? (h.kind === "qty" ? Number(h.target) || 1 : 1) : 0;
  },

  // Frase breve per la scheda dell'abitudine e la lista
  describe(h) {
    const a = this.of(h);
    if (!a) return "";
    const w = this.WITH_N[a.src];
    if (w) return `Si completa da sola: almeno ${this.n(a)} ${w[1]} ${a.src === "reading" ? "lette" : a.src === "lessons" ? "seguite" : "di focus"}`;
    if (a.src === "workout") return `Si completa da sola: ${a.kind ? `allenamento «${a.kind}»` : "un allenamento"} registrato`;
    return "Si completa da sola: " + { meals: "tutti i pasti mangiati", weight: "peso segnato", mood: "umore compilato", sleep: "sonno segnato" }[a.src];
  },

  _t: null, _busy: false,
  schedule() { clearTimeout(this._t); this._t = setTimeout(() => this.run(), 400); },

  run() {
    const s = Store.d;
    if (this._busy || !s.habits || !s.habit_logs || !Store.settings) return;
    this._busy = true;
    try {
      const today = U.today(), oldest = U.addDays(today, -14);
      const seen = { ...(Store.cfg().autoSeen || {}) };
      let changed = false;
      for (const h of s.habits) {
        const a = this.of(h);
        if (!a || h.archived) continue;
        for (let i = 0; i < this.DAYS_BACK; i++) {
          const d = U.addDays(today, -i);
          if (d < (a.since || today) || (h.start_date && d < h.start_date) || !Calc.isDue(h, d)) continue;   // nei giorni di riposo non si segna
          const want = this.want(h, a, d), key = `${h.id}|${d}`, prev = seen[key];
          const cur = Store.logIdx.get(key) || 0;
          // la prima volta solo in aggiunta (non tolgo spunte messe a mano prima); poi segue i cambiamenti
          if (cur !== want && (prev === undefined ? want > 0 : want !== prev)) Store.setLog(h.id, d, want);
          if (prev !== want) { seen[key] = want; changed = true; }
        }
      }
      for (const k of Object.keys(seen)) if (k.slice(-10) < oldest) { delete seen[k]; changed = true; }
      if (changed) Store.setSettings({ autoSeen: seen });
    } catch (e) { console.error(e); }
    this._busy = false;
  }
};

// Dopo ogni modifica ai dati (anche da un altro dispositivo) ricontrollo le abitudini collegate
Store.on(() => AutoHabits.schedule());
