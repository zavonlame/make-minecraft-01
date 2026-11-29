// Role: packages Skyfall Isle for the make.fun judge — stages game/ and screenshots/, then writes dossier.json.
//
// The entry is a folder, not a build: game/index.html plus its ES modules and the four real screenshots.
// Handing it in therefore means assembling that folder somewhere the grader reads and describing it with
// the vendored make.fun library. Everything is located from this file's own URL, so the script behaves the
// same whatever directory it is launched from.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts     # assemble into ./out
//   node main.ts                             # assemble into /output (the grader's folder)
//
// Local play is `node serve.ts`; the staged screenshot scenes answer to
// ?shot=cover|title|mine|bridge&seed=N and are listed in shots.json.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** This checkout, resolved from the module rather than the process's working directory. */
const CHECKOUT = fileURLToPath(new URL('.', import.meta.url));

/** Destination folder: the grader's /output unless the operator points it elsewhere. */
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/**
 * The scorer's ceilings, copied from its gate.json. They exist so a submission that outgrows its budget
 * fails loudly here, at packaging time, instead of on the judge's side.
 */
const BUDGET = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

/** The trees the entry ships, as [source inside this checkout, folder name in the output]. */
const SHIPPED_TREES = [
  ['game', 'game'],
  ['screenshots', 'screenshots'],
] as const;

/** Make `folder` before anything is copied into it. */
function prepareFolder(folder: string): void {
  mkdirSync(folder, { recursive: true });
}

/** Copy one tree when it exists; a missing tree is skipped rather than fatal. */
function copyTree(source: string, destination: string): boolean {
  if (!existsSync(source)) return false;
  cpSync(source, destination, { recursive: true });
  return true;
}

/** Walk SHIPPED_TREES, creating the output folder and every missing tree along the way. */
function stageEntry(): void {
  prepareFolder(OUTPUT);
  prepareFolder(join(OUTPUT, 'screenshots'));
  for (const [sourceName, outputName] of SHIPPED_TREES) {
    copyTree(join(CHECKOUT, sourceName), join(OUTPUT, outputName));
  }
}

/** Describe the staged files exactly as the scorer would, and drop the manifest beside them. */
function describeEntry(): void {
  const manifest = buildDossier(OUTPUT, BUDGET);
  writeFileSync(join(OUTPUT, 'dossier.json'), manifest);
}

stageEntry();
describeEntry();
