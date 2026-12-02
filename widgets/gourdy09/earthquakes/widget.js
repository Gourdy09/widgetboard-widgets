// Earthquakes from the USGS GeoJSON summary feeds, through ctx.http.fetch.
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });
const FEEDS = new Set(["4.5_day", "4.5_week", "2.5_day", "significant_week", "significant_month"]);

export function ago(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

export const severity = (mag) => (mag >= 7 ? "is-major" : mag >= 6 ? "is-strong" : mag >= 5 ? "is-moderate" : "is-light");

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Earthquakes";
    this.list = el("div", "eq-list");
    ctx.slots.main?.append(this.list);
  },

  async refresh(ctx) {
    const feed = FEEDS.has(ctx.settings.feed) ? ctx.settings.feed : "4.5_day";
    const n = Math.min(12, Math.max(2, Math.round(ctx.settings.count) || 6));
    try {
      const res = await ctx.http.fetch(`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${feed}.geojson`);
      if (!res.ok) throw new Error(`USGS feed failed (${res.status})`);
      const json = await res.json();
      const quakes = (json?.features ?? []).map((f) => f.properties).filter((p) => p && Number.isFinite(p.time)).sort((a, b) => b.time - a.time).slice(0, n);
      this.list.style.setProperty("--n", String(Math.max(1, quakes.length)));
      if (!quakes.length) this.list.replaceChildren(el("div", "eq-empty", "No earthquakes in this feed"));
      else this.list.replaceChildren(...quakes.map((q) => {
        const row = el("div", "eq-row");
        const body = el("div", "eq-body");
        body.append(el("div", "eq-place", q.place ?? "Unknown location"), el("div", "eq-time", ago(Date.now() - q.time)));
        row.append(el("span", `eq-mag ${severity(q.mag)}`, Number.isFinite(q.mag) ? q.mag.toFixed(1) : "?"), body);
        return row;
      }));
      if (ctx.slots.footer) ctx.slots.footer.textContent = `${json?.metadata?.count ?? quakes.length} in feed \u00b7 USGS`;
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (ctx.slots.footer) ctx.slots.footer.textContent = "Unavailable";
      throw err;
    }
  },

  async update(ctx) { await this.refresh(ctx); },
};
