'use strict';
// The five screens. Everything shown comes from runDuel, runLeaderboard or compareVersions.
// Text reaches the page through textContent only, so a bot or an imported log cannot add markup.

const DEFAULTS = { a: 'taktik-v2', b: 'konter', seed: 308 };
const LAST = 2 * RULES.orders;
const finished = []; // duels opened this session, newest first
let current = null; // { log, imported } behind Arena and Replay
let timer = 0;

// ---- small helpers ----

function el(tag, props = {}, ...children) {
  const svg = ['svg', 'g', 'rect', 'line', 'path', 'text', 'circle'].includes(tag);
  const node = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, '');
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}
const button = (label, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, label);
const field = (label, control) => el('label', { class: 'field' }, el('span', {}, label), control);
const signed = (n, digits = 0) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(digits);
const seedRange = (first, count) => Array.from({ length: count }, (_, i) => (first + i) >>> 0);
const namesOf = (log) => (log.bots.a.name === log.bots.b.name
  ? { a: `${log.bots.a.name} (A)`, b: `${log.bots.b.name} (B)` }
  : { a: log.bots.a.name, b: log.bots.b.name });

function botPicker(selected) {
  return el('select', {}, [...BOTS.values()].map((bot) => el('option', { value: bot.id, selected: bot.id === selected }, bot.name)));
}
function numberInput(value, min, max) {
  return el('input', { type: 'number', value, min, max, step: 1, required: true, inputmode: 'numeric' });
}

/** Read a whole number from the address, or fall back. */
function wholeParam(params, key, fallback, min, max) {
  const raw = params.get(key);
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}
const botParam = (params, key, fallback) => BOTS.get(params.get(key)) ?? BOTS.get(fallback);
const go = (screen, params) => { location.hash = `${screen}?${new URLSearchParams(params)}`; };
let shown = null; // the address the page is drawn for
const keepAddress = (screen, params) => {
  history.replaceState(null, '', `#${screen}?${new URLSearchParams(params)}`);
  shown = location.hash;
};

// ---- the duel view shared by Arena and Replay ----

function openDuel(params) {
  if (current && (params.size === 0 || (params.has('imported') && current.imported))) return current;
  const a = botParam(params, 'a', current?.log.bots.a.id ?? DEFAULTS.a) ?? BOTS.get(DEFAULTS.a);
  const b = botParam(params, 'b', current?.log.bots.b.id ?? DEFAULTS.b) ?? BOTS.get(DEFAULTS.b);
  const seed = wholeParam(params, 'seed', current?.log.seed ?? DEFAULTS.seed, 0, 0xffffffff);
  return remember({ log: runDuel(seed, a, b), imported: false });
}

function remember(duel) {
  duel.hash = hashDuelLog(duel.log);
  current = duel;
  const known = finished.findIndex((d) => d.hash === duel.hash);
  if (known >= 0) finished.splice(known, 1);
  finished.unshift(duel);
  finished.length = Math.min(finished.length, 12);
  return duel;
}

const duelAddress = ({ log, imported }, step) => (imported
  ? { imported: 1, step }
  : { a: log.bots.a.id, b: log.bots.b.id, seed: log.seed, step });

/** Seed and hash, large enough to read off a screenshot. */
function duelIdentity(duel) {
  return el('dl', { class: 'identity' },
    el('div', {}, el('dt', {}, 'Seed'), el('dd', {}, String(duel.log.seed))),
    el('div', {}, el('dt', {}, 'Log hash'), el('dd', {}, duel.hash)));
}

/** One bot: name, seat, running score and the 24 cells of its cargo hold. */
function botPanel(log, index, side) {
  const step = log.steps[Math.max(0, index - 1)];
  const fresh = index === 0;
  const spent = !fresh && step.winner === side ? step.size : 0;
  const left = fresh ? RULES.capacity : step[side].capacity - spent;
  const cells = Array.from({ length: RULES.capacity }, (_, i) => el('i', { class: i < left ? 'full' : i < left + spent ? 'spent' : '' }));
  return el('section', { class: `bot ${side}` },
    el('h2', {}, namesOf(log)[side]),
    el('p', { class: 'score' }, String(fresh ? 0 : step.score[side])),
    el('div', { class: 'hold', 'aria-hidden': 'true' }, cells),
    el('p', { class: 'meta' }, `${left} of ${RULES.capacity} left`, el('span', {}, step.seat1 === side ? 'Seat 1, wins ties' : 'Seat 2')));
}

