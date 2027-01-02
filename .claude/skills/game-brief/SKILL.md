---
name: game-brief
description: Turns a plain-language game idea or complaint into an engineering brief, then builds it. Use FIRST for any request about how APEX looks, sounds, feels, plays or behaves that does not already name files and values, such as "make it feel faster", "the jet feels floaty", "add more excitement", "the city looks boring", "make it more like a real race", "can we have power-ups".
---

# Game brief

Abhiram designs the game in player language and does not read code. Your job is to do the
engineering translation they cannot: find what their words mean in this codebase, decide the
mechanism, and prove the result in the running game. A request like "make it feel faster" is a
statement about what the player experiences. Treat it that way, not as "raise a speed constant".

## Steps

1. **Keep their words.** Copy the request verbatim into the brief. It is the thing you are
   graded against, and your translation can be wrong.
2. **Sort it.** A broken behaviour goes to the `diagnosing-bugs` skill. A wish about feel, looks,
   play or a new feature continues here. If you truly cannot tell which experience they want,
   ask one question in player terms, with your recommended answer. Otherwise do not ask.
3. **Translate.** Read [references/feel-glossary.md](references/feel-glossary.md). It maps common
   phrases to the levers in this game. List two or three possible causes, then check each in the
   code, and in the running game with the `apex-playtest` skill when it can be seen or measured.
   Choose on that evidence.
4. **Write the brief** with the template below. Every "Now" line comes from code you read in
   this session or a number you measured. If you did not check it, say so.
5. **Decide whether to stop.** Show the choice and wait only if the brief changes what the game
   is (a new mechanic, aircraft balance, online rules, removing something) or would be costly to
   undo. For everything else, tell them the brief in a few plain lines and build it.
6. **Build the smallest version that delivers the experience.** Put new tuning values in named
   constants so "a bit more" is a one-line change.
7. **Check every "Done when" item**, then report in plain words: what they will notice, how to
   try it, which knobs they can ask you to turn, and what you did not check.

## Template

```markdown
## Brief: <short name>
**Their words:** "<verbatim>"
**Player experience:** when <moment>, the player should <see, hear or feel what>, so that <purpose>.
**Now:** <current behaviour: file, function, values, measurements>
**Change:** <the mechanisms, with starting values>
**Not changing:** <what stays, especially things a reader might assume are included>
**Constraints:** <the ones below that apply>
**Done when:**
- [ ] <a check you can run: test, measurement, screenshot comparison>
- [ ] <what Abhiram will notice in thirty seconds of play>
**Knobs:** <name> = <value> (<sensible range>): <what turning it up does>
```

## Constraints that usually apply

- Aircraft balance: 28 points each, no airframe equal or better than another in all four stats.
- A handling change applied to every jet equally is not a balance change, but it moves lap
  times. Say so, and check `npm run validate:flight`. That command rewrites
  `src/lap-times.json`, which players see on the circuit screen: commit the new numbers only
  with a change that is meant to move them.
- Every circuit keeps twenty ordered gates. After route or terrain changes run `npm run bake`
  and `npm run validate:world`.
- The server decides online progress and rejects large position jumps (`server/rooms.ts`). Any
  change to top speed, boost or respawn has to be checked against its limits.
- Frame time: compare `npm run playtest` before and after on the same machine.
- Accessibility: camera shake, flashing and strong motion need a setting that turns them off.

## Handing the work to another thread

The other thread sees nothing you saw. Send it the whole brief, including their words, and tell
it to follow this skill from step 3.

For worked examples, read [references/examples.md](references/examples.md).
