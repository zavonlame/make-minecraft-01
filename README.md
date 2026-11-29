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

- Place a block with nothing solid beside it and it has nothing to hold on to, so it drops into the sky.
- When the crumble takes a block, everything that block was holding goes with it. Build a span out over
  the void and the far end can fall away while you are still standing on it.
- Two of the five sunshards already hang in open air, where the isle broke away around them. The only way
  to reach those is to build a catwalk out and hope the edge outlasts you.

A good build is therefore a load-bearing one: short spans, thick supports, and a route home before the
crack under your feet opens.

## The run

Collect the five **sunshards** the isle hides — two hanging over the sky, three buried in the ashbrick —
and bring them back to the heart. Standing beside the heart feeds it one shard at a time. Five complete
shards make the heart whole and win the run. Every delivery shakes more of the isle loose, so the last
shard is the hardest. Fall below the isle and the skyfall takes you; **Enter** starts again.

The clock and your best run are kept in the browser.

## Controls

| Input | What it does |
| --- | --- |
| `A` `D` / arrows | run along the isle |
| `W` / `Space` | jump |
| Left click | mine the block under the cursor (hold to keep mining) |
| Right click | build the block in the chosen slot |
| `1` – `4`, mouse wheel | puffstone, ashbrick, cloudglass, bloommoss |
| `P` / `Esc` | pause |
| `M` | mute |
| `R` | restart |

Reach is five tiles: the cursor brackets a block you can mine, and shows a ghost of the block you would
place.

## Play it

```sh
node serve.ts            # serves game/ on http://localhost:8080
node serve.ts --port 9000
```

There is no build step and no network request: `game/index.html` loads only its own ES modules, and every
sound is synthesised with WebAudio.

## Screenshots

`screenshots/` holds four real renders, staged with the game's own code and listed in `shots.json`: the
cover (the isle with the heart lit), the title screen, a hand-dug shaft with a buried shard, and a catwalk
out to a shard hanging over the void. Open `?shot=cover|title|mine|bridge&seed=7` to reproduce them.

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` into the output directory and writes `dossier.json` from them
with `vendor/makefun-game.ts` — the summary the judge reads.

## Layout

```
game/index.html          the page: one canvas, one module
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
