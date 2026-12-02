// Exchange Rates from the Frankfurter API (ECB reference rates, updated once per working day).
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

export function parseCodes(text, base) {
  const seen = new Set();
  for (const part of String(text ?? "").split(/[,\s]+/)) {
    const c = part.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(c) && c !== base) seen.add(c);
  }
  return [...seen].slice(0, 8);
}

export function fmt(value) {
  const digits = value >= 100 ? 2 : value >= 1 ? 3 : 4;
  return value.toLocaleString(undefined, { maximumFractionDigits: digits });
}

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Exchange rates";
    this.head = el("div", "fx-head");
    this.list = el("div", "fx-list");
    ctx.slots.main?.append(this.head, this.list);
  },

  async refresh(ctx) {
    const { base, amount } = ctx.settings;
    const targets = parseCodes(ctx.settings.targets, base);
    const amt = Number.isFinite(amount) && amount > 0 ? amount : 1;
    if (!targets.length) { this.list.replaceChildren(el("div", "fx-empty", "Add at least one currency code")); return; }
    try {
      const res = await ctx.http.fetch(`https://api.frankfurter.dev/v1/latest?base=${base}&symbols=${targets.join(",")}`);
      if (!res.ok) throw new Error(`Rates request failed (${res.status})`);
      const data = await res.json();
      if (!data?.rates) throw new Error("Unexpected rates response");
      this.head.textContent = `${fmt(amt)} ${base} =`;
      this.list.style.setProperty("--n", String(targets.length));
      this.list.replaceChildren(...targets.map((code) => {
        const row = el("div", "fx-row");
        const rate = data.rates[code];
        row.append(el("span", "fx-code", code), el("span", "fx-value", Number.isFinite(rate) ? fmt(rate * amt) : "n/a"));
        return row;
      }));
      if (ctx.slots.footer) ctx.slots.footer.textContent = `ECB rates for ${data.date ?? "today"}`;
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (ctx.slots.footer) ctx.slots.footer.textContent = "Unavailable";
      throw err;
    }
  },

  async update(ctx) { await this.refresh(ctx); },
};
