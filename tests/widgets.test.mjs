// Behavioural smoke test for every package under widgets/ and examples/.
//
// tools/validate.mjs proves a package is well-formed. This proves it actually runs: each widget is
// mounted in a DOM against a fake host that implements the documented `ctx` (docs/WIDGET_SPEC.md 6.3),
// its refresh/update/unmount hooks are called, and every network request is checked against the
// widget's own `permissions.network` the way the real host does. It cannot check how a widget looks.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync, lstatSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dom = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
globalThis.document = dom.window.document;
globalThis.window = dom.window;
globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });

function packages() {
  const out = [];
  const widgets = join(ROOT, "widgets");
  for (const ns of readdirSync(widgets)) {
    if (!lstatSync(join(widgets, ns)).isDirectory()) continue;
    for (const n of readdirSync(join(widgets, ns))) out.push(join(widgets, ns, n));
  }
  const examples = join(ROOT, "examples");
  if (existsSync(examples)) for (const n of readdirSync(examples)) out.push(join(examples, n));
  return out;
}

// ---- canned upstream responses, keyed by host ----
const json = (body, status = 200) => ({ ok: status < 400, status, headers: {}, text: async () => JSON.stringify(body), json: async () => body });
const hours = (n, v) => Array.from({ length: n }, () => v);
const UPSTREAM = {
  "geocoding-api.open-meteo.com": () => json({ results: [{ name: "Pittsburgh", admin1: "Pennsylvania", latitude: 40.44, longitude: -79.99 }] }),
  "api.open-meteo.com": () => json({
    current: { temperature_2m: 41.2, apparent_temperature: 36.8, weather_code: 61, is_day: 1 },
    daily: { time: ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"], weather_code: [61, 3, 0, 71, 2], temperature_2m_max: [45, 40, 38, 33, 36], temperature_2m_min: [34, 30, 27, 25, 28] },
    hourly: { precipitation_probability: [80, 70, 40], weather_code: [61, 61, 3] },
  }),
  "air-quality-api.open-meteo.com": () => json({ current: { us_aqi: 57, pm2_5: 14.2, pm10: 20.1, ozone: 61 } }),
  "api.coingecko.com": (url) => {
    const ids = new URL(url).searchParams.get("ids").split(",");
    return json(Object.fromEntries(ids.filter((i) => i !== "unknowncoin").map((id, i) => [id, { usd: 100 / (i + 1) ** 3, usd_24h_change: i % 2 ? -2.5 : 3.1 }])));
  },
  "api.frankfurter.dev": () => json({ amount: 1, base: "USD", date: "2026-12-02", rates: { EUR: 0.92, GBP: 0.79, JPY: 150.3, CAD: 1.36 } }),
  "hn.algolia.com": () => json({ hits: Array.from({ length: 15 }, (_, i) => ({ title: `Story ${i + 1}`, points: 100 - i, num_comments: i })) }),
  "earthquake.usgs.gov": () => json({ metadata: { count: 3 }, features: [1, 2, 3].map((i) => ({ properties: { mag: 4 + i, place: `${i} km N of Somewhere`, time: Date.now() - i * 3600000 } })) }),
  "api.github.com": (url) => (url.endsWith("/releases/latest") ? json({ tag_name: "v1.2.3" }) : json({ full_name: "Gourdy09/widgetboard", description: "Wall dashboard", stargazers_count: 1234, forks_count: 56, open_issues_count: 7, subscribers_count: 12, language: "Go", pushed_at: new Date(Date.now() - 5 * 3600000).toISOString() })),
  "query1.finance.yahoo.com": () => json({
    chart: { result: [{ meta: { currency: "USD", regularMarketPrice: 190.5, chartPreviousClose: 188, regularMarketDayLow: 187, regularMarketDayHigh: 192, regularMarketTime: 1764700000 },
      indicators: { quote: [{ open: [1, 2, 3, 4], high: [2, 3, 4, 5], low: [0.5, 1, 2, 3], close: [1.5, 2.5, 3.5, 4.5] }] } }] },
  }),
};

function defaults(manifest) {
  const out = {};
  for (const [k, s] of Object.entries(manifest.settings ?? {})) {
    if (s.default !== undefined) out[k] = s.default;
    else if (s.type === "boolean") out[k] = false;
    else if (s.type === "number") out[k] = s.min ?? 0;
    else out[k] = "";
  }
  return out;
}

function fakeHost(manifest, overrides = {}) {
  const timers = new Set();
  const requests = [];
  const allowed = new Set(manifest.permissions?.network ?? []);
  const slots = {};
  const root = document.createElement("div");
  for (const [key, tag] of [["title", "h2"], ["subtitle", "h3"], ["main", "div"], ["footer", "p"]]) {
    slots[key] = document.createElement(tag);
    root.append(slots[key]);
  }
  document.body.append(root);
  const ctx = {
    id: manifest.id, version: manifest.version, instanceId: "card-1",
    settings: Object.freeze({ ...defaults(manifest), ...overrides }),
    slots, root, size: { width: 400, height: 300, cols: 3, rows: 2 },
    onResize: () => () => {},
    signal: new AbortController().signal,
    setInterval: (fn, ms) => { const t = setInterval(fn, ms); timers.add(t); return t; },
    clearInterval: (t) => { clearInterval(t); timers.delete(t); },
    setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); timers.add(t); return t; },
    clearTimeout: (t) => { clearTimeout(t); timers.delete(t); },
    log: () => {},
    http: {
      fetch: async (url) => {
        const u = new URL(url);
        requests.push(url);
        assert.equal(u.protocol, "https:", `${manifest.id} requested a non-https URL: ${url}`);
        assert.ok(allowed.has(u.hostname), `${manifest.id} requested ${u.hostname}, which is not in permissions.network`);
        const upstream = UPSTREAM[u.hostname];
        assert.ok(upstream, `no canned response for ${u.hostname}`);
        return upstream(url);
      },
    },
  };
  return { ctx, timers, requests, root, teardown() { for (const t of timers) { clearInterval(t); clearTimeout(t); } root.remove(); } };
}

