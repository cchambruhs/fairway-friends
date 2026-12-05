// Deploys the built Worker to its free *.workers.dev address only, without attaching
// fairwayleagueplay.com. Use to test before switching DNS. Run after `npm run build`.
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const src = new URL('../dist/server/wrangler.json', import.meta.url);
const out = new URL('../dist/server/wrangler.preview.json', import.meta.url);
const cfg = JSON.parse(readFileSync(src, 'utf8'));
delete cfg.routes;
delete cfg.route;
cfg.workers_dev = true;
writeFileSync(out, JSON.stringify(cfg, null, 2));
const r = spawnSync('npx', ['wrangler', 'deploy', '--config', out.pathname.replace(/^\/([A-Za-z]:)/, '$1')], { stdio: 'inherit', shell: true });
process.exit(r.status ?? 1);
