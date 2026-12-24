// node --test test.mjs   (Node 22, nothing to install)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// The app is plain scripts, so load them the way the page does: one shared global scope.
function loadApp() {
  const context = vm.createContext({ TextEncoder });
  for (const file of ['engine', 'bots', 'duel-log', 'league']) {
    vm.runInContext(readFileSync(new URL(`./game/${file}.js`, import.meta.url), 'utf8'), context, { filename: `${file}.js` });
  }
  return vm.runInContext('({ RULES, BOTS, drawOrders, runDuel, settleOrder, hashDuelLog, exportDuelLog, importDuelLog, runLeaderboard, compareVersions, registerBot, explainOrder })', context);
}
const app = loadApp();
const bots = [...app.BOTS.values()];
const seeds = Array.from({ length: 200 }, (_, i) => i * 7919);

test('orders stay inside the brief and cover its whole range', () => {
  const orders = seeds.flatMap((seed) => app.drawOrders(seed));
  assert.equal(app.drawOrders(1).length, 30);
  assert.deepEqual([...new Set(orders.map((o) => o.size))].sort(), [1, 2, 3, 4, 5]);
  const ceilings = orders.map((o) => o.ceiling);
  assert.equal(Math.min(...ceilings), 8);
  assert.equal(Math.max(...ceilings), 28);
});

test('every step of every pairing follows the rules, checked without the engine', () => {
  for (const a of bots) for (const b of bots) for (const seed of seeds.slice(0, 25)) {
    const log = app.runDuel(seed, a, b);
    assert.equal(log.steps.length, 60);
    const score = { a: 0, b: 0 };
    let left;
    log.steps.forEach((s, i) => {
      if (i % 30 === 0) left = { a: 24, b: 24 };
      assert.equal(s.seat1, i < 30 ? 'a' : 'b');
      assert.deepEqual([s.size, s.ceiling], [log.steps[i % 30].size, log.steps[i % 30].ceiling]);
      const ok = (side) => s[side].bid !== null && s[side].bid > 3 * s.size && s[side].bid <= s.ceiling && s.size <= left[side];
      assert.deepEqual([s.a.capacity, s.b.capacity], [left.a, left.b]);
      const valid = ['a', 'b'].filter(ok).sort((p, q) => s[p].bid - s[q].bid || (p === s.seat1 ? -1 : 1));
      assert.equal(s.winner, valid[0] ?? null);
      if (s.winner) {
        left[s.winner] -= s.size;
        score[s.winner] += s[s.winner].bid - 3 * s.size;
      }
      assert.deepEqual({ ...s.score }, score);
      for (const side of ['a', 'b']) assert.doesNotMatch(app.explainOrder(s, side, { a: 'A', b: 'B' }), /undefined|null|NaN/);
    });
  }
});

test('same seed and bots give the same log, also in a fresh copy of the app', () => {
  const fresh = loadApp();
  const hashes = new Set();
  for (const a of bots) for (const b of bots) for (const seed of seeds.slice(0, 50)) {
    const one = app.runDuel(seed, a, b);
    const two = fresh.runDuel(seed, fresh.BOTS.get(a.id), fresh.BOTS.get(b.id));
    assert.equal(JSON.stringify(one), JSON.stringify(two));
    assert.equal(app.hashDuelLog(one), fresh.hashDuelLog(two));
    hashes.add(app.hashDuelLog(one));
  }
  assert.equal(hashes.size, 36 * 50);
});

test('a bot against itself always draws, because the seats are swapped', () => {
  for (const bot of bots) for (const seed of seeds) assert.equal(app.runDuel(seed, bot, bot).result.winner, 'draw');
});

test('bad bids never win: void, below cost, over ceiling, over capacity, crash', () => {
  const cases = { 'not-whole': () => 9.5, 'too-low': (s) => s.cost, 'too-high': (s) => s.ceiling + 1, crashed: () => { throw new Error('x'); }, pass: () => null };
  for (const [verdict, bid] of Object.entries(cases)) {
    const { steps, result } = app.runDuel(5, { id: 'x', name: 'X', bid }, app.BOTS.get('sprint'));
    assert.equal(result.a, 0);
    // ceiling + 1 can still be at or below cost, and that is reported first.
    assert.ok(steps.every((s) => s.a.verdict === (verdict === 'too-high' && s.ceiling + 1 <= s.cost ? 'too-low' : verdict)));
  }
  const greedy = app.runDuel(5, { id: 'x', name: 'X', bid: (s) => s.cost + 1 }, app.BOTS.get('marge'));
  assert.ok(greedy.steps.some((s) => s.a.verdict === 'no-capacity'));
});

test('a log survives export and import, and an edited one is refused', () => {
  const odd = { id: 'odd', name: 'Odd', bid: (s) => { if (s.size === 5) throw new Error('x'); return s.size === 4 ? 0.5 : s.cost + 1; } };
  for (const log of [app.runDuel(42, bots[0], bots[4]), app.runDuel(7, odd, bots[1])]) {
    const text = app.exportDuelLog(log);
    assert.equal(app.hashDuelLog(app.importDuelLog(text)), JSON.parse(text).hash);
    for (const edit of [(f) => { f.log.result.a += 1; }, (f) => { f.log.steps[3].a.bid = 9; }, (f) => { f.log.seed += 1; }, (f) => { f.hash = '00000000'; }, (f) => { f.log.steps.pop(); }, (f) => { delete f.log.bots; }]) {
      const file = JSON.parse(text);
      edit(file);
      assert.throws(() => app.importDuelLog(JSON.stringify(file)));
    }
  }
  assert.throws(() => app.importDuelLog('nope'), /not JSON/);
});

test('the league adds up, and comparing a version with itself changes nothing', () => {
  const table = app.runLeaderboard(bots, seeds.slice(0, 10));
  const sum = (key) => table.reduce((n, row) => n + row[key], 0);
  assert.equal(sum('played'), 15 * 10 * 2);
  assert.equal(sum('wins'), sum('losses'));
  for (const row of table) assert.equal(row.points, 3 * row.wins + row.draws);
  const same = app.compareVersions(bots[3], bots[3], bots.slice(0, 3), [1, 2, 3]);
  assert.ok(same.duels.length === 9 && same.duels.every((d) => d.changed.length === 0 && d.delta === 0));
  const two = app.compareVersions(bots[3], bots[4], bots.slice(0, 3), [1, 2, 3]);
  assert.ok(two.duels.some((d) => d.changed.length > 0));
});
