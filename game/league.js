'use strict';
// Many duels at once: the round-robin table and the comparison of two bot versions.

/** Every pair of bots, every seed. Each duel already plays both seat orders. */
function runLeaderboard(bots, seeds) {
  const rows = new Map(bots.map((bot) => [bot.id, { bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, total: 0, against: new Map() }]));
  bots.forEach((botA, i) => {
    for (const botB of bots.slice(i + 1)) {
      for (const seed of seeds) {
        const { result } = runDuel(seed, botA, botB);
        tally(rows.get(botA.id), botB.id, result.a, result.b);
        tally(rows.get(botB.id), botA.id, result.b, result.a);
      }
    }
  });
  const table = [...rows.values()].map((row) => ({ ...row, average: row.played ? row.total / row.played : 0 }));
  return table.sort((x, y) => y.points - x.points || y.average - x.average || (x.bot.id < y.bot.id ? -1 : 1));
}

function tally(row, rivalId, mine, theirs) {
  const outcome = mine > theirs ? 'wins' : mine < theirs ? 'losses' : 'draws';
  const record = row.against.get(rivalId) ?? { wins: 0, draws: 0, losses: 0 };
  row.against.set(rivalId, record);
  record[outcome] += 1;
  row[outcome] += 1;
  row.played += 1;
  row.total += mine;
  row.points += outcome === 'wins' ? 3 : outcome === 'draws' ? 1 : 0;
}

/** Versions X and Y against the same opponents on the same seeds, with every order whose result changed. */
function compareVersions(botX, botY, opponents, seeds) {
  const duels = opponents.flatMap((opponent) => seeds.map((seed) => {
    const x = runDuel(seed, botX, opponent);
    const y = runDuel(seed, botY, opponent);
    const changed = x.steps.flatMap((sx, i) => {
      const sy = y.steps[i];
      return sx.winner === sy.winner && sx.points === sy.points ? [] : [{ index: i, x: sx, y: sy }];
    });
    return { opponent, seed, x, y, changed, delta: (y.result.a - y.result.b) - (x.result.a - x.result.b) };
  }));
  return { duels, x: sumUp(duels, 'x'), y: sumUp(duels, 'y') };
}

function sumUp(duels, version) {
  const results = duels.map((duel) => duel[version].result);
  const count = (winner) => results.filter((r) => r.winner === winner).length;
  const wins = count('a');
  const draws = count('draw');
  return { wins, draws, losses: count('b'), points: 3 * wins + draws, average: results.reduce((sum, r) => sum + r.a, 0) / results.length };
}
