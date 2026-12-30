# Claude Code cloud environment

For threads that run in the cloud. Set these in the environment's settings on claude.ai/code.

**Network access:** the default limited level with package managers allowed.

**Environment variables**

```text
DO_NOT_TRACK=1
IMPECCABLE_NO_UPDATE_CHECK=1
```

**Setup script**

```bash
#!/bin/bash
# Type information for the TypeScript code-intelligence plugin.
npm install -g typescript-language-server typescript@5 || true
```

Project packages are not installed here: `CLAUDE.md` tells Claude to run `npm ci` when
`node_modules` is missing.

Do not add Upstash or Vercel secrets. Local rooms work without them.

## What carries over to the cloud

| Item | Cloud threads |
| --- | --- |
| `CLAUDE.md` and `.claude/skills/` | Yes, once merged to `main` |
| `.claude/settings.json` variables | Not reliably, so they are repeated above |
| `typescript-lsp` plugin | Probably not; code search still works |
| `npm run playtest` | Yes, with screenshots. Frame times mean nothing without a real GPU |

## Trailers (`/cinetic-studio`)

Rendering a film needs Python 3.10+, FFmpeg and a few Python packages. Install them only when
you want a trailer:

```powershell
winget install Gyan.FFmpeg
python -m pip install numpy scipy skia-python uharfbuzz opencv-python-headless
```
