#!/usr/bin/env node
// Offline preview and reconciliation for a UDisc CSV export. Uses the exact
// parser, validation and dedupe planner the import API uses. Writes nothing to
// any database.
//
// Usage:
//   node scripts/preview-udisc-csv.mjs <export.csv> [--existing data.json] [--aliases aliases.json] [--json out.json]
//
// --existing: {"rounds":[...],"players":[...]} as returned by the app's data API,
//             so duplicates against already-saved rounds are detected.
// --aliases:  {"CSV display name":"udiscUsername", ...}
import fs from 'node:fs';
import Papa from 'papaparse';
import {parseCsvRows} from '../lib/disc.mjs';
import {planCsvImport, buildPlayerAliases} from '../lib/csv-history.mjs';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.startsWith('--'));
const opt = name => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
if (!file) { console.error('Usage: node scripts/preview-udisc-csv.mjs <export.csv> [--existing data.json] [--aliases aliases.json] [--json out.json]'); process.exit(2); }

const text = fs.readFileSync(file, 'utf8');
const parsed = Papa.parse(text, {header: true, skipEmptyLines: 'greedy'});
if (parsed.errors.length) { console.error('Malformed CSV rows:', parsed.errors.slice(0, 5)); process.exit(1); }
const existing = opt('existing') ? JSON.parse(fs.readFileSync(opt('existing'), 'utf8')) : {rounds: [], players: []};
const explicit = opt('aliases') ? JSON.parse(fs.readFileSync(opt('aliases'), 'utf8')) : {};
const mappings = buildPlayerAliases(existing.players || [], explicit);
const incoming = parseCsvRows(parsed.data, mappings.aliases, {skipInvalid: true});
const plan = planCsvImport(incoming, existing.rounds || []);

const rows = parsed.data;
const parRows = rows.filter(r => /^par$/i.test(String(r.PlayerName ?? '').trim())).length;
const invalid = incoming.filter(r => r.csvError);
const conflicted = incoming.filter(r => r.csvConflict);
const dates = plan.safe.map(r => r.date).sort();
const players = new Map();
for (const r of plan.safe) for (const p of r.players) {
  const s = players.get(p.username) || {username: p.username, name: p.name, rounds: 0, isTeam: p.isTeam};
  s.rounds++; players.set(p.username, s);
}
const courses = new Map();
for (const r of plan.safe) courses.set(r.course, (courses.get(r.course) || 0) + 1);

const report = {
  file,
  csvRows: rows.length,
  parRowsInFile: parRows,
  distinctCardsParsed: incoming.length,
  safeToImport: plan.safe.length,
  newRoundsAfterDedupe: plan.newRounds,
  heldForReview: plan.conflicts.length,
  invalidCards: invalid.length,
  sameTimeConflicts: conflicted.length,
  dateRange: dates.length ? [dates[0], dates.at(-1)] : null,
  ambiguousNames: mappings.ambiguousNames,
  provisionalNames: plan.provisionalNames,
  teamAppearances: plan.teamAppearances,
  players: [...players.values()].sort((a, b) => b.rounds - a.rounds),
  courses: [...courses].map(([course, rounds]) => ({course, rounds})).sort((a, b) => b.rounds - a.rounds),
  conflicts: plan.conflicts,
};
if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify({...report, roundIds: plan.safe.map(r => r.id)}, null, 2));

console.log(`CSV rows: ${report.csvRows} (${report.parRowsInFile} Par rows = cards in file)`);
console.log(`Cards parsed: ${report.distinctCardsParsed} · safe: ${report.safeToImport} · new after dedupe: ${report.newRoundsAfterDedupe} · held: ${report.heldForReview}`);
console.log(`Invalid: ${report.invalidCards} · same-time conflicts: ${report.sameTimeConflicts}`);
if (report.dateRange) console.log(`Dates: ${report.dateRange[0]} → ${report.dateRange[1]}`);
console.log(`Players (${report.players.length}): ${report.players.map(p => `${p.name}=${p.username} (${p.rounds})`).join(', ')}`);
if (report.provisionalNames.length) console.log(`Unmapped names (stay separate until mapped): ${report.provisionalNames.join(', ')}`);
if (report.ambiguousNames.length) console.log(`Ambiguous saved names: ${report.ambiguousNames.join(', ')}`);
for (const c of report.conflicts.slice(0, 50)) console.log(`HELD ${c.date?.slice(0, 16) ?? '?'} ${c.course}: ${c.reason}`);
if (report.conflicts.length > 50) console.log(`…and ${report.conflicts.length - 50} more held`);