/** The price ruler: cost, ceiling and both sealed bids of one order on a 0 to 28 scale. */
function priceRuler(step, names, sealed) {
  const x = (price) => 24 + (Math.max(0, Math.min(29, price)) * 592) / 29;
  const open = step.ceiling > step.cost;
  const parts = [
    el('rect', { class: 'band-shut', x: x(0), y: 78, width: x(29) - x(0), height: 34 }),
    open && el('rect', { class: 'band-open', x: x(step.cost), y: 78, width: x(step.ceiling) - x(step.cost), height: 34 }),
    ...Array.from({ length: 30 }, (_, p) => el('line', { class: 'tick', x1: x(p), x2: x(p), y1: p % 5 ? 104 : 98, y2: 112 })),
    el('line', { class: 'limit', x1: x(step.cost), x2: x(step.cost), y1: 72, y2: 118 }),
    el('line', { class: 'limit', x1: x(step.ceiling), x2: x(step.ceiling), y1: 72, y2: 118 }),
  ];
  // Cost and ceiling can sit next to each other, so their labels lean away from one another.
  const costFirst = step.cost <= step.ceiling;
  parts.push(
    el('text', { class: 'limit-label', x: x(step.cost) + (costFirst ? -7 : 7), y: 95, 'text-anchor': costFirst ? 'end' : 'start' }, `cost ${step.cost}`),
    el('text', { class: 'limit-label', x: x(step.ceiling) + (costFirst ? 7 : -7), y: 95, 'text-anchor': costFirst ? 'start' : 'end' }, `ceiling ${step.ceiling}`),
  );
  for (const side of ['a', 'b']) {
    const { bid, verdict } = step[side];
    const top = side === 'a' ? 6 : 132;
    const at = sealed || bid === null ? 320 : Math.max(68, Math.min(572, x(bid)));
    const won = !sealed && step.winner === side;
    const label = sealed ? 'sealed' : bid === null ? { pass: 'pass', crashed: 'error', 'not-whole': 'void' }[verdict] : String(bid);
    const state = sealed ? 'sealed' : won ? 'won' : verdict === 'valid' ? 'lost' : 'void';
    parts.push(el('g', { class: `envelope ${side} ${state}` },
      !sealed && bid !== null && el('line', { class: 'pin', x1: x(bid), x2: x(bid), y1: side === 'a' ? 58 : 112, y2: side === 'a' ? 78 : 132 }),
      el('rect', { x: at - 44, y: top, width: 88, height: 52, rx: 3 }),
      sealed && el('path', { d: `M${at - 44} ${top + 2}l44 27l44 -27` }),
      !sealed && el('text', { class: 'bid', x: at, y: top + 37, 'text-anchor': 'middle' }, label)));
  }
  const spoken = sealed ? 'Bids are sealed.' : ['a', 'b'].map((s) => `${names[s]}: ${step[s].bid ?? step[s].verdict}`).join('. ');
  return el('svg', { class: 'ruler', viewBox: '0 0 640 190', role: 'img', 'aria-label': `Cost ${step.cost}, ceiling ${step.ceiling}. ${spoken}` }, parts);
}

/** One line on what happened, or on what is about to. */
function headline(log, index) {
  const names = namesOf(log);
  if (index === 0) return el('p', { class: 'headline' }, 'Both bids are sealed. Press Play or step forward to open them.');
  const step = log.steps[index - 1];
  const text = step.winner
    ? `${names[step.winner]} wins at ${step[step.winner].bid} and earns ${step.points}`
    : 'No valid bid, so nobody delivers';
  const why = { lowest: 'lowest valid bid', only: 'only valid bid', tie: 'seat 1 wins the tie', none: '' }[step.reason];
  return el('p', { class: `headline ${step.winner ?? ''}` }, el('strong', {}, text), why && el('span', {}, why));
}

function finalResult(log) {
  const names = namesOf(log);
  const { a, b, winner } = log.result;
  return el('p', { class: `final ${winner}` }, winner === 'draw' ? `Draw, ${a} all` : `${names[winner]} wins the duel ${Math.max(a, b)} to ${Math.min(a, b)}`);
}

