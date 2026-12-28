// Plays one whole run in real time with real key presses, then restarts with one key: node tools/realplay.ts
// Checks what a person would notice: the frame rate, the 60-second clock, the saved best score, a clean console.
import { autopilot } from './autopilot.js';
import { openGame } from './chrome.ts';

const game = await openGame(1280, 800);
const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const look = () => game.run('({ screen: neonPup.game.screen, score: neonPup.game.result?.score, best: neonPup.game.best, runTime: neonPup.game.run?.time })');
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

try {
  // The bot only decides; every move goes in as a key press on the page.
  await game.run(`
    window.wanted = [];
    const decide = ${autopilot.toString()};
    window.frames = [];
    let last = performance.now();
    requestAnimationFrame(function watch(now) {
      frames.push(now - last);
      last = now;
      const { game } = neonPup;
      if (game.screen === 'playing' && game.countdown <= 0) decide(game.run, (run, move) => {
        const key = { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', slide: 'ArrowDown' }[move];
        window.dispatchEvent(new KeyboardEvent('keydown', { key }));
      });
      requestAnimationFrame(watch);
    });`);
  check((await look()).screen === 'title', 'opens on the title');
  await game.press('ArrowUp');
  await sleep(100);
  check((await look()).screen === 'playing', '↑ starts a run');
  await game.run('frames.length = 0');
  const began = Date.now();
  while ((await look()).screen === 'playing' && Date.now() - began < 75000) await sleep(100);
  const seconds = (Date.now() - began) / 1000;
  const end = await look();
  check(end.screen === 'gameOver' && Math.abs(seconds - 61.5) < 1.5, `a run takes 60 s after the countdown (measured ${seconds.toFixed(1)} s in all)`);
  const frames: number[] = await game.run('frames.slice(5).sort((a, b) => a - b)');
  const at = (share: number) => frames[Math.floor(frames.length * share)];
  check(at(0.95) < 25, `steady frames: median ${at(0.5).toFixed(1)} ms, 95% under ${at(0.95).toFixed(1)} ms`);
  check(end.score > 0 && end.best === end.score, `the score is kept as the best (${end.score})`);
  await sleep(900);
  await game.press('ArrowUp');
  await sleep(100);
  check((await look()).screen === 'playing', '↑ rides again');
  await game.reload();
  check((await look()).best === end.best, 'the best score survives a reload');
  check(game.outside().length === 0, 'nothing was requested from outside the game');
  check(game.problems.length === 0, `no errors in the console ${game.problems.join(' ')}`);
} finally {
  await game.close();
}
if (failures.length) process.exitCode = 1;
