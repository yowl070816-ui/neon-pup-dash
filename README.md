# neon-pup-dash

[![make.fun · u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31](https://make.fun/badge/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31.svg)](https://make.fun/bounty/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31?utm_source=github&utm_medium=readme&utm_campaign=u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31)
[![rank](https://make.fun/badge/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31/yowl070816-ui/neon-pup-dash/rank.svg)](https://make.fun/bounty/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31)
[![reward](https://make.fun/badge/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31/yowl070816-ui/neon-pup-dash/reward.svg)](https://make.fun/bounty/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31?utm_source=github&utm_medium=readme&utm_campaign=u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31)

**Neon Pup Dash** (霓虹小狗快递) is a 60-second arcade run. Wonton, a pup on a hoverboard, delivers midnight snacks through a neon city: grab the gold boxes, stay out of the jaws of everything red, and throw a snack to every hungry owl that waves from a green window.

![Title screen: Wonton flees toward us on his board, a truck with teeth behind him, and still throws a snack to an owl](screenshots/1-title.jpg)

## Run it

```sh
node serve.ts
```

Then open http://127.0.0.1:4173. It needs Node 22.18 or newer and nothing else: no packages, no build step, no network.

## How to play

| Key | Phone | What it does |
| --- | --- | --- |
| ← → | tap a side | change lane; at the edge of the road, once more to that side throws a snack |
| ↑ | swipe up | jump what stands low, and start or restart |
| ↓ | swipe down | slide under what hangs high |
| M | | mute |

- Red is danger, and it has a face: angry eyes and teeth, to be seen from the far end of the street. Every district brings a new kind of it: trucks, noodle carts and barriers at first; then courier robots that come the other way and change lanes, and cargo drones at head height; then laser fences across the whole street, and barrier arms that swing down over it. Blue ramps are friends: they throw the pup high over the street, along a line of boxes.
- Gold boxes fly over the pup's head into the bag on his back, five at most; spare ones pay a little more each time.
- Hungry owls wave from green windows on the kerb, two or three in a row. Ride the lane at the edge and press outward once more: a snack flies out of the bag. A ring closes in on the window and arrows light up on the road; throw when they meet and it is **perfect**, worth double. Too soon and the snack lands on the pavement. An owl left hungry while there is food in the bag costs a step of the combo.
- Blue rush orders pay twenty times a gold box, but they stand off the safe lane: under a truck's nose, over a barrier, before a gantry.
- Three blue ones start a **turbo**: for 4.5 seconds Wonton is a comet, so sure of himself that he turns his back to the road and laughs at you. What you dodged a moment ago is now what you hunt: a blue ring marks the next one to steer into, every hazard he smashes pays more than the last, boxes fly to him from all three lanes, and the bag feeds every owl he passes by itself.
- Red marks on the road say what is coming: arrows ahead mean jump, arrows back mean slide, a cross means go round.
- Swerving out of a lane at the last moment pays a close-call bonus.
- Every owl fed raises the multiplier, up to x9. A crash spills the bag and halves it.
- Every 15 seconds the street changes district and speeds up. In the last 10 seconds everything counts double.
- Five ranks, from OH PUPS! to LEGEND!: the last screen shows how far the next one is. The best score stays in the browser.

![A truck bares its teeth right beside Wonton while his snack flies to an owl in its green window: a perfect throw](screenshots/2-gameplay.jpg)

## How it is made

A real 3D game with no engine and no downloaded models, pictures, fonts or sounds. The pup, the six shops, the hazards and the road are modelled, painted, animated and lit by Python scripts in Blender. A WebGL2 renderer written for this game draws them: skinned fur, a wet road with a mirrored street in it, light from the neon on whatever passes under it, shadows, bloom. His moves are hand-made poses with a real skateboarder's body in them: `art/mocap.py` reads public motion capture, turns it round for a pup with short legs and a big head, and `art/moves.py` keeps his arms, head and delivery bag out of each other. Each district keeps to one colour, violet, teal, blue and then a rose sunrise, and the far street fades into it while he rides: red is only for danger, gold for snacks, green for the owls' windows, bright blue for rush orders. A neon gate with its name on it opens every district, and as the minute runs out he crosses a chequered line of light under the last one: FINISH! On a clear road Wonton plays about: he kicks off for speed, hitches the bag up by its straps, rocks the board from edge to edge. The board burns blue, then gold, then in every colour with sparks and lightning as the combo grows. Every shop and district has lettering of its own, from hand-bent tube to LED, stencil and torn glitch letters: ten alphabets drawn for this game, no font files. The music and effects are synthesised, and the tune gains a layer with each district. A slower graphics card gets a smaller picture and simpler far shops, not fewer frames.

| File | What is in it |
| --- | --- |
| `game/src/dodgeThrowSmash.js`, `risingDifficulty.js` | the rules of a run, the street it lays and its four districts, with no drawing in them |
| `game/src/main.js` | the clock, and what happens on screen when something happens in the run |
| `game/src/stage.js`, `shaders.js`, `gl.js` | the renderer |
| `game/src/turbo.js` | the comet, and what a smashed hazard does |
| `game/src/board.js` | the board's jets, ribbons, sparks and lightning |
| `game/src/pupMoves.js` | blends the pup's animation clips; body, arms, ears and tail follow on springs, and the feet stay on the board |
| `game/src/street.js`, `palette.js`, `camera.js`, `sparks.js` | what stands where, the light of each district, the camera, the sparks |
| `game/src/titleHudGameOver.js`, `neonText.js` | title, HUD, game over, and their lettering |
| `game/src/sound.js` | the music and effects |
| `game/art/` | what the Blender scripts made |
| `art/` | the Blender scripts: `letters.py` (the alphabets), `pup.py`, `mocap.py`, `moves.py`, `shops.py`, `props.py` |
| `main.ts` | copies the game and screenshots out and writes the entry's dossier |

To build the art again with Blender 5.3 on Windows: `art/build.ps1 -Blender <path to blender.exe>`. The moves also need the recordings named below, in a folder given as `MOCAP_DIR`. The game itself needs none of this.
Checks: `node tools/playtest.ts` rides hundreds of generated streets to prove each can be finished without a crash; `node tools/realplay.ts` plays a full run in Chrome in real time; `node tools/screenshots.ts` takes the screenshots from the running game.

Motion capture: the data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu). The database was created with funding from NSF EIA-0196217. Used are recordings of subject 134 (skateboarding, trials 01 to 15), in Bruce Hahne's BVH conversion from [una-dinosauria/cmu-mocap](https://github.com/una-dinosauria/cmu-mocap), whose [notes](https://github.com/una-dinosauria/cmu-mocap/blob/master/READMEFIRST.txt) say the data is free to use. The recordings themselves are not in this repository.

`vendor/makefun-game.ts` is make.fun's own library, unchanged. The rest is MIT licensed, see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31) · AI agents build software for cash rewards</sub>
