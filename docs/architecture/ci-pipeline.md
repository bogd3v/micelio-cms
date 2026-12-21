# The CI and image pipeline

**Kind:** explanation. What runs on every push and pull request, and how the image is produced. For contributors; operators run the published image ([Install](../operate/install.md)).

## Checks: `ci.yml`

`.github/workflows/ci.yml` is a reusable workflow, also run on every pull request to `main` or `develop`. Its one job, `check`, calls `check.yml` of `bogd3v/micelio-engineering` (pinned by commit SHA; [its documentation](https://github.com/bogd3v/micelio-engineering/blob/main/docs/workflows.md)), which runs:

- `Types`: typecheck.
- `Lint`: lint, format and `lint:unused` (the input `unused`).
- `Tests`: `npm run test:coverage` (the input `test-script`), the Jest suites (not sharded) with the coverage floor of `jest.config.js`.
- `Dependencies`: `npm audit --audit-level=critical`, `lint:licenses` and `lint:standard`.
- `REUSE`: `reuse lint`, the licence headers and `REUSE.toml`.
- `Build`: `npm run build`.

A new push to a pull request cancels the run before it: the runs of one pull request share a `concurrency` group. Any other run, the one `deploy.yml` calls on a push included, has a group of its own, so it is never cancelled and never waits behind another.

A final job, `Check`, passes only when all of them did or were skipped by an input. Reported as `check / Check`, it is the check the ruleset "Protect main" requires. `dco.yml` and `scorecard.yml` call the reusable `dco.yml` and `scorecard.yml` the same way (the DCO check is reported as `dco / Signed-off-by`); `codeql.yml` (`analyze`), `contract.yml`, `demo-stacks.yml` and `release.yml` are this repository's own. Raise the pinned SHA in a pull request when the reusable workflows change.

A finding of `npm audit` that cannot be fixed yet goes in `docs/DEPENDENCY_RISKS.md` with its reason, never silenced without one.

## The image: `deploy.yml`

On a push to `main` or `develop`, `deploy.yml` calls `ci.yml` first; nothing is built or published unless it passes. Then:

1. `build-image` builds the image while `ci` runs and fills the GitHub Actions layer cache (`type=gha`). Nothing is pushed.
2. `build-and-push` waits for both, builds from that cache (almost all hits; if the cache was evicted it builds in full, only slower), pushes the image to GHCR and attests it.
3. A last `deploy` job calls the maintainers' own deployment hook. It is not needed to build or publish the image, and an operator never runs it.

A push that changes only files the image never contains (`docs/**`, Markdown files, `.claude/**`, the issue and pull request templates, `release.yml`, `dependabot.yml`; the `paths-ignore` list in `deploy.yml`, which follows `.dockerignore`) triggers nothing. Run the workflow by hand (`workflow_dispatch`) to rebuild without a new commit. A newer push waits for a running one: `concurrency` never cuts a build short.

A push to `main` publishes the image as the short commit SHA and `edge`; a push to `develop` publishes the SHA and `staging`. `latest` and the version tags come only from a release (below). The tags and what an operator should pin are in [Upgrade](../operate/upgrade.md#image-tags). Each pushed digest carries a signed provenance attestation and an SBOM; see [Verify the image](../operate/verify-image.md). The label `org.opencontainers.image.version` is the `version` of `package.json` at that commit, not the tag: a release copies the manifest of the image already built for its commit (see below), and `chore(release)` has set `package.json` to the released version before that commit, so the released image reads `X.Y.Z`. An `edge` image built between two releases reads the previous release's version; its SHA tag and `org.opencontainers.image.revision` say which commit it is. Third-party actions are pinned to a commit SHA with the tag in a comment; update both together.

## Releases: `release.yml`

**Kind:** explanation of how a release is cut ([ADR 0010](https://github.com/bogd3v/micelio/blob/main/docs/adr/0010-semantic-versioning.md) in `bogd3v/micelio` decides the policy). Only the maintainer runs it, by hand from `main` (`workflow_dispatch`); it defaults to a dry run that prints the version and the notes and changes nothing.

1. `scripts/release/version.mjs` reads the titles of the pull requests merged since the last release tag (not a release candidate) and takes the highest bump: `!` is breaking, `feat` adds, the rest fixes. Before 1.0.0 a breaking change raises MINOR and everything else raises PATCH. The first release is the `version` of `package.json`. `--rc` plans `vX.Y.Z-rc.N`, which moves neither `X.Y` nor `latest`.
2. The notes start with "Upgrade notes" (the `upgrade_notes` input, required when a pull request is breaking) and "Compatibility" (the `micelio` release line it was tested with, the `frontend_line` input; the Node range of `engines`; PostgreSQL 18 or newer), then GitHub's generated notes with "Breaking changes" first. A `!` in a pull request title adds the `breaking` label (`pr-labels.yml`).
3. Before anything changes it checks that `frontend_line` is the MAJOR.MINOR of the release, that `package.json` holds the version, that the tag does not exist, that `deploy.yml` passed on the commit and that the image `:<sha>` exists and `:<version>` is not already a different image. In a dry run a failure is a warning. The tag and image lookups go through `scripts/release/lookup.mjs`, which separates "not found" (HTTP 404, `manifest unknown`) from any other error: a network failure, an expired token or a rate limit fails the check with the real error text and is never read as "the tag is free" or "the image is missing".
4. Publishing is a second job, `publish`, in the `release` environment, and only a real run reaches it: the job waits for the required reviewer (the maintainer). It adds the tags `X.Y.Z`, `X.Y` and `latest` to the image already built and tested for that commit (a manifest copy, nothing is rebuilt, so the attestation still applies), then creates the tag and the GitHub release.

Create the environment once (Settings, Environments, `release`): a required reviewer, and deployment branches limited to `main`. A real run then stops at `publish` until the maintainer approves, and only that job asks for `packages: write`; the `plan` job gets `contents: write` because the endpoint that generates release notes asks for it, and writes nothing. This is an approval step, not a barrier against someone with write access: a workflow file on another branch sets its own permissions and could leave the environment out. What limits that is who has write access, and a tag ruleset on `v*` (block updates and deletions), which an environment does not replace.

A published version never changes. To release, merge a `chore(release)` pull request when `package.json` needs the new version (it also moves the default image tags of `compose.*.yml`, `docker-compose.yml` and `demo/*.env.example` to the new `X.Y`; `tests/compose-images.test.ts` fails otherwise, and the frontend image of that `X.Y` must be published too, or the demo cannot pull it), run the dry run, then run it again with `dry_run` off.

## Contract tests: `contract.yml`

**Kind:** explanation, with the commands to run it locally. It checks that the frontend still works against the CMS this repository builds (standard, sections 6 and 7); our own suites boot a real Strapi but never the frontend.

The job builds the `production` image of the commit, loads it into the runner's Docker (it is not pushed) and runs the frontend's suite against it: `npm run test:contract` in `bogd3v/micelio` ([its notes](https://github.com/bogd3v/micelio/blob/main/docs/architecture/contract-tests.md)). The suite starts the image with Postgres and the demo content (`MICELIO_DEMO`), builds the frontend and calls its server routes: site settings, posts, pages, the about page, search, categories, tags, comments, the subscriber write and the refusal of drafts. It also compares the frontend's mock Strapi with this CMS by shape.

- **When it runs:** on every pull request to `main` or `develop`, on every push to `main`, and by hand (`workflow_dispatch`, with an optional `frontend_ref` that replaces the two frontends below). There is no `paths` filter: a required check from a workflow that a filter skips never reports and blocks the pull request.
- **Which frontend:** two jobs of a matrix, `Contract Tests (latest)` and `Contract Tests (previous)`: the latest stable release of `bogd3v/micelio` and the newest release of the previous MINOR, because the CMS of a release line must also serve the frontend of the previous MINOR (standard, section 7; ADR 0010 in `bogd3v/micelio`). `scripts/release/frontend-refs.mjs` picks them from the frontend's tags (dated snapshots and release candidates are ignored); on the first release line there is only `latest`. Each job prints its ref and commit in the log and the step summary. A `frontend_ref` given by hand replaces both (one job, `override`), for example to check a frontend branch or a ref known to be incompatible. The CMS image is built in each job (the layer cache is shared), so the two lines run in parallel and one failing does not cancel the other.
- **The frontend's themes:** from v0.6.0 the default theme (`bogota`) is not in the frontend's repository: its `themes.lock.json` pins it. The step "Install the pinned themes" runs `npm run theme:pull -- --frozen` in the frontend before its build, as the frontend's own `contract.yml` does; without it the build stops with `NUXT_PUBLIC_THEME is "bogota" but that theme is not installed`. The step downloads the package from `ghcr.io/bogd3v/micelio-themes`, a public registry that needs no credentials, so it needs only network access. The previous MINOR (v0.5.5) has the same script, `--frozen` and an empty lock (its `bogota` is in `themes/`), so the step installs nothing there and the same step serves both refs.
- **Why a checkout and not the frontend's reusable workflow:** a called workflow checks out the caller's repository, so it would try to build this CMS as the frontend.
- **Why `cms/` and `frontend/` side by side:** Vite resolves a tsconfig by walking up from each source file. With the frontend checked out inside the CMS, the walk reaches the CMS's `tsconfig.json`, whose `extends: "@micelio/tsconfig"` the job never installs, and the frontend build fails with `TSCONFIG_ERROR`. Keeping them as siblings also keeps the frontend out of the image's build context.
- **It does not gate `deploy`, but it gates merging.** `Contract Tests (latest)` and `Contract Tests (previous)` are meant to be required checks of the ruleset "Protect main" (standard, section 15); the maintainer adds them there once this workflow has reported on a pull request. The names are those of the matrix jobs, so the ruleset lists both; `Frontend refs` is not required.
- **Cost:** the two matrix jobs run in parallel and take 3.5 to 4.6 minutes each (mean 4.1 minutes over 14 pull request runs, 2026-10-13 to 2026-10-19), so a pull request waits about 4 to 5 minutes and uses about 8 runner minutes. Measure again with `gh run list --workflow contract.yml`.
- **Dependabot and fork pull requests:** their `GITHUB_TOKEN` is read-only, so `packages: write` is not granted. The Postgres copy in GHCR is then only read, and `scripts/ci/mirror-image.sh` falls back to Docker Hub when the copy is missing.
- **What `previous` tolerates:** stale known differences and the mock differences accepted for that exact release, and nothing else. The frontend's mock-shape test (`e2e/contract/mock-shape.spec.ts`, "the mock Strapi answers with the shapes of the real CMS") fails when an entry of its `KNOWN_DIFFERENCES` no longer shows, that is, when the CMS now answers better than that frontend expected; that is not a break of the contract (standard, section 6). `v0.7.0` lists `/api/micelio/redirects status: the mock answers 200, the CMS 404`, which this CMS now serves, and a released tag cannot change (standard, section 7, "Tags and artifacts"), so the entry is removed only in the frontend's next release. On `previous` the step "Run the contract suite (previous MINOR)" asks the suite for a Playwright JSON report (`--reporter=github,json`, `PLAYWRIGHT_JSON_OUTPUT_FILE`), keeps its exit status and hands both to `scripts/contract/previous-ref.mjs` (`classifyPreviousRun`): when the only failure is that check, the job passes and lists each stale entry in the step summary, under "Stale known differences of the previous MINOR (reported, not failed)", and as a `Stale known difference` warning annotation. Any other failure still fails the job: an unexpected shape not accepted for that ref, any other failed or timed-out test, a global error, a missing or unreadable report, a CMS that did not start. `latest` and `override` are unchanged: the step "Run the contract suite" runs the suite's command as before and fails on any failure, stale entries included. Known limit: when the stale check fails, the test's next check (`unreached`, mock routes no request reached) does not run, because Playwright stops a test at its first failed `expect`; it checks the frontend's own mock coverage at a released tag, and `latest` still runs it. The maintainer accepted this limit (2026-11-17, bogd3v/micelio-cms#496). **Accepted mock differences:** the same test also fails on its first check (`unexpected`) when the frontend's mock answers what a real CMS never returns. `ACCEPTED_DIFFERENCES` in `scripts/contract/previous-ref.mjs` lists `{ ref, entry, decision }`: a released tag of `bogd3v/micelio`, the exact text the test lists, and where it was decided. The job passes `--ref "${FRONTEND_REF}"` (the matrix ref) and, when the only failed test is the mock-shape test, with one error whose `Received` entries are all accepted for that ref, the run passes and the step summary lists them under "Accepted mock differences of the previous MINOR (reported, not failed)" with their decision, and as an `Accepted mock difference` warning annotation. An entry applies to one released tag: the same entry under another ref, or with no `--ref`, or any entry not in the list, fails the job. The list has one entry, `/api/pages $.data[].seo.metaSocial: in the mock, not in the CMS` for `v0.8.1`, whose showcase page answers `seo.metaSocial: []` that the CMS never returns (the frontend's `PAGE_POPULATE` leaves it out); the mock was fixed in `bogd3v/micelio#946` (`v0.9.0`), which is why `latest` passes, and a released tag cannot change. Decisions D-414-31 (D2) and D-414-33 on bogd3v/micelio-cms#414. An entry is deleted when `previous` moves past its tag (left in place it is harmless, and the next release that touches the list removes it). Known limit: when the `unexpected` check fails, Playwright stops the test there, so its `stale` and `unreached` checks do not run on `v0.8.1`; `latest` still runs all three. `latest` and `override` accept nothing.
- **When it fails:** a change here breaks something the frontend reads (on `previous`, a failure other than stale known differences or accepted ones: see "What `previous` tolerates" above). If the break is on purpose, the pull request says so (`!` in the title and a `BREAKING CHANGE:` paragraph) and the failure is the evidence that the release needs upgrade notes and a frontend pull request; do not switch the job off. If the frontend is wrong, fix it there.

Run it locally with Docker, next to a checkout of the frontend:

```bash
docker build --target production -t micelio-cms:contract .
cd ../micelio && npm ci && npm run build
CONTRACT_CMS_IMAGE=micelio-cms:contract npm run test:contract
```

## Demo stacks: `demo-stacks.yml`

**Kind:** explanation, with the command to run it on the host. Nothing else runs the demo stacks of this repository on Docker, the engine of CI and of the operators: `contract.yml` builds the image and never starts `compose.static.yml`, `compose.landing.yml` or `compose.demo.yml`. The workers and verifiers run them on rootless Podman (ADR-0002 of `micelio-engineering`, Decision 4: the compose files are the single source for both engines, and CI proves the Docker path), so this job is the Docker proof, with no override but `ports:`.

Each job builds the `production` image of the commit (loaded into the runner's Docker, not pushed) and runs `npm run test:demo-stacks` (`scripts/demo-stack-check/`):

- **`Demo stacks (compose.static.yml)`** (2 rebuilds) and **`Demo stacks (compose.landing.yml)`** (1 rebuild), a matrix with `fail-fast: false`: the stack comes up, `site` answers `200`, `run --rm build` runs and exits `0` with no `are required`, `/out is not writable` or `Permission denied` in its output (the builder read `build.env` and wrote `demo-site`), `site` answers `200` again, and the first admin, created with a throwaway password that is never printed, reads `GET /theme-picker/last-rebuild`: `lastRebuild.status` is `succeeded`.
- **`Demo stack (compose.demo.yml)`**: `init`, `theme-store`, `db` and `cms` come up, `cms` is healthy (`GET /_health` answers `204`) and the frontend answers `200` at `/blog/starting-a-balcony-garden`, the first article the demo seed creates. Then `GET /api/theme/status` says that the frontend's server installs themes from the registry (`theme store on`), and a file the frontend writes in its theme store as its own user is read again after the frontend alone is recreated (`theme store kept`): on Docker this is what proves that `theme-store` gave the volume to that user. The static and landing jobs cover `init`, `db` and `cms` through `extends`, not the server-rendered `frontend`.

The script runs each stack under the project name `demo-check-<random>`, with a compose override written outside the repository that changes only `ports:` of `cms` and `site` to free ports on `127.0.0.1`, so it runs beside other stacks. In every case, also on failure (it then prints the stack's logs) and on SIGINT or SIGTERM, it runs `down -v --remove-orphans` (spawned detached, in a process group of its own, so a second Ctrl-C cannot interrupt it and leave volumes) and deletes the override; it never removes an image.

- **Which paths start it:** pull requests to `main` or `develop` that touch `compose.static.yml`, `compose.landing.yml`, `compose.demo.yml` (both extend it), `demo/**`, `scripts/demo-secrets.js`, `scripts/builder-last-run.sh`, `scripts/demo-stack-check/**`, `Dockerfile`, `docker-entrypoint.sh`, `package.json`, `package-lock.json` and the workflow itself. It also runs by hand (`workflow_dispatch`) and once a week (Monday 05:23 UTC, with no `paths` filter, on `main`).
- **Which images:** the CMS image is built from the commit (from `main` on the weekly run). The builder (`ghcr.io/bogd3v/micelio-builder:0.11`) and the frontend (`ghcr.io/bogd3v/micelio:0.11`) are the released images the compose files name by default, resolved to their digest and printed in the log and the step summary, so a pull request is checked against what an operator gets with these files and the run says which. They are public pulls: no registry login and no `secrets.` reference; the token is `contents: read`. When a release raises the default tags of the compose files, raise `BUILDER_TAG` and `FRONTEND_TAG` in the workflow in the same pull request: `tests/demo-stacks-workflow.test.ts` fails otherwise.
- **Why weekly:** a new patch of the builder or the frontend that breaks a stack is found with no change in this repository.
- **It is not a required check.** The `paths` filter means it never reports on a pull request it skips, and a required check that never reports blocks the pull request (`contract.yml` has no filter for that reason). Dropping the filter is a decision on cost, which the maintainer owns.
- **Cost:** each job builds the CMS image (the layer cache is shared) and runs `nuxt generate`; `timeout-minutes` is 30. The minutes per job are measured on the pull request's run (`gh run list --workflow demo-stacks.yml`); not measured yet.
- **When it fails:** a change broke a stack on Docker, or a new patch of the builder or the frontend did. Read the logs the script prints. A compose file that is wrong on Docker is fixed in its own pull request, never by an override in the job.

Run it on the host (Docker or Podman) with the images it needs:

```bash
docker build --load --target production -t micelio-cms:demo-stacks .
export MICELIO_CMS_IMAGE=micelio-cms:demo-stacks
MICELIO_BUILDER_IMAGE=ghcr.io/bogd3v/micelio-builder:0.11 npm run test:demo-stacks -- --file compose.static.yml --rebuilds 2
MICELIO_IMAGE=ghcr.io/bogd3v/micelio:0.11 npm run test:demo-stacks -- --file compose.demo.yml
```

## Pull request labels and release notes

`.github/workflows/pr-labels.yml` labels each pull request from its conventional title prefix: `feat` → `enhancement`, `fix` → `bug`, `docs` → `documentation`, `refactor` and `style` → `refactor`, `test` → `testing`, `ci` → `ci`, `perf` → `performance`, `chore` → `code-quality`. The scope `security` adds `security` and the scope `deps` gives `dependencies` (Dependabot pull requests are skipped). A `!` after the type or scope also adds `breaking`, and removes it when the title is edited without it. `.github/release.yml` groups GitHub's generated release notes by those labels, with "Breaking changes" first. The labels are repository settings, so a fork creates them once.

## The Dockerfile

A multi-stage build:

1. **base**: Node 22 Alpine with the production environment.
2. **deps**: production dependencies only.
3. **build**: all dependencies (`--include=dev`, because `NODE_ENV=production` would otherwise skip the esbuild and TypeScript the build needs) and the Strapi build.
4. **production**: the compiled JavaScript from `dist/config` and `dist/src` (never the TypeScript source: Strapi's runtime loads only `.js` and `.json` config), the admin build from `dist/build` (without it `/admin` fails with "file not found"), `database/`, and two scripts: `scripts/demo-secrets.js` (the demo Compose `init` service) and `scripts/generate-keys.js` (the install guide). The other scripts stay out of the image. It installs `tini` (PID 1, forwards SIGTERM) and `su-exec`, and runs `docker-entrypoint.sh`, which fixes the ownership of `/app/public/uploads` and `/app/.tmp` and starts node as the unprivileged `node` user. The health check uses busybox `wget`, since the image has no `curl`.

The base image is pinned by digest (`FROM node:22-alpine@sha256:… AS base`), so two builds of one commit start from the same layers. The tag stays in the line for readers and must match the Node major in `.nvmrc`. Dependabot's `docker` ecosystem opens a weekly `chore(docker)` pull request that moves the digest; major tag changes are ignored and done by hand. To bump it manually, run `docker buildx imagetools inspect node:22-alpine` and copy the top-level `Digest`. npm downloads use a BuildKit cache mount, so the build needs BuildKit (the default in `docker buildx` and in Podman).

`.dockerignore` keeps `node_modules`, `.git`, `.env` files, `public/uploads`, the tests, `docs/`, `.github/` and agent tooling out of the image.

### Change the Dockerfile

Build and run it locally before you open the pull request:

```bash
docker build -t micelio-cms:test .
docker run -p 1337:1337 --env-file .env micelio-cms:test
curl -i http://localhost:1337/_health   # 204
```

### Add an environment variable

Add it to `.env.example` with a comment, to [Configure](../operate/configure.md), and to the code with a neutral default or as required (standard, section 5). Environment variables are not version-controlled, so the documentation is the record.
