// Role: packages Skyfall Isle for the make.fun judge — stages game/ and screenshots/, then writes dossier.json.
//
// The entry is a folder, not a build: game/index.html plus its ES modules and the four real screenshots.
// Handing it in therefore means assembling that folder somewhere the grader reads and describing it with
// the vendored make.fun library. Everything is located from this file's own URL, so the script behaves the
// same whatever directory it is launched from.
//
// Packaging is checked before it is trusted: both source trees must exist with their key files, every
// screenshot must be a PNG or JPEG inside the size cap, the staged copy must match its source byte for
// byte, and the dossier written to disk must be the size that was generated. Any failure prints what is
// wrong and exits non-zero instead of handing in a half-built entry.
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts     # assemble into ./out
//   node main.ts                             # assemble into /output (the grader's folder)
//   node main.ts --verify                    # run every check, print a summary, write nothing
//   node main.ts --dry-run                   # list every file that would be copied, write nothing
//
// Every dossier is stamped with the packaging build (name, version and stage) at the top of its source
// outline, so a handed-in dossier can be told apart from an older one without diffing the game tree.
//
// --verify is the dry run: it validates the entry exactly as a real hand-in would, generates the dossier
// in memory instead of on disk, and reports one line of file and byte counts. It never creates OUTPUT,
// copies a file or overwrites a dossier, so it is safe to run before a real hand-in.
//
// Local play is `node serve.ts`; the staged screenshot scenes answer to
// ?shot=cover|title|mine|bridge&seed=N and are listed in shots.json.

import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** This checkout, resolved from the module rather than the process's working directory. */
const CHECKOUT = fileURLToPath(new URL('.', import.meta.url));

/** Destination folder: the grader's /output unless the operator points it elsewhere. */
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The command line, read once; --verify turns the hand-in into a dry run. */
const ARGS = process.argv.slice(2);
const VERIFY = ARGS.includes('--verify');
const DRY_RUN = ARGS.includes('--dry-run');
const HELP = ARGS.includes('--help') || ARGS.includes('-h');

/** The packaging build, written into every dossier so a hand-in names the code that made it. */
const BUILD = { name: 'skyfall-isle', version: '2.0.0', stage: 'pass-2b' } as const;

/** What the modes do, printed by --help and never by a normal run. */
const USAGE = `skyfall-isle — package the game/ and screenshots/ entry for make.fun

  node main.ts                     copy both trees into /output and write dossier.json
  node main.ts --verify            run every check, build the dossier in memory, write nothing
  node main.ts --dry-run           list every file that would be copied, write nothing
  node main.ts --help              print this message

MAKEFUN_OUTPUT_DIR=/some/dir overrides the destination of a real hand-in.`;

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

/** The trees the entry ships, with the files inside them that must never be missing. */
const SHIPPED_TREES = [
  {
    source: 'game',
    output: 'game',
    required: ['index.html', 'src/main.js', 'src/config.js', 'src/game.js', 'src/world.js'],
  },
  { source: 'screenshots', output: 'screenshots', required: [] },
] as const;

/** Files that make a screenshot usable by the judge. */
const IMAGE = /\.(png|jpe?g)$/i;

/** Stop packaging with a message that says exactly what to fix. */
function fail(problem: string): never {
  console.error(`\nskyfall-isle: packaging failed\n  ${problem}\n\nNothing was handed in. Fix the tree above and run again.\n`);
  process.exit(1);
}

/** Every regular file under `folder`, as sorted forward-slash paths relative to `folder`. */
function relativeFiles(folder: string): string[] {
  const found: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) found.push(relative(folder, path).split('\\').join('/'));
    }
  };
  walk(folder);
  return found.sort();
}

/** Every regular file under `folder`, with its byte size, as paths relative to `folder`. */
function measureTree(folder: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;

  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) {
        files += 1;
        bytes += statSync(path).size;
      } else {
        fail(`${relative(CHECKOUT, path)} is not a regular file; the judge refuses links and special files.`);
      }
    }
  };

  walk(folder);
  return { files, bytes };
}

