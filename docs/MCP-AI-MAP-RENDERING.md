# MCP AI map rendering — delivery gates

## Whole-page integration

An overhead quote binds the whole-page format. Studio and the connector use the same
prompt builder. The worker keeps the original provider PNG separately and checks
its storage readback. The private comparison remains a review aid. The originalUrl
link is short-lived and subject to the same access checks as the comparison.
Existing comparisons without a verified original retain their previous links.
Oblique work remains separate. Switching formats requires a new quote.

## First change: artwork truth and no automatic paid retries

The existing Studio pipeline builds exact composites, protection masks, prompts and a frozen scene in the browser. The background worker previously accepted any returned PNG and wrote `done`, and the connector reported the aggregate `complete`. Studio then independently compared, restored and assembled the result and saved it in a device-local gallery. A provider-complete job is therefore not a gallery entry, nor is a redraw evidence of accurate cartography.

This change records worker-only artwork evidence separately from the browser-created job, with hashes of the checked input, output and optional mask. It checks both engines' PNGs on a common bounded raster (including different provider output resolutions), using the existing pixel difference decision. An unchanged, tinted, erased or unregistrable response cannot enter the ordinary done/assembly path. The current final composition and geometry protections remain necessary. `inspect_render_artwork` provides a no-generation check and optional resized raw image for older retained PNG jobs, only after account/site access checks. It does not claim that a finished gallery artifact exists. The worker now dispatches at most once per sheet: network, timeouts, 429, 5xx and unsupported provider settings are terminal rather than silently buying another image. Existing worker claims and quota/consent checks remain in force.

## Prepared Studio sheets on this branch

The signed-in owner can prepare a set in Studio without calling a provider. The
existing exact renderer runs once for every populated layer, including the base
and sector sheets. PNGs are uploaded to the owner's private render directory.
The pack records the source image digest, frozen Studio scene revision, view,
style and each sheet digest. It does not update the drawing. A prepared set
survives later edits. It is not a request to render the newest revision.

Use `list_map_packs`, then `preview_map_batch` for one model and tier at a time.
The signed-in owner reviews a price ceiling at the private approval link.
A design grant cannot issue that approval. Only then can `submit_map_batch`
queue the original selection. A quote expires within 30 minutes. Replay returns
the original jobs. A second quote for overlapping sheets of the same pack,
engine and tier cannot create a second charge. An intentional new attempt
needs a fresh set and approval. The existing worker enforces quotas at claim
time, so competing work can still exhaust quota between preview and dispatch.

No prices are seeded. A trusted operator must maintain
`app_config/renders.mapRates[engine][quality]` with the exact `model`,
`estimateMicros` and `ceilingMicros` (positive integer millionths of a US dollar
per sheet including input and output), and `validUntil` (Unix milliseconds).
Until an enforceable all-in ceiling is established leave the rate absent.
No estimate alone authorises spending. Before enabling, verify both provider
contracts and ensure the service absorbs any excess above its quoted ceiling.

A successful background job produces a **paired review PNG**. It preserves
the exact Studio panel byte-for-byte at the pixel level, and presents the
illustration separately. This does not certify the AI panel as a factual plan.
`list_finished_maps` and `get_finished_map` expose the private record. The
latter accepts `preview` and `compareWithMapId` for the same source. Download
links expire in five minutes. Storage paths and permanent tokens are not
returned. Screen and visual verification are separate release checks.

## Original acceptance criteria and remaining release checks

Photo packs include an owner-only comparison layer of the complete design over
the registered photo. This uses the same boundary crop as the exact sheets.
The browser omits the layer when the sheet dimensions disagree. Perspective
artwork is limited to side-by-side review. Never infer alignment from AI artwork.
The server does not yet prepare a new revision without Studio or reproduce the
full Studio hybrid compositor. Do not enable billing or release until these limitations and the
following checks have been reviewed.

1. Extract the browser-only scene preparation and finishing code from `DesignGlossy` into a shared, deterministic and server-runnable renderer. Compare all nine sheets across registered drone, satellite and paper, top-down and supported oblique styles. Preserve each exact version's geometry, original photo registration, measured feature quantities and names. Do not silently substitute the connector's different free JPEG renderer for Studio's provider input or final compositor.
2. Add server-owned preview/submit receipts with a frozen revision and asset hashes, immutable exact sheet selection, provider/model, tier, style, view, expected call count, currency and an upper spend limit derived from maintained provider pricing. Quotas currently allow at most five sheets per job and eight per ordinary account per day; a nine-sheet approval must not bypass either. A batch that cannot be executed under current limits must be rejected or explicitly split with its actual charge/count shown. One approval must be bound to one exact receipt, current grant, site and revision. Recheck permissions, personal preference, engine consent, kill switch, quota and expiry at dispatch. Atomically claim a receipt and each attempt, and never retry an ambiguous provider outcome. Keep approval and spending authority separate from ordinary garden-edit access.
3. Run final assembly without a Studio tab from the frozen source, apply exact geometry/chrome and compare the retained visible change. Store the finished map privately with unique identity, source revision/registered imagery, engine/model/tier/style/view, artwork and final artifact digests, and explicit verification/accuracy limits. Never change current or saved geometry. A review candidate is not a factual plan; `verified` must describe which checks actually passed. A device-local gallery entry is not server persistence proof.
4. Provide authorised paginated gallery list/get and short-lived, revocable full-resolution download URLs through the existing private file transfer boundary. Recheck garden access before bytes are streamed; do not expose Firebase bearer download tokens or accept arbitrary storage paths. Stable per-map links should resolve to the private gallery record, not a long-lived public URL.
5. Extend the existing SavedPlanComparison workspace, using the exact same frozen design/source for exact, GPT and Gemini. Verify synchronized pan/zoom, side-by-side/slider and exact overlay layer toggles on a phone and desktop. Do not compare a newer live design with an older artwork without an explicit warning. Show factual labels from the design, not model-invented names or features.
6. Update connector tool coverage, plugin version/skill and deployment together following pending connector releases. Verify synthetic fixtures and mocked providers on two authorised gardens, full test and security lanes on the actual combined tree, and visually inspect all relevant output. Only a specifically authorised paid live render may test live provider generation. A historic retained result may be inspected without buying another.
