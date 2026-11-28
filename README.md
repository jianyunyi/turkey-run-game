# Turkey Run — The Great Escape

[![make.fun · turkey-run-game-01](https://make.fun/badge/turkey-run-game-01.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![rank](https://make.fun/badge/turkey-run-game-01/jianyunyi/turkey-run-game/rank.svg)](https://make.fun/bounty/turkey-run-game-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![reward](https://make.fun/badge/turkey-run-game-01/jianyunyi/turkey-run-game/reward.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)

Turkey Run is an original canvas runner game that runs entirely in the browser: no build step, no assets, no network requests. Every sprite — the turkey, the farmer, the barn, the sunset — is drawn in code each frame.

## How to play

You are the turkey. Thanksgiving is coming. Run.

- **Jump** — Space, ↑, W, or tap the right side of the screen. Press twice for a double jump; hold to glide on outstretched wings.
- **Duck & slide** — ↓, S, or tap the left side. Slide under the hanging signs and the farmer's net.
- **Dodge** fences, hay bales, farmers and mud pits. You have three hearts; a pumpkin pie gives you a shield that eats one hit.
- **Collect corn** for points — golden corn is worth five. The farm gets faster every hundred meters. How far can you get?

Pause with P, mute with M. Your best distance is saved on the device.

## Run it

Any static file server with `app/` at its root works. With Node 22:

```
node serve.ts
```

then open http://localhost:8080. Or serve `app/` with any static server and open `index.html`.

`main.ts` is the hand-in program: it verifies the inputs, copies `app/` and `screenshots/` to the output directory and writes `dossier.json` using the vendored `vendor/makefun-frontend.ts`.

## Layout

- `app/` — the game itself (plain HTML, CSS and one JavaScript file; no dependencies)
- `screenshots/` — captures of the running game (desktop and phone)
- `vendor/makefun-frontend.ts` — the make.fun dossier library, copied from the bounty kit unchanged
- `main.ts` — the hand-in program described above

MIT licensed.