function duelStage(duel, index) {
  const { log } = duel;
  const step = log.steps[Math.max(0, index - 1)];
  return el('div', { class: 'stage' },
    botPanel(log, index, 'a'),
    el('section', { class: 'order' },
      el('h1', {}, `Order ${step.order} of ${RULES.orders}`, el('span', {}, step.round === 1 ? 'Round 1 of 2' : 'Round 2, seats swapped')),
      el('p', { class: 'meta' }, `Needs ${step.size} capacity, pays up to ${step.ceiling}, costs ${step.cost}`),
      priceRuler(step, namesOf(log), index === 0),
      headline(log, index)),
    botPanel(log, index, 'b'),
    index === LAST && finalResult(log));
}

/** 60 bars, one per order: up for bot A, down for bot B, as tall as the points earned. Click to jump. */
function duelTimeline(log, index, jump) {
  const peak = Math.max(1, ...log.steps.map((s) => s.points));
  const names = namesOf(log);
  const bars = el('div', { class: 'timeline', 'aria-hidden': 'true' }, log.steps.map((s, i) => {
    const bar = el('i', { class: s.winner ?? 'none', style: `--h:${s.winner ? Math.max(0.12, s.points / peak) : 0}` });
    const title = `Round ${s.round}, order ${s.order}: ${s.winner ? `${names[s.winner]} earned ${s.points}` : 'nobody'}`;
    return el('b', { class: `${i + 1 === index ? 'now' : ''} ${i >= index ? 'ahead' : ''} ${i === RULES.orders ? 'swap' : ''}`, title, onclick: () => jump(i + 1) }, bar);
  }));
  return el('figure', {}, el('figcaption', {}, el('span', {}, `Round 1. Points per order: ${names.a} up, ${names.b} down`), el('span', {}, 'Round 2, same orders with seats swapped')), bars);
}

/** Transport buttons, slider and arrow keys around a stage that redraws on every step. */
function duelPlayer(screen, duel, start, { why = () => [], jumps = () => [], below = () => [] }) {
  let index = start;
  const stage = el('div');
  const slider = el('input', { type: 'range', min: 0, max: LAST, 'aria-label': 'Orders settled', oninput: () => show(Number(slider.value)) });
  const strip = el('div');
  const reasons = el('div');
  const jumpButtons = el('div', { class: 'jumps' });
  const more = el('div', { class: 'more' });
  const speed = el('select', {}, [['1400', 'Slow'], ['750', 'Normal'], ['200', 'Fast']].map(([v, t]) => el('option', { value: v, selected: v === '750' }, t)));
  speed.addEventListener('change', () => { if (timer) play(); });
  const playButton = button('Play', () => (timer ? pause() : play()), { class: 'primary' });
  const back = button('Step back', () => show(index - 1));
  const forward = button('Step forward', () => show(index + 1));

  function pause() {
    clearInterval(timer);
    timer = 0;
    playButton.textContent = index === LAST ? 'Play again' : 'Play';
  }
  function play() {
    clearInterval(timer);
    if (index === LAST) draw(0);
    timer = setInterval(() => { draw(index + 1); if (index === LAST) pause(); }, Number(speed.value));
    playButton.textContent = 'Pause';
  }
  function draw(next) {
    index = Math.max(0, Math.min(LAST, next));
    stage.replaceChildren(duelStage(duel, index));
    strip.replaceChildren(duelTimeline(duel.log, index, show));
    slider.value = index;
    slider.setAttribute('aria-valuetext', `${index} of ${LAST} orders settled`);
    back.disabled = index === 0;
    forward.disabled = index === LAST;
    reasons.replaceChildren(...why(index));
    jumpButtons.replaceChildren(...jumps(index, show));
    more.replaceChildren(...below(index, show));
    keepAddress(screen, duelAddress(duel, index));
  }
  function show(next) {
    draw(next);
    pause();
  }
  show(index);
  const keys = (event) => {
    if (event.target.closest('input, select, textarea, button, a') || event.metaKey || event.ctrlKey || event.altKey) return;
    const act = { ArrowLeft: () => show(index - 1), ArrowRight: () => show(index + 1), ' ': () => (timer ? pause() : play()) }[event.key];
    if (act) { event.preventDefault(); act(); }
  };
  return {
    keys,
    nodes: [stage, reasons, el('div', { class: 'transport' }, back, playButton, forward, field('Speed', speed), jumpButtons), strip, slider, more],
  };
}

