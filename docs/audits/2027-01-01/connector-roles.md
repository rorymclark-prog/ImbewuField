# Assistant connector roles audit — 2027-01-01

- Auditor: Claude
- Reviewed revision: `de88cc1edb945d54a154cb1a7ccbd4c55a355a41` (`main`), plus the changes on branch `claude/project-thread-oh3hat`
- Deployment inspected: not inspected
- Previous audit: none for connector roles. The tool list is in [the assistant tool audit](../../ASSISTANT-TOOL-AUDIT.md).
- Scope: which assistant tools each role is offered, the approval screen, and funder tools
- Evidence type: source review, automated tests, local Firebase emulators with invented records, browser

## What was already done

Access was already decided per call by permission, garden choice, role, grower consent and
funding links. Those checks are kept as they were. The gap was in what was offered: every
connection saw the same full list, whatever the account could use.

## Findings and disposition

| ID | User-visible problem or coverage gap | Status | Evidence and next action |
| --- | --- | --- | --- |
| CR-001 | Every connection was offered all 98 tools. | Implemented | `role-tools.ts`. Farmer and student 86, extension officer 94, organisation 92, funder 11, of 101. One more garden tool from #1533 makes that 87, 95, 93, 11 of 102. Checked again on each call. |
| CR-002 | The approval screen asked people to work through a long permission list. | Implemented | One set per role with every permission written out, and a one-by-one choice. Personal records, costs and harvests stay out unless added. |
| CR-003 | Funders could not see who is in their portfolio. `get_funder_report` gave IDs only. | Implemented | `list_funded_organisations`. The report now uses the same lookup and gives names. |
| CR-004 | Funders had no cohort figures, trends or spreadsheet. | Implemented | `get_portfolio_overview` and `export_portfolio`. Consent is read per subject. Groups under five are withheld, never shown as zero. |
| CR-005 | Funders could not read training evidence already approved for sharing. | Implemented | `get_shared_training_evidence`. Published sessions and shared photos only. Registers are never returned. |
| CR-006 | `preview_map_batch` always fails with a 503, because its quote holds a list inside a list and Firestore refuses to save it. | Open | Reproduced on unchanged `main` in the emulator: "Property quote contains an invalid nested entity". The list is `jobs` in `functions/src/map-batch.ts`. Not changed here. Fix it separately. |
| CR-007 | `functions/copilot-test.cjs` has one failing case, "saved Zones and Planting exports…". | Open | Fails the same way on unchanged `main`. Not changed here. |

## Verification

- Typecheck: clean for the app and the functions
- Full test suite: not run locally. The pull request runs it.
- Emulator flows: programmes, education, reports, mentor, field-write, devices, world and network pass.
  The main flow stops at CR-006. With a temporary local patch for that fault, not committed, it
  passes all 964 checks. The SDK sign-in rate limit was also lifted for that run only.
- Output inspected: approval screen at 390 px for farmer, organisation, extension officer and funder,
  and at 1280 px for extension officer and funder, with invented accounts
- Other limits: no live funder account, no real assistant, no physical phone. Dark mode not inspected.

This changes the approval screen only. `PLAN_VERSION` is unchanged.

## Next continuation

1. Fix CR-006 so map quotes can be saved. The main emulator flow should then pass unpatched.
2. Pull request #1533 adds one tool. Whichever merges second needs its version, tool counts and
   test list joined. Conflicts are limited to the tool audit, `policy.ts`, `package.json` and `plugin.json`.
3. Have one funder reconnect and try the four tools. Older connections lack the two new permissions.