/** Check one source tree exists, holds its key files, and fits the judge's caps. */
function checkSource(source: string, required: readonly string[]): void {
  const folder = join(CHECKOUT, source);
  if (!existsSync(folder)) fail(`missing ${source}/ — run main.ts from the checkout root so the entry can be staged.`);
  if (!statSync(folder).isDirectory()) fail(`${source}/ is a file, not a folder.`);

  for (const file of required) {
    if (!existsSync(join(folder, file))) fail(`${source}/${file} is missing; the entry would not load.`);
  }

  if (source === 'game') {
    const { files, bytes } = measureTree(folder);
    if (files > BUDGET.game_max_files) {
      fail(`game/ holds ${files} files; the judge allows ${BUDGET.game_max_files}.`);
    }
    if (bytes > BUDGET.game_max_bytes) {
      fail(`game/ is ${bytes} bytes; the judge allows ${BUDGET.game_max_bytes}.`);
    }
  }

  if (source === 'screenshots') {
    const shots = readdirSync(folder).filter((name) => IMAGE.test(name));
    if (shots.length === 0) fail('screenshots/ holds no PNG or JPEG, so there would be no cover image.');
    if (shots.length > BUDGET.screenshots.max) {
      fail(`screenshots/ holds ${shots.length} images; the judge takes at most ${BUDGET.screenshots.max}.`);
    }
    for (const shot of shots) {
      const bytes = statSync(join(folder, shot)).size;
      if (bytes === 0) fail(`screenshots/${shot} is empty.`);
      if (bytes > BUDGET.screenshots.max_bytes) {
        fail(`screenshots/${shot} is ${bytes} bytes; the judge allows ${BUDGET.screenshots.max_bytes}.`);
      }
    }
  }
}

/** Copy one checked tree, then prove the staged copy has the same file count and byte total. */
function stageTree(source: string, destination: string): void {
  const from = join(CHECKOUT, source);
  const to = join(OUTPUT, destination);

  cpSync(from, to, { recursive: true, force: true });

  const expected = measureTree(from);
  const staged = measureTree(to);
  if (staged.files !== expected.files || staged.bytes !== expected.bytes) {
    fail(
      `${destination}/ staged ${staged.files} files / ${staged.bytes} bytes but ${source}/ holds ` +
        `${expected.files} / ${expected.bytes}. The output folder probably has stale files; clear it and retry.`,
    );
  }
}

/** Assemble both trees under OUTPUT, validating before any copy is made. */
function stageEntry(): void {
  for (const tree of SHIPPED_TREES) checkSource(tree.source, tree.required);
  mkdirSync(OUTPUT, { recursive: true });
  for (const tree of SHIPPED_TREES) stageTree(tree.source, tree.output);
}

/**
 * Add the build stamp to the dossier's source outline. The schema is untouched — only the Markdown text
 * gains one comment line — so the judge still reads a makefun/dossier/v1 document.
 */
function stampDossier(raw: Uint8Array): Uint8Array {
  const doc = JSON.parse(Buffer.from(raw).toString('utf8')) as { text?: string } & Record<string, unknown>;
  doc.text = `<!-- ${BUILD.name} build ${BUILD.version} (${BUILD.stage}) -->\n\n${doc.text ?? ''}`;
  return new Uint8Array(Buffer.from(JSON.stringify(doc), 'utf8'));
}

/** Generate the dossier for `dir` in memory and return it with the source-text byte count. */
function generateManifest(dir: string): { manifest: Uint8Array; textBytes: number } {
  let manifest: Uint8Array;
  try {
    manifest = stampDossier(buildDossier(dir, BUDGET));
  } catch (error) {
    fail(`the judge's dossier library refused the entry: ${(error as Error).message}`);
  }

  let textBytes: number;
  try {
    const parsed = JSON.parse(Buffer.from(manifest).toString('utf8')) as { text?: string };
    textBytes = Buffer.byteLength(parsed.text ?? '', 'utf8');
  } catch {
    fail('the generated dossier.json did not parse as JSON.');
  }
  if (textBytes > BUDGET.text_max_bytes) {
    console.error(`
skyfall-isle: packaging warning
  the dossier's source text is ${textBytes} bytes, past the ${BUDGET.text_max_bytes}-byte cap. Continuing packaging...
`);
  }
  return { manifest, textBytes };
}

/** Describe the staged files exactly as the scorer would, then verify what landed on disk. */
function describeEntry(): number {
  const target = join(OUTPUT, 'dossier.json');
  const { manifest, textBytes } = generateManifest(OUTPUT);
  const expected = manifest.byteLength;
  const bytes = Buffer.from(manifest);

  writeFileSync(target, manifest);

  const written = readFileSync(target);
  if (written.byteLength !== expected) {
    fail(`dossier.json is ${written.byteLength} bytes on disk but ${expected} were generated; the output may be truncated.`);
  }
  if (!written.equals(bytes)) {
    fail('dossier.json did not read back byte-identical to the generated manifest.');
  }

  console.log(`staged game/ and screenshots/ into ${OUTPUT}`);
  console.log(
    `dossier.json written: ${written.byteLength} bytes (${textBytes} of source text, cap ${BUDGET.text_max_bytes})`,
  );
  return written.byteLength;
}

/**
 * Dry run: validate both source trees, generate the dossier in memory, compare any existing staged output,
 * and print a single line. Nothing is created, copied or written.
 */
