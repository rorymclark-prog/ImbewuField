// The image-producer prompt builder — extracted so BOTH the /api/image-producer route (synchronous
// Gemini path) and the CLIENT (which builds the prompt to hand to the background render queue, see
// lib/render-jobs.ts + functions/) use the identical prompt. Pure function, no server deps.

// groundRegister is the ONE authority for the ground content/context/absent split, shared with
// drawBlueprintGround and groundRows in components/design/DesignGlossy.tsx — see that function's
// doc in lib/glossy-filters.ts. Importing the pure lib here (not the React component) keeps this
// file server-safe.
import { groundRegister, exactSheetElementRegister, type GlossyLayerFilter } from '@/lib/glossy-filters';
import type { CanvasFrame, PlacedItem } from '@/lib/design-canvas';
import { ELEMENTS_BY_ID } from '@/lib/design-elements';
import { CLASSIC_MAP_MEDIA, isClassicMapStyle, type ClassicMapStyle } from '@/lib/classic-map-media';

export type StylePreset =
  | ClassicMapStyle
  | 'precision_atlas'
  | 'editorial_atlas'
  | 'satellite_overlay'
  | 'field_ledger'
  | 'homestead_storybook'
  | 'extension_blueprint'
  | 'karoo_folk'
  | 'chatgpt_atlas'
  | 'master_atlas'
  | 'photo_plan';

/**
 * Styles where the MODEL draws the labels and the legend, not the browser.
 *
 * Satellite Overlay is the only one: its whole point is a photographic map under a printed graphic
 * overlay, and the legend swatches have to be the same pictorial icons drawn on the map — which the
 * deterministic legend (coloured dots) cannot produce. Selecting it therefore has to win over both
 * the Geometry Lock and the AI-legend toggles, which otherwise route to the browser-drawn chrome.
 */
export function isModelChromeStyle(style: StylePreset): boolean {
  return style === 'satellite_overlay';
}

/**
 * photo_plan and satellite_overlay both keep the real aerial photograph as the map (see their
 * STYLE_LINES entries: "every pixel that is not overlay/design stays the supplied satellite
 * image... under any circumstances"). Every other style paints the ground away. buildSectorRestylePrompt
 * used to send the SAME "turn this into one finished illustrated map, edge to edge" body regardless
 * of style — for these two, that body flatly contradicts the style line it's appended to in the
 * same prompt, and a model resolving that contradiction toward the stronger, absolute-language
 * instruction (STYLE_LINES) produces a "hybrid" indistinguishable from the exact sheet. Rory,
 * after a real paid render: "the hybrid is out and i am not happy with th hybrid... it still the
 * same!" — three tiers (Exact/Hybrid/Full) all near-identical was the visible symptom of this.
 */
export function isPhotoPreservingStyle(style: StylePreset): boolean {
  return style === 'photo_plan' || style === 'satellite_overlay';
}

/**
 * What the ground under a paid render actually IS, which is not the same question as which style
 * the farmer picked.
 *
 * THE THIRD ANSWER WAS MISSING, AND IT COST A RENDER. Rory chose the plain-paper underlay — no
 * photograph at all, white paper, every mark drawn as vector at full sheet resolution — and then
 * pressed AI Polished. The prompt has only ever had two answers to "what is under this?": keep the
 * photograph (photo_plan, satellite_overlay) or PAINT THE GROUND AWAY (every other style). With no
 * photograph to keep, the model was handed the second contract, dutifully invented a ground that
 * does not exist, and returned a flat khaki field. The app then burned the exact artwork and chrome
 * back over it, so the model's only visible contribution was replacing clean white paper with mud.
 * Rory: "It's a mess tho it didn't look like ai polished anything." He was right — on that underlay
 * the paid pass could only subtract.
 *
 * 'paper' is therefore not a style, it is a fact about the source image, and it must OUTRANK the
 * style: asking a model to "keep the real photographed pixels" of a photograph that is not there is
 * the same class of contradiction that produced the indistinguishable hybrids this file already
 * documents. Blank paper is what a published planting drawing actually is — ink on white — so the
 * paid pass has a real job on it: illustrate the elements beautifully and leave the paper alone.
 * Rory's later phone follow-up keeps that fallback for Photo Plan, but chooses a fully
 * illustrated property for painted styles, with white paper around it. Source absence must
 * never be described as a real photograph in either contract.
 */
export type GroundContract = 'photo' | 'paper' | 'paint';

export function groundContractFor(style: StylePreset, groundSource: 'photo' | 'paper' = 'photo'): GroundContract {
  // The phone Earthworks render exposed a different promise: Reference Blueprint should
  // illustrate the property even without a photo. White paper belongs around that illustration.
  // Photo Plan still needs its paper fallback when no factual photograph exists to preserve.
  return isPhotoPreservingStyle(style) ? groundSource === 'paper' ? 'paper' : 'photo' : 'paint';
}

// On the same photographed site, these three paid finishes all came back as shaded aerial
// paintings. Use the medium on the features themselves, where texture is most visible.
const ART_MEDIA: Partial<Record<StylePreset, string>> = {
  ...CLASSIC_MAP_MEDIA,
  homestead_storybook: 'opaque gouache brushwork',
  karoo_folk: 'flat relief-print ink shapes',
  master_atlas: 'fine indigo and graphite engraving',
};

// STYLE_LINES lives further down (with the showcase-prompt rewrite) since both the strict
// buildProducerPrompt below and the showcase prompts share the one definition.

// A staple-garden outline identifies a land use, not a crop mixture. A previous glossary added
// three specific crops to every plot, even when the farmer had named fewer crops or none at all.
// Share this rule across prompt paths so an illustration cannot silently become a planting plan.
const STAPLE_GARDEN_APPEARANCE =
  'the staple garden: one cultivated plot occupying exactly its saved outline. Use only crop identities and growth state explicitly supplied for this plot; never infer a crop mixture from its name, colour, location or outline. If these details are unspecified, use generic cultivation texture without identifiable crop species or an implied growth stage. Keep the plot distinct from surrounding ground: never mown lawn, never a block of trees or shrubs';

// What each coloured placeholder marker on the input composite should become. Module-scoped so both
// the strict buildProducerPrompt and the illustrated buildShowcasePrompt share the one legend.
const FEATURE_LEGEND =
  // Fourth copy of the bed wording (with M.bed, OVERLAY_ICONS.bed and — until this session — a
  // buildLockedIllustrationPrompt that had no glossary at all). Kept in step with M.bed by
  // tests/producer-prompt.test.ts's cross-table check rather than by anyone remembering.
  `a green rectangle marker → a PLANTED vegetable bed in full growth, never bare or freshly tilled ground: dense rows of leafy vegetables filling the rectangle, individual plants visible from above as distinct rosettes and clumps, with only narrow strips of soil between the rows; beds side by side stay separate rectangles and never merge into one green band, hedge or shrub row; an olive-gold area marker → ${STAPLE_GARDEN_APPEARANCE}; a small cylinder/drum marker → a green cylindrical JoJo water tank; a hive marker → a striped beehive; a tree marker → a fruit tree with a full canopy; a hut/shed marker → that building; ` +
  `a grey/tan tinted polygon area → a real driveway surface (gravel or paving) exactly that shape and size, empty of vehicles; a warm-tan tinted polygon area → a paved outdoor patio exactly that shape and size; a blue tinted polygon area → a real dam or pond of open water exactly that shape and size; ` +
  // Line features — drawn into every composite but previously never explained (audit find):
  `a dusty-violet line → a real farm fence following exactly that path (posts + wire); a gold dashed line → a walking path of exactly that route; a light-blue dashed line → a swale (dry on-contour channel; if site fall is known, keep its uphill edge flush and put the spoil bank downslope) along exactly that line; a dark-blue solid line → a buried water pipe route (show as a subtle trench-line); a bright-blue solid line → a drip-irrigation line with sparse emitters along the beds it crosses; a solid violet line → a subsurface filtered-greywater route, buried and never an open channel; a deep-green line → a windbreak hedge of dense shrubs/trees along exactly that line. `;

function geometryLockTail(): string {
  return (
    'FINAL RULE: the source composite geometry is final. ' +
    'Preserve every boundary, roof, driveway, road, line, zone edge, label anchor and marker exactly where it already is. ' +
    'Repaint only the unprotected background around those features.'
  );
}

/**
 * What the site record says, for the cases where a photo alone misleads the model. A grey patch
 * once came back as a metal-roofed building, and planting climbed the wrong side of the swales.
 */
export function artworkGuards(
  structures: string,
  plan: { lines: Array<{ kind: string }>; items: Array<{ defId: string }> },
  fallKnown: boolean,
  source: 'photo' | 'paper',
): string {
  const has = (kind: string) => plan.lines.some(line => line.kind === kind);
  return [
    `RECORDED BUILDINGS: ${structures ? `${structures} ` : ''}These, with any building in the feature register, are the only roofs inside the property. ${source === 'photo' ? 'Any other grey, pale or dark patch, sheet or parked vehicle in the photograph is plain open ground: paint the soil, gravel or grass around it and never a roof, wall or shed.' : 'Leave unrecorded ground plain.'}`,
    plan.items.some(item => item.defId === 'shade_house')
      ? 'SHADE NET: paint thin see-through netting on slim poles over its whole footprint, with the ground and beds showing through. It is never a building, a tunnel or a solid roof.' : '',
    has('swale') ? fallKnown
      ? 'SWALE SIDES: each swale has an open trench on its uphill side and one earth bank on its downhill side, as shaded in the source. Paint plants only on the downhill bank. Keep the uphill edge as bare or short-grassed ground, flush and unplanted, and the trench floor open.'
      : 'SWALE SIDES: the slope is not confirmed. Keep each swale a neutral open trench and plant neither edge.' : '',
    has('fence') ? 'FENCES: the app draws every fence and gate afterwards. Paint the ground beneath them. Add no fence, wall or hedge of your own.' : '',
  ].filter(Boolean).join('\n\n');
}

const WATER_ROUTE_PAINTING = 'Paint the ground beneath the coloured pipe, drip and greywater guides. The app draws these routes and emitters over the finished artwork. Keep every tank and fitting in place. Leave out duplicate pipes.';

/**
 * Geometry Lock's illustration pass — paint the WHOLE sheet, invent nothing.
 *
 * Replaces buildLockedBackgroundPrompt as the locked default. That prompt asked the model to
 * "texture the land continuously without inventing individual trees, beds, ponds, paths or
 * structures" and only inside the plot, which produced exactly what it asked for: a flat green
 * patch clipped into an untouched satellite photo — visibly worse than the deterministic sheet.
 *
 * The fix is not to let the model design more, it is to let it PAINT more. Everything already
 * visible in the photo (existing trees, hedges, lawns, roofs, tracks, neighbouring plots) becomes
 * illustration; nothing that is not already there gets added. The browser still owns every label,
 * legend, north arrow and design overlay, so accuracy is unaffected by the wider brief.
 */
export function buildLockedIllustrationPrompt(
  layerLabel: string,
  stylePreset: StylePreset,
  elementsText = '',
  designBrief = '',
  // Defaults to 'photo' so every existing call site keeps its prompt byte-for-byte. Only the plain
  // underlay passes 'paper', and only it changes.
  groundSource: 'photo' | 'paper' = 'photo',
  footprintRegister = '',
): string {
  const layer = layerLabel.toUpperCase();
  const sheetKind = showcaseSheetKindForLabel(layerLabel);
  const diggingStage = sheetKind === 'earthworks';
  const exactFeatures = elementsText.trim()
    ? `AUTHORITATIVE FEATURE REGISTER: ${elementsText.trim()}.`
    : 'AUTHORITATIVE FEATURE REGISTER: use only the placed features already visible in the source.';
  // WHAT EACH MARKER IS SUPPOSED TO LOOK LIKE — the gap that produced Rory's "the veg beds still
  // look like a hedge and don't have vegetables", after weeks of paid hybrids.
  //
  // This prompt named every feature (the register above) and then described NONE of them. The
  // PLACED-FEATURE CONTRACT below says "replace each marker with a realistic illustration of that
  // named feature" — which asks the model to already know what a South African market-garden bed,
  // a vetiver bank or a tree basin looks like from directly overhead, and to guess when it doesn't.
  // Meanwhile PAINT WHAT IS THERE, a few lines down, hands it a short list of concrete green
  // textures it CAN paint, and "hedges and treelines" is one of them. A strip of undescribed narrow
  // green rectangles lands on the nearest thing the prompt actually described: a hedge.
  //
  // Every other AI path in this file already carries a glossary — FEATURE_LEGEND for
  // buildProducerPrompt, M for buildShowcasePrompt, OVERLAY_ICONS for buildSatelliteOverlayPrompt —
  // and the fifth fix to the bed wording (see M.bed) had been landing in those tables only. This is
  // the fourth documented instance in this one file of a fix reaching some prompt paths and not
  // others; reusing showcaseMarkerGlossary rather than writing a fourth table is the point, so the
  // next bed/basin/vetiver correction cannot miss the app's most-used renderer again.
  const markerGlossary = showcaseMarkerGlossary(sheetKind, elementsText, sheetKind === 'water');
  const medium = ART_MEDIA[stylePreset];
  const ground = groundContractFor(stylePreset, groundSource);
  const onPaper = ground === 'paper';
  const paintGround = ground === 'paint';
  const paintedPhoto = paintGround && groundSource === 'photo';
  const paintedPaper = paintGround && groundSource === 'paper';
  // Kept as its own name because several clauses below mean "do not invent ground" rather than
  // "keep the photograph" — and on paper there is no photograph to keep.
  const photoPreserving = ground === 'photo';
  const waterArtDirection = sheetKind === 'water'
    ? [
        `WATER FEATURE ROLE: polish every already-marked tank, tap, basin, pond and fitting into a recognisable ${medium ? `top-down farm feature in ${medium}` : 'realistic top-down farm feature'} at its exact saved centre, count, orientation and footprint. Blue marks buried pipes and drip lines; purple marks filtered greywater. ${WATER_ROUTE_PAINTING} The app also adds the leaders, labels and legend.`,
        // Painted styles may change texture, never the site's land cover. A dark forest outside
        // every property was an art-direction instruction with no basis in the source photograph.
        // Photo and paper contracts still skip this block entirely.
        paintedPhoto ? `TONAL HIERARCHY: preserve the source land-cover pattern and relative light and dark areas inside and beyond the property. Apply the selected illustration style only to surfaces already evidenced by the source; keep unidentifiable surroundings neutral and do not infer vegetation or terrain. Use contrast to make the saved water features readable from directly overhead.` : '',
        paintedPhoto ? `MATERIAL SEPARATION: distinguish only surfaces identified in the source photograph or saved design through ${medium ?? 'layered watercolor-and-gouache texture with fine dry-brush grain'}. Preserve each surface's identity and extent; use neutral texture wherever its identity is unknown. Where a driveway is present, keep its supplied surface quiet and flat, with no bright border, kerb, raised edge, hatch, shadow or roof-like treatment.` : '',
        `SOURCE LOCK: preserve the exact top-down source crop, scale, aspect ratio, camera position and geometry. Invent nothing: add no trees, beds, tanks, ponds, paths, fences, buildings or other features not already visible or marked. Add no writing or sheet furniture; the app adds those afterwards.`,
      ].filter(Boolean).join('\n\n')
    : '';
  // PHOTO PLAN / SATELLITE OVERLAY — do not repaint the ground, ever.
  //
  // Rory, on a "Full design · Photo Plan · AI hybrid" result: "look how the vegetation from the
  // base image shine through — it muddies the image." The cause is the same contradiction
  // isPhotoPreservingStyle's doc comment already names and buildSectorRestylePrompt already works
  // around (see its own isPhotoPreservingStyle branch, a few hundred lines below) — but this
  // function, the app's MOST-USED AI path, never got the same fix.
  //
  // STYLE_LINES.photo_plan is explicit: "Every pixel that is not a design element stays the
  // supplied satellite image... Do not stylise, filter, wash, engrave, hatch, blur, relight or
  // re-colour the ground under any circumstances." The generic body below it used to say the
  // opposite in the same prompt: "turn this into one hand-illustrated map, paint edge to edge...
  // illustrate the real landscape... existing trees and shrubs as drawn canopies." A model asked to
  // simultaneously preserve every non-design pixel AND repaint the entire landscape resolves the
  // conflict by doing a bit of both — a canopy half-painted over the real bush it was supposed to
  // replace, with the original photographic texture still visible through and around it. That is
  // "muddy" by construction, not a rendering-quality problem to prompt harder against.
  //
  // The fix is the one buildSectorRestylePrompt already proved: give the photo-preserving styles an
  // honest, achievable job that does not fight their own style line — draw ONLY the marked design
  // elements as real objects sitting on the untouched photograph, exactly what STYLE_LINES.photo_plan
  // itself already promises ("vegetable beds as tidy planted rows, fruit trees as full painted
  // canopies... water tanks as solid cylinders... with soft realistic drop shadows so it sits ON the
  // land"). Every other (painted) style keeps the original edge-to-edge illustration instruction —
  // unchanged, so this fix cannot touch the eight styles it was never wrong for.
  const task = onPaper
    ? `TASK: this sheet is a plan DRAWING ON PLAIN WHITE PAPER. There is no photograph and no land beneath it — the white is paper, not ground. Redraw ONLY the marked design elements from the register below as beautiful hand-illustrated botanical plan artwork sitting on that paper, in the manner of a published permaculture planting drawing. Everything you do not illustrate stays exactly the white it already is.`
    : photoPreserving
    ? `TASK: the real aerial photograph beneath this composite is the map and survives intact — see the style line above. Add ONLY the marked design elements from the register below as real illustrated objects sitting on top of the untouched photograph, each with a soft realistic drop shadow so it reads as built or planted on the land, not floating above it.`
    : paintedPaper
    ? `TASK: turn the saved design into one fully illustrated top-down ${layer} property. There is no photograph. Paint the entire property interior as a coherent landscape illustration using only the saved layout and named surfaces. Keep the page beyond the property pure white; complete plant crowns may overlap its edge.`
    : `TASK: turn this exact saved design composite into one visibly polished hand-illustrated ${layer} map. Paint edge to edge — every corner becomes artwork, including the land beyond the property boundary.`;
  const groundClause = onPaper
    ? `KEEP THE PAPER WHITE: every part of the sheet the source leaves blank is drawing paper and must come back the same white, untouched. Paint NO soil, grass, lawn, veld, forest, canopy, terrain, contour, shadow, vignette, wash, tint, texture, grain, paper fibre or background colour of any kind anywhere outside a marked feature — not inside the boundary, not beyond it, not in the corners. A flat invented ground is the single failure this contract exists to prevent: it buries a drawing the farmer chose plain paper in order to print cleanly.`
    : photoPreserving
    ? `KEEP THE PHOTOGRAPH: everything already visible in the source — existing trees, shrubs, hedges, treelines, mown lawn, rough veld, bare and tilled soil, tracks and driveways, paved ground, every roof, neighbouring plots — stays the real photographed pixels, exactly as supplied: native grain, native colour, native shadow. Do not repaint, illustrate, stylise, filter, wash, hatch, blur, relight or re-colour any of it, and do not extend or invent terrain beyond what the photograph shows. The ONLY new artwork anywhere on this sheet is the marked design elements themselves.`
    // Same gap, same fix as buildSectorRestylePrompt's paintWhatIsThere (see its comment): no
    // vocabulary for paved ground meant a concrete slab beside a building had nowhere to go except
    // "more roof". This is the Geometry Lock path — the most-used of the three AI-illustration
    // prompts in this file that each independently describe ground texture — so the gap here is
    // the highest-impact of the three to have missed.
    : paintedPaper
    ? `ILLUSTRATE THE SAVED PROPERTY: source colours are placement guides, not finished flat fills. Turn each traced building into a complete detailed roof within its saved silhouette, ${diggingStage ? 'earthworks into bare worked-soil surfaces' : 'planted beds into distinct cultivated rows'}, and named lawn, soil, paths and paving into their corresponding illustrated materials within the saved areas. Keep paving flat, never roofed. Unknown surfaces may have restrained neutral texture; do not infer crops, structures, terrain, contours or neighbouring land. No large flat green guide polygons, blank roof holes or pasted circular soil tiles.`
    : `PAINT WHAT IS THERE: illustrate the real landscape the photo already shows — existing trees and shrubs as drawn canopies, hedges and treelines, mown lawn, rough veld, bare and tilled soil, tracks and driveways, paved ground (patios, concrete slabs, hard standing) as flat light-grey paving — never roofed, never the driveway's tar-black — and every building as its full roof seen from directly above. Neighbouring plots are painted in the same hand as the rest of the sheet, never left as raw photograph.`;
  const paintedPhotoCompleteness = paintedPhoto
    ? `EDGE-TO-EDGE COMPLETENESS: the source contains a real aerial photograph, so every part of that land must still be represented as finished map artwork. Never replace photographed land with white or cream paper, transparency, empty canvas, an unpainted void or a large flat colour. Open ground still shows its real material — lawn, veld, soil, track or paving — with visible illustrated texture. “No new objects” does not mean “erase the ground”.`
    : '';
  return [
    STYLE_LINES[stylePreset],
    task,
    exactFeatures,
    footprintRegister,
    sheetDrawingScope(sheetKind),
    markerGlossary ? `WHAT THE MARKERS ARE: ${markerGlossary}.` : '',
    designBrief.trim() ? `${diggingStage ? 'ORIENTATION CONTEXT ONLY — the whole-site planting list describes a later stage; draw none of its proposed planting on this digging sheet' : 'WHOLE-SITE CONSISTENCY BRIEF'}: ${designBrief.trim()}` : '',
    `PLACED-FEATURE CONTRACT: every coloured footprint, route and editor marker already visible in the source is a saved feature, not a suggestion. Replace each marker with ${medium ? `an orthographic illustration in ${medium}` : 'a realistic orthographic illustration'} of that named feature at the same centre, count, rotation and footprint. Keep the illustration confined to its saved footprint. Do not duplicate it, omit it, move it or leave an emoji/tool marker in the finished artwork.`,
    `ONE COHERENT DRAWING: coloured source marks are placement guides only, never finished artwork to copy. Repaint every marked feature ${medium ? `using ${medium} across the whole drawing, including roofs, crowns and open ground` : `in one restrained, consistent top-down ${diggingStage ? 'earth-and-soil' : 'botanical'} map style`}. Do not use stickers, clip-art, cut-out collages, cartoon icons, outlined placeholders or repeated code badges.`,
    onPaper
      ? `PAPER FINISH: the app draws exact feature outlines, technical routes, labels, legend and title over your artwork afterwards. Make each illustrated element clean, well-separated and confident enough to read beneath that precise linework — and leave the white between elements genuinely empty, because that white is where the app's labels and leaders land.`
      : photoPreserving
      ? ''
      : paintedPaper
      ? `ILLUSTRATED PROPERTY FINISH: the app adds the measured boundary, labels and inventory after you paint. Your artwork owns the roof, driveway and all property materials; it will not be covered with flat guide polygons. The outside page and legend remain white. Keep building silhouettes, paths, areas and counts faithful to the saved design.`
      : `HYBRID FINISH: the app preserves the exact property edge and then reinforces exact illustrated roof and driveway geometry, technical routes, labels and legend over your artwork. It does not paste raw satellite or ground tiles back inside the painted property. Make the trees, beds, tanks, basins, structures and ground one continuous, visually rich illustration beneath that precise cartographic linework.`,
    layer === 'ZONES' ? 'ZONE AUTHORITY: paint only existing site materials and structures. Draw no coloured zoning bands, region boundaries, numbers or badges; the app draws the saved zones and calibrated scale after your artwork.' : '',
    waterArtDirection,
    groundClause,
    paintedPhotoCompleteness,
    `INVENT NOTHING: add no tree, bed, tank, pond, path, fence, hedge or building that is not already visible or marked in the source. Where the ground is open it stays open — ${onPaper ? 'blank white paper, with nothing painted on it at all' : photoPreserving ? 'the real photographed ground' : 'fully painted as the same open lawn, veld, soil, track or paving already visible in the source, with no new object added'}. Do not decorate, fill space or redesign the site.`,
    `KEEP THE GEOMETRY: every roof outline, driveway edge, boundary and treeline keeps exactly the shape, size and position the ${groundSource === 'paper' ? 'saved design' : 'photo'} shows. Never crop, shrink, rotate, straighten, cover or plant over any part of a roof.`,
    `VIEW AND FRAMING: flat orthographic top-down, north-up plan only. Keep exactly the source crop, scale, aspect ratio and camera position. No oblique view, perspective tilt, 3D camera, horizon, isometric view, rotation, zoom, recentering or reframing.`,
    `NO SHEET FURNITURE: no writing, numbers, title, legend, key, panel, border, compass, north arrow, scale bar, pin, icon or emoji anywhere in the image. The app draws all of those afterwards.`,
    onPaper
      ? `FINAL CHECK: every marked design element is a finished illustration at the right place, count and footprint; EVERY OTHER PIXEL IS STILL WHITE PAPER, with no ground, terrain, wash or tint invented anywhere; every roof and boundary stays where the source put it; there is no text anywhere.`
      : photoPreserving
      ? `FINAL CHECK: the photograph itself is pixel-for-pixel the same land the source shows, unrepainted; every marked design element is added on top of it at the right place; every roof and boundary stays where the source put it; there is no text anywhere.`
      : paintedPaper
      ? `FINAL CHECK: the entire saved property is illustrated and the surrounding page is pure white; every saved feature keeps its count and position; each roof fills its saved silhouette; no new objects or terrain are inferred; there is no text anywhere.`
      : `FINAL CHECK: the entire frame is illustrated; every saved feature has the exact same count and position; every roof and boundary stays where the source put it; nothing is added; there is no text anywhere.`,
  ].filter(Boolean).join('\n\n');
}

