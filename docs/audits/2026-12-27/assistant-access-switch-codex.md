# Full garden access switch audit — 27 December 2026

Codex reviewed `de94ae9fb9048f551ff8ac7b80d1bf8401b2b6a8` plus the changes on
`codex/assistant-access-switch-1227`. This check covered the owner’s Assistant
connections page, existing grants, garden edits, limited connections and the
MCP approval request. These are isolated checks. Deployment and full results
are tracked separately on [issue #35](https://github.com/rorymclark-prog/ImbewuField/issues/35).

## What was already done

The [garden access audit](assistant-garden-access-codex.md) covered MCP-020
through MCP-023. The current and future garden choice, projects, selected
gardens and per-operation permission checks remain. Owner permissions and
other users’ private gardens remain outside this switch.

## Findings and disposition

| ID | User-visible problem or coverage gap | Status | Evidence and next action |
| --- | --- | --- | --- |
| MCP-024 | A grower could change a selection but had no switch for all gardens. | Verified locally | One approved connection switched from a selection to all gardens. Turning off paused writes and restored its previous list. A connection originally set to all kept viewing access. |
| MCP-025 | A switch could suggest an old limited connection had received new permissions. | Verified locally | A limited connection stayed off while the next authenticated tool call returned one scope challenge. Repeating the call preserved the original read permissions. Cancellation and expiry prevented a new prompt. Check the host separately because it controls renewal. |
| MCP-026 | An edit started before the owner paused access could still reach a save. | Verified locally | An outstanding create proposal was denied. Five garden operations were unavailable while paused. Other accounts, injected permissions and stale form submissions were refused. |

## Verification

- Functions built. All 12 connector tests passed. The OAuth and MCP test
  completed 406 checks across 55 tools with isolated Auth, Firestore and
  Storage emulators. Its original image was the public 4000 × 3000 case
  study JPEG. The smaller first fixture could not contain the registration
  corners. No live garden or grant changes.
- Typecheck, 44 focused tests, release notes and whitespace checks passed.
  The phone-length check caught a long release note. It was shortened.
  Full application and CI suites were running at this checkpoint.
- Chrome with a synthetic signed-in account and simulated HTTP responses
  showed [limited access](switch-limited.png), [pending approval](switch-pending.png)
  and [editing enabled](switch-enabled.png) at 390 × 844. Also checked
  [paused editing at 320 × 568](switch-paused.png) and [a rejected update at
  1114 × 676](switch-conflict.png). Clicked the switch in both directions
  and cancelled a request. The app waited for the response to show On.
- This changes the connection screen only. It leaves garden sheet appearance
  and `PLAN_VERSION` unchanged. No physical phone check.

## Next continuation

Check the deployed app and connector independently. Only the account owner
can approve an expanded grant. An assistant that does not start the approval
flow on the scope challenge must reconnect through its own sign-in. Verify the
active connection and its permissions before relying on edits.
