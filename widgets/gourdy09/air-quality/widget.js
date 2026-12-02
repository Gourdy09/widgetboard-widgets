// Air Quality (US AQI) from Open-Meteo through ctx.http.fetch.
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

export function category(aqi) {
  if (aqi <= 50) return ["Good", "hsl(135 55% 48%)"];
  if (aqi <= 100) return ["Moderate", "hsl(50 90% 50%)"];
  if (aqi <= 150) return ["Unhealthy for sensitive groups", "hsl(28 90% 55%)"];
  if (aqi <= 200) return ["Unhealthy", "hsl(2 75% 55%)"];
  if (aqi <= 300) return ["Very unhealthy", "hsl(285 50% 55%)"];
  return ["Hazardous", "hsl(335 65% 40%)"];
}

export default {
  mount(ctx) {
    this.geo = null;
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Air quality";
    if (ctx.slots.subtitle && !ctx.slots.subtitle.textContent) ctx.slots.subtitle.textContent = ctx.settings.city;
    this.aqi = el("div", "aq-aqi", "--");
    this.label = el("div", "aq-label", "Loading\u2026");
    this.parts = el("div", "aq-parts");
    ctx.slots.main?.append(this.aqi, this.label, this.parts);
  },

  async locate(ctx) {
    const city = ctx.settings.city.trim();
    if (this.geo?.city === city) return this.geo;
    const res = await ctx.http.fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
    if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
    const hit = (await res.json())?.results?.[0];
    if (!hit) throw new Error(`No place called \u201c${city}\u201d`);
    return (this.geo = { city, lat: hit.latitude, lon: hit.longitude, label: [hit.name, hit.admin1].filter(Boolean).join(", ") });
  },

  async refresh(ctx) {
    try {
      const place = await this.locate(ctx);
      const q = new URLSearchParams({ latitude: place.lat, longitude: place.lon, current: "us_aqi,pm2_5,pm10,ozone", timezone: "auto" });
      const res = await ctx.http.fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}`);
      if (!res.ok) throw new Error(`Air quality request failed (${res.status})`);
      const cur = (await res.json())?.current;
      if (!Number.isFinite(cur?.us_aqi)) throw new Error("No air quality reading for this place");
      const [name, color] = category(cur.us_aqi);
      this.aqi.textContent = String(Math.round(cur.us_aqi));
      this.aqi.style.color = color;
      this.label.textContent = name;
      const f = (v) => (Number.isFinite(v) ? Math.round(v) : "--");
      this.parts.replaceChildren(
        ...[["PM2.5", f(cur.pm2_5), "\u00b5g/m\u00b3"], ["PM10", f(cur.pm10), "\u00b5g/m\u00b3"], ["Ozone", f(cur.ozone), "\u00b5g/m\u00b3"]].map(([n, v, u]) => {
          const d = el("div", "aq-part");
          d.append(el("div", "aq-pv", String(v)), el("div", "aq-pn", `${n} ${u}`));
          return d;
        }),
      );
      if (ctx.slots.subtitle) ctx.slots.subtitle.textContent = place.label;
      if (ctx.slots.footer) ctx.slots.footer.textContent = `Updated ${new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} \u00b7 Open-Meteo`;
    } catch (err) {
      if (err?.name === "AbortError") return;
      this.label.textContent = "Unavailable";
      throw err;
    }
  },

  async update(ctx) {
    this.geo = null;
    if (ctx.slots.subtitle) ctx.slots.subtitle.textContent = ctx.settings.city;
    await this.refresh(ctx);
  },
};