// Superseded by buildLockedIllustrationPrompt above; kept for an instant call-site rollback.
// Withholds all markers and repaints only the editable open ground.
export function buildLockedBackgroundPrompt(
  layerLabel: string,
  stylePreset: StylePreset,
): string {
  const layer = layerLabel.toUpperCase();
  return [
    STYLE_LINES[stylePreset],
    `GOAL: make a complete, premium ${layer} map-art background. Change only the editable open-ground region; keep every protected source feature unchanged.`,
    `FULL RESTYLE: visibly repaint every editable lawn, veld and soil pixel into rich hand-painted cartography. This must be a decisive illustration pass, not a faint tint, filter or lightly softened satellite photo. Leave no raw, dark or photographic satellite texture in the editable region.`,
    `GROUND TREATMENT: use layered watercolor-and-gouache washes, fine dry-brush grain, varied sage and olive greens, warm buff soil, cool blue-green undertones and crisp tonal separation around protected roofs and access surfaces. Keep open ground open: texture the land continuously without inventing individual trees, beds, ponds, paths or structures.`,
    `CHANGE/PRESERVE CONTRACT: change only the open ground. Do not redraw, reinterpret, extend, split or duplicate any roof or driveway. The app restores clean source geometry and redraws the exact traced structures, access surfaces and design infrastructure deterministically after this artwork pass.`,
    `VIEW AND FRAMING: flat orthographic top-down, north-up plan only. Keep exactly the source crop, scale, aspect ratio and camera position. No oblique view, perspective tilt, 3D camera, horizon, isometric view, rotation, zoom, crop, recentering or reframing.`,
    `BACKGROUND ONLY: add no objects or infrastructure and no decorative icons, map-tool symbols, emoji, pins, callouts, writing, title, legend, panel, border, compass, scale bar or labels.`,
    `FINAL CHECK: the editable land is richly and fully illustrated; protected geometry is unchanged; nothing new has been added; the source framing is unchanged.`,
  ].join('\n\n');
}

// The producer illustrates the marked elements beautifully and recognisably, in place, inventing
// nothing new. The composite the model receives has the farmer's placed elements drawn as coloured
// markers; elementsText names what each is so the model draws it as the real thing.
export function buildProducerPrompt(
  layerLabel: string | undefined,
  stylePreset: StylePreset,
  elementsText: string,
  mapKind: 'base' | 'full' = 'full',
  retry = false,
  designBrief = '',
  items: PlacedItem[] = [],
): string {
  // NEVER BRIEF THE MODEL ON NOTHING — same guard, same reasoning as buildSatelliteOverlayPrompt
  // (audit finding, 2026-07-25: this path had no guard at all, so a boundary-only design on any
  // non-satellite style passed the UI-level layerContentCount gate with an empty elementsText and
  // the model invented content to fill the page). Scoped to mapKind==='full': the 'base' map
  // legitimately renders from the photograph alone with no placed elements.
  if (mapKind === 'full' && !elementsText.trim()) {
    throw new Error(
      `Refusing to render${layerLabel ? ` the ${layerLabel} sheet` : ' this sheet'}: it has no elements to describe, and a sheet built from an empty brief is invented, not drawn.`,
    );
  }
  const isLayerMap = !!layerLabel && layerLabel !== 'Full design';
  const titleLabel = layerLabel ? ` (${layerLabel})` : '';
  const task = mapKind === 'base'
    ? `TASK: edit this satellite photo of a real smallholding into a faithful illustrated base map${titleLabel}. Draw the site exactly as it exists today, using the photo as the geometry source.`
    : `TASK: edit this satellite photo of a real smallholding${titleLabel} into a faithful illustrated site map.`;
  const layerFocus = isLayerMap
    ? `LAYER FOCUS: this is the ${layerLabel!.toUpperCase()} sheet. Make that layer the clearest thing on the page. The rest of the site stays a calm supporting background in the same style.`
    : `LAYER FOCUS: paint the whole property as one complete illustrated map, with the real site layout preserved from the source image.`;
  const keepExact =
    `KEEP EXACT: preserve the source framing, scale, crop and north-up orientation. Keep the property boundary, driveway, road, roofs and all marked features in the same pixels and the same counts.`;
  const viewRule =
    `VIEW: flat orthographic top-down plan only. No oblique shot, no perspective tilt, no 3D camera, no horizon, no isometric view.`;
  // This is the artwork pass only. The app adds the title, legend, north arrow and scale after
  // generation. Asking the model for those here made it shrink/reframe the source map, then the
  // deterministic compositor added a second panel around an already-reframed image.
  const layoutRule =
    `CANVAS: produce edge-to-edge map artwork at exactly the source crop, scale and orientation. ` +
    `Do not add a title block, legend panel, paper border, north arrow, scale bar or outer margin. ` +
    `Do not rotate, zoom, shrink, crop, recenter or reframe the property. Use the selected style's palette and brushwork only; the app adds all sheet furniture afterwards.`;
  const noInvent =
    `Photographic inset seams, repeated blur strips and exposure joins are not physical roads, fences or walls. Ignore those image artefacts. NO INVENT: do not add any roads, roofs, trees, beds, ponds, paths, labels, shadows or other features that are not already marked or visible in the source image.`;
  const speciesInstructions = items
    .filter(i => i.speciesCrownForm && i.label)
    .map(i => `The tree marked '${i.label}' is a ${i.speciesCrownForm} canopy tree.`)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(' ');
  const featureGuide = showcaseSheetKindForLabel(layerLabel ?? '') === 'earthworks' ? earthworksDrawingContract() + ' ' : FEATURE_LEGEND;
  const drawBlock =
    `DRAW: ${featureGuide}${elementsText ? `The marked features for this sheet are: ${elementsText}. ` : ''}${speciesInstructions ? `${speciesInstructions} ` : ''}` +
    `Paint each marked feature as a clear, recognisable illustration, and only the features that are already marked.`;
  const markerCleanup =
    `MARKER CLEANUP: coloured footprints are temporary placement guides, not finished artwork. ` +
    `Replace them with the named real feature. Do not copy any emoji, map pin, tool icon, badge, ` +
    `selection handle or other editor symbol into the output.`;
  const textRule =
    `NO TEXT in the painted artwork itself: no captions, banners, signage, numbers or compass rose inside the illustration. Labels are added separately after rendering.`;
  const buildingRule =
    `BUILDINGS: paint each building as its full roof seen from directly above, and only the buildings named in the marked-feature list.`;
  const houseRule =
    `HOUSE RULE: keep the house whole and fully visible. Do not crop, clip, cut off or push the roof off the sheet.`;
  const styleRule = isLayerMap
    ? `STYLE NOTE: keep the open ground quiet and natural so the ${layerLabel} layer reads clearly. Use muted grass, veld and soil textures around the marked features.`
    : `STYLE NOTE: paint the whole plot as a finished illustrated landscape with living land, visible ground texture and crisp property edges.`;
  // No legend/heading language here — layoutRule above already tells the model this pass adds no
  // title block, legend panel or sheet furniture at all (the app draws it afterwards). This used to
  // demand "grouped legend sections for RAINWATER, IRRIGATION, FILTERED GREYWATER and NOTES" in the
  // same prompt that told it not to add a legend panel — a direct contradiction (audit finding,
  // 2026-07-25). The grouping/heading logic still exists; it belongs to the app's own deterministic
  // legend (sheetLegendRows) and the showcase/satellite prompts that DO own their own chrome.
  const waterRule = /water/i.test(layerLabel ?? '')
    ? `WATER SHEET: make the water network the hero. Show only tanks, taps, pumps, filters, overflow basins, swales, pipes and drip lines that are already marked or visible; do not invent extra water systems or extra water-related landforms.`
    : '';

  const briefBlock = designBrief
    ? `\n\n=== MASTER DESIGN BRIEF — EVERY SHEET SHARES THIS ONE DESIGN ===\n` +
      `This site has ONE permaculture design. Every sheet in this plan set (base map, zones, water, planting, structures, whole design) depicts THIS SAME design from a different angle, so every sheet must agree about where things are and what they are. The placements below were measured from the real site and are final: do not re-imagine, re-arrange, re-position, resize, rename or re-invent any of them, and never move anything between sheets. Compass directions are relative to the plot and north is the top of the image.\n` +
      `${designBrief}\n` +
      `HOW TO USE THIS BRIEF: it is reference, not a drawing list. It exists so this sheet agrees with its sibling sheets — nothing more. Draw only this sheet's own layer, exactly as instructed above: anything named in this brief that is not in this sheet's marked-features list belongs to a different sheet and must not be drawn here.\n` +
      `=== END MASTER DESIGN BRIEF ===`
    : '';

  // STYLE leads, so if a downstream length clamp ever bites, the one line the model most needs
  // (the art style) is never the part that gets cut. (This was the truncation bug: a 2 000-char
  // worker clamp on a ~4 500-char prompt dropped the trailing STYLE line entirely.)
  const retryBlock = retry
    ? `IMPORTANT: the previous attempt left the plot blank or overly plain. This attempt should paint every editable area as living land.`
    : '';

  return [
    STYLE_LINES[stylePreset],
    task,
    layerFocus,
    keepExact,
    viewRule,
    layoutRule,
    noInvent,
    waterRule,
    drawBlock,
    markerCleanup,
    textRule,
    buildingRule,
    houseRule,
    styleRule,
    retryBlock,
    briefBlock,
    geometryLockTail(),
  ].filter(Boolean).join('\n\n');
}

// Legacy prompt retained for a clean rollback / A-B comparison. Keep this callable so the UI can
// flip the rewritten prompt off without changing the rest of the render path.
export function buildProducerPromptLegacy(
  layerLabel: string | undefined,
  stylePreset: StylePreset,
  elementsText: string,
  mapKind: 'base' | 'full' = 'full',
  retry = false,
  designBrief = '',
  items: PlacedItem[] = [],
): string {
  const noWrite =
    `ABSOLUTELY NO WRITING: the output image must contain ZERO text, letters, words, labels, captions, numbers, legends, banners, signage, compass rose or watermark — not on features, not in corners, nowhere. If you are about to draw any glyph, do not. (Labels are added separately afterwards.) `;
  const noInvent =
    `DO NOT INVENT: draw only what is already visible or marked — no extra gardens, beds, paths, ponds, trees, buildings, fences, vehicles, animals, people or decorations. `;
  const orient =
    `Keep the crop, scale and orientation identical (top of image is north); make the property boundary the crispest line.`;
  const fillIt =
    `PAINT THE WHOLE PLOT: illustrate the ENTIRE area inside the property boundary as a complete, richly hand-painted garden map — the ground (grass, veld, soil, cultivated earth), every building, existing trees and shrubs, and paths. NEVER leave any area blank, white, plain, empty or unpainted — even if only a few features are marked, the whole plot must be a finished, beautiful illustration that matches the real photo's layout. `;
  const roofs =
    `BUILDINGS ARE ROOFS: paint the main house as its roof seen from directly above, matching the exact roof outline and colour visible in the photo — never as a floor plan, never with interior walls, never as a plain white shape. ` +
    `STRICT BUILDING RULE — READ THIS TWICE: paint ONLY the main house's roof, plus any building explicitly marked in the list below. Do NOT paint a second building, shed, carport, garage or any other outbuilding ANYWHERE on the plot, even if a shape near the driveway, a gate, a shadow or a tree canopy looks roof-like to you — those are ALWAYS ground, vegetation or hardstanding, never a structure, unless that exact structure is named in the marked-features list. When in doubt, it is not a building. `;

  const task = mapKind === 'base'
    ? `\nTASK: repaint this satellite photo of a REAL smallholding as a beautiful illustrated BASE MAP of the land exactly as it is today${layerLabel ? ' (the ' + layerLabel + ')' : ''}. Paint what the photo actually shows — the main house, existing trees and vegetation, lawn, bare ground, paths and driveway — plus exactly the marked existing features, and no other buildings (see the strict building rule below). `
    : `\nTASK: turn this satellite photo of a REAL smallholding${layerLabel ? ' (the ' + layerLabel + ')' : ''} into a beautiful illustrated site map. `;

  const isLayerMap = !!layerLabel && layerLabel !== 'Full design';
  const layerFocus = isLayerMap
    ? `SINGLE-LAYER SHEET — READ CAREFULLY: this is the ${layerLabel!.toUpperCase()} sheet of a plan set and must communicate ONLY the ${layerLabel} layer. Every other layer has its own sheet. Do NOT illustrate vegetable beds, crop rows, orchards, flower borders, livestock, tanks or structures unless that exact element is named in the marked-features list below. Existing vegetation stays as plain, flat, muted canopy/ground — never elaborated into a designed garden. `
    : '';

  const fillItCalm =
    `PAINT THE WHOLE PLOT, BUT CALMLY: illustrate the ENTIRE area inside the property boundary — never leave any area blank, white, plain or unpainted — but keep it a QUIET BASE: plain grass, veld, bare soil and existing tree canopies in flat, muted, low-contrast tones, matching the real photo's layout. The ${layerLabel} content must be the only thing that stands out. `;

  const speciesInstructions = items
    .filter(i => i.speciesCrownForm && i.label)
    .map(i => `The tree marked '${i.label}' is a ${i.speciesCrownForm} canopy tree.`)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(' ');

  const drawBlock =
    `Redraw EACH marked feature as an attractive, instantly-recognisable illustration exactly where it is marked and at the same count — ` +
    FEATURE_LEGEND +
    (elementsText ? `The marked features are: ${elementsText}. ` : '') +
    (speciesInstructions ? `${speciesInstructions} ` : '') +
    `Keep the main house, driveway, road and the property boundary exactly in their true position, shape and size; ` +
    `the driveway is a simple access track of the exact traced shape — do NOT turn it into a loop, roundabout, circular drive or turning circle, and do not add extra branches to it; ${orient}`;

  const rules =
    (retry ? `IMPORTANT — YOUR PREVIOUS ATTEMPT FAILED: it left the plot blank / plain white. That is unacceptable. Every part of the plot must be painted as living land this time. ` : '') +
    noWrite + noInvent +
    task +
    layerFocus +
    (isLayerMap ? fillItCalm : fillIt) + roofs + drawBlock;

  const briefBlock = designBrief
    ? `\n\n=== MASTER DESIGN BRIEF — EVERY SHEET SHARES THIS ONE DESIGN ===\n` +
      `This site has ONE permaculture design. Every sheet in this plan set (base map, zones, water, planting, structures, whole design) depicts THIS SAME design from a different angle, so every sheet MUST agree with every other about WHERE everything is and WHAT it is. The placements below were measured from the real site and are FINAL: do not re-imagine, re-arrange, re-position, resize, rename or re-invent any of them, and never move anything between sheets. Compass directions are relative to the plot and north is the top of the image.\n` +
      `${designBrief}\n` +
      `HOW TO USE THIS BRIEF: it is REFERENCE, not a drawing list. It exists so that this sheet agrees with its sibling sheets — nothing more. You must still draw ONLY this sheet's own layer, exactly as instructed above: anything named in this brief that is NOT in this sheet's marked-features list belongs to a different sheet and must NOT be drawn here.\n` +
      `=== END MASTER DESIGN BRIEF ===`
    : '';

  // STYLE leads, so if a downstream length clamp ever bites, the one line the model most needs
  // (the art style) is never the part that gets cut. (This was the truncation bug: a 2 000-char
  // worker clamp on a ~4 500-char prompt dropped the trailing STYLE line entirely.)
  return `${STYLE_LINES[stylePreset]}\n\n${rules}${briefBlock}`;
}

