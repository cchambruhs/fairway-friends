import {validateRound} from './disc.mjs';

// Manual scorecard entry (owner only). Builds a round in the same shape as
// CardCast/CSV imports. Nothing is guessed: pars and every hole score must be
// typed in, and a player without a known username gets a provisional
// "manual:<name>" identity instead of being matched to someone by guess.

const normalize = s => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

function hash(s) {
  let n = 14695981039346656037n;
  for (const c of s) { n ^= BigInt(c.charCodeAt(0)); n = BigInt.asUintN(64, n * 1099511628211n); }
  return n.toString(16);
}

function parseNumberList(value, label) {
  const list = Array.isArray(value) ? value : String(value ?? '').split(/[\s,]+/).filter(Boolean);
  return list.map(v => {
    if (v === null || v === '-' || v === '') return null;
    const n = Number(v);
    if (!Number.isInteger(n)) throw new Error(`${label} must be whole numbers.`);
    return n;
  });
}

/**
 * @param {{course:string,layout?:string,date:string,pars:(number[]|string),players:{name:string,username?:string,scores:(number[]|string)}[]}} input
 * @param {{username:string,name:string}[]} knownPlayers saved crew, used only for exact username or unambiguous exact-name matches
 */
export function buildManualRound(input, knownPlayers = []) {
  if (!input || typeof input !== 'object') throw new Error('Enter the round details.');
  const course = String(input.course ?? '').trim();
  const layout = String(input.layout ?? '').trim() || 'Main';
  const date = String(input.date ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date)) throw new Error('Enter the round date and start time.');
  const pars = parseNumberList(input.pars, 'Pars');
  if (pars.some(p => p === null)) throw new Error('Every hole needs a par. Pars are never guessed.');
  if (!Array.isArray(input.players) || !input.players.length) throw new Error('Add at least one player.');
  if (input.players.length > 100) throw new Error('A card can hold at most 100 players.');

  const byName = new Map();
  for (const p of knownPlayers) {
    const key = normalize(p.name);
    byName.set(key, byName.has(key) ? null : p.username); // null marks an ambiguous name
  }
  const usernames = new Set(knownPlayers.map(p => p.username));

  const players = input.players.map(p => {
    const name = String(p?.name ?? '').trim();
    if (!name) throw new Error('Every player needs a name.');
    const typed = String(p?.username ?? '').trim().replace(/^@/, '');
    const isTeam = name.includes('+');
    let username;
    if (isTeam) username = 'team:' + normalize(name);
    else if (typed) username = typed;
    else if (byName.get(normalize(name))) username = byName.get(normalize(name));
    else username = 'manual:' + normalize(name);
    const scores = parseNumberList(p.scores, `Scores for ${name}`);
    if (scores.length !== pars.length) throw new Error(`${name} needs exactly ${pars.length} hole scores (use - for a hole not played).`);
    return {name, username, scores, isTeam, isGuest: false, known: usernames.has(username)};
  });

  const signature = JSON.stringify([normalize(course), normalize(layout), date, pars, players.map(p => [p.username, p.scores]).sort((a, b) => a[0].localeCompare(b[0]))]);
  const round = validateRound({
    id: 'manual_' + hash(signature),
    source: 'manual',
    course,
    layout,
    layoutKey: course + '|' + layout,
    date,
    pars,
    players: players.map(({known, ...p}) => p),
    importedAt: new Date().toISOString(),
  });
  return {round, provisionalNames: players.filter(p => !p.known && !p.isTeam).map(p => p.name)};
}

/** Saved rounds that already describe this course/layout at this start minute. */
export function findManualDuplicates(round, saved) {
  return saved.filter(r => r.id === round.id || (
    normalize(r.course) === normalize(round.course) &&
    normalize(r.layout) === normalize(round.layout) &&
    r.date.slice(0, 16) === round.date.slice(0, 16)
  ));
}
