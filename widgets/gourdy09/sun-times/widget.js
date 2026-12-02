// Sunrise & Sunset from the standard "sunrise equation". Accurate to about a minute at normal latitudes.
// No network.
const RAD = Math.PI / 180;
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

// Returns { rise, noon, set } as Dates, or { polar: "day" | "night" } when the sun never sets or rises.
export function sunTimes(year, month, day, lat, lon) {
  const jNoonUtc = Date.UTC(year, month, day, 12) / 86400000 + 2440587.5;
  const n = Math.round(jNoonUtc - 2451545.0);
  const jStar = n - lon / 360; // mean solar noon at this longitude
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const transit = 2451545.0 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec);
  const toDate = (j) => new Date((j - 2440587.5) * 86400000);
  if (cosH > 1) return { polar: "night", noon: toDate(transit) };
  if (cosH < -1) return { polar: "day", noon: toDate(transit) };
  const H = Math.acos(cosH) / RAD;
  return { rise: toDate(transit - H / 360), noon: toDate(transit), set: toDate(transit + H / 360) };
}

function validZone(tz) {
  if (!tz || tz === "local") return undefined;
  try { new Intl.DateTimeFormat(undefined, { timeZone: tz }); return tz; } catch { return undefined; }
}

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Sun";
    this.row = el("div", "sun-row");
    this.rise = el("div", "sun-cell");
    this.set = el("div", "sun-cell");
    this.row.append(this.rise, this.set);
    this.bar = el("div", "sun-bar");
    this.fill = el("div", "sun-fill");
    this.bar.append(this.fill);
    this.length = el("div", "sun-length");
    ctx.slots.main?.append(this.row, this.bar, this.length);
    this.render(ctx);
    this.timer = ctx.setInterval(() => this.render(ctx), 30000);
  },

  update(ctx) { this.render(ctx); },

  render(ctx) {
    const { latitude, longitude, hour12 } = ctx.settings;
    const timeZone = validZone(ctx.settings.timezone);
    const now = new Date();
    const t = sunTimes(now.getFullYear(), now.getMonth(), now.getDate(), latitude, longitude);
    const fmt = (d) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12, timeZone });
    const cell = (node, label, value) => node.replaceChildren(el("div", "sun-label", label), el("div", "sun-value", value));
    if (t.polar) {
      cell(this.rise, "Sunrise", "\u2014");
      cell(this.set, "Sunset", "\u2014");
      this.length.textContent = t.polar === "day" ? "Sun stays up all day" : "Sun stays down all day";
      this.fill.style.width = t.polar === "day" ? "100%" : "0%";
      return;
    }
    cell(this.rise, "Sunrise", fmt(t.rise));
    cell(this.set, "Sunset", fmt(t.set));
    const mins = Math.round((t.set - t.rise) / 60000);
    this.length.textContent = `${Math.floor(mins / 60)}h ${mins % 60}m of daylight`;
    this.fill.style.width = `${Math.min(100, Math.max(0, ((now - t.rise) / (t.set - t.rise)) * 100))}%`;
  },
};
