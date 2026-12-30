# Worked examples

The values are starting points to tune by playing, not measured results.

## "Make boost feel insane"

**Their words:** "Make boost feel insane"
**Player experience:** when Shift goes down, the player feels a shove and keeps feeling speed
until it runs out, so that spending boost is a moment they look forward to.
**Now:** `Aircraft.step` multiplies acceleration by 1.65. `frameStep` eases FOV +8 at 3.8/s, so
the change takes most of a second to arrive. Engine pitch +30 Hz. Heat haze to 1. No onset cue.
**Change:** an onset cue on the frame boost engages: FOV rises fast (about 10/s) and settles
slowly, the camera drops back about 3 m, a short noise burst plays, and a brief shake decays in
0.3 s. A looping wind layer lasts as long as boost does.
**Not changing:** thrust, top speed, stamina. No balance or server change.
**Constraints:** shake and FOV kick follow the dynamic FOV setting or get their own toggle.
**Done when:**
- [ ] playtest screenshots at boost start show a wider view than before, with no console errors
- [ ] frame time median and p95 are within 5% of the run before the change
- [ ] Abhiram can tell boost started with their eyes closed, and again with sound off
**Knobs:** `BOOST_KICK_FOV` = 8 (4 to 14): stronger shove. `BOOST_SHAKE` = 0.3 (0 to 1).

## "The rivals are too easy"

**Their words:** "The rivals are too easy"
**Player experience:** during a race, a rival stays close enough that a mistake costs a place,
so the last lap is tense.
**Now:** each rival has a fixed speed of 174 + 2 per slot along the spline. It never reacts.
**Change:** measure the player's recent lap times against each rival's. Offer a difficulty
setting that scales rival speed. Slow and speed rivals mildly by gap, capped so that a clean
lap still beats them.
**Not changing:** player physics, online races (rivals exist only in practice).
**Decision for Abhiram:** should rivals catch up when behind (recommended: yes, capped at 6%),
or be purely skill-based?
**Done when:**
- [ ] a test shows the gap rule never exceeds its cap
- [ ] `npm run validate:flight` still passes
- [ ] on Medium, Abhiram finishes a three-lap Alpine race within a few seconds of the leader
