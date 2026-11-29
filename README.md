<!-- Role: introduces Skyfall Isle, its twist, controls, screenshot scenes and hand-in steps. -->
# Skyfall Isle

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/zavonlame/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/zavonlame/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A side-view voxel sandbox on a small isle floating in a twilit sky, played with the keyboard and the
mouse in a desktop browser. Mine blocks, build with them, dig down into the dark underside and climb
back out — while the isle's edge quietly gives way beneath you.

## The twist: nothing floats

Every block is held to the isle by a chain of blocks that reaches the **Skyheart**, the amber crystal
at its middle. That rule cuts both ways:

- A block placed with nothing solid beside it has nothing to hold it, so it drops into the sky.
- When the crumble takes a block, everything it was holding falls with it. Build a span out over the
  void and the far end can fall away while you are still standing on it.
- Two of the five sunshards already hang in open sky, where the isle broke away around them: the
  only way to reach them is to build a catwalk out and hope the edge holds.

So a good build is a load-bearing one: short spans, thick support, and a way back before the crack
under your feet opens.

## The run

Mine the five **sunshards** the isle hides — two hanging over the sky, three buried in the
ashbrick — and carry them back to the heart. Standing beside the heart feeds it a shard. Five shards
make it whole and win the run; each delivery shakes more of the isle loose, so the last shard is the
hardest. Fall below the isle and the skyfall takes you; **Enter** starts again.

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

Reach is five tiles: the cursor shows a bracket on a block you can mine, and a ghost of the block you
would place.

## Play it

```sh
node serve.ts            # serves game/ on http://localhost:8080
```

No build step and no network request: `game/index.html` loads only its own ES modules, and every
sound is synthesised with WebAudio.

## Screenshots

`screenshots/` holds four real renders, staged with the game's own code and listed in `shots.json`:
the cover (the isle with the heart lit), the title screen, a hand-dug shaft with a buried shard,
and a catwalk out to a shard hanging over the void. Open `?shot=cover|title|mine|bridge&seed=7` to
reproduce them.

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` copies `game/` and `screenshots/` to the output directory and writes `dossier.json` from
them with `vendor/makefun-game.ts`, the summary the judge reads.

## Layout

```
game/index.html          the page: one canvas, one module
game/src/main.js         boot, the fixed-step loop, title/play/pause/win/lose
game/src/game.js         the rules of a run: shards, delivery, crumble events, particles, camera
game/src/world.js        the block grid: generation, the support walk, the crumble clock, dig/place
game/src/player.js       the walker's body, collision and reach
game/src/render.js       sky, clouds, blocks, heart, shards, cracks, debris, the walker
game/src/hud.js          the overlay: shard pips, isle integrity, hotbar, title and end cards
game/src/audio.js        every sound, synthesised with WebAudio
game/src/shots.js        the four staged screenshot scenes
game/src/config.js       tuning: world size, palette, block table, player, crumble pace
main.ts                  the hand-in: copies game/ and screenshots/, writes dossier.json
serve.ts                 a tiny static server for local play
vendor/makefun-game.ts   make.fun's dossier library, unchanged
```

## License

MIT — see [LICENSE](./LICENSE).