// Illustrated "showcase" prompt — let gpt-image-2 produce a frame-worthy illustrated site plan
// that draws its OWN tidy legend + a few selective labels, instead of the strict no-text pipeline
// that burns our labels on afterwards.
//
// REWRITTEN 2026-07-18 (Fable audit, wf_98da8bd6-d7e) after Rory's own direct-ChatGPT results
// ("a simple prompt") consistently beat this app's output. The audit's diagnosis: the assembled
// prompt had grown to ~5,900 chars (style directive only 4.4% of it) — 15 NEVERs/11 DO-NOTs whose
// forbidden nouns ("shed, carport, garage", "Zone 0/1/2…") plausibly PRIMED the exact bugs they
// were trying to prevent (negation backfire), the full FEATURE_LEGEND + design brief were pasted
// into every sheet describing features that sheet doesn't have (an image model can't honour
// "reference only, do not draw"), and geometry was policed in three redundant paragraphs even
// though the /v1/images/edits COMPOSITE INPUT is what actually anchors geometry (it's processed at
// gpt-image-2's fixed high fidelity — see functions/src/index.ts). Positive-only, per-sheet-filtered
// instructions replace all of that: absence beats negation, and each sheet's marker legend now only
// ever names markers that CAN exist on that sheet (mirrors itemInFilter/lineInFilter below), so a
// non-Zones sheet structurally cannot be told about zones — no counter-rule needed.
export type ShowcaseSheetKind = 'all' | 'zones' | 'water' | 'earthworks' | 'planting' | 'structures';

// Shared plan-set anchor, appended to every style. This is the cross-sheet CONSISTENCY fix: the 5
// sheets of one batch are 5 independent, stateless OpenAI calls (no seed, no shared reference image
// on this endpoint) sharing only this text — so it carries the one thing text CAN pin reliably,
// colour temperature, plus an explicit anti-drift instruction. (The Zones sheet in particular used
// to read warmer/more orange than its siblings — its composite is dominated by red/orange/gold zone
// fills, which pulled the model's own white balance; the M.zones line below addresses that directly.)
const PLAN_SET_ANCHOR =
  ' This sheet is one page of a five-sheet plan set painted in one sitting with one fixed palette: identical colour temperature, paper tone, line weight and brushwork on every sheet. Flat even midday daylight, neutral white balance — no golden-hour warmth, no orange cast, no vignette.';

// The photographic sibling of PLAN_SET_ANCHOR. The painted anchor above mandates "painted in one
// sitting … brushwork", and it sits in the strongest (final) position of the style line — appending
// it to a keep-the-photograph style would argue directly against that style's one essential rule.
const PLAN_SET_ANCHOR_PHOTO =
  ' PLAN SET: this sheet belongs to one set printed in one sitting — identical line weight, identical icon design, identical panel tone and identical lettering on every sheet. Neutral daylight, no warm or orange cast, no vignette, no filter.';

// Every style MUST render the ground as living land — a style that swaps the plot for "paper" or
// blank white is exactly the satellite-disappears failure. Named colours (not just mood words) give
// the model something concrete to hold constant across the 5 independent calls of one batch.
export const STYLE_LINES: Record<StylePreset, string> = {
  watercolour: 'STYLE — Watercolour. Transparent washes on white drawing paper. Build each canopy from overlapping pale leaf-green and olive washes, with a fine broken pencil edge and small areas of untouched white. Let pigment gather at the shaded edge of a crown. Use ochre soil and a cool wash for water. Keep bed corners, paths and roof ridges legible through the paint. Reserve white for light and open ground.',
  graphite_pencil: 'STYLE — Graphite Pencil. Draw on clean white paper entirely in neutral graphite. Use light circular construction strokes for open tree crowns, a small trunk mark, and darker pressure at the shadow edge. Short directional strokes describe roofs, soil and planting. Leave open ground white. Differentiate features with line weight and pencil tone. No colour tint, parchment or all-over grey texture.',
  pen_and_ink: 'STYLE — Pen & Ink. Crisp black pen on white paper. Use thin, open canopy outlines, a small trunk mark, and sparse hatching on the shaded side. Draw beds with clean corners and fine parallel strokes that stop at their edges. Vary pen weight between major outlines and interior detail. Leave generous white space. No grey wash, sepia, solid black crowns or invented contour lines.',
  editorial_atlas:
    'STYLE — Editorial Atlas: a clean contemporary illustrated field atlas. Use precise flat orthographic drawing, delicate ink contours, restrained natural texture and clear uncluttered surfaces. Fixed palette: slate roofs, sage vegetation, buff soil, teal water, ochre summer and indigo winter accents. Fine detailed plants and roof materials, with a light neutral ground and pure white page space. Avoid lush gouache, heavy shadows, dark vignettes, parchment or decorative fencing. This is the quieter editorial companion to Reference Blueprint. Draw artwork only: the app supplies typography, labels, analytical graphics and the white key. Keep the complete supplied site, source crop and geometry; never borrow the reference site’s numbers, features or directions.' + PLAN_SET_ANCHOR,
  precision_atlas:
    'STYLE — Precision Atlas: premium flat orthographic landscape cartography with the lush hand-painted finish of a commissioned garden masterplan. Use layered transparent watercolor washes plus controlled gouache detail, fine dry-brush ground grain, disciplined ink edges and strong figure-ground clarity. Fixed palette: deep slate roofs, layered sage and olive land, cool blue-green accents, warm buff soil, charcoal linework and pure white page space. The result is richly illustrated and print-ready, never a dark satellite filter, never photorealistic, never oblique or isometric. Keep fine roof materials, vegetation textures and clear open surfaces, with no ornamental border or heavy outline. Let the app add its exact boundary, labels and white legend afterwards.' + PLAN_SET_ANCHOR,
  // PHOTO PLAN — the reference-sheet formula, and the reason it exists.
  //
  // Rory spent a paid Master Atlas render on 2026-07-29 and it came back as an invented engraved
  // landscape with his real farm nowhere in it. That style did exactly what its own prompt demands
  // ("never a satellite filter") — and that was a reasonable trade while the basemap was Mapbox's
  // unreadable brown smear over rural KZN, because repainting nothing is an improvement. It stopped
  // being reasonable the moment the licensed Esri imagery landed: there is now a real photograph of
  // the farm underneath, and repainting it trades truth for prettiness.
  //
  // The sheets he holds up as the standard all do the same thing — the aerial photo is UNTOUCHED
  // (neighbouring roofs, real trees, the actual driveway, a parked car) and only the DESIGN is
  // illustrated on top.
  //
  // satellite_overlay already keeps the photograph, so this is its sibling, not a rewrite. The one
  // difference is the part that matters: satellite_overlay is a model-chrome style, so the MODEL
  // letters the sheet and draws the legend — which is precisely where accuracy goes. This style is
  // NOT model-chrome (see isModelChromeStyle), so our deterministic labels, counts and legend are
  // burned on afterwards from the farmer's saved design. The model illustrates; it never writes.
  photo_plan:
    'STYLE — Photo Plan: the real aerial photograph IS the map and must survive intact. Every pixel that is not a design element stays the supplied satellite image — native grain, native colour, real roofs, real tree canopies, real shadows, real ground texture, neighbouring buildings and roads all photographic and sharp. Do not stylise, filter, wash, engrave, hatch, blur, relight or re-colour the ground under any circumstances; do not extend or invent terrain beyond what the photograph shows. The ONLY new artwork is the design itself, illustrated over the photo with soft realistic drop shadows so it sits ON the land rather than floating above it: vegetable beds as tidy planted rows, fruit trees as full painted canopies with visible trunk shadows, water tanks as solid cylinders, compost bays and structures as small semi-3D objects, paths and swales as real surfaces following exactly the routes given. Match the photograph\'s own light direction and time of day so the drawn shadows agree with the real ones. ' +
    'WRITE NOTHING. No labels, no numbers, no legend, no title, no scale bar, no north arrow, no lettering of any kind anywhere on the image — those are drawn afterwards from the farmer\'s saved design and any text you add will collide with them and be wrong. Leave the margins clean. The result should read as a real photograph of a real farm with the planned design already built on it.' + PLAN_SET_ANCHOR_PHOTO,

  // The other style that KEEPS the aerial photograph — but with the model in charge of the lettering
  // and legend, which is the difference between it and photo_plan above. Everything else in this
  // record repaints the ground away, so both photographic entries take the photo plan-set anchor,
  // never the painted one.
  satellite_overlay:
    'STYLE — Satellite Overlay: the real aerial photograph stays the map, and a crisp printed graphic overlay is drawn on top of it. This is a known genre — the annotated satellite overlay used for irrigation schemes, park interpretive maps and resort site plans. The dark green satellite imagery, real roofs, real tree canopies, real shadows and real ground textures all remain photographic and sharp; the only drawn artwork is the overlay layer — small semi-3D pictorial icons with soft drop shadows, a bone-white post-and-wire boundary fence with small round posts, near-black tar surfaces, bright blue dotted irrigation runs, white ALL-CAPS labels on thin white leader lines with small arrowheads, and a white legend panel with dark editorial type down the right side, all inside a dark rounded-corner sheet frame. Fixed palette over the photographic base: chartreuse #B4E000, tank blue #2F6FB5, water blue #2E9BFF, earth brown #7A5230, foliage green #4E8B3A, near-black tar #12140F, white panel #FFFFFF, titling charcoal #1E2418, white lettering. Vector-clean linework and even drop shadows throughout: hard-edged flat vector graphics floating over raw lens imagery — every pixel that is not overlay is the satellite photograph exactly as supplied, native grain, native colour, straight from the sensor.' + PLAN_SET_ANCHOR_PHOTO,
  field_ledger:
    'STYLE — Field Ledger: a hand-inked site plan — fine dark sepia pen linework over rich watercolour, warm credible surveyor character. Fixed palette: sage-green lawn, olive veld, warm buff soil, slate-grey roofs, muted terracotta accents, off-white paper panels. The ground is always painted as living land with visible lawn/veld/soil texture.' + PLAN_SET_ANCHOR,
  homestead_storybook:
    'STYLE — Homestead Storybook: a hand-painted gouache picture-book plate. Use broad opaque brushstrokes, scalloped leaf-green crowns with two or three painted light and shade shapes, and small cream dry-brush highlights. Brush warm ochre and terracotta ground in quiet patches, and use denim blue for water. Describe roofs with a few charcoal brush lines on opaque planes. Fit the painting to the exact bed corners, routes and roof silhouettes in the source. The supplied image describes the site; replace its photographic grain, individual leaf detail and lens shadows with visible brushwork. The brush shapes should read at thumbnail size.' + PLAN_SET_ANCHOR,
  extension_blueprint:
    'STYLE — Extension Blueprint: a polished flat orthographic technical site plan with disciplined ink linework, subtle hand-painted terrain texture, strong figure-ground contrast and high legibility at small print size. Fixed palette: deep slate roofs, layered olive and sage vegetation, cool blue-green water accents, warm buff soil, charcoal linework and off-white paper. The ground remains richly textured living land, never blank white, while every structure stays directly top-down with no perspective or isometric distortion.' + PLAN_SET_ANCHOR,
  karoo_folk:
    'STYLE — Karoo Folk Map: a hand-pulled South African folk-art relief print. Work in broad, interlocking flat ink shapes with crisp hand-cut edges. Render each saved crown as a pine-green silhouette with a few whitewash carved leaf cuts; articulate roof planes with cobalt parallel cuts. Use a limited palette of pine green, cobalt, barn red and whitewash cream, with small sunflower-yellow spot accents confined to the interiors of already marked features. Paths and driveways have quiet solid surfaces. Apply the cut marks inside real shapes, never as dashed route edges, ornamental fences or extra objects. Replace aerial grain, photographic shadows and soft gradients with solid ink and carved negative space. Keep every bed corner, roof angle and open yard from the supplied plan.' + PLAN_SET_ANCHOR,
  chatgpt_atlas:
    'STYLE — ChatGPT Atlas: polished editorial cartography with a hand-painted feel, crisp plan-sheet composition, soft watercolor terrain washes, disciplined ink linework, cream paper border, and highly legible labels. Fixed palette: olive greens, muted blue-greys, warm ochre, parchment cream, charcoal text. The map reads like a premium printed design sheet from the direct ChatGPT examples.' + PLAN_SET_ANCHOR,
  // Deliberately a different texture AND palette axis from precision_atlas (watercolor wash, greens)
  // and extension_blueprint (flat technical ink, olive/sage): engraved crosshatch shading instead of
  // painted washes, and a graphite/indigo ground with a single brass accent instead of any green-led
  // palette — the "capital campaign / board memo" register, not "garden portrait" or "site plan".
  master_atlas:
    'STYLE — Master Atlas: a formal engraved masterplan in the register of a capital-campaign document or a historic land-grant survey, rendered clean and modern. Ground and vegetation are built from fine engraved crosshatch and stipple shading — never a painted wash — with precise contour hachures describing every slope, and a restrained single-weight ink border enclosing the sheet like a cartouche. Fixed palette, deliberately not green-led: graphite charcoal linework, deep indigo-grey ground tones, cool slate roofs, warm bone-white paper, and one disciplined brass-gold accent reserved for water infrastructure and the north arrow/scale device only. Labels sit in a restrained small-caps engraver\'s serif. The result reads as the most formal and authoritative sheet in the set — built to be bound into a funder\'s or board\'s masterplan document — never lush, never watercolor, never casual, never a satellite filter.' + PLAN_SET_ANCHOR,
};

// Per-sheet marker legends — POSITIVE ONLY. Each sheet's prompt names only the markers that can
// exist on that sheet (mirrors itemInFilter/lineInFilter in DesignGlossy.tsx), so absent features
// are never primed and zone entries can never leak onto a non-Zones sheet — by construction, not by
// telling the model "never do X" (the thing the audit found backfires).
// Both marker vocabularies must describe one physical cover, rather than one inventing a roof.
const SHADE_TUNNEL_ART_DIRECTION = 'a shade tunnel marker is a frame covered in porous dark shade mesh, with its crop beds faintly visible beneath. Show the mesh canopy across its exact footprint and thin frame ribs; never an uncovered vegetable bed or a solid metal building roof';

// On a planted sheet the vegetation may change, but it must still sit on the same earthwork.
const PLANTED_BANANA_CIRCLE = 'a banana circle is a SUNKEN pit with a smaller mulch-filled core and a broad rounded raised earth bund around it. Keep the outer edge on its marker footprint and the banana leaves on the rim, leaving the core visible';
const SWALE_LANDFORM = 'a swale is a dry on-contour hollow. Where the site fall is known, the uphill edge stays flush with the original ground and one fuller spoil bank lies downslope. Where the fall is unconfirmed, keep the channel neutral';

