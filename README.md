# botarena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Sma1lboy/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Sma1lboy/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

You wrote a bot, it lost, and you want to know which bid cost it the game. BotArena plays two bots against each other over 30 sealed-bid delivery orders, lets you step through every order to see why it was won or lost, and shows what changed between two versions of your bot.

![Taktik v2 against Konter, seed 308, order 26 of round 2](screenshots/1-arena.png)

## Run it

```sh
open game/index.html
```

Or double-click `game/index.html`. It is plain HTML, CSS and JavaScript: no build step, no server, no libraries, no network requests. Made for desktop Chrome.

## The game

- A duel has 30 orders. Each needs 1 to 5 capacity and pays at most 8 to 28 points. Each bot starts with 24 capacity.
- Both bots see the order and their own capacity, then each hands in one hidden whole-number bid, or passes.
- A bid is valid if it is above cost (3 points per unit), not above the ceiling, and the bot has the capacity.
- The lowest valid bid wins. On equal bids, seat 1 wins. If nobody has a valid bid, nobody gets the order.
- The winner spends the capacity and earns its bid minus the cost.
- The same 30 orders are then played again with the seats swapped and 24 fresh capacity each. The higher total wins, equal totals are a draw.

## The screens

| Screen | What you do there |
| --- | --- |
| Arena | Pick two bots and a seed, then play, pause or step. The left and right arrow keys step, space plays. |
| Replay | Open a duel by seed or from a file, step to any order, read why each bot won or lost it and what bid would have won. "Next loss" jumps to the next order a bot lost. |
| Leaderboard | Every pair of bots over a range of seeds, 3 points for a win and 1 for a draw. Each head-to-head cell opens a replay. |
| Compare versions | Version X and version Y against the same three opponents on the same seeds, with every order that ended differently. |
| Build a bot | The bot interface, a box to try a bot in, and duel log export and import. |

The address holds the whole state, so `game/index.html#replay?a=taktik-v2&b=konter&seed=308&step=49` always opens the same order of the same duel.

## The bot interface

A bot is an object with a `bid(state)` function:

```js
registerBot({
  id: 'my-bot',          // lowercase letters, digits, dashes
  name: 'My bot',
  note: 'Undercuts the ceiling by 3 on small orders.',
  bid(state) {
    const { size, ceiling, cost, capacity, ordersLeft } = state;
    if (size > capacity || size > 3) return null; // pass
    const bid = ceiling - 3;
    return bid > cost ? bid : null;
  },
});
```

| Field | Meaning |
| --- | --- |
| `size` | Capacity the order needs, 1 to 5 |
| `ceiling` | Highest price the order pays, 8 to 28 |
| `cost` | `size * 3` |
| `capacity` | What your bot has left |
| `ordersLeft` | Orders still to come in this round, this one included |

Return a whole number to bid or `null` to pass. An error, or any other value, counts as no bid. The same state must always give the same answer, so no `Math.random`, no clock and no memory between calls.

## Add a bot

To try one, paste it into Build a bot and press Load bot. It joins every bot list until you reload.

To keep it, add the `registerBot` call to the end of `game/bots.js`. To compare two versions, register both under different ids, such as `my-bot-v1` and `my-bot-v2`.

The built-in bots are Sprint (low bids, high volume), Marge (full price or nothing), Konter (a quarter of the margin under the ceiling), Taktik v1 and v2 (a price floor that follows capacity and orders left) and Zufall-fix (pseudo-random from a fixed seed).

## Same seed, same log

The engine uses no clock and no `Math.random`. The 8-digit hash is FNV-1a over the full log, so a single changed bid changes it. "Run again and compare" in Replay plays the duel a second time and compares the hashes. Importing a log settles its recorded bids again and refuses the file if the result or the hash differs. The hash finds changes; it is not a signature.

```sh
node --test test.mjs
```

This checks 900 duels against a second copy of the rules, runs 1,800 duels in two separate copies of the app and compares their logs, and tries to import edited logs.

## Files

- `game/engine.js`: orders from a seed, bid checks, the duel, the hash, the reasons
- `game/bots.js`: `registerBot` and the built-in bots
- `game/duel-log.js`: `exportDuelLog` and `importDuelLog`
- `game/league.js`: `runLeaderboard` and `compareVersions`
- `game/app.js`, `game/styles.css`: the screens
- `main.ts`: writes `game/`, `screenshots/` and `dossier.json` to `/output` for make.fun
- `vendor/makefun-game.ts`: make.fun's own dossier library, unchanged, from the bounty's kit

MIT license.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
