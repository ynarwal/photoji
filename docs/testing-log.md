# Testing log

This is a running log of the work to make the tests catch about twice as much and finish 30% sooner. Newest entries go last.

## Targets

- **Speed:** the median time for CI on a pull request that runs the whole suite. It was about 350 seconds on 24 December 2026, so the target is 245 seconds or less. `npm test` on a runner averaged 95 seconds, so its target is 67.
- **Strength:** the amount of code checked by mutation testing, which breaks the code on purpose and sees whether a test notices. At the start it made 1,417 small breaks across 14 files, and tests caught 91% of the ones it scored. The target is 2,834 or more, with at least 91% caught. The weakest file was `src/features/expiry/jobs.ts`, which deletes expired events: 38 breaks there went unnoticed, so it comes first.
- **No compromise:** no test, assertion or retry is dropped or loosened, and no runners are added.

## Log

### 24 December 2026: share the end-to-end specs out by time

CI dealt the specs to its ten runners in alphabetical turn. Going by the median times from eight scheduled runs, that gave the busiest runner 188 seconds of tests and the quietest 130. `scripts/e2e-part.ts` now goes by recorded times, which gives every runner 156 to 161 seconds.

The expected saving is about 30 seconds of the 105 needed. It is a prediction until CI runs it.

### 24 December 2026: load the migrations as one file

Every runner applied the 71 migrations one at a time through `wrangler d1 migrations apply`. That took 18 seconds in CI's container. Running the same SQL as one file takes under one second. The schema comes out the same, and the only row that differs holds the time the migration ran. A broken migration still stops the run. The unit tests still apply the migrations one by one, so that path stays tested.

The expected saving is about 17 seconds on every end-to-end job. The local Docker run now uses the balanced split too.

The whole end-to-end suite then passed in CI's container, all ten parts. Three iPhone tests needed their retry with five parts running at once. Run alone, with no retries, those specs passed 40 times out of 40, so the cause was load on the laptop.

### 24 December 2026: check every word of the nightly emails

A host could have been sent a deletion warning with no text on its button, or a summary with the wrong count of photos waiting, and no test would have failed. `test/nightly-emails.test.ts` now checks the full text of all four nightly emails and what the log says when one can't be sent. The mutation score of `src/features/expiry/jobs.ts` went from 78% to at least 92%.

### 24 December 2026: stop waiting out real timers in browser tests

Seven tests in six specs waited in real time for something the page's clock can skip. One always lost 15 seconds on a request that could never be sent, because the test had taken over the page's clock. The others waited for an 8-second message to go away, or for a 10-second limit. They now move the page's clock forward and keep the same limits. Together they went from about 70 seconds to 5, and passed three times each with no retries.

### 24 December 2026: cover payments, photo storage and photo actions

None of this code was in the mutation run. 105 new tests cover the gaps it showed: what Stripe is told, who is refused and why, limits at the exact edge, uploads that arrive half-finished, and what happens when storage or the database fails. The share of breaks caught:

- photo actions: routes 86% to 97%, queries stayed at 98%
- plans: routes 91% to 99%, queries 85% to 90%, pack refunds 81% to 87%
- photo files: routes 89% to 90%, queries 83% to 90%

Seven files joined `stryker.config.json`, which takes the run from 1,417 breaks to 2,955. Adding up the separate runs, tests catch 2,567 of the 2,749 scored breaks, or 93%. At the start they caught 1,181 of 1,293. The combined nightly run has not run on CI yet. The nightly run is split over two runners, because one would have needed about 150 of its 180 minutes.

Two small files stay out, because most of what is left in them is type checks on database columns that no user could notice: `clips/queries.ts` (74%) and `photo-limit/queries.ts` (71%). Their new tests still run.

### 24 December 2026: keep a photo zoomed when it is double-tapped as the viewer opens

An iPhone test that sometimes needed its retry had found a real bug. A photo double-tapped before the viewer was first drawn zoomed in, then snapped back out a moment later. The viewer resets the zoom when its width changes, so that turning the phone fits the photo again, and it took its own opening for a turn. It now notes the width when a finger goes down.

On a starved container the test failed 12 times out of 90 before the fix, and passed 80 times out of 80 after it. Two new tests in `e2e/viewer-zoom.spec.ts` replay the exact order of events. Two earlier fixes, sending both taps together and ignoring the first change of width, did not stop the failures.

### 24 December 2026: run two browser tests at once on each runner

Each runner now runs two spec files at a time, each with its own server and database. The Safari and direct-storage servers are shared by both. Every query the tests make there is tied to their own event, photo or session, so they can overlap. On four of a laptop's processors, one part of the suite went from 145 seconds to 98 with nothing else changed. On two and a half it went from 162 to 135, a smaller gain. The whole suite was then run in CI's container with no retries: all 1,217 tests passed, and the ten parts took 80 to 110 seconds each. Memory peaked at 7.6 GB, and a CI runner has 16. Three at once overloaded a runner on 11 December, so this stays at two.

