// Hands the entry in: copies game/ and screenshots/ to /output and writes the dossier made from them.
// Node 22, nothing to install. To try it here: MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(output, { recursive: true });
for (const folder of ['game', 'screenshots']) {
  cpSync(join(import.meta.dirname, folder), join(output, folder), { recursive: true });
}

// The limits the gate checks with. buildDossier throws, and this run fails, if the entry is over one.
const dossier = buildDossier(output, {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(output, 'dossier.json'), dossier);
console.log(`Wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${output}`);
