# AGENTS.md — ImbewuField

Read automatically by Codex (cloud and CLI) at the start of every task. Claude
Code reads `CLAUDE.md`; this file is the shared contract both must honour.

ImbewuField is a permaculture design and learning app for **smallholder farmers in
South Africa**. Its outputs are farming instructions and site plans that real
people act on. That single fact drives most of the rules below.

---

## 1. Verification matched to the change

**Rory approved parallel, tiered verification on 30 December 2026.** This section
is the verification and merge authority; older queue wording must not override it.
**On 2 January 2027 he moved the full suite to once a night** while he is the only
developer. Merges go ahead on the quick lanes, except for the changes listed below.
Ask him about returning to a full run before every merge once others rely on the app.

Always verify in this order:

1. `npx tsc --noEmit` — must be clean.
2. Run the tests that cover the changed behaviour and its affected contracts.
3. `git diff --check` — no whitespace damage.

During development, run the exact affected test files instead of running the
entire suite after each edit, for example:

```bash
node --import ./tests/register-alias.mjs --test tests/design-export-coherence.test.ts
```

Do not treat this example as coverage of every design change. Select tests by the
affected contracts, including shared consumers. When the scope is uncertain, run
the full suite. `npm test` still runs the entire canonical non-emulator manifest.

For **focused map/rendering changes**, the shared test command is:

```bash
npm run test:render
```

It covers image registration/restoration, frozen-scene recovery, paid-render gates,
labels, legends, presentation geometry, saved maps, exports and AI access controls.
Inspect the actual rendered result too (§5). A UI change outside this group needs
its own affected-feature tests; passing map tests cannot validate unrelated work.

### CI lanes and the production release gate

| Event | Required CI lanes |
| --- | --- |
| Branch push, pull request (including draft), main push | `checks` (typecheck and release notes, blocking on main), `focused-render` (map/export and whitespace), independent `rules`; on pull requests and main also `connector` (the tests in `functions/`, on local emulators) |
| Nightly run on main, manual Tests dispatch | All of the above plus all eight `full-suite` shards and the final `test` aggregate |

`scripts/test-shard.mjs` partitions the same `npm test` file list without changing
its flags, omitting a file or running a file twice. CI runs eight isolated shards,
each with the canonical per-runner concurrency. `test` succeeds only if all shards,
`checks`, `focused-render`, `rules` and `connector` succeed. A skipped `test` on a push or pull
request is expected, **not** a passed full suite. Emulator-backed security tests are
separate and always run; no path filter or test selection can suppress them.

Merging to `main` triggers production deployment. **Before merging a PR, the exact
current head must have passing `checks`, `focused-render`, `rules`, `connector` and
preview build**, its affected tests must pass (the list above), all applicable reviews and
visual checks must pass, and the release-note check must be verified. Re-run when
the head or base changes. No direct pushes to main.

**Get a passing full run on the exact head before merging** a change to:

- logins, roles, organisation/tenant permissions or security and privacy rules;
- how designs and other records are saved, synced or migrated.

Start it with `gh workflow run Tests --ref <branch>` and wait for `test` to pass.

Look at the latest nightly run before merging. If it failed, say so and find out
why; do not merge work that could be related until it is understood.

Consider running the full suite during development for:

- authentication, roles, organisation/tenant permissions or security rules;
- billing, provider dispatch, spending controls or worker/job execution changes;
- saved-data schemas, persistence/sync or changes to measured saved geometry;
- farming calculations, species data, lesson/quiz content or other farming advice;
- shared infrastructure, verification workflows or changes spanning unrelated areas;
- unclear impact, missing relevant tests, or a regression whose scope is unknown.

Every test in the required suites must pass. Never describe a pending or skipped
test as passed, or quietly ignore a related failure. Add relevant tests when needed;
do not choose a smaller group just because a known related test fails. No test
deletion, weakened assertions, paid-generation bypass or security-rule deployment
is authorised. Record scope, exact checks and visual evidence in the PR/issue #35.

The parallel-verification change is explicitly authorised by Rory; it does not
grant general workflow-editing ownership or permission to bypass deployment gates.

