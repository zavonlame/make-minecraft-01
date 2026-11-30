<!-- Role: introduces Skyfall Isle — the twist, the run, controls, screenshot scenes and hand-in steps. -->
# Skyfall Isle

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/zavonlame/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/zavonlame/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A side-view voxel sandbox on a small isle adrift in a twilit sky, played from the keyboard and the mouse
in a desktop browser. Dig blocks, build with what you dug, tunnel into the dark underside, and climb back
out — while the isle's rim quietly gives way beneath you.

## The twist: nothing floats

Weight is not what keeps this world together; connectivity is. A block stands only while a chain of solid
blocks links it to the **Skyheart**, the amber crystal at the isle's middle. That one rule cuts both ways:

- Place a block with nothing solid beside it and it has nothing to hold on to: the build is refused and the
  ghost of it drops into the sky.
- When the crumble takes a block, everything that block was holding goes with it. Build a span out over
  the void and the far end can fall away while you are still standing on it.
- Two of the five sunshards already hang in open air, where the isle broke away around them. The only way
  to reach those is to build a catwalk out and hope the edge outlasts you.

A good build is therefore a load-bearing one: short spans, thick supports, and a route home before the
crack under your feet opens.

## How to play

1. **Mine the five sunshards.** Two hang past the rim with nothing under them; three are buried in the
   ashbrick, best found by digging down from the surface.
2. **Carry each one to the Skyheart** at the middle of the isle. Stand close and the heart takes it
   automatically, one shard at a time; the five sockets in the HUD fill as it does.
3. **Build only against solid ground.** A block needs a solid neighbour or it will not hold, and a span
   with nothing under it is a span waiting to fall.

Falling below the isle ends the run. **Enter** starts a fresh isle from the title, win and lose cards.

## The run

Mining is a wind-up, not an instant bite: hold the button and the target block cracks in stages before it
breaks, so a mis-aimed dig can be corrected. The **isle integrity** meter in the HUD counts how much of the
isle is still standing; it turns hot when the edge is close.

Every shard delivered makes the crumble faster. A delivery now answers with a low warning rumble, then
tears a visible ring of edge blocks loose and drops whatever they were holding — the more shards the heart
has, the wider that ring. Five fed shards make the heart whole and win the run; fall and the skyfall takes
you and your shard with it.

The clock and your best run are kept in the browser. A run can also be pinned with a seed: `?seed=7` or
`?seed=anyword`, which is hashed into the same space.

## Controls

| Input | What it does |
| --- | --- |
| `A` `D` / arrows | run along the isle |
| `W` / `Space` | jump — tap for a short hop, hold for a high one |
| Left click | mine the block under the cursor (hold to wind up and crack it in stages) |
| Right click | build the block in the chosen slot |
| `1` – `4`, mouse wheel, `Q` `E` | puffstone, ashbrick, cloudglass, bloommoss |
| `P` / `Esc` | pause (the run stops, menu and all) |
| `↑` `↓` / `W` `S` | choose a pause-menu row while paused |
| `Enter` | confirm the selected pause row |
| `M` | mute (remembered for the tab) |
| `V` | master volume — cycles 40%, 70%, 100% (remembered for the tab) |
| `R` | restart |

Reach is five tiles: the cursor brackets a block you can mine, and shows a ghost of the block you would
place. The title screen carries a short how-to-play panel and a keyboard legend; both hide as soon as a
run starts.

A few handling details worth knowing before the first run:

- **Jump buffer.** Press jump a hair before landing and the jump still fires, spent the instant the feet
  touch down.
- **Slope slide.** Taking a one-tile step up at a run carries a short slide instead of killing the momentum.
- **Mining swing.** The pickaxe arm swings for every dig, so a held block is visibly being worked.
- **Safety net.** One sparse row of cloudglass hangs below the isle. It catches a fall once per run and
  hauls you back beside the heart; the tile that caught you breaks.

## Play it

```sh
node serve.ts            # serves game/ on http://localhost:8080
node serve.ts --port 9000
```

There is no build step, no install and no network request: `game/index.html` loads only its own ES modules,
and every sound is synthesised with WebAudio. The server revalidates the page on every load, briefly caches
the modules behind an ETag (repeat loads answer `304`), gzips text files when the browser accepts it, and
answers `GET /health` with `ok` and `GET /version` with the build name and version.

## Screenshots

