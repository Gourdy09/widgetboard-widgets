// Crypto Prices from CoinGecko's public "simple price" endpoint, through ctx.http.fetch.
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

export function parseCoins(text) {
  const seen = new Set();
  for (const part of String(text ?? "").split(",")) {
    const id = part.trim().toLowerCase();
    if (/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) seen.add(id);
  }
  return [...seen].slice(0, 8);
}

const pretty = (id) => id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

export function money(value, currency) {
  const digits = value >= 1 ? 2 : value >= 0.01 ? 4 : 6;
  try {
    return value.toLocaleString(undefined, { style: "currency", currency: currency.toUpperCase(), minimumFractionDigits: value >= 1 ? 2 : 0, maximumFractionDigits: currency === "jpy" && value >= 1 ? 0 : digits });
  } catch {
    return String(value);
  }
}

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Crypto";
    this.list = el("div", "cr-list");
    ctx.slots.main?.append(this.list);
  },

  async refresh(ctx) {
    const coins = parseCoins(ctx.settings.coins);
    const cur = ctx.settings.currency;
    if (!coins.length) { this.list.replaceChildren(el("div", "cr-empty", "Add at least one coin id")); return; }
    try {
      const q = new URLSearchParams({ ids: coins.join(","), vs_currencies: cur, include_24hr_change: "true" });
      const res = await ctx.http.fetch(`https://api.coingecko.com/api/v3/simple/price?${q}`);
      if (!res.ok) throw new Error(res.status === 429 ? "CoinGecko rate limit reached" : `Price request failed (${res.status})`);
      const data = await res.json();
      this.list.style.setProperty("--n", String(coins.length));
      this.list.replaceChildren(...coins.map((id) => {
        const row = el("div", "cr-row");
        const d = data?.[id];
        if (!d || !Number.isFinite(d[cur])) {
          row.append(el("span", "cr-name", pretty(id)), el("span", "cr-price", "not found"), el("span", "cr-chg"));
          return row;
        }
        const pct = d[`${cur}_24h_change`];
        const chg = el("span", `cr-chg ${pct >= 0 ? "is-up" : "is-down"}`, Number.isFinite(pct) ? `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%` : "");
        row.append(el("span", "cr-name", pretty(id)), el("span", "cr-price", money(d[cur], cur)), chg);
        return row;
      }));
      if (ctx.slots.footer) ctx.slots.footer.textContent = `24h change \u00b7 CoinGecko \u00b7 ${new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (ctx.slots.footer) ctx.slots.footer.textContent = "Unavailable";
      throw err;
    }
  },

  async update(ctx) { await this.refresh(ctx); },
};
