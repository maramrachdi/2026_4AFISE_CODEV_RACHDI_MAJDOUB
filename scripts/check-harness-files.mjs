#!/usr/bin/env node
/**
 * Fails the build if any other AI coding harness left files in the repository.
 * OpenCode conventions only: AGENTS.md, opencode.json, .opencode/skills/**.
 */
import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();

const IGNORED_DIRS = new Set(["node_modules", ".git", ".next", "coverage", "out"]);
const FORBIDDEN_DIRS = new Set([".claude", ".cursor", ".gemini", ".roo", ".continue", ".aider"]);
const FORBIDDEN_FILES = new Set([
  "CLAUDE.md",
  "GEMINI.md",
  ".cursorrules",
  ".windsurfrules",
  "copilot-instructions.md",
  ".aider.conf.yml",
  ".aiderignore",
]);

const violations = [];

function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const absolute = join(directory, entry.name);
    const path = relative(ROOT, absolute).split(sep).join("/");

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      if (FORBIDDEN_DIRS.has(entry.name) || entry.name.startsWith(".aider")) {
        violations.push(`${path}/`);
        continue;
      }
      walk(absolute);
      continue;
    }

    if (FORBIDDEN_FILES.has(entry.name)) {
      violations.push(path);
    }
  }
}

walk(ROOT);

if (violations.length > 0) {
  console.error("Forbidden AI-harness files detected (OpenCode only):");
  for (const violation of violations) {
    console.error(`  - ${violation}`);
  }
  console.error("Delete these files and keep instructions in AGENTS.md / .opencode/skills/.");
  process.exit(1);
}

console.log("Harness guard: OK — no forbidden AI-harness files.");