`screenshots/` holds four real renders, staged with the game's own code and listed in `shots.json`: the
cover (the isle with the heart lit), the title screen, a hand-dug shaft with a buried shard, and a catwalk
out to a shard hanging over the void. Open `?shot=cover|title|mine|bridge&seed=7` to reproduce them.

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
MAKEFUN_OUTPUT_DIR=out node main.ts --verify   # every check, one summary line, writes nothing
MAKEFUN_OUTPUT_DIR=out node main.ts --dry-run  # every file that would be copied, writes nothing
```

`main.ts` copies `game/` and `screenshots/` into the output directory and writes `dossier.json` from them
with `vendor/makefun-game.ts` — the summary the judge reads. The dossier's source outline is stamped with
the packaging build (`skyfall-isle 2.0.0`, pass 2b). `--verify` runs the same validation and builds the
dossier in memory only, then reports the file and byte counts it would hand in. `--dry-run` prints every
destination path a real hand-in would write, without creating a single one.

## What changed in round 2

Round 1 rewrote every text file once: a role line at the top of each, tuning moved into `config.js`,
deterministic seeded scenes, packaging checks that fail loudly, a hand-in that verifies its own copy, and
copy that states the twist and the goal plainly.

Round 2 is a second, separate pass over the same files, aimed at feel and packaging:

- **Playing:** mining now throws chips and shows three stage pips; the walker leaves landing dust puffs and
gets extra coyote time after stepping off a ledge; deliveries add a floating "+1 shard" at the heart.
- **Camera and light:** a delivered shard gives a short screen shake, and the whole sky drifts from cool
violet toward amber as the heart fills.
- **Pause:** the pause screen is a real three-row menu (resume, restart, sound) and the simulation is fully
stopped, not merely hidden; it also carries a controls reminder and the elapsed time.
- **HUD:** a labelled elapsed clock, a gold tally, and clearer end cards — "You lit the beacon!" and
"The isle fell away." — with the run's numbers beneath.
- **Sound:** a quiet synthesised wind bed under every cue, volume cues rebalanced so a delivery is loudest,
and a mute choice that survives a reload of the tab.
- **World:** rare golden puffstone seams (worth bonus points in the run's tally) and a seeded island edge
that varies between seeds in crown height, girth and rim bites.
- **Packaging:** `main.ts --verify` for a no-write check of the dossier and files; `serve.ts` gains per-kind
Cache-Control headers and `GET /health`; the page gains an inline amber-crystal favicon; the title screen
puts the goal on its own plate so it reads in one glance; `shots.json` is reformatted again, same scenes.

## What changed in round 2a

Round 2a is a third pass over the same files:

- **Opening grace:** the rim holds still for the first two-and-a-half seconds of a run.
- **Walker shape:** the body squashes on a landing and stretches in flight, with dust reserved for firm
  landings only; the landing squash is drawn from the body's own impact speed.
- **Gold is findable:** at least one golden puffstone seam is sown into every isle, so the bonus is a reward
  rather than a lucky draw; the seams glint in the rock and have their own cue.
- **Edge variety:** one or two hanging spurs grow from the underside, seeded differently each isle.
- **Readable feedback:** a delivery sends two expanding rings of light from the heart; the HUD shows a compass
  to the nearest loose shard; the pause card lists the run's mined/built/lost totals and its seed.
- **Input:** `Q` and `E` cycle the hotbar, and losing focus clears queued slot, menu and action presses.
- **Sound:** a gold cue plus matching pause/resume acknowledgements, still with delivery as the loudest cue.
- **Packaging:** `main.ts --help`; `--verify` compares staged output by path and reports one total line;
  `serve.ts` sends ETags and answers `304`.
- **Page:** a no-JavaScript card and a preload hint for the entry module; `shots.json` is laid out one scene
  per line, same four scenes and query strings.

## What changed in round 2b

Round 2b is a fourth pass over the same text files, aimed at feel, clarity and packaging:

- **Frame:** a breathing inner vignette over the corner shade, cloud banks with their own slow drift on top
  of camera parallax, a ring pulsing out from the Skyheart, and the cloudglass net drawn in the dark.
- **Runner:** a jump press is spent the moment a landing is detected; a step up at speed becomes a short
  slide; the pickaxe arm swings through every dig.
- **Run:** a session win-streak, a red frame flash when the walker is two columns from a drop, and a restart
  that rebuilds every part of the isle without forgetting the session.
- **Net:** a sparse one-use safety row below the isle catches a fall and returns the walker to the heart.
- **Shards:** buried sites take a seed-driven nudge, so seeds differ; the pick cue rises with each shard.
- **Sound:** a low danger pulse when the crumble interval is short, and a master volume on `V`.
- **HUD:** a five-segment shard-progress bar, an always-on best-time line, a near-miss flash, and a restart
  hint on the lose card.
- **Packaging:** `main.ts --dry-run` and a dossier build stamp; `serve.ts` gains `GET /version` and gzip for
  text files with `Vary: Accept-Encoding`; the page gains a boot message and a title-screen keyboard legend;
  `shots.json` is reformatted again.

## Layout

```
game/index.html          the page: one canvas, one module, a no-JS card
game/src/main.js         boot, the fixed-step loop, title/play/pause/win/lose
game/src/game.js         the rules of a run: shards, feeding, crumble events, particles, camera
game/src/world.js        the block grid: generation, the support walk, the crumble clock, dig/place
game/src/player.js       the walker's body, collision and reach
game/src/render.js       sky, clouds, blocks, heart, shards, cracks, debris, the walker
game/src/hud.js          the overlay: shard pips, isle integrity, hotbar, title and end cards
game/src/audio.js        every sound, synthesised with WebAudio
game/src/shots.js        the four staged screenshot scenes
game/src/config.js       tuning: world size, palette, block table, walker, crumble pace
main.ts                  the hand-in: copies game/ and screenshots/, writes dossier.json
serve.ts                 a tiny static server for local play
vendor/makefun-game.ts   make.fun's dossier library, unchanged
```

## License

MIT — see [LICENSE](./LICENSE).
