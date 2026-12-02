// Countdown. No network. A date in the past counts up ("since").
const div = (cls) => Object.assign(document.createElement("div"), { className: cls });
const pad = (n) => String(n).padStart(2, "0");

// "2027-01-01" + "09:30" -> local Date, or null when either part is malformed or not a real date.
export function parseTarget(date, time) {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec((date ?? "").trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec((time ?? "").trim() || "00:00");
  if (!d || !t) return null;
  const [y, mo, da, h, mi] = [+d[1], +d[2], +d[3], +t[1], +t[2]];
  if (h > 23 || mi > 59) return null;
  const out = new Date(y, mo - 1, da, h, mi, 0, 0);
  return out.getFullYear() === y && out.getMonth() === mo - 1 && out.getDate() === da ? out : null;
}

export default {
  mount(ctx) {
    this.big = div("cd-big");
    this.unit = div("cd-unit");
    this.detail = div("cd-detail");
    ctx.slots.main?.append(this.big, this.unit, this.detail);
    this.autoTitle = false;
    this.setup(ctx);
    this.timer = ctx.setInterval(() => this.tick(), 1000);
  },

  update(ctx) { this.setup(ctx); },

  setup(ctx) {
    const { label, date, time } = ctx.settings;
    this.label = label;
    this.target = parseTarget(date, time);
    if (ctx.slots.title && (this.autoTitle || !ctx.slots.title.textContent)) {
      ctx.slots.title.textContent = label || "Countdown";
      this.autoTitle = true;
    }
    if (ctx.slots.footer && (this.autoFooter || !ctx.slots.footer.textContent)) {
      ctx.slots.footer.textContent = this.target ? this.target.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
      this.autoFooter = true;
    }
    this.tick();
  },

  tick() {
    if (!this.target) {
      this.big.textContent = "?";
      this.unit.textContent = "Enter a date as YYYY-MM-DD";
      this.detail.textContent = "";
      return;
    }
    const ms = this.target - Date.now();
    const past = ms < 0;
    const total = Math.floor(Math.abs(ms) / 1000);
    const days = Math.floor(total / 86400);
    const h = Math.floor((total % 86400) / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    const prep = past ? "since" : "until";
    if (days >= 1) {
      this.big.textContent = String(days);
      this.unit.textContent = `${days === 1 ? "day" : "days"} ${prep} ${this.label || "the date"}`;
      this.detail.textContent = `${h}h ${pad(m)}m ${pad(s)}s`;
    } else {
      this.big.textContent = `${pad(h)}:${pad(m)}:${pad(s)}`;
      this.unit.textContent = `${prep} ${this.label || "the date"}`;
      this.detail.textContent = "";
    }
  },
};
