// Hacker News front page through the Algolia HN Search API.
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Hacker News";
    this.list = el("ol", "hn-list");
    ctx.slots.main?.append(this.list);
  },

  async refresh(ctx) {
    const n = Math.min(15, Math.max(3, Math.round(ctx.settings.count) || 8));
    try {
      const res = await ctx.http.fetch(`https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${n}`);
      if (!res.ok) throw new Error(`Front page request failed (${res.status})`);
      const hits = (await res.json())?.hits;
      if (!Array.isArray(hits)) throw new Error("Unexpected front page response");
      this.list.style.setProperty("--n", String(hits.length));
      this.list.replaceChildren(...hits.slice(0, n).map((h, i) => {
        const li = el("li", "hn-item");
        const body = el("div", "hn-body");
        body.append(el("div", "hn-title", h.title ?? "(untitled)"));
        if (ctx.settings.showMeta) body.append(el("div", "hn-meta", `${h.points ?? 0} points \u00b7 ${h.num_comments ?? 0} comments`));
        li.append(el("span", "hn-rank", String(i + 1)), body);
        return li;
      }));
      if (ctx.slots.footer) ctx.slots.footer.textContent = `news.ycombinator.com \u00b7 ${new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (ctx.slots.footer) ctx.slots.footer.textContent = "Unavailable";
      throw err;
    }
  },

  async update(ctx) { await this.refresh(ctx); },
};
