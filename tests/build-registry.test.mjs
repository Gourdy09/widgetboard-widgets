import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildRegistry } from "../tools/build-registry.mjs";
import { validateRegistry } from "../tools/validate.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const A = "a".repeat(40), B = "b".repeat(40);
const empty = { schema_version: 1, name: "t", description: "t", repo: "Gourdy09/widgetboard-widgets", widgets: [] };

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "wbreg-"));
  cpSync(join(ROOT, "widgets"), join(root, "widgets"), { recursive: true });
  return { root, done: () => rmSync(root, { recursive: true, force: true }) };
}

test("builds a valid registry with every widget pinned to the commit, with hashes", () => {
  const { root, done } = sandbox();
  try {
    const reg = buildRegistry({ root, existing: empty, commit: A, date: "2026-12-02" });
    assert.deepEqual(validateRegistry(reg), []);
    assert.ok(reg.widgets.length >= 17);
    for (const w of reg.widgets) {
      assert.equal(w.versions.length, 1);
      assert.equal(w.latest, w.versions[0].version);
      assert.equal(w.versions[0].commit, A);
      assert.ok(w.versions[0].files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256) && f.size > 0));
    }
    // aliases and permissions are copied so the admin board can show them before downloading anything
    assert.deepEqual(reg.widgets.find((w) => w.id === "gourdy09.basic").versions[0].aliases, ["default"]);
    assert.deepEqual(reg.widgets.find((w) => w.id === "gourdy09.ticker").versions[0].permissions, { network: ["query1.finance.yahoo.com"] });
    assert.equal(reg.widgets.find((w) => w.id === "gourdy09.ticker").versions[0].aliases, undefined);
  } finally { done(); }
});

test("is idempotent: rebuilding at a later commit changes nothing for already-published versions", () => {
  const { root, done } = sandbox();
  try {
    const first = buildRegistry({ root, existing: empty, commit: A, date: "2026-12-02" });
    const second = buildRegistry({ root, existing: first, commit: B, date: "2026-12-09" });
    assert.deepEqual(second, first);
  } finally { done(); }
});

test("refuses to change the files of a published version", () => {
  const { root, done } = sandbox();
  try {
    const first = buildRegistry({ root, existing: empty, commit: A, date: "2026-12-02" });
    appendFileSync(join(root, "widgets/gourdy09/clock/widget.js"), "\n// sneaky edit\n");
    assert.throws(() => buildRegistry({ root, existing: first, commit: B, date: "2026-12-09" }), /gourdy09\.clock@1\.0\.0 is already published and its files changed/);
  } finally { done(); }
});

test("a version bump adds a new version and keeps the old one", () => {
  const { root, done } = sandbox();
  try {
    const first = buildRegistry({ root, existing: empty, commit: A, date: "2026-12-02" });
    appendFileSync(join(root, "widgets/gourdy09/clock/widget.js"), "\n// fix\n");
    const p = join(root, "widgets/gourdy09/clock/manifest.json");
    writeFileSync(p, readFileSync(p, "utf8").replace('"version": "1.0.0"', '"version": "1.0.1"'));
    const next = buildRegistry({ root, existing: first, commit: B, date: "2026-12-09" });
    const clock = next.widgets.find((w) => w.id === "gourdy09.clock");
    assert.deepEqual(clock.versions.map((v) => [v.version, v.commit]), [["1.0.0", A], ["1.0.1", B]]);
    assert.equal(clock.latest, "1.0.1");
    assert.deepEqual(validateRegistry(next), []);
  } finally { done(); }
});

test("rejects an invalid package and a malformed commit", () => {
  const { root, done } = sandbox();
  try {
    writeFileSync(join(root, "widgets/gourdy09/clock/manifest.json"), "{}");
    assert.throws(() => buildRegistry({ root, existing: empty, commit: A, date: "2026-12-02" }), /gourdy09\.clock/);
    assert.throws(() => buildRegistry({ root, existing: empty, commit: "main", date: "2026-12-02" }), /40-character/);
  } finally { done(); }
});
