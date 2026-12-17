// ============================================================
// Widget della Home: studio e focus.
// Ogni widget: title, icon, sizes (formati ammessi), go (sezione che apre),
// mini() per cerchio e capsula, render(formato, opzioni) → { html }. Vedi js/home/kit.js.
// ============================================================
(() => {
  const { ic, esc, head, big, empty, hours, mmss, linkLabel, focusOk, minOf, remainingSec, startBtn, track } = HomeKit;
  Object.assign(HomeWidgets, {
    focusStats: {
      title: "Ore di focus", icon: "timer", sizes: ["c", "s", "p", "mh"], go: "focus",
      mini() {
        const today = U.today(), mon = U.mondayOf(today);
        const tMin = Calc.focusMinutes(today, today), wMin = Calc.focusMinutes(mon, today), goal = Number(Store.cfg().focusWeeklyMin) || 600;
        return { icon: "timer", title: "Ore di focus", value: hours(tMin), unit: "h", cap: `oggi · ${hours(wMin)} su ${hours(goal)} h a settimana`, p: wMin / goal };
      },
      render(sz) {
        const today = U.today(), mon = U.mondayOf(today);
        const tMin = Calc.focusMinutes(today, today), wMin = Calc.focusMinutes(mon, today);
        const goal = Number(Store.cfg().focusWeeklyMin) || 600;
        const a = U.clamp((tMin / goal) * 100, 0, 100), b = U.clamp(((wMin - tMin) / goal) * 100, 0, 100 - a);
        const bar = `<div class="d-prog" role="img" aria-label="${hours(wMin)} ore su ${hours(goal)} questa settimana">${a > 0 ? `<i style="width:${a}%"></i>` : ""}${b > 0 ? `<i class="b" style="width:${b}%"></i>` : ""}<i class="e"></i></div>`;
        if (sz === "s") return { html: head("timer", "Focus", "Oggi") + `<div class="d-wb end">${big(hours(tMin), "h")}${bar}<span class="d-cap">${hours(wMin)} su ${hours(goal)} h a settimana</span></div>` };
        return { html: head("timer", "Ore di focus", `Questa settimana ${hours(wMin)} h`) + `<div class="d-wb end"><div class="d-row">${big(hours(tMin), "h oggi")}<span class="d-cap">obiettivo ${hours(goal)} h a settimana</span></div>${bar}<div class="d-legend"><span>Oggi</span><span class="b">Resto della settimana</span></div></div>` };
      }
    },
    timer: {
      title: "Sessione di focus", icon: "timer", sizes: ["c", "s", "p", "mh"], go: "focus",
      mini(o) {
        const running = focusOk() && !!Focus.run;
        const btn = running
          ? `<button type="button" class="d-cbtn" data-act="focus-giveup" aria-label="Interrompi la sessione">${ic("stop", 14)}</button>`
          : startBtn(o, "d-cbtn", 15);
        const p = running ? Focus.elapsedSec() / (Focus.run.durationMin * 60) : null;
        return { cls: "blue", icon: "timer", title: "Sessione di focus", value: `<span data-dash-timer data-running="${running}" role="timer">${mmss(remainingSec(o))}</span>`, cap: running ? esc(linkLabel(Focus.run)) : `Pronta · ${minOf(o)} min`, p, action: btn };
      },
      render(sz, o) {
        const running = focusOk() && !!Focus.run;
        // con una durata fissata in Personalizza il pulsante dei minuti non serve
        const min = minOf(o), pick = o && o.min ? "" : `<button type="button" class="d-durbtn" data-act="dash-focus-pick" aria-label="Durata: ${min} minuti. Cambia">${min} min</button>`;
        const btns = `<div class="d-tbtns">${running
          ? `<button type="button" data-act="focus-giveup" aria-label="Interrompi la sessione">${ic("stop", 16)}</button>`
          : startBtn({ ...o, min }, "", 18) + pick}</div>`;
        const state = running ? linkLabel(Focus.run) : `Pronta · ${minOf(o)} min`;
        const time = `<span class="d-timer" data-dash-timer data-running="${running}" role="timer" aria-label="${running ? "Tempo rimanente" : "Durata"}">${mmss(remainingSec(o))}</span>`;
        if (sz === "s") return { cls: "blue", html: head("timer", "Focus", esc(state)) + `<div class="d-wb end" style="gap:10px">${time}${btns}</div>` };
        return { cls: "blue", html: head("timer", "Sessione di focus", esc(state)) + `<div class="d-wb"><div class="d-row">${time}${btns}</div></div>` };
      }
    },
    exam: {
      title: "Prossimo esame", icon: "cap", sizes: ["c", "s", "p"], go: "goals",
      // l'esame scelto in Personalizza, altrimenti il prossimo appello non ancora pronto
      pick(o) {
        const today = U.today();
        const chosen = o && o.exam ? Store.d.milestones.find((x) => x.id === o.exam && x.is_exam) : null;
        const m = chosen || Store.d.milestones.filter((x) => x.is_exam && x.exam_date && x.exam_date >= today && Calc.msPct(x) < 100).sort((a, b) => a.exam_date.localeCompare(b.exam_date))[0];
        return m ? { m, left: m.exam_date ? U.diffDays(today, m.exam_date) : null, pct: Calc.msPct(m), fixed: !!chosen } : null;
      },
      // giorni all'appello: "Oggi", "passato", o senza data
      when(x) {
        if (x.left == null) return { v: "—", u: "", cap: "Appello da fissare" };
        if (x.left < 0) return { v: -x.left, u: -x.left === 1 ? "giorno fa" : "giorni fa", cap: "Appello passato" };
        if (x.left === 0) return { v: "Oggi", u: "", cap: "È il giorno dell'appello" };
        return { v: x.left, u: x.left === 1 ? "giorno" : "giorni", cap: "" };
      },
      mini(o) {
        const x = this.pick(o);
        if (!x) return { icon: "cap", title: "Prossimo esame", value: "—", cap: "Nessun esame in programma", p: null };
        const w = this.when(x);
        return { icon: "cap", title: esc(x.m.title), value: w.v, unit: w.u, cap: esc(x.m.title), p: x.pct / 100 };
      },
      render(sz, o) {
        const x = this.pick(o);
        if (!x) return { html: head("cap", "Prossimo esame") + `<div class="d-wb">${empty("Nessun esame con una data d'appello.")}</div>` };
        const w = this.when(x);
        return { html: head("cap", "Esame", `${x.m.exam_date ? U.fmtShort(x.m.exam_date) : w.cap} · ${Math.round(x.pct)}% pronto`) + `<div class="d-wb end">${big(w.v, w.u)}<span class="d-cap">${esc(x.m.title)}</span></div>` };
      }
    },
    studyToday: {
      title: "Studio di oggi", icon: "cap", sizes: ["c", "s", "p", "mh"], go: "focus",
      data() {
        const plan = Calc.examPlan(), due = U.sum(plan.map((x) => x.due)), now = plan.find((x) => x.due > 0);
        return { plan, due, now, exams: Calc.exams().length };
      },
      val: (m) => (m < 60 ? [m, "min"] : [U.num(m / 60, 1), "h"]),
      mini() {
        const x = this.data(), [v, u] = this.val(x.due);
        if (!x.plan.length) return { icon: "cap", title: "Studio di oggi", value: x.exams, unit: x.exams === 1 ? "esame" : "esami", cap: "Scegli gli esami in Studio", p: null };
        return { icon: "cap", title: "Studio di oggi", value: x.due ? v : "Fatto", unit: x.due ? u : "", cap: x.now ? esc(x.now.m.title) : "Piano completato", p: null };
      },
      render(sz) {
        const x = this.data(), [v, u] = this.val(x.due);
        if (!x.plan.length) return { html: head("cap", "Studio di oggi") + `<div class="d-wb">${empty("Scegli gli esami in Studio e aggiungi date e ore.")}</div>` };
        return { html: head("cap", "Studio di oggi", x.now ? "" : "Piano completato") + `<div class="d-wb end">${big(x.due ? v : "Fatto", x.due ? u : "")}<span class="d-cap">${x.now ? esc(x.now.m.title) : `${x.exams} ${x.exams === 1 ? "esame" : "esami"} in programma`}</span></div>` };
      }
    },
    // ---------- Lezioni ----------
    // Prossima lezione da seguire (o da ripassare) dell'esame scelto, o del primo con la stella
    nextLesson: {
      title: "Prossima lezione", icon: "cap", sizes: ["s", "p", "mh", "mv"], go: "focus",
      pick(o) {
        const list = Calc.lessonExams(), chosen = o && o.exam ? list.find((m) => m.id === o.exam) : null;
        const m = chosen || list.find((x) => { const s = Calc.lessonStats(x); return s.next || s.nextReview; }) || list[0];
        if (!m) return null;
        const s = Calc.lessonStats(m), l = s.next || s.nextReview;
        return { m, s, l, review: !s.next && !!s.nextReview };
      },
      btns(x, wide) {
        if (!x.l) return "";
        const done = `<button type="button" class="d-btn deep sm" data-act="${x.review ? "lesson-rev" : "lesson-seen"}" data-id="${x.l.id}" aria-label="${x.review ? "Ripassata" : "Seguita"}: ${esc(Focus.lessonName(x.l))}">${ic(x.review ? "repeat" : "check", 14, 2.4)}${wide ? (x.review ? "Ripassata" : "Seguita") : ""}</button>`;
        const play = focusOk() && Focus.run ? "" : `<button type="button" class="d-btn glassy sm" data-act="lesson-study" data-id="${x.l.id}" aria-label="Studia ${esc(Focus.lessonName(x.l))} per ${x.s.min} minuti">${ic("play", 14)}${wide ? `${x.s.min} min` : ""}</button>`;
        return `<div class="d-acts">${done}${play}</div>`;
      },
      mini(o, sz) {
        const x = this.pick(o);
        if (!x) return { icon: "cap", title: "Prossima lezione", value: "—", cap: "Nessun esame con lezioni", p: null };
        if (!x.l) return { icon: "cap", title: esc(x.m.title), value: "Fatto", cap: "Tutte seguite e ripassate", p: 1 };
        return { icon: "cap", title: esc(x.m.title), value: x.l.lesson_no, unit: `/${x.s.total}`, cap: esc(x.l.title), p: x.s.seen / x.s.total,
          action: `<button type="button" class="d-cbtn" data-act="${x.review ? "lesson-rev" : "lesson-seen"}" data-id="${x.l.id}" aria-label="${x.review ? "Ripassata" : "Seguita"}: ${esc(Focus.lessonName(x.l))}">${ic(x.review ? "repeat" : "check", 15, 2.4)}</button>` };
      },
      render(sz, o) {
        const x = this.pick(o);
        if (!x) return { html: head("cap", "Prossima lezione") + `<div class="d-wb">${empty("Aggiungi le lezioni dalla cartella in Studio.", `<button type="button" class="d-btn deep sm" data-act="go" data-id="focus">Studio</button>`)}</div>` };
        if (!x.l) return { html: head("cap", "Prossima lezione", esc(x.m.title)) + `<div class="d-wb center-v">${empty("Tutte le lezioni seguite e ripassate.")}</div>` };
        const kind = x.review ? "Da ripassare" : "Da seguire";
        if (sz === "s") return { html: head("cap", kind, esc(x.m.title)) + `<div class="d-wb end">${big(x.l.lesson_no, `di ${x.s.total}`)}<span class="d-cap">${esc(x.l.title)}</span>${this.btns(x, false)}</div>` };
        const tall = sz === "mv";
        return { html: head("cap", `${kind} · ${x.l.lesson_no}/${x.s.total}`, esc(x.m.title)) + `<div class="d-wb end">${tall && x.l.lesson_module ? `<span class="d-muted">${esc(x.l.lesson_module)}</span>` : ""}<b class="d-lesson">${esc(x.l.title)}</b>${tall ? track((x.s.seen / x.s.total) * 100, `${x.s.seen} di ${x.s.total} seguite`) : ""}${this.btns(x, true)}</div>` };
      }
    },
    // Tutti gli esami con le lezioni: seguite, ripassate e giorni all'appello
    examsProgress: {
      title: "Avanzamento esami", icon: "cap", sizes: ["mh", "mv", "lh", "lv"], go: "focus",
      render(sz) {
        const list = Calc.lessonExams().filter((m) => m.exam_fav);
        const all = list.length ? list : Calc.lessonExams();
        if (!all.length) return { html: head("cap", "Avanzamento esami") + `<div class="d-wb">${empty("Aggiungi le lezioni dalla cartella in Studio.")}</div>` };
        const today = U.today();
        return { html: head("cap", "Avanzamento esami", `${all.length} ${all.length === 1 ? "esame" : "esami"}`) + `<div class="d-wb"><ul class="d-exams">${all.map((m) => {
          const s = Calc.lessonStats(m), left = m.exam_date ? U.diffDays(today, m.exam_date) : null;
          const when = left == null ? "" : left < 0 ? " · appello passato" : left === 0 ? " · appello oggi" : ` · tra ${left} gg`;
          return `<li><b class="d-exn">${esc(m.title)}</b>
            <div class="lesson-bars sm"><span><i style="width:${(s.seen / s.total) * 100}%"></i></span><span class="rev"><i style="width:${(s.reviewed / s.total) * 100}%"></i></span></div>
            <span class="d-cap tnum">${s.seen}/${s.total} seguite · ${s.reviewed} ripassate${when}</span></li>`;
        }).join("")}</ul></div>` };
      }
    },
    // Ritmo per l'appello: si può aggiungere solo se almeno un esame con lezioni ha la data (mai inventata)
    lessonPace: {
      title: "Ritmo per l'appello", icon: "target", sizes: ["c", "s", "p", "mh"], go: "focus",
      available() { return Calc.lessonExams().some((m) => Calc.lessonPace(m)); },
      unavailable: "Serve un esame con le lezioni e la data dell'appello",
      pick(o) {
        const paces = Calc.lessonExams().map((m) => Calc.lessonPace(m)).filter(Boolean).sort((a, b) => a.days - b.days);
        return (o && o.exam && paces.find((p) => p.m.id === o.exam)) || paces[0] || null;
      },
      txt(p) { return p.ok ? "In pari per oggi" : `Oggi: ${[p.seeLeftToday ? `${p.seeLeftToday} da seguire` : "", p.revLeftToday ? `${p.revLeftToday} da ripassare` : ""].filter(Boolean).join(", ")}`; },
      mini(o) {
        const p = this.pick(o);
        if (!p) return { icon: "target", title: "Ritmo per l'appello", value: "—", cap: "Aggiungi la data dell'appello", p: null };
        return { icon: "target", title: esc(p.m.title), value: p.ok ? "OK" : p.seeLeftToday + p.revLeftToday, unit: p.ok ? "" : "oggi", cap: esc(this.txt(p)), p: p.s.seen / p.s.total };
      },
      render(sz, o) {
        const p = this.pick(o);
        if (!p) return { html: head("target", "Ritmo per l'appello") + `<div class="d-wb">${empty("Aggiungi la data dell'appello nella pagina dell'esame.")}</div>` };
        const per = `${p.seePerDay} da seguire e ${p.revPerDay} da ripassare al giorno`;
        if (sz === "s") return { cls: p.ok ? "blue" : "", html: head("target", "Ritmo", `tra ${p.days} gg`) + `<div class="d-wb end">${big(p.ok ? "OK" : p.seeLeftToday + p.revLeftToday, p.ok ? "" : "oggi")}<span class="d-cap">${esc(p.m.title)}</span></div>` };
        return { cls: p.ok ? "blue" : "", html: head("target", "Ritmo per l'appello", `${esc(p.m.title)} · tra ${p.days} gg`) + `<div class="d-wb end"><b class="d-lesson">${esc(this.txt(p))}</b><span class="d-cap">${per}</span>${track((p.s.seen / p.s.total) * 100, `${p.s.seen} di ${p.s.total} seguite`)}</div>` };
      }
    },
    // Settimana di studio: ore rispetto all'obiettivo, lezioni seguite e giorni di fila
    studyWeek: {
      title: "Settimana di studio", icon: "cal", sizes: ["c", "s", "p", "mh"], go: "focus",
      data() {
        const today = U.today(), mon = U.mondayOf(today), min = Calc.focusMinutes(mon, today), goal = Number(Store.cfg().focusWeeklyMin) || 600;
        const lessons = Store.d.milestones.filter((x) => x.lesson_no != null && x.done && x.done_at && U.dateOf(x.done_at) >= mon).length;
        const rev = Store.d.milestones.filter((x) => x.lesson_no != null && x.reviewed && x.reviewed_at && U.dateOf(x.reviewed_at) >= mon).length;
        return { min, goal, lessons, rev, streak: Calc.studyStats(today, today).streak, mon, today };
      },
      mini() {
        const x = this.data();
        return { icon: "cal", title: "Settimana di studio", value: hours(x.min), unit: "h", cap: `${x.lessons} ${x.lessons === 1 ? "lezione" : "lezioni"} · ${x.streak} gg di fila`, p: x.min / x.goal };
      },
      render(sz) {
        const x = this.data(), pct = U.clamp((x.min / x.goal) * 100, 0, 100);
        if (sz === "s") return { html: head("cal", "Settimana", `${x.streak} gg di fila`) + `<div class="d-wb end">${big(hours(x.min), "h")}${track(pct)}<span class="d-cap">${x.lessons} ${x.lessons === 1 ? "lezione seguita" : "lezioni seguite"}</span></div>` };
        const days = U.range(x.mon, U.addDays(x.mon, 6)), by = Calc.studyByDay(), max = Math.max(30, ...days.map((d) => by[d] || 0));
        const cols = `<div class="d-wkcols" role="img" aria-label="Minuti di studio per giorno: ${days.map((d) => `${U.DOW_SHORT[U.dow(d) - 1]} ${Math.round(by[d] || 0)}`).join(", ")}">${days.map((d) => `<span class="${d === x.today ? "today" : ""} ${d > x.today ? "fut" : ""}"><i style="height:${((by[d] || 0) / max) * 100}%"></i><small>${U.DOW_SHORT[U.dow(d) - 1]}</small></span>`).join("")}</div>`;
        return { html: head("cal", "Settimana di studio", `${x.streak} ${x.streak === 1 ? "giorno" : "giorni"} di fila`) + `<div class="d-wb end"><div class="d-row">${big(hours(x.min), `su ${hours(x.goal)} h`)}<span class="d-cap">${x.lessons} seguite · ${x.rev} ripassate</span></div>${cols}</div>` };
      }
    },
  });
})();