The local Docker run keeps to one test at a time in each container, because it runs several containers side by side.

A CI runner has four processors, but they are probably slower than a laptop's. The estimate for a full CI run is 210 to 250 seconds, so the 245-second target could be narrowly missed. The median of several CI runs will settle it.

The first CI run was faster but failed one Firefox test twice, with an `InvalidStateError`. Every page asks the browser to register the offline worker once it has loaded, and Firefox refuses while the page is being left. Nothing in the app handled that. `src/client/offline.ts` now ignores that one error and still reports any other. The next page asks again, so guests lose nothing. The natural failure never came back on a laptop, so the cause was found by elimination, then confirmed by making the call run as the page is left. That gives the same error every time without the fix, and is now a test in `e2e/computer-firefox-back.spec.ts`. If the error returns on CI, look again.

### 28 December 2026: start each test file from one migration

Every test file dropped all the tables and ran all 83 migrations again. No database was deployed yet, so the 83 files became one, `migrations/0001_schema.sql`. The tables, columns, indexes and starting rows came out identical. After that check, three tables whose features are gone were left out: `guestbook`, `gifts` and `agent_calls`.

The setup file now calls the test plugin's `reset()`, which empties the database and the bucket, instead of doing it by hand. Emptying the tables and keeping the schema was only a few milliseconds a file quicker, which didn't justify the extra code.

On a busy laptop, setup went from about 118 to 50 milliseconds a file, and from 23% to 8% of the time vitest reports. The whole run barely moved there: the medians were 22.95 and 22.65 seconds, which is within the noise. CI hasn't measured it yet.

### Found so far, not done yet


- The scheduled run still splits by Playwright's own `--shard`, which gave its slowest runner up to 386 seconds of tests.

### 28 December 2026: split the `test` job and measure coverage only where it is read

The `test` job took 82 seconds on a push to `main` with nothing changed, and 210 on a pull request that changed 134 files. Two parts took nearly all of it. The unit tests took 62 to 119 seconds depending on the runner, because every file in `src/` was instrumented for coverage although `untested-changes` reads only the changed ones. `unpinned-changes` took 89 seconds on a pull request with 17 changed files, about five for each.

`scripts/unit-tests.ts` now measures only the changed files. Run in turn on one CI runner with that pull request's files, the unit tests took 38 and 39 seconds, against 57 and 57 with all of `src/`. The report on each file came out the same, and so did the verdicts, including two that should fail. `unpinned-changes` and `new-tests-fail-on-main` moved to a job of their own beside the unit tests. This uses one more runner. No test, assertion or check was dropped.

`unpinned-changes` still grows with the number of changed files. A file that no changed test notices costs the most, because every other test that imports it runs too: 22 seconds on a laptop, against 3 for the rest. The end-to-end shards now finish last, so they set the length of a full run.

### 29 December 2026: start the end-to-end shards sooner and use thirteen

The aim is a pull request that runs the whole suite green in under three minutes. The owner has lifted the earlier rule against adding runners, as long as they are free. GitHub allows 20 jobs at once across the whole account.

The three full runs before this took 226, 218 and 207 seconds. Each shard spent about 48 seconds getting ready before its first test. Four things changed:

- The Playwright image now downloads while the packages install.
- Docker keeps the image in memory. Writing 3 GB to disk had made starting the container wait another 6 to 10 seconds. With both changes, a shard is ready in 26 to 31 seconds.
- The shards no longer wait for the `changes` job, which saves about 10 seconds.
- `e2e/spec-seconds.ts` was out of date by up to 30 seconds for one spec. It now holds the medians of three scheduled runs. `scripts/e2e-part.ts` also counts when a shard finishes, not only how much work it has, because a slow spec that comes last leaves the other worker idle. By the new times, that takes the slowest of ten shards from 144 seconds of tests to 100.

Thirteen is the most shards that fit. With fourteen, adding one spec file would break the rule in `test/e2e-part.test.ts` that spreads the iPhone specs evenly. Thirteen shards and the other jobs peak at 15 at once, which leaves room for a small second pull request. The scheduled suite takes 11 more, so a pull request that starts beside it waits: one took 267 seconds that way.

With thirteen shards, two runs that still waited for `changes` took 178 and 171 seconds. Without the wait, four runs took 191, 304, 168 and 168. In the first, a shard landed on a slow runner and its tests took 136 seconds instead of 86. In the second, fetching the code from GitHub stalled for 176 seconds on one runner. So a full run is often under three minutes, but not always.