const M = {
  // WAS: 'green rectangles are vegetable beds full of cabbages and leafy greens'. Rory, on a
  // finished hybrid: "the veg beds still look like a hedge and don't have vegetables". Two causes,
  // both fixed here. (1) That one clause was the whole instruction, and it led with the container
  // rather than the crop, so a row of narrow green rectangles had nothing telling the model they
  // are individually planted — while `windbreak` two lines down offers "a dense row of shrubs and
  // trees" as a fully-described green band, which is what a strip of unexplained green rectangles
  // collapses into. (2) The already-fixed wording lived only in OVERLAY_ICONS.bed, on the Satellite
  // Overlay path — the same table-drift this file has now been bitten by four times (see the
  // ADDED comments at tree_basin/tap below). Text mirrors OVERLAY_ICONS.bed deliberately: this is
  // propagating an existing fix to the paths that were missing it, not new invention. Described by
  // leaf and habit, never by species — naming a species in a prompt is a propagation
  // recommendation, and which species may be propagated here is regulated (NEMBA).
  bed: 'each green rectangle is a PLANTED vegetable bed in full growth, never bare or freshly tilled ground: dense regular rows of leafy vegetables filling that rectangle, individual plants clearly visible from above as distinct rosettes and clumps in several greens, with only narrow strips of brown soil showing between the rows. Beds standing side by side stay separate rectangles with their paths visible between them — never merged into one continuous green band, hedge, shrub row or treeline',
  staple_garden: `the olive-gold area is ${STAPLE_GARDEN_APPEARANCE}`,
  tank: 'a small drum marker is a green cylindrical JoJo water tank',
  hive: 'a hive marker is a striped beehive',
  tree: 'a tree marker is a fruit tree with a full canopy',
  building: 'a hut or shed marker is that building',
  dam: 'a blue area is a dam or pond of open water, exactly that shape',
  patio: 'a warm-tan area is a paved outdoor patio, exactly that shape',
  // NEAR-BLACK TAR, not "grey strip". This whole function was still describing the driveway as
  // grey, the exact colour rule 8-era code called the ROOF (#3C4247/#3B3A3E) before that got fixed
  // on the composite (DesignGlossy.tsx TAR = '#12140F') — so this function kept telling the model
  // to look for a grey shape while the actual pixels handed to it were near-black, and a model
  // hunting for "grey" over a photograph full of shadow and shade has nothing reliable to lock
  // onto. Say the real colour.
  driveway: 'the near-black tarred strip is the existing driveway — a plain tar access track of exactly its traced shape, empty of vehicles, kept flat and dark; never lawn, never a raised slab, never the same colour as a roof',
  fence: 'a dusty-violet line is a farm fence of posts and wire along exactly that path',
  path: 'a gold dashed line is a walking path along exactly that route',
  swale: `a light-blue dashed swale line follows the saved route; ${SWALE_LANDFORM}`,
  pipe: 'a dark-blue line is a buried water-pipe route, shown as a subtle trench line',
  drip: 'a bright-blue solid line with sparse emitter dots is a drip-irrigation line',
  windbreak: 'a deep-green line is a windbreak hedge of dense shrubs and trees',
  // ADDED — these four had NO entry anywhere in this function, ever. buildShowcasePrompt is the
  // function every default style actually calls (DesignGlossy.tsx:5773/5863); the earthwork-not-
  // plant tree-basin fix and the greywater-line work this session (commits 79b1e78, 4f153f5,
  // 16d5ac8) only ever touched OVERLAY_ICONS below, which belongs to the SEPARATE Satellite
  // Overlay-only buildSatelliteOverlayPrompt. A farmer on any other style got a tree-basin or
  // banana-circle marker with zero drawing instruction attached, and the model fell back to the
  // generic "a plant in a pot" it would guess for an unexplained brown circle. Same story for
  // greywater: no basin description, no line colour explained, so a real greywater system a
  // farmer drew came out as nothing at all. Text mirrors OVERLAY_ICONS' already-fixed language —
  // this is propagating an existing fix to the path that was missing it, not new invention.
  tree_basin: 'a small brown circular marker about 2 m across is a tree basin — draw ONLY the earthwork: a low raised mound of bare soil at the centre, ringed by a doughnut-shaped mulched moat, clear dry ground between mound and mulch. It carries NO plant of its own — never a tree or shrub standing in it',
  banana_circle: PLANTED_BANANA_CIRCLE,
  mulch_bank: 'a hatched rectangular Vetiver Bank marker is a compact block of upright blue-green vetiver tussocks filling exactly that rectangle and no larger, never a band running along the boundary or another line',
  greywater_basin: 'a small brown circular marker about 1.5 m across is a greywater or infiltration basin — a gravel-filled sump with a visible inlet pipe entering one side and low reeds around the rim only, no plant of its own',
  greywater_line: 'a solid violet line is a greywater line — redraw it along exactly its traced route, feeding only the basin(s) it actually reaches; add no branch, fitting or basin that is not already marked. Discharges below mulch, never onto edible leaves',
  zones: 'the large coloured bands are the permaculture zones (Zone 0–5) — paint each as a soft translucent tinted wash laid over the illustrated land, keeping the land, buildings and lighting beneath them in the style’s own palette and neutral daylight, never tinted warm by the band colours',
  // ADDED (audit finding, 2026-07-25): this table had NO entry at all for tap, borehole, or any
  // fitting/earthwork/livestock element — a farmer on any default style (not Satellite Overlay)
  // placing a borehole, a chicken coop or a goat pen got zero drawing instruction. Text mirrors the
  // equivalent OVERLAY_ICONS entries so the two paths describe the same object the same way.
  tap: 'a small tap marker is a plain garden tap on its own — just the spout and handle, no post, no plinth',
  borehole: 'a small blue concentric-circle marker is a borehole — a grey collar ring around the wellhead',
  greywater_fitting: 'a small marker beside a tank or basin is a greywater outlet or diverter — a small grey plastic fitting flush with the ground, a short pipe stub, no gravel bed and no visible basin',
  half_moon: 'a circular earthwork marker is a half-moon water-harvesting basin — a shallow crescent depression open on its downhill side, backed by a low curved earth bund',
  berm: 'a narrow long rectangular marker is an on-contour earth berm — a low grassed ridge running exactly along that line, no taller than knee height',
  terrace: 'a narrow long rectangular marker is a terrace retaining bank — a hatched, textured retained riser face holding back a level change',
  coop: 'a marker is a fixed chicken coop — a small timber hen house on low legs with a sloped roof and a wire-mesh run, no wheels',
  chicken_tractor: 'a marker is a chicken tractor — a small wheeled A-frame ark on skids, NOT the fixed coop',
  shade_tunnel: SHADE_TUNNEL_ART_DIRECTION,
  nursery: 'a marker is a nursery table — a waist-high slatted timber bench with seedling trays under light shade cloth',
  compost: 'a marker is a compost bay — three adjacent open-topped timber-slat bays in a row',
  worm_farm: 'a marker is a worm farm — a stack of 2-3 dark plastic trays on short legs, lidded, never open-topped bays',
  goat_pen: 'a fenced marker is a goat pen — post-and-rail fencing around bare earth, no roof, no animals painted inside',
  pig_pen: 'a fenced marker is a pig pen — solid lower rails around bare earth, no roof, no animals painted inside',
  kraal: 'a fenced marker is a livestock kraal — a ring of stout timber poles lashed close together, bare earth inside, no roof',
  rabbit_hutch: 'a small narrow marker is a rabbit hutch — a raised timber hutch on short legs with a wire-mesh front panel',
  duck_pond: 'a small circular water marker is a duck pond, with reeds and rough grass at the edge, never paved like a garden pond',
  livestock_trough: 'a narrow rectangular marker is a livestock water trough — a low open-topped galvanised-steel trough, no roof',
  biodigester: 'a small circular marker is a biodigester — a sealed dome-topped tank at ground level with one visible inlet pipe',
  market_stall: 'a square marker is a market stall — a simple open-sided timber stall with a pitched roof and a waist-high counter, empty of produce',
  playground: 'a square marker is a children\'s play area — level open ground with a small climbing frame and swing, soft mulch or grass underfoot, no planting inside it and no vehicle track crossing it',
} as const;

type ShowcaseMarkerKey = keyof typeof M;

const SHOWCASE_MARKERS_BY_SHEET: Record<ShowcaseSheetKind, ShowcaseMarkerKey[]> = {
  all: ['bed', 'staple_garden', 'tree', 'windbreak', 'tank', 'tap', 'dam', 'borehole', 'swale', 'pipe', 'drip', 'building', 'hive', 'patio', 'fence', 'path', 'driveway', 'tree_basin', 'banana_circle', 'mulch_bank', 'greywater_basin', 'greywater_line', 'greywater_fitting', 'half_moon', 'berm', 'terrace', 'coop', 'chicken_tractor', 'shade_tunnel', 'nursery', 'compost', 'worm_farm', 'goat_pen', 'pig_pen', 'kraal', 'rabbit_hutch', 'duck_pond', 'livestock_trough', 'biodigester', 'market_stall', 'playground', 'zones'],
  zones: ['zones', 'driveway'],
  water: ['tank', 'tap', 'dam', 'borehole', 'pipe', 'drip', 'driveway', 'tree_basin', 'banana_circle', 'greywater_basin', 'greywater_line', 'greywater_fitting'],
  // Sheet 05. Swale, berm, terrace and half-moon moved off Water when earthworks became its own
  // setting-out drawing; the driveway stays as the orientation mark every sheet carries.
  earthworks: ['swale', 'berm', 'terrace', 'half_moon', 'driveway'],
  planting: ['bed', 'staple_garden', 'tree', 'windbreak', 'driveway', 'tree_basin', 'banana_circle', 'mulch_bank'],
  structures: ['building', 'hive', 'patio', 'fence', 'path', 'driveway', 'coop', 'chicken_tractor', 'shade_tunnel', 'nursery', 'compost', 'worm_farm', 'goat_pen', 'pig_pen', 'kraal', 'rabbit_hutch', 'duck_pond', 'livestock_trough', 'biodigester', 'market_stall', 'playground'],
};

const SHOWCASE_MARKER_MATCH: Record<ShowcaseMarkerKey, RegExp> = {
  bed: /bed|vegetable garden|veg garden/i,
  staple_garden: /staple garden/i,
  tree: /\btree\b|orchard|fruit/i,
  windbreak: /windbreak|hedge/i,
  tank: /tank|jojo|rain barrel/i,
  dam: /\bdam\b|\bpond\b/i,
  swale: /swale/i,
  pipe: /\bpipe\b/i,
  drip: /drip|irrigation line/i,
  building: /\bbuilding\b|(?<!shade )\bhouse\b|\bshed\b|\bhut\b|\bbarn\b|greenhouse|polytunnel/i,
  hive: /hive/i,
  patio: /patio|paving|courtyard/i,
  fence: /fence/i,
  path: /path|walkway/i,
  driveway: /driveway|access track/i,
  tree_basin: /tree basin/i,
  banana_circle: /banana circle/i,
  mulch_bank: /mulch bank|vetiver bank/i,
  greywater_basin: /greywater basin|infiltration basin/i,
  greywater_line: /greywater line/i,
  zones: /\bzone\s*[0-5]\b|permaculture zone/i,
  tap: /\btap\b|standpipe|faucet/i,
  borehole: /borehole|\bwell\b/i,
  greywater_fitting: /greywater outlet|greywater diverter/i,
  half_moon: /half-moon|half moon/i,
  berm: /\bberm\b/i,
  terrace: /terrace|retaining bank/i,
  coop: /chicken coop/i,
  chicken_tractor: /chicken tractor/i,
  shade_tunnel: /shade (?:house|tunnel)/i,
  nursery: /nursery/i,
  compost: /\bcompost\b/i,
  worm_farm: /worm farm/i,
  goat_pen: /goat pen/i,
  pig_pen: /pig pen/i,
  kraal: /\bkraal\b/i,
  rabbit_hutch: /rabbit hutch/i,
  duck_pond: /duck pond/i,
  livestock_trough: /livestock trough/i,
  biodigester: /biodigester/i,
  market_stall: /market stall/i, playground: /playground|play area/i,
};

/**
 * The plan-set sheet a human-facing layer LABEL names.
 *
 * buildLockedIllustrationPrompt — the Geometry Lock hybrid, the most-used AI path in the app — is
 * handed the label ('Planting', 'Water', 'Full design'), never the filter key, so it had no way to
 * ask for this sheet's marker glossary and simply went without one. Falls back to 'all', the widest
 * glossary: an unrecognised label must never silence the marker descriptions entirely, which is the
 * exact failure this mapper exists to fix.
 */
export function showcaseSheetKindForLabel(layerLabel: string): ShowcaseSheetKind {
  const l = layerLabel.trim().toLowerCase();
  if (l.startsWith('water')) return 'water';
  if (l.startsWith('earthwork')) return 'earthworks';
  if (l.startsWith('zone')) return 'zones';
  if (l.startsWith('planting')) return 'planting';
  if (l.startsWith('structure')) return 'structures';
  return 'all';
}

// The same saved bed has two stages: ground to prepare on Earthworks, growing crops on Planting.
// Sharing the planted glossary made the paid setting-out sheet grow a garden over its dig marks.
function earthworksDrawingContract(): string {
  return 'EARTHWORKS SETTING-OUT — BEFORE PLANTING: this sheet shows ground preparation, not the finished garden. Each brown rectangular bed is one bare prepared bed with restrained soil and mulch texture; keep every bed separate at its exact corners, width, length, rotation and spacing. Do not subdivide, merge, lengthen, move or add beds. Each small solid brown pit marker locates one empty tree pit for site review, not a tree canopy, planted basin or pot. These circles identify positions; never infer an excavation diameter, depth or bank height from a symbolic marker. Bare prepared beds have soil edges: add no masonry, timber framing or pale kerbs unless explicitly recorded in the feature register. A marked banana circle has a broad, rounded doughnut-shaped mound of crumbly bare soil around a smaller sunken compost core. Give the ring substantial thickness inward, keeping its outer edge inside the saved footprint. A marked tree basin has a raised central planting mound, a darker mulch-filled annular hollow around it and a low outer soil ring. Show the near and far faces of these earth rings with raking light. Use the exact marker centres and footprints. Keep all three forms distinguishable from above, without banana plants or tree canopies. Where a swale is marked, follow its bends and both endpoints. Swales are dry on-contour excavated channels and raised spoil berms, in earth colours along the exact saved route and width; never blue water pipes, streams, planted hedges, tree rows or invented stone retaining walls. Model a shallow scooped hollow in the local soil beside a single broad, rounded crest of loose spoil. Use soft self-shadow in the hollow, irregular crumbs on the lit crest and shoulders blending into the ground at the saved endpoints. Put the mound on the downhill side indicated by the supplied terrain and guide shading. Where that side is known, gather all the spoil there in one fuller bank with a lit crest and soft toe. The uphill ground stays flush and slopes gently into the hollow, with no raised lip, spoil pile or bright ridge on that side. Keep the cut and bank inside their footprint. Where the guide shows a centred hollow with equal shoulders, the cross-slope is unknown: keep that neutral hollow and do not choose a bank side from the page orientation. Survey hatching and centre marks are setting-out symbols: omit crossbars, pegs, hard kerbs and outlines from the artwork. Preserve existing vegetation visible in the photograph as quiet site context, but add no proposed crops, trees, palms, hedges or flowering plants. The whole-site planting brief is future context only. Keep the number of marked pits, beds and swales. A derived pit symbol is a position to check, never an instruction to excavate.';
}

function sheetDrawingScope(sheet: ShowcaseSheetKind): string {
  if (sheet === 'all') return '';
  const purpose = {
    zones: 'the exact numbered effort-zone regions',
    water: 'water collection, storage, distribution and the already-marked destinations they serve',
    earthworks: 'bare earthworks and digging positions before planting',
    planting: 'the saved planting and cultivation layout',
    structures: 'the saved livestock, structures and access features',
  }[sheet];
  return `SHEET SCOPE: this sheet communicates ${purpose}. The whole-site brief describes other sheets too; it is orientation context, never permission to add their proposed features here. Retain only existing photographic context and the faint context footprints already supplied; keep those subordinate to this sheet's named content. Do not turn this layer into another full masterplan.`;
}

/** Counts alone allowed nine saved beds to become a differently spaced garden. These are
 * image coordinates derived from saved geometry, never new field measurements. */
export function bedFootprintRegister(
  items: readonly PlacedItem[],
  frame: Pick<CanvasFrame, 'imgW' | 'imgH' | 'mPerPx'>,
  filter: GlossyLayerFilter,
  reference: 'supplied image' | 'framed upper-left design image' = 'supplied image',
): string {
  const beds = items.filter((item) => {
    const def = ELEMENTS_BY_ID[item.defId];
    return def?.shape === 'rect' && /^(veg_bed|raised_bed)$/.test(def.id)
      && exactSheetElementRegister(def, filter) !== 'absent';
  });
  if (!beds.length || !(frame.imgW * frame.imgH * frame.mPerPx > 0)) return '';
  const pct = (value: number) => (value * 100).toFixed(2);
  const geometry = beds.map((item, index) => {
    const def = ELEMENTS_BY_ID[item.defId];
    return `${index + 1}: centre(${pct(item.x)},${pct(item.y)}), size(${pct((item.wM ?? def.wM) / (frame.imgW * frame.mPerPx))},${pct((item.hM ?? def.hM) / (frame.imgH * frame.mPerPx))}), rotation ${item.rot ?? 0}deg`;
  });
  const listed: string[] = [];
  let length = 0;
  for (const row of geometry) {
    if (length + row.length > 3000) break;
    listed.push(row);
    length += row.length + 2;
  }
  // In the returned oblique the nine beds and their tunnel both existed, but the model
  // put them side by side. Give it the recorded overlap in physical (rotated) space.
  const shade = ELEMENTS_BY_ID.shade_house;
  const covers: string[] = [];
  let coverTextLength = 0;
  if (exactSheetElementRegister(shade, filter) !== 'absent') {
    for (const item of items.filter(it => it.defId === shade.id)) {
      const angle = (item.rot ?? 0) * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const covered = beds.flatMap((bed, index) => {
        const dx = (bed.x - item.x) * frame.imgW * frame.mPerPx;
        const dy = (bed.y - item.y) * frame.imgH * frame.mPerPx;
        return Math.abs(dx * cos + dy * sin) <= (item.wM ?? shade.wM) / 2 &&
          Math.abs(-dx * sin + dy * cos) <= (item.hM ?? shade.hM) / 2 ? [index + 1] : [];
      });
      if (!covered.length) continue;
      const description = `The saved shade tunnel centred at (${pct(item.x)},${pct(item.y)}) covers the centres of ${covered.length} of the listed beds (bed numbers ${covered.slice(0, 32).join(', ')}${covered.length > 32 ? ', …' : ''}). Paint porous shade cloth directly over those same beds, with rows visible through the mesh.`;
      if (coverTextLength + description.length > 1000) break;
      covers.push(description);
      coverTextLength += description.length;
    }
  }
  const remainder = listed.length < geometry.length ? `; remaining ${geometry.length - listed.length} beds follow their image footprints` : '';
  return `BED FOOTPRINTS — ${beds.length} separate saved rectangles. Coordinates are percentages of the ${reference}, x right, y down; size is unrotated width,height; rotation is clockwise. Preserve every outer corner and gap; crop rows are texture INSIDE one bed, never extra beds. ${listed.join('; ')}${remainder}. Do not merge or subdivide beds or add a tunnel, roof, hedge or border beside them.` + (covers.length ? ` ${covers.join(' ')}` : '');
}

function showcaseMarkerGlossary(sheetKind: ShowcaseSheetKind, elementsText: string, appDrawsPipes = false): string {
  if (sheetKind === 'earthworks') return earthworksDrawingContract();
  return SHOWCASE_MARKERS_BY_SHEET[sheetKind]
    .filter(key => !appDrawsPipes || (key !== 'pipe' && key !== 'drip' && key !== 'greywater_line'))
    .filter((key) => SHOWCASE_MARKER_MATCH[key].test(elementsText))
    .map((key) => key === 'driveway' && !/\btarred driveway\b/i.test(elementsText)
      ? 'the near-black strip marks the driveway. Keep its exact trace flat and clear. Preserve the photographed surface without inferring paving from the marker colour'
      : M[key])
    .join('; ');
}

