// ============================================================
// Widget della Home: lettura e riscoperte.
// Ogni widget: title, icon, sizes (formati ammessi), go (sezione che apre),
// mini() per cerchio e capsula, render(formato, opzioni) → { html }. Vedi js/home/kit.js.
// ============================================================
(() => {
  const { ic, esc, head, big, empty, cta, track } = HomeKit;
  Object.assign(HomeWidgets, {
    reading: {
      title: "Lettura", icon: "book", sizes: ["c", "p", "mh", "mv"], go: "reading",
      // il libro scelto in Personalizza (finché è in corso), altrimenti l'ultimo aggiornato
      pick(o) {
        const books = Store.d.reading_items.filter((x) => x.kind === "book" && x.status === "reading")
          .sort((a, b) => (b.updated_at || b.created_at || "").localeCompare(a.updated_at || a.created_at || ""));
        const chosen = o && o.book ? books.find((b) => b.id === o.book) : null;
        return { r: chosen || books[0] || null, books, fixed: !!chosen };
      },
      // +10 pagine direttamente dal widget
      plus(r, wide) {
        const lbl = `Aggiungi 10 pagine a ${esc(r.title)}`;
        return wide ? `<button type="button" class="d-btn deep sm" data-act="book-plus" data-id="${r.id}" data-n="10" aria-label="${lbl}">${ic("plus", 14, 2.4)}10 pag.</button>`
          : `<button type="button" class="d-cbtn" data-act="book-plus" data-id="${r.id}" data-n="10" aria-label="${lbl}">${ic("plus", 15, 2.4)}</button>`;
      },
      // sz: "c" cerchio (sotto il numero c'è solo cap) o "p" capsula (titolo + cap)
      mini(o, sz) {
        const { r } = this.pick(o);
        if (!r) return { icon: "book", title: "Sto leggendo", value: "—", cap: "Nessun libro in corso", p: null };
        const p = r.pages ? U.clamp((r.current_page || 0) / r.pages, 0, 1) : null;
        return { icon: "book", title: esc(r.title), value: p == null ? r.current_page || 0 : Math.round(p * 100), unit: p == null ? "pag." : "%", cap: sz === "p" ? esc(r.pages ? `Pagina ${r.current_page || 0} di ${r.pages}` : r.author || "") : esc(r.title), p, action: this.plus(r) };
      },
      render(sz, o) {
        const { r, books, fixed } = this.pick(o);
        if (!r) return { html: head("book", "Sto leggendo", "Nessun libro in corso") + `<div class="d-wb">${empty("Aggiungi il libro che stai leggendo e segna le pagine.", cta("Libro", "book-add"))}</div>` };
        const p = r.pages ? U.clamp(Math.round(((r.current_page || 0) / r.pages) * 100), 0, 100) : null;
        const url = r.cover ? Reading.coverSrc(r.cover) : "";
        const cover = url ? `<div class="d-cover img"><img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span>${esc(r.title)}</span></div>` : `<div class="d-cover"><span>${esc(r.title)}</span></div>`;
        const sub = p == null ? esc(r.author || "") : `${p}%${!fixed && books.length > 1 ? ` · altri ${books.length - 1} in corso` : ""}`;
        return { html: head("book", "Sto leggendo", sub, this.plus(r, sz !== "mv")) + `<div class="d-wb"><div class="d-book ${sz === "mv" ? "col" : ""}">${cover}<div class="d-info"><b>${esc(r.title)}</b><span class="d-muted">${esc(r.author || "Autore sconosciuto")}</span>${p != null ? `${track(p)}<span class="d-cap tnum">Pagina ${r.current_page || 0} di ${r.pages}</span>` : `<span class="d-cap">Pagine totali da aggiungere</span>`}</div></div></div>` };
      }
    },
    // Tutti i libri in corso in un solo widget: copertina, avanzamento e +10 pagine per ognuno.
    // In Personalizza si possono aggiungere anche quelli da leggere.
    books: {
      title: "I miei libri", icon: "book", sizes: ["mh", "mv", "lh", "lv"], go: "reading",
      list(o) {
        const all = o && o.which === "all";
        const when = (x) => x.updated_at || x.created_at || "";
        return Store.d.reading_items.filter((x) => x.kind === "book" && (x.status === "reading" || (all && x.status === "todo")))
          .sort((a, b) => (a.status === "reading" ? 0 : 1) - (b.status === "reading" ? 0 : 1) || when(b).localeCompare(when(a)));
      },
      row(r) {
        const p = r.pages ? U.clamp(Math.round(((r.current_page || 0) / r.pages) * 100), 0, 100) : null;
        const url = r.cover ? Reading.coverSrc(r.cover) : "";
        const cover = url ? `<div class="d-cover img"><img src="${esc(url)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span>${esc(r.title)}</span></div>` : `<div class="d-cover"><span>${esc(r.title)}</span></div>`;
        const info = p != null ? `${track(p, `${esc(r.title)}: ${p}%`)}<span class="d-cap tnum">${p}% · pag. ${r.current_page || 0} di ${r.pages}</span>`
          : `<span class="d-cap">${r.status === "todo" ? "Da leggere" : `Pag. ${r.current_page || 0} · pagine totali da aggiungere`}</span>`;
        return `<li class="d-bk">${cover}<div class="d-info"><b>${esc(r.title)}</b>${info}</div>
          <button type="button" class="d-btn deep sm" data-act="book-plus" data-id="${r.id}" data-n="10" aria-label="Aggiungi 10 pagine a ${esc(r.title)}">+10</button></li>`;
      },
      render(sz, o) {
        const l = this.list(o), reading = l.filter((x) => x.status === "reading").length;
        if (!l.length) return { html: head("book", "I miei libri", "Nessun libro in corso") + `<div class="d-wb">${empty("Aggiungi i libri che stai leggendo: qui segni le pagine di tutti.", cta("Libro", "book-add"))}</div>` };
        const sub = `${reading} in corso${l.length > reading ? ` · ${l.length - reading} da leggere` : ""}`;
        return { html: head("book", "I miei libri", sub) + `<div class="d-wb"><ul class="d-books">${l.map((r) => this.row(r)).join("")}</ul></div>` };
      }
    },
    recall: {
      title: "Da ricordare", icon: "quote", sizes: ["mh", "lh"], go: "recall",
      render(sz) {
        if (typeof Recall === "undefined" || !Recall.all().length) return { html: head("quote", "Da ricordare", "Nessuna evidenziazione") + `<div class="d-wb">${empty("Sincronizza il second brain per ritrovare qui le tue sottolineature.", `<button type="button" class="d-btn deep sm" data-act="go" data-id="recall">Riscoperte</button>`)}</div>` };
        const r = Recall.daily();
        const items = r.ids.map((id) => Recall.find(id)).filter(Boolean);
        const next = items.find((h) => !r.done.includes(h.id));
        if (!next) return { html: head("quote", "Da ricordare", items.length ? `${items.length} su ${items.length} di oggi` : "Niente per oggi") + `<div class="d-wb center-v">${empty(items.length ? "Riscoperte di oggi completate: a domani." : "Nessuna evidenziazione adatta per oggi.")}</div>` };
        const done = items.length - items.filter((h) => !r.done.includes(h.id)).length;
        const src = [next.source_title, Recall.cite(next)].filter(Boolean).join(" · ");
        const long = next.text.length > (sz === "lh" ? 260 : 150);
        return { html: head("quote", "Da ricordare", esc(src)) + `<div class="d-wb center-v" style="gap:14px"><p class="d-quote ${long ? "clamp" : ""}">«${esc(next.text)}»</p>${sz === "lh" ? `<div class="d-acts"><button class="d-btn deep" type="button" data-act="quote-review" data-id="${next.id}">${ic("check", 15, 2.4)}Ricordo</button><span class="d-cap">${done}/${items.length} di oggi</span></div>` : ""}</div>` };
      }
    },
    toRead: {
      title: "Da leggere", icon: "link", sizes: ["c", "s", "p"], go: "reading",
      list() { return Store.d.reading_items.filter((r) => r.kind !== "book" && r.status !== "done").sort((a, b) => (b.created_at || "").localeCompare(a.created_at || "")); },
      mini() {
        const l = this.list();
        return { icon: "link", title: "Da leggere", value: l.length, unit: "link", cap: l[0] ? esc(l[0].title || l[0].url || "") : "Lista vuota", p: null, action: `<button type="button" class="d-cbtn" data-act="read-add" aria-label="Aggiungi da leggere">${ic("plus", 15, 2.4)}</button>` };
      },
      render() {
        const l = this.list();
        return { html: head("link", "Da leggere", l.length ? "Il più recente" : "") + `<div class="d-wb end">${big(l.length, "link")}<span class="d-cap d-clamp">${l[0] ? esc(l[0].title || l[0].url || "") : "Niente in coda"}</span></div>` };
      }
    },
  });
})();
