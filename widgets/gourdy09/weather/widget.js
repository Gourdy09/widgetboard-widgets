// Local Weather, from Open-Meteo through ctx.http.fetch (the host makes the requests; this widget may only
// reach the two hosts in manifest.json).
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

// WMO weather interpretation codes -> [label, day icon, night icon]
export function describe(code, isDay = true) {
  const t = (label, day, night = day) => [label, isDay ? day : night];
  if (code === 0) return t("Clear", "\u2600\ufe0f", "\ud83c\udf19");
  if (code === 1) return t("Mostly clear", "\ud83c\udf24\ufe0f", "\ud83c\udf19");
  if (code === 2) return t("Partly cloudy", "\u26c5", "\u2601\ufe0f");
  if (code === 3) return t("Overcast", "\u2601\ufe0f");
  if (code === 45 || code === 48) return t("Fog", "\ud83c\udf2b\ufe0f");
  if (code >= 51 && code <= 57) return t("Drizzle", "\ud83c\udf26\ufe0f", "\ud83c\udf27\ufe0f");
  if (code >= 61 && code <= 67) return t("Rain", "\ud83c\udf27\ufe0f");
  if (code >= 71 && code <= 77) return t("Snow", "\ud83c\udf28\ufe0f");
  if (code >= 80 && code <= 82) return t("Showers", "\ud83c\udf26\ufe0f", "\ud83c\udf27\ufe0f");
  if (code === 85 || code === 86) return t("Snow showers", "\ud83c\udf28\ufe0f");
  if (code >= 95) return t("Thunderstorm", "\u26c8\ufe0f");
  return t("Unknown", "\u2754");
}

// "2026-12-02" -> Date at local midnight (new Date("2026-12-02") would be UTC and can show the wrong weekday).
const localDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };

export default {
  mount(ctx) {
    this.geo = null;
    const main = ctx.slots.main;
    this.now = el("div", "wx-now");
    this.icon = el("div", "wx-icon", "\u2026");
    const temps = el("div", "wx-temps");
    this.temp = el("div", "wx-temp", "--");
    this.cond = el("div", "wx-cond");
    this.range = el("div", "wx-range");
    temps.append(this.temp, this.cond, this.range);
    this.now.append(this.icon, temps);
    this.alert = el("div", "wx-alert");
    this.alert.hidden = true;
    this.days = el("div", "wx-days");
    main?.append(this.now, this.alert, this.days);
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Weather";
    if (ctx.slots.subtitle && !ctx.slots.subtitle.textContent) ctx.slots.subtitle.textContent = ctx.settings.city;
  },

  async locate(ctx) {
    const city = ctx.settings.city.trim();
    if (this.geo?.city === city) return this.geo;
    const res = await ctx.http.fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
    if (!res.ok) throw new Error(`Geocoding failed (${res.status})`);
    const hit = (await res.json())?.results?.[0];
    if (!hit) throw new Error(`No place called \u201c${city}\u201d`);
    const label = [hit.name, hit.admin1].filter(Boolean).join(", ");
    return (this.geo = { city, lat: hit.latitude, lon: hit.longitude, label });
  },

  async refresh(ctx) {
    const metric = ctx.settings.units === "metric";
    try {
      const place = await this.locate(ctx);
      const q = new URLSearchParams({
        latitude: place.lat, longitude: place.lon, timezone: "auto", forecast_days: 5, forecast_hours: 3,
        current: "temperature_2m,apparent_temperature,weather_code,is_day",
        daily: "weather_code,temperature_2m_max,temperature_2m_min",
        hourly: "precipitation_probability,weather_code",
        temperature_unit: metric ? "celsius" : "fahrenheit",
      });
      const res = await ctx.http.fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
      if (!res.ok) throw new Error(`Forecast failed (${res.status})`);
      const w = await res.json();
      const cur = w.current, daily = w.daily;
      if (!cur || !daily) throw new Error("Unexpected forecast response");

      const [label, icon] = describe(cur.weather_code, cur.is_day === 1);
      const deg = (v) => `${Math.round(v)}\u00b0`;
      this.icon.textContent = icon;
      this.temp.textContent = deg(cur.temperature_2m);
      this.cond.textContent = `${label} \u00b7 feels ${deg(cur.apparent_temperature)}`;
      this.range.textContent = `H ${deg(daily.temperature_2m_max[0])}  L ${deg(daily.temperature_2m_min[0])}`;

      // Rain or snow likely within the next couple of hours?
      const probs = (w.hourly?.precipitation_probability ?? []).slice(0, 3);
      const codes = (w.hourly?.weather_code ?? []).slice(0, 3);
      const wet = Math.max(0, ...probs) >= 60;
      this.alert.hidden = !wet;
      if (wet) this.alert.textContent = codes.some((c) => c >= 71 && c <= 77) ? "\u2744\ufe0f Snow likely within 2 hours" : "\u2614 Rain likely within 2 hours";

      this.days.replaceChildren(...daily.time.map((iso, i) => {
        const d = el("div", "wx-day");
        d.append(el("div", "wx-dname", i === 0 ? "Today" : localDate(iso).toLocaleDateString(undefined, { weekday: "short" })),
          el("div", "wx-dicon", describe(daily.weather_code[i])[1]),
          el("div", "wx-dtemp", `${deg(daily.temperature_2m_max[i])} / ${deg(daily.temperature_2m_min[i])}`));
        return d;
      }));
      if (ctx.slots.subtitle) ctx.slots.subtitle.textContent = place.label;
      if (ctx.slots.footer) ctx.slots.footer.textContent = `Updated ${new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} \u00b7 Open-Meteo`;
    } catch (err) {
      if (err?.name === "AbortError") return;
      this.cond.textContent = "Weather unavailable";
      throw err; // the host keeps the last content, logs it and retries with backoff
    }
  },

  // City or units changed: look up again right away.
  async update(ctx) {
    this.geo = null;
    if (ctx.slots.subtitle) ctx.slots.subtitle.textContent = ctx.settings.city;
    await this.refresh(ctx);
  },
};
