# neon-pup-dash

[![make.fun · u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31](https://make.fun/badge/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31.svg)](https://make.fun/bounty/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31?utm_source=github&utm_medium=readme&utm_campaign=u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31)
[![rank](https://make.fun/badge/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31/yowl070816-ui/neon-pup-dash/rank.svg)](https://make.fun/bounty/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31)
[![reward](https://make.fun/badge/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31/yowl070816-ui/neon-pup-dash/reward.svg)](https://make.fun/bounty/u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31?utm_source=github&utm_medium=readme&utm_campaign=u-kaji-titi-neon-arcade-sprint-best-60-second-arcade-ff334e31)

**Neon Pup Dash** (霓虹小狗快递) is a 60-second arcade run. Wonton, a pup on a hoverboard, delivers midnight snacks through a neon city: grab the gold boxes, keep clear of everything lit in red, and throw a snack to every hungry owl that waves from a green window. Feed four and they fly you over the street; dive, and you smash what stands there.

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
| ↑ | swipe up | jump what stands low, and start or restart; once more in the air, with four owls along, to **fly** |
| ↓ | swipe down | slide under what hangs high; in the air, **dive** |
| M | | mute |

- Red light is danger, and every danger is somebody, in colours of its own: a delivery truck that is a red steel bull, its roll-up door torn into teeth; a pink octopus who has taken over a wooden snack cart; a grinning crab, boiled orange with wine-red pincers, that scuttles in from the next lane; three orange road cones, up to no good; a hover scooter that is all wasp, black and lemon; a lime snake wound round a sagging sign; a drone with its temper drawn in dots on a screen; the claw of an arcade machine with one great camera eye; a runaway sushi roll made up for kabuki; a tower of steamers that sways and falls across two lanes, with a furious bun on top, chili oil running down its face, that always lands upright. At the end of a good run the owls come to thank him; after a bad one the crab and the drone laugh, and he stands there dizzy with a snack box on his head. The receipt says who gave him the hardest time: CONE GANG TRIPPED YOUR BOARD x3! This city repairs its own, so half of the bull's face is a steel plate with a camera in it, one of the crab's pincers was made in a workshop, one of the octopus's arms is steel links with a grip at the end, the wasp stings with a syringe, the snake has a steel jaw and bare vertebrae, the steamers are boilers with a gauge each, the cones look out through visors and breathe through filters, and the sushi roll wears an iron half-mask; where paint is torn, circuit boards show. None of them stands idle, and each notices him in its own way: the bull's camera draws its ring together, and it chews, swings its nose ring, snorts and opens its jaw as wide as it goes; the octopus puts down its wok and spreads its arms; the crab walks on six legs with its eyes on him; the cones hop and whisper, start when they see him and stand stock-still; the wasp curls up its sting; the snake draws back its neck, then gapes; steam rattles the lid on the bun; the claw tries its grip; the drone banks on two rotors, laughs, and roars in the last second. Close by, their paint is chipped, wet and worn. Laser fences, light surging along their beams, and barrier arms that drop and bounce close the whole street. Every district brings its own. What moves has settled three quarters of a second before he meets it, and is heard a second before. Blue ramps are friends: they throw the pup high over the street, along a line of boxes.
- Gold boxes fly over the pup's head into the bag on his back, five at most; spare ones pay a little more each time.
- Hungry owls wave from green windows on the kerb, two or three in a row. No two stalls in a row are alike: a night kiosk under a moon, a noodle stall under its own bowl, a tree house with a log for a sign, a cup of bubble tea with a jelly paw on the lid, an arcade machine, a paper lantern, a pagoda and a letter box with a stamp on top. Each has its own colour, its own moving sign and an owl with a hat to match, beating its wings. The green window and the green paw are the same on all, so there is nothing new to learn. Ride the lane at the edge and press outward once more: a snack flies out of the bag, a ribbon of light behind it. A fine frame closes in on the window while three beats count you in; throw as it locks and it is **perfect**, worth double. Otherwise the score says EARLY or LATE, so the next throw can be better. Too soon and the snack lands on the pavement. An owl left hungry while there is food in the bag costs a step of the combo.
- Every owl he feeds by hand flies along with him. With four of them, jump and press ↑ once more in the air: they take him by the bag and carry him over the whole street, dangers and all, along a line of snacks that hangs up there for him alone. Let them set him down, or press ↓ and **dive**: he lands like a hammer, and whatever stands close ahead, in all three lanes, flies, while the owls cheer from both kerbs. A crash frightens half of them away.
- Blue rush orders pay twenty times a gold box, but they stand off the safe lane: under a truck's nose, over a barrier, before a gantry.
- Three blue ones start a **turbo**: for 4.5 seconds Wonton is a comet, so sure of himself that he looks over his shoulder first, grins and waves at you. What you dodged a moment ago is now what you hunt: a blue frame with an arrow over it marks the next one to steer into, every hazard he smashes pays more than the last, boxes fly to him from all three lanes, and the bag feeds every owl he passes by itself.
- Red marks on the road say what is coming: arrows ahead mean jump, arrows back mean slide, a cross means go round.
- From the second district on, hazards come in series: jump, then at once slide; slide, then jump; or squeeze through the one open lane and then jump. The words under the clock say what is next. Make every move of a series untouched and it pays as a **double** or **triple move**. A slide pressed in the air brings Wonton down at once.
- Swerving out of a lane at the last moment pays a close-call bonus. The truck, cart or crab in his lane is counted down in tenths of a second, with what a late dodge pays; when the moment comes, a big **DODGE!** points to the free lane. Waiting is worth it, until it is not.
- Every owl fed raises the multiplier, up to x9. A crash spills the bag and halves it. A rider who touches no key for four seconds earns nothing until he does: a run nobody plays ends with 0.
- The street is alive: screens change their adverts, signs light letter by letter, lanterns and awnings sway, steam rises from the drains, holograms turn overhead, and trains and flying cars cross the skyline. Every 15 seconds it changes district and speeds up. In the last 10 seconds the light turns gold and everything counts double, and the owls wait at the finish.
- Five ranks, from OH PUPS! to LEGEND!: the last screen shows how far the next one is. The best score stays in the browser.

![Wonton lands a dive in the middle of the street: two bull-faced trucks and a wasp scooter fly up before him, DIVE SMASH x3, and the four owls who carried him cheer over the kerbs](screenshots/2-gameplay.jpg)

## How it is made

A real 3D game with no engine and no downloaded models, pictures, fonts or sounds. The pup, the six shops, the hazards and the road are modelled, painted, animated and lit by Python scripts in Blender. A WebGL2 renderer written for this game draws them: skinned fur, a wet road with a mirrored street in it, light from the neon on whatever passes under it, shadows, bloom. His moves are hand-made poses with a real skateboarder's body in them: `art/mocap.py` reads public motion capture, turns it round for a pup with short legs and a big head, and `art/moves.py` keeps his arms, head and delivery bag out of each other. His jacket and its sleeves are one mesh, with a dark panel under each arm, so that a raised arm stands clear of his body. Each district keeps to one colour, violet, teal, blue and then a rose dawn, until the last sprint turns golden, and the town turns its lights down for him, so that he, the dangers and the owls stand out of it: red light is only for danger, gold for snacks, green for the owls' windows, bright blue for rush orders. A neon gate with its name on it opens every district, and as the minute runs out he crosses a chequered line of light under the last one: FINISH! On a clear road Wonton plays about: he kicks off for speed, hitches the bag up by its straps, rocks the board from edge to edge. Off a ramp he spins with both paws on the straps; after a close call he flinches, looks back and sags with relief. The board burns blue, then gold, then in every colour with sparks and lightning as the combo grows. Every shop is a business with its own name, mark and lettering: SLURP! is written in noodles, one of which runs off into a bowl as wide as a car, where chopsticks lift the rest; over PIXEL PIT a giant's joystick is pushed about; a cup turns over CLOUD TEA with pearls rising in its straw; NIBBLE has a bitten doughnut on a shaft; the BAO BROS take turns to peep out of their steamers; and a china dog waves to the street for LUCKY PAW. Each shop has four signs and no more, with dark wall between them, so that the road stays easy to read. Each district has its emblem over the road. The title is a drawn wordmark with the courier's face in the D, and the panels, prompts and receipt are his delivery terminal. More than a dozen alphabets were drawn for this game; there are no font files. The music and effects are synthesised, and the tune gains a layer with each district. Every screen is filled with its own pixels: a small window is drawn larger than it shows and brought down, a huge one is drawn smaller and sharpened, and the steps on the rims of neon are smoothed on the finished picture. A slower graphics card gets a smaller picture and simpler far shops, not fewer frames, and its sharpness comes back as soon as it can.

| File | What is in it |
| --- | --- |
| `game/src/dodgeThrowSmash.js`, `risingDifficulty.js` | the rules of a run, the street it lays and its four districts, with no drawing in them |
| `game/src/main.js` | the clock, and what happens on screen when something happens in the run |
| `game/src/stage.js`, `shaders.js`, `gl.js` | the renderer |
| `game/src/turbo.js` | the comet, and what a smashed hazard does |
| `game/src/board.js` | the board's jets, ribbons, sparks and lightning |
| `game/src/pupMoves.js` | blends the pup's animation clips; body, ears and tail follow on springs, each arm swings from the shoulder as one piece, its elbow bent as the act asks, and the feet stay on the board |
| `game/src/street.js`, `palette.js`, `camera.js`, `sparks.js` | what stands where, how each hazard falls, scuttles, drops or rolls into his way, the light of each district, the camera, the sparks |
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
