#!/usr/bin/env node
// Generates registry.json from the packages in widgets/ (docs/WIDGET_SPEC.md section 11.1).
//
//   node tools/build-registry.mjs [--commit <40-hex sha>] [--date YYYY-MM-DD] [--check]
//
// For every package it records the version's file list with sizes and sha256, pinned to the commit the
// files are fetched from. Rules enforced here:
//   * Published versions are immutable. If registry.json already lists version X of a widget and the
//     files in the working tree no longer hash the same, this fails: bump the version instead.
//   * A new version is appended; older versions stay (so installs and rollbacks keep working).
//   * Widgets that disappear from the tree stay in the registry. Withdraw one by setting `yanked`.
//
// --commit must be a commit that CONTAINS the package files exactly as they are now, and that is pushed
// to the repository (and not squashed or rebased away afterwards), because installs download from it.
// It defaults to the current HEAD. --check builds in memory and fails if registry.json would change.
import {
  readFileSync,
  writeFileSync,
  readdirSync,
  lstatSync,
  existsSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { validatePackage, validateRegistry } from "./validate.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cmpSemver = (a, b) => {
  const x = a.split(".").map(Number),
    y = b.split(".").map(Number);
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

function listFiles(dir, base = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (lstatSync(full).isDirectory()) listFiles(full, base, out);
    else out.push({ path: relative(base, full).split("\\").join("/"), full });
  }
  return out;
}

export function packageDirs(root = ROOT) {
  const widgets = join(root, "widgets");
  if (!existsSync(widgets)) return [];
  return readdirSync(widgets)
    .filter((ns) => lstatSync(join(widgets, ns)).isDirectory())
    .flatMap((ns) =>
      readdirSync(join(widgets, ns))
        .sort()
        .map((n) => ({ ns, n, dir: join(widgets, ns, n) })),
    );
}

// Pure-ish: reads the tree, returns the new registry object, or throws with a list of problems.
export function buildRegistry({ root = ROOT, existing, commit, date }) {
  if (!/^[0-9a-f]{40}$/.test(commit))
    throw new Error("--commit must be a full 40-character commit SHA");
  const reg = structuredClone(existing);
  const byId = new Map(reg.widgets.map((w) => [w.id, w]));
  const problems = [];

  for (const { ns, n, dir } of packageDirs(root)) {
    const id = `${ns}.${n}`;
    const bad = validatePackage(dir, { expectedId: id });
    if (bad.length) {
      problems.push(...bad.map((p) => `${id}: ${p}`));
      continue;
    }

    const manifest = JSON.parse(
      readFileSync(join(dir, "manifest.json"), "utf8"),
    );
    const files = listFiles(dir).map(({ path, full }) => {
      const data = readFileSync(full);
      return {
        path,
        sha256: createHash("sha256").update(data).digest("hex"),
        size: data.length,
      };
    });

    let entry = byId.get(id);
    if (!entry) {
      entry = {
        id,
        name: manifest.name,
        description: manifest.description,
        author: manifest.author,
        category: manifest.category,
        latest: manifest.version,
        versions: [],
      };
      reg.widgets.push(entry);
      byId.set(id, entry);
    }

    const published = entry.versions.find(
      (v) => v.version === manifest.version,
    );
    if (published) {
      const same =
        published.files.length === files.length &&
        files.every(
          (f, i) =>
            published.files[i]?.path === f.path &&
            published.files[i].sha256 === f.sha256,
        );
      if (!same)
        problems.push(
          `${id}@${manifest.version} is already published and its files changed. Bump the version in manifest.json.`,
        );
      continue;
    }

    const version = { version: manifest.version, requires: manifest.requires };
    if (manifest.aliases?.length) version.aliases = manifest.aliases;
    if (manifest.permissions) version.permissions = manifest.permissions;
    Object.assign(version, {
      commit,
      path: `widgets/${ns}/${n}`,
      files,
      published: date,
    });
    entry.versions.push(version);
    entry.versions.sort((a, b) => cmpSemver(a.version, b.version));

    // Listing metadata follows the newest non-yanked version.
    const live = entry.versions.filter((v) => !v.yanked);
    entry.latest = live[live.length - 1].version;
    if (entry.latest === manifest.version) {
      Object.assign(entry, {
        name: manifest.name,
        description: manifest.description,
        author: manifest.author,
        category: manifest.category,
      });
      if (manifest.tags) entry.tags = manifest.tags;
      else delete entry.tags;
    }
  }

  reg.widgets.sort((a, b) => a.id.localeCompare(b.id));
  problems.push(...validateRegistry(reg));
  if (problems.length) throw new Error(problems.join("\n"));
  return reg;
}

function main() {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };

  const check = args.includes("--check");
  const commit =
    opt("--commit") ??
    execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();

  const date = opt("--date") ?? new Date().toISOString().slice(0, 10);
  const file = join(ROOT, "registry.json");

  // Preserve the existing registry and its published versions.
  // Only initialize an empty registry if this is the first publication.
  const registryExists = existsSync(file);

  if (!registryExists && check) {
    console.error("✗ registry.json does not exist. Run: npm run registry");
    process.exit(1);
  }

  const existing = registryExists
    ? JSON.parse(readFileSync(file, "utf8"))
    : {
        schema_version: "1",
        name: "WidgetBoard Widgets",
        description: "Community widgets for WidgetBoard",
        repo: "https://github.com/Gourdy09/widgetboard-widgets",
        widgets: [],
      };

  try {
    next = buildRegistry({ existing, commit, date });
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }

  const text = `${JSON.stringify(next, null, 2)}\n`;

  if (check) {
    if (text !== readFileSync(file, "utf8")) {
      console.error("✗ registry.json is out of date. Run: npm run registry");
      process.exit(1);
    }

    console.log("✓ registry.json is up to date");
    return;
  }

  writeFileSync(file, text);

  const oldCount = existing.widgets.reduce((n, w) => n + w.versions.length, 0);

  const newCount = next.widgets.reduce((n, w) => n + w.versions.length, 0);

  console.log(
    `✓ registry.json: ${next.widgets.length} widgets, ${newCount - oldCount} new version(s), pinned to ${commit.slice(0, 12)}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
