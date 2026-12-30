# Contributing to APEX

## Set up

You need Node.js 22 or newer and a desktop browser with WebGL 2.

```sh
npm ci
npm run dev
```

Practice and local multiplayer rooms work without any environment variables.
Only a production deployment needs Redis; see [DEPLOYMENT.md](DEPLOYMENT.md).

## Make a change

1. Pick or open an issue so the work is visible.
2. Branch from `main`, for example `fix/cloud-horizon` or `feat/new-circuit`.
3. Keep the pull request to one topic.
4. Run the checks below, then open a pull request.

| Command | Checks |
| --- | --- |
| `npm test` | Flight, circuits, rooms and lighting |
| `npm run build` | Types and the production bundle |
| `npm run validate:world` | Circuit shape, gate and terrain clearance |
| `npm run validate:flight` | Assisted laps of every circuit |
| `npm run playtest` | The running game: screenshots, console errors and frame times |

CI runs the first three on every pull request.

## Where things live

The end of the [README](README.md#verification) maps the source files.
A few rules keep the game consistent:

- **Aircraft balance:** every aircraft has 28 stat points, and none may match or beat another in all four stats. Tests enforce this.
- **Circuits:** routes keep twenty ordered gates. After changing a route or terrain, run `npm run bake`, then `npm run validate:world`, and commit the updated files in `public/world`.
- **Rooms:** the server decides settings, readiness and lap progress. Do not trust client claims, and never expose session tokens.

## Assets

Add only assets whose license allows redistribution. Record the author, source
and license beside the file, as [the MiG-29 notice](public/aircraft/NOTICE.txt) does.

## Secrets

Never commit `.env` files or credentials. Server secrets must not start with
`VITE_`, because Vite puts those values in the browser bundle.