export function buildShowcasePrompt(
  layerLabel: string | undefined,
  stylePreset: StylePreset,
  elementsText: string,
  placeName = '',
  sheetKind: ShowcaseSheetKind = 'all',
  items: PlacedItem[] = [],
): string {
  // NEVER BRIEF THE MODEL ON NOTHING — same guard as buildSatelliteOverlayPrompt (audit finding,
  // 2026-07-25: this path had no guard, and its own noInvent line below tells the model "the
  // feature list below is complete", so an empty list is a positive assertion the sheet is empty,
  // which a model resolves by inventing content rather than rendering a blank page).
  if (!elementsText.trim()) {
    throw new Error(
      `Refusing to render the ${sheetKind} sheet: it has no elements to describe, and a sheet built from an empty brief is invented, not drawn.`,
    );
  }
  const title = `${(layerLabel ?? 'Site plan').toUpperCase()}${placeName ? ' — ' + placeName : ''}`;
  const singleLayer = sheetKind !== 'all'
    ? `SHEET FOCUS: this sheet shows one layer of the plan. The named features are the stars, while the rest of the plot stays a quiet softly painted base of lawn, veld and existing buildings in the same style.`
    : `SHEET FOCUS: this is the full plan sheet, so all named features are shown together and the whole site reads as one coherent illustrated map.`;
  const labels = `${elementsText}${placeName ? '; ' + placeName : ''}`;
  const markerGlossary = showcaseMarkerGlossary(sheetKind, elementsText);
  const noInvent =
    `Photographic inset seams, repeated blur strips and exposure joins are not physical roads, fences or walls. Ignore those image artefacts. NO INVENT: the feature list below is complete. Do not add any road, roof, tree, bed, pond, path, pipe, irrigation run, greywater run, label, shadow or other feature that is not already marked or visible in the source image. If a feature is absent from the list, it must be absent from the artwork and legend.`;
  const waterSections = [
    /tank|jojo|rain barrel/i.test(elementsText) ? 'RAINWATER' : '',
    /\bpipe\b|drip|irrigation|tap|borehole|\bpond\b|\bdam\b|swale/i.test(elementsText) ? 'IRRIGATION' : '',
    /greywater/i.test(elementsText) ? 'FILTERED GREYWATER' : '',
  ].filter(Boolean);
  const waterRule = sheetKind === 'water'
    ? `WATER SHEET: make only the saved water features the hero. The complete allowed contents are exactly: ${elementsText}. ${waterSections.length ? `Use grouped legend sections only for ${waterSections.join(', ')} and NOTES; omit every empty section.` : 'Do not create any water-system legend section.'} Never add a connection, branch, fitting, valve, pump, filter, outlet, basin, pipe or route that is not explicitly marked.`
    : '';
  const markerCleanup =
    `MARKER CLEANUP: coloured footprints are temporary placement guides, not finished artwork. ` +
    `Replace them with the named real feature. Do not copy any emoji, map pin, tool icon, badge, ` +
    `selection handle or other editor symbol into the output.`;
  const speciesInstructions = items
    .filter(i => i.speciesCrownForm && i.label)
    .map(i => `The tree marked '${i.label}' is a ${i.speciesCrownForm} canopy tree.`)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(' ');
  return [
    STYLE_LINES[stylePreset],
    `TASK: edit this satellite photo of a real smallholding into a beautiful hand-illustrated site plan sheet titled "${title}".`,
    `KEEP EXACT: stay faithful to the photo and preserve the original framing, boundary, driveway, roof outlines, scale and north-up orientation. Draw the illustration inside the site exactly where the source image places it.`,
    `VIEW: flat orthographic top-down plan only. No oblique shot, no perspective tilt, no 3D camera, no horizon, no isometric view.`,
    `LAYOUT: use a landscape plan sheet with the map filling the left side and a clean right-hand title/legend panel on the right, like the direct-ChatGPT plan sheets.`,
    noInvent,
    waterRule,
    `DRAW: each coloured marker on the photo is a placeholder. Paint the real thing in its place, same spot, same size and same count. Marker glossary for this sheet only: ${markerGlossary || 'no additional marker types'}. This sheet's complete feature list is: ${elementsText}. ${speciesInstructions ? `${speciesInstructions} ` : ''}Ground with no marker stays open lawn or veld, unchanged.`,
    markerCleanup,
    `LABELS AND PANELS: in the corner with the least map content, place a clean paper title block reading "${title}" as the largest lettering on the sheet, a tidy legend for the feature types, and a small north arrow. Label up to six important features in small elegant lettering beside them, using exactly these spellings: ${labels}. These are the only words anywhere on the sheet, all horizontal and print-legible.`,
    singleLayer,
    geometryLockTail(),
  ].filter(Boolean).join('\n\n');
}

// Sheet numbers MUST match the canonical 8-map package in docs/PLAN-SET-SPEC.md, which is what
// DesignPrint.tsx PRINT_LAYERS renders. They used to be a private 01..05 run starting at the
// whole-design sheet, and EVERY ONE collided with a different print sheet: AI "02 — ZONES PLAN"
// against printed 02 Sector Analysis, AI "03 — WATER PLAN" against printed 03 Zones, and so on. A
// farmer who rendered the AI sheets and also exported the print set got two different pages
// claiming the same number, which makes referring to a sheet by number useless.
// (Analysis precedes design in the canonical order: 01 Base, 02 Sector, then the design sheets.)
export const SHEET_NO: Record<ShowcaseSheetKind, string> = {
  zones: '03', water: '04', earthworks: '05', planting: '06', structures: '07', all: '08',
};

// One icon description per marker type. The composite hands the model flat coloured placeholder
// shapes; each line says what finished graphic replaces that shape. Written as "marker → icon" so
// the mapping is unambiguous.
const OVERLAY_ICONS: Record<string, string> = {
  tank:      'a small drum/cylinder marker → a blue cylindrical JoJo water tank seen from a high top-down angle, ribbed body, darker lid disc, soft shadow to the lower-right',
  tap:       'a small tap/valve marker → a plain garden tap on its own, drawn small and low-key: just the spout and handle, no post, no plinth and no concrete base pad',
  dam:       'a blue area marker → a pond of exactly that shape and size: deep-blue water, a ring of grey stone edging, two or three small lily pads',
  // Narrowed to actual BASINS only (audit finding, 2026-07-25): the old /greywater|grey water/i
  // regex also matched "Greywater Outlet" and "Greywater Diverter & Filter" — small point fittings,
  // not sunken basins — and sent the model this basin's gravel-sump description for both. Real
  // basins keep this description; the two fittings get their own entry below.
  basin:     'a greywater or infiltration basin marker → a gravel-filled circular sump with a visible inlet pipe entering one side and low reeds around the rim only',
  greywater_fitting: 'a small greywater outlet or diverter marker → a small grey plastic fitting flush with the ground, a short pipe stub, no gravel bed, no reeds, no visible basin',
  water_trough: 'a narrow rectangular marker → a low open-topped galvanised-steel livestock water trough, plain and utilitarian, no roof',
  first_flush: 'a tiny circular marker on a downpipe → a first-flush diverter: a short vertical pipe with a small ball-valve cap at its base, mounted low on the tank\'s downpipe',
  pump_filter: 'a small square marker → a compact pump-and-filter unit on a concrete pad: a small grey pump housing beside a cylindrical inline filter canister, no larger than a bar fridge',
  half_moon: 'a circular earthwork marker → a half-moon water-harvesting basin: a shallow crescent-shaped depression open on its downhill side, backed by a low curved earth bund on the uphill side',
  berm: 'a narrow long rectangular marker → an on-contour earth berm: a low grassed ridge of compacted soil running exactly along that line, no taller than knee height',
  terrace: 'a narrow long rectangular marker → a terrace retaining bank: a hatched, textured retained riser face holding back the level change, visibly distinct from the flat ground on either side of it',
  banana: PLANTED_BANANA_CIRCLE,
  banana_clump: 'a banana clump marker → a compact cluster of broad banana leaves, centred on and contained within its saved marker footprint',
  // "along exactly that line" was the ghost-hedge bug. Vetiver Bank (mulch_bank) is shape 'rect',
  // 2x2 m by default — it has NO line. So this clause ordered a continuous band along a line that
  // does not exist in the image, while rule 5 simultaneously demanded the icon stay the size of its
  // marker. The only long line on a planting composite is the property boundary, which the prompt
  // itself describes as a green line with regular perpendicular ticks — i.e. exactly the convention
  // for a planted row. Result: a vetiver hedge along the west fence, on render after render.
  // Every icon spec must now describe the MARKER SHAPE it replaces, never a line the marker is not.
  mulch:     'a hatched rectangular grass-bank marker → a compact block of upright blue-green vetiver tussocks filling exactly that rectangle and no larger, cut low at one end to show it is harvested. It is a block on its own marker, never a band running along the fence or any other line',
  vetiver_row: 'a vetiver-row marker → single-file separate grass clumps with visible gaps between them, not a continuous band',
  // MOUND AND MOAT, not a dish with a tree in it. This said "a shallow saucer … sitting under the
  // canopy it serves", i.e. the tree standing IN the depression — which is the arrangement that
  // rots a collar. Avocado in particular is the South African Phytophthora case and is planted on
  // a MOUND; pawpaw collapses to collar rot in a wet basin. The element's own farmer-facing tip
  // (design-elements.ts) has always said "a mulch-filled RING around a fruit tree" — the drawing
  // instruction was the half that was wrong, so the app described the safe thing and drew the
  // unsafe one. The water prompt already routes greywater here, which only works with this
  // geometry: water enters the moat, away from the trunk.
  tree_basin: 'a tree-basin marker → the EARTHWORK only: a low raised mound of bare prepared soil at the centre, ringed by a doughnut-shaped mulched moat — a shallow annular trench of dark mulch held by a low outer soil berm — with clear dry ground between the mulch and the mound. THE MOUND CARRIES NO PLANT OF ITS OWN: any tree that belongs here has its own separate marker, and a basin marker on its own is prepared ground waiting to be planted. Whatever is planted here later sits ON the mound, never down in a dip. Opposite silhouette to a banana circle: that is a SUNKEN pit with plants around its rim, this is a RAISED bare mound with the mulch ring around it',
  // COOP is a FIXED hen house — the wheeled-ark description belongs to chicken_tractor alone,
  // which has its own marker and never reaches this key. Audit finding 2026-07-25: ICON_MATCH.coop
  // was /chicken tractor|chicken coop/i, so a stationary "Chicken Coop" got the movable-ark
  // description meant for a different catalog element.
  coop:      'a chicken-coop marker → a small fixed timber hen house on low legs, a sloped roof, a wire-mesh run alongside it, no wheels and no skids',
  chicken_tractor: 'a chicken-tractor marker → a small A-frame ark on skids about 2 m long, timber ends and chicken-wire sloping sides, two small wheels at one end. It is a movable hen house, NOT a tractor and not any kind of vehicle',
  shade_tunnel: SHADE_TUNNEL_ART_DIRECTION,
  nursery:   'a nursery-table marker → a waist-high slatted timber bench carrying rows of small black seedling trays under light shade cloth',
  compost:   'a compost-bay marker → three adjacent open-topped timber-slat bays in a row, the left one heaped with dark brown compost',
  // WORM FARM is a stacked bin system, not a compost bay — audit finding 2026-07-25: ICON_MATCH.compost
  // was /compost|worm farm/i, so a farmer's worm farm got the three-open-bay description.
  worm_farm: 'a small square marker → a stack of 2-3 dark plastic worm-farm trays on short legs, a tap at the base, lidded and enclosed — never open-topped bays',
  goat_pen:  'a fenced-pen marker → a small livestock enclosure: post-and-rail timber fencing around bare trampled earth, no roof, no animals painted inside — the paddock only',
  pig_pen:   'a fenced-pen marker → a small livestock enclosure with solid lower rails (not open rail) around bare earth, no roof, no animals painted inside — the paddock only',
  kraal:     'a larger fenced-enclosure marker → a traditional livestock kraal: a ring of stout timber poles lashed close together, bare earth inside, no roof',
  rabbit_hutch: 'a small narrow rectangular marker → a raised timber hutch on short legs with a wire-mesh front panel',
  duck_pond: 'a small circular water marker → a shallow duck pond with reeds and rough grass at the edge, distinct from a garden pond by its plain grassy verge, never paved',
  livestock_trough: 'a narrow rectangular marker → a low open-topped galvanised-steel livestock water trough, plain and utilitarian, no roof',
  biodigester: 'a small circular marker → a sealed dome-topped biodigester tank at ground level, dark grey-green plastic, one visible inlet pipe',
  market_stall: 'a square marker → a simple open-sided timber market stall with a pitched roof and a waist-high front counter, empty of produce',
  playground: 'a square marker → a children\'s play area: level open ground with a small climbing frame and swing, soft mulch or grass underfoot, nothing planted inside it and no track crossing it',
  // Same defect as `mulch` above: pollinator_strip is rect 1x5 m, a narrow RECTANGLE, not a line.
  // "following exactly that line" sent the strips off along the boundary too — which is why the
  // pollinator labels came out sitting just off the fence.
  pollinator: 'a narrow rectangular marker → a strip of low mixed wildflowers, yellow, white and mauve dots over grey-green foliage, filling exactly that rectangle and no larger, never extended along the fence or any other line',
  borehole:  'a borehole marker → a small blue concentric-circle target with a grey collar ring',
  // A PLANTED bed, not a prepared one (Rory: "veg beds must show up with veg in them in the ai
  // polish"). The old wording led with the soil and mentioned plants last, and a model reading
  // "brown tilled soil in parallel strips" reasonably drew exactly that — an empty seedbed. The
  // crop is the subject now and the soil is what shows between the rows. Described by leaf and
  // habit, never by species: naming one in a prompt is a propagation recommendation, and which
  // species may be propagated here is regulated (NEMBA).
  bed:       'a green rectangle marker → a PLANTED vegetable bed in full growth, never bare or freshly tilled ground: dense regular rows of leafy vegetables filling the rectangle, individual plants clearly visible from above as distinct rosettes and clumps in several greens, with only narrow strips of brown soil showing between the rows. Beds standing side by side stay separate rectangles with their paths visible between them — never merged into one continuous green band, hedge, shrub row or treeline',
  staple_garden: `an olive-gold area marker → ${STAPLE_GARDEN_APPEARANCE}`,
  // The indigenous shade tree had no crown description here at all, so the model fell back to a
  // generic — and often conical, conifer-like — canopy. In South Africa that is not a neutral
  // default: it reads as a pine plantation, the invasive thing these plans usually exist to
  // replace. The indigenous shade trees a farmer plants here are broad and flat- or dome-topped
  // with fine foliage. Described by FORM, never by species: naming a species in a prompt is a
  // propagation recommendation, and which species may be propagated is regulated (NEMBA).
  tree:      'a tree marker → a canopy seen from above with a soft shadow to the lower-right, drawn to its species where the label names one: moringa feathery and pale, avocado dark glossy and dense, macadamia dense mid-green, citrus small round bright green flecked with orange fruit, orange small round dense green flecked with round orange fruit, lemon small round paler yellow-green flecked with oval yellow fruit, grapefruit a larger round dense dark-green crown flecked with large pale yellow-blushed fruit, mango broad and dark, pawpaw a crown of big lobed leaves on a bare stem, indigenous shade tree a broad flat-topped or dome-shaped crown of fine grey-green foliage spreading wider than it is tall — never conical, never a conifer, never a pine',
  hive:      'a hive marker → a small stacked striped beehive box',
  building:  'a hut or shed marker → leave the real roof from the photograph exactly as it is and outline it only',
  patio:     'a warm-tan area marker → a paved patio of exactly that shape, laid in a regular slab pattern',
  fence:     'a dusty-violet line → a fence line: a thin dark line with small regular posts',
  path:      'a gold dashed line → a walking path: a warm buff strip with soft edges',
  swale: `a light-blue dashed swale line follows the saved route; ${SWALE_LANDFORM}`,
  pipe:      'a dark-blue line → a buried pipe: a thin solid navy line',
  drip:      'a bright-blue solid line with sparse dots → a drip-irrigation run: a crisp #238ACB tube with small pale-blue emitters along it',
  windbreak: 'a deep-green line → a windbreak: a dense row of small green canopy discs',
};

const ICON_KEYS_BY_SHEET: Record<ShowcaseSheetKind, string[]> = {
  all:        ['bed', 'staple_garden', 'tree', 'windbreak', 'tank', 'tap', 'dam', 'basin', 'greywater_fitting', 'tree_basin', 'banana', 'banana_clump', 'mulch', 'vetiver_row', 'borehole', 'water_trough', 'first_flush', 'pump_filter', 'half_moon', 'berm', 'terrace', 'swale', 'pipe', 'drip', 'building', 'hive', 'coop', 'chicken_tractor', 'shade_tunnel', 'nursery', 'compost', 'worm_farm', 'goat_pen', 'pig_pen', 'kraal', 'rabbit_hutch', 'duck_pond', 'livestock_trough', 'biodigester', 'market_stall', 'playground', 'pollinator', 'patio', 'fence', 'path'],
  zones:      ['building', 'path', 'fence'],
  // half_moon/berm/terrace/swale are 'earthworks' category, which sheetForElement now routes to
  // its own 'earthworks' sheet — same authority DesignGlossy.tsx uses, so this list cannot drift
  // from which sheet an element actually prints on. The two basins stay on Water by SHEET_OVERRIDE.
  water:      ['tank', 'tap', 'dam', 'basin', 'greywater_fitting', 'tree_basin', 'banana', 'mulch', 'borehole', 'water_trough', 'first_flush', 'pump_filter', 'pipe', 'drip'],
  earthworks: ['swale', 'half_moon', 'berm', 'terrace'],
  planting:   ['bed', 'staple_garden', 'tree', 'windbreak', 'mulch', 'vetiver_row', 'banana', 'banana_clump', 'tree_basin', 'pollinator'],
  structures: ['building', 'hive', 'coop', 'chicken_tractor', 'shade_tunnel', 'nursery', 'compost', 'worm_farm', 'goat_pen', 'pig_pen', 'kraal', 'rabbit_hutch', 'duck_pond', 'livestock_trough', 'biodigester', 'market_stall', 'playground', 'patio', 'fence', 'path'],
};

// Only describe icons this sheet can actually contain. Describing an icon the sheet has no marker
// for is how a prompt talks a model into drawing one.
const ICON_MATCH: Record<string, RegExp> = {
  tank: /tank|jojo/i, tap: /tap|standpipe|faucet/i, dam: /\bdam\b|\bpond\b/i, // anchored: unanchored, this fired on "Maca-dam-ia Tree"
  // Narrowed to actual basins (audit finding 2026-07-25) — see the OVERLAY_ICONS.basin comment.
  basin: /greywater basin|infiltration basin/i, greywater_fitting: /greywater outlet|greywater diverter/i,
  tree_basin: /tree basin/i, banana: SHOWCASE_MARKER_MATCH.banana_circle, banana_clump: /\bbanana clump\b/i, mulch: /mulch bank|vetiver bank/i,
  borehole: /borehole|well/i, water_trough: /water trough/i, first_flush: /first-flush|first flush/i,
  pump_filter: /pump\s*&?\s*filter/i, half_moon: /half-moon|half moon/i, berm: /\bberm\b/i, terrace: /terrace|retaining bank/i,
  // Narrowed from /bed|garden|veg/i: the bare "garden" alternative also fired on "Staple garden",
  // handing a maize field the planted-vegetable-bed description as well as its own. Aligned with
  // SHOWCASE_MARKER_MATCH.bed so the two tables answer "is there a bed on this sheet" identically.
  bed: /bed|vegetable garden|veg garden/i, staple_garden: /staple garden/i, tree: /tree|orchard|fruit/i,
  hive: /hive/i,
  // Split so a fixed Chicken Coop and a wheeled Chicken Tractor get their own, different, correct
  // descriptions instead of one regex routing both to whichever came first (audit finding 2026-07-25).
  coop: /chicken coop/i, chicken_tractor: /chicken tractor/i,
  shade_tunnel: /shade (?:house|tunnel)/i,
  nursery: /nursery/i, compost: /\bcompost\b/i, worm_farm: /worm farm/i,
  goat_pen: /goat pen/i, pig_pen: /pig pen/i, kraal: /\bkraal\b/i, rabbit_hutch: /rabbit hutch/i,
  duck_pond: /duck pond/i, livestock_trough: /livestock trough/i, biodigester: /biodigester/i, market_stall: /market stall/i, playground: /playground|play area/i,
  pollinator: /pollinator/i, vetiver_row: /vetiver row/i, building: /\bshed\b|\bhut\b|\bbarn\b|greenhouse|polytunnel/i,
  patio: /patio|paving|courtyard/i, fence: /fence/i, path: /path|walkway/i,
  swale: /swale/i, pipe: /pipe/i, drip: /drip|irrigation/i, windbreak: /windbreak|hedge/i,
};

/**
 * Satellite Overlay — the only prompt that KEEPS the aerial photograph.
 *
 * Separate from buildShowcasePrompt because that one's body hard-codes "hand-illustrated" and
 * "paint the real thing in its place", which is the exact opposite of this style's one essential
 * rule. The model letters this sheet itself: labels, legend, title, north arrow and scale bar all
 * come from the model, because the legend swatches must be the same pictorial icons it draws on
 * the map — something the browser's coloured-dot legend cannot produce.
 */
