// Quote: rotates through a list. The quote shown is a pure function of the clock, so a reload keeps it.
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

const BUILTIN = [
  ["A journey of a thousand miles begins with a single step.", "Proverb"],
  ["Well begun is half done.", "Proverb"],
  ["The best time to plant a tree was twenty years ago. The second best time is now.", "Proverb"],
  ["Fall seven times, stand up eight.", "Japanese proverb"],
  ["It does not matter how slowly you go as long as you do not stop.", "Attributed to Confucius"],
  ["The only thing we have to fear is fear itself.", "Franklin D. Roosevelt"],
  ["I think, therefore I am.", "Ren\u00e9 Descartes"],
  ["Know thyself.", "Inscribed at Delphi"],
  ["Slow and steady wins the race.", "Aesop"],
  ["No act of kindness, no matter how small, is ever wasted.", "Aesop"],
  ["Many hands make light work.", "Proverb"],
  ["Measure twice, cut once.", "Proverb"],
  ["A smooth sea never made a skilled sailor.", "Proverb"],
  ["Knowing is not enough; we must apply.", "Johann Wolfgang von Goethe"],
  ["Do not wait to strike till the iron is hot; make it hot by striking.", "Attributed to W. B. Yeats"],
  ["The obstacle is the way.", "Stoic maxim"],
  ["Rome was not built in a day.", "Proverb"],
  ["Where there is a will, there is a way.", "Proverb"],
  ["Little by little, one travels far.", "Proverb"],
  ["Even the longest night will end and the sun will rise.", "Proverb"],
];

export function parseCustom(text) {
  return String(text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.lastIndexOf("|");
    return i >= 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : [l, ""];
  }).filter(([q]) => q);
}

function hash(str) {
  let h = 0;
  for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function pool(settings) {
  const mine = parseCustom(settings.custom);
  if (settings.source === "custom" && mine.length) return mine;
  if (settings.source === "both") return [...BUILTIN, ...mine];
  return BUILTIN;
}

export function pick(list, now, minutes, salt) {
  return list[(Math.floor(now / (minutes * 60000)) + salt) % list.length];
}

export default {
  mount(ctx) {
    this.text = el("blockquote", "q-text");
    this.by = el("div", "q-by");
    ctx.slots.main?.append(this.text, this.by);
    this.salt = hash(ctx.instanceId ?? "");
    this.shown = null;
    this.offResize = ctx.onResize?.(() => this.fit());
    this.render(ctx);
    this.timer = ctx.setInterval(() => this.render(ctx), 30000);
  },

  update(ctx) { this.shown = null; this.render(ctx); },

  render(ctx) {
    const [quote, author] = pick(pool(ctx.settings), Date.now(), Math.max(1, ctx.settings.rotateMinutes || 30), this.salt);
    if (quote === this.shown) return;
    this.shown = quote;
    this.text.textContent = `\u201c${quote}\u201d`;
    this.by.textContent = author ? `\u2014 ${author}` : "";
    this.fit();
  },

  // Largest font size at which the quote still fits the card (no scrolling, no clipping).
  fit() {
    const box = this.text.parentElement;
    if (!box || !box.clientHeight) return;
    let size = Math.min(40, Math.max(12, box.clientWidth / 9));
    this.text.style.fontSize = `${size}px`;
    this.by.style.fontSize = `${Math.max(10, size * 0.55)}px`;
    for (let i = 0; i < 14 && size > 10 && box.scrollHeight > box.clientHeight + 1; i++) {
      size = Math.max(10, size * 0.88);
      this.text.style.fontSize = `${size}px`;
      this.by.style.fontSize = `${Math.max(10, size * 0.55)}px`;
    }
  },
};
