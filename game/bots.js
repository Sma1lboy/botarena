'use strict';
// The bot interface. A bot is { id, name, note, bid(state) }.
//   state = { size, ceiling, cost, capacity, ordersLeft }, frozen
//   return a whole number to bid, or null to pass
// A valid bid is above cost, at most ceiling, and only counts when size <= capacity.
// Keep bid() a pure function of state: no Math.random, no clock, no memory between calls.

const BOTS = new Map();

/** Add a bot to every picker in the app. The same id replaces the earlier bot. */
function registerBot(bot) {
  if (!bot || typeof bot.bid !== 'function') throw new TypeError('registerBot needs an object with a bid(state) function');
  if (typeof bot.id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(bot.id)) throw new TypeError('Bot id: 1 to 40 lowercase letters, digits or dashes');
  if (BOTS.get(bot.id)?.builtIn) throw new TypeError(`"${bot.id}" is a built-in bot. Pick another id`);
  const entry = { id: bot.id, name: String(bot.name || bot.id).slice(0, 24), note: String(bot.note || ''), bid: bot.bid, builtIn: false };
  BOTS.set(bot.id, entry);
  return entry;
}

/** What a state would earn per unit of capacity at full price. */
const marginPerUnit = (s) => (s.ceiling - s.cost) / s.size;

registerBot({
  id: 'sprint', name: 'Sprint',
  note: 'Bids 2 points per unit over cost on everything it can carry.',
  bid(s) {
    const bid = Math.min(s.ceiling, s.cost + 2 * s.size);
    return s.size <= s.capacity && bid > s.cost ? bid : null;
  },
});

registerBot({
  id: 'marge', name: 'Marge',
  note: 'Asks the full ceiling, and only on orders worth 6 or more per unit.',
  bid(s) {
    return s.size <= s.capacity && marginPerUnit(s) >= 6 ? s.ceiling : null;
  },
});

registerBot({
  id: 'konter', name: 'Konter',
  note: 'Expects a rival at the ceiling and bids a quarter of the margin under it.',
  bid(s) {
    if (s.size > s.capacity || marginPerUnit(s) < 5) return null;
    return s.ceiling - Math.ceil((s.ceiling - s.cost) / 4);
  },
});

/** The margin per unit worth holding out for: high while capacity is scarce, 0 once there is plenty. */
const holdOut = (s, start) => Math.max(0, start * (1 - s.capacity / (3 * s.ordersLeft)));

registerBot({
  id: 'taktik-v1', name: 'Taktik v1',
  note: 'Sets a floor from capacity and orders left, then bids exactly that floor.',
  bid(s) {
    const floor = holdOut(s, 8);
    if (s.size > s.capacity || s.ceiling <= s.cost || marginPerUnit(s) < floor) return null;
    return Math.max(s.cost + 1, s.cost + Math.ceil(floor * s.size));
  },
});

registerBot({
  id: 'taktik-v2', name: 'Taktik v2',
  note: 'Same floor as v1, but bids halfway between the floor and the ceiling.',
  bid(s) {
    const floor = holdOut(s, 8);
    if (s.size > s.capacity || s.ceiling <= s.cost || marginPerUnit(s) < floor) return null;
    return Math.max(s.cost + 1, Math.floor((s.cost + floor * s.size + s.ceiling) / 2));
  },
});

registerBot({
  id: 'zufall-fix', name: 'Zufall-fix',
  note: 'Pseudo-random price between cost and ceiling, from a fixed seed and the state.',
  bid(s) {
    if (s.size > s.capacity || s.ceiling <= s.cost) return null;
    const n = s.size + 8 * (s.ceiling + 32 * (s.capacity + 32 * s.ordersLeft));
    return seededInt(20261224, n, s.cost + 1, s.ceiling);
  },
});

for (const bot of BOTS.values()) bot.builtIn = true;