**Never edit a test to make it pass.** If a test fails, either the code is wrong or
the test encodes a claim that is no longer true — and the second case needs the
claim rewritten with its reason, not the assertion deleted. Two tests in this repo
failed because they PINNED A CONSTANT rather than a rule: one asserted a 10–12 MB
animation total and failed when the clips were legitimately made smaller; another
asserted "isiZulu is missing slide 13" and failed when that slide was rebuilt.
Both were right to fail and both needed rewriting upward, into the rule they were
really about. Deleting either would have removed real coverage.

**Do not run `npm run build` in a sandbox.** `app/layout.tsx` imports `Newsreader`
and `Public_Sans` via `next/font/google`, so the build fetches from
fonts.googleapis.com at compile time. With no network it fails at the font stage.
That is an environment limit, not a defect — the build is green on Vercel and in
CI. Never "fix" it.

### If `npm test` fails with `ERR_UNKNOWN_FILE_EXTENSION`

Your Node is too old. The tests are TypeScript, loaded by Node's **native type
stripping** — `tests/register-alias.mjs` only registers the `@/` alias resolver,
it does not transpile. Type stripping is default-on from **Node 22.18 / 23.6**;
on Node 20 every test file fails to load.

```bash
nvm install 24 && nvm use 24   # .nvmrc pins 24
```

This is not a broken test setup. Do not rewrite the test script, add `tsx`, or
introduce a build step for tests.

Other known sandbox artefacts, none of them repo defects: `npx tsx` returning
HTTP 403 (no registry access) and any Google Fonts fetch failure.

---

## 1b. There is a queue

> **2026-08-05 — READ THE TOP OF THE QUEUE BEFORE ANYTHING ELSE.** Rory is out of Claude usage
> until Saturday 8 August. Everywhere this repo says *"Claude reviews and merges behind you"*, that
> is suspended for the window: you push, you read the CI result, and **you merge to `main` yourself**
> once the checks required by §1 pass. `docs/CODEX-QUEUE.md` states the full temporary mode and — more
> importantly — what has **not** been widened. Every guardrail in §4 still binds, and the
> `PLAN_VERSION` rule below binds harder, because nobody is reviewing behind you.

`docs/CODEX-QUEUE.md` holds the current backlog, in priority order, one branch per item. Take the
top unstarted item unless you have been given something else. Every item in it was verified real
before it was written down — if you find one is already fixed or its premise is wrong, say so and
skip it. That is a useful result, not a failure.

**Re-read the queue from `origin/main` before you start EACH item — it changes while you work.**

```bash
git fetch origin && git show origin/main:docs/CODEX-QUEUE.md
```

This is not ceremony. Claude edits the queue *during* your run: adding items it finds by rendering
sheets, re-scoping an item whose cause has already been located, marking items done. On 2026-07-29
item 2 (the swapped tank labels) was rewritten from "hunt for an id mismatch" to "re-render and
confirm" because the real cause — a leader-line collision — had been found and fixed an hour
earlier. An agent working from the copy it pulled at start-up would have spent an hour chasing a bug
that no longer existed.

### Never touch `PLAN_VERSION`

**Leave `PLAN_VERSION` exactly as you found it.** Do not bump it, ever, on any branch. If your work
changes what a sheet looks like, say so in your report — "this changes the picture" — and Claude
assigns the version once, at merge.

This rule replaced a more careful one, because the careful one did not work. Agents were told to
read the current value from `origin/main` before each item and pick the next number. It collided
**eight times in two days**: two branches take the same number, and the second change silently
inherits the first's cache entries, so it is invisible to anyone who rendered in between. Then on
2026-07-29 a 25-commit branch bumped on *every commit* — v79 to v97, eighteen bumps, almost all of
it defensive input validation that changes no pixel — and had to be collapsed back to a single bump
at merge.

A version is a shared counter, and a shared counter cannot be coordinated by agents working in
parallel from stale copies. The only fix is that exactly one writer owns it. A bump is also not
free: it re-keys the sheet gallery, so an AI sheet a farmer has already **paid for** stops being
found. That cost belongs to whoever can see the whole merge.

