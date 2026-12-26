# ImbewuField assistant coverage

This inventory describes the release candidate. An installed chat may expose fewer actions. Start with the account, selected sites and current permissions. Check the host's own list before promising a task.

## What the connector can do

| Work | MCP tools | What the user can expect |
|---|---|---|
| Account and access | `get_profile`, `get_connection`, `list_sites` | Identify this account, its current role and selected sites. No email or Drive access. |
| New sites | `prepare_new_site`, `create_site` | Prepare a brief without a pin. Save a private place only with the confirmed pin, exact preview and separate create permission. Select it on reconnect. No automatic design or sharing. |
| Photo evidence | `inspect_site_photo`, `prepare_upload`, `finish_upload`, `list_attachments`, `get_attachment` | Check available camera coordinates and timestamps. Import authorised original bytes to an existing selected site. The camera point is not a boundary or proof of what is visible. |
| Historical photos | `prepare_photo_registration`, `list_photo_registrations` | Fit and retrieve a draft alignment for visual review. Leave the base map intact. |
| Surveys and water | `get_site`, `get_site_water_evidence`, `update_site_notes` | Read site and survey evidence. Preview or save notes on a named place. No fabricated water supply or climate observations. |
| Studio and 3D | `get_design`, `get_design_inventory`, `compare_garden_layouts`, `update_feature` | Inventory map symbols and compare proposed positions. The user applies a layout in Studio. Direct edits are limited to permitted labels and status. |
| Reports and rendering | `prepare_site_report`, `get_ai_map_access`, `list_render_jobs`, `get_render_job` | Prepare a private factual brief and follow existing jobs. No paid job, exported document or verified finished map is implied. |
| Budget and costs | `plan_budget`, `prepare_expense`, `record_expense` | Keep estimates separate from actual spending. Record an approved personal cost once. No money changes hands. |
| Records | `get_spending_summary`, `get_sales_summary`, `get_harvest_summary` | Own synced account across all sites with separate consent. Retain measurement units. Sales exclude invoice-linked rows and cannot establish total income or profit. |
| Learning | `get_my_learning` | Own module progress and due dates only. No grading or mentor notes. |
| Programme and funder | `get_organization_production`, `get_funder_report` | The current grant, role and publication controls apply. Funder reports contain published production-area aggregates only. |
| Restricted operations | `get_platform_health`, `set_ai_map_kill_switch` | Requires the platform owner claim and a separately requested permission. Excluded from ordinary discovery. |

## Work still handled in the app

| Area | Additional tools worth building | Conditions before allowing a change |
|---|---|---|
| New site and survey | Compare camera locations, review visible features, draw a first proposed plan, save answers | Ground images in originals, confirm location and measurements, retain revision and an undo path. |
| Climate, energy, soil, atlas and watershed | Retrieve dated source observations and run the existing calculations for a chosen point | Source, units, coverage and gaps must travel together. |
| Calendar, journal, visits and crop plan | List tasks, prepare a visit, revise planting and harvest dates | Preserve the farmer's own calendar, local drafts and cycle links. |
| Harvests, invoices and cash flow | Record produce, issue a sale, reconcile payments, forecast and export | Resolve invoice currency, duplicates, receipt evidence, local sync and reversals first. |
| Reports, tours and maps | Review a report draft, export, narrate and share | Review the actual output, quote any charge and obtain separate approval for spending or publishing. |
| Facilitator, surveys, assignments and assessments | Review assigned learners, record visits and assign work | Enforce learner consent, mentor assignment and tenant checks. Never expose quiz answers through a shortcut. |
| NGO, network, grants and monitoring | View agreed targets, indicator trends and published programme budgets | Require the relevant grant, publication settings and explicit access to each dataset. Do not infer impact from area alone. |
| Exchange, community and feedback | Draft listings, replies and issue reports | Review the audience and exact wording before publishing. |
| Account, billing and organisation administration | Review subscription, roles, data consent and revocation | Keep payment, permissions and destructive actions in first-party screens until separately designed and tested. |

## How to verify

1. Build the Functions package and run `node --test functions/copilot-test.cjs functions/garden-options-test.cjs`. These use the real MCP client and isolated data.
2. Run `functions/connector-dev.cjs` and `functions/connector-test.cjs` inside a disposable local Auth, Firestore and Storage emulator suite with an authorised test JPEG. The test clears its local assistant fixtures. It fails unless every advertised tool completes a successful MCP call. No production credentials are needed.
3. Verify live discovery and the signed-in host separately. A published endpoint alone cannot show whether a particular chat has refreshed its tools or consent.
4. For a real market garden, identify the authorised photo set, retain uncertain or missing fields, check the candidate pin with the grower and show the draft. Never create a live site or transaction just to test a connection.
