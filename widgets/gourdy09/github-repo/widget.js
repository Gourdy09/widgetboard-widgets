// GitHub Repository stats through the unauthenticated GitHub REST API (60 requests per hour per IP, so
// the default refresh is every 15 minutes, two requests each).
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });
const HEADERS = { headers: { Accept: "application/vnd.github+json" } };

export const parseRepo = (text) => (/^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/.exec(String(text ?? "").trim()) ?? []).slice(1);

export function compact(n) {
  if (!Number.isFinite(n)) return "--";
  if (n < 1000) return String(n);
  if (n < 999500) {
    const k = n / 1000;
    return `${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)}k`;
  }
  return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
}

export function ago(iso, now = Date.now()) {
  const h = Math.max(0, (now - new Date(iso).getTime()) / 3600000);
  if (h < 1) return "just now";
  if (h < 48) return `${Math.round(h)}h ago`;
  const d = h / 24;
  return d < 60 ? `${Math.round(d)}d ago` : `${Math.round(d / 30)}mo ago`;
}

export default {
  mount(ctx) {
    const [owner, name] = parseRepo(ctx.settings.repo);
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = name ?? "GitHub";
    if (ctx.slots.subtitle && !ctx.slots.subtitle.textContent) ctx.slots.subtitle.textContent = owner ? `${owner}/${name}` : "Set a repository";
    this.grid = el("div", "gh-grid");
    ctx.slots.main?.append(this.grid);
  },

  async refresh(ctx) {
    const [owner, name] = parseRepo(ctx.settings.repo);
    if (!owner) { this.grid.replaceChildren(el("div", "gh-empty", "Enter a repository as owner/name")); return; }
    try {
      const base = `https://api.github.com/repos/${owner}/${name}`;
      const res = await ctx.http.fetch(base, HEADERS);
      if (res.status === 404) throw new Error("Repository not found (is it public?)");
      if (!res.ok) throw new Error(res.status === 403 ? "GitHub rate limit reached" : `GitHub request failed (${res.status})`);
      const repo = await res.json();
      // No releases is normal: that endpoint answers 404 and the footer just omits the release.
      let release = "";
      try {
        const r = await ctx.http.fetch(`${base}/releases/latest`, HEADERS);
        if (r.ok) release = (await r.json())?.tag_name ?? "";
      } catch (e) { if (e?.name === "AbortError") return; }

      const stat = (label, value) => { const d = el("div", "gh-stat"); d.append(el("div", "gh-value", value), el("div", "gh-label", label)); return d; };
      this.grid.replaceChildren(stat("Stars", compact(repo.stargazers_count)), stat("Forks", compact(repo.forks_count)), stat("Open issues", compact(repo.open_issues_count)), stat("Watchers", compact(repo.subscribers_count ?? repo.watchers_count)));
      if (ctx.slots.subtitle) ctx.slots.subtitle.textContent = repo.description || repo.full_name;
      if (ctx.slots.footer) ctx.slots.footer.textContent = [repo.language, release, repo.pushed_at ? `pushed ${ago(repo.pushed_at)}` : ""].filter(Boolean).join(" \u00b7 ");
    } catch (err) {
      if (err?.name === "AbortError") return;
      if (ctx.slots.footer) ctx.slots.footer.textContent = "Unavailable";
      throw err;
    }
  },

  async update(ctx) {
    const [owner, name] = parseRepo(ctx.settings.repo);
    if (ctx.slots.subtitle) ctx.slots.subtitle.textContent = owner ? `${owner}/${name}` : "Set a repository";
    await this.refresh(ctx);
  },
};