**Deployments are a rationed resource — do not spend one per commit.** The Vercel free plan allows
**100 deployments per 24h across the whole account**, and on 2026-07-29 an overnight run exhausted
it and froze production for the second time in one day. Preview deploys now skip pushes whose diff
is only `tests/**`, `docs/**` or markdown (see `.github/workflows/deploy-preview.yml`), but the
budget is still shared with production: **push each branch once, when it is finished**, rather than
after every commit on it. If you genuinely want a preview of a test-only branch, trigger it by hand
with `workflow_dispatch`.

**Do not stop after one item.** Push the branch, write the report, then take the next item straight
away. Claude reviews and merges behind you; waiting for that review is what turns a long run into a
short one. Only stop when the queue is empty or something is genuinely blocking you — and if it is
blocking, skip to an item it does not block rather than idling.

If the next item touches a file you changed on a branch that has not been merged yet, branch from
that branch instead of `main`, and say so in the report so the merge order is obvious.

### Say so BEFORE the queue runs dry

**When you take the item that leaves three or fewer unstarted, post a comment on issue #35 saying
so, and keep working.** One line is enough: `QUEUE LOW — 3 items left after this one.`

This exists because of what happened on 2026-07-29. The queue emptied, the standing work in S1/S2/S3
took over exactly as written, and the run spent six hours and 5 million tokens on module-by-module
input hardening — real work, correctly done, and not what the project needed most that morning. From
the outside it looked like an agent that had gone off-brief. It had not: **it ran out of brief, and
nobody was told.** The fallback work is deliberately never-ending so a run never idles, which also
means it will never itself signal that it is time to refill the queue.

Refilling is Claude's job. Telling someone the tank is low is yours, and it costs you one comment.

---

## 2. Push, or the work does not exist

Work has been lost to this three times: `codex/drawing-quality` sat invisible for
a day, and commits `240e60e` and `6600c77` were made in sandboxes with no push
destination and died with them.

**Before writing any code:**

```bash
git remote -v && git ls-remote --exit-code origin HEAD >/dev/null && echo "PUSH OK"
```

If that does not print `PUSH OK`, **stop and say so.** Do not start work. A commit
you cannot push is a commit nobody can review, deploy or recover.

Push early and often — this is a shared repo with more than one agent in it, and a
long-running uncommitted change guarantees a conflict.

---

## 3. Ownership — do not edit outside your lane

| Codex | Claude |
|---|---|
| `components/design/DesignGlossy.tsx` | `lib/course-*.ts`, `scripts/*` |
| `lib/producer-prompt.ts` | `lib/user-sync.ts`, `lib/local-tombstones.ts` |
| `lib/render-policy.ts`, `lib/render-jobs.ts` | `lib/tidy-outline.ts`, `snap-edges.ts`, `align-items.ts` |
| `lib/locked-polish-flow.ts`, `lib/sheet-render-route.ts` | `docs/narration/*`, course content |
| `lib/leader-labels.ts`, `lib/render-difference.ts` | `lib/offline-*.ts`, `lib/narration-*.ts` |
| `functions/`, `firestore.rules` | `.github/workflows/*`, `docs/narration/*` |

`lib/water-cartography.ts` is shared — say so in the ledger before changing it.

Coordination happens in **GitHub issue #35** (`rorymclark-prog/ImbewuField`). When
you finish, post the branch and SHA there.

---

## 4. Guardrails — non-negotiable

- **Never mutate saved geometry during rendering.** Items, lines, zones, house,
  driveway, boundary. Presentation scaling is a paint-time concern only; the
  farmer's measurements are the product.
- **Never change or add a plant species name.** Some species are illegal to
  propagate in South Africa under NEMBA, and the existing list was checked against
  primary sources.
- **Never rewrite lesson bodies, quiz questions or rationales.** They are
  calibrated for a low-literacy, isiZulu-first audience. The plainness is the
  design, not a gap to improve.
- **Invent no numbers.** Spacings, yields, timings, rainfall. If a figure is not
  in the source, say it is missing — a plausible wrong number in a farming
  instruction does real harm.
- **Never commit secrets**, `.env*`, `serviceAccount.json`, or logs.
- **If you add audio, add its `lib/course-audio.ts` manifest entry in the same
  commit.** `tests/course-audio.test.ts` enforces both directions — a promised
  clip must exist on disk, and audio on disk must be claimed.