/** Bot A, bot B and a seed. */
function duelForm(screen, duel, label, step) {
  const a = botPicker(duel.log.bots.a.id);
  const b = botPicker(duel.log.bots.b.id);
  const seed = numberInput(duel.log.seed, 0, 0xffffffff);
  return el('form', {
    class: 'setup',
    onsubmit: (event) => {
      event.preventDefault();
      go(screen, { a: a.value, b: b.value, seed: seed.value, step });
      route();
    },
  },
  field('Bot A', a), field('Bot B', b), field('Seed', seed),
  el('button', { class: 'primary' }, label),
  button('Random seed', () => { seed.value = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000; }));
}

// ---- screens ----

function arenaScreen(params) {
  const duel = openDuel(params);
  const player = duelPlayer('arena', duel, wholeParam(params, 'step', 0, 0, LAST), {
    below: (index) => [
    el('p', {}, el('a', { href: `#replay?${new URLSearchParams(duelAddress(duel, Math.max(1, index)))}` }, 'Open this duel in Replay'), ' to see why each order was won or lost.'),
    ],
  });
  return {
    keys: player.keys,
    nodes: [el('div', { class: 'bar' }, duelForm('arena', duel, 'Start duel', 0), duelIdentity(duel)), ...player.nodes],
  };
}

function replayScreen(params) {
  const duel = openDuel(params);
  const { log } = duel;
  const names = namesOf(log);
  const check = el('span', { class: 'check', role: 'status' });
  const rerun = () => {
    const [a, b] = [BOTS.get(log.bots.a.id), BOTS.get(log.bots.b.id)];
    if (!a || !b) check.textContent = 'One of these bots is not loaded, so only its recorded bids were settled again.';
    else {
      const again = hashDuelLog(runDuel(log.seed, a, b));
      check.textContent = again === duel.hash ? `Ran it again: same hash, ${again}.` : `Ran it again: the hash is now ${again}. A bot has changed or is not deterministic.`;
    }
  };
  const nextLoss = (side, index) => log.steps.findIndex((s, i) => i >= index && s.winner !== null && s.winner !== side) + 1;
  const player = duelPlayer('replay', duel, wholeParam(params, 'step', 1, 0, LAST), {
    why: (index) => (index === 0 ? [] : [el('div', { class: 'why' }, ['a', 'b'].map((side) => {
      const step = log.steps[index - 1];
      return el('section', { class: side },
        el('h2', {}, `Why ${names[side]} ${step.winner === side ? 'won' : step.winner ? 'lost' : 'got nothing'}`),
        el('p', {}, explainOrder(step, side, names)));
    }))]),
    jumps: (index, show) => ['a', 'b'].map((side) => button(`Next loss for ${names[side]}`, () => show(nextLoss(side, index)), { disabled: nextLoss(side, index) === 0 })),
    below: (index, show) => [stepTable(log, index, show)],
  });
  return {
    keys: player.keys,
    nodes: [
      el('div', { class: 'bar' }, duelIdentity(duel), el('div', { class: 'verify' }, button('Run again and compare', rerun), check)),
      ...player.nodes,
      el('section', { class: 'panel' }, el('h2', {}, 'Open another duel'), duelForm('replay', duel, 'Open replay', 1),
        el('ul', { class: 'recent' }, finished.map((d) => el('li', {}, button(
          `${namesOf(d.log).a} against ${namesOf(d.log).b}, seed ${d.log.seed}, ${d.log.result.a} to ${d.log.result.b}${d.imported ? ', imported' : ''}`,
          () => { current = d; go('replay', duelAddress(d, 1)); route(); },
        )))),
        logFileTools(duel)),
    ],
  };
}

let stepsOpen = false; // the table is redrawn on every step, so remember whether it was open

