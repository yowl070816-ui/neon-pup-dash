// Photographs the real game in a local Chrome: node tools/screenshots.ts
//   --out <dir>          where to write (default: screenshots/)
//   --shots <a,b,...>    "title", "over" (or "over3.1": that long after the end), or seconds into the run, e.g. title,12.5,over
//   --size <WxH>         default 1280x800
//   --seed <n>           the street to ride (default 365); 11:over rides street 11 for that one
//   --nerve <seconds>    how late the bot leaves the lane of a truck (default 0.2)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { autopilot } from './autopilot.js';
import { openGame } from './chrome.ts';

const MAX_BYTES = 256 * 1024;

const { values: options } = parseArgs({
  options: {
    out: { type: 'string', default: join(import.meta.dirname, '..', 'screenshots') },
    shots: { type: 'string', default: 'title,3857:45.67,11:over3' },
    size: { type: 'string', default: '1280x800' },
    seed: { type: 'string', default: '365' },
    nerve: { type: 'string', default: '0.2' },
  },
});
const [width, height] = options.size.split('x').map(Number);
const shots = options.shots.split(',');
let ridden = '';

const game = await openGame(width, height);
try {
  mkdirSync(options.out, { recursive: true });
  await game.run(`window.fly = ${autopilot.toString()}; neonPup.stopClock();
    Object.assign(neonPup.game, { clock: 0, distance: 140, leftover: 0 });`); // not where the seconds of loading left him: the same picture each time
  for (const [index, shot] of shots.entries()) {
    await playUntil(shot);
    const name = `${index + 1}-${nameOf(shot)}.jpg`;
    const bytes = await photograph();
    writeFileSync(join(options.out, name), bytes);
    console.log(`${name}  ${width}x${height}  ${bytes.length} bytes`);
  }
  if (game.outside().length) throw new Error(`Requests outside the game: ${game.outside().join(' ')}`);
  if (game.problems.length) throw new Error(game.problems.join('\n'));
} finally {
  await game.close();
}

function nameOf(wanted: string) {
  const shot = wanted.split(':').at(-1)!;
  if (shot === 'title') return 'title';
  if (shot.startsWith('over')) return 'game-over';
  return shots.length > 4 ? `gameplay-${shot}s` : 'gameplay';
}

/** Steps the game itself, one frame at a time, with the bot at the arrow keys. */
async function playUntil(wanted: string) {
  const [shot, seed = options.seed] = wanted.split(':').reverse();
  const fresh = seed !== ridden;
  if (shot !== 'title') ridden = seed;
  if (shot === 'title') return game.run('for (let i = 0; i < 130; i++) neonPup.advance(1 / 60);');
  const reached = shot.startsWith('over') ? `game.screen === 'gameOver' && game.endedFor > ${Number(shot.slice(4)) || 2.4}` : `game.run.time >= ${Number(shot)}`;
  return game.run(`{
    const { game, advance, steer, startGame } = neonPup;
    if (game.screen === 'title' || ${fresh}) startGame(${Number(seed)});
    for (let i = 0; i < 6000 && !(${reached}); i++) {
      if (game.screen === 'playing' && game.countdown <= 0) fly(game.run, steer, true, ${Number(options.nerve)});
      advance(1 / 60);
    }
  }`);
}

/** The best JPEG that stays under the gate's 256 KiB. */
async function photograph() {
  for (let quality = 95; quality > 40; quality -= 3) {
    const { data } = await game.send('Page.captureScreenshot', { format: 'jpeg', quality });
    const bytes = Buffer.from(data, 'base64');
    if (bytes.length <= MAX_BYTES) return bytes;
  }
  throw new Error('This picture will not fit in 256 KiB.');
}
