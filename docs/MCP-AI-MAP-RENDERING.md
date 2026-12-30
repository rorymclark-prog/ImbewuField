# Whole-page AI maps

Studio and the assistant use the same whole-page prompt. The model draws the
entire sheet including its margins, lettering, key and symbols. Use the
original model PNG as delivered. Never restore pixels, crop, stamp or add
a second legend. The exact plan remains separate and authoritative. A visible
redraw cannot prove any label, measurement, position or quantity correct.

## Preparing the reference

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

Check `get_ai_map_access` before preparation. Its `pricedOptions` lists
current engine and tier pairs. Account access, quota and authorisation are
still checked separately. Do not retry an uncertain provider outcome.

## Private review

For assistant batches the worker verifies a visible redraw and checks storage
readback for both the original AI PNG and the exact reference. A changed page
shape prompts visual review. The private gallery offers `list_finished_maps`
and `get_finished_map`. Use `downloadUrl` for the whole AI page and `exactUrl`
for the plan. Links expire after five minutes and recheck access on download.
Use the private review link to reopen the result. Older comparison images
are identified separately. Studio's own gallery remains device-local.

Use `compareWithMapId` for the same frozen source. Compare against the exact
sheet, a second engine or the optional registered photo with the design
drawn over it. Only the signed-in owner can retrieve the photo reference.
Use side-by-side review for perspective artwork. Never infer alignment from AI
artwork. Check all labels, legend entries, counts and measurements visually
before using a result. Tests with simulated provider responses establish
delivery behaviour only. A live paid test needs separate consent.