/** All 60 orders of a duel. */
function stepTable(log, index, jump) {
  const names = namesOf(log);
  const bid = (s, side) => el('td', { class: s.winner === side ? `won ${side}` : '' }, s[side].bid === null ? { pass: 'pass', crashed: 'error', 'not-whole': 'void' }[s[side].verdict] : String(s[side].bid), s[side].bid !== null && s[side].verdict !== 'valid' && el('small', {}, ' invalid'));
  return el('details', { class: 'steps', open: stepsOpen, ontoggle: (e) => { stepsOpen = e.target.open; } }, el('summary', {}, 'All 60 orders'),
    el('div', { class: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ['Round', 'Order', 'Size', 'Cost', 'Ceiling', names.a, names.b, 'Points', 'Score'].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, log.steps.map((s, i) => el('tr', { class: i + 1 === index ? 'now' : '' },
        el('td', {}, String(s.round)),
        el('td', {}, button(String(s.order), () => jump(i + 1), { class: 'link', 'aria-label': `Go to round ${s.round}, order ${s.order}` })),
        [s.size, s.cost, s.ceiling].map((v) => el('td', {}, String(v))),
        bid(s, 'a'), bid(s, 'b'),
        el('td', {}, s.winner ? `+${s.points}` : '0'),
        el('td', {}, `${s.score.a} : ${s.score.b}`)))))));
}

/** Download the open duel as JSON, or open one from a file. */
function logFileTools(duel) {
  const status = el('p', { class: 'status', role: 'status' });
  const picker = el('input', {
    type: 'file', accept: '.json,application/json',
    onchange: async () => {
      const [file] = picker.files;
      if (!file) return;
      try {
        const log = importDuelLog(await file.text());
        remember({ log, imported: true });
        go('replay', { imported: 1, step: 1 });
        route();
      } catch (error) {
        status.textContent = error.message;
      }
      picker.value = '';
    },
  });
  const save = () => {
    const url = URL.createObjectURL(new Blob([exportDuelLog(duel.log)], { type: 'application/json' }));
    el('a', { href: url, download: `duel-${duel.log.seed}-${duel.hash}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = `Exported the log with hash ${duel.hash}.`;
  };
  return el('div', { class: 'files' }, button(`Export seed ${duel.log.seed}, ${namesOf(duel.log).a} against ${namesOf(duel.log).b}`, save), field('Import a log', picker), status);
}

function leaderboardScreen(params) {
  const first = wholeParam(params, 'from', 1, 0, 0xffffffff);
  const count = wholeParam(params, 'seeds', 10, 1, 200);
  const bots = [...BOTS.values()];
  const table = runLeaderboard(bots, seedRange(first, count));
  const from = numberInput(first, 0, 0xffffffff);
  const many = numberInput(count, 1, 200);
  const duels = (bots.length * (bots.length - 1) / 2) * count;
  const top = Math.max(1, ...table.map((r) => r.points));
  return {
    nodes: [
      el('div', { class: 'bar' },
        el('div', {}, el('h1', {}, 'Leaderboard'), el('p', { class: 'meta' }, `${duels} duels: every pair, ${count} ${count === 1 ? 'seed' : 'seeds'} from ${first}, both seat orders. A win is 3 points, a draw 1.`)),
        el('form', { class: 'setup', onsubmit: (e) => { e.preventDefault(); go('leaderboard', { from: from.value, seeds: many.value }); route(); } },
          field('First seed', from), field('Seeds', many), el('button', { class: 'primary' }, 'Run league'))),
      el('div', { class: 'scroll' }, el('table', { class: 'league' },
        el('thead', {}, el('tr', {}, ['', 'Bot', 'Won', 'Drawn', 'Lost', 'Points', 'Average score'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, table.map((r, i) => el('tr', {},
          el('td', { class: 'rank' }, String(i + 1)),
          el('th', { scope: 'row' }, r.bot.name),
          el('td', {}, String(r.wins)), el('td', {}, String(r.draws)), el('td', {}, String(r.losses)),
          el('td', { class: 'points', style: `--w:${r.points / top}` }, String(r.points)),
          el('td', {}, r.average.toFixed(1))))))),
      el('h2', {}, 'Head to head'),
      el('p', { class: 'meta' }, `Wins, draws and losses of the bot on the left. Pick a cell to replay seed ${first}.`),
      el('div', { class: 'scroll' }, el('table', { class: 'matrix' },
        el('thead', {}, el('tr', {}, el('th', {}), table.map((r) => el('th', { scope: 'col' }, r.bot.name)))),
        el('tbody', {}, table.map((r) => el('tr', {}, el('th', { scope: 'row' }, r.bot.name),
          table.map((c) => {
            const rec = r.against.get(c.bot.id);
            if (!rec) return el('td', { class: 'self' });
            const tone = rec.wins > rec.losses ? 'better' : rec.wins < rec.losses ? 'worse' : '';
            return el('td', { class: tone }, el('a', { href: `#replay?${new URLSearchParams({ a: r.bot.id, b: c.bot.id, seed: first, step: 1 })}` }, `${rec.wins}-${rec.draws}-${rec.losses}`));
          })))))),
      el('h2', {}, 'How each bot bids'),
      el('dl', { class: 'notes' }, table.map((r) => el('div', {}, el('dt', {}, r.bot.name), el('dd', {}, r.bot.note)))),
    ],
  };
}

