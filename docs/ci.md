# Checks and deploys

GitHub Actions tests every pull request, deploys every push to `main` and tests the live code on a schedule. Nothing merges by itself: a pull request is merged by hand once `guard`, `test` and `e2e` pass. The workflows are in `.github/workflows/`.

## Setup

Deploys need four repository secrets: `CLOUDFLARE_API_TOKEN` (a token made from the "Edit Cloudflare Workers" template, with your site's zone), `CLOUDFLARE_ACCOUNT_ID`, and `SITE_DOMAIN` and `EMAIL_FROM` (see "Your domain" in the README). `RESEND_API_KEY` and `STRIPE_SECRET_KEY` are repository secrets too: a deploy uploads them to the Worker, and goes red at the end without them.

In branch protection for `main`, require the `guard`, `test` and `e2e` checks from GitHub Actions, and require branches to be up to date before merging. That way a pull request that passed on an older `main` is tested again on the newer one.

## On a pull request

`npm test` is split between two jobs in `ci.yml` that run side by side. `test-unit` runs the type check, the unit tests and the quick checks. It keeps the tests' databases in memory (`TMPDIR: /dev/shm`), because the unit tests write to disk about 60,000 times and a slow disk makes them time out. `test-against-main` runs the two checks that run tests again with code from `main`, `new-tests-fail-on-main` and `unpinned-changes`. The second takes about five seconds for each changed file in `src/` when a test the branch changed notices it. When none does, every other test that imports the file runs too, which takes much longer. `test` waits for both jobs and passes only when both passed. `test/ci-test-jobs.test.ts` fails when a check in `npm test` runs in neither.

`e2e` waits for the end-to-end jobs and passes only when none of them failed and the suite the pull request needs really ran. GitHub counts a skipped required job as passing, so the required check can't be one of the jobs that is sometimes skipped. A draft runs no end-to-end tests, and its `e2e` check fails until it is marked ready for review. A new commit cancels the older run.

A change to the app, its tests or the workflows that run them runs the whole end-to-end suite across thirteen runners. `scripts/e2e-part.ts` shares the spec files out by the times in `e2e/spec-seconds.ts`, and a spec with no time there counts as a typical one. Each runner runs two spec files at a time, each with its own server and database. Playwright takes them in alphabetical order, which can leave one slow spec running at the end while the other worker has nothing to do. The script swaps specs between runners until no swap would make the last runner finish sooner. The Safari and direct-storage specs have one more server each, which both can use at once, so a test there may only read and change its own events. Any other pull request, and every push to `main` before the deploy, runs only `e2e/privacy.spec.ts`. The thirteen runners start at the same time as the `changes` job, which saves about ten seconds, and each works out from the changed files whether it has anything to do. On a pull request that doesn't need the whole suite they stop within seconds, and `e2e` then counts only the privacy spec. A pull request that adds or changes a spec also runs it against `main`'s code, and stops at the first test that fails there, which is all the proof it needs. It fails if every test passes there, or if ten minutes go by without a failure. If the servers never start or a spec won't load on `main`'s code, it only warns, so a fault in the check doesn't block every pull request. The suite uses a local copy of the Worker, D1 and R2, because a preview deploy would put a token that can deploy production inside pull request jobs.

The end-to-end tests run inside Playwright's Docker image, `mcr.microsoft.com/playwright:v<version>-noble`. It is about 3 GB once unpacked, so the thirteen runners download it in the background while they install the packages, then start the container with `docker run`. They first move Docker's image store into memory, because writing the image to disk made starting the container wait another 6 to 10 seconds. The container uses the runner's Node, because the image comes with a newer one. `<version>` must match `@playwright/test` in `package-lock.json`, so bump them together. `test/playwright-image.test.ts` fails when they differ.

`guard.yml` checks what a pull request may touch. It fails when a migration already on `main` changes. For a pull request not opened by the owner, it also fails when an owner-only file changes (the list is under "Steering" in `CLAUDE.md`), or when a workflow line mentions a deployment environment or the Cloudflare secrets. It runs on `workflow_run`, so GitHub uses the copy on `main` and a pull request can't edit the check that judges it.

## Layout faults

Part of the suite opens every page at several sizes and looks for text drawn over other text, text cut off, a page that scrolls sideways and buttons out of reach. `npm test` fails when the app has a route that isn't in `e2e/page-layout-rules.ts`, so add a new page there, or add its route to the ones with no page and say why. A fault that is already on `main` goes in `KNOWN_PROBLEMS` in the same file with its reason. Delete its line in the pull request that fixes it, or the check won't notice if the fault comes back.

## On a push to main

CI runs the checks again, applies new migrations and deploys the Worker. It then checks that `/health` reports the version just deployed, that `/login` loads and that an unknown event link returns 404, and runs the upload smoke test described in the README. If one of those fails, it runs `wrangler rollback` and the run goes red. Rollback restores code only. Migrations stay applied, which is why a migration must work with the code that is already running.

Last, it reads `payments_configured` and `email_configured` from `/health` and goes red if either is false, without rolling back.

## On a schedule

These runs file no issues. A failure shows as a red run in the Actions tab.

`e2e-scheduled.yml` runs the whole suite on `main` every six hours. A test that fails twice in a row turns the run red. One that passes on its retry doesn't, but the `report` job lists it as flaky, and every run keeps its traces. The same workflow reads the live site's `/health` and fails when the nightly jobs last finished more than 26 hours ago.

One green run proves little about a flaky test, so run its spec many times. Add `--ref <branch>` to test a branch other than `main`:

```
gh workflow run e2e-scheduled.yml -f spec=e2e/viewer.spec.ts -f repeat=20
```

`mutation-scheduled.yml` runs `npm run mutate` on `main` once a day. It breaks the code on purpose and sees whether a test notices, for the files listed in `stryker.config.json`. It fails when a runner's score is under 80%, and keeps the HTML report. Two runners take every other file, so add a new file where it keeps the halves about even. Stryker rewrites the files in `src/` while it runs, so `vitest.stryker.config.ts` hands tests that read source text the original file.

## Refreshing screenshots

When a design change is meant to alter the pictures in `e2e/snapshots.spec.ts-snapshots`, retake them on CI, where the fonts match:

```
gh workflow run update-screenshots.yml -f branch=<branch>
```

It commits the new pictures to the branch. GitHub starts no checks for a commit made by a workflow's own token, so push a normal commit after it to run them. Don't close and reopen the pull request. Look at the new pictures before merging.
