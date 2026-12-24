'use strict';
// The duel engine: sealed-bid delivery orders. No DOM, no clock, no Math.random, so the
// same seed and the same two bots always give the same log.

const RULES = Object.freeze({
  orders: 30, capacity: 24, costPerUnit: 3,
  minSize: 1, maxSize: 5, minCeiling: 8, maxCeiling: 28,
});

/** 30 orders from a seed: size 1 to 5, price ceiling 8 to 28. */
function drawOrders(seed) {
  return Array.from({ length: RULES.orders }, (_, i) => ({
    size: seededInt(seed, i * 2, RULES.minSize, RULES.maxSize),
    ceiling: seededInt(seed, i * 2 + 1, RULES.minCeiling, RULES.maxCeiling),
  }));
}

/** Ask one bot for its sealed bid and check it against the rules. */
function askForBid(bot, order, capacity, ordersLeft) {
  const cost = order.size * RULES.costPerUnit;
  const state = Object.freeze({ size: order.size, ceiling: order.ceiling, cost, capacity, ordersLeft });
  let bid;
  try {
    bid = bot.bid(state);
  } catch {
    return { capacity, bid: null, verdict: 'crashed' };
  }
  if (bid === null || bid === undefined) return { capacity, bid: null, verdict: 'pass' };
  if (!Number.isSafeInteger(bid)) return { capacity, bid: null, verdict: 'not-whole' };
  let verdict = 'valid';
  if (order.size > capacity) verdict = 'no-capacity';
  else if (bid <= cost) verdict = 'too-low';
  else if (bid > order.ceiling) verdict = 'too-high';
  return { capacity, bid, verdict };
}

/** Lowest valid bid wins. On equal bids seat 1 wins. */
function settleOrder(a, b, seat1) {
  const aValid = a.verdict === 'valid';
  const bValid = b.verdict === 'valid';
  if (!aValid && !bValid) return { winner: null, reason: 'none' };
  if (!aValid || !bValid) return { winner: aValid ? 'a' : 'b', reason: 'only' };
  if (a.bid === b.bid) return { winner: seat1, reason: 'tie' };
  return { winner: a.bid < b.bid ? 'a' : 'b', reason: 'lowest' };
}

/** Play 30 orders twice, seats swapped, and return the full duel log (60 steps). */
function runDuel(seed, botA, botB) {
  const orders = drawOrders(seed);
  const score = { a: 0, b: 0 };
  const steps = [];
  for (const round of [1, 2]) {
    const seat1 = round === 1 ? 'a' : 'b';
    const capacity = { a: RULES.capacity, b: RULES.capacity };
    orders.forEach((order, i) => {
      const ordersLeft = RULES.orders - i;
      const a = askForBid(botA, order, capacity.a, ordersLeft);
      const b = askForBid(botB, order, capacity.b, ordersLeft);
      const { winner, reason } = settleOrder(a, b, seat1);
      const cost = order.size * RULES.costPerUnit;
      const points = winner ? (winner === 'a' ? a : b).bid - cost : 0;
      if (winner) {
        capacity[winner] -= order.size;
        score[winner] += points;
      }
      steps.push({
        round, order: i + 1, size: order.size, ceiling: order.ceiling, cost, seat1,
        a, b, winner, reason, points, score: { ...score },
      });
    });
  }
  return {
    seed,
    bots: { a: { id: botA.id, name: botA.name }, b: { id: botB.id, name: botB.name } },
    steps,
    result: { ...score, winner: score.a === score.b ? 'draw' : score.a > score.b ? 'a' : 'b' },
  };
}

/** Short hash of a whole duel log: 32-bit FNV-1a over its JSON, 8 hex digits. Finds changes, not forgers. */
function hashDuelLog(log) {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(JSON.stringify(log))) h = Math.imul(h ^ byte, 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Why one side won or lost a step, in one or two sentences. */
function explainOrder(step, side, names) {
  const me = step[side];
  const other = side === 'a' ? 'b' : 'a';
  const left = `${me.capacity} capacity left`;
  if (step.winner === side) {
    const why = {
      lowest: `Won with ${me.bid}, below ${names[other]}'s ${step[other].bid}.`,
      only: `Won with ${me.bid}, the only valid bid.`,
      tie: `Won the tie at ${me.bid}: seat 1 goes first on equal bids.`,
    }[step.reason];
    return `${why} Earned ${me.bid} − ${step.cost} cost = ${step.points}.`;
  }
  const faults = {
    pass: `Passed with ${left}.`,
    crashed: 'The bot threw an error, which counts as a pass.',
    'not-whole': 'Returned something other than a whole number, so the bid is void.',
    'no-capacity': `Bid ${me.bid}, but the order needs ${step.size} and it has ${left}.`,
    'too-low': `Bid ${me.bid}, which is not above the cost of ${step.cost}.`,
    'too-high': `Bid ${me.bid}, over the ceiling of ${step.ceiling}.`,
    valid: step.reason === 'tie'
      ? `Lost the tie at ${me.bid}: ${names[other]} has seat 1 this round.`
      : `Lost: ${me.bid} is above ${names[other]}'s ${step.winner && step[other].bid}.`,
  };
  return `${faults[me.verdict]} ${whatWouldWin(step, side)}`;
}

/** The highest bid that would have taken a lost order, if any. */
function whatWouldWin(step, side) {
  if (step.size > step[side].capacity) {
    return step[side].verdict === 'no-capacity' ? 'It could not win this one.' : `The order needs ${step.size}, so it could not bid.`;
  }
  let best = step.ceiling;
  if (step.winner) best = step[step.winner].bid - (step.seat1 === side ? 0 : 1);
  if (best <= step.cost) return step.winner ? 'No valid bid could have beaten that.' : 'No valid bid exists: the ceiling is not above cost.';
  return `A bid of ${best} would have won ${best - step.cost}.`;
}

/** A whole number from min to max, fixed by (seed, n). */
function seededInt(seed, n, min, max) {
  let h = Math.imul(seed ^ 0x5bd1e995, 0x9e3779b1) ^ Math.imul(n + 1, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h = (h ^ (h >>> 15)) >>> 0;
  return min + (h % (max - min + 1));
}