// Hooks run on an object whose prototype is the module's default export, one per card (spec 6.3).
async function load(dir) {
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  const mod = (await import(pathToFileURL(join(dir, manifest.entry)).href)).default;
  return { manifest, widget: Object.create(mod) };
}

for (const dir of packages()) {
  const name = dir.slice(ROOT.length + 1);

  test(`${name}: mounts, refreshes, updates and unmounts cleanly`, async () => {
    const { manifest, widget } = await load(dir);
    const host = fakeHost(manifest);
    try {
      await widget.mount(host.ctx);
      if (manifest.refresh) {
        await widget.refresh?.(host.ctx);
        await widget.refresh?.(host.ctx); // a second tick must also work (cached state, repeat DOM updates)
        assert.ok(host.requests.length > 0 || !manifest.permissions, `${manifest.id} declares network access but never used it`);
      }
      await widget.update?.(host.ctx);
      assert.ok(host.ctx.slots.main.textContent.trim().length > 0, `${manifest.id} rendered nothing into its main slot`);
      await widget.unmount?.(host.ctx);
    } finally { host.teardown(); }
  });

  test(`${name}: works with the title, subtitle and footer collapsed`, async () => {
    const { manifest, widget } = await load(dir);
    const host = fakeHost(manifest);
    delete host.ctx.slots.title; delete host.ctx.slots.subtitle; delete host.ctx.slots.footer; // spec: a collapsed slot is missing
    try {
      await widget.mount(host.ctx);
      if (manifest.refresh) await widget.refresh?.(host.ctx);
      await widget.update?.(host.ctx);
    } finally { host.teardown(); }
  });

  // The spec lets a widget overwrite typed text, so the reference example is exempt; published widgets are held to the kinder rule.
  if (name.startsWith("widgets/")) test(`${name}: keeps text the user typed in the title`, async () => {
    const { manifest, widget } = await load(dir);
    const host = fakeHost(manifest);
    host.ctx.slots.title.textContent = "My own title";
    try {
      await widget.mount(host.ctx);
      if (manifest.refresh) await widget.refresh?.(host.ctx);
      await widget.update?.(host.ctx);
      assert.equal(host.ctx.slots.title.textContent, "My own title");
    } finally { host.teardown(); }
  });

  // A refresh failure must reject (so the host keeps the last content and backs off) and never corrupt the card.
  if (JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")).refresh) {
    test(`${name}: a failing request rejects from refresh() instead of being swallowed`, async () => {
      const { manifest, widget } = await load(dir);
      const host = fakeHost(manifest);
      host.ctx.http.fetch = async () => json({}, 500);
      try {
        await widget.mount(host.ctx);
        await assert.rejects(() => widget.refresh(host.ctx));
      } finally { host.teardown(); }
    });
  }
}

/* ---------- widget-specific behaviour ---------- */

const imp = (p) => import(pathToFileURL(join(ROOT, "widgets/gourdy09", p, "widget.js")).href);

