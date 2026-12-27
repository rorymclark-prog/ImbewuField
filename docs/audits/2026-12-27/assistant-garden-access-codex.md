# Garden access audit — 27 December 2026

Codex reviewed `65f01747ddb0835bc9fc20affea43873fdb54376` plus the changes on
`codex/assistant-garden-access-1227`. This check covered the account page,
OAuth consent and authorisation of existing, new and grouped gardens. Evidence
here is from the isolated candidate. The full suite, deployment revision and
live checks are tracked in the pull request and on
[issue #35](https://github.com/rorymclark-prog/ImbewuField/issues/35).

## What was already done

The [assistant tool audit](assistant-tools-codex.md) covered MCP-001 through
MCP-019. These checks retain the 55 tools and their existing roles, preview and
confirmation requirements. MCP-019 still covers tour outlines only. This update
extends the access checks in MCP-001, 002, 004, 005, 008 and 011–013 and the
phone review in MCP-007. The [tool inventory](../../ASSISTANT-TOOL-AUDIT.md)
describes the permissions for each task.

## Findings and disposition

| ID | User-visible problem or coverage gap | Status | Evidence and next action |
| --- | --- | --- | --- |
| MCP-020 | Starting a standard connection could leave a grower unable to edit. | Verified locally | The standard request offers creation, editing, attachments, designs and surveys together. The main button excludes personal records, harvests, costs, learning, organisation and operator access. Narrow requests and existing grants retain their limits. |
| MCP-021 | The grower needed to reconnect to work on a newly saved place. | Verified locally | An all-gardens session created a garden, listed it and saved its first editable design. A garden saved separately in the app also appeared. Selected gardens and private projects can change through Assistant connections without new tokens. |
| MCP-022 | An old proposal could still refer to a garden removed from a project. | Verified locally | The server checks current access during writes. A pending survey edit was rejected after removal. Stale revisions, a different owner, extra permissions and an unavailable garden were refused. |
| MCP-023 | A grower could mistake a change in garden selection for permission to edit. | Verified locally | Changing a viewer's list to all gardens preserved read-only permissions. Design creation failed for this viewer. The connection card explains how to approve editing. |

## Verification

- Functions built and 12 connector and comparison tests passed. The OAuth and
  MCP client completed 380 checks across 55 tools against isolated Auth,
  Firestore and Storage emulators. No production writes.
- Typecheck, 44 focused app tests, release-note and whitespace checks passed.
  Full application and CI suites were pending at this checkpoint.
- Chrome with a synthetic signed-in grower showed [the primary action at
  390 × 844](access-full.png), [the last controls at 320 × 520](access-limit.png)
  and [the connection card at 410 × 826](access-manage.png). Checked the
  submitted permissions, selected the last of 24 gardens, scrolled to the
  approval and cancel controls and switched a connection to one project.
- This changes the connection screen. It leaves rendered garden sheets and
  `PLAN_VERSION` unchanged. No physical phone or live approval was simulated.

## Next continuation

Verify the deployed challenge, the private plugin release and the actual
connected host independently. A previously read-only grant needs fresh
approval. Check the returned garden mode and scopes before any real edit.
An assistant explicitly requesting only read access needs to request the
additional garden permissions to show the full option.
