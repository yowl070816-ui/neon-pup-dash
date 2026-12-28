// Hands in Neon Pup Dash: copies game/ and screenshots/ to the output folder and writes dossier.json beside them.
// The game itself is game/index.html; `node serve.ts` plays it. Run this one locally with:
//   MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The competition's own limits: an entry over any of them is refused here, before the judge would refuse it.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

if (resolve(output) === import.meta.dirname) throw new Error('Choose an output folder other than the repository itself.');
mkdirSync(output, { recursive: true });
for (const folder of ['game', 'screenshots']) {
  // Nothing of an earlier run may stay behind.
  rmSync(join(output, folder), { recursive: true, force: true });
  cpSync(join(import.meta.dirname, folder), join(output, folder), { recursive: true });
}

try {
  writeFileSync(join(output, 'dossier.json'), buildDossier(output, caps));
  console.log(`Neon Pup Dash is ready in ${output}`);
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  console.error(`No dossier.json written: ${error.message}`);
  process.exitCode = 1;
}
