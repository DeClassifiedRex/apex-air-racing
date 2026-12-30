# Vercel deployment

- Project: `apex-air-racing`
- Project ID: `prj_hGUKxcDvXNKK6nrZOLPYClb7PWCb`
- Team: `anonymous-alphs-projects`
- Team ID: `team_sN8qJANHuoqGT5UYMxbTuJnc`
- Production domain: https://apex-air-racing.vercel.app
- Dashboard: https://vercel.com/anonymous-alphs-projects/apex-air-racing
- Runtime: Node.js 22

The initial source deployment reached `READY` on Vercel. Public access is still
blocked by the project's existing Vercel Authentication setting,
`all_except_custom_domains`. An attempted change to Standard Protection was
rejected by automatic approval review; no protection change was applied. The
user has been asked to approve public access to this game's production domain
while keeping previews and individual deployment URLs protected.

Upstash Redis is not installed in this team. Public multiplayer rooms require
creating/connecting an Upstash Redis database to this project and redeploying
with its automatically provisioned server environment variables. Do not paste
credentials into chat or commit them. Practice requires no database.

The local `.vercel/project.json` links this workspace to the dedicated project
and is ignored by Git. `scripts/deploy-manifest.mjs` emits an explicit source
allowlist for Vercel's deployment API; secrets and local environment files are
excluded.
