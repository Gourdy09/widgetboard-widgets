// Moon Phase. Mean synodic month from a reference new moon (2000-01-06 18:14 UTC). Accurate to roughly
// half a day, which is plenty for a wall display. No network.
const SYNODIC = 29.530588853;
const REF_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const NS = "http://www.w3.org/2000/svg";

export function moonAge(date) {
  const days = (date.getTime() - REF_NEW_MOON) / 86400000;
  return ((days % SYNODIC) + SYNODIC) % SYNODIC;
}

export function phaseName(age) {
  const f = age / SYNODIC;
  const names = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
  return names[Math.floor(f * 8 + 0.5) % 8];
}

export const illumination = (age) => (1 - Math.cos((2 * Math.PI * age) / SYNODIC)) / 2;

// The lit part of the disc as an SVG path (radius r, centred on 0,0), for the northern hemisphere.
export function litPath(age, r) {
  const f = age / SYNODIC;
  const k = Math.cos(2 * Math.PI * f); // +1 new .. -1 full
  const rx = Math.abs(k) * r;
  if (f < 0.5) return `M 0 ${-r} A ${r} ${r} 0 0 1 0 ${r} A ${rx} ${r} 0 0 ${k > 0 ? 0 : 1} 0 ${-r} Z`;
  return `M 0 ${-r} A ${r} ${r} 0 0 0 0 ${r} A ${rx} ${r} 0 0 ${k > 0 ? 1 : 0} 0 ${-r} Z`;
}

const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });
const inDays = (d) => (d < 1 ? "today" : d < 1.5 ? "in 1 day" : `in ${Math.round(d)} days`);

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "Moon";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "-52 -52 104 104");
    svg.setAttribute("class", "moon-svg");
    svg.setAttribute("role", "img");
    this.dark = document.createElementNS(NS, "circle");
    this.dark.setAttribute("r", 48);
    this.dark.setAttribute("class", "moon-dark");
    this.lit = document.createElementNS(NS, "path");
    this.lit.setAttribute("class", "moon-lit");
    svg.append(this.dark, this.lit);
    this.svg = svg;
    this.name = el("div", "moon-name");
    this.info = el("div", "moon-info");
    ctx.slots.main?.append(svg, this.name, this.info);
    this.render(ctx);
    this.timer = ctx.setInterval(() => this.render(ctx), 60000);
  },

  update(ctx) { this.render(ctx); },

  render(ctx) {
    const age = moonAge(new Date());
    const south = ctx.settings.hemisphere === "south";
    this.lit.setAttribute("d", litPath(age, 48));
    // Seen from the southern hemisphere the moon is upside down, which mirrors the lit side.
    this.svg.style.transform = south ? "rotate(180deg)" : "";
    const name = phaseName(age);
    this.svg.setAttribute("aria-label", name);
    this.name.textContent = name;
    if (ctx.settings.showDetails) {
      const half = SYNODIC / 2;
      const toFull = age <= half ? half - age : SYNODIC - age + half;
      this.info.textContent = `${Math.round(illumination(age) * 100)}% lit \u00b7 full ${inDays(toFull)} \u00b7 new ${inDays(SYNODIC - age)}`;
    } else this.info.textContent = "";
  },
};
