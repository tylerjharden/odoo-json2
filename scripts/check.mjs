import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { SERVER_VERSION } from "../server.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP_DIRS = new Set([".git", "node_modules", ".vercel", "data", "agent-tools"]);

function listMjsFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listMjsFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".mjs")) out.push(full);
  }
  return out.sort();
}

function readJson(relPath) {
  const raw = readFileSync(join(root, relPath), "utf8");
  return JSON.parse(raw);
}

const errors = [];

const mjsFiles = listMjsFiles(root);
for (const file of mjsFiles) {
  const res = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (res.status !== 0) {
    errors.push(`syntax check failed for ${relative(root, file)}:\n${(res.stderr || res.stdout).trim()}`);
  }
}

const pkg = readJson("package.json");
const plugin = readJson(".cursor-plugin/plugin.json");
readJson("mcp.json");
readJson("vercel.json");

if (pkg.version !== plugin.version || pkg.version !== SERVER_VERSION) {
  errors.push(
    `version mismatch: package.json=${pkg.version}, .cursor-plugin/plugin.json=${plugin.version}, SERVER_VERSION=${SERVER_VERSION}`
  );
}

if (plugin.logo && !existsSync(join(root, plugin.logo))) {
  errors.push(`missing plugin logo: ${plugin.logo}`);
}

for (const [name, binPath] of Object.entries(pkg.bin || {})) {
  if (!existsSync(join(root, binPath))) {
    errors.push(`missing bin target for ${name}: ${binPath}`);
  }
}

const dockerfile = readFileSync(join(root, "Dockerfile"), "utf8");
const runtimeEntries = ["http.mjs", "bin/odoo-json2.mjs"];
const requiredRootModules = new Set(["http.mjs"]);
for (const entry of runtimeEntries) {
  const src = readFileSync(join(root, entry), "utf8");
  for (const match of src.matchAll(/from\s+["'](\.\.?\/[^"']+\.mjs)["']/g)) {
    const target = relative(root, resolve(dirname(join(root, entry)), match[1]));
    if (!target.includes("/")) requiredRootModules.add(target);
  }
}
for (const mod of [...requiredRootModules].sort()) {
  if (!new RegExp(`COPY\\b[^\\n]*\\b${mod.replace(".", "\\.")}\\b`).test(dockerfile)) {
    errors.push(`Dockerfile COPY is missing runtime module ${mod}`);
  }
}

if (errors.length) {
  for (const message of errors) process.stderr.write(`check failed: ${message}\n`);
  process.exit(1);
}

process.stderr.write(`ok  checked ${mjsFiles.length} .mjs files, manifests, versions (${SERVER_VERSION}), and Dockerfile\n`);
