# ImbewuField assistant tools audit — 27 December 2026

Codex reviewed `ebe4570a9a2d04b4cc26eafab46c817acbf72c2a` plus the changes on
`codex/mcp-garden-authoring-1226`. Evidence below comes from the isolated
candidate. Release, deployment and live host checks are tracked separately on
[issue #35](https://github.com/rorymclark-prog/ImbewuField/issues/35).

## What was already done

The [original audit](../2026-11-03/assistant-connector-codex.md) and
[release integration](../2026-11-04/assistant-release-main-integration-codex.md)
covered authentication, file transfers, permission checks and role boundaries.
The [December phone check](../2026-12-16/market-garden-crop-plan.md) covered
scrolling. Version 1.1 had 32 customer actions and two operator actions.
Its brief, costs, summary reports and draft layout comparisons remain available.
The [tool inventory](../../ASSISTANT-TOOL-AUDIT.md) links each task to its
MCP actions and lists the workflows still handled by the app.

## Findings and disposition

| ID | Coverage gap | Status | Evidence and next action |
|---|---|---|---|
| MCP-001, 002, 004, 005, 008, 011–013 | A connection can lack the authority a listed action needs. | Verified locally | Discover 53 customer actions and two owner actions. Check the actual grants in `get_tool_coverage`. Existing note access cannot write surveys, plans or harvests. Verify native discovery after deployment. |
| MCP-003, 006, 009 | A photo location can be mistaken for an outline or a reference for a file. | Verified locally | Compare metadata from same-site originals. Small transfers use MCP, then storage readback. Rechecked a JPEG and synthetic PDF. No production load test or automatic feature tracing. |
| MCP-007 and December MCP-01 | Optional permissions could put the buttons out of reach. | Verified with synthetic account | See the phone captures below. A signed-in physical phone remains unverified. |
| MCP-010, 014, 015 | Translation, identity and the generic host icon | Previous findings retained | Keep the icon, display name, server and prompts. No change to native icon rendering or language coverage is claimed. |
| MCP-016 | A saved place alone has no Studio design. | Verified locally | A first design, confirmed corners, bed, shed, growing area, pipe and move persist through the app reader. Crossed traces, moving recorded items, unsupported species, invalid neighbours and stale edits are rejected. |
| MCP-017 | An incomplete interview could overwrite the survey. | Verified locally | Draft, discard and submit have distinct outcomes. Preserve phone edits, nested observations and explicit zero. Reject a stale draft. |
| MCP-018 | Production and spending records have different scopes. | Verified locally | An approved personal harvest appears once. Compare whole cents across the owner's synced records. Sale drafts leave invoices and balances alone. |
| MCP-019 | A tour can overlook the subject of a stop. | Partial | Saved feature IDs produce ordered bounds and existing or proposed status. Camera playback, narration and final publication still need their own checks. |

## Verification

- Functions built. All 12 connector and comparison tests passed. The OAuth and
  Firebase emulator run completed 348 checks and exercised all 55 advertised
  actions. It made zero production writes. The harness also checks both the skill
  and audit against live test discovery.
- App typecheck passed. All 43 focused checks passed after shortening an update
  line for phones. The full suite and render checks were running separately at
  the time of this record. Check issue #35 for final outcomes. Whitespace passed.
- The [390 × 844 review](connector-permissions.png) shows design and survey access
  checked separately. At [320 × 520](connector-bottom.png) scrolling reached both
  decisions beneath 24 synthetic sites. The submitted fixture contained only the
  last site and those two optional scopes. At 1366 × 480 all checkboxes started
  clear and wheel input in the gutter reached both buttons. Chrome used the real
  component and compiled CSS with simulated account and consent responses.
- Studio sync accepted the exact saved JSON. The app map converter and GeoJSON
  export agreed, including all four corners. This verifies coordinates only.
  No real garden was rendered, edited or used to test a write. No change to
  the way existing sheets are drawn was intended. `PLAN_VERSION` is unchanged.

## Next continuation

Check the deployed server separately from the private plugin release. Verify
the connected account and selected sites, then check which actions are enabled.
A real design still needs source evidence and confirmed positions. Keep sharing,
billing, assessment and invoice decisions in the app. Track follow-up work against
the open areas in the inventory.
