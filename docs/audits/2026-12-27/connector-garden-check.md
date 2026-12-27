# MCP garden workflow check — 27 December 2026

This branch builds on the garden access switch in #1453. The exercise used one
authorised private site. Its coordinates, site content, photos, exports and
connection references stay out of this repository.

| Ref | Reproduced | Change and check |
| --- | --- | --- |
| MCP-027 | A session retained the previous connection after OAuth approval. A fresh client saw the new grant. | Compare the active reference and host tools with the server catalogue. The owner can refresh a stale client. A server cannot replace credentials held in the host. Tested a missing granted tool and a current catalogue. |
| MCP-028 | Inventory returned a 404 for a pin with no map. | Return an empty inventory and a permitted next step. A grant with design access can start with a preview. |
| MCP-029 | A first report counted three symbols and missed six paths and areas. | Retain the old symbol count and give separate status totals for all features. Nine features survived private export and tour read-back in one revision. |
| MCP-030 | The visit repeated two answers waiting in a draft. | Assistants with survey consent see pending fields separately. Drafts never become report facts. Tested missing, stale, pending and read-only cases. |
| MCP-031 | A garden without map jobs took eight calls to confirm. | Scope both the file and job queries by owner and garden before applying the page limit. Tested with 55 unrelated records in each collection. Confirm query availability after deployment. |
| MCP-032 | Tour preparation returned only bounds. | Optional private SVG plan for 1–12 stops. The default response is unchanged. Check reported order, stale revisions, input limits and reduced motion. A schematic cannot validate field conditions. |

## Checks

Functions compiled. Thirteen unit tests and 25 app tests passed. A real SDK
client ran 428 checks across 55 tools with local Auth, Firestore and Storage
emulators. The first run with an extra test login exhausted the SDK quota.
The privacy check now reuses the same viewer and retains all replay checks.

A separate local MCP replay used feature pages read through the authorised
connector. Every stop matched its saved position, order and recorded status.
Chrome showed the correct highlight on all nine stops. Reduced motion stopped
the animation. Visually inspected the shade-house layout, bed highlight, water
point and sorting bench. No private images attached to this public audit.

Full checks and deployment are tracked on the PR and issue #35. The animation
is an opt-in plan in the assistant response. It has no audio, payment or
publication step. No change to measured geometry, sheet rendering or PLAN_VERSION.
