// Time Progress: how much of the day / week / month / year has passed. No network.
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

export function spans(now, mondayStart) {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  const dayStart = new Date(y, m, d);
  const back = (now.getDay() - (mondayStart ? 1 : 0) + 7) % 7;
  const weekStart = new Date(y, m, d - back);
  return {
    day: [dayStart, new Date(y, m, d + 1)],
    week: [weekStart, new Date(y, m, d - back + 7)],
    month: [new Date(y, m, 1), new Date(y, m + 1, 1)],
    year: [new Date(y, 0, 1), new Date(y + 1, 0, 1)],
  };
}

const ROWS = [["day", "showDay", "Day"], ["week", "showWeek", "Week"], ["month", "showMonth", "Month"], ["year", "showYear", "Year"]];

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Progress";
    this.root = el("div", "tp");
    ctx.slots.main?.append(this.root);
    this.build(ctx);
    this.timer = ctx.setInterval(() => this.tick(ctx), 30000);
  },

  update(ctx) { this.build(ctx); },

  build(ctx) {
    this.rows = [];
    this.root.replaceChildren();
    for (const [id, setting, label] of ROWS) {
      if (!ctx.settings[setting]) continue;
      const fill = el("div", "tp-fill");
      const pct = el("span", "tp-pct");
      const row = el("div", "tp-row");
      row.append(el("span", "tp-label", label), el("div", "tp-bar"), pct);
      row.children[1].append(fill);
      this.root.append(row);
      this.rows.push({ id, fill, pct });
    }
    if (!this.rows.length) this.root.append(el("div", "tp-empty", "Turn on at least one bar"));
    this.tick(ctx);
  },

  tick(ctx) {
    const now = new Date();
    const s = spans(now, ctx.settings.weekStart === "monday");
    for (const { id, fill, pct } of this.rows) {
      const [a, b] = s[id];
      const p = Math.min(100, Math.max(0, ((now - a) / (b - a)) * 100));
      fill.style.width = `${p}%`;
      pct.textContent = `${Math.floor(p)}%`;
    }
  },
};