export function buildSatelliteOverlayPrompt(args: {
  layerLabel: string;
  stylePreset: StylePreset;
  elementsText: string;
  fabric?: string;
  served?: string;
  /** Which water subsystems the design actually contains. Absent means none are described. */
  systems?: { rainwater: boolean; irrigation: boolean; greywater: boolean; greywaterLine?: boolean };
  placeName?: string;
  sheetKind: ShowcaseSheetKind;
  /** Whether a driveway was actually traced — gates the 'all' sheet's "DRIVEWAY" caption. */
  hasDriveway?: boolean;
  /** structureRegisterText() output — the computed truth about what each traced structure IS. */
  structureRegister?: string;
  items?: PlacedItem[];
}): string {
  const { layerLabel, stylePreset, elementsText, fabric = '', served = '', systems, placeName, sheetKind, hasDriveway = false, structureRegister = '', items = [] } = args;
  const sheetNumber = SHEET_NO[sheetKind] ?? '01';
  const title = `${sheetNumber} — ${(layerLabel || 'SITE').toUpperCase()} PLAN`;

  // NEVER BRIEF THE MODEL ON NOTHING. Rule 7 below tells the model the element list is "the
  // COMPLETE contents of this sheet", so an empty list is not a harmless no-op — it is a positive
  // assertion that the sheet is empty, made to a model that can plainly see marks on the supplied
  // photograph. Faced with that contradiction it resolves it by inventing content and lettering a
  // confident legend for it, which is exactly how a farmer got a "ZONES PLAN" carrying fabricated
  // jojo tanks, swales and veg beds. Refusing costs a render; shipping a fabricated plan costs
  // trust, and the farmer may build from it.
  if (!elementsText.trim()) {
    throw new Error(
      `Refusing to render the ${sheetKind} sheet: it has no elements to describe, and a sheet built from an empty brief is invented, not drawn.`,
    );
  }

  const keys = ICON_KEYS_BY_SHEET[sheetKind] ?? ICON_KEYS_BY_SHEET.all;
  // Match against the bare element NAMES. The grouped headings and the place suffixes are not
  // element names and matching them produced real damage: "INFRASTRUCTURE" fired the building
  // icon, "Tap Point (House)" fired it again, "Tap Point (Patio / Paving)" fired the patio icon,
  // and "MacaDAMia Tree" fired the pond icon.
  const matchText = elementsText.replace(/[A-Z ]+\u00bb\s*/g, '').replace(/\s*\([^)]*\)/g, '');
  const present = keys.filter((k) => ICON_MATCH[k]?.test(matchText));
  // No fallback to the full list: describing an icon this sheet has no marker for is how a prompt
  // talks a model into drawing one.
  const iconSpec = sheetKind === 'earthworks'
    ? earthworksDrawingContract()
    : present.map((k) => OVERLAY_ICONS[k]).join('; ');

  // Strip the editor glyphs before they reach the prompt. They still do their identifying work in
  // the input IMAGE, where they are drawn onto each marker — but this sheet's labels are lettered
  // by the model, and an emoji sitting in the text it is told to "spell exactly" is an invitation
  // to letter it onto the sheet. Nothing here needs them.
  const elementNames = elementsText
    .replace(/[\p{Extended_Pictographic}️⃣]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+,/g, ',')
    .trim();

  // The reference sheet reads as three named subsystems, and Rory's standing rule is that the
  // greywater half is never left off a water plan — it is the part farmers actually get wrong.
  // ONLY THE SUBSYSTEMS THE FARMER ACTUALLY DREW. This used to fire on every water sheet and order
  // the model to draw the full schematic — gutters, first-flush filter, pump, buried main, drip
  // headers, isolation and flush valves, a pressure regulator, outdoor taps, a greywater diverter,
  // a violet subsurface greywater line and its inspection points — whether or not any of it was in
  // the design. That is a standing instruction to INVENT plumbing, and it is where the extra taps
  // came from (Rory: "i think it invented a tap").
  //
  // Rory's rule that "the greywater half is never omitted from a water plan" is still right — but
  // the place to honour it is the ADVISOR, telling him he has no greywater yet, not the renderer
  // drawing him a greywater system he does not have. A plan that shows pipes nobody laid is worse
  // than a plan that shows the gap.
  const systemNote = (heading: string, present: boolean, body: string) =>
    present ? `${heading} (${body})` : '';
  const groups = [
    systemNote('RAINWATER', !!systems?.rainwater, 'the tanks and their linked plumbing exactly as marked'),
    systemNote('IRRIGATION', !!systems?.irrigation, 'the buried main, the drip runs lying along the beds, and the taps — every one of them already drawn on the photograph'),
    systemNote('FILTERED GREYWATER', !!systems?.greywater,
      // The LINE half is conditional on a line actually being drawn. Describing "the subsurface greywater line drawn as a violet run" whenever a greywater BASIN exists
      // told the model a run was there when the farmer had drawn none — so it invented one, and
      // ran it wherever it liked. The basin is real; the route is his to draw.
      systems?.greywaterLine
        ? 'the solid violet run already traced on the photograph and every basin it feeds — redraw it along exactly the line it is on, and add no branch that is not drawn. Greywater discharges below mulch, never onto edible leaves'
        : 'the basins already marked, drawn as the sunken gravel sumps they are. NO greywater pipe, line or run is drawn anywhere on this sheet — none has been laid yet. Greywater discharges below mulch, never onto edible leaves'),
  ].filter(Boolean);
  const waterSystems = sheetKind === 'water' && groups.length
    ? `\n\nWATER SHEET — GROUP WHAT IS THERE. Group this sheet, on the map and in the legend, under these headings and no others: ${groups.join('; ')}. Add no fitting, valve, regulator, filter, tap, pipe or line that is not already marked on the photograph — a heading not listed here does not exist on this farm yet, and an empty one is never filled in.`
    : '';

  // The driveway is CONTEXT, not a designed feature. It was being drawn as a solid near-black
  // polygon with a caption on every layer sheet, which made an access track compete with the actual
  // design work. It now stays as the photograph already shows it — quiet grey — and only earns a
  // label on the whole-design sheet, where the site's fabric is the subject — and only when a
  // driveway was actually traced (audit finding, 2026-07-25: the caption clause fired unconditionally
  // for every 'all' sheet, even a farm with no driveway at all, ordering a caption for a track that
  // is not on the photograph — the same "positive assertion of something absent" invention risk the
  // empty-elementsText guards above exist to prevent, just for one specific feature).
  const quietDriveway = 'The driveway is existing site fabric, not a designed feature: the near-black #12140F shape on the ground is the ACCESS TRACK, not a building — leave it as the photograph already shows it, a quiet access track at ground level with its original surface, kept clear of plantings, with no bold outline, no dark fill and no label of its own — it is background here. It is FLAT GROUND and nothing else: a surface painted onto the earth, with no thickness, no raised edge, no side walls, no drop shadow and no shadow cast onto the land around it. It is never a slab, platform, deck, plinth or roof, and it is never shaded as though it stood above the ground.';
  const drivewayRule = sheetKind === 'all' && hasDriveway
    ? 'The driveway is existing site fabric, not a designed feature: the near-black #12140F shape on the ground is the ACCESS TRACK, not a building — leave it as the photograph already shows it, a quiet access track at ground level with its original surface, kept clear of plantings, with no bold outline and no dark fill laid over it. It is FLAT GROUND and nothing else: a surface painted onto the earth, with no thickness, no raised edge, no side walls, no drop shadow and no shadow cast onto the land around it. It is never a slab, platform, deck, plinth or roof, and it is never shaded as though it stood above the ground. On this sheet only, give it one small white caption reading "DRIVEWAY".'
    : quietDriveway;

  // ZONE BANDS. The composite paints the permaculture effort-zones as large translucent washes with
  // a numbered badge each — and this prompt had NO concept of them. Rule 1 orders the interior
  // "REDRAWN CLEAN … mown lawn as an even mid-green", rule 2's whitelist has no band in it, rule 5
  // declares every coloured shape a placement guide for one element, and rule 14 forbids any
  // lettering other than labels and legend rows. So on the Zones sheet the model erased the washes,
  // deleted the badges, and — obeying rule 5 to the letter — turned each band into an invented
  // pictorial element, then lettered a confident legend for infrastructure the farmer never placed.
  // That is the "why is zones so bad" bug: the model was following instructions.
  const zoneBands = sheetKind === 'zones' || sheetKind === 'all'
    ? `\n\nZONE BANDS — LARGE TRANSLUCENT AREAS, NOT MARKERS. The big soft-edged coloured areas already on the photograph are the permaculture effort-zones (Zone 0 nearest the house out to Zone 5 wildest). They are AREAS OF LAND, not placement guides: each one is redrawn as a soft translucent tinted wash laid over the clean redrawn ground, keeping its exact outline and its exact colour, so the ground, roofs and planting stay fully readable through it. A zone band NEVER becomes a pictorial icon, a tank, a bed, a pond or any other object, and nothing is invented inside one. Each band keeps its round number badge — the numeral drawn in white on a filled disc in the band's own colour, at the same spot — and that numeral is permitted lettering.${sheetKind === 'zones' ? ' THIS SHEET IS ABOUT THE ZONES THEMSELVES: the bands and their badges are the entire subject, the legend lists one row per zone with its number, name and colour swatch, and no other element, icon, tank, bed, tree or structure is added anywhere on the map.' : ''}`
    : '';

  // EXISTING SITE FABRIC — traced ground (lawn, orchard, veg garden, patio, cleared, driveway,
  // house) the composite now paints as a low-alpha wash (DesignGlossy.tsx drawMarks). Same failure
  // mode zoneBands exists to prevent: undescribed, rule 1 orders it "REDRAWN CLEAN" and rule 5 reads
  // it as a placement marker for one invented element. `fabricIsContent` decides whether this sheet's
  // subject includes existing ground (all/planting/structures) or only needs it as orientation
  // context (water/zones). Deferring to groundRegister — the single authority shared with
  // drawBlueprintGround's alpha and groundRows' legend gate (EARTHWORKS-CONTEXT-PLAN Phase 2) — is
  // what makes it structurally impossible for this prompt wording to drift from what the composite
  // actually draws. Any non-boundary kind answers for the whole `fabric` string here: `fabric` is
  // built from groundRows, which never includes the boundary (a drawn LINE, not a ground wash — see
  // groundRegister's 'absent' case), so every kind that reaches this string shares one register.
  const fabricIsContent = groundRegister('lawn', sheetKind) === 'content';
  const siteFabric = fabric.trim()
    ? `\n\nEXISTING SITE FABRIC — WHAT IS ALREADY THERE, NOT PART OF THIS DESIGN. The large, soft-edged, low-opacity tinted areas already on the photograph are ground the farmer has traced and named: ${fabric}. They are AREAS OF EXISTING GROUND, never placement markers: redraw each one as the real surface it already is, in place, keeping its exact outline — lawn as even mown grass, orchard and veg garden as the planting already visible in the photograph there, staple garden as the cultivated ground already visible within its exact outline, preserving its observed current state; use only crop identities explicitly supplied for that plot, and use generic cultivation texture when crop details are unknown, without adding a standing crop that the photograph or saved facts do not show, patio and paving as a clean flat slab, cleared ground as bare earth, driveway as the original surface along the marked access track, house as the roof rule 8 describes, terrace bank / level change as a hatched, textured retained riser face — visibly distinct from the flat platforms either side of it, never flattened into the same lawn it retains. Nothing is invented inside one and no pictorial icon is placed on one. ADD NO NEW PLANTING ANYWHERE: existing site fabric is redrawn, never grown — no extra trees, canopies, shrubs, hedges or beds appear on or around it, and the open lawn between these areas stays open lawn.${fabricIsContent ? ' Give each one a small white caption naming it, and one legend row each under an EXISTING heading.' : ' On this sheet they carry no caption and no legend row of their own — they are context only, there so the reader can place this layer on the real site.'}`
    : '';

  // Served fixtures need the same data/grammar split as the designed-element list below. `served`
  // is an inventory, so "Vegetable Bed ×7" is correct there; it is not a legal caption spelling.
  // The old clause told the model to caption each fixture "exactly as written above", welding the
  // inventory quantity back onto the name and recreating the ×1…×7 failure for Water-sheet
  // context instead of Water-sheet content.
  const servedLabelNames = [
    ...new Set(
      served
        .split(',')
        .map((name) => name.replace(/\s*\u00d7\s*\d+\s*$/, '').trim())
        .filter(Boolean),
    ),
  ].join(', ');

  // WHAT THIS LAYER SERVES. Separate from siteFabric because the two want opposite treatment: ground
  // (lawn, patio, yard) is silent under rule 10, while the beds and basins an irrigation system
  // feeds must be NAMED or the farmer is reading unexplained shapes on his own plan. The
  // already-marked / one-for-one / add-none wording is load-bearing: an earlier version named these
  // with no such guard and the render came back with invented tree canopies and banana palms,
  // because "Tree Basin" contains "tree". Naming is only safe while this clause travels with it.
  const servedClause = served.trim()
    ? `\n\nWHAT THIS SYSTEM SERVES — NAMED, BUT NOT PART OF IT. Small faint outlines are already marked on the photograph for the beds and basins this layer waters: ${served}. Every one of them is ALREADY THERE — redraw exactly what is marked, one for one, at the marked size, and ADD NONE. The marker count is the count: no extra bed, basin, tree, canopy, palm or shrub appears anywhere on this sheet, and the open lawn between them stays open lawn. Give each a small white caption using only these plain names, with no number or count added: ${servedLabelNames}. Give the plain names one legend row each under a heading reading EXISTING. They are what this system waters, not part of the system itself, so they are what this layer connects to, never part of it, and they never take one of this sheet's own system headings.`
    : '';

  // STRUCTURE REGISTER — computed by lib/structure-register from the farmer's saved rings. The
  // polish pass has carried this since v93; it was not enough, because polish edits an image in
  // which THIS pass has already painted the buildings — a hybrid that merges the classroom, the
  // storeroom and the slab into one grand roof complex hands the polish a fait accompli no prompt
  // can unmerge. The truth about structures has to reach the pass that paints them first. (Rory,
  // on the render that forced this: "the houses and slab are wierd and off still".)
  const structuresBlock = structureRegister.trim()
    ? `\n\nSTRUCTURE REGISTER — WHAT EACH TRACED STRUCTURE IS. ${structureRegister.trim()} Roof ONLY the buildings this register calls roofed — one roof per building, drawn on its exact traced footprint at its listed relative size, and NEVER merge two neighbouring structures into one building or under one shared roof: where two roofed buildings stand near each other, open ground stays visible between their two separate roofs. Everything the register calls flat, ground-level or a track stays fully open to the sky — bare concrete reads as bare concrete and never grows a roof, walls or shadow-casting height. A building already visible in the photograph keeps its own roof exactly where and exactly as large as the photograph shows it — never enlarged, never extended, never merged with any traced structure.`
    : '';

  // Generalises the zoneBands-only exemption below into a list naming whichever translucent-area
  // classes are actually present on THIS sheet. A single zoneBands-keyed ternary would silently miss
  // fabric on sheets (water, structures) where zoneBands is empty, and vice versa.
  const exemptAreas = [
    zoneBands ? 'the large soft translucent zone bands' : '',
    siteFabric ? 'the existing site fabric areas' : '',
  ].filter(Boolean);
  const rule5Exemption = exemptAreas.length
    ? ` — this rule covers those element markers ONLY, and never ${exemptAreas.join(' or ')}, which are areas of land, not markers for one element`
    : '';

  // ROUTES ARE A WATER-SHEET THING. lineInFilter puts swale, pipe and drip on the water layer
  // ONLY, so on Planting and Structures this sentence described blue emitter runs, a navy pipe and
  // a swale that are not in the composite at all — and rule 7's absent-assertion means the model
  // resolves that by inventing them. That is the same shape as every invention bug this file has
  // already shipped: naming what is not drawn.
  const routeRule = sheetKind === 'water' || sheetKind === 'all'
    ? ` — redraw each one along exactly the line it is already on, and add no connection that is not already drawn: the bright-blue solid lines with sparse dots are the drip-irrigation runs — there are exactly as many runs as there are bright-blue drawn lines and not one more; redraw each along exactly the line it is already on, as a slim #238ACB tube with small pale-blue emitters, quieter and thinner than the boundary; a bed with no blue line on it gets no run; the dark-blue line is the buried pipe, redrawn as a thinner solid navy line; the light-blue dashed line is a swale, redrawn as a slim channel with a green planted berm on its downhill side; the violet #8E44AD solid line is the subsurface GREYWATER run, redrawn as a slim solid violet line — it is buried, so it is never a channel, never open water and never planted along.`
    : '';

  // Every element becomes a literal legend row. Enumerating the rows as CONTENT — rather than
  // describing what a row should look like — is what stops elements silently vanishing from the
  // sheet (a placed Small Pond was dropped from both map and legend on a real render).
  // The element list may arrive grouped as "WATER » a, b | PLANTING » c" (see overlayElementsText).
  // A flat 30-row key is unreadable on the whole-design sheet; the reference masterplan groups its
  // legend and that is what makes it scannable.
  /** Collapse place-suffixed variants into ONE legend row carrying the total.
   *
   *  The place suffix ("Tap Point (Lawn)", "Tap Point (House)") exists so a farmer can tell four
   *  identical taps apart ON THE MAP, where the leader line points at one of them — that is what it
   *  is for and it stays there. In the LEGEND it is dead weight: three rows saying Tap Point, each
   *  with an icon, for one kind of fitting. (Rory: "i dont want 3 separate tap lines on the legend
   *  thats just not inteligent and wast of space.") The panel is the scarcest space on the sheet and
   *  the rows it drops are real species and features. */
  const collapseRows = (list: string[]): string[] => {
    const total = new Map<string, number>();
    for (const raw of list) {
      const t = raw.trim();
      if (!t) continue;
      const m = t.match(/^(.*?)\s*\u00d7\s*(\d+)$/);
      const bare = (m ? m[1] : t).replace(/\s*\([^)]*\)\s*$/, '').trim();
      total.set(bare, (total.get(bare) ?? 0) + (m ? Number(m[2]) : 1));
    }
    return [...total.entries()].map(([name, n]) => `\u2014 ${name} (\u00d7${n})`);
  };
  const legendRows = elementNames.includes('\u00bb')
    ? elementNames
        .split('|')
        .map((g) => g.trim())
        .filter(Boolean)
        .map((g) => {
          const [heading, list] = g.split('\u00bb');
          const rows = collapseRows((list ?? '').split(','));
          return `${heading.trim()}\n${rows.join('\n')}`;
        })
        .join('\n')
    : collapseRows(elementNames.split(',')).join('\n');

  // THE SAME STRING CANNOT BE BOTH A QUANTITY AND A NAME.
  //
  // `mapNames` below reads "VEGETABLE BED ×7, JOJO TANK 2500L, TAP POINT ×6". Rule 7 needs those
  // counts — they are how the model knows to draw seven beds. Rule 10 then told it to "spell every
  // label exactly as the element list gives it", which handed it a name with a quantity welded on,
  // and rule 10's own worked example ("2 × JOJO TANKS 5000L EACH") taught it that a count belongs
  // in a label. Given seven markers and the string "VEGETABLE BED ×7", the model did the only
  // sensible thing available to a per-item label that must carry a number: it enumerated them. A
  // paid Water render came back with seven beds captioned VEGETABLE BED ×1 … VEGETABLE BED ×7.
  //
  // Three grammars for one idea were live in a single prompt — "NAME ×N" in rule 7, "N × NAMES" in
  // rule 10's example, "Name (×N)" in the legend rows. The fix is not a firmer instruction, it is
  // removing the ambiguity: map labels get names with no number in them at all, rule 7 keeps the
  // counts for deciding how many icons to draw, and the legend panel stays the one place a reader
  // is given a quantity. The exact (non-AI) sheet already worked this way — it draws one grouped
  // "VEGETABLE BED ×7" callout — which is why only the AI sheets ever showed this.
  //
  // Labels on the MAP never carry the section machinery — only the element names.
  const mapNames = elementNames.replace(/\s*\|\s*/g, ', ').replace(/[A-Z ]+\u00bb\s*/g, '').trim();

  /** The same list with every quantity removed — the only spellings allowed in a drawn map label. */
  const labelNames = [
    ...new Set(
      mapNames
        .split(',')
        .map((n) => n.replace(/\s*\u00d7\s*\d+\s*$/, '').trim())
        .filter(Boolean),
    ),
  ].join(', ');
  const labelRule = sheetKind === 'zones'
    ? '10. LABELS — NO ELEMENT LABELS. This sheet has zone bands, not element markers. Put only the saved zone numeral inside each round zone badge. Do not write a zone name, zone description, item name or count anywhere on the map; the complete zone names belong in the legend panel only.'
    : `10. LABELS — YOU DRAW THEM. Label every marked element in small white uppercase sans-serif, even in size, horizontal, sitting on open photographic ground clear of the icons, joined to its icon by a hairline white leader line ending in a small filled white arrowhead. Where several identical items sit together, give the whole group ONE label — its plain name, with no number and no count — and run a leader from that single label to the group. Where the same element type appears in separate parts of the site, label each part with that same plain name and let its leader line show which it is. Repeating a name is correct; numbering it is not. THESE ARE THE ONLY SPELLINGS, and a label is exactly one of them in caps, with nothing added: ${labelNames}. LABEL THE DESIGN, NOT THE SITE: the only things that get a label are the elements named in the list above — the things the farmer has DESIGNED. Everything that was already on the land carries no label at all: no caption on the house or any roof, none on the driveway, paving, patio, yard, lawn or existing planting, none on the boundary fence, and none on any neighbouring property. A plan sheet is read by looking for what is new; captioning the things a farmer walks past every day buries it.`;
  const wordsRule = sheetKind === 'zones'
    ? '14. WORDS ON THE SHEET: the only lettering anywhere is the zone number badges, the zone legend rows, the title, the subtitle, "N" and "20 m". Zone names and descriptions appear in the legend only, never as map labels. All lettering is horizontal and print-legible.'
    : `14. WORDS ON THE SHEET: the only lettering anywhere is the element labels, the driveway caption, the legend rows, the title, the subtitle, "N"${fabricIsContent && siteFabric ? ', the existing-fabric captions' : ''} and "20 m". All spelled exactly as given, all horizontal, all print-legible.`;

  // Suppressed entirely when nothing matched. On a Zones sheet the element list carries zone names
  // only, so `present` is empty and this rule rendered as the literal fragment
  // "6. ICON LANGUAGE ... : ." — a numbered instruction with no content, on every zones render.
  const iconRule = iconSpec
    ? `6. ICON LANGUAGE — small, crisp, semi-3D, clean saturated graphics with simple shading: ${iconSpec}.`
    : '6. ICON LANGUAGE — small, crisp, semi-3D, clean saturated graphics with simple shading, consistent across the sheet.';

  const body = `TASK: this is sheet "${title}"${placeName ? ` for ${placeName}` : ''}. You are editing a real satellite photograph of a smallholding on which the farmer's design is already marked as flat coloured placeholder shapes. Deliver one landscape plan sheet whose map is that same photograph with a crisp graphic overlay drawn on top of it.

1. THE RULE ABOVE ALL OTHERS — THE BOUNDARY DIVIDES THE SHEET IN TWO. The property boundary is the edge between a finished drawing and its context, and that contrast is the whole look.

INSIDE the boundary the land is REDRAWN CLEAN, as a finished plan: mown lawn as an even, softly textured mid-green (#7E9C5C), bare and tilled ground as warm brown, paths and paving as clean flat surfaces, and every roof as crisp flat planes with its ridges and hips in slate grey (#3C4247). Keep every shape exactly where the photograph puts it — the same roof outline, the same tracks, the same tree positions and canopy sizes — but render them cleanly and evenly, with the photographic noise, blotching, harsh shadow and camera grain gone. It should read as a drawing of this exact place, not a photograph of it.

REDRAWN CLEAN MEANS TIDIED, NEVER ERASED. Every hard surface already in the photograph — the access track, the parking area, paving, paths, concrete, gravel — stays a hard surface of the same shape, in the same place, at the same width, redrawn crisply. A driveway is never repainted as lawn, never planted over and never narrowed. Draw grass ONLY where the photograph already shows grass. (This rule exists because "redrawn clean" was read as licence to green over the driveway inside the fence, so a farmer's access track vanished from his own plan.)

OUTSIDE the boundary the supplied photograph stays exactly as it is — real, soft, slightly darker, untouched to the very edges of the sheet. Neighbouring roofs, trees and tracks keep their photographic texture and their haze. This is context, and it recedes.

The boundary line itself is the crisp seam between the two.

1b. GROUND NOBODY TRACED IS STILL REAL GROUND. The farmer traces what they had time to trace, and everything else in the photograph is just as real: vehicle tracks, yards, hardstanding, slabs, roofs, bare compacted earth. NEVER plant, pave, build or texture over any of them — no tree, canopy, bed, shrub, hedge or new surface may sit on a track, a yard, a roof or a slab that is visible in the photograph, whether or not anyone drew an outline around it, and no new slab, apron or paved area may be invented anywhere. A design element belongs where the design puts it and nowhere else; if the only free ground near a marker is a track, draw the marker smaller rather than moving it onto the track or planting across it.

2. WHAT YOU DRAW, AND ONLY THIS: (1) a pictorial icon in place of each coloured placeholder marker, (2) the boundary line, (3) the irrigation lines, (4) white labels with leader lines, (5) the white legend panel, (6) a north arrow and a scale bar${zoneBands ? ', (7) the translucent permaculture zone bands and their number badges (see the ZONE BANDS rule below)' : ''}${siteFabric ? `, (${zoneBands ? 8 : 7}) the existing traced ground areas (see the EXISTING SITE FABRIC rule below)` : ''}. Beyond those, inside the boundary is the clean redrawn ground of rule 1, and outside it is untouched photograph. There is no dark tar surface to add anywhere on this sheet: the access track is already in the photograph and stays exactly as rule 9 describes it.

3. THE SHEET LAYOUT IS ALREADY IN PLACE in the supplied image: the photographic map on the left, a blank white panel down the right. Fill the panel, overlay the map, and leave the photograph exactly where it sits — nothing is resized, shifted or re-cropped to make room.

4. THE MARKERS ARE THE WHOLE DESIGN, AND THERE ARE EXACTLY AS MANY AS THERE ARE. Trees are the one thing that gets over-drawn: a plan of a real smallholding has FEWER trees than a picture of a garden, and the empty lawn between them is the point. Draw one canopy per tree marker and not one more — no filler trees along the boundary, no shrubs to balance a corner, no planting in the open grass. The same holds for every other element.

5. THE COLOURED MARKERS ARE PLACEMENT GUIDES. Each small, hard-edged coloured shape already on the photograph marks where one designed element goes${rule5Exemption}. Replace each marker with one finished pictorial icon in exactly the same spot, at the same size, in the same quantity, at a gentle three-quarter overhead angle in map-icon style, with a soft grey drop shadow so it lifts off the photo. Every icon reads instantly at postcard size and casts the same soft shadow in the same direction. Keep each icon to the size of the marker it replaces: a tank, pond or banana circle is metres across and draws large, while a tap, valve, inspection point or borehole is a small fitting a hand's width across and draws small. Small fittings never grow into landmarks. Ground with no marker keeps its untouched photograph and gets nothing. The open lawn is mown grass and stays mown grass; bare ground stays bare. A finished sheet has exactly as many plants, beds and structures as the photograph and the markers already show — the empty parts of this farm are empty on purpose, and showing them empty is what makes the plan truthful.

${iconRule}

7. THIS SHEET'S ELEMENTS AND EXACT SPELLINGS: ${mapNames}. The WATER / PLANTING / INFRASTRUCTURE headings are a printing order for the legend panel only. They say nothing about where anything sits and they are not a drawing order: never move an element to stand near others from its own legend section — each icon goes on its own marker and nowhere else. That list is the COMPLETE set of DESIGNED ELEMENTS on this ${(layerLabel || 'site').toUpperCase()} sheet — no other tank, bed, tree, structure or fitting is added anywhere, and the other layers of the plan set carry everything else. It is not the whole of what the sheet SHOWS: the existing ground, the boundary fence and anything named under the rules below are also on this sheet, and each is governed by its own rule. Nothing outside that list and those rules is drawn. Each marker on the photograph carries a small printed glyph identifying it; the finished pictorial icon replaces the whole marker, glyph included. The "×N" counts are the exact number of that icon to place: one marker, one icon — the marker count is the icon count. A "×N" is a QUANTITY, never part of an element’s name: it tells you how many to draw and it is never lettered onto the sheet. No drawn label contains a number of items, and no element is numbered or itemised — there is no "×1", no "×2", no "BED 1 / BED 2". Quantities appear in the legend panel and nowhere else. ${items.filter(i => i.speciesCrownForm && i.label).map(i => `The tree marked '${i.label}' is a ${i.speciesCrownForm} canopy tree.`).filter((v, i, a) => a.indexOf(v) === i).join(' ')}

8. THE ROOF AND THE ACCESS TRACK ARE DIFFERENT THINGS, AND THEY ARE DIFFERENT COLOURS. Slate grey #3C4247 is ROOF; near-black #12140F is TAR ON THE GROUND. Never draw one in the other's colour and never give the near-black shape a ridge, a hip, a pitched plane or a shadow. The bright white outline encloses the ROOF of the house, and the photograph inside that outline IS the real roof, shot from above — draw it as a building with ridges, hips and pitched planes casting a shadow, keeping every edge and every wing exactly as the photograph shows them. Nothing covers that roof: if it looks like a flat grey rectangle you are looking at the wrong thing. It is a building, and no part of it is ever paved, darkened or turned into road surface. The access track is separate, flat, at ground level, and lies where the photograph already shows it. They never merge and they never swap.

9. LINES DRAWN OVER THE PHOTO. Property boundary: the bright chartreuse #B4E000 ring around the plot is the PROPERTY BOUNDARY — a surveyed fence line, never a hedge, windbreak, planted row or band of vegetation, and nothing is planted along it that does not have its own marker. Redraw it as a real post-and-wire farm fence: a thin taut bone-white #EDE7D9 wire with small round bone posts set at regular intervals along its full length. Posts are circles, never ticks, dashes or leaves, and nothing grows on the wire. ${drivewayRule}${routeRule}${waterSystems}${zoneBands}${siteFabric}${structuresBlock}${servedClause}

${labelRule}

11. LEGEND PANEL — YOU DRAW IT TOO. On the white right-hand panel, in dark #1E2418 type: the title "${title}" as the largest lettering on the sheet${placeName ? `, and beneath it "${placeName}" in smaller grey lettering` : ''}. Then a single left-aligned, evenly spaced column with one row per element TYPE present on the map: on the left a LARGE version of that element's own pictorial icon — the identical icon drawn on the map, at legend size — then the element name in dark sentence case, then its count in round brackets on the same line. Render EXACTLY these rows, every one of them, in this order, each led by that element's own icon. A line in CAPITALS with no icon is a SECTION HEADING — set it in small bold capitals above the rows beneath it, with a little space before it, exactly as the reference plan sets WATER, PLANTING and INFRASTRUCTURE:\n${legendRows}\nEvery row listed here also appears on the map: if it is in this list, it is on the sheet. Line features show a short specimen of the line itself as their swatch; the driveway row shows a plain near-black swatch. Rows and counts come from the element list above and agree exactly with what is drawn on the map. The panel's complete contents, top to bottom: the title, the subtitle, the icon rows listed above — then plain cream to the bottom edge.

12. SHEET FURNITURE: a small white north arrow with a white "N" above it in the top-right of the map area, and a plain white-and-black divided scale bar at the bottom-left reading "20 m".

13. VIEW: the output camera is the input camera — flat orthographic top-down, north-up, same crop, same scale, same aspect.

${wordsRule}

FINAL CHECK, in order of importance: (1) inside the boundary the land is cleanly redrawn — even green lawn, crisp roof planes, no photographic grain or blotching — while outside the boundary is untouched photograph, and the boundary is the visible seam between them; (2) every legend row begins with the same pictorial icon used on the map, drawn larger — the tank row shows the little blue tank, the pond row shows the little pond; (3) every marker has become exactly one icon in its original spot, and there is not a single NEW tree, shrub or bed on the sheet that has no marker under it — trees already visible in the photograph, and the existing traced areas named above, stay exactly as they are; (4) boundary ticked chartreuse, drip runs as blue dots along the routes already traced, driveway near-black; (5) title, subtitle, north arrow and "20 m" scale bar present; (6) every word matches the spellings given above.`;

  return `${STYLE_LINES[stylePreset]}\n\n${body}`;
}

