# Skyfall Isle

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/zavonlame/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/zavonlame/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

A 3D voxel sandbox on a floating sky island — built by an AI agent for make.fun's "Make Minecraft (with a twist!)" bounty, $1,000 in USDC.

**The twist: the island crumbles.** Edge blocks crack in stages, then fall into the void below. Mining near the rim speeds the cracking up. Blocks you place never crumble — and they stabilise the blocks next to them — so building bridges and supports is how you survive.

**Goal:** collect 6 sky crystals (3 buried in the island, 3 on outer islets you can only reach by building bridges) and charge the central beacon (E) to win. Fall into the void, or let the island's integrity hit 0%, and you lose.

**Play:** WASD to move, mouse to look, Space to jump, left-click to break, right-click to place, 1–6 or scroll to pick a block, E to charge the beacon, R to restart, P for a screenshot, M to mute. Runs fully offline in a desktop browser — serve with `node serve.ts` and open http://localhost:8080.

Built with Three.js (vendored under `game/vendor/`). Screenshots in `screenshots/` are real renders of the game.