Three ideas were measured and dropped. Installing the browsers on the runner took 62 to 74 seconds to reach the first test, against 38 with the image. Starting the test servers outside the container gained about 6 seconds and lost 7 stopping them. Turning traces off made the tests 10 to 23% quicker, and pull requests throw the traces away. But the Firefox test that goes back after the link changed then failed every time, with a `NetworkError` that nothing in the app handles. The cause isn't known yet. Find it, then turn traces off for the shards.

The new split also makes one test in `e2e/phone-iphone-scrolling.spec.ts` flaky. It checks that photos load well ahead of a scroll, and it failed its first try in three of six runs, then passed on the retry each time. In the old split it ran after another Safari spec and took about a second. Now it is the only Safari spec on its runner. Alone on a fresh runner the photos take 3 to 4 seconds, and the test allows 5. The next entry has the cause. Opening another page first, to warm up the browser, made it fail every time.

### 29 December 2026: find why three tests failed now and then

**Files left by another test file.** `test/lost-answers.test.ts` once found six extra files in the bucket. The runtime shuts a database or bucket down when nobody has used it for ten seconds, and the plugin's `reset()` skips one that is shut down, without an error. `test/random-photo-actions.test.ts` runs for 20 to 40 seconds and keeps the runtime so busy that its clock falls behind, so both were shut down as it ended. The next file started with its 12 events and 56 files. The file after that got a clean database but still the old bucket, until some file read the bucket. The events in the new database had the same numbers, so their folders already held photos. Which test failed depended on which file ran next on that worker. When it was `test/nightly-emails.test.ts`, all 12 of its tests failed with `FOREIGN KEY constraint failed`, because the 22 albums left behind still pointed at the events it tried to delete. That order failed 4 times out of 4 before and passed 3 out of 3 after.

`cleanStorage()` in `test/clean-storage.ts` now wakes both before `reset()`, then fails with the names of anything left. With only that check and no waking, all 5 full runs failed. `random-photo-actions`, a file that leaves the bucket alone and then `lost-answers`, on one worker, failed like CI 3 times out of 3 before and passed 3 out of 3 after. In a Linux container with four workers, the old setup failed 2 of 12 full runs, and the new one passed 20 of 20.

**A test that ran out of time.** `test/email-cover.test.ts` hit its 5-second limit while every other worker was silent for over 6 seconds too. The unit tests write to disk about 60,000 times, because every test database is a file. With the disk held to 500 writes a second, the run took 136 seconds instead of 28, and `email-cover` and three other files timed out. With the databases in memory on that same slow disk, three runs passed, and with four processors they took 20 and 18 seconds. The `test-unit` job on CI now keeps them in memory. That the failed run had a slow disk is likely but not proven: installing the packages took it 17 seconds, against 6 to 9 in the other runs, while the type check took no longer than usual. On another runner, the tests lost about 0.6 seconds a run waiting for the disk, and none with memory.

**Photos that loaded late on an iPhone.** Safari's engine has no graphics card on a runner, so it builds the code that draws the page itself. The first page on a new machine waits over 3 seconds for that, even on a fast laptop with 8 processors. Until the page is drawn, the browser doesn't tell the app which photos are near the screen, so only the first 12 load. The result is saved on disk, which is why the test was quick when another Safari spec ran before it on the same runner. Deleting only that saved result (`~/.cache/mesa_shader_cache`) made it slow again. The app is fine. The tests in `e2e/photo-scrolling.ts` now wait until the page has been drawn, then allow the same 5 seconds. Only the test's own 30-second limit covers that wait, because it measures the runner and not the app. On one processor in a new container, the old test failed 7 of 10 times and the new one passed 10 of 10. The failures there and on CI both stopped at the same place, `-0.0183` screens ahead. It still fails when the app loads only one screen ahead.

### 29 December 2026: find why a closed folder upload had a photo too many

`e2e/folder-resume.spec.ts` once found 6 photos where it expected 5, then passed on retry. The sixth was not a copy: it was the next photo in the folder. The test stopped uploads after the fifth by having Playwright hold each request and refuse it. When a page closes, Playwright lets go of any request it is still holding, and that request goes out to the server, even with the browser set to offline. Closing the page while the sixth upload was held failed like CI 6 times out of 6.

The spec now refuses those uploads inside the page, so nothing is left to let go of. A new test covers the case the failure hinted at: a photo reaches the server, the page closes before the answer, and Continue sends the rest. The event ends up with each photo once, because the server keeps one photo for each file's SHA-256 hash in an event.

That hash is of the file as sent. A HEIC is turned into a JPEG first, and Chrome, Firefox and Safari's engine each make a different JPEG from the same HEIC. The same browser made the same one every time. So a HEIC added from two different browsers is stored twice.