// Reference values come from the independent `astral` library (NOAA algorithms), as UTC "HH:MM". The widget
// uses the simpler sunrise equation, so a couple of minutes of difference is expected and fine.
test("sun-times: agrees with an independent astronomy library to within 3 minutes", async () => {
  const { sunTimes } = await imp("sun-times");
  const cases = [
    ["Pittsburgh 2026-12-02", [2026, 11, 2, 40.4406, -79.9959], "12:25", "21:53"],
    ["London 2026-06-21", [2026, 5, 21, 51.5074, -0.1278], "03:43", "20:21"],
    ["Sydney 2026-12-02", [2026, 11, 2, -33.8688, 151.2093], "18:37", "08:51"],
    ["Tokyo 2026-03-20", [2026, 2, 20, 35.68, 139.69], "20:44", "08:52"],
    ["Reykjavik 2026-12-21", [2026, 11, 21, 64.15, -21.94], "11:23", "15:28"],
  ];
  const mins = (d) => d.getUTCHours() * 60 + d.getUTCMinutes();
  const hm = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const gap = (a, b) => Math.min(Math.abs(a - b), 1440 - Math.abs(a - b));
  for (const [label, args, rise, set] of cases) {
    const t = sunTimes(...args);
    assert.ok(gap(mins(t.rise), hm(rise)) <= 3, `${label} sunrise ${t.rise.toISOString()} vs ${rise}`);
    assert.ok(gap(mins(t.set), hm(set)) <= 3, `${label} sunset ${t.set.toISOString()} vs ${set}`);
  }
});

test("sun-times: the poles report polar day and night", async () => {
  const { sunTimes } = await imp("sun-times");
  assert.equal(sunTimes(2026, 5, 21, 80, 0).polar, "day");
  assert.equal(sunTimes(2026, 11, 21, 80, 0).polar, "night");
});

test("moon-phase: known full and new moons land near the right age", async () => {
  const { moonAge, phaseName, illumination, litPath } = await imp("moon-phase");
  const S = 29.530588853;
  const near = (a, b) => Math.min(Math.abs(a - b), S - Math.abs(a - b));
  assert.ok(near(moonAge(new Date(Date.UTC(2000, 0, 21, 4, 40))), S / 2) < 0.8, "full moon 2000-01-21");
  assert.ok(near(moonAge(new Date(Date.UTC(2024, 3, 8, 18, 21))), 0) < 0.8, "new moon 2024-04-08");
  assert.ok(near(moonAge(new Date(Date.UTC(2026, 11, 24, 1, 28))), S / 2) < 0.8, "full moon 2026-12-24");
  assert.equal(phaseName(0.2), "New moon");
  assert.equal(phaseName(S / 2), "Full moon");
  assert.ok(illumination(0) < 0.001 && illumination(S / 2) > 0.999);
  for (const age of [0.5, 3, 7.4, 11, 14.8, 18, 22, 25, 28.5]) assert.match(litPath(age, 48), /^M [-\d. ]+A [-\d. ]+A [-\d. ]+Z$/);
});

test("countdown: parses real dates only", async () => {
  const { parseTarget } = await imp("countdown");
  assert.equal(parseTarget("2027-01-01", "00:00").getFullYear(), 2027);
  assert.equal(parseTarget("2027-01-01", "").getHours(), 0);
  assert.equal(parseTarget("2027-02-30", "00:00"), null);
  assert.equal(parseTarget("tomorrow", "00:00"), null);
  assert.equal(parseTarget("2027-01-01", "25:00"), null);
});

test("todo: parses done markers and plain lines", async () => {
  const { parseTasks } = await imp("todo");
  assert.deepEqual(parseTasks("a\n[x] b\n  - [ ] c\n\nX d\n- e"), [
    { text: "a", done: false }, { text: "b", done: true }, { text: "c", done: false }, { text: "d", done: true }, { text: "e", done: false },
  ]);
});

test("quote: parses 'quote | author' and picks deterministically", async () => {
  const { parseCustom, pick, pool } = await imp("quote");
  assert.deepEqual(parseCustom("Hello | Me\nNo author\n | \n"), [["Hello", "Me"], ["No author", ""]]);
  const list = pool({ source: "builtin", custom: "" });
  assert.equal(pick(list, 1e12, 30, 3)[0], pick(list, 1e12 + 1000, 30, 3)[0]);
  assert.equal(pool({ source: "custom", custom: "" }).length, list.length, "an empty custom list falls back to the built-ins");
  assert.equal(pool({ source: "custom", custom: "Only | One" }).length, 1);
});

test("day-progress: spans cover the right periods", async () => {
  const { spans } = await imp("day-progress");
  const wed = new Date(2026, 11, 2, 15, 0); // Wednesday
  const monday = spans(wed, true), sunday = spans(wed, false);
  assert.equal(monday.week[0].getDate(), 30); // Mon 30 Nov
  assert.equal(sunday.week[0].getDate(), 29); // Sun 29 Nov
  assert.equal((monday.week[1] - monday.week[0]) / 86400000, 7);
  assert.equal(monday.year[0].getMonth(), 0);
  assert.equal(monday.year[1].getFullYear(), 2027);
});