function compareScreen(params) {
  const x = botParam(params, 'x', 'taktik-v1');
  const y = botParam(params, 'y', 'taktik-v2');
  const rivals = ['sprint', 'marge', 'zufall-fix'].map((id, i) => botParam(params, `r${i + 1}`, id));
  const first = wholeParam(params, 'from', 1, 0, 0xffffffff);
  const count = wholeParam(params, 'seeds', 10, 1, 50);
  const pick = { x: botPicker(x.id), y: botPicker(y.id), r1: botPicker(rivals[0].id), r2: botPicker(rivals[1].id), r3: botPicker(rivals[2].id), from: numberInput(first, 0, 0xffffffff), seeds: numberInput(count, 1, 50) };
  const problem = el('p', { class: 'status', role: 'alert' });
  const form = el('form', {
    class: 'setup',
    onsubmit: (event) => {
      event.preventDefault();
      if (new Set([pick.r1.value, pick.r2.value, pick.r3.value]).size < 3) { problem.textContent = 'Pick three different opponents.'; return; }
      go('compare', Object.fromEntries(Object.entries(pick).map(([k, input]) => [k, input.value])));
      route();
    },
  }, field('Version X', pick.x), field('Version Y', pick.y), field('Opponent 1', pick.r1), field('Opponent 2', pick.r2), field('Opponent 3', pick.r3), field('First seed', pick.from), field('Seeds', pick.seeds),
  el('button', { class: 'primary' }, 'Compare'), problem);

  const report = compareVersions(x, y, rivals, seedRange(first, count));
  const changedTotal = report.duels.reduce((n, d) => n + d.changed.length, 0);
  const summary = (label, bot, sum) => el('tr', {}, el('th', { scope: 'row' }, el('span', { class: 'tag' }, label), bot.name),
    [sum.wins, sum.draws, sum.losses, sum.points].map((v) => el('td', {}, String(v))), el('td', {}, sum.average.toFixed(1)));
  const diff = (key, digits, lowerIsBetter) => {
    const d = report.y[key] - report.x[key];
    return el('td', { class: d === 0 || lowerIsBetter === null ? '' : (d > 0) !== lowerIsBetter ? 'better' : 'worse' }, signed(d, digits));
  };

  const list = el('div');
  const cells = new Map();
  const choose = (duel) => {
    for (const [d, cell] of cells) cell.setAttribute('aria-pressed', String(d === duel));
    list.replaceChildren(changedOrders(duel, x, y));
  };
  const matrix = el('table', { class: 'matrix' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Seed'), rivals.map((rival) => el('th', { scope: 'col' }, rival.name)))),
    el('tbody', {}, seedRange(first, count).map((seed) => el('tr', {}, el('th', { scope: 'row' }, String(seed)),
      rivals.map((rival) => {
        const d = report.duels.find((duel) => duel.opponent === rival && duel.seed === seed);
        const flipped = d.x.result.winner !== d.y.result.winner;
        const cell = button(signed(d.delta), () => choose(d), { class: flipped ? 'flipped' : '', 'aria-label': `${rival.name}, seed ${seed}: margin ${signed(d.delta)}${flipped ? ', different winner' : ''}` });
        cells.set(d, cell);
        return el('td', { class: d.delta > 0 ? 'better' : d.delta < 0 ? 'worse' : '' }, cell);
      })))));
  const flips = report.duels.filter((d) => d.x.result.winner !== d.y.result.winner);
  choose([...(flips.length ? flips : report.duels)].sort((p, q) => Math.abs(q.delta) - Math.abs(p.delta))[0]);

  return {
    nodes: [
      el('h1', {}, `${x.name} or ${y.name}?`),
      el('p', { class: 'meta' }, `Each played ${report.duels.length} duels: the same 3 opponents, the same ${count} ${count === 1 ? 'seed' : 'seeds'}. ${changedTotal} orders ended differently.`),
      el('div', { class: 'master' },
        el('div', { class: 'detail' },
          el('div', { class: 'scroll' }, el('table', { class: 'league versus' },
            el('thead', {}, el('tr', {}, ['Version', 'Won', 'Drawn', 'Lost', 'Points', 'Average'].map((h) => el('th', { scope: 'col' }, h)))),
            el('tbody', {}, summary('X', x, report.x), summary('Y', y, report.y),
              el('tr', { class: 'diff' }, el('th', { scope: 'row' }, 'Difference'), diff('wins', 0, false), diff('draws', 0, null), diff('losses', 0, true), diff('points', 0, false), diff('average', 1, false))))),
          list),
        el('section', { class: 'picker' },
          el('h2', {}, 'Margin, Y minus X'),
          el('div', { class: 'scroll' }, matrix),
          el('p', { class: 'meta' }, 'Pick a duel to list its changed orders. An outline marks a different winner.'))),
      el('section', { class: 'panel' }, el('h2', {}, 'Change the comparison'), form),
    ],
  };
}

/** The orders of one duel that ended differently for version Y than for version X. */
function changedOrders(duel, x, y) {
  const rival = duel.opponent;
  const outcome = (s) => (s.winner === 'a' ? `won at ${s.a.bid}, +${s.points}` : s.winner === 'b' ? `lost to ${s.b.bid}` : 'nobody won');
  const cell = (bot, s, index) => el('td', { class: s.winner ? `won ${s.winner}` : '' },
    el('a', { href: `#replay?${new URLSearchParams({ a: bot.id, b: rival.id, seed: duel.seed, step: index + 1 })}` }, outcome(s)));
  const score = (r) => `${r.a} to ${r.b}`;
  return el('section', { class: 'changed' },
    el('h2', {}, `${duel.changed.length} changed orders against ${rival.name}, seed ${duel.seed}`),
    duel.changed.length > 0 && el('div', { class: 'scroll' }, el('table', {},
      el('thead', {}, el('tr', {}, ['Round', 'Order', 'Size', 'Ceiling', `X, ${score(duel.x.result)}`, `Y, ${score(duel.y.result)}`].map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, duel.changed.map((c) => el('tr', {},
        [c.x.round, c.x.order, c.x.size, c.x.ceiling].map((v) => el('td', {}, String(v))),
        cell(x, c.x, c.index), cell(y, c.y, c.index)))))),
    el('p', { class: 'meta' }, 'Each result opens that order in Replay.'));
}

const SAMPLE_BOT = `registerBot({
  id: 'my-bot',
  name: 'My bot',
  note: 'Undercuts the ceiling by 3 on small orders.',
  bid(state) {
    const { size, ceiling, cost, capacity, ordersLeft } = state;
    if (size > capacity || size > 3) return null; // pass
    const bid = ceiling - 3;
    return bid > cost ? bid : null;
  },
});
`;

function buildScreen() {
  const code = el('textarea', { spellcheck: 'false', rows: 14, 'aria-label': 'Bot code' });
  code.value = SAMPLE_BOT;
  const status = el('p', { class: 'status', role: 'status' });
  const load = async () => {
    try {
      const added = await loadBotCode(code.value);
      const bot = added.at(-1);
      const steady = [1, 2, 3].every((seed) => hashDuelLog(runDuel(seed, bot, BOTS.get('sprint'))) === hashDuelLog(runDuel(seed, bot, BOTS.get('sprint'))));
      const { result } = runDuel(DEFAULTS.seed, bot, BOTS.get('sprint'));
      status.replaceChildren(
        `${bot.name} is in every bot list until you reload the page. Against Sprint on seed ${DEFAULTS.seed} it scores ${result.a} to ${result.b}. `,
        el('a', { href: `#arena?${new URLSearchParams({ a: bot.id, b: 'sprint', seed: DEFAULTS.seed, step: 0 })}` }, 'Watch that duel'),
        steady ? '' : ' Warning: two runs of the same seed differ, so this bot is not deterministic.');
    } catch (error) {
      status.textContent = error.message;
    }
  };
  const file = el('input', { type: 'file', accept: '.js,text/javascript', onchange: async () => { if (file.files[0]) { code.value = await file.files[0].text(); load(); } file.value = ''; } });
  const rows = [
    ['size', 'Capacity the order needs, 1 to 5'],
    ['ceiling', 'Highest price the order pays, 8 to 28'],
    ['cost', 'size × 3. A bid must be above this'],
    ['capacity', 'What your bot has left, 24 at the start of each round'],
    ['ordersLeft', 'Orders still to come, this one included: 30 down to 1'],
  ];
  return {
    nodes: [
      el('h1', {}, 'Build a bot'),
      el('p', { class: 'lead' }, 'A bot is an object with a bid(state) function. It gets what it can see of one order and returns a whole number to bid, or null to pass.'),
      el('div', { class: 'split' },
        el('section', {}, el('h2', {}, 'What bid(state) receives'),
          el('table', { class: 'fields' }, el('tbody', {}, rows.map(([k, v]) => el('tr', {}, el('th', { scope: 'row' }, el('code', {}, k)), el('td', {}, v))))),
          el('h2', {}, 'Rules the engine holds it to'),
          el('ul', {}, ['The lowest valid bid wins. On equal bids seat 1 wins, and the seats swap for round 2.', 'The winner spends the capacity and earns its bid minus the cost.', 'A bid at or below cost, over the ceiling or beyond capacity is void.', 'An error or anything that is not a whole number counts as no bid.', 'The same state must always give the same answer: no Math.random, no clock, no memory between calls.'].map((t) => el('li', {}, t)))),
        el('section', {}, el('h2', {}, 'Try one here'), code,
          el('div', { class: 'files' }, button('Load bot', load, { class: 'primary' }), field('Or open a .js file', file)), status,
          el('p', { class: 'meta' }, 'The code runs in this page, so only load bots you trust. To keep a bot, add the same registerBot call to the end of bots.js.'))),
      el('section', { class: 'panel' }, el('h2', {}, 'Duel logs'),
        el('p', {}, 'A log holds the seed, both bots, all 60 orders with both bids, and the hash. On import the bids are settled again and must give the same hash.'),
        logFileTools(openDuel(new URLSearchParams()))),
    ],
  };
}

/** Run bot code as a script of its own and return the bots it registered. */
function loadBotCode(text) {
  return new Promise((resolve, reject) => {
    const before = new Map(BOTS);
    const url = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    let failure = null;
    const onError = (event) => { failure ??= event.message; event.preventDefault(); };
    // From file://, Chrome reports errors thrown inside bots.js only as "Script error.", so note registerBot's own words.
    const register = registerBot;
    registerBot = (bot) => {
      try {
        return register(bot);
      } catch (error) {
        failure = error.message;
        throw error;
      }
    };
    window.addEventListener('error', onError);
    const done = () => {
      registerBot = register;
      window.removeEventListener('error', onError);
      URL.revokeObjectURL(url);
      script.remove();
      const added = [...BOTS.values()].filter((bot) => before.get(bot.id) !== bot);
      if (failure) reject(new Error(`The bot did not load. ${failure}`));
      else if (!added.length) reject(new Error('The code ran, but it never called registerBot.'));
      else resolve(added);
    };
    const script = el('script', { src: url, onload: done, onerror: () => { failure = 'The browser refused to run the script.'; done(); } });
    document.head.append(script);
  });
}

// ---- routing: #screen?params, so every duel, step and comparison has an address ----

const SCREENS = { arena: arenaScreen, replay: replayScreen, leaderboard: leaderboardScreen, compare: compareScreen, build: buildScreen };
let pressKey = null;

function route() {
  if (shown === location.hash) return;
  clearInterval(timer);
  timer = 0;
  const [name, query] = location.hash.slice(1).split('?');
  const key = Object.hasOwn(SCREENS, name) ? name : 'arena';
  const { nodes, keys } = SCREENS[key](new URLSearchParams(query));
  pressKey = keys ?? null;
  const screen = document.getElementById('screen');
  screen.className = key;
  screen.replaceChildren(...nodes);
  for (const link of document.querySelectorAll('nav a')) {
    if (link.hash === `#${key}`) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  shown = location.hash;
}
addEventListener('hashchange', route);
addEventListener('keydown', (event) => pressKey?.(event));
route();