/**
 * Sector Analysis — restyle-only. The sheet's whole content is bearing-typed (wind, fire, water,
 * frost — see lib/sector.ts SectorModel): a model-drawn arrow is a coin-flip on both angle and sense
 * (bearingToUnitVector's docblock: wind blows FROM its label, so its arrow travels the OPPOSITE way),
 * and the farmer's next action off this sheet is literally "put the windbreak/firebreak on this
 * side" — the one place in the app a wrong angle has physical consequences. So unlike every other
 * sheet, this prompt is NOT built from elementsText/legend/icon machinery: there is nothing here for
 * the model to enumerate, and buildSatelliteOverlayPrompt would refuse on the empty list anyway
 * (the rule at :462-466 above). The model restyles the ground/roof/driveway fabric only; the app
 * composites the real, measured compass ring, wedges and arrows on top afterwards (see
 * buildSectorOverlayImage / drawSectorAnalysis in DesignGlossy.tsx). RENDER-INVESTIGATION.md
 * 'sector-ai' §1-2 has the full reasoning: reusing buildSatelliteOverlayPrompt or buildShowcasePrompt
 * was considered and rejected on this file, both because their entire contract is "draw what's
 * named in this list" (nothing is named here) and because both instruct the model to letter its own
 * labels/legend — exactly what a sector sheet must never do.
 */
// A SECTOR SHEET IS NOT A ZONE SHEET. "Illustrate this smallholding as a permaculture map" is
// exactly the prompt that makes an image model reach for the single most common permaculture
// site-plan convention it has seen: concentric zone-0-to-5 rings or tinted bands radiating from
// the house. Sector never asked for that and composeSectorSheet never draws one — but nothing told
// the model NOT to invent it, and the result was an unexplained tinted ring/polygon ("ghost shape")
// the app never put there and can't account for in the legend. Shared by both the ground-restyle
// pass and the polish pass, since either one touches ground pixels the model could paint this onto.
const noZoning =
  `DO NOT DRAW PERMACULTURE ZONES: this is a sector-energy sheet (sun, wind, fire, water), never a zone-of-use sheet. Add no concentric rings, tinted bands, wedges or shaded regions radiating from the house or anywhere else that could read as "Zone 0/1/2/3/4/5" or any other zone-of-use diagram, even in a decorative or muted form. The only rings on this sheet are the sun-path arcs the app draws afterwards — do not pre-empt them.`;

export function buildSectorRestylePrompt(stylePreset: StylePreset, placeName?: string): string {
  // EDGE TO EDGE, borrowed verbatim in spirit from buildLockedIllustrationPrompt, which is the one
  // restyle prompt with a track record. Without it the first AI sector sheet came back as a
  // part-painted region on raw photograph. On this sheet the surrounding land especially must be
  // painted: the fire approach, the prevailing wind and the downhill water all arrive from beyond
  // the fence, so a boundary-shaped patch of artwork is both ugly and analytically wrong.
  const edgeToEdge =
    `PAINT EDGE TO EDGE: every corner of the image becomes artwork, including the land beyond the property boundary. Neighbouring plots, roofs, trees and tracks are painted in the same hand as the rest of the sheet — never left as raw photograph, never faded out, never framed. No part of the output is a photographic patch.`;
  // BUILDINGS ARE TEXTURE, NOT GEOMETRY THE APP RELIES ON. This clause used to ask for every
  // building's "full roof seen from directly above" with no qualifier — a crisp, hard-edged model
  // house that then ghosts under our own vector house once composeSectorSheet draws the TRUE
  // house/driveway/boundary from refLayers on top of whatever this returns. So: paint any building
  // as quiet, low-key roof colour sitting IN the ground fabric, never the sharpest thing in frame.
  // PAVED GROUND NEEDS ITS OWN WORDS, SEPARATE FROM "BUILDING". Rory, looking at a render where a
  // concrete slab beside a building came back looking like part of the building: "if the labeling
  // was given to image generator it would have picked up concrete slab and not building! it got
  // things confused." He was right about the mechanism — this clause used to give the model
  // texture vocabulary for buildings, driveways, lawn, veld and soil, but NOTHING for paving,
  // patios or a bare concrete slab. A grey, flat, hard-edged area next to a building has nowhere
  // else to go in that vocabulary except "more building" — the model isn't confused, it is
  // literally uninstructed. Adding "paved ground" as its own named texture, explicitly NOT roofed
  // and NOT the driveway's tar, gives it somewhere correct to put that area.
  const paintWhatIsThere =
    `PAINT WHAT IS THERE: illustrate the real landscape the photo already shows — existing trees and shrubs as drawn canopies, hedges and treelines, mown lawn, rough veld, bare and tilled soil, tracks and driveways, and paved ground (patios, concrete slabs, hard standing) as flat light-grey paving — never roofed, never given a ridge or pitch, and never the tar-black of the driveway; it reads as ground you can walk on, not a structure. Render any building as a quiet, low-key roof colour sitting in the ground fabric — not a sharp, high-contrast structure, not the star of the composition; its exact outline is drawn separately afterwards. Keep the land legible: this is the background a farmer reads their sun, wind and fire lines against, so it must stay crisp and varied, never a flat wash.`;
  // The app restores factual source structures, but that cannot hide a relocated roof painted
  // beside them. Keep the photographed silhouettes as well as the common camera and crop.
  const restyleOnly =
    `RESTYLE ONLY: this is a ground-texture pass, not a survey. Keep the same north-up, flat orthographic top-down view and roughly the same crop and scale as the source photograph — no oblique view, no perspective tilt, no 3D camera, no zoom or recentering. The property boundary, every roof and the driveway will be drawn separately afterwards, at measured positions, directly over this artwork — so retain their photographed outline, position and scale. Repaint their materials without moving, adding, merging or enlarging them; keep the same overall scene and crop.`;
  const noInvent =
    `Photographic inset seams, repeated blur strips and exposure joins are not physical roads, fences or walls. Ignore those image artefacts. NO INVENT: add no tree, bed, tank, pond, path, fence, hedge or building that is not already visible in the source photograph. Where the ground is open it stays open.`;
  const noAnalysis =
    `DO NOT DRAW THE ANALYSIS: draw no arrows, arcs, wedges, compass letters (N/E/S/W), bearing text, distance rings, or any sun, wind, fire, water or frost annotation. Draw no callouts, no legend panel, no title block, no north arrow, no scale bar and no lettering of any kind, anywhere on the sheet. This sheet is a restyle of the ground only — the app draws all of the sun/wind/fire/water/frost analysis afterwards from the site's real measured data, never from anything guessed off this image.`;
  // photo_plan / satellite_overlay: the style line already forbids stylising the ground "under any
  // circumstances" — asking for a full illustrated repaint in the SAME prompt is a direct
  // contradiction, and it resolved toward the style line's stronger wording, i.e. toward doing
  // nothing (see isPhotoPreservingStyle's doc comment). This branch gives the paid pass an honest,
  // achievable job that doesn't fight the style: a real photographic enhancement pass, not a
  // repaint — so Hybrid/Full actually look different from Exact under these two styles, instead of
  // asking for something the model correctly refuses.
  if (isPhotoPreservingStyle(stylePreset)) {
    const enhanceBody = [
      `TASK: enhance this real aerial photograph of a smallholding${placeName ? ` (${placeName})` : ''} — a photographic correction pass, not an illustration. This is the background of a sector-analysis sheet; the sun, wind, fire, water and frost analysis is drawn by the app afterwards from measured site data, on top of this photograph.`,
      `PHOTOGRAPHIC ENHANCEMENT ONLY: correct exposure, white balance, contrast, dehaze and sharpness so the photograph reads clearly at print size — richer greens, clearer soil colour, crisper detail in shadowed areas — the way a real estate or survey photographer would grade a drone photo. Every object, edge and shadow stays exactly where and what it photographically is: the same roofs, the same trees, the same tracks, the same ground. This is colour and clarity correction, never repainting, never illustration, never a stylised or painterly look.`,
      restyleOnly,
      noInvent,
      noAnalysis,
      noZoning,
      `FINAL CHECK: this is recognisably the same photograph, corrected — not repainted, not illustrated, nothing added or removed, no text, no arrow, no arc anywhere.`,
    ].join('\n\n');
    return `${STYLE_LINES[stylePreset]}\n\n${enhanceBody}`;
  }
  const body = [
    `TASK: turn this whole aerial photograph of a real smallholding${placeName ? ` (${placeName})` : ''} into one finished illustrated map, edge to edge, in the style below. This is the background of a sector-analysis sheet; the sun, wind, fire, water and frost analysis is drawn by the app afterwards from measured site data, on top of this artwork.`,
    edgeToEdge,
    stylePreset === 'editorial_atlas'
      ? `EDITORIAL SECTOR APPEARANCE: a light, finely drawn site illustration with restrained natural materials and open legible surfaces. Keep the full rectangular source crop: do not draw a circle or crop any boundary tip. The app fits the complete proposed boundary inside a circular compass diagram on white paper, with ochre summer suns, indigo winter suns, teal and rust wind bands, clear callout cards and an editorial key. Paint none of those graphics or lettering. Preserve THIS site's land cover and feature positions; never copy the reference site's directions, season dates, terrain numbers or advice. No vignette or dark surround.`
      : isClassicMapStyle(stylePreset)
      ? `CLASSIC SECTOR APPEARANCE: illustrate this entire source landscape using ${CLASSIC_MAP_MEDIA[stylePreset]}. Reserve the strongest contrast for the app's analytical marks. Retain the positions of photographed features. The app adds the sun paths, weather, boundary, contour labels and key. Leave these out of the artwork.`
      : `APPROVED SECTOR APPEARANCE: rich, finely detailed aerial illustration with layered natural greens, distinct roof materials and readable open ground. Preserve THIS source site's land cover and every feature position; do not import another site's buildings, garden, reserve, fence, terrain or vegetation. The app adds bright gold summer suns, blue winter suns, flowing weather arrows, the fine saved boundary with small round post symbols, local contour labels and a pure white key AFTER painting. Draw none of these analytical graphics yourself, and apply no vignette or boundary-shaped dark patch: the app alone shades the surroundings of the saved proposed polygon.`,
    paintWhatIsThere,
    restyleOnly,
    noInvent,
    noAnalysis,
    noZoning,
    `FINAL CHECK: the entire frame is illustrated with no photographic patches left and no hard edge anywhere; no building is drawn sharper or bolder than the ground around it; nothing has been added that was not already there; there is no text, arrow or arc anywhere.`,
    // Deliberately NOT geometryLockTail(): that tail asks the model to preserve boundary/roof/
    // driveway position exactly — the registration promise this prompt just dropped, and this path
    // sends no protect mask to enforce or restore it from (see finishSectorSheet's docblock). Re-
    // adding it would silently reinstate the promise the rest of this function just removed.
  ].join('\n\n');
  return `${STYLE_LINES[stylePreset]}\n\n${body}`;
}

