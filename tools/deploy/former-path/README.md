# The former paths

The game was called Cape Sorrow and lived at `games.csarko.sh/capesorrow` until 2026-11-27, then Port Ashton at
`/portashton` until 2026-12. Published articles still link to both. This folder retires those paths, each straight to
`/portashford/`, with no chain from one to the next. `/portashton`'s keeps the rest of the address (`/portashton/settings`
is `/portashford/settings`).

Each is deployed once, after the game is live and verified at `/portashford`, and owns its own path only: the deploy
replaces what was there with `page/index.html` and adds the 301 redirects. Hosting applies redirects before it serves
files, so the page is only a fallback. Run from the repository root, for `<former>` `portashton` and then `capesorrow`
(dry run first; then the same command without `--dry-run`):

```bash
node node_modules/@csarkosh/engine/tools/site/deploy.mjs --project fps-csarko --site fps-csarko \
  --path /<former> --dir tools/deploy/former-path/page --rules tools/deploy/former-path/<former>.rules.json \
  --message "<former> moved to /portashford" --dry-run
```

Check that `curl -sI https://games.csarko.sh/<former>/` answers 301 with `location: /portashford/`.

A checkout from before the rename still deploys the game to `/portashton` and would replace its redirect: merge `main`
before any deploy.
