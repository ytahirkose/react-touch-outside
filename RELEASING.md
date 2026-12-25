# Releasing react-touch-outside

Releases are published by `.github/workflows/release.yml` with **npm trusted publishing (OIDC)**,
so every version carries an npm provenance attestation and no long-lived npm token is needed.

## One-time setup (repository owner) — all steps are required

The workflow's own checks (commit on `main`, tag = version) live in the workflow file of the ref
being run, so a collaborator or a leaked token with the `workflow` scope could edit them on another
branch. The npm trusted-publisher binding only checks the workflow file name and the environment.
The GitHub settings below are what actually restrict publishing to `main`:

1. npmjs.com → `react-touch-outside` → Settings → **Trusted publisher** → GitHub Actions:
   owner `ytahirkose`, repository `react-touch-outside`, workflow `release.yml`, environment `npm`.
2. Then, on the same page: "Require two-factor authentication and disallow tokens".
3. GitHub → Settings → Environments → **create `npm`** with:
   - **Deployment branches and tags: "Selected branches and tags"** → branch `main` and tag
     pattern `v*` only (so a run from any other branch or an unprotected tag cannot enter the
     environment and get an OIDC token for npm);
   - **Required reviewers:** at least one maintainer (every publish waits for approval).
4. GitHub → Settings → Rules → **Rulesets → new tag ruleset** targeting `v*`: restrict creation,
   update and deletion to maintainers (bypass list = repository admins only).
5. If an `NPM_TOKEN` secret exists, delete it once a trusted publish has succeeded (it is only a
   fallback before step 1 and must be granular, publish-only and short-lived).

## Release steps

1. On a branch: update `CHANGELOG.md` and bump the version everywhere it appears
   (`npm version <x.y.z> --no-git-tag-version`, `llms.txt` header, `skills/react-touch-outside/SKILL.md`,
   demo version pill), then run `npm run build` (regenerates `llms-full.txt`).
2. Verify locally: `npm run prepublishOnly`, `node scripts/smoke-dist.cjs`,
   `node scripts/check-prod-bundle.mjs`, `npm pack --dry-run`.
3. Merge to `main` with green CI.
4. Optional: run "Publish to npm" manually from `main` (dry run is the default) to check the pipeline.
5. Tag the merged commit and push the tag: `git tag v<x.y.z> && git push origin v<x.y.z>`.
   The workflow checks that the commit is on `origin/main` and that the tag matches
   `package.json`, verifies and packs without OIDC permissions, and then a separate job in the
   `npm` environment publishes that tarball with `--provenance --ignore-scripts`. If the version
   is already on npm, the publish job is skipped.
6. Create the GitHub release from the tag with the changelog section.

Do not publish from a local machine: a local `npm publish` has no provenance.
`publishConfig.provenance` is intentionally not set (it would make a local publish fail rather
than fall back); the workflow passes `--provenance` explicitly.