/** A second pass improves the unannotated site artwork. The app owns every analytical mark. */
export function buildSectorSheetPolishPrompt(stylePreset: StylePreset, placeName?: string): string {
  // Cropping the old Hybrid page still left sun/wind/fire graphics inside its map. Asking the
  // model to redraw those and then composing them again produced two competing registrations.
  // The caller now passes accepted ground-only artwork; never ask for a page or analysis here.
  return `${buildSectorRestylePrompt(stylePreset, placeName)}\n\nPAID SECOND PASS: the input is the FIRST-PASS AI artwork, a draft, not a finished sheet. Improve its materials, lighting, roof detail and texture visibly while retaining every existing feature in the same position. RETURNING THE SUPPLIED IMAGE UNCHANGED IS A FAILED RESULT; a global filter, grain, warmth or vignette alone is not a finished second pass. WRITE NOTHING: no text, labels, legend, title, north arrow or scale bar. Draw no sun paths, arrows, arcs, wedges, wind, fire, rain, contours or analysis marks. The app draws those once afterwards from the frozen site facts. Invent nothing and move none of the existing features.`;
}

/**
 * Phasing sheet (08) — decorative ground-texture restyle.
 *
 * This mirrors buildSectorRestylePrompt's "paint the fabric, never the facts" pattern. The input
 * image has the schedule panel BLANKED to a cream rectangle (the model never sees dates, tasks or
 * hold points — not just told to ignore them). The protect mask covers the ENTIRE panel region so
 * the model structurally cannot modify any pixel there. The app composites the real schedule text
 * on top of the model's output afterwards (composePhasingSheet in DesignGlossy.tsx).
 *
 * Intentionally NOT consolidated with buildSectorRestylePrompt: Sector paints a sector-analysis
 * background (bearing/wind/fire/sun context) while Phasing paints a planning/document context
 * (parchment-style map behind a schedule panel). Different subjects, different model guidance, same
 * "paint the fabric" contract. Keeping them separate honours the single-place-for-one-answer rule
 * from the recurring-bug-pattern section of the handover: one function per distinct prompt context.
 */
export const PHASING_ARTWORK_PROMPT_MARKER = 'PHASING MAP ARTWORK v2';

export function buildPhasingRestylePrompt(stylePreset: StylePreset, placeName?: string, designFacts = '', groundSource: 'photo' | 'paper' = 'photo'): string {
  const ground = groundContractFor(stylePreset, groundSource);
  const photographic = ground === 'photo';
  const body = [
    `${PHASING_ARTWORK_PROMPT_MARKER}.`,
    `TASK: ${photographic ? 'enhance the clarity of' : 'illustrate'} this MAP COLUMN of a real smallholding${placeName ? ` (${placeName})` : ''} in the selected style. It is the map artwork for an implementation and phasing sheet. The schedule panel is not in this image; the app adds it afterwards.`,
    ground === 'paper'
      ? `WHITE PAPER FINISH: paint only the supplied feature footprints as detailed plan illustrations. All space between and beyond features stays pure white drawing paper; add no ground, wash, terrain or neighbouring landscape.`
      : photographic
      ? `PHOTOGRAPHIC FINISH: keep the real ground photographic. Correct clarity, contrast and exposure without moving, repainting or inventing objects. Retain every already-marked design feature in the same position, count and footprint.`
      : groundSource === 'paper'
      ? `ILLUSTRATE THE SAVED PROPERTY: render only the saved property materials and marked features. Keep unknown surfaces neutral, paving uncovered and roofs inside their supplied silhouettes. Never add proposed planting that is not already marked.`
      : `ILLUSTRATE THE SUPPLIED MAP: render the existing ground and already-marked design features in one coherent hand, edge to edge. Keep open ground open, paving uncovered and roofs inside their existing silhouettes. Never add proposed planting that is not already marked.`,
    groundSource === 'paper' && ground === 'paint' ? `ILLUSTRATED PROPERTY: paint the saved property interior as one coherent landscape; unknown surfaces stay neutral. Keep the surrounding page pure white. Complete crowns may overlap the property line.` : '',
    `GEOMETRY: keep the exact north-up orthographic crop, aspect ratio, scale and camera. Every bed keeps its outer corners, length, width, rotation and gap from its neighbours. Every tree, tank, structure and route stays at its supplied position. The app adds phase pins afterwards; do not paint numbered circles. Do not merge, subdivide, omit or duplicate features.`,
    `NO PAGE FURNITURE: there is no reserved legend or schedule area inside this map image. Do not create a blank side panel, cream strip, border, title, legend, north arrow or scale bar. Draw no dates, week ranges, tasks, phase names, hold points or other planning text; the app owns every schedule fact. Write nothing.`,
    `REPLACE EVERY GUIDE: circles and coloured footprints are placement guides, not finished symbols. Paint coherent top-down trees, shade cloth stretched over frames, crops and materials. Keep a shade tunnel distinct from uncovered vegetable beds. Do not copy the flat SVG glyphs.`,
    ...(designFacts ? [`SAVED DESIGN FACTS AND FOOTPRINTS:\n${designFacts}`] : []),
    `FINAL CHECK: return the same complete map column in the same frame, with visibly improved materials or photographic clarity, and no new feature, panel or text.`,
  ].join('\n\n');
  return `${STYLE_LINES[stylePreset]}\n\n${body}`;
}

// Older Water jobs asked the model to paint the pipes itself. Keep their original finish on recovery.
export const WATER_POLISH_ROUTE_GUIDE = 'WATER NETWORK OVERPRINT.';

/**
 * Paid design-sheet polish — the input is the Hybrid's finished MAP PANEL, text-free.
 *
 * The exact master remains the authority. Step 2 may redraw the artwork's presentation, but may
 * not redesign the farm or change any saved geometry or count. It is deliberately shown NO text:
 * the page version of this prompt had to demand "WRITE NOTHING" (style block) and "keep the
 * supplied labels with their exact spellings" (TEXT block) at once, and the first flagship render
 * resolved that contradiction by erasing every map label and repainting the legend. Title, legend,
 * codes and callouts are all drawn by the app afterwards from the saved design
 * (burnExactLabelLayer + composeStyleSheet in DesignGlossy.tsx) — the same contract as the Hybrid
 * pass and the Phasing restyle.
 */
export function buildFinishedSheetPolishPrompt(
  layerLabel: string,
  stylePreset: StylePreset,
  placeName?: string,
  // Computed sentence list from lib/structure-register.ts naming each traced feature and whether
  // it is a roofed building or a flat ground surface. Without it the model guessed, and both the
  // concrete slab and the driveway came back rendered as extra buildings.
  structureRegister?: string,
  footprintRegister = '',
): string {
  const sheetKind = showcaseSheetKindForLabel(layerLabel);
  const diggingStage = sheetKind === 'earthworks';
  const medium = ART_MEDIA[stylePreset];
  const body = [
    `WHAT YOU HAVE BEEN GIVEN: a FIRST-PASS AI render of the MAP of a ${layerLabel} plan sheet${placeName ? ` for ${placeName}` : ''}. It is a draft, not finished artwork. Its geometry is correct and must stay correct, but its ARTWORK is unfinished: symbols are flat and diagrammatic, materials read as coloured shapes rather than real surfaces, linework is thin and uniform, ground texture is muddy and evenly lit, and the whole image has the look of something plotted rather than drawn.`,
    `YOUR JOB IS THE SECOND PASS: bring that draft up to a frame-worthy authored illustration in the requested style. Give every surface a real material — corrugated roofing, turned soil, mulch, standing water, plastic tank walls, gravel, grass. Vary line weight so structure reads before detail. ${medium ? `Describe light and shade in ${medium} with a consistent light direction.` : 'Light the whole image from one consistent direction with real shadow.'} Replace flat map symbols with orthographic top-down illustrations of the SAME things, in place.`,
    `RETURNING THE SUPPLIED IMAGE UNCHANGED IS A FAILED RESULT. So is returning it with a global filter, grain, warmth or vignette over the top. This is a second pass over an image that already looks acceptable at a glance — the temptation is to copy it, and a copy is worthless here. Someone has paid for this pass specifically to get artwork the first pass could not produce. Every surface should be visibly re-rendered.`,
    sheetKind === 'water' && `${WATER_POLISH_ROUTE_GUIDE} ${WATER_ROUTE_PAINTING}`,
    `WHAT MUST NOT MOVE: canvas aspect ratio, map crop, north-up view, and the position, shape, size and count of the boundary, house, driveway, beds, trees, tanks, basins, ponds, structures and routes. ${sheetKind === 'water' ? 'Keep the connection points on the supplied network.' : 'Redraw all of them; move none of them. Keep blue water pipes, blue drip emitters and purple greywater routes distinct, with every connection and endpoint where it already is.'} Invent nothing that is not already on the map, and leave open ground open.`,
    `WRITE NOTHING: no labels, no numbers, no legend, no title, no scale bar, no north arrow, no lettering of any kind anywhere on the image — the sheet's title, legend, plant codes and callouts are drawn afterwards from the farmer's saved design, and any text you add will collide with them and be wrong.`,
    `SOURCE INVENTORY: the supplied map is authoritative. Draw only features already present on it, at the counts it shows. Never reinterpret a dark roof, driveway or paving patch as a tank, basin, building or other new feature. A circular tank may be redrawn only where a circular tank already exists in the supplied map. If a shape is ambiguous, preserve it as the same roof or ground surface instead of inventing an object.`,
    ...(footprintRegister ? [footprintRegister] : []),
    sheetDrawingScope(sheetKind),
    ...(structureRegister?.trim()
      ? [
          `STRUCTURE REGISTER: ${structureRegister.trim()} Roof ONLY the buildings this register calls roofed — one roof per building, on its exact footprint, and never merge neighbouring structures under one shared roof. Everything the register calls flat, ground-level or a track stays fully open to the sky: bare concrete reads as bare concrete and a tar or gravel track reads as tar or gravel, drawn in this sheet's art style but never as a building. A small existing building already visible inside the supplied photo keeps its own roof exactly where it is.`,
        ]
      : []),
    !diggingStage && `EARTHWORKS ARE DUG GROUND, NOT ROUTES: a brown band running across the slope — a darker excavated lane on one side, a warmer soil ridge on the other, short cross-ticks along the ridge — is a SWALE, an on-contour water-harvesting earthwork. Redraw it as moved earth on exactly the same route and width: a level channel of bare turned soil on the darker side, and along the lighter side a continuous raised spoil berm with a lit crest and a cast shadow down its outer face, grassed along its top, its ends feathering out into the ground. It is dug into the land, so it sits UNDER the light that falls on everything else — a smooth glossy brown tube lying ON the grass means the earthwork has been misread as a pipe.`,
    diggingStage ? earthworksDrawingContract()
      : `PLANTED CONTENT: a marked vegetable bed is a growing bed, not bare soil — fill each bed with neat top-down rows of leafy green crops at the bed's own scale, visibly planted. Marked hedges, banks and windbreak rows read as dense living plants, not flat strips. This planted detail belongs only inside features the map already marks; unmarked open ground still stays open.`,
    `FEATURES: fully opaque, solid, confidently coloured — never translucent. No grey halo, white halo, selection ring, badge, pin or handle around anything; that is editor residue from the draft and removing it is part of the job. Neighbouring tanks keep their centres but must read as separate vessels with distinct rims and visible ground between them.`,
    `FINAL CHECK: place this image beside the one you were given. If a farmer could not tell within two seconds which is the finished one, the pass has failed. It must be the same map — same geometry, same counts, same routes, no text — and unmistakably better drawn.`,
  ].filter(Boolean).join('\n\n');
  return `${STYLE_LINES[stylePreset]}\n\n${body}`;
}

// Kept for one release as an instant rollback (call-site flip, no worker redeploy — the prompt is
// built client-side). Delete once the rewrite above is verified against real renders. See the audit
// doc for the before/after comparison plan.
export function buildShowcasePromptLegacy(
  layerLabel: string | undefined,
  stylePreset: StylePreset,
  elementsText: string,
  placeName = '',
  designBrief = '',
): string {
  const isZonesSheet = /zone/i.test(layerLabel ?? '');
  const title = `${(layerLabel ?? 'Site plan').toUpperCase()}${placeName ? ' — ' + placeName : ''}`;
  return `${STYLE_LINES[stylePreset]}

TASK: transform this satellite photo of a REAL smallholding into a finished, frame-worthy ILLUSTRATED SITE PLAN sheet titled "${title}" — the kind of beautiful hand-crafted map that opens a professional permaculture design report.

INSIDE THE BOUNDARY ONLY: repaint everything INSIDE the property boundary as illustration in the style above — ground, buildings, trees, beds, all of it. Everything OUTSIDE the boundary line stays the ORIGINAL PHOTOGRAPH, untouched — do not repaint, restyle, recolour or redraw ANY pixel beyond the boundary. The finished sheet reads as a painted plan set into the real aerial photo. (The legend panel and title block are the only things allowed to sit over the photographic margin, as clean paper panels.)

EXACT GEOMETRY, NON-NEGOTIABLE: the property boundary is the crispest line on the map. The main house and every building keep their EXACT roof footprint from the photo — same outline, same wings, same angles, same proportions, only re-rendered in the style; if unsure, trace the photo's roof edges. The driveway keeps its exact traced shape (never a loop or roundabout). Every marked feature stays in its TRUE position, shape, size and count. Top of the image is north. Do not invent features: no extra buildings, ponds, beds, paths or decorations beyond the photo and the marked list.

THE COLOURED MARKERS ARE PLACEHOLDERS, NOT ART — replace each with the real thing, beautifully drawn: ${FEATURE_LEGEND}The marked features are: ${elementsText}.
${layerLabel && layerLabel !== 'Full design' ? `
THIS IS A SINGLE-LAYER SHEET (${layerLabel}): its marked features are the STARS — render them rich and detailed. Everything else inside the boundary stays a quiet, muted base (plain lawn/veld, the buildings, nothing more) so this layer reads clearly. Do NOT decorate the rest of the plot into a full designed garden on this sheet.
` : ''}
CARTOGRAPHY — THIS SHEET MUST INCLUDE, drawn in the same illustration style:
• A TITLE BLOCK in one top corner reading exactly "${title}" — the sheet's name, clearly the largest lettering on the page.
• A tidy rectangular LEGEND panel in the corner with the least map content: a small colour swatch or miniature icon beside each feature type's name, neatly aligned in a single column on a lightly-tinted panel with a fine border. ${isZonesSheet ? 'This is the ZONES sheet, so the legend lists the zone bands (Zone 0–5) with their colours, plus the physical features.' : 'The legend lists ONLY physical features from the marked list — NEVER permaculture zone numbers, zone colour bands or "Zone 0/1/2…" entries; zones belong on the Zones sheet, not this one.'}
• SELECTIVE LABELS: label only the most important features — at most 6 to 8 — in small, elegant, perfectly legible lettering placed beside (never on top of) the feature. Everything else is identified by the legend alone.
• Use EXACTLY these spellings for the legend and labels: ${elementsText}${placeName ? '; ' + placeName : ''}. No other words anywhere on the image beyond these and the title block.
• A small NORTH ARROW near the legend.
All lettering must be horizontal, correctly spelled, high-contrast and print-legible.${designBrief ? `

=== MASTER DESIGN BRIEF — every sheet of this plan set shares this ONE design; placements are FINAL, reference only ===
${designBrief}
=== END BRIEF ===` : ''}`;
}
