#!/usr/bin/env node
// DSH Desktop re-patch tool.
// Re-applies the splash + Harness update monitor features to a fresh
// app.asar.unpacked/lib/main.js (e.g. after a DSH Desktop update).
// Usage:
//   node repatch.cjs [path-to-main.js]
// Defaults to the standard DSH Desktop install location.
// Safe: detects an already-patched file (no-op), backs up the original
// before modifying, and runs `node --check` afterwards.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const DEFAULT_TARGET = "D:\\Program Files\\DSH_Desktop\\DSH Desktop\\resources\\app.asar.unpacked\\lib\\main.js";

const target = process.argv[2] || DEFAULT_TARGET;
const here = __dirname;

const regionSplashPath = path.join(here, "region_splash.txt");
const regionHarnessPath = path.join(here, "region_harness.txt");

const SP = "//#region src/splash.ts";
const HP = "//#region src/harness-updates.ts";

function fail(msg) {
  console.error("[repatch] FAIL: " + msg);
  process.exit(1);
}

if (!fs.existsSync(target)) fail(`target file not found: ${target}`);
if (!fs.existsSync(regionSplashPath)) fail(`region file missing: ${regionSplashPath}`);
if (!fs.existsSync(regionHarnessPath)) fail(`region file missing: ${regionHarnessPath}`);

const code = fs.readFileSync(target, "utf8");
const regionSplash = fs.readFileSync(regionSplashPath, "utf8").replace(/\r?\n$/, "");
const regionHarness = fs.readFileSync(regionHarnessPath, "utf8").replace(/\r?\n$/, "");

// 1) Idempotency check
if (code.includes(SP) && code.includes(HP) && code.includes("startHarnessUpdateMonitor")) {
  console.log("[repatch] already patched; nothing to do.");
  process.exit(0);
}
if (code.includes(SP) || code.includes(HP) || code.includes("startHarnessUpdateMonitor")) {
  console.warn("[repatch] WARNING: partially patched file detected. Refusing to touch it.");
  console.warn("            Restore a clean main.js first, then re-run.");
  process.exit(1);
}

let out = code;
const requireAnchor = (label, re) => {
  const m = re.exec(out);
  if (!m) fail(`anchor not found: ${label}`);
  return m;
};

// 2) Imports
// 2a) electron import
{
  const re = /^import \{ app(.*?) \} from "electron";/m;
  const m = requireAnchor("electron import", re);
  const extra = m[1] && m[1].trim() ? m[1] : "";
  const want = ["BrowserWindow", "Notification", "dialog", "nativeImage"];
  const have = new Set(extra.split(",").map((s) => s.trim()).filter(Boolean));
  const missing = want.filter((n) => !have.has(n));
  if (missing.length) {
    const joined = [extra, ...missing].map((s) => s.trim()).filter(Boolean).join(", ");
    out = out.replace(re, `import { app${joined ? ", " + joined : ""} } from "electron";`);
    console.log("[repatch] + electron import:", missing.join(", "));
  }
}
// 2b) node:child_process spawn + 2c) node:fs (both inserted after the electron import)
const missingImports = [];
if (!/import \{[^}]*spawn[^}]*\} from "node:child_process"/.test(out)) missingImports.push('import { spawn } from "node:child_process";');
if (!/import \{[^}]*readFileSync[^}]*\} from "node:fs"/.test(out)) missingImports.push('import { existsSync, readFileSync } from "node:fs";');
if (missingImports.length) {
  const anchor = requireAnchor("electron import line", /^import \{ app.*? \} from "electron";/m);
  const insert = missingImports.join("\n") + "\n";
  out = out.replace(anchor[0], anchor[0] + "\n" + insert.trimEnd() + "\n");
  console.log("[repatch] + imports:", missingImports.map((l) => l.split(" ")[2] + " " + l.split(" ")[3]).join(", "));
}

// 3) Insert splash + harness regions before the main entry function
// The region files already carry their own //#region ... //#endregion markers,
// so insert them verbatim (no extra marker prefix).
{
  const re = /(\/\*\* Start one Electron process and leave lifetime to the mounted desktop plugin\. \*\/\nasync function start\(\) \{)/;
  requireAnchor("start() comment", re);
  const block = `${regionSplash}\n\n${regionHarness}\n\n`;
  out = out.replace(re, `${block}$1`);
  console.log("[repatch] + splash + harness regions");
}

// 4) createSplashWindow call after whenReady
{
  const re = /(await app\.whenReady\(\);)/;
  requireAnchor("app.whenReady()", re);
  out = out.replace(re, `$1\n\tcreateSplashWindow(runtime);`);
  console.log("[repatch] + createSplashWindow(runtime) after whenReady");
}

// 5) closeSplashWindow + harness monitor after mountScheduled
{
  const re = /(\n\t\tawait runtime\.mountScheduled\(\(\) => \{\n\t\t\tmarkDesktopProfileHealthy\(selectionStatePath, activeProfileName\);\n\t\t\}\);)/;
  const m = requireAnchor("mountScheduled block", re);
  const insert = `${m[1]}\n\t\tcloseSplashWindow();\n\t\tstartHarnessUpdateMonitor(runtime);`;
  out = out.replace(re, insert);
  console.log("[repatch] + closeSplashWindow + startHarnessUpdateMonitor after mountScheduled");
}

// 6) closeSplashWindow in the boot catch block
{
  const re = /(\n\t} catch \(cause\) \{\n\t\tprocess\.stderr\.write\(`\$\{BIN_NAME\}: \$\{cause)/;
  const m = requireAnchor("boot catch block", re);
  out = out.replace(re, `${m[1].slice(0, m[1].indexOf("\n\t\tprocess.stderr"))}\n\t\tcloseSplashWindow();${m[1].slice(m[1].indexOf("\n\t\tprocess.stderr"))}`);
  console.log("[repatch] + closeSplashWindow in boot catch");
}

// 7) Backup + write + syntax check
{
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = `${target}.repatch-pre-${stamp}.bak`;
  fs.writeFileSync(backup, code, "utf8");
  fs.writeFileSync(target, out, "utf8");
  console.log(`[repatch] backup written: ${backup}`);
  console.log(`[repatch] patched ${target}`);
}

{
  const check = spawnSync(process.execPath, ["--check", target], { encoding: "utf8" });
  if (check.status !== 0) {
    console.error("[repatch] SYNTAX CHECK FAILED - restoring backup? No: check manually.");
    console.error(check.stderr);
    process.exit(2);
  }
  console.log("[repatch] syntax check OK");
}
console.log("[repatch] done. Restart DSH Desktop to apply.");
