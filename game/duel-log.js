'use strict';
// Duel logs as JSON files.

const LOG_FORMAT = 'botarena-duel-log/1';

/** A full duel log with its hash, as JSON text. */
function exportDuelLog(log) {
  return JSON.stringify({ format: LOG_FORMAT, hash: hashDuelLog(log), log }, null, 2);
}

/**
 * Read a duel log back. The file is not trusted: only its seed, bot names and bids are used. The
 * engine settles all 60 orders again from those, and the result must match the file's hash.
 */
function importDuelLog(text) {
  let file;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('This file is not JSON.');
  }
  if (file?.format !== LOG_FORMAT) throw new Error(`This is not a duel log: "format" should be "${LOG_FORMAT}".`);
  const { seed, bots, steps } = file.log ?? {};
  if (!isSeed(seed)) throw new Error('The log has no valid seed.');
  if (!Array.isArray(steps) || steps.length !== 2 * RULES.orders) throw new Error(`The log should hold ${2 * RULES.orders} orders.`);
  const log = runDuel(seed, recordedBot(bots?.a, steps, 'a'), recordedBot(bots?.b, steps, 'b'));
  const hash = hashDuelLog(log);
  if (hash !== file.hash || JSON.stringify(log) !== JSON.stringify(file.log)) {
    throw new Error(`The log was changed: settling its bids again gives hash ${hash}, the file says ${String(file.hash).slice(0, 16)}.`);
  }
  return log;
}

/** A stand-in bot that hands in the bids a log recorded, one call after another. */
function recordedBot(bot, steps, side) {
  if (typeof bot?.id !== 'string' || typeof bot?.name !== 'string') throw new Error('The log does not name its bots.');
  let call = 0;
  return {
    id: bot.id, name: bot.name,
    bid() {
      const { bid, verdict } = steps[call++]?.[side] ?? {};
      if (verdict === 'crashed') throw new Error('recorded crash');
      return verdict === 'not-whole' ? NaN : bid;
    },
  };
}

function isSeed(seed) {
  return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;
}
