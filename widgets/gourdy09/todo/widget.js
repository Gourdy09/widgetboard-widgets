// To-Do List: renders the lines of a text setting as a checklist. No network.
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

// "[x] Back up" / "x Back up" / "- [x] Back up" are done; "[ ] Call Sam" / "- Call Sam" / "Call Sam" are open.
export function parseTasks(text) {
  const out = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    let line = raw.trim().replace(/^[-*]\s+/, "");
    if (!line) continue;
    let done = false;
    const m = /^\[( |x|X)\]\s*(.*)$/.exec(line) ?? /^([xX])\s+(.*)$/.exec(line);
    if (m) { done = m[1].toLowerCase() === "x"; line = m[2]; }
    if (line) out.push({ text: line, done });
  }
  return out;
}

export default {
  mount(ctx) {
    if (ctx.slots.title && !ctx.slots.title.textContent) ctx.slots.title.textContent = "To-do";
    this.list = el("ul", "todo-list");
    ctx.slots.main?.append(this.list);
    this.autoFooter = false;
    this.render(ctx);
  },

  update(ctx) { this.render(ctx); },

  render(ctx) {
    const all = parseTasks(ctx.settings.tasks);
    const shown = ctx.settings.hideDone ? all.filter((t) => !t.done) : all;
    this.list.replaceChildren(...shown.map((t) => {
      const li = el("li", t.done ? "todo-item is-done" : "todo-item");
      li.append(el("span", "todo-box", t.done ? "\u2713" : ""), el("span", "todo-text", t.text));
      return li;
    }));
    if (!shown.length) this.list.append(el("li", "todo-empty", all.length ? "All done" : "No tasks yet"));
    const footer = ctx.slots.footer;
    if (footer && (this.autoFooter || !footer.textContent)) {
      footer.textContent = all.length ? `${all.filter((t) => t.done).length} of ${all.length} done` : "";
      this.autoFooter = true;
    }
  },
};
