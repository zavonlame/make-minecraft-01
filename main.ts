// Role: hands in the entry by copying game/ and screenshots/ to the output folder and writing dossier.json.
//
// Skyfall Isle ships as plain static files under game/: one HTML page plus its ES modules, loaded
// offline with no build step. This script is the only packaging step. It assembles a submission
// folder (the grader's /output, or MAKEFUN_OUTPUT_DIR when run elsewhere), copies the playable files
// and the real screenshots into it, then asks the untouched vendored make.fun library to describe
// the result as dossier.json — the manifest the judge reads and the scorer rebuilds byte for byte.
//
// Package a run with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play locally with `node serve.ts`; staged screenshot scenes live at
// ?shot=cover|title|mine|bridge&seed=N (see shots.json).

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** The checkout folder that holds this script beside game/ and screenshots/. */
const REPO_ROOT = dirname(fileURLToPath(import.meta.url));

/** Where the submission is assembled: the grader's /output, or a local override. */
const DESTINATION = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/**
 * Ceilings that mirror the scorer's own contract. Nothing here trims oversized input: each limit
 * is a budget the game and its screenshots must stay under, so keep them comfortably inside it.
 */
const SCORER_LIMITS = {
  /** Bytes of source text the dossier may quote. */
  text_max_bytes: 163840,
  /** The screenshot gate: how many, and how heavy each one may be. */
  screenshots: { max: 4, max_bytes: 262144 },
  /** The game-files gate: entries, total weight, and the longest path in UTF-8 bytes. */
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Create `dest` and copy `source` into it, but only when `source` is actually there. */
function mirror(source: string, dest: string): boolean {
  if (!existsSync(source)) return false;
  cpSync(source, dest, { recursive: true });
  return true;
}

/** Build the submission tree: the game itself first, then the screenshots if present. */
function assembleSubmission(): void {
  mkdirSync(DESTINATION, { recursive: true });
  mkdirSync(join(DESTINATION, 'screenshots'), { recursive: true });
  mirror(join(REPO_ROOT, 'game'), join(DESTINATION, 'game'));
  mirror(join(REPO_ROOT, 'screenshots'), join(DESTINATION, 'screenshots'));
}

/** Describe the files just copied and write the dossier beside them. */
function writeDossier(): void {
  const dossier = buildDossier(DESTINATION, SCORER_LIMITS);
  writeFileSync(join(DESTINATION, 'dossier.json'), dossier);
}

assembleSubmission();
writeDossier();