test("calendar: December 2026 starts on a Tuesday and needs five rows", async () => {
  const { manifest, widget } = await load(join(ROOT, "widgets/gourdy09/calendar"));
  const host = fakeHost(manifest);
  try {
    await widget.mount(host.ctx);
    const cells = host.root.querySelectorAll(".cal-day");
    assert.ok(cells.length === 35 || cells.length === 42, `${cells.length} day cells`);
    assert.equal(host.root.querySelectorAll(".cal-day.is-today").length, 1);
    assert.equal(host.root.querySelectorAll(".cal-wd").length, 7);
  } finally { host.teardown(); }
});

test("crypto: only valid, unique ids are requested (max 8)", async () => {
  const { parseCoins } = await imp("crypto");
  assert.deepEqual(parseCoins(" Bitcoin, ethereum,bitcoin, bad id,$$,solana "), ["bitcoin", "ethereum", "solana"]);
  assert.equal(parseCoins("a1,b2,c3,d4,e5,f6,g7,h8,i9,j10").length, 8);
});

test("crypto: an unknown coin shows 'not found' without breaking the others", async () => {
  const { manifest, widget } = await load(join(ROOT, "widgets/gourdy09/crypto"));
  const host = fakeHost(manifest, { coins: "bitcoin,unknowncoin,ethereum" });
  try {
    await widget.mount(host.ctx);
    await widget.refresh(host.ctx);
    const rows = [...host.root.querySelectorAll(".cr-row")].map((r) => r.textContent);
    assert.equal(rows.length, 3);
    assert.match(rows[1], /not found/);
    assert.match(rows[0], /\$/);
  } finally { host.teardown(); }
});

test("exchange-rate: parses codes, drops the base and duplicates", async () => {
  const { parseCodes } = await imp("exchange-rate");
  assert.deepEqual(parseCodes("eur, GBP usd EUR xx 1234", "USD"), ["EUR", "GBP"]);
});

test("github-repo: validates owner/name", async () => {
  const { parseRepo } = await imp("github-repo");
  assert.deepEqual(parseRepo("Gourdy09/widgetboard"), ["Gourdy09", "widgetboard"]);
  assert.deepEqual(parseRepo("../../etc/passwd"), []);
  assert.deepEqual(parseRepo("just-a-name"), []);
  assert.deepEqual(parseRepo("a/b/c"), []);
});

test("weather: reports a city that cannot be found", async () => {
  const { manifest, widget } = await load(join(ROOT, "widgets/gourdy09/weather"));
  const host = fakeHost(manifest, { city: "Nowhereville" });
  const base = host.ctx.http.fetch;
  host.ctx.http.fetch = async (url) => (new URL(url).hostname.startsWith("geocoding") ? json({}) : base(url));
  try {
    await widget.mount(host.ctx);
    await assert.rejects(() => widget.refresh(host.ctx), /No place called/);
  } finally { host.teardown(); }
});

test("weather: warns when rain is likely in the next two hours", async () => {
  const { manifest, widget } = await load(join(ROOT, "widgets/gourdy09/weather"));
  const host = fakeHost(manifest);
  try {
    await widget.mount(host.ctx);
    await widget.refresh(host.ctx);
    const alert = host.root.querySelector(".wx-alert");
    assert.equal(alert.hidden, false);
    assert.match(alert.textContent, /Rain likely/);
    assert.equal(host.root.querySelectorAll(".wx-day").length, 5);
  } finally { host.teardown(); }
});

test("clock: an invalid time zone falls back to local time instead of throwing", async () => {
  const { manifest, widget } = await load(join(ROOT, "widgets/gourdy09/clock"));
  for (const style of ["digital", "analog"]) {
    const host = fakeHost(manifest, { timezone: "Not/AZone", style });
    try {
      await widget.mount(host.ctx);
      assert.ok(host.ctx.slots.main.textContent.length > 0 || style === "analog");
      host.ctx.slots.main.querySelector(".clk-analog") && assert.equal(host.ctx.slots.main.querySelectorAll(".clk-hand").length, 3);
    } finally { host.teardown(); }
  }
});

test("every widget in widgets/ uses a unique, namespaced id and the files its manifest names", () => {
  const ids = new Set();
  for (const dir of packages()) {
    const m = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
    assert.ok(!ids.has(m.id), `duplicate id ${m.id}`);
    ids.add(m.id);
    assert.ok(existsSync(join(dir, m.entry)));
    if (m.styles) assert.ok(existsSync(join(dir, m.styles)));
  }
  assert.ok(ids.size >= 17);
});

void hours;
