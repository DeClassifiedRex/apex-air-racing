# Third-party skills in `.claude/skills`

Copied on 2026-12-31. Licence texts are beside this file. `agents/openai.yaml` files (Codex
metadata) were removed from the copies.

| Skills | Source and commit | Licence | Local changes |
| --- | --- | --- | --- |
| diagnosing-bugs, tdd, prototype, research, codebase-design, grilling, grill-me, wait-what, teach, writing-for-agents | github.com/mattpocock/skills @ 558baad | MIT | none |
| impeccable | github.com/pbakaus/impeccable @ 98b3a9d | Apache-2.0 | none; its edit hooks are not enabled |
| cinetic-studio | github.com/Leonxlnx/cinetic @ 07e41b2 | MIT | `disable-model-invocation: true`, so it runs only when typed |
| threejs-shaders, threejs-postprocessing, threejs-performance, threejs-lighting, threejs-audio | github.com/CloudAI-X/threejs-skills @ 9dd1234 | MIT | none; written for three.js r188, this game uses r180 |
| game-detail-bar | github.com/Xyloforge/claude-game-skills @ e5ef9c2 | MIT | narrower description |

`game-brief` and `apex-playtest` were written for this game.

To update one, copy the folder again from its source, read what changed, and reapply the local
change.
