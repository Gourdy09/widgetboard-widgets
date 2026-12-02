// Clock: digital or analog, any IANA time zone. No network. Ticks through ctx.setInterval, so the host
// stops it on teardown.
const SVG = "http://www.w3.org/2000/svg";
const svg = (tag, attrs = {}) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const div = (cls) => Object.assign(document.createElement("div"), { className: cls });

// An unknown zone name falls back to the device's zone instead of throwing every second.
function validZone(tz) {
  if (!tz || tz === "local") return undefined;
  try { new Intl.DateTimeFormat(undefined, { timeZone: tz }); return tz; } catch { return undefined; }
}

function clockParts(date, timeZone) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" });
  const o = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { h: Number(o.hour) % 24, m: Number(o.minute), s: Number(o.second) };
}

function zoneLabel(tz) {
  if (!tz) return "Local time";
  return tz === "UTC" ? "UTC" : tz.split("/").pop().replaceAll("_", " ");
}

export default {
  mount(ctx) {
    this.autoSubtitle = false;
    this.build(ctx);
    this.timer = ctx.setInterval(() => this.tick(ctx), 1000);
  },

  update(ctx) {
    this.build(ctx);
  },

  build(ctx) {
    const { style, timezone } = ctx.settings;
    this.tz = validZone(timezone);
    const main = ctx.slots.main;
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Clock";
    if (ctx.slots.subtitle && (this.autoSubtitle || !ctx.slots.subtitle.textContent)) {
      ctx.slots.subtitle.textContent = zoneLabel(this.tz);
      this.autoSubtitle = true;
    }
    if (!main) return;
    main.replaceChildren();
    this.hands = null;
    if (style === "analog") {
      const root = svg("svg", { viewBox: "-100 -100 200 200", class: "clk-analog", role: "img" });
      root.append(svg("circle", { r: 96, class: "clk-face" }));
      for (let i = 0; i < 60; i++) {
        const big = i % 5 === 0;
        root.append(svg("line", { x1: 0, y1: -90, x2: 0, y2: big ? -80 : -85, class: big ? "clk-tick clk-tick-big" : "clk-tick", transform: `rotate(${i * 6})` }));
      }
      const hand = (cls, len) => root.appendChild(svg("line", { x1: 0, y1: 8, x2: 0, y2: -len, class: cls }));
      this.hands = { h: hand("clk-hand clk-hour", 50), m: hand("clk-hand clk-minute", 72), s: hand("clk-hand clk-second", 80) };
      root.append(svg("circle", { r: 4, class: "clk-pin" }));
      this.date = div("clk-date");
      main.append(root, this.date);
      this.root = root;
    } else {
      this.time = div("clk-time");
      this.date = div("clk-date");
      main.append(this.time, this.date);
    }
    this.tick(ctx);
  },

  tick(ctx) {
    const { style, hour12, seconds, showDate } = ctx.settings;
    const now = new Date();
    const timeZone = this.tz;
    if (this.hands) {
      const { h, m, s } = clockParts(now, timeZone);
      this.hands.h.setAttribute("transform", `rotate(${(h % 12) * 30 + m * 0.5})`);
      this.hands.m.setAttribute("transform", `rotate(${m * 6 + s * 0.1})`);
      this.hands.s.setAttribute("transform", `rotate(${s * 6})`);
      this.hands.s.style.display = seconds ? "" : "none";
    } else if (this.time) {
      this.time.textContent = now.toLocaleTimeString(undefined, {
        hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), hour12, timeZone,
      });
    }
    if (this.date) {
      this.date.hidden = !showDate;
      if (showDate) this.date.textContent = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", timeZone });
    }
  },
};
