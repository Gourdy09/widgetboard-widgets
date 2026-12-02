// Month Calendar. No network. Re-renders when the date changes (checked every 30 seconds).
const div = (cls, text) => Object.assign(document.createElement("div"), { className: cls, textContent: text ?? "" });
const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Calendar";
    this.root = div("cal");
    ctx.slots.main?.append(this.root);
    this.render(ctx);
    this.timer = ctx.setInterval(() => { if (key(new Date()) !== this.today) this.render(ctx); }, 30000);
  },

  update(ctx) { this.render(ctx); },

  render(ctx) {
    const monday = ctx.settings.weekStart === "monday";
    const adjacent = ctx.settings.showAdjacent;
    const now = new Date();
    this.today = key(now);
    const y = now.getFullYear(), m = now.getMonth();
    const lead = (new Date(y, m, 1).getDay() - (monday ? 1 : 0) + 7) % 7;
    const days = new Date(y, m + 1, 0).getDate();
    const rows = Math.ceil((lead + days) / 7);

    const head = div("cal-head", now.toLocaleDateString(undefined, { month: "long", year: "numeric" }));
    const grid = div("cal-grid");
    grid.style.gridTemplateRows = `auto repeat(${rows}, 1fr)`;
    for (let i = 0; i < 7; i++) {
      // 2023-01-01 was a Sunday, so day index i maps straight to a weekday.
      const d = new Date(2023, 0, 1 + ((i + (monday ? 1 : 0)) % 7));
      const wd = div("cal-wd");
      wd.append(Object.assign(document.createElement("span"), { className: "cal-wd-s", textContent: d.toLocaleDateString(undefined, { weekday: "narrow" }) }),
        Object.assign(document.createElement("span"), { className: "cal-wd-l", textContent: d.toLocaleDateString(undefined, { weekday: "short" }) }));
      grid.append(wd);
    }
    for (let i = 0; i < rows * 7; i++) {
      const d = new Date(y, m, 1 - lead + i);
      const inMonth = d.getMonth() === m;
      const cell = div("cal-day", inMonth || adjacent ? String(d.getDate()) : "");
      if (!inMonth) cell.classList.add("is-adjacent");
      if (key(d) === this.today) cell.classList.add("is-today");
      if (d.getDay() === 0 || d.getDay() === 6) cell.classList.add("is-weekend");
      grid.append(cell);
    }
    this.root.replaceChildren(head, grid);
  },
};
