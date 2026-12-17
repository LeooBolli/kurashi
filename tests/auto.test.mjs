// Abitudini automatiche: si completano dai dati, seguono i cambiamenti, rispettano la spunta a mano.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeContext, load, get, run, STORE_STUB } from "./helpers.mjs";

let ctx, A, S, U;
const TODAY = () => U.today();
beforeEach(() => {
  ctx = makeContext();
  load(ctx, "js/config.js", "js/util.js");
  run(ctx, STORE_STUB);
  run(ctx, `Store.on = () => {};
    Store.setLog = function (h, d, v) { this.d.habit_logs = this.d.habit_logs.filter((l) => !(l.habit_id === h && l.log_date === d)); if (v) this.d.habit_logs.push({ habit_id: h, log_date: d, value: v }); this.reindex(); };
    Store.setSettings = function (p) { Object.assign(this.settings, p); };`);
  load(ctx, "js/calc.js", "js/auto.js");
  A = get(ctx, "AutoHabits"); S = get(ctx, "Store"); U = get(ctx, "U");
});
const habit = (auto, o = {}) => { const h = { id: "h", name: "H", kind: "check", target: 1, days: [1, 2, 3, 4, 5, 6, 7], start_date: "2026-01-01", archived: false, auto: { since: "2026-01-01", ...auto }, ...o }; S.d.habits.push(h); return h; };
const done = () => S.logIdx.get(`h|${TODAY()}`) || 0;

describe("abitudini automatiche", () => {
  test("lezioni: si spunta alla terza seguita oggi e si toglie se ne togli una", () => {
    habit({ src: "lessons", n: 3 });
    const now = new Date().toISOString();
    for (let i = 0; i < 2; i++) S.d.milestones.push({ id: "l" + i, lesson_no: i + 1, done: true, done_at: now });
    A.run(); assert.equal(done(), 0);
    S.d.milestones.push({ id: "l2", lesson_no: 3, done: true, done_at: now });
    A.run(); assert.equal(done(), 1);
    S.d.milestones[2].done = false;
    A.run(); assert.equal(done(), 0);
  });
  test("lettura: pagine lette oggi su tutti i libri", () => {
    habit({ src: "reading", n: 10 });
    S.d.reading_items.push({ id: "a", page_log: { [TODAY()]: 6 } }, { id: "b", page_log: { [TODAY()]: 4 } });
    A.run(); assert.equal(done(), 1);
  });
  test("una spunta messa a mano resta finché la condizione non cambia", () => {
    habit({ src: "workout", kind: "Camminata" });
    S.setLog("h", TODAY(), 1);       // spuntata a mano, nessun allenamento
    A.run(); assert.equal(done(), 1);
    S.d.workouts.push({ workout_date: TODAY(), kind: "Corsa" });   // tipo diverso: non conta
    A.run(); assert.equal(done(), 1);
  });
  test("prima del giorno di collegamento non tocca niente", () => {
    habit({ src: "weight", since: "2099-01-01" });
    S.d.weight_logs.push({ log_date: TODAY() });
    A.run(); assert.equal(done(), 0);
  });
  test("abitudine a quantità: scrive il numero vero", () => {
    habit({ src: "focus", n: 30 }, { kind: "qty", target: 60, unit: "min" });
    S.d.focus_sessions.push({ completed: true, duration_min: 45, started_at: `${TODAY()}T10:00:00` });
    A.run(); assert.equal(done(), 45);
  });
});
