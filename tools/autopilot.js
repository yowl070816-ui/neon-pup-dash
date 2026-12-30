// A simple bot that plays the way a careful person would: it reads only what is on the street ahead.
// tools/playtest.ts uses it to prove every street can be ridden, tools/screenshots.ts to reach a real mid-run moment.

/**
 * Picks the next moves for `run`; `steer(run, move)` is the same call the arrow keys make.
 * A bold bot dashes out for rush orders and for every owl; the careful one feeds those it can reach in one step, and never at the best moment.
 */
export function autopilot(run, steer, bold = false) {
  const ahead = run.things
    .filter((thing) => !thing.done && thing.at + (thing.length ?? 0) > run.distance - 0.4)
    .sort((a, b) => a.at - b.at);
  const hazards = ahead.filter((thing) => thing.length !== undefined);
  const bars = (thing, lane) => thing.wide || thing.lane === lane || thing.span === lane;
  const seconds = (thing) => (thing.at - run.distance) / Math.max(8, run.speed);

  // In a turbo the red things are what he is after.
  if (run.turbo > 0.5) {
    const target = hazards.find((thing) => !thing.wide && seconds(thing) > 0.02);
    if (target && !bars(target, run.lane)) steer(run, target.lane < run.lane ? 'left' : 'right');
    return;
  }

  const rush = bold && ahead.find((thing) => thing.rush && seconds(thing) > -0.02 && seconds(thing) < 0.42 && Math.abs(thing.lane - run.lane) <= 1);
  const next = rush || ahead.find((thing) => thing.kind === 'box' && !thing.rush && seconds(thing) > 0.02);
  // An owl: to the edge of the road, and once more that way when the moment has come.
  const owl = run.boxes > 0 && ahead.find((thing) => thing.kind === 'window' && seconds(thing) > 0.06 && seconds(thing) < 0.95);
  const steps = owl ? Math.abs(owl.side - run.lane) : 9;
  const wanted = owl && !rush && steps <= (bold ? 2 : 1) && seconds(owl) > 0.1 + 0.15 * steps;
  if (owl && run.lane === owl.side && seconds(owl) < (bold ? 0.365 : 0.5)) steer(run, owl.side < 0 ? 'left' : 'right');
  const goal = wanted ? owl.side : next ? next.lane : run.lane;
  if (goal !== run.lane) {
    const side = Math.sign(goal - run.lane);
    const lane = run.lane + side;
    const blocked = hazards.some((thing) => bars(thing, lane) && !thing.wide && seconds(thing) < 0.3);
    if (!blocked) steer(run, side < 0 ? 'left' : 'right');
  }

  const mine = hazards.find((thing) => bars(thing, run.lane));
  if (!mine) return;
  const left = seconds(mine);
  if (!mine.way && left < 0.45 && !(rush && rush.lane === run.lane)) {
    const free = [run.lane - 1, run.lane + 1].find(
      (lane) => Math.abs(lane) <= 1 && !hazards.some((thing) => bars(thing, lane) && seconds(thing) < 0.5),
    );
    if (free !== undefined) steer(run, free < run.lane ? 'left' : 'right');
  }
  if (mine.way === 'jump' && left < 0.24 && run.y === 0) steer(run, 'jump');
  if (mine.way === 'slide' && left < 0.2 && run.slide === 0) steer(run, 'slide');
}