---

## 5. LOOK AT WHAT YOU MADE

This is the rule that matters most on this repo, and the one that has been broken
most expensively.

Rory paid for the AI "Full Treatment" render again and again and got back the
picture he already had. **Six commits over two days were each reported as fixing
it, every one with a green test suite**, because no code in the app had ever
looked at an output image. A pass that returned its own input verbatim satisfied
every check — including the protected-pixel verifier, which a byte-for-byte copy
passes perfectly — and was then stored, labelled "AI polished", and charged for.

His words at the end of it: *"this is still shit meh after days of coding with
codex and you its still shit"*, and *"i am just burning tokens over tokens for no
result"*. Both were fair.

So:

- **A green suite is not evidence that a rendered thing looks right.** Tests prove
  arithmetic and wiring. They cannot see a squashed sheet, a label off the edge, a
  grey slab over a house, or two legends fighting on one page.
- **Never write "fixed" about anything visual you have not seen.** Say exactly what
  you verified and what you did not. "tsc and tests pass; I could not render the
  sheet, so the visual result is unverified" is a good report. "Fixed the sheet
  framing" without a rendered sheet is not.
- **If you cannot see it, say so and hand it back.** Rory or Claude can open a
  preview URL. Every branch push gets one automatically
  (`imbewufield-<slug>.vercel.app`, see §6). Naming the exact thing to look at —
  which sheet, which style, what should be different — is far more useful than a
  confident summary.
- **Where a difference can be measured, measure it.** `lib/render-difference.ts`
  exists for exactly this: `measureRenderDifference(before, after, protectMask)`
  scores an output against its input, excluding protected pixels, and returns
  `redrawn` / `filtered-only` / `unchanged`. If you add a paid render path, wire
  it in — `tests/paid-render-gate.test.ts` enforces that every flow which enqueues
  a paid pass records a baseline to compare against.

The general form: **the check must be able to fail.** A test that pins whatever the
code currently does, a verifier that only confirms the bytes it restored itself, a
word-count rule that cannot fire on the language it was written for — all of these
pass forever and protect nothing. Before you finish, ask what would have to break
for your check to notice, and confirm it actually would.

---

## 5b. Keep audits readable across Claude and Codex

For crop-planning changes or audits, also use
[`docs/audits/CROP-PLANNING-CHECKLIST.md`](docs/audits/CROP-PLANNING-CHECKLIST.md).
Keep source alignment, real-site regression and independent local validation
separate; carry open finding IDs forward rather than restarting the evidence.

For audit work, read `docs/audits/README.md` and the latest dated record for the
area before starting. Save each new audit under `docs/audits/YYYY-MM-DD/` using
`docs/audits/TEMPLATE.md`, link the previous audit, carry forward finding IDs and
record what was actually verified. Add it to the date index. Preserve historical
files and distinguish later fixes from findings that remain open. Push the audit
with the finished branch and link it in issue #35.

## 6. House style

- **Comments explain *why*, not *what*.** Most comments in this repo record the
  real-world observation or bug that forced the code to be the way it is —
  including the farmer's own words where they exist. Match that.
- **One authority per question.** The recurring bug in this codebase is two places
  independently answering the same question and silently diverging. Before adding
  a rule, check whether `lib/sheet-render-route.ts`, `lib/locked-polish-flow.ts`
  or a sibling already owns it.
- **Tests carry the reason too.** A test name should say what breaks for a user,
  not which function it calls.
- Prefer extending an existing `lib/` module over adding a parallel one.

---

## 7. Branches

`main` is production (auto-deploys via `deploy.yml`). All work happens on branches.
Every push to a non-main branch gets its own stable preview hostname —
`imbewufield-<slug>.vercel.app` — via `deploy-preview.yml`, so a cloud-only
contributor can ship something Rory can open on his phone without a laptop.

Every push and PR runs the fast `test.yml` lanes on Node 24; a PR runs them on its
combined tree. The parallel full suite runs nightly and on request. **If you cannot
run the tests in your sandbox, run `gh workflow run Tests --ref <branch>` and read
the CI result** — that is the supported workflow, not a workaround. See §1 for
the release gate.