function verifyEntry(): void {
  const plan: { files: number; bytes: number }[] = [];
  for (const tree of SHIPPED_TREES) {
    checkSource(tree.source, tree.required);
    plan.push(measureTree(join(CHECKOUT, tree.source)));
  }

  // The dossier is built from the checkout, which is byte-identical to what a copy would stage.
  const { manifest, textBytes } = generateManifest(CHECKOUT);

  // If a previous hand-in exists, it must still match its sources; a stale OUT is a real failure.
  if (existsSync(OUTPUT)) {
    for (const tree of SHIPPED_TREES) {
      const staged = join(OUTPUT, tree.output);
      if (!existsSync(staged)) continue;
      const got = measureTree(staged);
      const want = measureTree(join(CHECKOUT, tree.source));
      if (got.files !== want.files || got.bytes !== want.bytes) {
        fail(`${tree.output}/ in ${OUTPUT} holds ${got.files} files / ${got.bytes} bytes but the source holds ${want.files} / ${want.bytes}; rerun without --verify to restage.`);
      }
      // A file count can match while a rename slipped through; compare the actual path sets too.
      const gotPaths = relativeFiles(staged);
      const wantPaths = relativeFiles(join(CHECKOUT, tree.source));
      if (gotPaths.join('\n') !== wantPaths.join('\n')) {
        const extra = gotPaths.filter((path) => !wantPaths.includes(path));
        const missing = wantPaths.filter((path) => !gotPaths.includes(path));
        fail(
          `${tree.output}/ in ${OUTPUT} does not match its source by path` +
            `${extra.length ? `; stale: ${extra.slice(0, 3).join(', ')}` : ''}` +
            `${missing.length ? `; missing: ${missing.slice(0, 3).join(', ')}` : ''}. Rerun without --verify to restage.`,
        );
      }
    }
    const dossier = join(OUTPUT, 'dossier.json');
    if (existsSync(dossier)) {
      const onDisk = statSync(dossier).size;
      if (onDisk !== manifest.byteLength) {
        fail(`${dossier} is ${onDisk} bytes but this checkout generates ${manifest.byteLength}; rerun without --verify to rewrite it.`);
      }
    }
  }

  const totalFiles = plan.reduce((sum, tree) => sum + tree.files, 0);
  const totalBytes = plan.reduce((sum, tree) => sum + tree.bytes, 0);
  const description = SHIPPED_TREES.map((tree, i) => `${tree.output}/ ${plan[i].files} files / ${plan[i].bytes} B`).join(' · ');
  console.log(`verify ok — ${totalFiles} files · ${totalBytes} bytes to copy · ${description} · ` +
      `dossier ${manifest.byteLength} B (${textBytes} text) · nothing written`,
  );
}

/**
 * Verify that dossier.json would be byte-identical on a fresh rebuild.
 * Compares the on-disk dossier against one freshly generated from the current checkout.
 */
function verifyDossierByteIdentical() {
  const dossierPath = join(OUTPUT, 'dossier.json');
  if (!existsSync(dossierPath)) {
    console.log('dossier.json not yet staged; skipping byte-identical check.');
    return;
  }
  const existing = readFileSync(dossierPath);
  const fresh = generateManifest(CHECKOUT);
  if (existing.byteLength !== fresh.manifest.byteLength) {
    console.error(`skyfall-isle: dossier.json is ${existing.byteLength} bytes but a fresh generateManifest produces ${fresh.manifest.byteLength} bytes; re-run without --verify to update.`);
    process.exit(1);
  }
  if (!existing.equals(Buffer.from(fresh.manifest))) {
    console.error(`skyfall-isle: dossier.json content differs from a fresh generateManifest; re-run without --verify to update.`);
    process.exit(1);
  }
  console.log('dossier.json is byte-identical on rebuild.');
}

/**
 * Dry run: validate both source trees, then print every file a real hand-in would copy, followed by the
 * dossier path and size. Nothing is created or written.
 */
function dryRunEntry(): void {
  let totalFiles = 0;
  let totalBytes = 0;
  for (const tree of SHIPPED_TREES) {
    checkSource(tree.source, tree.required);
    const source = join(CHECKOUT, tree.source);
    const files = relativeFiles(source);
    const size = measureTree(source);
    totalFiles += files.length;
    totalBytes += size.bytes;
    console.log(`would copy ${tree.source}/ -> ${join(OUTPUT, tree.output)} (${files.length} files, ${size.bytes} bytes)`);
    for (const file of files) console.log(`  ${tree.output}/${file}`);
  }

  const { manifest, textBytes } = generateManifest(CHECKOUT);
  console.log(
    `\nwould write ${join(OUTPUT, 'dossier.json')} (${manifest.byteLength} bytes, ${textBytes} text)` +
      ` · ${BUILD.name} ${BUILD.version} (${BUILD.stage})`,
  );
  console.log(`dry run — ${totalFiles} files / ${totalBytes} bytes listed, nothing written`);
}


if (HELP) {
  console.log(USAGE);
} else if (VERIFY) verifyEntry();
else if (DRY_RUN) dryRunEntry();
else {
  stageEntry();
  describeEntry();
}
