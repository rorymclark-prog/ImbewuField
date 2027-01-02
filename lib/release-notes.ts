// What changed in the build the farmer is about to refresh into.
//
// The update banner used to say only "New version available" — which tells you a number changed,
// not whether it is worth interrupting your work for, and gives you nothing to check afterwards.
// (Rory: "when you refresh i want the changes listed underneath the refresh button and in brief".)
//
// RULES FOR WRITING THESE. One line per change, in the farmer's language, describing what is
// different ON THEIR SCREEN — never the mechanism. "Zone maps now follow the zones you drew", not
// "buildZoneOverlay is composited on the model-chrome path". Newest build at the top, and keep the
// list to the last few builds: this is a "should I refresh, and what do I look at" note, not a
// changelog. Anything longer belongs in the repo's docs.
export interface ReleaseNote {
  /** Short human date — no clock time; the farmer only needs the ordering. */
  when: string;
  changes: string[];
  /** Optional places to visit after refreshing. Use real app routes and name the exact screen. */
  tour?: UpdateTourStop[];
  /**
   * The newest commit this entry covers.
   *
   * WHY A SHA IS IN A FARMER-FACING FILE. This list is written by hand, and on 2026-08-02 Rory
   * reported the banner "keeps showing me old updates not the new ones". Nothing was broken: the
   * banner faithfully renders the newest notes it has, and the newest notes were from 1 August
   * while FIFTY-FIVE commits touching app/, components/ and lib/ had landed since — a whole day
   * of money bugs, sheet fixes and a Mentor privilege hole, none of it written down. A build
   * number that moves while the notes stand still is worse than no notes, because it tells the
   * farmer these ARE the changes.
   *
   * So each entry records where it was written from, and `npm run notes:pending` lists what has
   * shipped since. The drift is now a question anyone can ask in one command instead of something
   * you notice weeks later from a screenshot.
   */
  sha?: string;
}

// perf-02: UpdateTourStop and MAX_TOUR_STOPS now live in lib/release-notes-types.ts (a tiny
// module with no RELEASE_NOTES value) and are re-exported here so existing imports keep working.
export type { UpdateTourStop } from './release-notes-types';
export { MAX_TOUR_STOPS } from './release-notes-types';
import { MAX_TOUR_STOPS, type UpdateTourStop } from './release-notes-types';

/** Shown newest-first under the Refresh button. The banner renders at most MAX_SHOWN lines total. */
export const RELEASE_NOTES: ReleaseNote[] = [
  { when: '2 January 2027', sha: '74d227c7c', changes: [
    'AI maps put your exact drawing back on top of the painting, as they did in November.',
    'Fences close all the way round. A gate is drawn standing half open.',
    'Ponds can be round or oval: drag the handles to the real length and width.',
    'Swales show the bank on the downhill side, with planting on that bank.',
  ] },
  { when: '2 January 2027', sha: 'a74c8adf7', changes: [
    'Using your own photo? Switching an AI map to satellite now asks if it lines up.',
    'If the satellite picture is off, one tap takes you back to your own photo.',
    'Ask your AI assistant to place an even block of beds, or to line up crooked ones.',
  ] },
  { when: '2 January 2027', sha: 'fec66af69', changes: [
    'AI maps now get each bed as a solid green shape, so beds are harder to miss.',
    'A shade tunnel is shown to the AI by its corner posts, over the beds.',
  ] },
  { when: '2 January 2027', sha: 'b4b34d7ae', changes: [
    'AI map check: “Move the picture” now opens the map with the arrows to move it.',
  ] },
  { when: '2 January 2027', sha: '253da913b', changes: [
    'Satellite AI maps now send your design on plain soil, not the satellite picture.',
    'Only recorded roofs show from above. Draw any track or tree you want on the map.',
  ] },
  { when: '2 January 2027', sha: 'ce212a554', changes: [
    'Base step: move the satellite picture so it sits under your drawing.',
    'AI maps on satellite now ask you to check that the picture lines up first.',
    'AI maps are told to paint a shade tunnel as a see-through net, never as a building.',
  ] },
  { when: '2 January 2027', sha: 'd568c5740', changes: [
    'New AI maps come with the counts from your design, so you can check the picture.',
    'The AI is now told which ground is open, and what is already built.',
    'It is told to draw only what is in your design, not what a photo seems to show.',
  ] },
  { when: '2 January 2027', sha: '6ae0cd679', changes: [
    'AI map: draw a saved base map on its own, without your current design.',
  ] },
  { when: '2 January 2027', sha: 'a5b4d0a52', changes: [
    'Saved versions can now be edited: press “Edit this version”.',
    'Those edits save into that version. Your working drawing stays as it is.',
  ] },
  { when: '2 January 2027', sha: 'b3b30eea7', changes: [
    'Restore for editing now works when an unused photo is still stored behind the satellite.',
  ] },
  {
    when: '2 January 2027',
    sha: '861f8f474',
    changes: [
      'AI maps work again: High quality sheets were being refused before they were drawn.',
      'Design Studio: switch the map background with one tap.',
      'A connected assistant can move your open app and show a design over its drone photo.',
      'A connected assistant can help you see, correct and delete your own records.',
    ],
  },
  { when: '2 January 2027', sha: 'd6a163fbf', changes: [
    'Tap once on the Studio map to switch paper, Esri, satellite or your drone photo.',
  ] },
  { when: '2 January 2027', sha: '2a78a3d09', changes: [
    'Your assistant can open a garden on this screen, switch layers and zoom in.',
    'Turn that on for each device under Assistant connections.',
    'Ask your assistant for a map of your design over your own drone photo.',
  ] },
  { when: '2 January 2027', sha: 'd6a163fbf', changes: [
    'Ask your assistant to list, correct or delete one harvest, cost or sale, or add a sale.',
    'Ask it to rename a garden, or to bring back a saved drawing.',
    'It can delete a garden or a photo only if you allow that and approve each one.',
    'Gardens deleted this way stay deleted when an old phone syncs.',
    'Reconnect your assistant to give it these new permissions.',
  ] },
  { when: '2 January 2027', sha: 'f51666cf0', changes: [
    'Yards, paving and cleared ground have a thin dark edge, so you can find them on pale soil.',
    'Ask your assistant to correct the name of a yard, building or fence on a saved base map.',
  ] },
  { when: '1 January 2027', sha: 'a56552fe4', changes: [
    'Connecting an assistant now shows one clear set of permissions for your role.',
    'Assistants are offered only the tools that fit your role.',
    'Funders can ask an assistant who they fund, and for combined figures or a spreadsheet.',
    'Those figures cover only growers who agreed to share, and small groups stay hidden.',
  ] },
  { when: '1 January 2027', sha: '3c4c33a7', changes: [
    'Preview & Export is shorter. Pick a map, pick a style, then make it.',
    'Backgrounds, print quality, plant labels and ChatGPT tools are under More options.',
    'AI maps use a clean guide for every sheet, with the plant codes and counts from your key.',
    'The proposed area tick boxes are gone. Change areas in your design instead.',
    'Prepare your ChatGPT sheets again before asking for new AI maps.',
  ] },
  { when: '1 January 2027', sha: 'd7dc6ccc0', changes: [
    'Structures and Zones leave out planting symbols. The AI guide follows fence bends.',
    'See beds, tanks and ponds in the site key, with one entry for each building name.',
    'Compare fence counts in the key. Hollow posts mark the proposed runs.',
    'See less blank space at the corners of rotated drone photos.',
    'Driveway outlines no longer assume tar. Check suggested tree pits before digging.',
    'Numbers on bent zones now follow the strip around the building.',
  ] },
  { when: '31 December 2026', sha: '410e1bbdc', changes: [
    'See recorded fencing on planting and water plans. Garden areas stay off unrelated sheets.',
    'ChatGPT map previews hide blank drone corners and show more of the map key.',
    'See the full planting key and all numbered phases on sites with open fences.',
    'AI plans now ask for the features on your selected sheet and keep open fence ends apart.',
    'Use one flight for all ChatGPT sheets and leave proposed areas out of the copy.',
  ] },
  { when: '31 December 2026', sha: 'a64a7efdb', changes: [
    'Prepare drone plans for ChatGPT with the same paper margins as your printed map.',
    'Keep the flight list open while Studio syncs your drawing.',
  ] },
  { when: '31 December 2026', sha: '0262c4862', changes: [
    'Choose a drone flight for a ChatGPT garden plan without changing your saved map.',
    'Check the aerial guide and feature list before paying for the illustration.',
  ] },
  { when: '31 December 2026', sha: '92676c929', changes: [
    'Map names stay apart as you zoom, with clearer text over fences and paths.',
    'See the map beneath blank grey corners of aligned drone photos.',
    'Platform owners can set a temporary price for their own ChatGPT map tests in Settings.',
  ] },
  { when: '31 December 2026', sha: '24d989d7b', changes: [
    'Open your dated Base Map separately from the future design in Design Studio.',
    'Switch views to start with the usual layers. Turn on extra layers as needed.',
  ] },
  { when: '31 December 2026', sha: '0f2cf8c53', changes: [
    'Crèche maps now label unnamed buildings as crèche buildings.',
    'When a map key continues in the next column, look for “Continued”.',
  ] },
  { when: '30 December 2026', sha: 'd135225c7', changes: [
    'Find the free AI map preview at the top of Glossy before paying.',
    'Sync a saved AI page and its exact plan to ChatGPT without paying again.',
  ] },
  { when: '30 December 2026', sha: '00cb56b83', changes: [
    'Keep preparing maps for ChatGPT while another tab syncs the same drawing.',
  ] },
  { when: '30 December 2026', sha: '6553c5fbe', changes: [
    'Open saved designs full-screen over your aligned drone photos.',
  ] },
  { when: '30 December 2026', sha: 'aa14d3a06', changes: [
    'Compare a flagged AI page privately with its exact plan before paying again.',
    'Reach the map preview buttons even with larger text.'
  ] },
  { when: '30 December 2026', sha: '6b0556ea1', changes: [
    'AI draws the whole map and legend. Check them against your exact plan.',
    'Prepare maps in Studio and check the spending limit before ChatGPT starts.',
    'See the full map key on your phone and return to reviews by email sign-in.'
  ] },
  { when: '30 December 2026', sha: '4bbef9b41', changes: [
    'In Layers, turn on Water to record roofs, gutters, downpipes, tanks and overflow.',
  ] },
  { when: '30 December 2026', sha: 'c936789ba', changes: [
    'Switch Sector, Water, Shade and Contours on separately. Mark questions with the Pen.',
    'See estimated contour guides in Water and Earthworks. Check levels on site.',
  ] },
  { when: '30 December 2026', sha: '52aa1a70a', changes: [
    'Save and Cancel stay visible when editing garden access or projects.',
    'Read connection save confirmations and errors in dark mode.',
    'Find Photos and Hide or Show on the left edge of your Studio map.',
  ] },
  { when: '29 December 2026', sha: '9b661919f', changes: [
    'See who gets your copy, even on a small screen or in dark mode.',
    'Wide tables show each value with its heading on your phone.',
  ] },
  { when: '29 December 2026', sha: 'aeb11cca2', changes: [
    'Reopen your crop plan even when some crops did not fit.',
  ] },
  { when: '29 December 2026', sha: 'a4e7a5043', changes: [
    'Find Photos and Hide or Show on the left edge of your Studio map.',
    'Ask ChatGPT to preview a driveway or path from a saved Pen mark.',
  ] },
  { when: '29 December 2026', sha: '4cf0b344c', changes: [
    'Ask your assistant to compare saved designs over the same drone photo.',
  ] },
  { when: '29 December 2026', sha: 'e369df18c', changes: [
    'Ask your assistant which drawn lines and areas your Pen mark touches.',
  ] },
  { when: '29 December 2026', sha: 'a1ce91607', changes: [
    'Update notices wait until you close Map notes so you can draw and type.',
  ] },
  { when: '29 December 2026', sha: '2ac5c8774', changes: [
    'When panels float, find Pen beside the garden name to draw a map note.',
  ] },
  { when: '29 December 2026', sha: '516a4c519', changes: [
    'Ask your assistant to compare layouts and suggest a field test for your garden.',
  ] },
  { when: '29 December 2026', sha: '8df9f1a5b', changes: [
    'Design Studio buttons, steps and Layers are easier to read in dark mode.',
  ] },
  { when: '29 December 2026', sha: '8da070069', changes: [
    'In Simple, open Layers or hide panels to see more of your map.',
    'Check beds, drip lines and paths with your connected assistant.',
    'Share map estimates from Reports. Retry Esri without losing the map.',
  ] },
  { when: '29 December 2026', sha: 'cbd887f01', changes: [
    'Use Pen to mark a line for discussion. Type or dictate a map note.',
    'Hide panels for a wider view. Satellite comparisons can retry missing tiles.',
    'Long Sector notes leave room for the full map key.',
  ] },
  { when: '29 December 2026', sha: '3d0f9e506', changes: [
    'Save and compare named drawings in Versions. Restore keeps a backup.',
  ] },
  { when: '29 December 2026', sha: '29f7b3a91', changes: [
    'Use the satellite button to switch between maps and dated drone photos.',
  ] },
  { when: '29 December 2026', sha: '100a92341', changes: [
    'Share soil and climate estimates from your map without creating a report.',
  ] },
  { when: '28 December 2026', sha: '4073c9421', changes: [
    'Keep your drone photo on the map when you close the controls.',
    'Compare satellite sources in Photo history where available.',
    'Google sign-in problems now have their own message.',
  ] },
  { when: '28 December 2026', sha: '910895926', changes: [
    'Review proposed sowings from chat and save them in Crop Planner.',
    'Allow survey changes for just the gardens you have selected.',
  ] },
  { when: '28 December 2026', sha: '4aa0ab626', changes: [
    'Open a link from chat to draw free exact maps and save them in this browser.',
  ] },
  { when: '28 December 2026', sha: '6c0409214', changes: [
    'Tank, bed and irrigation labels now move apart on crowded maps.',
  ] },
  { when: '28 December 2026', sha: 'b0e0f5acd', changes: [
    'Undo and Redo start fresh when an assistant or another device changes your drawing.',
  ] },
  { when: '28 December 2026', sha: '3ec04e5e9', changes: [
    'Keep the full map width when you work beside your assistant in a narrow window.',
    'Retry a satellite image that did not load without changing the design.',
    'Updated the photo tools after ChatGPT rejected their format.',
  ] },
  { when: '28 December 2026', sha: '0273de5cf', changes: [
    'If satellite images fail to load, the studio tries a second source when available.',
    'Choose whether to share a forecast or daily handover with your assistant.',
    'Review a private financial copy separately in My Records.',
  ] },
  { when: '28 December 2026', sha: '96b9e9abe', changes: [
    'Use a reviewed aerial photo as the background or switch back to satellite.',
    'Mark new corners for a planned path or area on a private drawing.',
    'Share weekly buyer plans without buyer names. Print a programme report.',
  ] },
  { when: '28 December 2026', sha: 'cbaabea78', changes: [
    'Review a proposed route or planting area with your assistant before saving its new shape.',
    'Print a monthly summary of synced spending, sales and harvests.',
    'Choose whether to include nursery, produce and stock tables in a shared plan.',
    'NGO staff can check how many growers shared records without seeing their names.',
  ] },
  { when: '28 December 2026', sha: 'c3e269bd9', changes: [
    'Mentors can save a new team visit. Staff can check questionnaire totals.',
    'Compare a saved climate record in the Atlas or try a watershed lesson with your assistant.',
    'Choose one assistant and preview a crop plan or selected journal entries before sharing.',
    'Ask for a spreadsheet. Withdraw the shared copy in Assistant connections.',
  ] },
  { when: '28 December 2026', sha: '2f69b07f4', changes: [
    'Ask your assistant to compare seasonal sun, wind and rainwater storage for a saved garden.',
    'Check planting months and dated crop prices from the South African reference.',
    'Choose whether your assistant can read training totals, targets and assessment summaries.',
  ] },
  { when: '28 December 2026', sha: '17c48f9c4', changes: [
    'Choose which saved site report to share with your assistant or stop sharing it.',
    'Ask a compatible assistant to show a preview of a site photo.',
    'With permission, ask for a field visit summary or a production area report.',
  ] },
  { when: '27 December 2026', sha: '0763325d6', changes: [
    'Choose whether your assistant can save the planned changes you ask for.',
    'Ask for a drawing or move a planned tree towards a landmark.',
    'Download your records summary or a funder draft with the right access.',
  ] },
  { when: '27 December 2026', sha: '69be2f914', changes: [
    'Ask your assistant to show a windbreak or move a planned tree before you save.',
    'Ask for a link to the right access switch when you have several assistants.',
  ] },
  { when: '27 December 2026', sha: '65c4ccafa', changes: [
    'Open Site originals to add photos and PDFs from a phone or computer.',
    'Check the garden name on the Save button before adding your files.',
  ] },
  { when: '27 December 2026', sha: 'da30af766', changes: [
    'Ask your assistant to line up a first sketch with a drone photo.',
    'Check the proposed positions and change of scale before you save.',
  ] },
  { when: '27 December 2026', sha: '580e2d6ac', changes: [
    'In Design Studio, open Photo history to compare a drone photo with your plan.',
    'Fade the photo to see the map. Your saved shapes stay in place.',
  ] },
  { when: '27 December 2026', sha: '0241cd0a7', changes: [
    'Your assistant can check for missing tools after you sign in.',
    'Ask your assistant for an animated plan of up to 12 stops.',
    'Garden reports count areas and paths. Visits flag answers still in draft.',
  ] },
  { when: '27 December 2026', sha: 'de94ae9fb', changes: [
    'Turn Full garden access on or off in Assistant connections.',
    'If your assistant needs permission, the switch shows you how to approve it.',
  ] },
  { when: '27 December 2026', sha: '65f01747d', changes: [
    'Give your assistant access to all your gardens, including new ones, in one step.',
    'Choose a few gardens or a project instead. Change the list without reconnecting.',
    'Your financial records stay private unless you choose to share them.',
  ] },
  { when: '27 December 2026', sha: 'ebe4570a9', changes: [
    'Choose whether your assistant can help with surveys, designs or harvest records.',
    'Review a survey draft before adding it to your garden.',
    'Check your assistant’s plan and proposed changes in Design Studio.',
  ] },
  { when: '26 December 2026', sha: '3c24d3831', changes: [
    'Choose whether your assistant can add places and costs or read your records.',
    'Open a garden comparison link to see up to three layouts beside your original plan.',
    'Look closer in 3D, then apply one option in Design Studio or leave your plan as it is.',
    'Vetiver banks now follow the row you drew and show as grass in 3D.',
    'Try the 3D walk through the Ubhejane sample garden.',
  ] },
  { when: '19 December 2026', sha: 'b81efdd4f', changes: [
    'Delete a duplicate harvest in My records; a harvest linked to a crop cycle stays safe.',
    'Plan vs actual opens in the Green Horizon practice garden once South Africa is confirmed.',
    'Offline, a page not yet saved on this phone now says so instead of opening Home.',
    'The practice relay planner names its own four beds and shows the right kilograms.',
  ] },
  { when: '18 December 2026', sha: '3d34eb8c3', changes: [
    'See all four Rivier Uitsig fields by satellite and switch to paper in Layers.',
    'Resize the Rivier Uitsig Layers panel on desktop or expand its drawer on a phone.',
  ] },
  { when: '17 December 2026', sha: '632370f45', changes: [
    'Explore monthly rain on the example farm and inspect all 16 beds at Rivier Uitsig.',
    'Watch captioned field-study films on the example farm, Rivier Uitsig and Partners.',
    'Gemini map images now use Nano Banana 3 at every quality setting.',
    'Gemini map illustrations fit back onto the original sheet proportions.',
    'Choose a language by keyboard and read the map’s close hint in dark mode.',
  ] },
  { when: '16 December 2026', sha: 'a3ec38d5a', changes: [
    'Scroll through every site and reach both buttons on Assistant connections.',
    'See which months a bed would be overbooked, including after a December sowing.',
    'The seedling list adds exact counts and ranges across sowing months.',
    'Open the exact buyer week from a daily handover and compare packing totals.',
    'See harvest years in the catalogue and closed planting windows in crop previews.',
  ] },
  { when: '14 December 2026', sha: '9ce287455', changes: [
    'Open your own map from Rivier Uitsig to save a place and trace its boundary.',
    'Zoom out beyond the four fields and compare satellite sources in Layers.',
  ] },
  { when: '14 December 2026', sha: 'c0aadb228', changes: [
    'Play the Rivier Uitsig season and filter the bed sheet to see each crop.',
    'Compare weekly buyer targets and preview expected picking dates in the catalogue.',
  ] },
  { when: '14 December 2026', sha: '3a8d17a72', changes: [
    'Explore Rivier Uitsig on satellite imagery and zoom straight to the practice beds.',
    'Resize Layers on desktop, hide labels or outlines, and switch to paper.',
    'Gemini maps use Nano Banana 3 at Low and Medium quality and Nano Banana Pro at High.',
  ] },
  { when: '13 December 2026', sha: '86a4092da', changes: [
    'Open a planned crop task and check the date, bed and crop before saving your note.',
    'Recover unfinished journal notes in the same browser when local storage is available.',
  ] },
  { when: '4 December 2026', sha: 'f59e429d5', changes: [
    'The watershed game has a screen-reader heading and a tab title in your language.',
  ] },
  { when: '4 December 2026', sha: 'a88a2101b', changes: [
    'See which buyer activity is for the selected day and which covers the full window.',
  ] },
  { when: '3 December 2026', sha: '33e7e0420', changes: [
    'Play the 3D watershed game with swales, sand dams and windbreaks.',
    'See how your design responds to storms, frost and drought.',
  ] },
  { when: '3 December 2026', sha: 'dc462c525', changes: [
    'Download a printable day with picking plans, checked harvests and buyer handovers.',
  ] },
  { when: '3 December 2026', sha: 'ed0dcb1f5', changes: [
    'See daily picking, checked harvests and buyer handovers in your crop plan.',
  ] },
  { when: '3 December 2026', sha: '8e96a4ce0', changes: [
    'Weekly buyer summaries now show if harvest or sale evidence is missing.',
  ] },
  { when: '3 December 2026', sha: '24deab740', changes: [
    'Review buyer orders week by week and open each order’s checked delivery records.',
    'Find a linked harvest’s mapped bed and checked buyer allocations.',
  ] },
  { when: '2 December 2026', sha: 'd7888f2a2', changes: [
    'Explore 3D windbreaks, buried-bottle watering and frost drainage in the manual.',
    'Try worm-farm shade and moisture. Compare a sand dam, grassy spillway and open pond.',
    'Stagger sowing in the market garden and try 60° crop spacing in scale practice.',
  ] },
  { when: '1 December 2026', sha: '30c009423', changes: [
    'Try a soil jar, greywater mulch basin and winter bee forage in the manual.',
    'Try farm zones, seasonal sectors, crop rotation, cookstove heat and cash flow.',
  ] },
  { when: '30 November 2026', sha: '460a4a82fc', changes: [
    'Open a linked harvest to see its mapped bed and checked buyer allocations.',
  ] },
  { when: '30 November 2026', sha: 'e1dc4cb8f', changes: [
    'Print one packing sheet for buyer orders at the same site and week.',
  ] },
  { when: '30 November 2026', sha: 'd6af6862b', changes: [
    'Include your selected costs in a printable phase handover.',
  ] },
  { when: '29 November 2026', sha: '95b1e762f', changes: [
    'Download a printable phase handover with your selected journal references.',
  ] },
  { when: '29 November 2026', sha: '571c94888', changes: [
    'Open a dated journal observation from a mapped feature in the phase work review.',
  ] },
  { when: '29 November 2026', sha: 'cd38e2221', changes: [
    'Review mapped work beside dated journal observations for a saved design phase.',
  ] },
  { when: '29 November 2026', sha: '7aa6631bf', changes: [
    'Explore four traced field outlines and 16 practice beds in Rivier Uitsig.',
    'Open its filled-in production plan and try saving sowing and picking work.',
  ] },
  { when: '29 November 2026', sha: '95937d51a', changes: [
    'Allocate part of a checked harvest to a buyer and confirm actual handovers.',
    'Print weekly work and checked buyer quantities from the production plan.',
  ] },
  { when: '28 November 2026', sha: 'c84d99105', changes: [
    'Run the same rain down two ditch layouts in the 3D swale exercise.',
  ] },
  { when: '28 November 2026', sha: 'f3d72287a', changes: [
    'Practise levelling an A-frame and pegging a contour in the 3D manual exercise.',
    'Open weekly buyer orders with saved quantities, picking dates and known gaps.',
    'Try staggered crops and linked harvests in the Green Horizon example.',
  ] },
  { when: '27 November 2026', sha: 'f1d955c99', changes: [
    'Watch how to plan farm zones, plant a tree and shelter crops from wind.',
    'See what mulch does, how bare ground recovers and where to rotate crops.',
    'Try crop planning, fieldwork and sales in the Green Horizon market garden example.',
    'Plan lettuce for a weekly buyer and link a practice harvest in Green Horizon.',
    'See the Green Horizon production schedule with crops and dates by bed.',
  ] },
  { when: '27 November 2026', sha: 'cf4ecc938', changes: [
    'Watch roof rain fill a tank and a buried bottle water the roots in the manual.',
    'Watch soil settle in a jar and see where a garden wall casts shade in winter and summer.',
  ] },
  { when: '27 November 2026', sha: '5b8ce6c03', changes: [
    'Resize a correction pin to edit one area of your AI map and keep the rest as drawn.',
  ] },
  { when: '27 November 2026', sha: '9be7b761b', changes: [
    'Pin a correction to a saved AI map and choose which notes to send with one new render.',
    'See what moved, changed, was added or was removed since a saved map was rendered.',
    'Record a dated Field Journal observation for a saved design phase and mapped feature.',
  ] },
  { when: '26 November 2026', sha: 'b4119568e', changes: [
    'Compare a saved AI map with the original plan, even after editing the farm.',
    'Hatched maps have clearer crop codes and paler fields for black-and-white printing.',
  ] },
  { when: '26 November 2026', sha: 'e18386060', changes: [
    'Follow water from a tank to the roots in the drip irrigation film in five languages.',
  ] },
  { when: '26 November 2026', sha: '7ddb59a90', changes: [
    'Compare finishes on the same example garden before choosing a map style.',
    'Try Ink & wash or Hatched field plan on free exact Planting and Whole Design maps.',
  ] },
  { when: '26 November 2026', sha: 'e331c1303', changes: [
    'Start your current module or open the permaculture manual at the top of Study.',
    'After the slides, work through a farm case and try a field task with each lesson.',
  ] },
  { when: '26 November 2026', sha: '9ddb9146d', changes: [
    'On exact canopy maps, a ring around the centre dot marks trees already on the farm.',
  ] },
  { when: '26 November 2026', sha: '700c04479', changes: [
    'Free Planting and Whole Design maps now offer green or black-and-white canopy circles.',
  ] },
  { when: '26 November 2026', sha: '03000781e', changes: [
    'Search the manual for a topic or a glossary term and open the matching passage.',
    'Jump to a section inside a chapter and keep that section when you switch languages.',
  ] },
  { when: '26 November 2026', sha: 'd671810af', changes: [
    'Try Watercolour, Graphite Pencil or Pen & Ink in your AI map styles.',
    'Pencil and ink maps print in greyscale, including their labels and legends.',
  ] },
  { when: '26 November 2026', sha: '150da7f81', changes: [
    'Open the permaculture manual directly from the top of My studies.',
  ] },
  { when: '26 November 2026', sha: '4790a7579', changes: [
    'Choose gouache, folk print or engraving for a new illustrated map.',
    'While a map is being painted, the progress screen shows the AI engine you selected.',
  ] },
  { when: '26 November 2026', sha: 'f57c8ab27', changes: [
    'Scroll through the permaculture manual to read each chapter and reach the next one.',
    'Links to field films open at the exercise inside the chapter.',
  ] },
  { when: '26 November 2026', sha: '6a3181779', changes: [
    'Download a private garden progress report from linked harvests and field notes.',
  ] },
  { when: '26 November 2026', sha: 'dcf1dfb39', changes: [
    'Link recorded harvests to crop cycles and show them in your progress report.',
  ] },
  { when: '26 November 2026', sha: '79470b57', changes: [
    'Follow each portion of the harvest into the farm record with a new play button.',
    'Check the A-frame, then peg a contour in the same language in Earthworks and Water.',
  ] },
  { when: '26 November 2026', sha: 'f68de314', changes: [
    'Saved AI maps now tell you which print quality to choose to reuse their artwork.',
  ] },
  { when: '25 November 2026', sha: '25086e69', changes: [
    'AI Earthworks maps label swales, beds and basins beside their saved positions.',
  ] },
  { when: '25 November 2026', sha: '46b57cea2', changes: [
    'AI Water maps now label tanks, taps and irrigation lines on the drawing.',
  ] },
  { when: '25 November 2026', sha: 'ad2e67b0f', changes: [
    'Download a crop progress report with planned dates and your journal notes.',
    'View and download weather from six German stations in the crop preview.',
  ] },
  { when: '25 November 2026', sha: '12ff32d9', changes: [
    'On labelled Earthworks maps, each swale callout points halfway along its saved route.',
  ] },
  { when: '25 November 2026', sha: 'b3feb7dd', changes: [
    'New oblique illustrations use a close-up of your traced paving and driveway.',
  ] },
  {
    when: '25 November 2026', sha: 'da911cad',
    changes: ['View and download Berlin-Tempelhof weather readings from the crop preview.'],
  },
  { when: '25 November 2026', sha: '3d16f60', changes: [
    'Trace pipes across planting on the polished Water map.',
    'Oblique views use your saved gates and paving to place the entrance and yard.',
  ] },
  { when: '25 November 2026', sha: 'a52824cc4', changes: [
    'Match narrow vegetable beds to the bed list using the numbers on your Record Plan.',
  ] },
  { when: '25 November 2026', sha: '7400812c', changes: [
    'Satellite Overlay gives banana clumps their own canopy without adding a pit.',
    'Explore the path of the sun and the shade it casts in an interactive 3D view.',
    'See a swale in cross-section and watch the tank gauge in the farm example.',
  ] },
  { when: '24 November 2026', sha: '7dd03b1e1', changes: [
    'AI maps use your site setting and keep separate roofs in the design brief.',
    'Oblique maps use your traced building directions and the positions of tanks and beehives.',
    'AI map guides show which vegetable beds sit under a saved shade tunnel.',
    'The oblique guide includes roads beside your plot when they appear in the site photo.',
  ] },
  { when: '24 November 2026', sha: '31e8916bb', changes: [
    'Earthworks maps show a fuller downhill swale bank and a wider soil ring on banana circles.',
  ] },
  { when: '24 November 2026', sha: '0cad92a78', changes: [
    'See soil rings on basins and the downhill swale bank where the slope is known.',
  ] },
  {
    when: '24 November 2026', sha: 'f967472f5',
    changes: ['The Water map fits its legend and full water budget on a phone.', 'Zoom in on a full-screen map to read its labels and legend.',
      'AI Earthworks maps show swales as a dry channel beside a low bank of soil.'],
  },
  {
    when: '19 November 2026', sha: '5069baeaa',
    changes: ['View and download Canadian station history with estimates and missing readings marked.'],
  },
  { when: '20 November 2026', sha: '750a767ef', changes: [
    'The example farm shows which months have no fresh vegetable from its crop plan.',
    'Pick a crop and drag its sowing month to see which of those empty months it would fill.',
  ], tour: [{ title: 'Fill a hungry month', where: 'Example farm → Sow now, eat then', href: '/example',
    detail: 'Below "Where the shade falls", pick a crop and drag "Sow in". The second row shows when it is sown, goes in the bed and is picked. A green tick marks an empty month that sowing would fill. Choose an empty month at the bottom to see what the planner itself would sow for it.' }] },
  { when: '20 November 2026', sha: '90064872a', changes: [
    'The example farm shows where a wall, hedge or tree row casts shade through the day.',
    'See how many hours of sun each bed behind it gets in December, at the equinox and in June.',
  ], tour: [{ title: 'Watch the shade move', where: 'Example farm → Where the shade falls', href: '/example',
    detail: 'Below "Why not this month?", press Play all three. The shadow swings through 21 December, the equinox and 21 June. The bars show the hours of direct sun for beds at different distances south of the object.' }] },
  {
    when: '20 November 2026', sha: '034b5254f',
    changes: [
      'Rainfall lookups and compatible cached readings use local season names.',
      'Rainfall and roof-water charts show Open-Meteo as the data source.',
      'Atlas and Water show when monthly rainfall is unavailable.',
    ],
  },
  {
    when: '19 November 2026', sha: '088afa397',
    changes: ['Wisconsin tomato previews can estimate first harvest using a historical reference.'],
  },
  {
    when: '18 November 2026', sha: '44df84e53',
    changes: ['Wisconsin previews and exports keep each source warning once per record.'],
  },
  {
    when: '17 November 2026', sha: '58e87154e',
    changes: ['Compare chosen tomato seed-starting references in Wisconsin previews and printouts.'],
  },
  {
    when: '17 November 2026', sha: 'ec3017742',
    changes: ['Cost charts identify unconfirmed purchase quantities and singular bill-line gaps.'],
  },
  {
    when: '16 November 2026', sha: '49bf1a359',
    changes: ['Report cost gaps ask for missing measurements, purchase quantities and quotes.'],
  },
  {
    when: '16 November 2026', sha: '1db007a73',
    changes: ['Entirely unpriced bills explain what to confirm without implying a subtotal.'],
  },
  {
    when: '16 November 2026', sha: '05d08bb12',
    changes: [
      'Mixed existing/planned items stay unpriced until you confirm quantities to buy.',
      'Reports distinguish unknown purchase quantities from missing prices.',
      'Matching catalogue tank groups are counted once across report records.',
    ],
  },
  {
    when: '16 November 2026', sha: 'b8dbdc626',
    changes: [
      'Reports flag conflicting tank and survey storage records for you to check.',
      'Survey reports retain mixed storage answers and show clear roof subtotals.',
    ],
  },
  {
    when: '16 November 2026', sha: 'd48e25166',
    changes: [
      'Older survey watering methods stay visible when you reopen them and in reports.',
      'Field-period reports explain when a field-clear date is not ready.',
    ],
  },
  {
    when: '15 November 2026', sha: '0ee2e63e1',
    changes: ['Reports keep survey water choices separate from mapped water records.'],
  },
  { when: '15 November 2026', sha: '9c1c302c1', changes: [
    'Reports keep roof areas entered in your survey separate from mapped measurements.',
  ] },
  { when: '14 November 2026', sha: '25c2119f8', changes: [
    'Field-period temperature comparisons use plain words in previews and exports.',
  ] },
  { when: '14 November 2026', sha: 'df314b7b6', changes: [
    'Tomato previews can compare historical temperatures across your proposed field period.',
    'Each month keeps its own result and unknowns; your planting window stays separate.',
  ] },
  { when: '14 November 2026', sha: 'f6a3a0224', changes: [
    'Provisional reports show untouched unknown inputs in a compact table.',
    'Printed source evidence flows across pages without changing your plan.',
  ] },
  { when: '14 November 2026', sha: '6291b6d7b', changes: [
    'Saskatchewan cabbage previews offer a nursery range with your endpoint choice.',
    'Nursery dates keep their source conditions in saved plans and reports.',
  ] },
  { when: '14 November 2026', sha: 'ed4a368e5', changes: [
    'Canadian cabbage previews offer a historical transplant-month reference across varieties.',
    'Source months keep their limits beside your results and saved profiles.',
    'Saved crop records stay visible while site conditions are unavailable.',
  ] },
  { when: '13 November 2026', sha: '35e158051', changes: [
    'Tomato previews can compare modelled monthly temperature with a sourced optimum.',
    'Temperature comparisons keep their source limits and never create a planting window.',
    'Date searches keep looking for months you have reviewed.',
  ] },
  { when: '13 November 2026', sha: '2fb067569', changes: [
    'New climate records retain their source period and genuine missing temperatures.',
  ] },
  { when: '13 November 2026', sha: 'c360e54d7', changes: [
    'Kenyan tomato previews offer a sourced nursery interval with your endpoint choice.',
  ] },
  { when: '13 November 2026', sha: '5ef1d0a5f', changes: [
    'Southeast Missouri oats previews offer a historical cover-crop month reference.',
  ] },
  { when: '13 November 2026', sha: '51872cdfe', changes: [
    'Partial crop calendars keep unlisted months unknown instead of excluding them.',
  ] },
  { when: '13 November 2026', sha: '6b9de2c4b', changes: [
    'Printable crop previews now name the selected site or workspace.',
  ] },
  { when: '13 November 2026', sha: 'a3fcfcda2', changes: [
    'Short reports keep rainfall unknown when its source is missing or unsupported.',
  ] },
  { when: '13 November 2026', sha: '41c3ea113', changes: [
    'Great Lakes tomato previews offer an optional sourced seed-starting lead time.',
  ] },
  { when: '13 November 2026', sha: 'd012bf123', changes: [
    'Country notices now distinguish provisional previews from catalogue planning.',
    'Supported counts and dates remain available when other crop details are unknown.',
  ] },
  { when: '13 November 2026', sha: '2c28cfc8a', changes: [
    'Choosing your exact map point clears the preview-only warning.',
    'Map previews wait for your exact location before saving a new place.',
    'Individual DEMO work dates stay labelled as examples in calendar downloads.',
    'Provisional calendar downloads keep source limits, regions and unknowns.',
    'Choose Worldwide in map search, view an area, then tap your exact farm location.',
    'Map captures wait until the selected farm location has finished loading.',
    'Great Lakes cabbage previews offer an optional sourced nursery lead-time choice.',
  ] },
  { when: '13 November 2026', sha: '7791a6a2b', changes: [
    'Reports show missing terrain estimates as unknown and retain recorded values.',
  ] },
  { when: '13 November 2026', sha: 'a299362b8', changes: [
    'Reports keep missing soil and water records separate from site-risk claims.',
    'Recorded designs stay intact; unsupported works become review steps.',
  ] },
  { when: '13 November 2026', sha: '54beb1e94', changes: [
    'Reports keep slope estimates separate from unassessed runoff and erosion risk.',
    'Missing slope no longer receives a low-risk label.',
  ] },
  { when: '13 November 2026', sha: 'f26680a31', changes: [
    'Changing accounts retires a pending saved-site confirmation.',
    'A retired save no longer writes into the next account or shows success.',
  ] },
  { when: '13 November 2026', sha: '3b47ecdc3', changes: [
    'Report water needs stay unknown when demand and supply evidence is missing.',
    'Irrigation planning uses drawn growing areas, not the whole property.',
  ] },
  { when: '13 November 2026', sha: '2e870fb0c', changes: [
    'Archived crop reports retain accepted source evidence and planned dates.',
    'Source history stays separate from current farming approval.',
  ] },
  { when: '13 November 2026', sha: '8e7dd204b', changes: [
    'Review source limits before saving dated crop cycles from your own estimates.',
    'Keep accepted evidence in saved history and nursery files; estimates stay conditional.',
  ] },
  { when: '13 November 2026', sha: '8c71b0be4', changes: [
    'Save a provisional profile with its source references, choices and unknowns.',
    'Open saved evidence later; saving a profile does not add crops to your plan.',
  ] },
  { when: '13 November 2026', sha: '5290c896b', changes: [
    'Preview Great Lakes cabbage counts using an optional USDA spacing reference.',
    'Choose spacing and survivors yourself; undated evidence and unknowns stay visible.',
  ] },
  { when: '12 November 2026', sha: '79ea6a0e1', changes: [
    'Choose cowpea spacing and surviving plants to preview a conditional plant count.',
    'The preview keeps unknown choices and prints the spacing and area assumptions.',
  ] },
  { when: '12 November 2026', sha: 'a0906e1ec', changes: [
    'Preview crops from your saved measurements, source references and your own conditions.',
    'Kenya method references keep unsupported counts, yields and dates unknown.',
    'Soil and weather readings show their evidence without unsupported scores or risk ratings.',
    'Printed report tables keep their headers with their rows.',
  ] },
  { when: '12 November 2026', sha: 'fa2d646d0', changes: [
    'Explore rain, roof collection, household water use and tank storage on the example farm.',
    'See why the example climate checks hold a crop back in a particular sowing month.',
    'The example includes a rain-on-terrain film and scrolls on your phone.',
  ] },
  { when: '12 November 2026', sha: 'cd408331865da2de20777630d6ff831842db50d0', changes: [
    'Report PDF table headers stay with their rows, including wrapped and continuing tables.',
  ] },
  { when: '12 November 2026', sha: 'c8c00515e97ae810b4e95d4e9c3898d82196a1ac', changes: [
    'Reports keep zero and unknown rainfall distinct; seasonal water adequacy stays unassessed.',
  ] },
  { when: '12 November 2026', sha: '15aeada5782ba781a83d58387fea8194b4572ca4', changes: [
    'Report storage figures no longer imply an uncalculated water deficit is known.',
    'Report climate labels withhold missing evidence; zero harvest has no storage ratio.',
  ] },
  { when: '12 November 2026', sha: '627d114167ff4f5c486ba50130af86b43b6f5ce0', changes: [
    'Soil readings keep their sources without an unsupported health score or diagnosis.',
    'Saving a site keeps unknown rainfall unknown and preserves your existing figures.',
    'Reports withhold unsourced weather values and separate record lows from farm frost.',
  ] },
  { when: '11 November 2026', sha: '1dd03688f9de3985d154b4a04e80e47bb1cd1c3f', changes: [
    'Printed frost warnings follow the frost months you record, not a fixed winter window.',
    'Site data marks unknown weather and wind coverage, with clearer dark-mode text.',
    'A weekly harvest target now says when its crop could be ready too early.',
    'The sowing calendar page uses the crop plan\'s calendar names and can show your farm\'s.',
  ] },
  { when: '12 November 2026', sha: 'ad2cdefcf', changes: [
    'Choose cowpea leaf production and growth habit to see the matching source reference.',
    'Cowpea source ranges stay separate from your density estimates and unknown harvest dates.',
    'Returning to an earlier region requires a fresh preview and source choice.',
    'Choose a sourced Kenya transplant method; unsupported numbers stay unknown.',
    'Month-only source dates keep their unknown publication day visible.',
    'Download a printable crop preview with your inputs, sources and unknowns.',
    'Preview controls keep working overnight. Unconfirmed save warnings stay visible.',
    'Printable previews show when saved measurements were read.',
    'Each evidence section stays together when printing a crop preview.',
  ] },
  { when: '12 November 2026', sha: '8aeba000e8fbbb025a9b157174a47cd2fdd92585', changes: [
    'Preview crop counts and dates from your measured bed and your estimates.',
    'Your saved plan stays unchanged. Edit your inputs, then calculate a fresh preview.',
  ] },
  { when: '10 November 2026', sha: '889438f66e2df0557bc1b07061b09a2e94b7f5a8', changes: [
    'Choose your own sowing calendar if you know your land better than the climate records.',
    'The crop plan lists planned sowings that are outside your sowing months.',
    'The sample farm plan now follows the sowing months for its own hot area.',
  ], tour: [{ title: 'Choose your sowing calendar', where: 'Crop plan → Auto-suggest a plan', href: '/facilitator/crops',
    detail: 'Open Auto-suggest a plan and look for "Sowing calendar for this site". Pick the calendar that fits your land, or leave it on "Let the app decide". If a planned sowing is outside the months of the calendar in use, the plan lists it above the beds. Nothing is moved for you.' }] },
  { when: '10 November 2026', sha: 'c32f6a39a6bf93d71fa674437ecb570716532b65', changes: [
    'Hot, frost-free farms (Lowveld, KZN coast) now get the right sowing season.',
    'Sowing months corrected for hot areas, the Western Cape and peas in frost areas.',
    'The crop plan shows which sowing calendar it uses, and why.',
    'A weekly target warns when a sowing could be ready before the buyer wants it.',
  ], tour: [{ title: 'Check your sowing months', where: 'Menu → Crop plan', href: '/facilitator/crops',
    detail: 'In a hot area with no frost, the plan now sows most vegetables from February to September, not in midsummer. Months also changed for the Western Cape and for peas where there is frost. A plan you made before keeps its old dates. Open Auto-suggest a plan to see which calendar is used and to make a new plan.' }] },
  { when: '10 November 2026', sha: 'd3897bdc169f137f5b93683cd00dbdb73d0d3e12', changes: [
    'Crop names on the plan calendar are easier to read, in light and dark.',
    'Crop bars and "+ crop" are bigger to tap on a phone.',
    'Crop plan pop-ups close with Escape and keep keyboard focus.',
    'Weekly target totals show one decimal, not six.',
  ], tour: [{ title: 'Read and tap your crop calendar', where: 'Menu → Crop plan', href: '/facilitator/crops',
    detail: 'Crop names are dark on their bars, and a one-month crop shows its name beside the bar. On a phone the bars and "+ crop" are taller. A faded bar is still next year’s repeat, not a new plan.' }] },
  { when: '10 November 2026', sha: 'dc48b9c06b6e0cc7e733bc6dd67311d17855b506', changes: [
    'Country details show the next step and planning availability.',
  ] },
  { when: '10 November 2026', sha: 'fd7dc7adfe0af0a3cd817a616a339bd05f579074', changes: [
    'Country and project reviews keep Lima help below the text, without covering it.',
    'Reference-page printing leaves out screen-only spacing and focus outlines.',
  ] },
  { when: '10 November 2026', sha: '29e5516d9195a75f300985015e9dfc4c7c2cf8f4', changes: [
    'Country evidence explains missing dates, overdue reviews and what to check next.',
  ] },
  { when: '10 November 2026', sha: '8a4d1fd26b326d4469ee60d9eaf4c956ed9f4372', changes: [
    'Language-review warnings are easier to read in light and dark themes.',
  ] },
  { when: '9 November 2026', sha: 'ce637c546e9df5c4dc536a49d4ce1234c2467e0c', changes: [
    'Nursery input errors no longer say a transplant batch is absent.',
  ] },
  { when: '7 November 2026', sha: 'a6cca70e3b792e44c9d6456f4276bf97cc809372', changes: [
    'Set exact buyer dates and review proposed picking periods in your own crop plan.',
    'Nursery saves keep a clear warning when a completed write cannot be confirmed.',
    'Find recorded nursery batch labels and counts in journal search and exports.',
  ], tour: [{ title: 'Review buyer dates with your estimates', where: 'Crop plan → Your buyer-demand records', href: '/facilitator/crops',
    detail: 'Open a mapped garden and choose Monthly or Exact UTC dates in your buyer records. Review proposed picking dates with your own growing estimates. Period quantities stay unknown; these dates do not record an observed harvest or promise deliveries.' }] },
  { when: '7 November 2026', sha: '6e49dd25d', changes: [
    'Map advice refreshes after switching tools and keeps new requests visible.',
  ] },
  { when: '7 November 2026', sha: '6ec4a916f', changes: [
    'Compare learning-language drafts and download a worksheet for human review.',
    'Plan review keeps a warning when the saved plan or its source cannot be checked.',
  ], tour: [{ title: 'Review learning-language drafts', where: 'International reference tools → Language draft review → Learning region', href: '/international/locales/learning-region',
    detail: 'Compare English wording and context with inactive drafts in eleven languages. Changed or unavailable source wording stays visible. Download a worksheet for a named language reviewer; this does not approve translations or change your app language.' }] },
  { when: '7 November 2026', sha: 'e668a63bdca7', changes: [
    'Read course sources beside a saved site you choose for learning.',
  ], tour: [{ title: 'Review course origin and site context', where: 'Study → Farming, Design or Farm Finance', href: '/student',
    detail: 'Read the course source notice and optionally choose a saved site. Country and agricultural region remain the grower’s description; local suitability has not been assessed here. This temporary choice does not save country details or select an app language.' }] },
  { when: '7 November 2026', sha: '842192455', changes: [
    'Sector contour labels stay whole near the boundary.',
  ] },
  { when: '7 November 2026', sha: '4c5d1735a', changes: [
    "Choose Editorial Atlas for a lighter AI style and a circular Sector diagram.",
  ], tour: [{ title: 'Check each map’s settings', where: 'Menu → Site design', href: '/design',
    detail: 'Open Glossy and choose a sheet. Adjust its style, background or labels; your choices stay selected when you switch maps and return.' },
  { title: 'Compare with your exact plan', where: 'Site design → Saved maps', href: '/design',
    detail: 'Open the saved exact plan beside its AI illustration. Check bed corners, buildings and plants before using the illustration.' }] },
  { when: '7 November 2026', sha: 'e6be6b59927b', changes: [
    'Estimate seed-pack costs in your nursery and field worksheets.',
    'Download checked planned work dates together in one calendar file.',
    'Export field seed estimates by planned cycle.',
    'Keep elevation benchmarks and energy references with your site survey.',
    'Find a DWD station reference and choose temperature display units.',
  ], tour: [
    { title: 'Estimate seed-pack costs', where: 'Crop planner → Nursery or field seed sourcing', href: '/facilitator/crops',
      detail: 'Choose a currency and enter your pack prices beside checked supply groups. Prices are temporary and clear when you change currency. Missing costs stay unknown; an incomplete subtotal does not cover the whole farm. Displayed costs are rounded, and this estimate records no purchase or expense.' },
    { title: 'Download planned work dates together', where: 'Task Planner → Dated work from your estimates', href: '/cropplan',
      detail: 'Check saved cycles and designs, then download all represented planned dates in one calendar file. Held sources need review first. Checklist items marked done stay in the calendar. DEMO files are labelled separately; a calendar records no observed work, harvest or free-bed confirmation.' },
    { title: 'Export field seed estimates by cycle', where: 'Crop planner → Field seed sourcing → CSV worksheet', href: '/facilitator/crops',
      detail: 'Review the represented cycles and their supply-group relationships in the field CSV. Entered gross seed counts remain your estimates. Unknown counts and held membership stay visible, and repeated group totals do not create additional seed demand.' },
    { title: 'Review site survey references', where: 'Map → Site survey → Land & Location or Resources & Inputs', href: '/farmer',
      detail: 'Keep separately sourced elevation benchmarks beside the terrain reference. Read the coordinate disclosure and solar assumptions before requesting a reference, or enter wind evidence with its height, source and period. Reference values do not confirm actual energy output.' },
    { title: 'Review a station forecast', where: 'International reference tools → DWD station reference', href: '/international',
      detail: 'Search the catalogue or enter a station ID, then separately request its forecast. Choose K, C or F for display while the source Kelvin value stays visible. A station reference does not attach weather to your farm, change planting dates or approve local crop advice.' },
  ] },
  { when: '7 November 2026', sha: '4f0f0f2eaa73', changes: [
    'Estimate seed-pack costs in your checked planning worksheets.',
    'Download checked planned work dates together in one calendar file.',
  ], tour: [
    { title: 'Estimate seed-pack costs', where: 'Crop planner → Nursery or field seed sourcing', href: '/facilitator/crops',
      detail: 'Choose a currency and enter your pack prices beside checked supply groups. Prices are temporary and clear when you change currency. Missing costs stay unknown; an incomplete subtotal does not cover the whole farm. Displayed costs are rounded, and this estimate records no purchase or expense.' },
    { title: 'Download planned work dates together', where: 'Task Planner → Dated work from your estimates', href: '/cropplan',
      detail: 'Check saved cycles and designs, then download all represented planned dates in one calendar file. Held sources need review first. Checklist items marked done stay in the calendar. DEMO files are labelled separately; a calendar records no observed work, harvest or free-bed confirmation.' },
  ] },
  { when: '6 November 2026', sha: '22a77b4cc395', changes: [
    'Quick sale names rand and links to invoices in another currency.',
  ], tour: [{ title: 'Choose the right sale entry', where: 'My Records → Sold → Quick sale entry', href: '/records?tab=sold',
    detail: 'Quick sale records South African rand (ZAR). For another supported currency, open the separate sale-invoice form and choose its currency and payment status. Enter the sale there; the quick-sale draft is not transferred.' }] },
  { when: '6 November 2026', sha: 'a99d51f2de8b', changes: [
    'See when monthly temperatures are incomplete or need another check.',
  ], tour: [{ title: 'Check monthly temperature coverage', where: 'Map → Site details → Overview or Climate', href: '/farmer',
    detail: 'Check whether all monthly mean temperatures were supplied. Missing or unrecorded coverage holds the monthly calendar and planner climate interpretation; reload online to try again. Your saved maps, records and original estimates remain available. Complete model inputs do not confirm local crop suitability.' }] },
  { when: '6 November 2026', sha: '103543678c55', changes: [
    'Choose app help separately from advice about a saved site.',
    'Review your LimaBar question before sending it.',
  ], tour: [{ title: 'Choose the scope of your question', where: 'Ask Lima → Help with', href: '/farmer?panel=Ask',
    detail: 'Choose Using the app for general help without attaching saved-site or record context. Advice about your own site needs supported country details saved to your signed-in account. Replies and attachments retire when their context changes. Manual maps and records remain available.' }] },
  { when: '6 November 2026', sha: '82d75912c5b8', changes: [
    'Plan seed sourcing for field cycles without nursery raising.',
  ], tour: [{ title: 'Review field seed requirements', where: 'Crop planner → Saved planned nursery batches → Field seed sourcing', href: '/facilitator/crops',
    detail: 'Open the separate field worksheet for accepted cycles without a nursery phase. Declare botanical seeds, confirm your gross whole-seed requirement, group cycles that can share a supply, and enter your allocation and pack size. Blank counts stay unknown. This temporary worksheet does not record stock, place orders or save the plan.' }] },
  { when: '6 November 2026', sha: '74ab71b9b', changes: [
    'Show crop names and your labels in seed worksheets.',
  ], tour: [{ title: 'Identify planned seed supply groups', where: 'Crop planner → Saved planned nursery batches → Seed sourcing review', href: '/facilitator/crops',
    detail: 'Add your own supply-group label and review crop names from the saved nursery batches you selected. The CSV worksheet includes your entered labels. Missing identification stays visible, and crop names do not confirm interchangeable varieties, seed lots or observed stock.' }] },
  { when: '6 November 2026', sha: '38c04e5126a3', changes: [
    'Review seed allocations and planned pack counts.',
  ], tour: [{ title: 'Review planned seed sourcing', where: 'Crop planner → Nursery requirements → Seed sourcing', href: '/facilitator/crops',
    detail: 'Open the nursery review for saved planned batches, add the batches that can share a seed supply, and enter your allocation and seeds per pack. Review the planned requirements before downloading the CSV. Blank counts stay unknown; these inputs do not record seed stock, place an order or cover all farm seed demand.' }] },
  { when: '6 November 2026', sha: '42b62cc5ce37', changes: [
    "Check an NWS reference for a saved US point.",
  ], tour: [{ title: "Send a coarsened point for a weather reference", where: "Crop planner → Site country and region → NWS reference for this saved point", href: '/facilitator/crops',
    detail: "For a site saved with a US country description, explicitly send its coordinates rounded to four decimal places to NWS. The Washington demo stays separate. These reference values do not change crop advice or planning dates. Changing the site or account withdraws the display; a request already sent upstream may continue." }] },
  { when: '6 November 2026', sha: '2da11ba98', changes: [
    'Open evidence tools for your saved country.',
  ], tour: [{ title: 'Review your saved country’s evidence', where: 'Crop planner → Site country and region → Review country evidence', href: '/facilitator/crops',
    detail: 'Use the country you saved for this site to open its existing evidence dossier. Countries without a dossier show general reference tools. Opening the link does not save country details, approve an agricultural region or enable local crop advice.' }] },
  { when: '6 November 2026', sha: '965e29f0b', changes: [
    'Keep saved request details with your plan and exports.',
  ], tour: [{ title: 'Check saved request details', where: 'Crop planner → Nursery requirements for saved planned batches', href: '/facilitator/crops',
    detail: 'Compare a saved batch’s purpose, original entered weight and request dates in nursery, task and report views. Repeated weights describe the whole request and must not be added together. Another site’s records remain held; these details do not confirm current field geometry or an observed harvest.' }] },
  { when: '6 November 2026', sha: 'b57a0b778547', changes: [
    'Compare harvest-weight wording drafts in seven languages.',
  ], tour: [{ title: 'Review seven harvest-weight draft languages', where: 'International reference tools → Language draft review → Harvest weight entry', href: '/international/locales/mass-entry',
    detail: 'Compare current English with French, Spanish, Brazilian Portuguese, Swahili, Hindi, Bengali and Indonesian drafts. These are unreviewed comparisons, not approved translations or a change to your app language.' }] },
  { when: '6 November 2026', sha: '8c4c2744d76e', changes: [
    "Compare harvest-weight wording drafts in four languages.",
  ], tour: [{ title: "Review harvest weight drafts", where: "International reference tools → Language draft review → Harvest weight entry", href: '/international/locales/mass-entry',
    detail: "Compare the current English for weight entry and saved requests with French, Spanish, Brazilian Portuguese and Swahili drafts. Changed or missing source wording stays visible. This review does not approve translations or change your app language." }] },
  { when: '6 November 2026', sha: 'e66f8e3de2ab', changes: [
    'Enter household or trial harvest requests in kilograms or pounds.',
  ], tour: [{ title: 'Choose harvest weight units', where: 'Production plan → Automatic plan from your estimates → Household food or trial growing', href: '/facilitator/crops',
    detail: 'Choose kg or lb for viewing. Changing the view keeps your original entry; typing a new weight changes the request and requires review. Saved crop records and nursery batches show the original entry separately from the planned kilogram quantity.' }] },
  { when: '6 November 2026', sha: '4bf1cace547c', changes: [
    'Plan household food or trial growing from your own harvest target, without a buyer order.',
  ], tour: [{ title: 'Plan food or a growing trial', where: 'Production plan → Automatic plan from your estimates', href: '/facilitator/crops',
    detail: 'Choose household food or trial growing, enter your gross harvest weight and dates, and use your saved growing estimates and measured spaces. Saved crop records and nursery batches keep the original request. These are planning estimates, not observed harvests or local crop advice.' }] },
  { when: '6 November 2026', sha: '74365784b126', changes: [
    'Review conflicting shape versions on your map.',
  ], tour: [{ title: 'Review map shape versions', where: 'Map → Shapes needing your decision', href: '/farmer',
    detail: 'Open the list of shapes needing a decision. Review each preserved version before choosing which to keep, or keep both when offered. Download a backup when the map offers one; older app versions still need care.' }] },
  { when: '6 November 2026', sha: '9da2177c6e55', changes: [
    'Your crop-plan handoff waits for this tab’s earlier editing access to finish.',
  ], tour: [{ title: 'Check your crop plan after signing in', where: 'Sign in → Crop planner', href: '/facilitator/crops',
    detail: 'Open your crop plan after signing in. This tab releases its previous editing access before checking the saved account records. Another tab that is still editing keeps its protection; unavailable or conflicting records still require review.' }] },
  { when: '6 November 2026', sha: 'f98125ce1', changes: [
    "Maps have finer boundaries with round posts and clearer Earthworks labels.",
    "Terrain maps show elevation, slope percentage and degrees from local terrain data.",
  ] },
  { when: '5 November 2026', sha: 'a768564db55c', changes: [
    'Keep your DEMO crop plan when opening the Task Planner.',
  ] },
  { when: '5 November 2026', sha: '287d05f2790e', changes: [
    'A warning about unsaved edits clears once the crop plan is saved.',
  ] },
  { when: '5 November 2026', sha: 'e3cb6c2ded43', changes: [
    'Printed language reviews keep each comparison together when it fits on a page.',
  ] },
  { when: '5 November 2026', sha: '5e87ef55b9', changes: [
    'Compare nursery wording drafts in seven languages',
  ], tour: [{ title: 'Compare nursery wording drafts', where: 'International reference tools → Language draft review → Nursery field planting', href: '/international/locales/nursery-field-planting',
    detail: 'Compare the nursery English with seven language drafts and see when their source needs another check. This review worksheet does not approve translations or change your app language.' }] },
  { when: '5 November 2026', sha: 'd645d42a29', changes: [
    "Find Indonesia’s official BMKG sources",
  ], tour: [{ title: "Find Indonesia’s official BMKG sources", where: "Country evidence → Research priorities → Indonesia", href: '/international',
    detail: "Open the official forecast documentation, open-data description and terms from Indonesia’s research-queue card. Source links do not enable a forecast feed or local crop advice." }] },
  // Already-published main changes follow this release's announced nursery changes so their existing guide stays reachable.
  { when: '5 November 2026', sha: 'ec2ed5d90ab3', changes: [
    'Language review pages keep help below the worksheet so it cannot cover the drafts.',
  ] },
  { when: '5 November 2026', sha: '53ca0a8d13ed', changes: [
    'Saving rechecks this tab’s editing access.',
  ] },
  { when: '5 November 2026', sha: '6c7c33401', changes: [
    "Sector maps show clearer wind and rain symbols, with slope and contours kept visible.",
  ] },
  { when: '5 November 2026', sha: '2589a52bf', changes: [
    "Sector illustrations have bolder arrows, larger sun symbols and a clearer map key.",
  ] },
  { when: '5 November 2026', sha: '9992ec39de', changes: [
    'Record a nursery planting in its field bed',
  ], tour: [{ title: 'Record a nursery planting in its field bed', where: 'Crop planner → Saved planned nursery batches → Record field planting', href: '/facilitator/crops',
    detail: 'Record the day and number of plants you put into the assigned bed for a checked nursery planting. Keep the observed journal record separate from the planned date, nursery stock and survival.' }] },
  { when: '5 November 2026', sha: '88f122ee7c', changes: [
    'Find official INMET weather-alert sources',
  ], tour: [{ title: 'Find official INMET weather-alert sources', where: 'Country evidence → Brazil → Official weather-alert links', href: '/international',
    detail: 'Open INMET’s weather-alert website, portal or RSS link. Source links were reviewed; the feed, local alert status and reuse terms have not been verified. These links do not update crop advice.' }] },
  { when: '5 November 2026', sha: '04e90c4601', changes: [
    'Record nursery plant counts in your journal',
  ], tour: [{ title: 'Record nursery plant counts in your journal', where: 'Crop planner → Saved planned nursery batches', href: '/facilitator/crops',
    detail: 'Record how many plants you observed in a saved nursery batch, the stage you assessed and whether you checked the whole batch or a subset. Keep these journal observations separate from planned requirements and stock.' }] },
  { when: '5 November 2026', sha: '45f5bd5481', changes: [
    'Record nursery sowing in your field journal',
  ], tour: [{ title: 'Record nursery sowing in your field journal', where: 'Crop planner → Saved planned nursery batches', href: '/facilitator/crops',
    detail: 'Record the day sowing happened and optional whole trays used for a saved batch. Review the observed entry and its recorded reference labels in your journal and downloads.' }] },
  { when: '5 November 2026', sha: 'd05dd1faf3', changes: [
    'Check an Environment Agency rainfall reference',
  ], tour: [{ title: 'Check an Environment Agency rainfall reference', where: 'Country evidence → United Kingdom → Public rainfall network sample', href: '/international',
    detail: 'Request one public network example with reported rainfall, missing values and source times kept distinct. This reference does not measure your farm or change crop advice.' }] },
  { when: '5 November 2026', sha: 'f7f1a49759', changes: [
    'Find official Kiambu bulletin links',
  ], tour: [{ title: 'Find official Kiambu bulletin links', where: 'Country evidence → Kenya → County bulletin links', href: '/international',
    detail: 'Choose Kiambu to open the inspected official bulletin page or PDF and find other KMD bulletins. Source dates and unknown freshness remain visible; these links do not update crop advice.' }] },
  { when: '5 November 2026', sha: '2c50bc6c49', changes: [
    'Keep references for saved nursery batches',
  ], tour: [{ title: 'Keep references for saved nursery batches', where: 'Crop plan → Saved planned nursery batches', href: '/facilitator/crops',
    detail: 'Add your own variety, seed-lot and raising-batch references to individual saved planned batches, then review nursery requirements or download worksheets. These labels do not record observed sowing or live stock.' }] },
  { when: '5 November 2026', sha: '634a0fe4b5', changes: [
    'Check a public US forecast reference',
  ], tour: [{ title: 'Check a public US forecast reference', where: 'Country evidence → United States → Washington forecast', href: '/international',
    detail: 'Request the public Washington demonstration forecast from the National Weather Service. Source times, Celsius values and unknowns stay visible; this does not change crop dates or approve local advice.' }] },
  { when: '5 November 2026', sha: 'bbb0848674', changes: [
    'Plan separate availability windows for each growing space',
  ], tour: [{ title: 'Plan separate availability windows for each growing space', where: 'Crop plan → Automatic plan from your estimates → Your available growing space', href: '/facilitator/crops',
    detail: 'Add and confirm separate date intervals for a saved bed or field plot. The planner keeps gaps unavailable and each crop cycle inside one interval; existing occupations remain checked.' }] },
  { when: '5 November 2026', sha: 'ad32a7529', changes: [
    "Sector illustrations now show bolder terrain contours and matching key lines.",
  ] },
  { when: '5 November 2026', sha: '2fbfe97b5', changes: [
    "Sector illustrations keep richer colour, with larger labels and clearer contours.",
  ] },
  { when: '5 November 2026', sha: 'a5300d2f7', changes: [
    'Important updates include a short animation you can pause and replay.',
  ], tour: [{ title: 'Manage assistant access', where: 'Settings → Assistant connections',
    href: '/connect/imbewu', preview: 'assistant-access',
    detail: 'Review connected assistants, selected sites and imported originals.' },
  { title: 'Check your saved map', where: 'Site design', href: '/design',
    detail: 'Review the same site before applying assistant edits or comparing a historical photograph.' }] },
  { when: '5 November 2026', sha: '06315a74a', changes: [
    'Record elevation benchmarks separately from the terrain model in your site survey.',
    'Fetch a solar reference and record wind evidence with its height and source.',
  ], tour: [{ title: 'Review site elevation', where: 'Your site → Site survey → Land & Location', href: '/farmer',
    detail: 'Open your site survey to check the terrain reference and add a separately sourced elevation benchmark.' },
  { title: 'Review energy evidence', where: 'Your site → Site survey → Resources & Inputs', href: '/farmer',
    detail: 'Review the reference solar assumptions and record wind height, source and period before saving.' }] },
  { when: '4 November 2026', sha: 'a412b28b7e', changes: [
    'Review saved invoice amounts by currency',
  ], tour: [{ title: 'Review saved invoice amounts by currency', where: 'Invoice → Saved → Summary currency', href: '/invoice',
    detail: 'Choose one currency to review issued, recorded paid and unpaid invoice amounts on this device. These are invoice records, not verified bank receipts, complete income or profit.' }] },
  { when: '4 November 2026', sha: '57218cb6b1', changes: [
    'Choose a recorded invoice price',
  ], tour: [{ title: 'Choose a recorded invoice price', where: 'Invoice → Choose a recorded invoice price', href: '/invoice',
    detail: 'Choose a saved invoice price in the same currency, then confirm it for this sale. Only the line price changes; save the invoice when ready.' }] },
  { when: '4 November 2026', sha: '164e43d010', changes: [
    'Choose the currency for each new invoice.',
  ], tour: [{ title: 'Keep invoice currencies clear', where: 'Invoice → Currency for this invoice', href: '/invoice',
    detail: 'Choose the currency agreed with the buyer. Saved invoices keep their currency; amounts are not converted, and other currencies stay separate from rand totals.' }] },
  { when: '4 November 2026', sha: 'db51792ec', changes: [
    'Record your own field observations from planned tasks.',
  ], tour: [{ title: 'Record a field observation', where: 'Task Planner → Dated work → Record what happened', href: '/cropplan',
    detail: 'Choose the day you observed something, write a note and confirm it. The journal keeps the planned reference separately; checklist, harvest, stock and sales records are unchanged.' }] },
  { when: '4 November 2026', sha: 'b908db69f', changes: [
    'Import field outlines from Google Earth.',
  ], tour: [{ title: 'Review imported field outlines', where: 'Design Studio → Planting → Import field outlines', href: '/design',
    detail: 'Choose a local KML file, review and select distinct outlines, then add them as new fields. Configure beds or open ground afterwards; map-reference locations are not surveyed boundaries.' }] },
  { when: '4 November 2026', sha: 'b0ceadb26', changes: [
    'Export saved field layouts for Google Earth.',
  ], tour: [{ title: 'Export saved fields', where: 'Design Studio → Planting → Field blocks', href: '/design',
    detail: 'Choose one field or all fields, then download the saved boundaries, beds and path lines as KML. Labels are optional; map-reference locations are not surveyed boundaries.' }] },
  { when: '4 November 2026', sha: 'afb197985', changes: [
    'Enter your crop estimates in metric or imperial units.',
    'Check saved bed measurements before reviewing capacity.',
    'Reload changed estimates before saving over newer values.',
    "New grower accounts can save personal designs without joining an organisation.",
  ], tour: [{ title: 'Choose units for your own estimates', where: 'Production plan → Automatic plan from your estimates', href: '/facilitator/crops',
    detail: 'Choose m² and kg or ft² and lb for your own density and harvest-weight estimates. Check the saved measurements, then review counts and dates; these are planned estimates, not verified local growing advice.' }] },
  { when: '4 November 2026', sha: '3eec3c0f0', changes: [
    'Print planned nursery batch cards with dates and separate seedling counts.',
  ], tour: [{ title: 'Print planned batch cards', where: 'Production plan → Automatic plan from your estimates', href: '/facilitator/crops',
    detail: 'Use the reviewed nursery proposal to print batch cards. Counts and dates remain planned; handwritten sowing and seed-lot notes are not saved by the app.' }] },
  { when: '4 November 2026', sha: '0831af329', changes: [
    'Download a printable nursery preparation sheet from your own crop proposal.',
  ], tour: [{ title: 'Print nursery preparation', where: 'Production plan → Automatic plan from your estimates', href: '/facilitator/crops',
    detail: 'Review the current nursery inputs, then download the preparation PDF. It keeps planned counts, incomplete requirements and unknown totals separate from observed sowing or stock.' }] },
  { when: '4 November 2026', sha: '0831af329', changes: [
    'Review your own nursery space in square metres or square feet.',
    'Prepare grouped seedling and seed counts from your proposed crop plan.',
  ], tour: [{ title: 'Review nursery preparation', where: 'Production plan → Automatic plan from your estimates', href: '/facilitator/crops',
    detail: 'Check dated nursery resources, review represented transplant batches and download a preparation worksheet. Counts are planned estimates; unknown requirements stay unknown.' }] },
  { when: '4 November 2026', sha: 'ff23dc4d1', changes: [
    'See when local design advice needs your saved site and current country details.',
    'Distinguish advice about the original South African sample from your own drawing.',
  ], tour: [{ title: 'Check the design advice basis', where: 'Design Studio → Lima', href: '/design',
    detail: 'Open your saved design. Local tips use the existing South African references only when the current saved-site context supports them. Country confirmation does not approve local farming advice; your drawing stays available when advice is held.' },
  { title: 'Review the original sample', where: 'Tour → Plan the growing season', href: '/tour',
    detail: 'Open the growing-season stop and choose All tools to see the sample advice control. It names the original sample layout; a request does not analyse your sample edits.' }] },
  { when: '4 November 2026', sha: 'ff23dc4d1', changes: [
    'See a welcome for small growers, market gardens and community projects.',
  ], tour: [{ title: 'Start with your growing space', where: 'Home → Map and Production plan', href: '/home',
    detail: 'Use your measured growing space and your own estimates. Regional reference coverage varies; choosing a country does not approve local crop advice.' }] },
  { when: '4 November 2026', sha: 'd8b983c7f', changes: [
    'See where your own dated crop plan can review nursery requirements.',
  ], tour: [{ title: 'Review nursery requirements', where: 'Production plan → Automatic plan from your estimates', href: '/facilitator/crops',
    detail: 'For a saved measured growing space, review proposed batches from your own dates and inputs. Equipment entries alone do not establish dated availability or local crop approval.' }] },
  { when: '4 November 2026', sha: '1427bc824', changes: [
    'Keep editing nursery equipment and buyer targets after a confirmed save.',
  ], tour: [{ title: 'Continue nursery editing', where: 'Production plan → Nursery planner', href: '/facilitator/crops',
    detail: 'After a confirmed equipment save, continue entering your next container. Unknown sizes and stock stay unknown.' },
  { title: 'Continue buyer-target editing', where: 'Production plan → Harvest targets', href: '/facilitator/crops',
    detail: 'After a confirmed target save, continue entering your next buyer target. Targets remain planned demand, not recorded sales or harvest.' }] },
  { when: '4 November 2026', sha: '575c24a11', changes: [
    'Keep the nursery and harvest unit controls available after the same plan is saved again.',
    'See when you can reload saved settings or need to reopen the crop plan.',
  ] },
  { when: '4 November 2026', sha: '0475b9af8', changes: [
    "Sector maps use a quieter background and clearer sun, wind and fire marks.",
  ] },
  { when: '4 November 2026', sha: '1b083437b', changes: [
    "Exact and illustrated Water maps now show the same water budget.",
  ] },
  { when: '4 November 2026', sha: '8f4314fb7', changes: [
    "Zone maps trim blurry aerial edges when the photo covers the site.",
  ] },
  { when: '4 November 2026', sha: 'e5a41e808', changes: [
    "Existing Site labels and legend now use matching symbols.",
  ] },
  { when: '4 November 2026', sha: 'be34f3601', changes: [
    'Choose which saved sites an assistant can use, and disconnect it in Settings.',
    'Keep original site photos and PDFs with their source and import history.',
    'Review historical photo registration drafts without moving saved map features.',
  ], tour: [{ title: 'Manage assistant access', where: 'Settings → Assistant connections',
    href: '/connect/imbewu',
    detail: 'Review connected assistants, selected sites and imported originals.' },
  { title: 'Check your saved map', where: 'Site design', href: '/design',
    detail: 'Review the same site before applying assistant edits or comparing a historical photograph.' }] },
  { when: '3 November 2026', sha: '22f1408d5', changes: [
    'Enter weekly harvest targets and your produce-pack weights in kilograms or pounds.',
    'Keep buyer entries when a save cannot be confirmed.',
  ], tour: [{ title: 'Choose harvest weight units', where: 'Production plan → Harvest targets', href: '/facilitator/crops',
    detail: 'Choose kilograms or pounds, enter your harvest target or your own pack weight, then save. Unknown pack weights stay missing; target totals are planning estimates.' }] },
  { when: '3 November 2026', sha: 'e9d2ee956', changes: [
    'Enter nursery tray dimensions in centimetres or inches.',
    'Enter usable nursery surface in square metres or square feet.',
    'Keep nursery entries until their save is confirmed.',
  ], tour: [{ title: 'Choose nursery units', where: 'Production plan → Nursery planner', href: '/facilitator/crops',
    detail: 'Choose your units, enter tray sizes and usable growing surface, then save. Unknown equipment values stay blank; zero stock stays zero.' }] },
  { when: '3 November 2026', sha: 'af9ff00cb', changes: [
    'Enter field-block bed and path dimensions in metres or feet.',
    'Keep saved measurements unchanged when switching the displayed unit.',
  ], tour: [{ title: 'Choose field-block units', where: 'Site design → Planting → Field blocks', href: '/design',
    detail: 'Select a field, choose metres or feet, enter your dimensions and review the beds before saving. Open fields keep their polygon area without generating beds.' }] },
  { when: '3 November 2026', sha: '6e184d251', changes: [
    'Keep newer crop plans safe when an older app session saves its copy.',
    'Review retained copies before continuing with your current crop plan.',
    'Retry interrupted guest crop transfers without replacing saved account work.',
  ], tour: [{ title: 'Review crop-plan storage', where: 'Production plan → Crop-plan storage', href: '/facilitator/crops',
    detail: 'Check the storage notice. If an older session changed its copy, download both copies and review them before choosing to keep your current plan.' }] },
  { when: '3 November 2026', sha: '0ab6f9ea2', changes: [
    'Save a reviewed plan from your own growing estimates.',
    'Check unresolved crop records before using a finance forecast.',
    'Keep saved growing estimates and nursery settings when signing in.',
  ], tour: [{ title: 'Save your reviewed plan', where: 'Production plan → Automatic plan from your estimates', href: '/facilitator/crops',
    detail: 'Review a complete proposal, save all its planned cycles, then open dated work.' }] },
  { when: '3 November 2026', sha: 'b3bf0f48f', changes: [
    'Follow saved grower cycles on their exact planned dates.',
    'Check current designs before ticking work or exporting dates.',
    'Keep own crop estimates separate from catalogue print advice.',
  ], tour: [{ title: 'Review your dated work', where: 'Task Planner → Dated work from your estimates', href: '/cropplan',
    detail: 'Open Task Planner to check work dates from your saved growing estimates.' }] },
  { when: '3 November 2026', sha: '34d527564', changes: [
    'Review automatic crop plans from your own growing estimates and saved buyer targets.',
    'Check dated nursery tray and surface needs before downloading your review.',
  ], tour: [{ title: 'Review a crop plan from your estimates', where: 'Crop planner → Automatic plan from your estimates', href: '/facilitator/crops',
    detail: 'Check your saved design, confirm availability and match buyer targets to your growing estimates. Review the proposed cycles and nursery needs; your saved sowings remain unchanged.' }] },
  { when: '3 November 2026', sha: '58a25f4bc', changes: [
    'Confirm a mapped site’s country before using its crop-planning guidance.',
    'Keep your sowing records and nursery equipment while local planning is unavailable.',
  ], tour: [{ title: 'Confirm your site country', where: 'Crop planner → Site country and region', href: '/facilitator/crops',
    detail: 'Open your mapped site and confirm its country details. Country confirmation does not approve farming advice for a new region.' },
  { title: 'Review an unmapped reference', where: 'Crop planner → Planning without a mapped site', href: '/facilitator/crops',
    detail: 'For a virtual bed or local design, explicitly choose or remove the South African reference basis. The choice stays with that workspace.' }] },
  { when: '3 November 2026', sha: '80eb2f0b5', changes: [
    "Open Terrain & Sections for the two cuts and extra contour detail.",
  ] },
  { when: '3 November 2026', sha: '3d0f89c1e', changes: [
    "Terrain profiles show sampled elevation and classroom positions at the plan scale.",
    "Sector illustrations have lighter arrows, clearer contours and a shorter map key.",
  ] },
  { when: '3 November 2026', sha: 'fe520c58e', changes: [
    "Structures maps show recorded shade cloth over the illustrated beds.",
  ], tour: [{title: 'Review the shade cover', where: 'Site design → Glossy', href: '/design',
    detail: 'Open Structures, then reassemble the saved AI artwork to show its shade cover.'},
  {title: 'Compare with your exact plan', where: 'Site design → Saved maps', href: '/design',
    detail: 'Open the saved exact plan beside its AI illustration. Check bed corners, buildings and plants before using the illustration.'}] },
  { when: '3 November 2026', sha: '7acc4a319', changes: [
    "Sector maps use regional overview contours, with an optional A–B terrain profile.",
  ] },
  { when: '3 November 2026', sha: '0e9fd5a26', changes: [
    "Choose area names or a numbered key on the historical Existing Site map.",
  ] },
  { when: '3 November 2026', sha: 'a337ff345', changes: [
    "Ubhejane Site and Sector maps can show the before-works archive photograph.",
    "AI maps start with available aerial imagery; you can still choose plain paper.",
  ] },
  { when: '3 November 2026', sha: '74c7bf21b', changes: [
    'AI Site and Sector maps keep their painted detail, with fewer photo strips.',
    'Phasing keeps painted artwork; the app adds its schedule, pins and scale.',
  ], tour: [{ title: 'Review the AI map finish', where: 'Site design → Glossy', href: '/design',
    detail: 'AI maps start with available aerial imagery; you can still choose plain paper.' },
  { title: 'Compare with your exact plan', where: 'Site design → Saved maps', href: '/design',
    detail: 'Open the saved exact plan beside its AI illustration. Check bed corners, buildings and plants before using the illustration.' }] },
  { when: '2 November 2026', sha: '12b0acba4', changes: [
    'Save your own growing estimates and review capacity and dates for measured beds.',
  ], tour: [{ title: 'Review your growing estimates', where: 'Crop planner → Your growing estimates', href: '/facilitator/crops',
    detail: 'Enter your own assumptions, choose a measured bed and review the calculation. Blank values stay missing; the result is an estimate, not local farming approval.' }] },
  { when: '2 November 2026', sha: '41def1087', changes: [
    'Explore international reference drafts; local farming advice remains unavailable.',
  ], tour: [{ title: 'Review international references', where: 'International foundation', href: '/international',
    detail: 'Compare country evidence, language drafts and fictional project examples.' }] },
  { when: '1 November 2026', sha: '30554e740', changes: [
    'Plan seedlings, trays and nursery space with your own equipment and estimates.',
  ], tour: [{ title: 'Check nursery space', where: 'Crop planner → Nursery planner', href: '/facilitator/crops',
    detail: 'Add your tray sizes, usable nursery surface and crop estimates. Review overlapping demand and missing information before adding automatic sowings.' }] },
  { when: '1 November 2026', sha: '256c67dd9', changes: [
    'Plan harvest targets in produce packs with your own pack weights and saleable share.',
  ] },
  { when: '1 November 2026', sha: '7fe20b32c', changes: [
    'Set weekly harvest targets and review growing space, dated sowings and gaps.',
  ], tour: [{ title: 'Plan from a harvest target', where: 'Crop planner → Harvest targets', href: '/facilitator/crops',
    detail: 'Choose a crop, weekly weight and harvest months. Review the proposal before adding its dated sowings to your crop plan.' }] },
  { when: '31 October 2026', sha: '310c11089', changes: [
    'Earthworks starts with your available aerial photo; plain paper remains a choice.',
  ] },
  { when: '31 October 2026', sha: 'f296fa8df', changes: [
    'Each map opens with recommended settings and keeps your choices as you switch sheets.',
    'AI map guidance separates earthworks from finished planting.',
  ], tour: [{ title: 'Check each map’s settings', where: 'Menu → Site design', href: '/design',
    detail: 'Open Glossy and choose a sheet. Adjust its style, background or labels; your choices stay selected when you switch maps and return.' }] },
  { when: '31 October 2026', sha: 'e6c097ad3', changes: [
    'Draw named field blocks and fill them with beds using your own dimensions and path widths.',
    'Keep a field open without beds and use both layouts in automatic crop planning.',
  ], tour: [{ title: 'Lay out your fields', where: 'Site design → Planting → Field blocks', href: '/design',
    detail: 'Draw a polygon, choose beds or open field, save the layout and open the automatic crop planner.' }] },
  { when: '31 October 2026', sha: '1a47f8965', changes: [
    'Style choices stay visible; plain-paper Water maps keep white backgrounds.',
  ] },
  { when: '30 October 2026', sha: 'ef82c465b', changes: [
    'Oblique styles stay visible when you switch from an exact map.',
  ] },
  { when: '30 October 2026', sha: 'f03409726', changes: [
    'Choose Oblique in AI viewpoint for an angled illustration of your whole design.',
    'The app gathers your layout, photo and terrain; use the top-down plan for measurements.',
  ], tour: [{ title: 'Try an angled view', where: 'Menu → Site design', href: '/design',
    detail: 'With AI access, open Glossy and choose Oblique under AI viewpoint to generate your design.' },
  { title: 'Keep the measured plan', where: 'Menu → Site design', href: '/design',
    detail: 'Use the top-down Design Map for measurements; compare the angled view with it.' }] },
  { when: '30 October 2026', sha: '51d5c5208', changes: [
    'Glossy AI maps omit duplicate driveway guides; your editable paths stay saved.',
  ] },
  { when: '30 October 2026', sha: 'de4a3636f', changes: [
    'AI maps on plain paper keep real roof detail from satellite imagery.',
  ] },
  { when: '30 October 2026', sha: 'c406ecd66', changes: [
    'AI maps on plain paper keep illustrated ground instead of flat overlays.',
    'Full-screen maps fit your phone, including with larger text.',
  ], tour: [{ title: 'Check the complete map', where: 'Menu → Site design', href: '/design',
    detail: 'Open a saved map full-screen. The whole sheet and legend should fit.' },
  { title: 'Recover your paid artwork', where: 'Saved maps → Open map', href: '/design',
    detail: 'Choose Reassemble artwork at the original print quality. No new AI render is bought.' }] },
  { when: '30 October 2026', sha: 'efdd0cd85', changes: [
    'Reference Blueprint now appears in small print at the bottom of your maps.',
  ] },
  { when: '29 October 2026', sha: 'f05da57a9', changes: [
    'Farm memory search, photos and saved copies now support isiZulu.',
    'Tap a crop or bed on a note to see its journal history.',
    'Choose a smaller printable copy with notes only.',
    'Photo dates are easier to read; scroll through older notes on desktop.',
  ], tour: [{ title: 'Explore your farm memory', where: 'Menu → Field journal', href: '/journal',
    detail: 'Search your notes, compare saved photos and keep a printable copy.' },
  { title: 'Record work from a task', where: 'Menu → Task planner', href: '/cropplan',
    detail: 'Open a draft field note or record an actual harvest from a crop task.' }] },
  { when: '29 October 2026', sha: 'df2bd1a17', changes: [
    'AI maps keep tank tops and more foliage visible across the property line.',
  ] },
  { when: '29 October 2026', sha: '53ed7ab73', changes: [
    'Open a field note from a task, with its crop and bed ready to check.',
    'Find journal notes by crop, bed, date or words you remember.',
    'Compare dated photos and download selected notes for an adviser.',
    'Harvest tasks open the crop and blank quantity field, ready to fill in.',
  ], tour: [{ title: 'Explore your farm memory', where: 'Menu → Field journal', href: '/journal',
    detail: 'Search your notes, compare saved photos and keep a printable copy.' },
  { title: 'Record work from a task', where: 'Menu → Task planner', href: '/cropplan',
    detail: 'Open a draft field note or record an actual harvest from a crop task.' }] },
  { when: '29 October 2026', sha: '3b74a1890', changes: [
    'PDF exports keep each product and its notes together.',
  ] },
  { when: '29 October 2026', sha: '47bdffe30', changes: [
    'Production plans keep unmarked plants and housing as proposed, matching your design.',
  ] },
  { when: '29 October 2026', sha: '1f54713e8', changes: [
    'Choose Site potential or Complete site plan, then the detail you need.',
  ], tour: [{ title: 'Open site reports', where: 'Menu → Reports', href: '/reports',
    detail: 'Review the report purpose, annual production plan and saved maps for your site.' }] },
  { when: '29 October 2026', sha: '50e82eca3', changes: [
    'Report headings stay with their opening text when you export a PDF.',
    'Map legends have thinner borders and clearer scale marks.',
    'New map legends use spare margin space for larger, clearer lettering.',
    'Paper base maps show each building you traced, with separate building names.',
    'Saved maps stay available; create new drawings to see these improvements.',
  ], tour: [{ title: 'Check the new map lettering', where: 'Menu → Site design', href: '/design',
    detail: 'Create a free exact map. Check the larger key and the buildings you traced.',
  }, { title: 'Check the maps in your site report', where: 'Menu → Site reports', href: '/reports',
    detail: 'Review each included map before exporting. Saved older drawings stay available.',
  }] },
  { when: '29 October 2026', sha: 'a484688bd', changes: [
    'AI maps keep continuous artwork, with tree crowns allowed over the boundary.',
    'AI map downloads now remind you to check positions and counts.',
    'Saved AI maps can be reassembled without buying another render.',
  ] },
  { when: '28 October 2026', sha: '9e11f2396', changes: [
    'Saved reports keep their original photos and site water evidence.',
    'Field records now accept today’s date after midnight in South Africa.',
    'Map and crop exports give clearer errors and keyboard controls.',
  ], tour: [{ title: 'Open site reports', where: 'Menu → Reports', href: '/reports',
    detail: 'Review the report purpose, annual production plan and saved maps for your site.' },
    { title: 'Open Design Studio', where: 'Menu → Design Studio', href: '/design',
      detail: 'Open Preview & export, then Record plan for the scaled diagram and its legend.' }] },
  { when: '28 October 2026', sha: '70dfef97f', changes: [
    'Map sheets now use white paper, thin legend borders and clearer plant pictures.',
  ] },
  { when: '28 October 2026', sha: 'a5972fc7d', changes: [
    'Paid AI maps now finish when the image service rounds their size.',
  ] },
  { when: '28 October 2026', sha: 'e7812ef7a', changes: [
    'New AI glossy maps use GPT Image 2.5 Sunburst.',
  ] },
  { when: '27 October 2026', sha: '9d42fedbe', changes: [
    'Turn AI glossy maps on or off in Settings. Saved maps stay available.',
    'The platform owner can enable or suspend AI maps for each organisation.',
    'Approved organisations can give AI map access by role or person.',
  ], tour: [{ title: 'AI glossy map settings', where: 'Settings → AI glossy maps', href: '/account',
    detail: 'Open Settings to control your own AI maps. Platform master accounts can also manage each organisation.' },
    { title: 'Try an AI glossy map', where: 'Design Studio → Glossy', href: '/design',
      detail: 'Open a saved farm, choose a sheet and select AI Polished. Each render is paid.' }] },
  { when: '27 October 2026', sha: '31d0ba80', changes: [
    'Menus, pop-ups and Lima now work fully from a keyboard and keep your place.',
  ] },
  { when: '26 October 2026', sha: 'd38b5ea4b', changes: [
    'All nine map sheets use the same legend box, fonts and spacing.',
    'New drawings keep the legend on the right; your saved maps stay available.',
    'Long map headings wrap inside their legend box.',
  ] },
  { when: '26 October 2026', sha: '16bca466', changes: [
    'Home, Map, Studies and Prices now open offline, even before you have visited them.',
    'Error messages now explain the problem in plain words, not technical text.',
  ] },
  { when: '26 October 2026', sha: 'eab699fb', changes: [
    'Market notes keep their source and date. Selling plans stay separate from recorded sales.',
    'Full report headers keep unsourced soil values unknown.',
    'Survey and reports now show crops, food-forest and animal products through the year.',
    'Choose Site potential or Complete site plan, then the detail you need.',
    'Record plan adds a scaled map with symbols and a legend. Download or save it without AI.',
    'Prepared examples are labelled clearly; unused report settings are hidden.',
  ], tour: [{ title: 'Open site reports', where: 'Menu → Reports', href: '/reports',
    detail: 'Review the report purpose, annual production plan and saved maps for your site.' },
    { title: 'Open Design Studio', where: 'Menu → Design Studio', href: '/design',
      detail: 'Open Preview & export, then Record plan for the scaled diagram and its legend.' }] },
  // The four-language stack reaches main here, so this entry announces it with lines that already
  // carry native drafts in every language (tests/update-notices-localization.test.ts).
  { when: '26 October 2026', sha: '8d84a518', changes: [
    "Tour and practice controls now have draft translations in four languages.",
    'App page titles now have four draft translations.',
    'Account controls and messages now have four draft translations.',
    'Community messages, board and map controls now have four draft translations.',
    'Update notices and recent changes now have four draft translations.',
  ], tour: [{ title: "Explore the practice views", where: "Menu → Practice views", href: '/samples',
    detail: "Open the chooser and Tour. Instructions and controls have unreviewed drafts; the English source is available.",
  }, { title: 'Read recent updates', where: "Menu → What's new", href: '/updates',
    detail: 'The update notice and recent history use your language. Older entries still have English source text while their translations are completed.',
  }] },
  { when: '26 October 2026', sha: '12aee61ba', changes: [
    'Farm reports compare past months, seasons and years using your recorded entries.',
    'Visit, training and programme reports compare recorded delivery across periods.',
    'MEL reports compare dated readings and include agreed donor indicator details.',
    'Donor evidence, missing records and current snapshots stay clear in every PDF.',
  ], tour: [{ title: 'Compare farm periods',
    where: 'My records → Production & finance reports', href: '/records',
    detail: 'Choose a historical date and compare the previous period or last year.',
  }, { title: 'Review donor evidence',
    where: 'Organisation → Reports → MEL evidence', href: '/ngo',
    detail: 'Compare milestone dates and review linked donor definitions and evidence.',
  }] },
  { when: '26 October 2026', sha: '72434e1e', changes: [
    'The menu, field-visit form and crop prices are easy to read in dark mode.',
    'Messages, the exchange form and Records links are clearer, in light and dark.',
    'Lima no longer covers the last buttons of a manual chapter.',
    'A practice message on Contact now says it was kept on this device, not sent.',
    'Report totals now match their charts, and report counts read correctly.',
  ] },
  { when: '26 October 2026', sha: '98c8a22e', changes: [
    'Home shows today\'s date in isiZulu again instead of placeholder words.',
  ] },
  { when: '25 October 2026', sha: 'becd2a958', changes: [
    'Farmers can download production and finance reports from My records.',
    'Mentors and facilitators have reports for visits, training, feedback and follow-up.',
    'MEL reports compare matched responses and show evidence dates and missing data.',
    'Reports share full, brief and ink-saving layouts; funders see published evidence.',
  ], tour: [{ title: 'Open your farm reports',
    where: 'My records → Production & finance reports', href: '/records',
    detail: 'Choose production or finances, set the period and download the matching PDF.',
  }, { title: 'Review visits and training',
    where: 'Mentor → Field report or Training', href: '/mentor',
    detail: 'Review follow-up actions or open the facilitator delivery report in Training.',
  }, { title: 'Review MEL evidence',
    where: 'Organisation → Reports → MEL evidence', href: '/ngo',
    detail: 'Choose a project, assessment and compatible earlier stage to review matched change.',
  }] },
  { when: '25 October 2026', sha: '8d2e1a9a', changes: [
    'Home and Invoice open faster and no longer redraw the day after an update.',
    'On a computer the Lima button sits bottom-right and no longer hides buttons.',
    'The weather card reads in isiZulu (as a draft) and stays clear in dark mode.',
  ], tour: [{ title: 'Check the weather card',
    where: 'Home', href: '/home',
    detail: 'Rain totals, frost and heat warnings now follow dark mode and your language.',
  }] },
  { when: '24 October 2026', sha: '0858cf13', changes: [
    'Exchange crop chips and the Home task board now read in isiZulu as well.',
    'Records, invoices and the farm data panel use one green and plain, readable controls.',
    'Study pages share one header, open sections show an arrow, and Lima no longer hides text.',
    'Staff headers never cut off links; the network, login and pitch pages are tidier.',
    'isiZulu notes stay readable in dark mode, and the map header fits on a tablet.',
  ], tour: [{ title: 'Open the Exchange',
    where: 'Menu → Exchange', href: '/exchange',
    detail: 'Crop badges no longer overlap the Sample label, and chips wrap neatly on a phone.',
  }, { title: 'Open your records',
    where: 'Menu → Records', href: '/records',
    detail: 'The completeness card follows dark mode and the tabs fit without scrolling.',
  }] },
  { when: '23 October 2026', sha: '774a3530', changes: [
    'On a laptop each page has one set of links at the top, and titles are no longer cut off.',
    'Invoices keep amounts on one line, and the Share and Print buttons appear once.',
    'Sample pages, MEL and the Atlas use one button and badge style, with clearer notices.',
    'Study diagrams follow dark mode; Tips and the manual now match the rest of the app.',
  ], tour: [{ title: 'Open an invoice',
    where: 'Records → Invoice', href: '/invoice',
    detail: 'Amounts no longer break across lines and the tab bar stays out of the way on a laptop.',
  }, { title: 'Open the Tips page',
    where: 'Menu → Tips and help', href: '/tips',
    detail: 'Tips sit on the same cards as the rest of the app, with one way to start the tour.',
  }] },
  { when: '23 October 2026', sha: 'ee27178e', changes: [
    'Organisation and funder reports now show coverage, evidence tables and follow-up.',
    'Choose cohorts or recorded months; download a brief, full-colour or ink-saving PDF.',
    'Reports keep missing records separate from zero and show where figures come from.',
  ] },
  { when: '23 October 2026', sha: '0d8445cc', changes: [
    'Sample pages, Teach the Teachers, the tour and Tips now match the rest of the app.',
    'Records, Finances, Contact, Sign in and the Design picker read clearly in dark mode.',
    'Page titles, tabs and Home tiles share one style; mentors get an Assessments tab.',
    'Course diagrams follow dark mode; numbers and dates are tidier on Records and invoices.',
  ], tour: [{ title: 'Open the sample hub',
    where: 'Menu → Samples', href: '/samples',
    detail: 'The header and tabs now run edge to edge and the tour and evidence pack are real buttons.',
  }, { title: 'Open your Records in dark mode',
    where: 'Menu → Records', href: '/records',
    detail: 'Form fields follow the theme and weights in kg line up with one decimal.',
  }] },
  { when: '23 October 2026', sha: '2bddc451', changes: [
    'Green buttons in Study, the refresher course and chat messages stay readable in dark.',
    'Grey text on Records and Finances is darker in dark mode; Network chips are clearer.',
    'Print and source links on the sample plan are bigger to tap; text boxes show focus.',
    'On a laptop, assessment cards sit three to a row and progress bars stop stretching.',
  ], tour: [{ title: 'Open the Study area in dark mode',
    where: 'Menu → Study', href: '/student',
    detail: 'Start studying and the other green buttons now keep dark text on the light green.',
  }, { title: 'Open your Records in dark mode',
    where: 'Menu → Records', href: '/records',
    detail: 'The small grey totals and empty-list notes are easier to read.',
  }] },
  { when: '23 October 2026', sha: 'ed8ed899', changes: [
    'Study pages and course colours follow dark mode; green buttons stay readable in dark.',
    'Bigger tap areas on Home, Sign in, Invoice, Contact and the NGO and funder pages.',
    'Sample pages, the Network map and your site report have clearer small text.',
    'The last emoji icons are proper icons; survey and journal pages fit a laptop.',
  ], tour: [{ title: 'Open the Study area in dark mode',
    where: 'Menu → Study', href: '/student',
    detail: 'Course colours, cards and diagrams now follow dark mode.',
  }, { title: 'Open the Network map',
    where: 'Menu → Network', href: '/network',
    detail: 'Labels and small text on the map and its list are easier to read.',
  }] },
  { when: '22 October 2026', sha: '1fb671ea', changes: [
    'The printable plan fits a phone; screen readers pause between isiZulu and English.',
    'Buttons and titles use plain sentence case; Study arrows are icons; staff charts go dark.',
    'On a laptop, Vision and Example fill the screen and farmer text is never below 12px.',
    'Sign in, Map, Prices and Account have headings; Prices and Calendar share one header.',
  ], tour: [{ title: 'Open Prices',
    where: 'Menu → Prices', href: '/prices',
    detail: 'Prices now has a heading and the same header as Calendar, and ends at its content.',
  }, { title: 'Open the Study area',
    where: 'Menu → Study', href: '/student',
    detail: 'Arrows on the course buttons are proper icons, and the charts follow dark mode.',
  }] },
  { when: '22 October 2026', sha: '7f689e73', changes: [
    'Resume an unfinished site survey after reopening this browser, or discard its draft.',
    'Close and keep draft lets you pause. Your report uses answers you explicitly save.',
  ] },
  { when: '22 October 2026', sha: 'c6fa5f44', changes: [
    "Tour and practice controls now have draft translations in four languages.",
  ], tour: [{ title: "Explore the practice views", where: "Menu → Practice views", href: '/samples',
    detail: "Open the chooser and Tour. Instructions and controls have unreviewed drafts; the English source is available.",
  }] },
  { when: '22 October 2026', sha: '3ba05f10', changes: [
    'App page titles now have four draft translations.',
  ] },
  { when: '22 October 2026', sha: '2b8f58cf', changes: [
    'Photo viewer controls now have four draft translations.',
  ], tour: [{ title: 'Open a saved photograph', where: 'Menu → Account', href: '/account',
    detail: 'If your account has a photograph, open it. The photo viewer controls use your language; the original caption stays as recorded.',
  }] },
  { when: '22 October 2026', sha: '6cb476bc', changes: [
    'Community messages, board and map controls now have four draft translations.',
  ] },
  { when: '22 October 2026', sha: 'a1f931db', changes: [
    'Farmer profile and report controls now have four draft translations.',
  ] },
  { when: '22 October 2026', sha: '40b81b78', changes: [
    'Community profile controls now have four draft translations.',
  ], tour: [{ title: 'Review sharing choices', where: 'Menu → Account', href: '/account',
    detail: 'In Account, review sharing permissions beside their English source. Sharing a community profile is a separate choice when Community is available.',
  }] },
  { when: '22 October 2026', sha: '11de9538', changes: [
    'Account controls and messages now have four draft translations.',
  ] },
  { when: '22 October 2026', sha: '2a86dd29', changes: [
    'Update notices and recent changes now have four draft translations.',
  ], tour: [{ title: 'Read recent updates', where: "Menu → What's new", href: '/updates',
    detail: 'The update notice and recent history use your language. Older entries still have English source text while their translations are completed.',
  }] },
  { when: '21 October 2026', sha: '991ab513', changes: [
    'Offline saving and sending messages now have drafts in all four languages.',
  ] },
  { when: '21 October 2026', sha: '088ca5b3', changes: [
    'Consent choices now show draft translations and the English source in all four languages.',
  ] },
  { when: '21 October 2026', sha: 'e3f18d92', changes: [
    'Full production and yield notes now have four draft translations.',
    'Source calculations and limits stay with each reference.',
  ], tour: [{ title: 'Read production references', where: 'Menu → Site reports', href: '/reports',
    detail: 'In a new report, open the plant buying section. Read the full production notes beside their original figures and source limits. Remaining English research is still marked as unfinished.',
  }] },
  { when: '21 October 2026', sha: '6446f1cb', changes: [
    'First-crop references have full draft explanations in four languages.',
    'The original ages, trial conditions and missing-timing cautions stay with each reference.',
  ], tour: [{ title: 'Read first-crop references', where: 'Menu → Site reports', href: '/reports',
    detail: 'In a new report, open the plant buying section. The first-crop age and its full source explanation use the report language. Other English research notes are still marked as unfinished.',
  }] },
  { when: '21 October 2026', sha: '59a115b1', changes: [
    'Drawing buttons keep clear icons when you change language.',
    'Drawing actions and sector headings have four draft translations and English source text.',
  ], tour: [{ title: 'Check drawing actions', where: 'Menu → Site design', href: '/design',
    detail: 'Check Select, Undo, Snap and Delete, then draw a line. The icons stay the same while action names follow your language. Sector notes keep their source qualifications.',
  }] },
  { when: '21 October 2026', sha: '5b6da923', changes: [
    'Saved crop-plan notes now follow your report language.',
    'Plant buying profiles have four draft translations; English research notes are marked.',
  ], tour: [{ title: 'Read the saved crop plan', where: 'Menu → Site reports', href: '/reports',
    detail: 'In a new report, check the saved crop plan and plant buying advice. Crop names and measured figures stay as recorded. The purchasing section tells you that some research notes still use English.',
  }] },
  { when: '21 October 2026', sha: '84278474', changes: [
    'New reports use full cost tables and price cautions in four draft languages.',
    'Summaries use the same equipment names; prices and measured quantities stay the same.',
  ], tour: [{ title: 'Check the cost table', where: 'Menu → Site reports', href: '/reports',
    detail: 'Read the item, quantity, rate, amount and measurement source in a new report. Unpriced work still has an explicit reason and existing items remain excluded.',
  }, { title: 'Read the five-page summary', where: 'Menu → Site reports', href: '/reports',
    detail: 'Compare the cost lines in the summary with the full report. Standard equipment follows your language; custom names and plant identities remain as recorded.',
  }] },
  { when: '21 October 2026', sha: '1340afff', changes: [
    'New reports have the full planning cautions in four draft languages.',
    'Soil cautions follow the recorded source, including your uploaded lab test.',
  ], tour: [{ title: 'Read the planning cautions', where: 'Menu → Site reports', href: '/reports',
    detail: 'In a new report, the full assurance statement uses the report language. Its soil paragraph follows the recorded source, while the wider planning cautions remain.',
  }, { title: 'Check the soil source', where: 'Menu → Atlas', href: '/atlas',
    detail: 'Open a point in Atlas. The soil source title and caution now have draft wording in four languages; a missing source is still marked unknown.',
  }] },
  { when: '21 October 2026', sha: '013cec52', changes: [
    'New reports have full monitoring and risk tables in four draft languages.',
    'Risk thresholds, ratings, quantities and recorded plant names keep their source meaning.',
  ], tour: [{ title: 'Read monitoring and risks', where: 'Menu → Site reports', href: '/reports',
    detail: 'In a new report, read the full monitoring plan and risk register. Their explanations follow the report language while the site figures, rule thresholds and ratings remain the same.',
  }] },
  { when: '21 October 2026', sha: 'ac308edb', changes: [
    'New reports use draft equipment and route labels in four languages.',
    'Your custom names, plant names and recorded quantities keep their original meaning.',
  ], tour: [{ title: 'Read equipment and routes', where: 'Menu → Site reports', href: '/reports',
    detail: 'In a new report, standard equipment and route names use the report language when their original catalogue identity was recorded. Your custom names and older records keep their original wording.',
  }] },
  { when: '21 October 2026', sha: 'af151ab4', changes: [
    'New report measurement tables have draft labels and source explanations in four languages.',
    'New isiZulu reports include the full cover and measurement table.',
  ], tour: [{ title: 'Read the site measurements', where: 'Menu → Site reports', href: '/reports',
    detail: 'In a new report, read the Site at a Glance table. Recorded measurements keep their values; source explanations and missing-data messages use the report language.',
  }, { title: 'Check the original records', where: 'Menu → Site reports', href: '/reports',
    detail: 'Recorded names and laboratory wording remain as supplied. Known model soil classes and map-provenance labels have draft translations.',
  }] },
  { when: '21 October 2026', sha: 'de65fbe6', changes: [
    'New reports have draft cover and document-control labels in your language.',
    'Contents, figure captions and incomplete-report notices use four draft languages.',
  ], tour: [{ title: 'Read a new report', where: 'Menu → Site reports', href: '/reports',
    detail: 'New reports use translated cover and contents labels. Previously saved report text keeps its original wording.',
  }, { title: 'Choose a draft language', where: 'Home → Settings', href: '/home',
    detail: 'Choose a language in Settings. Native covers keep the document reference, coordinates and supplied sources.',
  }] },
  { when: '21 October 2026', sha: '09b280ef', changes: [
    'Concept pictures have draft captions and descriptions in four languages.',
    'Translated report headings keep their matching drawings and concept pictures.',
  ], tour: [{ title: 'Read the illustrated chapters', where: 'Menu → Site reports', href: '/reports',
    detail: 'Open a report and choose Complete report. Check the picture captions and enlarge the vegetation-layer drawing.',
  }, { title: 'Choose a draft language', where: 'Home → Settings', href: '/home',
    detail: 'Choose a language in Settings. Saved report text keeps its original language; picture captions follow your app language.',
  }] },
  { when: '21 October 2026', sha: '792493f3', changes: [
    'Rain, roof water, sun, wind, soil and work-timeline drawings use four draft languages.',
    'Diagram months and stage names follow your language while measurements stay the same.',
  ], tour: [{ title: 'Read the report diagrams', where: 'Menu → Site reports', href: '/reports',
    detail: 'Open a report and choose Complete report. Check the rainfall, water, soil, sun and work-timeline drawings in your app language.',
  }, { title: 'Choose a draft language', where: 'Home → Settings', href: '/home',
    detail: 'Choose a language in Settings. Stored report text keeps its original language; diagram labels keep the same source values.',
  }] },
  { when: '21 October 2026', sha: '25c83e2d', changes: [
    'Site-plan legends, land-use labels and built/planned drawings follow four draft languages.',
    'Long diagram labels wrap; saved names, species codes and measured shapes stay the same.',
  ], tour: [{ title: 'Read the site drawings', where: 'Menu → Site reports', href: '/reports',
    detail: 'Open a report and choose Complete report. Check the site plan, land-use drawing and built/planned key in your app language.',
  }, { title: 'Choose a draft language', where: 'Home → Settings', href: '/home',
    detail: 'Select a language in Settings. Saved report text keeps its original language, and drawings keep saved names and measurements.',
  }] },
  { when: '21 October 2026', sha: '4c383743', changes: [
    'Report metrics, tank statuses and chart calendars follow four draft languages.',
    'Calendar descriptions keep saved months, bed names and first-season markers.',
  ], tour: [{ title: 'Check the report charts', where: 'Menu → Site reports', href: '/reports',
    detail: 'Open a report and choose At a glance. Chart labels follow your app language; the saved report keeps its original text.',
  }, { title: 'Choose a draft language', where: 'Home → Settings', href: '/home',
    detail: 'Select a language in Settings. Charts retain the same measured values and recorded names.',
  }] },
  { when: '21 October 2026', sha: 'a91d590d', changes: [
    'Report summary text and handouts now follow all four draft app languages.',
    'Summary PDFs preserve Tshivenda letters and show the draft-translation notice.',
  ], tour: [{ title: 'Read a summary', where: 'Menu → Site reports', href: '/reports',
    detail: 'Open a report and choose At a glance or Field guide. The summary text uses your app language; the saved complete report keeps its own text.',
  }, { title: 'Choose a draft language', where: 'Home → Settings', href: '/home',
    detail: 'Select a language in Settings. Summary exports keep the same measurements, prices and recorded names.',
  }] },
  { when: '21 October 2026', sha: '3f7d1615', changes: [
    'Report preparation: evidence states and help now follow all four draft languages.',
    'Saved measurements and earlier report text keep their original values.',
  ], tour: [{ title: 'Review site evidence', where: 'Menu → Site reports', href: '/reports',
    detail: 'Open a report and expand Improve this report. The checklist follows the app language; records present do not mean verified information.',
  }, { title: 'Choose a draft language', where: 'Home → Settings', href: '/home',
    detail: 'Select a language in Settings. The existing saved report keeps its own text and language.',
  }] },
  { when: '21 October 2026', sha: '7c95310b', changes: [
    'Report controls follow your app language; saved report text keeps its language.',
    'Four draft languages: reading choices, map reviews and report version details.',
    'Crop calendar months follow your language; crop-plan exports still say English.',
  ], tour: [{ title: 'Choose the app language', where: 'Home → Settings', href: '/home',
    detail: 'Open Settings to change the app language. A saved report keeps its original text and language.',
  }, { title: 'Check report controls', where: 'Menu → Site reports', href: '/reports',
    detail: 'Open a saved report to see reading editions, map review and next-report settings in the app language.',
  }] },
  { when: '21 October 2026', sha: 'e0802e0c', changes: [
    'Home: staff links, progress help and dates now follow all four draft languages.',
    'Sesotho, Xitsonga and Tshivenda: more site report, map and Lima controls.',
  ], tour: [{ title: 'See Home in your language', where: 'Home', href: '/home',
    detail: 'Choose a draft app language in Settings, then check the date, welcome and progress help.',
  }, { title: 'Check Site reports', where: 'Menu → Site reports', href: '/reports',
    detail: 'Use the native list controls; saved reports still keep their original language.',
  }] },
  { when: '21 October 2026', sha: '32746ee5', changes: [
    'Settings: text size, colours and AI controls now follow all four draft languages.',
    'The partly-English label now follows isiZulu, Sesotho, Xitsonga and Tshivenda.',
  ] },
  { when: '21 October 2026', sha: 'd99108f1', changes: [
    'Sesotho, Xitsonga and Tshivenda: more menus, site progress and sign-in messages.',
    'Draft notices now cover all four languages and can open the English source page.',
  ] },
  { when: '17 October 2026', sha: '5acf084c', changes: [
    'Dark mode now reaches the Design studio, invoices, print preview and sample pages.',
    'Farmer pages share one header and leave room for the Lima button; Home fills a laptop.',
    'isiZulu: today\'s date, crop names in records and prices, and one language note per page.',
    'Study and Account open without a flicker; shorter notices; Teach the Teachers in isiZulu.',
    'Staff dashboards: readable dates, plain words, and tables that fit the screen.',
  ], tour: [{ title: 'Open the Study area',
    where: 'Menu → Study', href: '/student',
    detail: 'One header, the language note under it, and the course cards in your language.',
  }, { title: 'See your records in isiZulu',
    where: 'Menu → Records', href: '/records',
    detail: 'Crop names and the language note now read in isiZulu when that is your language.',
  }] },
  { when: '17 October 2026', sha: '44a7dc08', changes: [
    'Dark mode now covers staff dashboards, Study, Money book, Exchange, Network and maps.',
    'On a laptop the pages share one header with your role\'s tabs and use the full width.',
    'The Lima button and the Tour pill no longer sit on top of buttons or text.',
    'Account opens in tour mode, and maps show a plain message on phones that cannot draw them.',
    'One name everywhere: Field journal, Production plan, My Records, Site reports.',
    'Shorter tab labels, page titles in the browser tab, South African number formats.',
  ], tour: [{ title: 'Try dark mode on your dashboard',
    where: 'Account → Appearance', href: '/account',
    detail: 'In the dark earth theme, Records, Exchange and Network cards, chips and inputs follow it.',
  }, { title: 'Check the names and tabs',
    where: 'Home', href: '/home',
    detail: 'Tiles, menu and page headers share one name per feature; My Records fits on one line.',
  }] },
  { when: '14 October 2026', sha: '5ce317a', changes: [
    'Money book dates and charts show month names in Sesotho, Tshivenda, Xitsonga and isiZulu.',
    'Sesotho, Tshivenda and Xitsonga month names are unreviewed drafts; invoices stay English.',
  ], tour: [{ title: 'Read months in your language',
    where: 'Money book', href: '/records',
    detail: 'Check dates and the Charts tab; the invoice you print or share still uses English.',
  }] },
  { when: '14 October 2026', sha: '0e2688eb', changes: [
    'Ask, Photos, Profile, Design and Places tabs now follow your language (isiZulu drafts).',
    'Error messages say what went wrong in plain words, never a bare code like 500.',
    'Saving offline keeps your note or message instead of losing it or hanging.',
    'Dark mode fixed on the NGO pages, Lima chat, inputs and cards; buttons easier to tap.',
    'Pages open faster: chat, maps and charts load only when you open them.',
  ], tour: [{ title: 'Ask Lima in your language',
    where: 'Ask tab', href: '/farmer',
    detail: 'Switch to isiZulu and open Ask: the greeting, suggestions and buttons are translated.',
  }, { title: 'Try saving offline',
    where: 'Field journal', href: '/journal',
    detail: 'If saving fails, the sheet stays open with your note so you can try again.',
  }] },
  { when: '13 October 2026', sha: 'a07abc08', changes: [
    'Study keeps five uncertain offline phrases in exact English.',
  ], tour: [{ title: 'Read the offline instructions',
    where: 'Study → Study offline', href: '/student',
    detail: 'Read the exact English instructions before saving the slides on your phone.',
  }] },
  { when: '12 October 2026', sha: 'd9b20cf', changes: [
    'Money book and Invoice gain 33 more unreviewed Sesotho, Tshivenda and Xitsonga drafts.',
    'Held rows still show exact English; the Xitsonga device-only photo warning is clearer.',
  ], tour: [{ title: 'Compare newer drafts',
    where: 'Money book', href: '/records',
    detail: 'Read unreviewed wording beside English; rows no one could confirm stay English.',
  }] },
  { when: '12 October 2026', sha: '5f80840f', changes: [
    'Study due-date and draft-status badges wrap inside narrow phone cards.',
    'The Xitsonga low-space warning keeps its exact English wording.',
  ], tour: [{ title: 'Read Study dates and status',
    where: 'Study → assigned modules', href: '/student',
    detail: 'Long due dates and draft notices stay readable on a narrow phone.',
  }] },
  { when: '12 October 2026', sha: '5f068b9b', changes: [
    'Invoice adds unreviewed Sesotho, Tshivenda and Xitsonga drafts beside exact English.',
    'The invoice you print or share as PDF stays in English for your buyer.',
    'Tshivenda line prices no longer run past the edge of the card on narrow phones.',
  ], tour: [{ title: 'Compare Invoice drafts',
    where: 'Invoice', href: '/invoice',
    detail: 'Read unreviewed wording beside English; the invoice your buyer gets stays English.',
  }] },
  { when: '12 October 2026', sha: '7f297fb1', changes: [
    'Study corrects nine unreviewed draft phrases beside exact English.',
    'Compare revised wording in Introduction, Reading, Water, Market and Small Livestock.',
    'Saved slide packs refresh five corrected cards.',
  ], tour: [{ title: 'Compare revised Study drafts',
    where: 'Study → Introduction, Reading, Water, Market or Small Livestock', href: '/student',
    detail: 'Read unreviewed wording beside English; regional slides keep optional English narration.',
  }] },
  { when: '11 October 2026', sha: 'd974be3a', changes: [
    'Records → Charts adds unreviewed Sesotho, Tshivenda and Xitsonga drafts beside English.',
    'Harvest rows no longer cut off the line "Harvested · Sold" on narrow phones.',
  ], tour: [
    { title: 'Compare Charts drafts',
      where: 'Records → Charts',
      detail: 'Read unreviewed chart wording beside exact English.',
      href: '/records' },
  ] },
  { when: '11 October 2026', sha: '6414556a', changes: [
    'More Study due dates and unlock messages show unreviewed regional drafts.',
    'Two isiZulu safety cards pair corrected draft wording with exact English.',
    'Saved slide packs refresh changed cards and keep other media.',
  ], tour: [{ title: 'Compare the updated Study drafts',
    where: 'Study → Introduction, Vegetables or Food Forest', href: '/student',
    detail: 'Read unreviewed drafts beside English; held isiZulu narration stays silent.',
  }] },
  { when: '11 October 2026', sha: '1f7239d2', changes: [
    'Compare fresh food, kept food and crop growing space in monthly graphs.',
    'Record monthly kg, eggs and litres; an actual amount replaces its expectation.',
    'Keep quantities and stock with your farm when switching sites or signing in.',
    'Check more fruit, nut, indigenous plant and animal references by age and area.',
    'Fruit, staples, meats and preserved food have matching, distinct pictures.',
    'Print monthly food, growing space and future plant ages with the same guidance.',
  ], tour: [{
    title: 'Explore a complete production example',
    where: 'Examples → Complete production plan',
    detail: 'Compare food and space graphs, try made-up quantities, and print the illustrated plan.',
    href: '/samples/production',
  }, {
    title: 'Record production and food in store',
    where: 'Farm → Production plan',
    detail: 'Open the food graphs and enter this farm’s monthly amounts in their own units.',
    href: '/facilitator/crops',
  }] },
  { when: '10 October 2026', sha: '810c2537', changes: [
    'Staple crops have their own monthly rows beside vegetables, fruit and animal foods.',
    'Fruit, nuts, seeds and animal products use pictures that match the vegetables.',
    'Young trees and dated crops keep their future harvests and show unknown amounts.',
    'Animal care figures keep their source conditions, and failed saves stay visible.',
    'Print a short Calendar & jobs or a separate Future harvest plan with age groups.',
    'PDF actions say whether the file was downloaded, shared, opened or cancelled.',
  ], tour: [{
    title: 'Read your production calendar',
    where: 'Farm → Production plan',
    detail: 'Compare vegetable, staple, fruit and animal rows, then open a month for details.',
    href: '/facilitator/crops',
  }, {
    title: 'Print your plan',
    where: 'Production plan → Share or print',
    detail: 'Choose a short calendar, a full plan or future harvests with plant ages.',
    href: '/facilitator/crops',
  }] },
  { when: '10 October 2026', sha: '142a5988', changes: [
    'Site report climate and rainfall words now follow your language as they are translated.',
    'Buttons and text on dark green look the same in every colour theme.',
  ], tour: [{
    title: 'Read your site report',
    where: 'Farm → Site report',
    detail: 'The climate and rainfall notes at the bottom of the report now switch with your language.',
    href: '/farmer',
  }, {
    title: 'Try a colour theme',
    where: 'Home → Settings',
    detail: 'Light text on the green buttons now changes with the theme instead of staying fixed.',
    href: '/home',
  }] },
  { when: '9 October 2026', sha: '4da5c22d', changes: [
    'Your monthly AI allowance is now R18, shown in rand on your Account page.',
    'Visitors who are not signed in get R1 of AI a day before being asked to sign in.',
  ], tour: [{
    title: 'See your AI allowance',
    where: 'Account → AI this month',
    detail: 'Shows how many rand of AI are left and when it refills.',
    href: '/account',
  }, {
    title: 'Use AI as normal',
    where: 'Home',
    detail: 'When the allowance runs out, AI keeps working on a simpler model until the 1st.',
    href: '/home',
  }] },
  { when: '8 October 2026', sha: '3d86afb9', changes: [
    'Reading cards have unreviewed Sesotho, Tshivenda and Xitsonga headings.',
    'Sesotho pest guidance pairs its revised draft wording with exact English.',
    'Saved slide packs refresh those four cards and keep other media.',
  ], tour: [{
    title: 'Read the updated Study drafts',
    where: 'Study → Reading Landscape / Vegetables',
    detail: 'Compare the unreviewed headings and pest guidance with exact English.',
    href: '/student',
  }] },
  { when: '8 October 2026', sha: '24276363', changes: [
    'More Study readiness and saved-pack messages show unreviewed Tshivenda drafts.',
    'The Sesotho land-reading lesson keeps the observation phrase beside English.',
  ], tour: [{ title: 'Check the remaining Study drafts', where: 'Study', href: '/student',
    detail: 'Read Tshivenda messages and the Sesotho observation with its English source.',
  }] },
  { when: '8 October 2026', sha: 'c782a81a', changes: [
    'Ten silent Sesotho Introduction cards show fuller unreviewed drafts beside English.',
    'Saved slide packs refresh those ten cards and keep other course media.',
  ], tour: [{ title: 'Read the fuller Sesotho Introduction drafts',
    where: 'Study → Introduction → Sesotho → View slides',
    detail: 'Compare the draft with exact English; narration remains optional.',
    href: '/student',
  }] },
  { when: '8 October 2026', sha: '8b30c345', changes: [
    'More Study buttons show unreviewed Sesotho, Tshivenda and Xitsonga drafts.',
    'The Tshivenda download choice clearly names optional English narration.',
    'Study labels fit inside the card on small screens.',
  ], tour: [{
    title: 'Study language drafts', where: 'Study', href: '/student',
    detail: 'Check the draft notice, completion buttons and optional English download.',
  }] },
  { when: '7 October 2026', sha: 'ac2e1c8d', changes: [
    'Study buttons show unreviewed Sesotho, Tshivenda and Xitsonga drafts.',
    'Silent slide entries say View slides and explain the optional English voice.',
  ], tour: [{ title: 'Try the translated Study controls',
    where: 'Study → Sesotho, Tshivenda or Xitsonga → open a lesson',
    detail: 'Read draft buttons and silent-slide instructions beside the English source.',
    href: '/student',
  }] },
  { when: '7 October 2026', sha: '89fc5b6f', changes: [
    'Vegetable drafts translate water limits and increasing bed-work difficulty.',
    'Four silent Study cards match the reviewed learner wording beside English.',
    'The Xitsonga succession picture describes the continuing crop and new sowing.',
  ], tour: [{ title: 'Read the fuller vegetable drafts',
    where: 'Study → Vegetables or Introduction → Tshivenda or Xitsonga',
    detail: 'Compare unreviewed drafts with exact English; regional cards stay silent.',
    href: '/student',
  }] },
  { when: '7 October 2026', sha: 'b099cb1d', changes: [
    'Five silent Study cards show fuller water, wind and direct-sowing drafts.',
    'Sesotho and Xitsonga vegetable lessons keep the full performance comparison.',
    'The Xitsonga Market lesson translates the sale-price comparison beside English.',
  ], tour: [{ title: 'Read the fuller Study drafts',
    where: 'Study → Reading, Vegetables or Market → Sesotho, Tshivenda or Xitsonga',
    detail: 'Compare unreviewed wording with exact English; regional cards stay silent.',
    href: '/student',
  }] },
  { when: '7 October 2026', sha: '400ede45', changes: [
    'Five silent Study cards show checked ordinary drafts beside exact English.',
    'Sesotho frost wording describes ice forming on a cold surface.',
    'Tshivenda Market feedback keeps distance as one cost factor.',
  ], tour: [{ title: 'Read the Study wording drafts',
    where: 'Study → Reading, Vegetables or Market → Sesotho, Tshivenda or Xitsonga',
    detail: 'Compare the unreviewed wording with English; regional cards stay silent.',
    href: '/student',
  }] },
  { when: '7 October 2026', sha: 'cee6b5b8', changes: [
    'Tshivenda Reading drafts clarify keeping sensitive plants away from frost pockets.',
    'Two silent cards show the frost caution beside exact English.',
  ], tour: [{ title: 'Read the frost placement drafts',
    where: 'Study → Reading → Tshivenda → Sun, shade and frost',
    detail: 'Compare unreviewed wording with English; no hillside guarantees frost freedom.',
    href: '/student',
  }] },
  { when: '7 October 2026', sha: 'e2151df7', changes: [
    'Reading map drafts distinguish a perfect sketch from a pretty one.',
    'The Xitsonga map draft keeps actually using a sketch beside exact English.',
  ], tour: [{ title: 'Read the map wording drafts',
    where: 'Study → Reading → Sesotho, Tshivenda or Xitsonga → Making a Simple Site Map',
    detail: 'Compare the unreviewed sketch-value paragraph with its exact English source.',
    href: '/student',
  }] },
  { when: '7 October 2026', sha: '70b570b9', changes: [
    'Reading drafts clarify frost-season observation and longest or most comparisons.',
    'A corrected silent isiZulu frost card replaces its older narration beside English.',
  ], tour: [
    { title: 'Read the checked wording drafts',
      where: 'Study → Reading → isiZulu, Tshivenda or Xitsonga',
      detail: 'Compare unreviewed wording with English and open the silent frost card.',
      href: '/student' },
  ] },
  { when: '7 October 2026', sha: '9d984d54', changes: [
    'isiZulu Reading quiz drafts clarify young plants and hours of sunlight.',
    'Tshivenda Introduction image text keeps design and waste-loop terms in English.',
  ], tour: [
    { title: 'Read Study wording drafts',
      where: 'Study → Reading in isiZulu or Introduction in Tshivenda',
      detail: 'Compare the unreviewed wording with its exact English source.',
      href: '/student' },
  ] },
  { when: '7 October 2026', sha: 'd69134eb', changes: [
    'Introduction adds fair-sharing drafts in isiZulu and Xitsonga beside exact English.',
    'Four silent cards use the new wording; affected old isiZulu narration stays off.',
  ], tour: [
    { title: 'Read fair-sharing drafts',
      where: 'Study → Introduction → isiZulu or Xitsonga',
      detail: 'Compare unreviewed wording with English, or save the silent slide pack.',
      href: '/student' },
  ] },
  { when: '7 October 2026', sha: '5b0caae5', changes: [
    '10 silent Tshivenda and Xitsonga cards add fuller drafts beside exact English.',
    'Saved slides refresh these cards while keeping recordings and other lessons.',
  ], tour: [
    { title: 'Read fuller regional cards',
      where: 'Study → Reading, Vegetables or Market → Tshivenda or Xitsonga',
      detail: 'Compare unreviewed drafts with English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '7 October 2026', sha: '3ff76610', changes: [
    '15 silent Tshivenda Study cards add fuller drafts beside exact English.',
    'Saved slide packs refresh these cards while keeping narration and other lessons.',
  ], tour: [
    { title: 'Read fuller Tshivenda cards',
      where: 'Study → Introduction, Reading, Vegetables or Market → Tshivenda',
      detail: 'Compare unreviewed wording with English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '7 October 2026', sha: '41c5323b', changes: [
    '69 silent Study cards add fuller regional drafts beside exact English.',
    'Saved slide packs refresh those cards while keeping narration and other lessons.',
  ], tour: [
    { title: 'Read fuller silent Study cards',
      where: 'Study → Introduction, Reading, Vegetables or Market',
      detail: 'Compare unreviewed regional wording with English, or save the slides-only pack.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: '5f410753', changes: [
    '36 silent regional slides add fuller drafts beside exact English.',
    'Vegetables lessons add clearer unreviewed regional drafts.',
  ], tour: [
    { title: 'Read fuller regional drafts',
      where: 'Study → Introduction, Reading, Vegetables, Market or Water',
      detail: 'Compare unreviewed regional drafts with English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: '59fba04', changes: [
    'Records add unreviewed Sesotho, Tshivenda and Xitsonga drafts beside English.',
    'Save sale & invoice now says "& invoice" in isiZulu and Sesotho.',
  ], tour: [
    { title: 'Compare money-book drafts',
      where: 'Records → Sold or Spent',
      detail: 'Add a sale or cost and read the unreviewed wording beside exact English.',
      href: '/records' },
  ] },
  { when: '6 October 2026', sha: 'b06536d2', changes: [
    'Reading, Vegetables and Market add fuller unreviewed regional lesson drafts.',
    '13 silent Vegetables and Market slides match the fuller lesson drafts.',
  ], tour: [
    { title: 'Compare fuller regional drafts',
      where: 'Study → Reading, Vegetables or Market',
      detail: 'Read unreviewed regional wording beside exact English, with silent slides.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: 'f6dff3fb', changes: [
    'Silent draft decks show English narration as an optional choice.',
    'Paired slide images stay visible beside their source text when enlarged.',
  ] },
  { when: '6 October 2026', sha: '08a62a3f', changes: [
    'Sesotho Introduction has 22 silent draft slides beside exact English.',
    'Choose English narration separately, or save the slides-only pack.',
  ], tour: [
    { title: 'Read the Sesotho Introduction',
      where: 'Study → Introduction → Sesotho',
      detail: 'Compare unreviewed drafts with English and choose silent slides or English audio.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: '906ec229', changes: [
    'Soil and Water lessons add regional drafts beside exact English.',
    '18 silent Soil and Water slides show fuller draft wording.',
  ], tour: [
    { title: 'Compare Soil and Water drafts',
      where: 'Study → Soil Health or Water Harvesting',
      detail: 'Read unreviewed regional drafts beside English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: 'd5e3e92e', changes: [
    'Tshivenda and Xitsonga Introduction lessons add draft prose beside English.',
    '36 silent Introduction slides show fuller draft wording and exact English.',
  ], tour: [
    { title: 'Compare Introduction drafts',
      where: 'Study → Introduction',
      detail: 'Read unreviewed Tshivenda or Xitsonga drafts beside exact English.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: 'f5108aa1', changes: [
    'Vegetables Lesson 1 adds regional drafts beside exact English.',
    'Five silent Vegetables slides show fuller draft wording.',
  ], tour: [
    { title: 'Compare Vegetables Lesson 1',
      where: 'Study → Vegetables & Staple Crops → Lesson 1',
      detail: 'Read the unreviewed drafts beside English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: '06d069cf', changes: [
    'Vegetables Lesson 3 adds regional drafts beside exact English.',
    'Eight silent Vegetables slides show fuller draft wording.',
  ], tour: [
    { title: 'Compare Vegetables Lesson 3',
      where: 'Study → Vegetables & Staple Crops → Lesson 3',
      detail: 'Read the unreviewed drafts beside English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: 'e8eb9841', changes: [
    'Market lessons and questions add regional drafts beside exact English.',
    'Eleven silent Market slides show fuller drafts and precise cost wording.',
    'Sesotho Market questions keep precise English order terms beside draft prose.',
  ], tour: [
    { title: 'Compare Market drafts',
      where: 'Study → Market Gardening & Community',
      detail: 'Read the unreviewed drafts and English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: '52a7a00f', changes: [
    'Vegetables pest lessons and six silent slides add regional draft wording.',
    'Vegetables questions keep precise comparisons and show exact English beside drafts.',
  ], tour: [
    { title: 'Compare Vegetables drafts',
      where: 'Study → Vegetables & Staple Crops',
      detail: 'Read the unreviewed drafts, compare English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: 'dd251f0e', changes: [
    'Tshivenda and Xitsonga Introduction slides add draft wording beside English.',
    'Sesotho Reading keeps the colder comparison without an added intensity word.',
  ], tour: [
    { title: 'Compare Introduction drafts',
      where: 'Study → Introduction → Slides',
      detail: 'Read the unreviewed draft and exact English, or save the silent slides.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: '7d87fca1', changes: [
    'Soil lessons and six silent slides add checked regional wording beside English.',
    'The Xitsonga Soil card now shows its unreviewed title and summary draft.',
  ], tour: [
    { title: 'Compare Soil drafts',
      where: 'Study → Soil Health',
      detail: 'Read draft lessons, answer feedback and silent slides beside English.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: '76769f1a', changes: [
    'Water lessons add regional prose and answer drafts beside exact English.',
    'Updated silent Water slides keep technical terms and safety conditions clear.',
  ], tour: [
    { title: 'Compare Water drafts',
      where: 'Study → Water Harvesting',
      detail: 'Read draft lessons, answer feedback and silent slides beside English.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: '9b345bb4', changes: [
    'Regional staple crop lessons add unreviewed key points and answer drafts.',
    'Exact English stays beside drafts; uncertain crop and seed terms remain precise.',
  ], tour: [
    { title: 'Compare staple crop drafts',
      where: 'Study → Vegetables → Staple Crops',
      detail: 'Read regional key points and answer feedback beside exact English.',
      href: '/student' },
  ] },
  { when: '6 October 2026', sha: 'eab3e362', changes: [
    'Water lesson and slide drafts clarify demand, low stores and when to stop reuse.',
    'Exact English stays beside unreviewed drafts; selected saved slides refresh once.',
  ], tour: [
    { title: 'Review Water lesson and slide drafts',
      where: 'Study → Water Harvesting → Open lessons or slides',
      detail: 'Compare regional drafts with English and save the refreshed silent slides.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'b3020088', changes: [
    'Regional lessons start without narration when their own recording is unavailable.',
    'Choose English source narration to listen, or keep reading silently.',
  ], tour: [
    { title: 'Choose a lesson voice',
      where: 'Study → Soil Health or Market Gardening → Open a lesson',
      detail: 'Start silently, or choose English source narration before pressing Play.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'b22c1f84', changes: [
    'Soil lessons and silent slides add fuller unreviewed regional drafts.',
    'Exact English stays visible; uncertain technical terms stay precise.',
  ], tour: [
    { title: 'Compare Soil lesson and slide drafts',
      where: 'Study → Soil Health → Open a lesson or slides',
      detail: 'Read the draft beside English, or save its slide-only pack.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'bffe9a18', changes: [
    'Market lessons add fuller Sesotho, Tshivenda and Xitsonga unreviewed drafts.',
    'English sources stay visible; seed rights, income and pricing terms stay precise.',
  ], tour: [
    { title: 'Compare Market lesson drafts',
      where: 'Study → Market Gardening → Open a lesson',
      detail: 'Read the lesson and answer feedback beside the exact English source.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: '967c77fd', changes: [
    'Soil and Water slides have fuller regional unreviewed drafts beside exact English.',
    'Four water construction and sanitation phrases retain precise English wording.',
  ], tour: [
    { title: 'Compare Soil and Water slide drafts',
      where: 'Study → Soil Health or Water Harvesting → Open slides',
      detail: 'Read the silent draft deck beside English, or save its slide-only pack.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'cb3482af', changes: [
    'Soil and Water silent slides add fuller unreviewed regional drafts beside English.',
    'Terms such as swale, spillway and mulch stay in English inside the drafts.',
    'No Sesotho, Tshivenda or Xitsonga narration was added.',
  ], tour: [
    { title: 'Review the Soil and Water drafts',
      where: 'Study → Soil Health and Water Harvesting slides',
      detail: 'Compare drafts with English and save the refreshed slide-only pack.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'cc503f9a', changes: [
    'Water lessons have fuller Sesotho, Tshivenda and Xitsonga unreviewed drafts.',
    'Exact English stays beside drafts; difficult water and sanitation terms remain English.',
  ], tour: [
    { title: 'Compare Water lesson drafts',
      where: 'Study → Water Harvesting → Open a lesson',
      detail: 'Read the draft and answer feedback beside the exact English source.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: '69a51ffa', changes: [
    'isiZulu slide image zoom now includes the unreviewed draft and exact English.',
    'Source text stays at reading size while you zoom the image.',
  ], tour: [
    { title: 'Read the source beside a slide',
      where: 'Study → isiZulu slides → View slide image',
      detail: 'Scroll below the image to compare the draft and exact English.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: '96e45c79', changes: [
    'Study pictures have 32 unreviewed isiZulu descriptions beside exact English.',
    'Difficult image terms stay in English for facilitator explanation.',
  ], tour: [
    { title: 'Compare picture descriptions',
      where: 'Study → Open a lesson → Lesson picture',
      detail: 'Read the isiZulu draft description beside its English source.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: '96d4cf4d', changes: [
    'Succession lessons have fuller Sesotho, Tshivenda and Xitsonga drafts.',
    'Exact English stays beside unreviewed drafts and difficult technical terms.',
    'Six silent cards match the lesson and refresh in saved slide packs.',
  ], tour: [
    { title: 'Compare Succession drafts',
      where: 'Study → Vegetables → Succession Planting and Intercropping',
      detail: 'Read lesson and answer drafts beside English; compare silent cards 8–10.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'c4d5c68c', changes: [
    'Vegetables pest lessons have fuller Sesotho, Tshivenda and Xitsonga drafts.',
    'Exact English stays beside unreviewed drafts and difficult treatment terms.',
    'Six silent cards match the lessons and refresh in saved slide packs.',
  ], tour: [
    { title: 'Compare pest lesson drafts',
      where: 'Study → Vegetables → Pest Management',
      detail: 'Read lesson and answer drafts beside English; compare silent cards 15–16.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'ecf7e73c', changes: [
    'Vegetables bed lessons have fuller Sesotho, Tshivenda and Xitsonga drafts.',
    'Silent cards match the lessons; exact English stays beside unreviewed drafts.',
    'Offline packs refresh twelve changed cards without adding narration.',
  ], tour: [
    { title: 'Compare bed preparation drafts',
      where: 'Study → Vegetables → Bed Preparation',
      detail: 'Read lesson and answer drafts beside English; compare silent cards 4–7.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'b9f8248c', changes: [
    'Market records have fuller Sesotho, Tshivenda and Xitsonga draft lessons and silent cards.',
    'Teaching prices stay labelled examples; exact English remains beside unreviewed drafts.',
    'Offline packs refresh the changed cards without adding narration.',
  ], tour: [
    { title: 'Compare Market record drafts',
      where: 'Study → Market Gardening → Record-Keeping',
      detail: 'Read lesson and quiz drafts beside English; compare the silent cards.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'fb9eb3cc', changes: [
    'Reading lessons and slides have fuller Sesotho, Tshivenda and Xitsonga draft wording.',
    'Exact English stays beside unreviewed drafts; difficult technical terms stay in English.',
    'Offline slide packs refresh the changed cards without adding narration.',
  ], tour: [
    { title: 'Compare Reading drafts',
      where: 'Study → Reading the Landscape',
      detail: 'Read regional drafts beside English in lessons, answers and silent slides.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: '977b2348', changes: [
    'Reading Landscape has more regional draft text beside exact English.',
    'Water and contour phrases that need local review remain in English.',
    'No Sesotho, Tshivenda or Xitsonga narration was added.',
  ], tour: [
    { title: 'Compare Reading Landscape drafts',
      where: 'Study → Reading the Landscape → Slides 2, 5 and 6',
      detail: 'Compare draft text with English. Slide 6 keeps adviser and digging guidance.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: '45f4181b', changes: [
    'Twenty-three isiZulu slides now show corrected unreviewed drafts beside exact English.',
    'These corrected cards stay silent; you can choose English narration explicitly.',
    'Offline packs save the corrected cards without adding the withheld recordings.',
  ], tour: [
    { title: 'Read corrected isiZulu cards',
      where: 'Study → isiZulu slides',
      detail: 'Open Read slide for exact English; revised cards keep the old recordings withheld.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: '9098ba34', changes: [
    'isiZulu slides now offer exact English beside visibly unreviewed draft wording.',
    'Slides with wording errors show English and pause their isiZulu recordings.',
    'Offline packs include the displayed slides without adding English audio automatically.',
  ], tour: [
    { title: 'Compare slide wording',
      where: 'Study → isiZulu slides',
      detail: 'Open Read slide for English; choose English narration when a recording is withheld.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'aa5271b1', changes: [
    'Study isiZulu drafts now show exact English for lessons, key points and answers.',
    'Checked sources and terminology repairs keep the same answers and existing audio.',
  ], tour: [
    { title: 'Compare the isiZulu drafts',
      where: 'Study → isiZulu lessons',
      detail: 'Review unreviewed wording beside English; difficult technical terms stay in English.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: '7b6b5a87', changes: [
    'Study outcome cards add fuller unreviewed drafts beside exact English.',
    'Reading and Introduction assessments keep the same correct answers.',
  ], tour: [
    { title: 'Review the refreshed Study drafts',
      where: 'Study → Introduction 1, Reading 1/3 and regional slide cards',
      detail: 'Compare drafts with English and save the refreshed silent slides.',
      href: '/student' },
  ] },
  { when: '5 October 2026', sha: 'b93c0f56', changes: [
    'Reading lessons add fuller unreviewed regional drafts beside exact English.',
    'Four silent cards keep technical English inline for easier reading.',
  ], tour: [
    { title: 'Review the Reading drafts',
      where: 'Study → Reading Landscape lessons 1–4',
      detail: 'Compare drafts with English and save the refreshed silent slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: '2343737d', changes: [
    'Introduction adds unreviewed Xitsonga image descriptions and assessment wording.',
    'Market answer drafts keep technical terms and the same correct answers.',
  ], tour: [
    { title: 'Review the remaining learner drafts',
      where: 'Study → Introduction 1–3 and Market 1–2',
      detail: 'Compare each unreviewed draft with English; difficult terms stay in English.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: 'e1d7de32', changes: [
    'Tshivenda and Xitsonga vegetable lessons add fuller unreviewed drafts.',
    'Eight cards match the lessons; Soil and Market add draft titles and image descriptions.',
  ], tour: [
    { title: 'Review the fuller regional drafts',
      where: 'Study → Vegetables lesson 2, Soil or Market',
      detail: 'Compare the drafts with English and save the refreshed silent slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: 'b347c1d9', changes: [
    'Regional assignment cards add fuller bed-care and mapping exercise drafts.',
    'Seven silent cards refresh beside English; uncertain terms stay in English.',
  ], tour: [
    { title: 'Review the assignment drafts',
      where: 'Study → Vegetables 17 or Introduction 20–22',
      detail: 'Compare the unreviewed drafts with English and save the silent slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: 'be3228bf', changes: [
    'Vegetables Field Action adds fuller regional steps and observation drafts.',
    'Three silent cards refresh beside English; difficult terms stay in English.',
  ], tour: [
    { title: 'Review the Field Action drafts',
      where: 'Study → Vegetables → Slide 18',
      detail: 'Compare the unreviewed steps with English and save the silent slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: '08fbf216', changes: [
    'Regional slides add clearer record lists, integration nouns and map-use drafts.',
    'Eight silent cards refresh beside English; uncertain terms stay in English.',
  ], tour: [
    { title: 'Review the refreshed draft cards',
      where: 'Study → Vegetables 18, Introduction 14 or Reading 18–19',
      detail: 'Compare the unreviewed draft with English and save the silent slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: 'bb45fac9', changes: [
    'Reading slides add fuller regional soil, wind and field-observation drafts.',
    'Nine silent cards refresh beside English; uncertain site terms stay in English.',
  ], tour: [
    { title: 'Review the observation drafts',
      where: 'Study → Reading the Landscape → Slides 18–20',
      detail: 'Compare the unreviewed regional text with English and save the silent slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: '54b7a1a8', changes: [
    'Site-map slides add fuller regional drafts beside the exact English source.',
    'Three Sesotho cards use local spelling; six saved slides refresh without narration.',
  ], tour: [
    { title: 'Review the site-map slide drafts',
      where: 'Study → Reading the Landscape → Slide 16',
      detail: 'Compare the unreviewed draft with English and save the refreshed silent slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: '742084d6', changes: [
    'Regional Study cards show paired draft text instead of covering it with film posters.',
    'English and isiZulu films stay available; silent regional packs keep their slides.',
  ], tour: [
    { title: 'Read the regional paired slides',
      where: 'Study → Reading, Soil, Vegetables, Food Forest or Plant Guilds → Slides',
      detail: 'Open the source-paired card and compare the unreviewed draft with English.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: '36173657', changes: [
    'Record plant ages and see future harvest beside your vegetables.',
    'Printed plans show clearer season bands and production as plants grow.',
    'Young plants stay out of early picking references when ages are recorded.',
  ], tour: [
    { title: 'Plan production as plants grow',
      where: 'Production plan → Plant ages & future harvest',
      detail: 'Add planting dates and locally checked yields, then compare the next ten years and download the plan.',
      href: '/facilitator/crops' },
  ] },
  { when: '4 October 2026', sha: '7f357eee', changes: [
    'Seven Market slides reuse checked regional lesson drafts beside English.',
    'Reading lessons add regional wording for assessment before digging.',
    'Regional seed-sharing slides show the paired text instead of a film poster.',
  ], tour: [
    { title: 'Review the regional Market slides',
      where: 'Study → Market Gardening → Slides 8, 15 and 18',
      detail: 'Compare unreviewed drafts with English and save the refreshed silent slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: 'bdf97c28', changes: [
    'Printed calendar labels separate local fruit dates from vegetable planning dates.',
  ] },
  { when: '4 October 2026', sha: 'b12b7cd1', changes: [
    'Fruit, nuts and berries show outlined planning seasons where sources support them.',
    'Printed plans use fruit pictures and explain the sources behind the marked months.',
    'Your confirmed picking months replace the references and count in food totals.',
  ], tour: [
    { title: 'See your production seasons',
      where: 'Production plan → Fruit, nuts & berries',
      detail: 'Tap an outlined season to read its assumption, then download the plan to see the same months on paper.',
      href: '/facilitator/crops' },
  ] },
  { when: '4 October 2026', sha: '8272b3b9', changes: [
    'Production plans show individual fruit, indigenous foods and animal product guidance.',
    'Month bars label the assumed variety; site reports explain what stock to buy.',
    'Banana circles count as three bananas in the same product row.',
  ], tour: [
    { title: 'Check your production choices',
      where: 'Production plan → Farm conditions and product guidance',
      detail: 'Read the variety assumption, open care and buying advice, and download the printed plan.',
      href: '/facilitator/crops' },
  ] },
  { when: '4 October 2026', sha: 'fb9cbb01', changes: [
    'Vegetables and Market lessons add fuller regional drafts beside English.',
    'Eight silent slides match the lesson text; Study headings show more regional wording.',
  ], tour: [
    { title: 'Compare the regional Study drafts',
      where: 'Study → Vegetables or Market Gardening → Lessons and Slides',
      detail: 'Read unreviewed drafts beside English and save the silent Vegetables slides.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: '34f4d0d3', changes: [
    'Introduction slides add fuller Tshivenda and Xitsonga drafts beside English.',
    'Difficult clauses stay in English; the regional decks remain silent for review.',
  ], tour: [
    { title: 'Review the regional Introduction slides',
      where: 'Study → Introduction to Permaculture → Slides',
      detail: 'Compare unreviewed drafts with English and save slides without narration.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: '68626572', changes: [
    'Reading Landscape slides 8, 10, 15 and 21 show fuller regional drafts beside English.',
    'Frost limits, disease cautions and observation times remain visible for review.',
  ], tour: [
    { title: 'Review the regional Reading Landscape slides',
      where: 'Study → Reading the Landscape → Slides 8, 10, 15 and 21',
      detail: 'Compare the unreviewed drafts with English and save slides without narration.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: 'a805f5a1', changes: [
    'Reading Landscape slides add marked regional drafts beside the English source.',
    'Rain safety and sun, wind and frost conditions stay visible in the silent deck.',
  ], tour: [
    { title: 'Review the regional Reading Landscape slides',
      where: 'Study → Reading the Landscape → Slides',
      detail: 'Compare the unreviewed drafts with English and save slides without narration.',
      href: '/student' },
  ] },
  { when: '4 October 2026', sha: 'ba1f4b08', changes: [
    'Market lessons add fuller regional wording beside the complete English source.',
    'The price example and sales conditions remain visible for facilitator review.',
  ], tour: [
    { title: 'Review regional Market lesson wording',
      where: 'Study → Market Gardening & Community → Lessons 1 and 2',
      detail: 'Compare the unreviewed drafts with English when reviewing costs and sales.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '39873b35', changes: [
    'Soil slides add marked regional drafts beside their complete English source.',
    'Jar-test limits and leachate warnings stay visible in the silent slide pack.',
  ], tour: [
    { title: 'Review the regional Soil slides',
      where: 'Study → Soil Health → Slides',
      detail: 'Compare the unreviewed drafts with English and save slides without narration.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: 'b95e7922', changes: [
    'Water slides add marked regional drafts beside their complete English source.',
    'Save the silent slide pack; English narration remains an optional choice.',
  ], tour: [
    { title: 'Review the regional Water slides',
      where: 'Study → Water Harvesting → Slides',
      detail: 'Compare the unreviewed drafts with English before using the field checklist.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: 'ef688935', changes: [
    'Vegetable slides add regional drafts beside English through the final field task.',
    'Longer slide text stays readable; save slides only or choose English narration.',
  ], tour: [
    { title: 'Review the remaining vegetable slides',
      where: 'Study → Vegetables and Staple Crops → Slides 7–18',
      detail: 'Compare the unreviewed wording with English and save the silent slide pack.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '2e67395f', changes: [
    'Vegetable lessons add marked regional wording for observation and pest checks.',
    'Treatment labels and harvest-waiting instructions stay exact in English.',
  ], tour: [
    { title: 'Review regional vegetable observation',
      where: 'Study → Vegetables and Staple Crops → Lessons 2 and 4',
      detail: 'Read the unreviewed drafts beside English before acting on a pest problem.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '8fbba78e', changes: [
    'Vegetable slides add marked regional drafts beside the full English source.',
    'Save the updated silent slides; English narration remains an optional choice.',
  ], tour: [
    { title: 'Review the opening vegetable slides',
      where: 'Study → Vegetables and Staple Crops → Slides 1–6',
      detail: 'Read the unreviewed wording with its English source and save slides only.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: 'd81c93a2', changes: [
    'Vegetable bed lessons add marked regional wording beside exact English.',
    'Bed sizes, soil precautions and nursery order stay anchored to their source.',
  ], tour: [
    { title: 'Review regional vegetable lessons',
      where: 'Study → Vegetables and Staple Crops → Lessons 1 and 2',
      detail: 'Read the unreviewed drafts with their English source and retained farming terms.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '8c07f29a', changes: [
    'Staple crop lessons add marked Sesotho, Tshivenda and Xitsonga drafts beside English.',
    'Seed-saving and water conditions stay exact; difficult farming terms remain English.',
  ], tour: [
    { title: 'Review regional staple crop wording',
      where: 'Study → Vegetables and Staple Crops → Lesson 3',
      detail: 'Compare the unreviewed draft paragraphs with their exact English source.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '80bbb19d', changes: [
    'Reading lessons and silent slides add marked regional drafts beside exact English.',
    'Difficult farming terms stay English; draft wording is still awaiting facilitator review.',
    'Previously saved Reading slides can be downloaded again with the updated wording.',
  ], tour: [
    { title: 'Review regional Reading drafts',
      where: 'Study → Reading the Landscape → Lessons and Slides',
      detail: 'Compare the marked drafts with English and save the silent slides offline.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: 'e4761b2b', changes: [
    'Market slides add marked Sesotho, Tshivenda and Xitsonga drafts beside English.',
    'Silent slide packs keep the exact price example and seed-permission guidance.',
  ], tour: [
    { title: 'Review regional Market slides',
      where: 'Study → Market Gardening and Community → Slides',
      detail: 'Choose a regional language and scroll through draft wording and English.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '015f7ec9', changes: [
    'Food Forest and Plant Guilds are fully drafted in Sesotho, Tshivenda and Xitsonga.',
    'Each draft is marked unreviewed beside its exact English; support plant stays English.',
    'Every silent slide shows the drafted heading and text beside the unchanged English.',
  ], tour: [
    { title: 'Review regional Food Forest and Guilds',
      where: 'Study → Food Forest Design / Plant Selection & Guilds', href: '/student',
      detail: 'Compare drafts with English, answer a quiz, play silent slides and save slides offline.' },
  ] },
  { when: '3 October 2026', sha: '6fd0e40f', changes: [
    'Market lessons 1 and 2 add marked regional wording beside English.',
    'Price examples stay exact; selling questions add regional drafts.',
  ], tour: [
    { title: 'Review regional Market drafts',
      where: 'Study → Market Gardening and Community → Lessons 1 and 2',
      detail: 'Read the marked draft paragraphs and compare English before trying the quizzes.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '55b6c11b', changes: [
    'Seasonal food-gap questions add marked regional drafts beside English.',
    'Customer agreement points add regional drafts; price examples stay in English.',
  ], tour: [
    { title: 'Review seasonal food-gap questions',
      where: 'Study → Market Gardening and Community → Lessons 1 and 2',
      detail: 'Try the marked questions and compare the exact English source.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: 'c2d16459', changes: [
    'Market record and selling lessons add marked regional drafts beside English.',
    'Technical price examples and supply conditions remain explicit in English.',
  ], tour: [
    { title: 'Review market record and selling drafts',
      where: 'Study → Market Gardening and Community → Lessons 1 and 2',
      detail: 'Compare the marked regional paragraphs with their English source.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '2f928064', changes: [
    'Community lesson questions add marked regional drafts beside English.',
    'Seed safeguards and difficult business terms remain in English.',
  ], tour: [
    { title: 'Review community lesson questions',
      where: 'Study → Market Gardening and Community → Lesson 3',
      detail: 'Try the marked regional questions and compare their English source.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: 'd9c227f3', changes: [
    'Community food lessons add marked regional drafts beside the exact English source.',
    'Seed safeguards and difficult handling or business terms stay in English.',
  ], tour: [
    { title: 'Review community food drafts',
      where: 'Study → Market Gardening and Community → Lesson 3',
      detail: 'Read Sesotho, Tshivenda or Xitsonga drafts beside English.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '9e9ec86a', changes: [
    'Market lessons add marked Sesotho, Tshivenda and Xitsonga drafts beside English.',
    'Silent Soil slides add regional wording beside the unchanged English source.',
    'Saved Soil slides refresh without removing your saved narration or other slides.',
  ], tour: [
    { title: 'Review market and soil drafts',
      where: 'Study → Market Gardening and Soil Health',
      detail: 'Read the marked drafts beside English; narration remains optional.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: 'fe3bff8f', changes: [
    'Reading lessons add marked Tshivenda and Xitsonga drafts beside English.',
    'Precise frost, soil and safe-site conditions stay in exact English.',
  ], tour: [
    { title: 'Review landscape observations',
      where: 'Study → Reading the Landscape',
      detail: 'Read regional observations beside the unchanged English source.',
      href: '/student' },
  ] },
  { when: '3 October 2026', sha: '4143b9b9', changes: [
    'Printed calendars keep food forest and animal products visible when dates are unknown.',
    'Plants, hives and coops have named rows; hidden sections explain how to show them.',
  ], tour: [
    { title: 'Find fruit and animal products', where: 'Production plan → Download the plan → Picture calendar',
      href: '/facilitator/crops',
      detail: 'Read Food forest and Animal products after the vegetable rows, including sources with months to confirm.' },
  ] },
  { when: '3 October 2026', sha: '59edf369', changes: [
    'Vegetable quizzes add marked Sesotho and Xitsonga drafts beside exact English.',
    'Tshivenda household food-planning paragraphs add marked drafts beside English.',
  ], tour: [
    { title: 'Review vegetable drafts', where: 'Study → Vegetables and Staple Crops',
      href: '/student',
      detail: 'Read regional wording and answer quizzes beside the unchanged English source.' },
  ] },
  { when: '2 October 2026', sha: 'ce623f36', changes: [
    'Silent regional decks now offer slide-only downloads before optional English audio.',
    'Five Xitsonga staple paragraphs add marked drafts beside exact English.',
  ], tour: [
    { title: 'Save silent slides', where: 'Study → Vegetables → Download',
      href: '/student',
      detail: 'Sesotho downloads start with slides; English narration remains an explicit choice.' },
  ] },
  { when: '2 October 2026', sha: '2339d285', changes: [
    'Sesotho staple lessons add marked body drafts beside exact English.',
    'Unclear wording and precise crop, seed and water conditions stay English for review.',
  ], tour: [
    { title: 'Review staple lesson drafts', where: 'Study → Vegetables → Lesson 3',
      href: '/student',
      detail: 'Read Sesotho household food-plan wording beside the exact English source.' },
  ] },
  { when: '2 October 2026', sha: '78f8aefd', changes: [
    'Xitsonga market lessons add marked body drafts beside exact English.',
    'Precise market, supply and income conditions remain English for review.',
  ], tour: [
    { title: 'Review market body drafts', where: 'Study → Market Gardening → Lesson 2',
      href: '/student',
      detail: 'Read ordinary Xitsonga framing beside the unchanged English source.' },
  ] },
  { when: '2 October 2026', sha: 'e7f8a847', changes: [
    'Xitsonga succession lessons add marked body drafts beside exact English.',
    'Bed and sowing questions add draft wording; precise farming conditions stay English.',
  ], tour: [
    { title: 'Review vegetable drafts', where: 'Study → Vegetables and Staple Crops',
      href: '/student',
      detail: 'Read lessons 1 and 2 with exact English sources and unreviewed draft labels.' },
  ] },
  { when: '2 October 2026', sha: 'd6f77b1e', changes: [
    'Xitsonga pest lessons add marked step-by-step drafts beside exact English.',
    'Sesotho market lessons add draft framing; precise business conditions stay English.',
  ], tour: [
    { title: 'Review regional lesson drafts', where: 'Study → Vegetables and Market Gardening',
      href: '/student',
      detail: 'Read Xitsonga lesson 4 and Sesotho Market lesson 2 beside their English source.' },
  ] },
  { when: '2 October 2026', sha: '832ef38a', changes: [
    'Sesotho pest lessons add step-by-step draft framing beside exact English.',
    'Xitsonga bed preparation adds a marked body draft; precise planting stays English.',
  ], tour: [
    { title: 'Review regional vegetable bodies', where: 'Study → Vegetables and Staple Crops',
      href: '/student',
      detail: 'Read Sesotho lesson 4 and Xitsonga lesson 1 beside their exact English source.' },
  ] },
  { when: '2 October 2026', sha: '96641048', changes: [
    'Sesotho bed preparation adds marked draft paragraphs beside exact English.',
    'Tshivenda staple lessons add resilience drafts; precise crop advice stays English.',
  ], tour: [
    { title: 'Review regional vegetable bodies', where: 'Study → Vegetables and Staple Crops',
      href: '/student',
      detail: 'Read Sesotho lesson 1 and Tshivenda lesson 3 beside their exact English source.' },
  ] },
  { when: '2 October 2026', sha: 'a5f75077', changes: [
    'Tshivenda Vegetables lessons 1, 2 and 4 add marked quiz and key-point drafts.',
    'Precise planting, nitrogen and treatment wording stays English beside the drafts.',
  ], tour: [
    { title: 'Review vegetable quiz drafts', where: 'Study → Vegetables and Staple Crops',
      href: '/student',
      detail: 'Read lessons 1, 2 and 4, answer their quizzes, and compare the exact English.' },
  ] },
  { when: '2 October 2026', sha: 'd775a08f', changes: [
    'Tshivenda succession and pest lessons add marked body drafts beside English.',
    'Crop timing, nitrogen and treatment cautions retain precise English wording.',
  ], tour: [
    { title: 'Review succession and pest drafts', where: 'Study → Vegetables and Staple Crops',
      href: '/student',
      detail: 'Read lessons 2 and 4 beside English. Quizzes and silent media stay unchanged.' },
  ] },
  { when: '2 October 2026', sha: '0895bf1b', changes: [
    'Tshivenda bed preparation adds marked draft paragraphs beside exact English.',
    'Precise soil, sizing and cultivation wording stays English for facilitator review.',
  ], tour: [
    { title: 'Review bed preparation', where: 'Study → Vegetables and Staple Crops',
      href: '/student',
      detail: 'Read lesson 1 beside English. Silent slides and optional English audio remain.' },
  ] },
  { when: '2 October 2026', sha: 'a4b936fe', changes: [
    'Seeds and Small Livestock lessons are fully drafted in Sesotho, Tshivenda and Xitsonga.',
    'Each draft is marked unreviewed and sits beside the exact English it came from.',
    'Silent regional slides for both modules now show translated text on every slide.',
  ], tour: [
    { title: 'Review the regional Seeds and Livestock lessons',
      where: 'Study → Seeds and Seed Sovereignty / Small Livestock Integration', href: '/student',
      detail: 'Compare drafts with English, answer a quiz, and play the silent slides.' },
  ] },
  { when: '2 October 2026', sha: 'd178ee8f', changes: [
    'Picking months follow the food chart, including crops already growing.',
    'New crop comparisons keep their own totals in the app and detailed PDF.',
  ], tour: [
    { title: 'Check food months and new crops', where: 'Production plan → Year of food and Planned crop comparison',
      href: '/facilitator/crops',
      detail: 'Read picking months in Year of food, then compare the new crop cycles separately.' },
  ] },
  { when: '2 October 2026', sha: '133fe811', changes: [
    'Reading quizzes add Tshivenda and Xitsonga draft explanations beside English.',
    'Frost, disease and soil cautions keep exact English; answers stay source-paired.',
  ], tour: [
    { title: 'Review regional Reading answers', where: 'Study → Reading the Landscape',
      href: '/student',
      detail: 'Try lessons 1–4, then compare draft feedback with English. Difficult terms stay English.' },
  ] },
  { when: '2 October 2026', sha: 'bbdb1952', changes: [
    'Plans for fruit trees and animals work without a vegetable bed.',
    'Harvest totals add decimal measurements without rounding whole egg counts.',
  ], tour: [
    { title: 'Plan trees and animal food', where: 'Production plan → Plants and housing from your map',
      href: '/facilitator/crops',
      detail: 'Confirm food sources and print your plan, even when no vegetable beds are mapped.' },
  ] },
  { when: '2 October 2026', sha: '40691d34', changes: [
    'Reading lessons show more marked Tshivenda and Xitsonga drafts beside English.',
    'A Sesotho soil-check point is drafted; difficult farming directions stay English.',
    'Wind and frost lessons add regional drafts while keeping precise English cautions.',
  ], tour: [
    { title: 'Review the regional Reading drafts', where: 'Study → Reading the Landscape',
      href: '/student',
      detail: 'Read lessons 1–3 and the Sesotho map point beside English. Silent slides remain.' },
  ] },
  { when: '2 October 2026', sha: '366f3e93', changes: [
    'Production plans include fruit, eggs and honey, with crops shown across printed months.',
    'Record local frost, dry-season water and chicken care in the site survey.',
    'Check sourced crop varieties and chicken options; confirm the choice locally.',
    'Record eggs, jars and packages in their own units alongside weighed harvests.',
  ], tour: [
    { title: 'Check your production plan', where: 'Production plan → Check your farm conditions',
      href: '/facilitator/crops',
      detail: 'Review water, frost, varieties and chicken care, then print the monthly plan.' },
    { title: 'Record eggs and honey', where: 'My Records → Picked or Sold',
      href: '/records',
      detail: 'Choose the product and its actual unit. Counted products keep their own totals.' },
  ] },
  { when: '2 October 2026', sha: 'feaa8a19', changes: [
    'Greywater lessons show marked Sesotho, Tshivenda and Xitsonga drafts beside English.',
    'Technical and sanitation cautions stay English; both quizzes keep the source answers.',
  ], tour: [
    { title: 'Review the regional greywater drafts', where: 'Study → Water Harvesting → lesson 4',
      href: '/student',
      detail: 'Compare drafts with English and try both quizzes. Silent slides remain available.' },
  ] },
  { when: '2 October 2026', sha: 'f6268170', changes: [
    'Tshivenda and Xitsonga roof-water lessons show marked drafts beside exact English.',
    'Both roof-water quizzes retain safety checks; difficult terms remain English.',
    'Sesotho roof-water wording and Xitsonga dam assessments are clearer for review.',
  ], tour: [
    { title: 'Review the regional Water lessons', where: 'Study → Water Harvesting → lessons 2–3',
      href: '/student',
      detail: 'Compare marked drafts with English and try the quizzes. Silent slides stay available.' },
  ] },
  { when: '2 October 2026', sha: '4863cbf0', changes: [
    'Printed crop plans start with crop pictures across the months and larger job sheets.',
    'Banana, hives and coops stay on the print while local food dates are unconfirmed.',
    'Confirm missed sowings. Shared-bed jobs show their area; seed weights use sourced rates.',
    'Tree and animal food months use your local confirmations, kept on this device.',
  ], tour: [
    { title: 'Print the crop picture calendar', where: 'Crop plan → Take this plan with you',
      href: '/facilitator/crops',
      detail: 'Check local food months, then print the picture calendar and monthly tick-off jobs.' },
  ] },
  { when: '2 October 2026', sha: '434cd435', changes: [
    'Sesotho and Xitsonga now show marked Water L2 body drafts beside exact English.',
    'The Xitsonga title, picture text, key points and quizzes remain English pending review.',
    'The Sesotho dam quiz keeps the spillway-clear instruction beside exact English.',
  ], tour: [
    { title: 'Read the Sesotho and Xitsonga dam drafts', where: 'Study → Water Harvesting → lesson 2',
      href: '/student',
      detail: 'Compare both marked nine-paragraph bodies with English; exact holds remain for review.' },
  ] },
  { when: '2 October 2026', sha: 'a33dd6de', changes: [
    'Tshivenda Water lesson 2 now has nine marked body paragraphs beside exact English.',
    'Both quizzes show marked drafts; difficult design terms and English holds stay clear.',
  ], tour: [
    { title: 'Review the Tshivenda dam lesson', where: 'Study → Water Harvesting → lesson 2',
      href: '/student',
      detail: 'Read beside English and try both quizzes. Qualified design and safety checks remain.' },
  ] },
  { when: '2 October 2026', sha: '44f60f72', changes: [
    'Tshivenda Water lesson 1 now has eight marked paragraphs beside exact English.',
    'The Xitsonga water draft keeps possible infiltration and all site-check cautions.',
  ], tour: [
    { title: 'Read the regional water drafts', where: 'Study → Water Harvesting → lesson 1',
      href: '/student',
      detail: 'Read beside English. Difficult design terms and checks before digging stay clear.' },
  ] },
  { when: '2 October 2026', sha: '6429188d', changes: [
    'Sesotho Water lesson 1 now has eight marked body paragraphs and both quiz questions.',
    'Exact English stays beside the drafts; difficult water-design terms stay English.',
  ], tour: [
    { title: 'Read the Sesotho water draft', where: 'Study → Water Harvesting → lesson 1',
      href: '/student',
      detail: 'Read the body and questions beside English. Site checks before digging stay clear.' },
  ] },
  { when: '2 October 2026', sha: '3ed49c3c', changes: [
    'Soil lessons 2 and 3 now have marked Xitsonga key-point and quiz drafts.',
    'Tshivenda Soil lesson 3 questions now have marked drafts beside exact English.',
  ], tour: [
    { title: 'Review the soil questions', where: 'Study → Soil Health → lessons 2 and 3',
      href: '/student',
      detail: 'Read the drafts and answer feedback beside English. Technical terms stay English.' },
  ] },
  { when: '2 October 2026', sha: '750e1ab8', changes: [
    'Tshivenda and Xitsonga Soil lesson 1 now show marked key-point and quiz drafts.',
    'Exact English stays beside the drafts; difficult technical terms remain in English.',
  ], tour: [
    { title: 'Review the regional soil questions', where: 'Study → Soil Health → lesson 1',
      href: '/student',
      detail: 'Read the key points and both quizzes beside English, including answer feedback.' },
  ] },
  { when: '2 October 2026', sha: '95e1978e', changes: [
    'Tshivenda and Xitsonga Soil lesson 3 now show complete marked body drafts.',
    'Exact English stays beside them, with difficult terms and safety wording retained.',
  ], tour: [
    { title: 'Read the regional soil-cover drafts', where: 'Study → Soil Health → lesson 3', href: '/student',
      detail: 'Read all 13 paragraphs beside English. Slides, audio and answer choices are unchanged.' },
  ] },
  { when: '2 October 2026', sha: '497f513b', changes: [
    'Tshivenda compost key points and both quizzes now show marked drafts beside English.',
    'The Xitsonga compost body now has 12 marked paragraphs with technical English retained.',
  ], tour: [
    { title: 'Review the regional compost drafts', where: 'Study → Soil Health → lesson 2', href: '/student',
      detail: 'Read Xitsonga or answer the Tshivenda quizzes. Exact English stays beside each draft.' },
  ] },
  { when: '2 October 2026', sha: '81334c53', changes: [
    'Tshivenda Soil lesson 2 now has a complete marked compost body draft.',
    'Difficult technical English remains beside the exact English source.',
  ], tour: [
    { title: 'Read the Tshivenda compost draft', where: 'Study → Soil Health → lesson 2', href: '/student',
      detail: 'Read all 12 unreviewed paragraphs beside English. Slides and audio are unchanged.' },
  ] },
  { when: '2 October 2026', sha: 'cd2d24df', changes: [
    'Sesotho Soil lesson 3 now has a complete marked body and assessment draft.',
    'Exact English remains beside the draft, with difficult technical terms retained.',
  ], tour: [
    { title: 'Read the Sesotho soil-cover draft', where: 'Study → Soil Health → lesson 3', href: '/student',
      detail: 'Read the unreviewed mulch and worm-bin lesson beside English, including safety feedback.' },
  ] },
  { when: '2 October 2026', sha: '4a20403c', changes: [
    'The Xitsonga Soil Health lesson 1 body now has a marked machine draft.',
    'Difficult jar and soil terms stay in English beside the exact English source.',
  ], tour: [
    { title: 'Read the Xitsonga soil body draft', where: 'Study → Soil Health → lesson 1', href: '/student',
      detail: 'Choose Xitsonga to read the marked 12-paragraph body beside exact English.' },
  ] },
  { when: '2 October 2026', sha: 'fa529c13', changes: [
    'Sesotho Soil L2 adds marked compost question, feedback and key point drafts.',
    'Exact English stays beside them; answer choices and order are preserved.',
  ], tour: [
    { title: 'Review the Sesotho compost assessment drafts', where: 'Study → Soil Health → lesson 2', href: '/student',
      detail: 'Choose Sesotho. Read the key point, compost question and explanations beside English. This is an unreviewed machine draft; lesson media are unchanged.' },
  ] },
  { when: '2 October 2026', sha: 'c13382d2', changes: [
    'Soil Health lesson 1 now shows its complete Tshivenda body as a marked draft.',
    'Jar and soil terms remain in English where needed, beside the exact English source.',
  ], tour: [
    { title: 'Read the Tshivenda soil body draft', where: 'Study → Soil Health → lesson 1', href: '/student',
      detail: 'Choose Tshivenda. The unreviewed body appears beside its exact English source. This update covers the body only; the lesson questions, key points and media remain as they were.' },
  ] },
  { when: '1 October 2026', sha: 'e1bdb1d1', changes: [
    'Sesotho Soil Health lessons 1 and 2 now show marked body drafts.',
    'The first soil-jar question also has a marked draft.',
  ], tour: [
    { title: 'Read the Sesotho soil drafts', where: 'Study → Soil Health → lessons 1 and 2', href: '/student',
      detail: 'Choose Sesotho. The body and first jar question are unreviewed drafts beside exact English; technical terms stay English.' },
  ] },
  { when: '1 October 2026', sha: '4d054145', changes: [
    'Soil Health lesson 1 now shows the remaining Sesotho body paragraphs as marked drafts.',
    'Jar and soil terms remain in English where needed, beside the exact English source.',
  ], tour: [
    { title: 'Read the Sesotho soil lesson draft', where: 'Study → Soil Health → lesson 1', href: '/student',
      detail: 'Choose Sesotho. The lesson body and jar summary are unreviewed drafts shown beside their exact English source.' },
  ] },
  { when: '1 October 2026', sha: '8bd7b4b6', changes: [
    'The zones and sectors lesson now has complete marked Tshivenda and Xitsonga text drafts.',
  ], tour: [
    { title: 'Read zones and sectors in your language', where: 'Study → Introduction → lesson 3', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga. Read the three paragraphs, key points and both quizzes beside their exact English source. Technical terms and compass names remain English where needed; facilitator review is pending.' },
  ] },
  { when: '1 October 2026', sha: 'de1a7538', changes: [
    'Tshivenda and Xitsonga principles key points and quizzes now have marked drafts.',
  ], tour: [
    { title: 'Try the regional principles questions', where: 'Study → Introduction → lesson 2', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga. Read the four key points and both questions with their exact English source. Difficult technical terms remain English; facilitator review is pending.' },
  ] },
  { when: '1 October 2026', sha: 'ea414f48', changes: [
    'The principles body now has complete marked Tshivenda and Xitsonga drafts.',
  ], tour: [
    { title: 'Read the regional principles drafts', where: 'Study → Introduction → lesson 2', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga. All three body paragraphs have a marked draft beside the exact English source; difficult technical terms remain English. Facilitator review is pending.' },
  ] },
  { when: '1 October 2026', sha: '77b07754', changes: [
    'Crop calendar: vegetables, staple crops, fruit and animal products each get a section.',
    'A section that is switched off says so, with one tap to show it again.',
    'Food chart: month on top, count under the bar; on a phone the blank left strip is gone.',
  ], tour: [
    { title: 'See the four sections', where: 'Crop plan → calendar', href: '/facilitator/crops',
      detail: 'Scroll the calendar. Vegetables, Staple crops, Fruit, nuts & berries and Animal products each have a band.' },
    { title: 'Read the food chart', where: 'Crop plan → Food, field & value → Availability', href: '/facilitator/crops',
      detail: 'Each month name heads its bar and the crop count sits under it. Tap a month for detail.' },
  ] },
  { when: '1 October 2026', sha: 'f0784645', changes: [
    'Sesotho principles key points and quizzes now have marked drafts.',
  ], tour: [
    { title: 'Try the principles questions', where: 'Study → Introduction → lesson 2', href: '/student',
      detail: 'Choose Sesotho. Read the four key points and both questions with their exact English source. Difficult technical terms remain English; facilitator review is pending.' },
  ] },
  { when: '1 October 2026', sha: 'cde1191d', changes: [
    'Sesotho principles lesson adds the remaining marked body draft.',
  ], tour: [
    { title: 'Read the principles draft', where: 'Study → Introduction → lesson 2', href: '/student',
      detail: 'Choose Sesotho. Read the complete body draft beside its English source; principle names and technical terms remain in English.' },
  ] },
  { when: '1 October 2026', sha: 'fd0cee55', changes: [
    'Sesotho ethics lesson adds the remaining marked draft paragraphs.',
  ], tour: [
    { title: 'Read the ethics draft', where: 'Study → Introduction → lesson 1', href: '/student',
      detail: 'Choose Sesotho. The lesson body is a complete unreviewed draft with the exact English source alongside it; technical terms remain in English.' },
  ] },
  { when: '1 October 2026', sha: '48333384', changes: [
    'Market lesson 3 adds marked tool-sharing drafts in three languages.',
  ], tour: [
    { title: 'Compare the community lesson', where: 'Study → Market Gardening → lesson 3', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Three tool-sharing paragraphs are unreviewed drafts; seed, selling and quiz guidance stays in English.' },
  ] },
  { when: '1 October 2026', sha: '8a1047f8', changes: [
    'Introduction adds four Xitsonga and Tshivenda draft prompts.',
  ], tour: [
    { title: 'Compare the silent Introduction slides', where: 'Study → Introduction', href: '/student',
      detail: 'Choose Xitsonga for slides 3, 7 and 8, or Tshivenda for slide 3. English guidance stays visible, and English narration is optional.' },
  ] },
  { when: '1 October 2026', sha: 'a722fc6d', changes: [
    'Study cards now show when an English module contains regional lesson drafts.',
  ], tour: [
    { title: 'Find the regional lesson drafts', where: 'Study → course modules', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga. An English module card names the number of available lesson drafts without presenting the whole module as translated.' },
  ] },
  { when: '1 October 2026', sha: '7c0d147c', changes: [
    'Soil Health adds marked Sesotho and Xitsonga winter wind and storm text.',
    'Other Soil Health guidance stays in English; the regional decks remain silent.',
  ], tour: [
    { title: 'Compare the seasonal soil risks', where: 'Study → Soil Health → lesson 3', href: '/student',
      detail: 'Choose Sesotho or Xitsonga. Three draft paragraphs appear beside the exact English source; other soil guidance remains in English.' },
  ] },
  { when: '1 October 2026', sha: '40a6f825', changes: [
    'Vegetables adds three marked Tshivenda sentences beside the English lesson.',
    'Introduction and Seeds add Sesotho descriptions of their lesson pictures.',
  ], tour: [
    { title: 'Compare the new Study drafts', where: 'Study → Vegetables L3, Introduction L3 or Seeds L3', href: '/student',
      detail: 'Choose Tshivenda for Vegetables L3 or Sesotho for the two pictured lessons. The exact English source remains visible and the drafts await local review.' },
  ] },
  { when: '1 October 2026', sha: '266b2265', changes: [
    'Study course cards now show more Tshivenda and Xitsonga headings in the selected language.',
    'Unreviewed drafts keep English farming guidance where needed.',
  ], tour: [
    { title: 'Check regional Study cards', where: 'Study → course modules', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga. Compare category headings and the Xitsonga ready/module labels; some course text remains in English pending language review.' },
  ] },
  { when: '1 October 2026', sha: '72de4cc1', changes: [
    'Study slides now label the silent-reading choice in Sesotho, Tshivenda and Xitsonga.',
    'Slide zoom and some playback controls also use those languages.',
  ], tour: [
    { title: 'Read a regional Study deck silently', where: 'Study → Introduction → lesson 1', href: '/student', detail: 'Choose Sesotho, Tshivenda or Xitsonga. The no-narration choice is a marked language draft; the slide deck stays silent unless you select English source audio.' },
  ] },
  { when: '1 October 2026', sha: 'bb21cd90', changes: [
    'IsiZulu Study slides can now be read without narration.',
    'Study diagram buttons and loading errors also use isiZulu.',
  ], tour: [
    { title: 'Check isiZulu Study controls', where: 'Study → Introduction → lesson 1', href: '/student',
      detail: 'Choose isiZulu. The diagram button and silent slide choice use isiZulu; the English source teaching remains available where needed.' },
  ] },
  { when: '1 October 2026', sha: 'b0cd9613', changes: [
    'Introduction adds four marked Xitsonga and Tshivenda slide sentences.',
    'The exact English source remains visible; technical field instructions stay in English.',
  ], tour: [
    { title: 'Compare the Introduction slides', where: 'Study → Introduction → slides 2, 3, 16 and 20', href: '/student',
      detail: 'Choose Xitsonga for slides 2, 3 and 20, or Tshivenda for slide 16. The new draft sentences sit beside exact English. The deck is silent unless you choose English narration.' },
  ] },
  { when: '1 October 2026', sha: '26cfbd08', changes: [
    'Food Forest adds marked regional descriptions for several illustrated planting layers.',
    'Uncertain terms stay in English. These slides have no regional narration.',
  ], tour: [
    { title: 'Compare the Food Forest layers', where: 'Study → Food Forest → slide 5', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. The new unreviewed descriptions appear beside the exact English source; other layers still show English.' },
  ] },
  { when: '1 October 2026', sha: '068c4cf9', changes: [
    'Study adds marked regional headings on field and learning-outcome slides.',
    'Farming and water instructions remain beside their exact English source.',
  ], tour: [
    { title: 'Check the regional Study headings', where: 'Study → Water Harvesting → slide 2', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. The heading is an unreviewed draft; the technical lesson text stays in English.' },
  ] },
  { when: '1 October 2026', sha: 'c0dd57f4', changes: [
    'Soil Health adds marked Sesotho, Tshivenda and Xitsonga cover and erosion slides.',
    'One unclear Tshivenda storm line stays in English; these slides remain silent.',
  ], tour: [
    { title: 'Compare the soil cover slides', where: 'Study → Soil Health & Composting → slides 15 and 18', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. The new unreviewed drafts sit beside the exact English source; the deck has no regional narration.' },
  ] },
  { when: '1 October 2026', sha: '4495d6a4', changes: [
    'Soil Health picture description now matches the soil layers, worms and jar.',
  ], tour: [
    { title: 'Check the Soil Health picture', where: 'Study → Soil Health & Composting → lesson 1', href: '/student',
      detail: 'The image description now matches the soil cross-section and jar. The lesson and quiz wording has not changed.' },
  ] },
  { when: '1 October 2026', sha: 'c7b4286c', changes: [
    'Study removes a reviewer checklist from an isiZulu learner lesson.',
    'Three Tshivenda soil concepts now show marked drafts beside English.',
  ], tour: [
    { title: 'Read the Tshivenda soil concepts', where: 'Study → Soil Health & Composting → lesson 1', href: '/student',
      detail: 'Choose Tshivenda to compare three marked soil key points with their exact English source. The image description, diagnostic advice and quiz remain in English.' },
  ] },
  { when: '1 October 2026', sha: 'b4d86dd9', changes: [
    'Study adds marked farm-record drafts in Sesotho, Tshivenda and Xitsonga.',
    'Compost, pricing, crop choices and quizzes stay in English.',
  ], tour: [
    { title: 'Compare the farm-record lesson', where: 'Study → Market Gardening & Community → lesson 1', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Read the marked harvest-record lines beside the exact English source.' },
  ] },
  { when: '30 September 2026', sha: 'a77b4a20', changes: [
    'Study adds marked Sesotho drafts for Market Gardening lesson 3.',
    'Seed permissions and selling-return guidance stay paired with exact English.',
    'Tshivenda Introduction holds uncertain wind-direction and field steps in English.',
  ], tour: [
    { title: 'Compare the Sesotho community lesson', where: 'Study → Market Gardening & Community → lesson 3', href: '/student',
      detail: 'Read the marked image description, heading, key points and prompts beside their exact English source.' },
    { title: 'Check the Tshivenda wind lesson', where: 'Study → Introduction → lesson 3', href: '/student',
      detail: 'The field instructions and direction-dependent quiz remain exact English until a fluent review.' },
  ] },
  { when: '30 September 2026', sha: '8a8c5b23', changes: [
    'Study adds soil observation and harvest record drafts in Sesotho, Tshivenda and Xitsonga.',
    'Food Forest adds one Xitsonga plant check; technical guidance stays in English.',
  ], tour: [
    { title: 'Compare soil and record slides', where: 'Study → Soil Health and Market Gardening', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Read the marked drafts beside exact English; regional slides remain silent.' },
    { title: 'Compare the Xitsonga Food Forest draft', where: 'Study → Food Forest', href: '/student',
      detail: 'Choose Xitsonga to see the unreviewed plant-checking sentence beside its exact English source.' },
  ] },
  { when: '30 September 2026', sha: '55bcd6ff', changes: [
    'Study adds marked Food Forest closing steps and more Market Gardening record lines.',
    'The follow-up checks and uncertain farming advice stay paired with exact English.',
  ], tour: [
    { title: 'Compare the new closing steps and records', where: 'Study → Food Forest and Market Gardening', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Read the marked drafts beside the unchanged English source; regional slides have no narration.' },
  ] },
  { when: '30 September 2026', sha: '92da51e3', changes: [
    'Study adds Tshivenda lines for observing wind and rain on a farm.',
    'Other site and crop-health guidance remains in English beside the marked drafts.',
  ], tour: [
    { title: 'Compare the new Tshivenda lines', where: 'Study → Introduction and Reading the Landscape', href: '/student',
      detail: 'Choose Tshivenda to compare the marked observation lines with their English source.' },
  ] },
  { when: '30 September 2026', sha: '00bca002', changes: [
    'Study adds food forest and farm record lines in Sesotho, Tshivenda and Xitsonga.',
    'Unreviewed care and market text stays beside its English source.',
  ], tour: [
    { title: 'Compare the new Study lines', where: 'Study → Food Forest and Market Gardening', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. The marked text appears beside its English source; the new Xitsonga Food Forest lesson keeps its other fields in English.' },
  ] },
  { when: '30 September 2026', sha: '2713e4e0', changes: [
    'Study adds a few more regional drafts about rain, seed sharing and crop resilience.',
    'Uncertain water, seed and farming guidance stays in English beside the marked drafts.',
  ], tour: [
    { title: 'Compare the new Study lines', where: 'Study → Water Harvesting, Seeds and Vegetables', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Compare the unreviewed lines with exact English; regional decks open with No narration.' },
  ] },
  { when: '30 September 2026', sha: 'd26f49a7', changes: [
    'Study adds regional drafts on selling surplus and plant layers.',
    'Uncertain prices, plant identity and care advice stay in English.',
  ], tour: [
    { title: 'Compare the new Study drafts', where: 'Study → Market Gardening, Food Forest and Plant Guilds', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. The marked draft text is paired with exact English; regional slides open with No narration.' },
  ] },
  { when: '30 September 2026', sha: 'a1d5a2db', changes: [
    'Study adds more Sesotho, Tshivenda and Xitsonga text about beds, soil and reading a site.',
    'Uncertain farming and earthworks advice stays in English beside the drafts.',
  ], tour: [
    { title: 'Read the new Study drafts', where: 'Study → Vegetables, Soil Health and Reading the Landscape', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Compare the unreviewed text with exact English; regional decks open with No narration.' },
  ] },
  { when: '30 September 2026', sha: '6d3152ac', changes: [
    'Food Forest and Plant Guilds add more Sesotho and Xitsonga site-care drafts.',
    'Uncertain cutting and material advice remains in English beside the marked text.',
  ], tour: [
    { title: 'Read and compare site care', where: 'Study → Food Forest and Plant Guilds', href: '/student',
      detail: 'Choose Sesotho or Xitsonga. The new AI drafts show exact English alongside them; regional slides open with No narration.' },
  ] },
  { when: '30 September 2026', sha: '9834b317', changes: [
    'Plant Guilds and Food Forest add more Sesotho, Tshivenda and Xitsonga lesson drafts.',
    'Uncertain care wording stays in English beside the marked drafts.',
  ], tour: [
    { title: 'Compare plant lessons', where: 'Study → Plant Guilds and Food Forest', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Read the unreviewed local-language concepts beside exact English; regional slides can be read with No narration.' },
  ] },
  { when: '30 September 2026', sha: '3a0e346e', changes: [
    'Study adds more Sesotho and Xitsonga controls, and a Tshivenda Design Studio link.',
    'Market Gardening adds a few record-keeping prompts in local languages beside English.',
  ], tour: [
    { title: 'Read a farm record', where: 'Study → Market Gardening & Community → lesson 1', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. New draft lines are paired with exact English; farming and price advice remains in English where wording is uncertain.' },
  ] },
  { when: '30 September 2026', sha: '1e670dcb', changes: [
    'Market Gardening adds more Sesotho, Tshivenda and Xitsonga slide text.',
    'Farm records show English beside drafts; sensitive advice stays English.',
  ], tour: [
    { title: 'Try a farm record', where: 'Study → Market Gardening & Community → slides 11–20', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. The new AI drafts are unreviewed and paired with exact English; choose No narration to read at your own pace.' },
  ] },
  { when: '30 September 2026', sha: '44296706', changes: [
    'Market Gardening adds more Sesotho, Tshivenda and Xitsonga text on silent slides.',
    'Price, planting and local trading advice stays in English beside the unreviewed drafts.',
  ], tour: [
    { title: 'Read a farm record', where: 'Study → Market Gardening & Community → slides 1–10', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Course and recordkeeping drafts are paired with exact English; the slides play without narration by default.' },
  ] },
  { when: '30 September 2026', sha: 'a83e35f8', changes: [
    'Seeds adds regional reflection drafts near the end of the silent slides.',
    'Exact English and seed-handling instructions remain beside them.',
  ], tour: [
    { title: 'Read the seed exchange', where: 'Study → Seeds and Seed Sovereignty → slides 22–24', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Eight short drafts are paired with exact English; uncertain seed advice stays English.' },
  ] },
  { when: '30 September 2026', sha: '1ed267a1', changes: [
    'Study names regional slides and narration choices.',
    'English lessons no longer mislabel regional slides.',
  ], tour: [
    { title: 'Check a lesson language', where: 'Study → open a Sesotho, Tshivenda or Xitsonga lesson', href: '/student',
      detail: 'The notice names the slide and narration choices separately; source-paired drafts remain marked unreviewed.' },
  ] },
  { when: '30 September 2026', sha: '1d36f255', changes: [
    'Food Forest adds two Sesotho pattern explanations in the lesson and silent slide.',
    'Technical terms stay in English beside the unreviewed draft and exact source.',
  ], tour: [
    { title: 'Compare a layered food forest', where: 'Study → Food Forest Design → lesson 1 and slide 4', href: '/student',
      detail: 'Choose Sesotho. Two forest-pattern sentences now match in the lesson and silent slide; planting and species advice stays English.' },
  ] },
  { when: '30 September 2026', sha: '2f58cffb', changes: [
    'Soil Health adds Sesotho, Tshivenda and Xitsonga observation drafts.',
    'Treatment and weather guidance stays English beside the silent draft slides.',
  ], tour: [
    { title: 'Compare Soil Health observations', where: 'Study → Soil Health → slides 2, 5, 14 and 20', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Screened observations are visibly unreviewed and paired with exact English; remaining instructions stay English.' },
  ] },
  { when: '30 September 2026', sha: 'ecbdaf15', changes: [
    'Squashes & melons is its own crop-mix switch, apart from tomatoes and peppers.',
    'Save your crop mix for a map; auto-suggest starts from it every time you plan there.',
    'Fruit and animal products show as bars across their months, like bed plantings.',
  ], tour: [
    { title: 'Save your crop mix', where: 'Crop plan → Auto-suggest → Optional: change the recommended crop mix', href: '/facilitator/crops',
      detail: 'Switch off Herbs or Squashes & melons, then tap Save this crop mix for this map. Reset to recommended forgets it.' },
    { title: 'Read the fruit bars', where: 'Crop plan → bed calendar → Fruit, nuts & berries', href: '/facilitator/crops',
      detail: 'Each tree kind on your map has its own bar over its picking months. Hover or tap a bar for the plants and months.' },
  ] },
  { when: '30 September 2026', sha: '289676a6', changes: [
    'Landscape Study adds Sesotho, Tshivenda and Xitsonga drafts on silent slides.',
    'Exact English sits beside each draft; technical land and water guidance stays English.',
  ], tour: [
    { title: 'Compare the landscape opening slides', where: 'Study → Reading the Landscape → slides 1–3', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. The slides show bounded draft text beside exact English, with no regional narration selected.' },
  ] },
  { when: '30 September 2026', sha: 'a83b9838', changes: [
    'Crop mix splits herbs, less common crops and cover crops into their own switches.',
    'One ticked vine no longer takes over a single bed; the other crops still get planted.',
    'Honey shows in the bed calendar without months, with recorded SA honey flows on hover.',
  ], tour: [
    { title: 'Switch off herbs or cover crops', where: 'Crop plan → Auto-suggest → Optional: change the recommended crop mix', href: '/facilitator/crops',
      detail: 'Turn off Herbs, Less common crops or Cover crops and suggest again. Those crops are left out.' },
    { title: 'Hover the honey line', where: 'Crop plan → bed calendar → Animals row', href: '/facilitator/crops',
      detail: 'With a hive for honey on the map, hover "recorded flows" to see each flow and its source.' },
  ] },
  { when: '30 September 2026', sha: 'd488b7db', changes: [
    'Introduction adds six short Tshivenda and Xitsonga reflections on silent slides.',
    'Each unreviewed draft sits beside exact English; water and field guidance stays English.',
  ], tour: [
    { title: 'Compare the Introduction reflections', where: 'Study → Introduction to Permaculture → slides 2, 8, 11, 17 and 20', href: '/student',
      detail: 'Choose Tshivenda for slides 8, 17 and 20, or Xitsonga for slides 2, 11 and 17. No regional narration is selected; English audio remains an optional choice.' },
  ] },
  { when: '30 September 2026', sha: 'cd04623c', changes: [
    'Plant Guilds adds unreviewed observation prompts in Sesotho, Tshivenda and Xitsonga.',
    'Plant-care checks stay English; English narration remains a separate choice.',
  ], tour: [
    { title: 'Compare Plant Guilds observation prompts', where: 'Study → Plant Selection & Guilds → slides 46–47', href: '/student',
      detail: 'Choose a regional language to compare marked observation drafts with the exact English source.' },
  ] },
  { when: '29 September 2026', sha: 'a6afc841', changes: [
    'Vegetables Study adds regional harvest-gap drafts and activity headings.',
    'Silent slides pair each unreviewed draft with English; field steps stay English.',
  ], tour: [
    { title: 'Compare the Vegetables slides', where: 'Study → Vegetables and Staple Crops → slides 2, 3, 17 and 18', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Slide 2 shows bounded unreviewed drafts; slides 3, 17 and 18 add short headings. The full English source remains beside each draft. No regional narration is selected.' },
  ] },
  { when: '29 September 2026', sha: 'b6fca276', changes: [
    'Food Forest adds regional care and local-plant headings on silent slides 8 and 13.',
    'Unreviewed drafts sit beside English; planting and grassland guidance stays English.',
  ], tour: [
    { title: 'Compare the Food Forest slides', where: 'Study → Food Forest Design → slides 8 and 13', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. New headings are visibly unreviewed and paired with exact English. Sesotho and Tshivenda also show a short habitat draft; planting and healthy-grassland guidance remains English.' },
  ] },
  { when: '29 September 2026', sha: '19d4fb26', changes: [
    'Seeds adds community-sharing prompts in Sesotho, Tshivenda and Xitsonga.',
    'Drafts stay beside English; seed-selection advice stays in English.',
  ], tour: [
    { title: 'Compare the Seeds community slides', where: 'Study → Seeds and Seed Sovereignty → slides 6–7', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Slides 6–7 show unreviewed household and sharing drafts beside exact English. Seed genetics and selection guidance remain in English.' },
  ] },
  { when: '29 September 2026', sha: '43e5f5f3', changes: [
    'Food Forest opens with more Sesotho study prompts on three silent slides.',
    'Unreviewed drafts sit beside English. Planting guidance stays in English.',
  ], tour: [
    { title: 'Compare the Food Forest opening', where: 'Study → Food Forest Design → slides 1–3', href: '/student',
      detail: 'Choose Sesotho. The first three silent slides pair the new opening drafts with exact English. Detailed planting advice remains in English.' },
  ] },
  { when: '29 September 2026', sha: '81cdc282', changes: [
    'Introduction adds family-priority and food reflections in Tshivenda and Xitsonga.',
    'The farm-purpose sentence and other advice stay in English beside each draft.',
  ], tour: [
    { title: 'Compare the People Care example', where: 'Study → Introduction to Permaculture → slide 5', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga. Read the family-priority and household-food questions beside their exact English source. The farm-purpose sentence and Fair Share examples remain in English.' },
  ] },
  { when: '29 September 2026', sha: 'ccf8cec0', changes: [
    'Small Livestock shows unreviewed Xitsonga module and bee-lesson labels.',
    'Animal-care and pollination guidance stays in English.',
  ], tour: [
    { title: 'Check the Xitsonga livestock labels', where: 'Study → Small Livestock Integration', href: '/student',
      detail: 'Choose Xitsonga in Study. Compare the marked module and L2 labels with their English source.' },
  ] },
  { when: '29 September 2026', sha: '864dd861', changes: [
    'Introduction to Permaculture adds three Tshivenda and Xitsonga reflection drafts.',
    'Each draft stays beside English; the slides remain silent and unreviewed.',
    'Slide 17 shows a farm walk instead of the zone-circle picture.',
  ], tour: [
    { title: 'Compare the Introduction drafts', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga and read slides 2, 4 and 17. The short unreviewed drafts stay beside the exact English source. No regional narration is included.' },
  ] },
  { when: '29 September 2026', sha: '4db18c3f', changes: [
    'Market Gardening L1 adds unreviewed harvest and season-end record-keeping drafts.',
    'Other instructions stay in English beside the exact source.',
  ], tour: [
    { title: 'Compare the Market Gardening record-keeping drafts', where: 'Study → Market Gardening & Community → lesson 1', href: '/student',
      detail: 'Choose Xitsonga or Tshivenda and open lesson 1. The new sentences are marked unreviewed beside exact English. Other record-keeping steps and business guidance stay in English.' },
  ] },
  { when: '29 September 2026', sha: '090437e2', changes: [
    'Pawpaw now shows in the bed calendar, April to January, from the KZN fruit guide.',
    'Honey still does not show: no source yet gives honey harvest months. The note says so.',
  ], tour: [
    { title: 'Find pawpaw in the calendar', where: 'Crop plan → bed calendar', href: '/facilitator/crops',
      detail: 'With a pawpaw on your design map, the Fruit, nuts & berries row shows it from April to January. February and March stay empty: the guide says the season runs April to January, busiest September to November.' },
    { title: 'Check the honey note', where: 'Crop plan → bed calendar', href: '/facilitator/crops',
      detail: 'With a hive on your map set to honey, the Animal products row still has no honey months. The line under it says why: no source we have read gives the months honey is taken off.' },
  ] },
  { when: '29 September 2026', sha: 'e8be1de8', changes: [
    'The bed calendar has Fruit, nuts & berries and Animal products rows under your beds.',
    'Each month shows the fruit, nut or egg itself. Hover or tap it for a written list.',
    'Crops you pick by name, like pumpkin, now get a bed, or the plan says why they cannot.',
    'Strawberry, blueberry, raspberry and Cape gooseberry are in the design species picker.',
  ], tour: [
    { title: 'See the food forest by month', where: 'Crop plan → bed calendar', href: '/facilitator/crops',
      detail: 'Under the beds, Fruit, nuts & berries shows what your trees and bushes give each month, and Animal products shows eggs, milk or fish. Hover or tap a month for the written list. Plants drawn as proposed are faded and marked not cropping yet.' },
    { title: 'Check a crop you chose', where: 'Crop plan → Auto-suggest a plan', href: '/facilitator/crops',
      detail: 'Name pumpkin, groundnuts, amadumbe or bambara. Pumpkin gets a bed to itself even with vines kept out of beds. A crop with no sowing month on your farm\'s calendar, like amadumbe in a hard-frost area, gets a note saying so.' },
    { title: 'Add a berry to your design', where: 'Design → Pick species', href: '/design',
      detail: 'On a Fynbos or Grassland site, tap Pick species: strawberry, blueberry, raspberry and Cape gooseberry sit with the fruit and shrubs, most with sourced South African picking months. They are marked not yet reviewed.' },
  ] },
  { when: '29 September 2026', sha: 'd833f08d', changes: [
    'Water Harvesting has silent Sesotho, Tshivenda and Xitsonga draft slides.',
    'Only one rainfall sentence is drafted; water and safety instructions stay English.',
    'English narration is optional; regional wording still needs local review.',
  ], tour: [
    { title: 'Read the Water Harvesting slides', where: 'Study → Water Harvesting', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. Every slide keeps the exact English source; one rainfall sentence is an unreviewed draft. English narration is optional.' },
  ] },
  { when: '29 September 2026', sha: '1e495413', changes: [
    'Small Livestock has silent Sesotho, Tshivenda and Xitsonga slides.',
    'Draft words sit beside English; animal-care advice needing review stays English.',
    'Download slides to read offline. English narration is optional.',
  ], tour: [
    { title: 'Read the Small Livestock slides', where: 'Study → Small Livestock Integration', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga. The unreviewed draft slides retain source pictures and English wording; use Next to read at your own pace.' },
  ] },
  { when: '29 September 2026', sha: 'a835dc28', changes: [
    'Food availability now shows fruit trees and animal products as picture trays.',
    'Each chart names this month (Now) and the year, so you know which column is which.',
    'The crop-plan PDF has a new Food availability page with the same pictures.',
  ], tour: [
    { title: 'Read the availability chart', where: 'Crop plan → Food availability', href: '/facilitator/crops',
      detail: 'Under the fresh and stored veg trays, a green tray shows the fruit trees in season and an ochre tray shows eggs, milk, fish and other animal food. The first column says Now, and each January shows its year.' },
    { title: 'Print what there is to eat', where: 'Crop plan → Download PDF → Food availability', href: '/facilitator/crops',
      detail: 'A landscape page shows twelve months from now with the veg, tree and animal pictures, how much bed space each month uses, and a key naming every picture. Trees or animals you switched off on screen stay off the paper.' },
  ] },
  { when: '29 September 2026', sha: '1fdb6fa1', changes: [
    'Seeds slides 5–9 add Sesotho, Tshivenda and Xitsonga draft prompts beside English.',
    'The dry-seed and ten-seed stills now match their lessons in silent reading mode.',
    'Seed science stays in English where wording needs review. Regional decks remain silent.',
  ], tour: [
    { title: 'Compare the Seeds prompts', where: 'Study → Seeds and Seed Sovereignty', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga and open slides 5–9. Draft text is marked unreviewed; held technical advice stays in English. The slide-only download works without narration.' },
  ] },
  { when: '29 September 2026', sha: '0b83fcbb', changes: [
    'The crop-plan PDF was checked at eight sites across South Africa and tidied.',
    'A first-year gap is no longer called yearly when next year\'s crops fill it.',
    'Buying lists group beds (Beds 2, 4, 8, 9); the workload chart has round steps.',
  ], tour: [
    { title: 'Read the gap notes', where: 'Crop plan → Download PDF → page 2', href: '/facilitator/crops',
      detail: 'Under Ground with no new sowing, a first-year gap only is bare this year and filled from next year. A first-year rest repeats every year unless you change the plan.' },
    { title: 'Check the buying list', where: 'Crop plan → Download PDF → Seed and seedling buying schedule', href: '/facilitator/crops',
      detail: 'Each line names its beds in order, grouped as Beds 2, 4, 8, 9. The crop-code key under the bed calendar lists only the colours your plan uses.' },
  ] },
  { when: '29 September 2026', sha: '0b83fcbb', changes: [
    'Parsley, sorghum, bambara, sweetcorn and cowpea now have recommended prices.',
    'A recommended price is an average of prices found; its badge says so.',
  ], tour: [
    { title: 'See a recommended price', where: 'Prices → Cowpea', href: '/prices',
      detail: 'Open cowpea, sorghum, bambara groundnut, sweetcorn or parsley. The badge reads Recommended price — average of prices found, with the date the prices were collected. Confirm it locally before you agree a price.' },
    { title: 'Count them in your plan', where: 'Crop plan → Plan-cycle value', href: '/facilitator/crops',
      detail: 'Plant one of the five crops and it now counts in the value figures. Under Review and edit price assumptions its badge says recommended price, and you can type your own local price.' },
  ] },
  { when: '29 September 2026', sha: 'a0f103d1', changes: [
    'Seeds now has silent Sesotho, Tshivenda and Xitsonga slide decks for review.',
    'Early drafts pair with English; later technical steps remain English.',
  ], tour: [
    { title: 'Compare the Seeds slides', where: 'Study → Seeds and Seed Sovereignty', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga and open the slides. The first three are marked unreviewed drafts; later technical steps show English holds. The slide-only offline pack needs no narration.' },
  ] },
  { when: '29 September 2026', sha: '3216aa11', changes: [
    'Seeds lesson 1 has more Sesotho, Tshivenda and Xitsonga draft teaching beside English.',
    'Seed genetics quizzes and the slide narration stay in English.',
  ], tour: [
    { title: 'Compare the Seeds draft', where: 'Study → Seeds and Seed Sovereignty', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga and open lesson 1. New text is marked unreviewed beside exact English. The quizzes and slides still use English where the technical meaning needs review.' },
  ] },
  { when: '29 September 2026', sha: '499d6913', changes: [
    'Food Forest slides 1–4 add Tshivenda and Xitsonga drafts beside English.',
    'These slides are silent. Technical terms remain in English.',
  ], tour: [
    { title: 'Compare Food Forest opening slides', where: 'Study → Food Forest Design', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga and open slides 1–4. The drafts are marked unreviewed and paired with exact English. Other held passages remain in English; English narration is optional.' },
  ] },
  { when: '29 September 2026', sha: '60dfeb6', changes: [
    'The Permaculture Manual second edition: shorter, clearer, in Rory’s own voice.',
    'A new last chapter gathers the safety notes and the references for every chapter.',
    'Xitsonga is back: the manual reads in English and all four home languages.',
    'Long web addresses now wrap, so printed pages come out full size.',
  ], tour: [
    { title: 'Open the second edition', where: 'Manual', href: '/manual',
      detail: 'Pick a language and open any chapter: each starts with why it matters, has one Try it activity and ends with key points. Chapter 13 holds the notes and references. The four home-language versions are machine drafts awaiting review by fluent speakers.' },
  ] },
  { when: '29 September 2026', sha: '0f47d957', changes: [
    'Market Gardening has 20 silent Sesotho and Xitsonga review slides.',
    'Existing drafts pair with English; held text stays in one English source card.',
  ], tour: [
    { title: 'Compare Market Gardening review slides', where: 'Study → Market Gardening & Community', href: '/student',
      detail: 'Choose Sesotho or Xitsonga and page through all 20 slides. Existing draft passages pair with exact English; every other slide shows one English source card labelled translation pending. No narration or farming approval is claimed.' },
  ] },
  { when: '29 September 2026', sha: 'e1967bb8', changes: [
    'Market Gardening has 20 silent review slides; three Tshivenda passages are drafts.',
    'Slides 2–3 pair those drafts with English; other teaching is English pending translation.',
  ], tour: [
    { title: 'Compare the Tshivenda Market Gardening draft', where: 'Study → Market Gardening & Community', href: '/student',
      detail: 'Open Tshivenda to compare three existing draft passages on slides 2 and 3 with the exact English source. All other slide teaching stays in English and is marked translation pending.' },
  ] },
  { when: '29 September 2026', sha: '6dd61753', changes: [
    'Soil Health now has 20 silent Sesotho slides paired with their English source.',
    'Draft text is marked unreviewed; held teaching stays in English.',
    'Sesotho Vegetables now has 18 silent, source-paired draft slides.',
  ], tour: [
    { title: 'Compare the Sesotho Soil Health slides', where: 'Study → Soil Health & Composting', href: '/student',
      detail: 'Choose Sesotho and page through all 20 slides. Each pairs its existing draft or English hold with the exact English source. Slides open silently; choose English narration if you want it.' },
    { title: 'Compare the Sesotho Vegetables draft', where: 'Study → Vegetables and Staple Crops', href: '/student',
      detail: 'Five existing draft passages appear beside their exact English source. Other teaching stays held in English. No Sesotho audio is included.' },
  ] },
  { when: '28 September 2026', sha: 'e75bc004', changes: [
    'Variety guidance names your growing area and lists varieties chosen for it first.',
    'Each named variety links to the seed company or guide that recommends it.',
    'Gem squash, brinjal, baby marrow, cauliflower, spanspek, soya and sunflower have prices.',
    'Green bean and broccoli yield ranges now reach the higher figures a second guide gives.',
  ], tour: [
    { title: 'Varieties for your area', where: 'Crop plan → + crop → pick a crop → Variety guidance', href: '/facilitator/crops',
      detail: 'Open a crop in any bed. Variety guidance says which growing area this site’s climate points to, then lists the varieties a seed company or growing guide named for it. Where the climate fits two areas, both are named.' },
    { title: 'Check where a variety comes from', where: 'Crop plan → Variety guidance → Other varieties', href: '/facilitator/crops',
      detail: 'Open Other varieties to see the rest and the areas they were named for. Every card links its source; hover the link to read the sentence it comes from.' },
    { title: 'See the new prices', where: 'Crop plan → Plan-cycle value', href: '/facilitator/crops',
      detail: 'Plant gem squash, brinjal or another newly priced crop and it now counts in the value figures. Each price shows its date, and estimated ones say so.' },
  ] },
  { when: '28 September 2026', sha: '3ef09f15', changes: [
    'Food Forest has 20 unreviewed Sesotho draft slides paired with English.',
  ], tour: [
    { title: 'Compare the Food Forest draft slides', where: 'Study → Food Forest Design', href: '/student',
      detail: 'Choose Sesotho to compare the complete slide set. Three existing unreviewed draft passages appear beside their exact English source; the rest stays held in English. The deck is silent unless you choose the existing English narration.' },
  ] },
  { when: '28 September 2026', sha: '320a50b', changes: [
    'Animals on your map now shows a picture of each animal, from laying hens to tilapia.',
    '20 more crops have real pictures, and 5 indigenous fruit trees have their own art.',
  ], tour: [
    { title: 'See your animals', where: 'Crop plan → Animals on your map', href: '/facilitator/crops',
      detail: 'Each choice now shows a small picture, and the animal you pick appears above its figures.' },
    { title: 'Find the indigenous fruit trees', where: 'Design Studio → Plant Catalog', href: '/design',
      detail: 'Choose Other Tree in the palette, then look for Jacket plum, Transvaal milkplum, African mangosteen, Sour fig or Spiny monkey orange.' },
  ] },
  { when: '28 September 2026', sha: '48d93e7c', changes: [
    'Food Forest: 20 silent Xitsonga slides; Vegetables: 18 silent Tshivenda slides.',
    'Draft text pairs with English; uncertain farming guidance remains English.',
  ], tour: [
    { title: 'Compare the Xitsonga Food Forest draft', where: 'Study → Food Forest Design', href: '/student',
      detail: 'Choose Xitsonga and open Food Forest Design. Compare the marked sentences on slides 4 and 8 with the exact English source. The other teaching text stays in English; slides open silently and English source narration is optional.' },
    { title: 'Read the Tshivenda Vegetables slides', where: 'Study → Vegetables and Staple Crops', href: '/student',
      detail: 'Choose Tshivenda and open Vegetables and Staple Crops. The slides open silently, with most farming guidance held in English beside the source.' },
  ] },
  { when: '28 September 2026', sha: '0954e72', changes: [
    'Food Forest has 20 silent Tshivenda review slides; Vegetables has 18 in Xitsonga.',
    'Both are unreviewed drafts with most teaching still in English.',
  ] },
  { when: '28 September 2026', sha: '5121dd4', changes: [
    'Tshivenda and Xitsonga Study decks can now be saved as smaller silent slide packs.',
    'English narration and clips remain an optional full download.',
  ], tour: [
    { title: 'Choose your Study language', where: 'Sample course', href: '/samples',
      detail: 'Choose Tshivenda or Xitsonga to try the regional Study slides.' },
    { title: 'Save silent slides', where: 'Student → Offline downloads', href: '/student',
      detail: 'Choose Slides only to save the displayed deck without audio or video.' },
  ] },
  { when: '28 September 2026', sha: '759a695', changes: [
    'Soil Health now has 20 unreviewed Tshivenda and Xitsonga review slides.',
    'They open silent; most teaching stays in English for review.',
  ] },
  { when: '28 September 2026', sha: '46810d6', changes: [
    'Study downloads now flag English slides or narration in regional language packs.',
  ] },
  { when: '28 September 2026', sha: '9518110', changes: [
    '17 fruit trees in the Plant Catalog now show their picture, from mango to marula.',
    'On the plan, those trees now draw their own crown instead of one shared stand-in.',
  ], tour: [
    { title: 'Pick a fruit tree by its picture', where: 'Design Studio → Plant Catalog', href: '/design',
      detail: 'Choose Other Tree in the palette and the Plant Catalog opens. Mango, avocado, litchi, fig, marula, waterberry, wild plum and ten more now show a picture beside the name, so the list is quicker to scan.' },
    { title: 'See the tree on the plan', where: 'Design Studio → Exact plan', href: '/design',
      detail: 'A tree placed from the Plant Catalog now draws that species\u2019 own crown on the plan. Before, these 17 all drew the same stand-in crown.' },
  ] },
  { when: '28 September 2026', sha: 'f10ee34', changes: [
    'Kraals, pig pens and small ponds on your map now show under Animals on your map.',
    'New: beef and dairy cattle, meat and wool sheep, pigs and tilapia, each sourced.',
    'Dairy cows and tilapia add their months to the chart; wool never counts as food.',
    'Honey, goat milk, rabbits, ducks and broilers still have no sourced months.',
  ], tour: [
    { title: 'Say what your kraal is for', where: 'Crop plan → Animals on your map → Kraal', href: '/facilitator/crops',
      detail: 'A kraal can hold cattle, sheep or goats, so it lists all of them. Pick one, such as a dairy cow, to read milk per cow, first calving, feed, water, welfare and the law, each with its source.' },
    { title: 'Fish in a small pond', where: 'Crop plan → Animals on your map → Pond', href: '/facilitator/crops',
      detail: 'A small pond asks whether you keep fish in it. Pick tilapia and its months join the availability chart and the Year of food, next to your beds, fruit trees and hens.' },
    { title: 'Place a kraal, pig pen or pond', where: 'Design Studio → element palette', href: '/design',
      detail: 'Search the palette for a kraal, pig pen or small pond and place it. The crop plan picks it up on the same site.' },
  ] },
  { when: '28 September 2026', sha: '964eeae', changes: [
    'New Year of food card: every month, beds, fruit trees and animals together.',
    'Months with nothing fresh are marked, with a one-line summary of the year.',
    'Suggested sowings to fill months with no fresh vegetable, on a bed with room.',
    'Plan it opens the planting form filled in, so you check it before adding.',
  ], tour: [
    { title: 'See your whole year of food', where: 'Crop plan → Year of food', href: '/facilitator/crops',
      detail: 'Under the availability chart, twelve month boxes show what comes in each month from your beds, fruit trees and animals. Months with nothing fresh have a dashed ochre edge. The Orchard and Animals buttons on the chart change this card too.' },
    { title: 'Fill a month with no vegetables', where: 'Crop plan → Year of food → Fill the months', href: '/facilitator/crops',
      detail: 'Each month with no fresh vegetable lists up to three sowings that would pick then, on a bed with room. Tap Plan it: the planting form opens with the bed, crop, month and share filled in. Check the notes and tap Add to bed.' },
  ] },
  { when: '28 September 2026', sha: '8e07078', changes: [
    'Coops, goat pens, hives, hutches and duck ponds on your map now show in the crop plan.',
    'Say what your animals are for: layers, broilers, village hens, milk or meat goats.',
    'Per-animal eggs, milk or meat, feed, water, space, welfare and the law, each sourced.',
    'Laying hens add their months to the availability chart; animals never count per m².',
  ], tour: [
    { title: 'See what your animals give', where: 'Crop plan → Animals on your map', href: '/facilitator/crops',
      detail: 'Below the availability chart, each kind of animal housing on your map gets a card. Pick what the animals are for, such as laying hens, and read eggs per hen, feed, water, space, welfare and legal points. Tap a source to read the exact sentence.' },
    { title: 'Put your laying hens on the calendar', where: 'Crop plan → Food, field & value → Availability', href: '/facilitator/crops',
      detail: 'Once you have picked laying hens, a row under the chart marks the months your hens give eggs. Use the Animals button to hide it. Animals are never added to the bed yield or any per-m² figure.' },
    { title: 'Place a coop or hive', where: 'Design Studio → element palette', href: '/design',
      detail: 'Search the palette for a chicken coop, goat pen, beehive, rabbit hutch or duck pond and place it. Mark it existing or proposed; only existing housing counts in the From today chart.' },
  ] },
  { when: '28 September 2026', sha: '2b8b4717', changes: [
    'Introduction L2 adds one Sesotho study prompt beside its English source.',
    'Farm guidance, key points and quiz stay in English pending review.',
    'Lesson audio language choices now wrap on narrow phone screens.',
  ], tour: [
    { title: 'Compare the Introduction L2 draft', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Sesotho and open L2. One general study prompt is a draft beside its exact English source. Farm advice, all key points and both quiz items remain English; fluent Sesotho review is pending.' },
  ] },
  { when: '28 September 2026', sha: 'c711285', changes: [
    'Fruit trees on your map now show their picking months in the crop plan.',
    'Orchard switch: show or hide tree fruit; trees never count in per-m² figures.',
    'Species picker shows picking months, years to first crop and kg per tree.',
    'Every tree figure quotes its published source; unknown ones are left blank.',
  ], tour: [
    { title: 'See your trees in the calendar', where: 'Crop plan → Food, field & value → Availability', href: '/facilitator/crops',
      detail: 'Open the Availability tab: a row under the chart counts the fruit trees on your map in season each month. Tap a month to see which trees and their years to first crop. Use the Orchard button to hide them.' },
    { title: 'Check a tree before you plant it', where: 'Design Studio → place a tree → pick a species', href: '/design',
      detail: 'Search a fruit tree such as avocado, mango or marula. Under its name you now see when South African sources say it is picked, how many years to its first crop and about how many kg a mature tree gives, where a source states it.' },
  ] },
  { when: '28 September 2026', sha: '4fe85a91', changes: [
    'Introduction adds source-paired Tshivenda holds for slides 7 and 10.',
  ], tour: [
    { title: 'Review Tshivenda Introduction slides', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Tshivenda and open slides 7 and 10. Both keep the exact English source beside a visible English hold; fluent and local farming review are pending.' },
  ] },
  { when: '28 September 2026', sha: '87396b07', changes: [
    'Introduction shows source-paired Tshivenda and Xitsonga slide drafts.',
    'Most Xitsonga text and all field guidance remain English.',
    'Sesotho landscape slide 1 keeps its uncertain title and field step in English.',
    'The Sesotho Reading the Landscape course card keeps its uncertain title in English.',
  ], tour: [
    { title: 'Compare the regional Introduction slides', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga. Drafts keep the English source; Xitsonga and Tshivenda audio are not available.' },
  ] },
  { when: '28 September 2026', sha: 'cbe046d9', changes: [
    'Plant Guilds adds Sesotho draft slides beside English.',
  ], tour: [
    { title: 'Review Plant Guilds drafts', where: 'Study → Plant Selection & Guilds', href: '/student',
      detail: 'Choose Sesotho and compare the 51 labelled draft slides with their exact English source. Field instructions held in English and all Sesotho wording still need facilitator review.' },
  ] },
  { when: '28 September 2026', sha: 'bf42c58', changes: [
    '20 new crops: sorghum, soybean, brinjal, gem squash, spanspek, amaranth and more.',
    'Cowpea has no trusted yield yet, so you add it by hand; it is not auto-suggested.',
    'Auto-suggest keeps every bed winter-ready and fills empty harvest months.',
  ], tour: [
    { title: 'Re-run auto-suggest', where: 'Crop plan → Auto-suggest', href: '/facilitator/crops',
      detail: 'New crops such as sweetcorn, baby marrow and cauliflower can now appear in the plan. No bed is left bare in winter because a summer crop took its slot.' },
    { title: 'Add a new crop by hand', where: 'Crop plan → Add a crop', href: '/facilitator/crops',
      detail: 'Pick cowpea, bambara groundnut or African nightshade from the crop list and choose the bed and month yourself.' },
  ] },
  { when: '28 September 2026', sha: 'd0a0dec8', changes: [
    'Introduction has a Sesotho draft voice, with English source available.',
    'Reading the Landscape adds Sesotho, Tshivenda and Xitsonga drafts beside English.',
    'On portrait phones, full-screen slides keep the narration and exit controls visible.',
  ], tour: [
    { title: 'Compare Introduction narration', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Sesotho, open the Introduction deck and compare the labelled machine voice with the English source. Some uncertain passages remain in English, and fluent-speaker and local farming review are pending.' },
    { title: 'Review the regional slide drafts', where: 'Study → Reading the Landscape', href: '/student',
      detail: 'Choose Sesotho, Tshivenda or Xitsonga in the slide selector. Every regional page is marked as an unreviewed draft and keeps the English source beside it. English is the only narration available; fluent-speaker and local farming review are pending.' },
  ] },
  { when: '28 September 2026', sha: '3e75bbe6', changes: [
    'Introduction has more Sesotho and Tshivenda draft slides beside the exact English source.',
    'The Xitsonga Introduction cover now shows its provisional draft title.',
  ], tour: [
    { title: 'Compare the Introduction drafts', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Sesotho for slides 20–22, Tshivenda for slides 8, 9 and 11–14, or Xitsonga for slide 1. These are AI drafts awaiting facilitator review. Other regional slides may still show English. Sesotho Introduction now also has a draft voice; the other regional recordings remain English.' },
  ] },
  { when: '27 September 2026', sha: '040b1e2f', changes: [
    'Few big harvests re-sows each crop after its harvest; too-hot months are skipped.',
    'Irrigation off? A mapped farm now gets a rain-fed plan from its own rainfall.',
    'Plans show each crop’s bed; the calendar and Task Planner follow all your farms.',
  ], tour: [
    { title: 'Try a rain-fed plan', where: 'Crop Plan → Auto-suggest', href: '/facilitator/crops',
      detail: 'Leave “Reliable irrigation” off on a mapped farm. Crops are only sown in months your own rain can carry them, and each row names its bed.' },
    { title: 'Check the Task Planner', where: 'Task Planner', href: '/cropplan',
      detail: 'Plantings on beds at every saved farm now show up here, not only the main farm.' },
  ] },
  { when: '27 September 2026', sha: 'a89acfd5', changes: [
    'Regional study slides now wait for your English narration choice.',
  ], tour: [
    { title: 'Choose source narration', where: 'Study → any core module', href: '/student',
      detail: 'With Sesotho, Tshivenda or Xitsonga selected, the slides stay in that language where a draft exists. English narration starts only after you choose it.' },
  ] },
  { when: '27 September 2026', sha: '33a7eb68', changes: [
    'Soil Health adds Sesotho and Xitsonga draft slides beside English.',
  ], tour: [
    { title: 'Compare the Soil Health drafts', where: 'Study → Soil Health & Composting', href: '/student',
      detail: 'Choose Sesotho for slide 5 or Xitsonga for slides 3 to 5. Short unreviewed drafts are paired with exact English. Other teaching and narration stay English where regional wording is uncertain.' },
  ] },
  { when: '27 September 2026', sha: '6cbd8602', changes: [
    'Soil Health opens with four Sesotho draft slides beside English.',
  ], tour: [
    { title: 'Compare the Soil Health drafts', where: 'Study → Soil Health & Composting', href: '/student',
      detail: 'Choose Sesotho and open slides 1 to 4. Their limited Sesotho drafts are visibly unreviewed and paired with exact English; remaining slides and narration stay English.' },
  ] },
  { when: '27 September 2026', sha: '8fa5017', changes: [
    'Whole-year plans no longer stack new crops on beds already growing.',
    'Cold-interior plans no longer sow tender crops that frost would kill.',
  ], tour: [
    { title: 'Re-run the whole-year plan', where: 'Crop plan → Auto-suggest', href: '/facilitator/crops',
      detail: 'Crops you marked as already growing now keep their beds in the best whole-year plan. In cold-winter areas, late potato, sweet potato, pumpkin, maize, dry bean and groundnut sowings that would still be in the ground at the first frost are no longer offered.' },
  ] },
  { when: '27 September 2026', sha: 'bc1dcee', changes: [
    'Sowing months now follow your winter cold: frost-free farms get winter tomatoes.',
    'Very cold farms no longer get a light-frost calendar.',
    'Auto-suggest can stagger sowings of one crop, so beds stay fuller.',
  ], tour: [
    { title: 'Re-run auto-suggest', where: 'Crop plan → Auto-suggest', href: '/facilitator/crops',
      detail: 'Open your crop plan and run auto-suggest again. The climate line under the plan says which calendar your site uses; plans already saved are not changed until you accept a new suggestion.' },
  ] },
  { when: '27 September 2026', sha: '3a3c87ad', changes: [
    'Introduction adds Tshivenda and Xitsonga draft orientation slides beside English.',
  ], tour: [
    { title: 'Read the next Introduction drafts', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga and compare slides 2 and 3 with the exact English source. Technical design and farming wording still appears in English where the draft is uncertain; regional narration is not yet available.' },
  ] },
  { when: '27 September 2026', sha: '3fe77759', changes: [
    'Introduction now has Tshivenda and Xitsonga draft ethics slides beside English.',
  ], tour: [
    { title: 'Compare the ethics drafts', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Tshivenda or Xitsonga and open slides 1, 4, 5 and 6. These are unreviewed AI drafts paired with exact English. Other slides fall back to English; neither language has narration yet. Choose English source audio to listen.' },
  ] },
  { when: '27 September 2026', sha: 'c1cc99a3', changes: [
    'More regional Study drafts now appear beside English.',
  ], tour: [
    { title: 'Compare the new Study drafts', where: 'Study → Vegetables & Staples, Market Gardening or Soil Health', href: '/student',
      detail: 'Choose Sesotho for Vegetables slides 1, 2, 8 and 9; Tshivenda for Market slides 2 and 3; or Xitsonga for Soil slides 1 and 2. These are unreviewed AI drafts beside exact English. Other slides and narration remain English.' },
  ] },
  { when: '27 September 2026', sha: 'c77f1739', changes: [
    'Each person now has a monthly AI allowance, shown on your Account page.',
    'When it runs out, AI keeps working on a simpler model until the 1st.',
    'Reports, chat and photo checks now use a newer, better-value AI model.',
  ], tour: [
    { title: 'See your AI allowance', where: 'Account', href: '/account',
      detail: 'A bar shows how much of this month\'s AI allowance is left and the date it refills.' },
    { title: 'Ask for advice as usual', where: 'Home', href: '/home',
      detail: 'Nothing changes in how you ask. Visitors who are not signed in get a small daily allowance, then a prompt to sign in.' },
  ] },
  { when: '27 September 2026', sha: 'f767fba9', changes: [
    'Market and Vegetables now show more regional draft slides beside English.',
  ], tour: [
    { title: 'Compare the Market and Vegetables drafts', where: 'Study → Market Gardening or Vegetables & Staples', href: '/student',
      detail: 'Choose Sesotho for Market slides 2, 5 and 6; Xitsonga for Market slides 2 and 18; or Tshivenda for Vegetables slides 12 and 14. They are unreviewed AI drafts paired with exact English. Other slides and all narration remain English.' },
  ] },
  { when: '27 September 2026', sha: 'fee0d9cd', changes: [
    'Food Forest and Vegetables now show more regional draft slides with English beside them.',
  ], tour: [
    { title: 'Compare the regional Study drafts', where: 'Study → Food Forest Design or Vegetables & Staples', href: '/student',
      detail: 'Choose Sesotho or Tshivenda for Food Forest slides 4 and 8 or 4 and 6. Choose Xitsonga for Vegetables slides 13 and 14. Each draft is marked unreviewed beside exact English; other slides and narration remain English. Select English source audio to listen.' },
  ] },
  { when: '27 September 2026', sha: 'e0af86ae', changes: [
    'Food Forest lesson 1 now has two source-paired Xitsonga draft slides.',
  ], tour: [
    { title: 'Compare the Food Forest draft', where: 'Study → Food Forest Design → lesson 1', href: '/student',
      detail: 'Choose Xitsonga and open slides 4 and 8. Three concept sentences are marked as unreviewed drafts beside exact English. Other slides and all narration remain English; select English source audio to listen.' },
  ] },
  { when: '27 September 2026', sha: 'fd50fb6d', changes: [
    'Introduction lesson 3 now shows a footpath zones example in the lesson card.',
  ], tour: [
    { title: 'See the zones example', where: 'Study → Introduction to Permaculture → lesson 3', href: '/student',
      detail: 'Open the lesson diagram. Numbered zones follow a path from the house toward the field and wilder land, rather than fixed circles. This is an example, not a plan for your site.' },
  ] },
  { when: '27 September 2026', sha: '83b0e6e3', changes: [
    'Introduction lesson 3 has source-paired Sesotho draft slides and a footpath zones example.',
  ], tour: [
    { title: 'Try the Sesotho zones lesson', where: 'Study → Introduction to Permaculture → lesson 3', href: '/student',
      detail: 'Choose Sesotho and open lesson 3. Slides 15–22 show marked drafts and exact English holds. The zones picture follows a footpath instead of circles; it is only an example. Narration remains English and needs an explicit choice.' },
  ] },
  { when: '27 September 2026', sha: '276a7874', changes: [
    'Introduction lesson 2 has source-paired Sesotho draft slides.',
  ], tour: [
    { title: 'Try the Sesotho principles lesson', where: 'Study → Introduction to Permaculture → lesson 2', href: '/student',
      detail: 'Choose Sesotho and open lesson 2. Slides 9–14 retain exact English source and safety holds. Slides 15–22 and narration remain English; English audio needs an explicit choice.' },
  ] },
  { when: '27 September 2026', sha: '1b66ece2', changes: [
    'Introduction lesson 1 has source-paired Sesotho draft slides.',
  ], tour: [
    { title: 'Try the Sesotho introduction slides', where: 'Study → Introduction to Permaculture → lesson 1', href: '/student',
      detail: 'Choose Sesotho and open the lesson 1 deck. Slides 1–8 are marked unreviewed; later slides remain English. Sesotho narration is not available. Select English source narration if you want audio.' },
  ] },
  { when: '27 September 2026', sha: 'c56fc768', changes: [
    'Small Livestock lesson 3 pairs a Sesotho animal-needs checklist with English.',
  ], tour: [
    { title: 'Check the Sesotho livestock checklist', where: 'Study → Small Livestock Integration', href: '/student',
      detail: 'Choose Sesotho and open lesson 3. Compare the checklist with the English source; manure hygiene, tick and parasite advice, quizzes, slides and narration remain English.' },
  ] },
  { when: '27 September 2026', sha: '922191da', changes: [
    'Introduction lesson 1 pairs three Sesotho ethics concepts with English.',
    'Vegetables lesson 3 pairs six more Tshivenda resilience concepts with English.',
  ], tour: [
    { title: 'Check the Sesotho ethics draft', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Sesotho and open lesson 1. Compare the draft ethics sentences with English; Fair Share and practical examples remain English.' },
    { title: 'Check the Tshivenda resilience draft', where: 'Study → Vegetables and Staple Crops', href: '/student',
      detail: 'Choose Tshivenda and open lesson 3. The crop, seed, water and quiz guidance remains English beside the marked concept drafts.' },
  ] },
  { when: '27 September 2026', sha: 'fde0423b', changes: [
    'Soil Health lesson 1 shows six Tshivenda soil-concept drafts beside English.',
    'Soil Health lesson 1 pairs five Sesotho soil-life drafts with English.',
    'Vegetables & Staple Crops lesson 2 pairs four Xitsonga concept sentences with English.',
  ], tour: [
    { title: 'Check the Tshivenda Soil Health concepts', where: 'Study → Soil Health & Composting', href: '/student',
      detail: 'Choose Tshivenda and open lesson 1. The jar exercise, diagnosis advice, key points and quizzes remain in English beside the six marked concept drafts.' },
    { title: 'Check the Sesotho Soil Health draft', where: 'Study → Soil Health & Composting', href: '/student',
      detail: 'Choose Sesotho and open lesson 1. Compare the five marked soil-life sentences with the English source; jar, water and treatment guidance remains English.' },
    { title: 'Check the succession-planting draft', where: 'Study → Vegetables and Staple Crops', href: '/student',
      detail: 'Choose Xitsonga and open lesson 2. Sowing schedules, the full separate-sowings/no-guarantee claim, crop-specific guidance, key points and quizzes remain English.' },
  ] },
  { when: '27 September 2026', sha: 'd21b20fe', changes: [
    'Food Forest lessons 2 and 3 pair four Tshivenda concept sentences with English.',
    'Vegetables & Staple Crops lesson 3 shows a short Xitsonga concept draft.',
  ], tour: [
    { title: 'Check the Tshivenda Food Forest drafts', where: 'Study → Food Forest Design', href: '/student',
      detail: 'Choose Tshivenda and open lessons 2 and 3. Compare the newly marked body sentences with English; the selected species, water, legal and other care guidance remains English.' },
    { title: 'Check the staple-crop concept draft', where: 'Study → Vegetables and Staple Crops', href: '/student',
      detail: 'Choose Xitsonga and open lesson 3. Seven concept sentences show as a machine draft; the full staple-count sentence, crop-specific advice, species claims, key points and quizzes remain English.' },
  ] },
  { when: '27 September 2026', sha: '48ee66d1', changes: [
    'Food Forest lessons 2 and 3 pair six Sesotho body drafts with English.',
  ], tour: [
    { title: 'Check the Sesotho Food Forest body drafts', where: 'Study → Food Forest Design', href: '/student',
      detail: 'Choose Sesotho and open lessons 2 and 3. Compare the six newly drafted body sentences with English; other lesson fields retain their existing translations.' },
  ] },
  { when: '27 September 2026', sha: '594c44df', changes: [
    'Soil Health lesson 1 and Small Livestock lesson 2 show short Xitsonga concept drafts.',
  ], tour: [
    { title: 'Check the Soil Health and Small Livestock drafts', where: 'Study → Soil Health & Composting; Small Livestock Integration', href: '/student',
      detail: 'Choose Xitsonga and open Soil Health lesson 1 or Small Livestock lesson 2. The full English source is below the lesson text; soil-test and bee-management advice, key points, quizzes, slides and narration remain English.' },
  ] },
  { when: '27 September 2026', sha: '08b8052d', changes: [
    'Plant Guilds lessons 2 and 3 show short Xitsonga concept drafts beside English.',
  ], tour: [
    { title: 'Check the Plant Guilds drafts', where: 'Study → Plant Selection & Guilds', href: '/student',
      detail: 'Choose Xitsonga and open lessons 2 and 3. Lesson 1, farming guidance, species details, quizzes, slides and narration remain English.' },
  ] },
  { when: '26 September 2026', sha: '6849c3f2', changes: [
    'Food Forest L1 pairs five Sesotho draft sentences with the English source.',
  ], tour: [
    { title: 'Check the Sesotho Food Forest lesson', where: 'Study → Food Forest Design', href: '/student',
      detail: 'Choose Sesotho and open lesson 1. Compare the five marked draft paragraphs with the full English source; the species caution, quizzes, slides and narration stay English.' },
  ] },
  { when: '26 September 2026', sha: 'd3ccaece', changes: [
    'Food Forest L1 and Seeds L1 show short Xitsonga and Tshivenda drafts.',
  ], tour: [
    { title: 'Check the Study drafts', where: 'Study → Food Forest and Seeds', href: '/student',
      detail: 'Choose Xitsonga for Food Forest or Tshivenda for Seeds. Check the English source beside each unreviewed draft; slides and narration remain English.' },
  ] },
  { when: '26 September 2026', sha: '0b6ac2c3', changes: [
    'Market lessons 1 and 3 show short Xitsonga and Tshivenda drafts beside English.',
  ], tour: [
    { title: 'Check the Market lessons', where: 'Study → Market Gardening & Community', href: '/student',
      detail: 'Choose Xitsonga or Tshivenda and open lessons 1 and 3. Farming guidance, quizzes, slides and narration remain English.' },
  ] },
  { when: '26 September 2026', sha: 'cb82eb87', changes: [
    'Water lesson 1 pairs an unreviewed Xitsonga draft with English; its quiz stays English.',
  ], tour: [
    { title: 'Check the Water lesson', where: 'Study → Water Harvesting', href: '/student',
      detail: 'Choose Xitsonga and open lesson 1. Check the draft text against the English source; slides and narration still play in English.' },
  ] },
  { when: '26 September 2026', sha: '64c8257c', changes: [
    'The update guide pairs Sesotho and Tshivenda draft controls with English.',
    'Vegetables lesson 3 pairs two Tshivenda drafts with English.',
    'Sesotho and Tshivenda map and offline Reports recovery show marked drafts beside English.',
  ], tour: [
    { title: 'Check the staple crops lesson', where: 'Study → Vegetables and Staple Crops', href: '/student',
      detail: 'Choose Tshivenda and open lesson 3; only two concept paragraphs are draft text, with the complete English source shown below.' },
  ] },
  { when: '26 September 2026', sha: '3968cb43', changes: [
    'The Permaculture Manual now shows the handbook photos beside the text.',
    'Hard words like swale and compost stay in English; the new Glossary explains them.',
    'You can print or save the whole manual as one book in your language.',
  ], tour: [
    { title: 'Open the manual', where: 'Manual', href: '/manual',
      detail: 'Pick your language, open a chapter to see the photos, or tap "Print or save the whole book".' },
  ] },
  { when: '26 September 2026', sha: '2e24930b', changes: [
    'Sesotho and Tshivenda Study show more course and offline save labels.',
  ], tour: [
    { title: 'Check your studies', where: 'Student', href: '/student',
      detail: 'Choose Sesotho or Tshivenda and check the course progress, lesson and offline save labels.' },
  ] },
  { when: '26 September 2026', sha: '75c5905a', changes: [
    'Sesotho and Tshivenda survey welcome drafts now show their English sources.',
  ] },
  { when: '26 September 2026', sha: '8d909f55', changes: [
    'The Tshivenda sample chooser pairs marked draft labels with their English source.',
  ], tour: [
    { title: 'Choose a practice view', where: 'Samples', href: '/samples',
      detail: 'The Tshivenda chooser marks its draft labels and keeps the English source beside them.' },
  ] },
  { when: '26 September 2026', sha: '5f0e75e6', changes: [
    'The Sesotho sample chooser pairs its marked draft copy with English.',
    'Community, Contact and the first-run welcome now follow dark mode.',
    'The privacy consent screen reads clearly in every theme.',
    'Consent choices show English beside unreviewed isiZulu, Sesotho and Tshivenda.',
  ], tour: [
    { title: 'Visit the community', where: 'Community', href: '/community',
      detail: 'Posts, buttons and errors now use your theme colours.' },
    { title: 'Send us a message', where: 'Contact', href: '/contact',
      detail: 'The contact form now reads clearly in dark mode.' },
  ] },
  { when: '26 September 2026', sha: 'd4029ab6', changes: [
    'The Garden Survey camera tip shows its isiZulu draft beside the English source.',
  ] },
  { when: '26 September 2026', sha: '6ad54fdb', changes: [
    'The tank calculator pairs its isiZulu draft labels with the English source.',
    'The Water guide can scroll its calculator above the mobile element palette.',
  ], tour: [
    { title: 'Choose isiZulu', where: 'Account', href: '/account',
      detail: 'Set isiZulu as your app language before opening the Water guide.' },
    { title: 'Check the tank calculator labels', where: 'Design Studio → Water', href: '/design',
      detail: 'Choose isiZulu and compare the marked title, labels and prompts with their English source. The sizing method remains in English.' },
  ] },
  { when: '26 September 2026', sha: '0c9b356f', changes: [
    'Navigation buttons keep their English names for screen readers in isiZulu.',
    'The menu marks its isiZulu wording as an unreviewed machine draft.',
    'The community lesson picture description now matches the image for screen readers.',
  ] },
  { when: '26 September 2026', sha: '55c357c8', changes: [
    'Mentor team and people screens now follow your chosen language.',
    'New words waiting for isiZulu are listed in one sheet for a translator.',
    'Tshivenda Soil Study marks the module and first two lesson titles as drafts.',
    'Lesson guidance, slides and narration remain in English.',
  ], tour: [
    { title: 'Open your field teams', where: 'Mentor', href: '/mentor',
      detail: 'Team headings, buttons and empty messages now use the app language.' },
    { title: 'Switch the app language', where: 'Account', href: '/account',
      detail: 'Pick isiZulu; words still waiting for a translator show in English.' },
    { title: 'Check the Tshivenda soil headings', where: 'Study → Soil Health & Composting', href: '/student',
      detail: 'Choose Tshivenda and compare the marked module and first two lesson headings with their exact English source. Lesson guidance, slides and narration remain in English.' },
  ] },
  { when: '26 September 2026', sha: '491704b2', changes: [
    'The Xitsonga manual is unavailable while publication is paused.',
  ] },
  { when: '26 September 2026', sha: '5933a4ef', changes: [
    'Produce photos in Records now upload at a smaller size, so they send faster on slow data.',
    'The old Garden Survey wizard and two unused test pages are gone.',
  ], tour: [
    { title: 'Add a produce photo', where: 'Records', href: '/records',
      detail: 'Add a harvest with a photo; it is made smaller before it uploads.' },
  ] },
  { when: '26 September 2026', sha: '0432721e', changes: [
    'Tshivenda learners can read a marked Small Livestock module description.',
  ], tour: [
    { title: 'Check the livestock module card', where: 'Study → Small Livestock Integration', href: '/student',
      detail: 'Choose Tshivenda and compare the marked module description with its English source. Lesson titles and guidance remain English.' },
  ] },
  { when: '26 September 2026', sha: 'c48e3971', changes: [
    'Farm Finance lessons and worksheets now have isiZulu drafts; due dates use your language.',
  ], tour: [
    { title: 'Read Farm Finance in isiZulu', where: 'Study → Farm Finance', href: '/student/finance',
      detail: 'Switch the app to isiZulu and open a lesson; draft translations are marked.' },
  ] },
  { when: '26 September 2026', sha: 'a46473ba', changes: [
    'Sesotho Study keeps seed terms in English and marks two general lesson headings as drafts.',
  ], tour: [
    { title: 'Check the Seeds and Seed Sovereignty labels', where: 'Study → Seeds and Seed Sovereignty', href: '/student',
      detail: 'Choose Sesotho. The module title and L2 Dry and Wet Methods remain English. L1 and L3 use marked general headings; open-pollinated and F1 hybrid remain in the English lesson source.' },
  ] },
  { when: '26 September 2026', sha: 'df531de7', changes: [
    'The old unused site-password page is gone; sign-in is the only way in.',
  ] },
  { when: '26 September 2026', sha: '5dfc19f5', changes: [
    'Profile photos are made smaller before upload, so they send faster on slow signal.',
    'Simple view hides the staff-only readiness badge, video quality picker and Calendar link.',
    'The remove buttons on evidence photos and documents are easier to tap.',
  ], tour: [
    { title: 'Change your profile photo', where: 'Account → Profile photo', href: '/account',
      detail: 'Pick a large phone photo; it uploads as a smaller copy.' },
  ] },
  { when: '26 September 2026', sha: '4bda1cd6', changes: [
    'Sesotho Study marks the Market lesson picture description in Sesotho.',
  ], tour: [
    { title: 'Check the Market picture description', where: 'Study → Market Gardening & Community', href: '/student',
      detail: 'Choose Sesotho and compare the marked picture description with its English source.' },
  ] },
  { when: '26 September 2026', sha: '4ed38dcb', changes: [
    'Tshivenda learners can compare selling costs and losses in a marked Market lesson draft.',
  ], tour: [
    { title: 'Check the Tshivenda selling lesson', where: 'Study → Market Gardening & Community', href: '/student',
      detail: 'Choose Tshivenda and open lesson 2; compare the marked cost-and-loss point with its English source. Other lesson guidance remains in English.' },
  ] },
  { when: '26 September 2026', sha: '1fd3f582', changes: [
    'Sale labels now show draft isiZulu beside the exact English source.',
  ], tour: [
    { title: 'Check the draft sale labels', where: 'Records → Sold', href: '/records',
      detail: 'Choose isiZulu, open Sold and compare each proposed label with its English source.' },
  ] },
  { when: '26 September 2026', sha: '7425ed0f', changes: [
    'Sesotho learners can read a marked draft about comparing selling costs and losses.',
  ], tour: [
    { title: 'Check the selling lesson', where: 'Study → Market Gardening & Community', href: '/student',
      detail: 'Choose Sesotho and open lesson 2; compare its cost-and-loss key point with the English source. Other lesson guidance remains in English.' },
  ] },
  { when: '26 September 2026', sha: '66d3c94b', changes: [
    'Sesotho drafts now explain Market surplus and household food records.',
  ], tour: [
    { title: 'Check the Market Gardening draft', where: 'Study → Market Gardening & Community', href: '/student',
      detail: 'Choose Sesotho and compare the marked module description and household food-record sentence with their English source.' },
  ] },
  { when: '26 September 2026', sha: '9186ec9', changes: [
    'Sesotho Introduction lesson 2 keeps unclear swale and bed wording in English.',
  ], tour: [
    { title: 'Check the principles lesson', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Sesotho and open lesson 2; the explanation, slope rationale and chicken-bed answer stay in English for review.' },
  ] },
  { when: '26 September 2026', sha: 'fa7843ab', changes: [
    'Tshivenda Food Forest habitat wording stays in English for review.',
  ], tour: [
    { title: 'Check the food forest lesson', where: 'Study → Food Forest Design', href: '/student',
      detail: 'Choose Tshivenda and open lesson 2; the heading is marked as a machine draft, while the body and quizzes remain in English.' },
  ] },
  { when: '26 September 2026', sha: '9fad460', changes: [
    'Sesotho ethics lesson keeps its explanation in English for review.',
  ], tour: [
    { title: 'Check the three ethics lesson', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Sesotho and open lesson 1; the three-paragraph ethics explanation is held in English beside the unreviewed draft fields.' },
  ] },
  { when: '26 September 2026', sha: '436b4055', changes: [
    'Sesotho Water Harvesting keeps ambiguous level-contour wording in English for review.',
    'Sesotho Student labels now show a review notice on the welcome card.',
  ], tour: [
    { title: 'Check the swale lesson', where: 'Study → Water Harvesting', href: '/student',
      detail: 'Choose Sesotho and open lesson 1; the diagram description, contour guidance and paired quiz wording remain in English.' },
    { title: 'Check the Sesotho welcome card', where: 'Welcome', href: '/home',
      detail: 'Choose Sesotho and compare the marked welcome labels with their English source.' },
  ] },
  { when: '26 September 2026', sha: '7180296e', changes: [
    'Soil Health keeps compost guidance in English for Sesotho review.',
  ], tour: [
    { title: 'Check the compost lesson', where: 'Study → Soil Health & Composting', href: '/student',
      detail: 'Choose Sesotho and open lesson 2; its compost guidance remains in English for review.' },
  ] },
  { when: '26 September 2026', sha: '719f440b', changes: [
    'Tshivenda Introduction keeps uncertain advice and the wet-season minimum in English.',
    'Tshivenda Food Forest and Sesotho Bees add marked draft text beside English.',
    'These lessons still use English slides and narration.',
  ], tour: [
    { title: 'Compare the Introduction wording', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Tshivenda and open lesson 2; uncertain wording remains in English.' },
    { title: 'Compare the Food Forest draft', where: 'Study → Food Forest', href: '/student',
      detail: 'Choose Tshivenda and open lesson 2 to compare the heading and habitat sentence with English.' },
    { title: 'Compare the Bees draft', where: 'Study → Small Livestock', href: '/student',
      detail: 'Choose Sesotho and open lesson 2 to compare the heading and pollen sentence with English.' },
  ] },
  { when: '26 September 2026', sha: '89d44f5f', changes: [
    'Settings marks languages that are still partly shown in English.',
    'Design Studio buttons and the element list use clear icons instead of emoji.',
    'The crop planner follows dark mode and reads larger on computers.',
    'The facilitator print page picks its pages with icons instead of emoji.',
    'One more Design Studio warning is now in isiZulu.',
  ], tour: [
    { title: 'Language honesty', where: 'Settings → Language', href: '/home',
      detail: 'Languages still being translated show "Partly in English" under their name.' },
    { title: 'Icons in the Design Studio', where: 'Design Studio → element list', href: '/design',
      detail: 'Line tools, the ruler and base-map switch now use the same icons as the rest of the app.' },
  ] },
  { when: '26 September 2026', sha: 'b544cb47', changes: [
    'Sesotho Study shows a marked Chickens lesson draft beside English.',
    'Animal care, manure advice and quiz answers stay in English for review.',
    'The chicken-pen picture description now says only what is visible.',
  ], tour: [
    { title: 'Compare the Chickens draft', where: 'Study', href: '/student',
      detail: 'Choose Sesotho, then open Small Livestock lesson 1 to compare the draft and English.' },
  ] },
  { when: '26 September 2026', sha: '909246b1', changes: [
    'Tshivenda Study shows a marked Food Forest layer draft beside English.',
    'Species, care guidance and quiz answers stay in English for review.',
    'The Food Forest picture description now matches the visible plants and roots.',
  ], tour: [
    { title: 'Compare the Food Forest layer draft', where: 'Study', href: '/student',
      detail: 'Choose Tshivenda, then open Food Forest lesson 1 to compare the draft and English.' },
  ] },
  { when: '26 September 2026', sha: 'b081886c', changes: [
    'Sesotho Study shows a marked Record-Keeping draft beside its English source.',
    'The price example, crop advice and quiz remain in English for review.',
    'English answers held for review appear once in the quiz.',
  ], tour: [
    { title: 'Compare the Record-Keeping draft', where: 'Study', href: '/student',
      detail: 'Choose Sesotho, then open Market Gardening lesson 1 to compare the draft and English.' },
  ] },
  { when: '26 September 2026', sha: '8a9abb4e', changes: [
    'Garden Survey isiZulu pairs sun, tank and growing-space labels with English.',
    'Plan quantities and the English source recommendation stay unchanged.',
  ], tour: [
    { title: 'Compare Garden Survey status labels', where: 'Garden Survey', href: '/survey',
      detail: 'Choose isiZulu and step through the survey to compare the plan summary with English.' },
  ] },
  { when: '26 September 2026', sha: '40ee1e48', changes: [
    'Sesotho Garden Survey shell drafts show English sources; farming text stays English.',
    'The Garden Survey Back control has space beside the floating Lima button on phones.',
  ], tour: [
    { title: 'Compare survey shell drafts', where: 'Garden Survey', href: '/survey',
      detail: 'Choose Sesotho to see marked shell labels beside English and the review notice.' },
  ] },
  { when: '26 September 2026', sha: 'b54d433a', changes: [
    'Study has marked Tshivenda drafts for starting, the course and offline study.',
    'The English review notice remains visible while these labels await fluent review.',
  ], tour: [
    { title: 'Compare more Study label drafts', where: 'Study → My Studies', href: '/student',
      detail: 'See the marked Tshivenda headings and English review notice.' },
  ] },
  { when: '25 September 2026', sha: '0a4a67d0', changes: [
    'Sesotho Seeds and Tshivenda Soil Health review data is ready; lessons stay in English.',
    'Existing Xitsonga text only: the Shangani packet adds no learner translation or wiring.',
  ] },
  { when: '25 September 2026', sha: '5a269771', changes: [
    'Study controls now have marked Tshivenda drafts with an English review notice.',
  ], tour: [
    { title: 'Compare Study control drafts', where: 'Study → My Studies', href: '/student',
      detail: 'Choose Tshivenda to see marked Study controls and their English review notice.' },
  ] },
  { when: '25 September 2026', sha: '046de5d7', changes: [
    'Garden Survey goal descriptions show marked isiZulu drafts beside English.',
    'The Garden Survey lesson link follows the selected language.',
  ], tour: [
    { title: 'Compare Garden Survey goal drafts', where: 'Garden Survey → Goal', href: '/survey',
      detail: 'Choose isiZulu to compare each marked goal description with its exact English source.' },
  ] },
  { when: '25 September 2026', sha: '1cb654ad', changes: [
    'Plant Guilds now shows a marked Sesotho review draft beside English.',
    'Pruning, mulch and insect checks stay in English pending review.',
  ], tour: [
    { title: 'Review Plant Guilds in Sesotho', where: 'Study → Plant Selection & Guilds', href: '/student',
      detail: 'Choose Sesotho to compare the marked title and lesson draft with English. Held guidance stays English.' },
  ] },
  { when: '25 September 2026', sha: '0dded1e3', changes: [
    'Simple mode now covers Preview & Export in the Design Studio: pick a finish and save.',
    'In Simple, the farm map keeps finding your land, tracing it and adding trees or tanks.',
    'Community, messages and profiles are shorter in Simple.',
    'Crop plan, Prices, Lima Vision and the Field Journal are simpler in Simple.',
    'Account and survey answering show the essentials first in Simple.',
  ], tour: [
    { title: 'Preview in Simple', where: 'Design Studio → Preview & Export', href: '/design',
      detail: 'Pick a sheet, then choose a finish; the extra steps stay in All tools.' },
    { title: 'A calmer farm map', where: 'Farm map', href: '/farmer',
      detail: 'Turn on Simple in Settings: contours, 3D and printing move out of the way.' },
  ] },
  { when: '25 September 2026', sha: '02f4355a', changes: [
    'Water Harvesting has Tshivenda title drafts; guidance and media stay English.',
  ], tour: [
    { title: 'Read Water Harvesting in Tshivenda', where: 'Study → Water Harvesting', href: '/student',
      detail: 'Choose Tshivenda to see the marked module and lesson title drafts. Safety instructions, slides and narration stay English.' },
  ] },
  { when: '25 September 2026', sha: '830d049f', changes: [
    'Plant Guilds Sesotho review draft is paired with English; it is not in Study.',
  ] },
  { when: '25 September 2026', sha: '2b44ee39', changes: [
    'Teach the Teachers now scrolls with a mouse or trackpad on desktop.',
  ] },
  { when: '25 September 2026', sha: '532f3069', changes: [
    'Challenges & Priorities and Review now show isiZulu drafts beside English sources.',
    'Advice about saving and required answers stays in English until checked.',
  ], tour: [
    { title: 'Review survey challenges and answers', where: 'Site Survey → Challenges & Priorities → Review', href: '/farmer',
      detail: 'Switch to isiZulu and compare the draft choices with English. Saving still requires your action.' },
  ] },
  { when: '25 September 2026', sha: '3b5585e4', changes: [
    'ACT facilitators can open a two-day Teach the Teachers refresher in My Studies.',
    'The preview links core lessons and app practice with a paper fallback.',
  ], tour: [
    { title: 'Try the facilitator refresher', where: 'My Studies → Teach the Teachers',
      href: '/student/teach-the-teachers', detail: 'Open the two-day English teaching preview and practise with a demo site.' },
  ] },
  { when: '25 September 2026', sha: '63b4a500', changes: [
    'Tshivenda Water Harvesting draft ready; safety text and media stay English.',
  ] },
  { when: '25 September 2026', sha: 'dba79477', changes: [
    'Resources & Inputs water and roof entries now pair isiZulu drafts with English sources.',
    'Unverified roof-size estimates and water guidance stay in English.',
  ], tour: [
    { title: 'Review water sources and roof inputs', where: 'Site Survey → Resources & Inputs', href: '/farmer',
      detail: 'Switch to isiZulu to compare water and roof entries with English; guidance with uncertain values stays in English.' },
  ] },
  { when: '25 September 2026', sha: '2fe2a6c8', changes: [
    'Food Forest now has a marked Sesotho lesson draft beside its English source.',
    'Held planting advice stays in English; slides and narration remain English.',
  ], tour: [
    { title: 'Read Food Forest in Sesotho', where: 'Study → Food Forest Design', href: '/student',
      detail: 'Choose Sesotho to compare the marked lesson draft with English. Slides and narration remain in English.' },
  ] },
  { when: '25 September 2026', sha: 'ef69119c', changes: [
    'Income & Sales choices now pair isiZulu drafts with English sources.',
    'The income-before-costs guide stays in English.',
  ], tour: [
    { title: 'Review income and sales choices', where: 'Site Survey → Income & Sales', href: '/farmer',
      detail: 'Switch to isiZulu to compare market choices with English; profit wording stays English.' },
  ] },
  { when: '25 September 2026', sha: 'cc628cd1', changes: [
    'Reading the Landscape now shows a source-paired Tshivenda machine draft in Study.',
    'Held water, A-frame, frost, and soil claims stay in English pending review.',
    'Slides and narration stay in English.',
  ], tour: [
    { title: 'Read Reading the Landscape in Tshivenda', where: 'Study → Reading the Landscape', href: '/student',
      detail: 'Choose Tshivenda and compare the marked lessons and answers with their English source.' },
  ] },
  { when: '25 September 2026', sha: '80bd3cfe', changes: [
    'Food Forest Sesotho draft prepared for review; not in Study.',
  ] },
  { when: '25 September 2026', sha: 'a459b15c', changes: [
    'Livestock choices and field guidance now pair isiZulu drafts with English.',
  ], tour: [
    { title: 'Review livestock choices', where: 'Site Survey → Livestock & Poultry', href: '/farmer',
      detail: 'Switch to isiZulu and compare livestock choices and field guidance with English.' },
  ] },
  { when: '25 September 2026', sha: 'd2250e8e', changes: [
    'A Tshivenda Landscape draft is ready for review; learners cannot see it yet.',
  ] },
  { when: '25 September 2026', sha: '7a87483e', changes: [
    'Introduction has a machine Tshivenda draft pending fluent and local farming review.',
    'Held flood and compass wording stays in English pending review.',
    'Slides and narration stay in English.',
  ], tour: [
    { title: 'Read the Introduction draft in Tshivenda', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Choose Tshivenda and compare the marked lesson draft and answers with their English source.' },
  ] },
  { when: '25 September 2026', sha: '31a452dd', changes: [
    'Vegetables and Staple Crops now shows marked Sesotho lesson drafts.',
    'Held crop and pest advice stays in English beside its exact source.',
    'Garden Survey opens from a saved site even when its location data is unavailable.',
    'Site Survey land and production choices now pair isiZulu drafts with English.',
    'Uncertain farming text stays English; production units and food groups show English.',
  ], tour: [
    { title: 'Read Vegetables and Staple Crops in Sesotho', where: 'Study → Vegetables and Staple Crops', href: '/student',
      detail: 'Switch to Sesotho and compare the marked lesson draft with English. Slides and narration remain in English.' },
    { title: 'Review Site Survey land choices', where: 'Site Survey → Land & Location', href: '/farmer',
      detail: 'Open a saved site, choose isiZulu, and compare the draft land and soil choices with their English source.' },
    { title: 'Compare production entries', where: 'Site Survey → Current Production', href: '/farmer',
      detail: 'Switch to isiZulu and compare crop choices, harvest months and production fields with their English source.' },
  ] },
  { when: '25 September 2026', sha: 'aaf17a56', changes: [
    'Soil Health lessons now show marked Sesotho drafts beside their English source.',
    'Held soil, compost and cover advice stays in English until reviewed.',
  ], tour: [
    { title: 'Read Soil Health in Sesotho', where: 'Study → Soil Health', href: '/student',
      detail: 'Switch to Sesotho in Settings and compare each marked lesson draft with its English source.' },
  ] },
  { when: '25 September 2026', sha: 'c8d8b84a', changes: [
    'Money charts are readable in dark mode: figures and labels follow the theme.',
    'In Simple, Exchange shows its numbers once and puts listings before the guide.',
    'Mentor, Surveys and Funder screens now follow dark mode too.',
    'Study names the Design and Farm Finance courses clearly in Simple.',
    'Phones no longer download the full list of updates on every page.',
  ], tour: [
    { title: 'Exchange in Simple', where: 'Farmer exchange', href: '/exchange',
      detail: 'Listings and Post come first; How the exchange works opens when you want it.' },
    { title: 'Charts in dark mode', where: 'My Records → Charts', href: '/records',
      detail: 'Switch to dark in Settings: money in, money out and returns stay readable.' },
  ] },
  { when: '25 September 2026', sha: '746a8dfc', changes: [
    'Simple mode now covers the Design Studio: fewer tools and one Save my plan button.',
    'Community, Contact and Feedback are shorter in Simple, with more isiZulu.',
    'The welcome, privacy and Community screens now follow dark mode.',
    'Photos you post to Community shrink first, so they use less mobile data.',
    'The Crop plan now follows dark mode, with larger text on a computer.',
  ], tour: [
    { title: 'Design in Simple', where: 'Design Studio', href: '/design',
      detail: 'A short list of things to place, then Save my plan to keep or share it.' },
    { title: 'Tell us in one box', where: 'Feedback', href: '/feedback',
      detail: 'In Simple there is one box: say what went wrong or what you would like.' },
  ] },
  { when: '25 September 2026', sha: 'c3954489', changes: [
    'The opening Site Survey choices now show draft isiZulu beside English.',
    'Uncertain descriptions stay in English pending local review.',
  ], tour: [
    { title: 'Review Site Survey choices', where: 'Site Survey → Site and goals', href: '/farmer',
      detail: 'Choose isiZulu and compare the household, community and goal choices with their English source.' },
  ] },
  { when: '25 September 2026', sha: '01890303', changes: [
    'Water Harvesting lessons now show marked Sesotho drafts.',
    'Uncertain water-safety passages stay in English; slides and audio remain English.',
  ], tour: [
    { title: 'Read Water Harvesting in Sesotho', where: 'Study → Water Harvesting', href: '/student',
      detail: 'Switch to Sesotho in Settings, open Water Harvesting, and compare the marked draft with its English source.' },
  ] },
  { when: '25 September 2026', sha: '4061ada0', changes: [
    'Introduction and Landscape lessons now show marked Sesotho and Xitsonga drafts.',
    'Each draft shows exact English text and answers; slides and audio remain English.',
  ], tour: [
    { title: 'Read the first two modules in Sesotho or Xitsonga', where: 'Study', href: '/student',
      detail: 'Switch language in Settings and open a lesson to compare its draft with English.' },
  ] },
  { when: '25 September 2026', sha: '6c276e4e', changes: [
    'Palette controls and map prompts now pair draft isiZulu with English.',
    'Climate and frost claims and technical tools stay in English.',
  ], tour: [
    { title: 'Review Design Palette labels', where: 'Design Studio → Sector', href: '/design',
      detail: 'Choose isiZulu to check the wind prompt and palette labels; uncertain climate and technical wording stays in English.' },
  ] },
  { when: '25 September 2026', sha: '7483ff32', changes: [
    'Print / Export now has draft isiZulu controls with English on key choices.',
    'Plan set count now shows nine maps; inactive controls are gone.',
  ], tour: [
    { title: 'Check the print choices', where: 'Design Studio → Print / Export', href: '/design',
      detail: 'Choose isiZulu and open Print / Export. The nine sheets and working title-block choice are shown on a phone.' },
  ] },
  { when: '25 September 2026', sha: '02c9e7e9', changes: [
    'Sector guidance now pairs marked isiZulu drafts with their English source.',
  ], tour: [
    { title: 'Review Sector guidance', where: 'Design Studio → Sector', href: '/design',
      detail: 'Choose isiZulu to compare the draft sun, wind, fire and water guidance with its English source.' },
  ] },
  { when: '25 September 2026', sha: 'a7dd6c3b', changes: [
    'Study navigation and lesson controls now have a Sesotho draft.',
    'Study portal and lesson controls now include draft Xitsonga labels.',
    'The unreviewed draft notice keeps its English source visible.',
    'Settings marks the Xitsonga interface as an unreviewed draft.',
    'The Water rainfall chart adds unreviewed isiZulu labels.',
  ], tour: [
    { title: 'Check the Sesotho study screen', where: 'My Studies', href: '/student',
      detail: 'The study labels are an unreviewed draft; the English source appears beside the notice.' },
    { title: 'Check rainfall labels', where: 'Map → Water', href: '/farmer',
      detail: 'Choose isiZulu and open the Water tab to see the draft rainfall chart labels.' },
    { title: 'Check Study in Xitsonga', where: 'Learning Portal', href: '/student',
      detail: 'Choose Xitsonga; Study and lesson controls are marked as an unreviewed draft.' },
  ] },
  { when: '25 September 2026', sha: 'df031dbb', changes: [
    'Introduction slide 22 audio preserves the full Zone 1 counting instruction.',
    'The draft still awaits fluent isiZulu and local farming review.',
  ], tour: [
    { title: 'Listen to Introduction slide 22', where: 'Study → Introduction to Permaculture', href: '/student',
      detail: 'Open the isiZulu narration. It remains an unreviewed draft.' },
  ] },
  { when: '25 September 2026', sha: '0ffa46c7', changes: [
    'Tips, site survey entry, map controls and Records tabs now have marked isiZulu drafts.',
    'Soil improvement drafts keep their English source beside each suggestion.',
  ], tour: [
    { title: 'Review the isiZulu interface drafts', where: 'Tips and My Records', href: '/tips',
      detail: 'The new isiZulu wording is marked as a draft; soil advice keeps its English source beside it.' },
  ] },
  { when: '25 September 2026', sha: '2bc9987b', changes: [
    'Assessment questions and averages now show draft isiZulu beside English.',
    'Design photo, Lima tip, and map measurement controls show draft isiZulu beside English.',
    'Contour wording keeps its English source beside the isiZulu draft.',
    'The Design Studio unreviewed-draft notice now shows isiZulu beside English.',
  ], tour: [
    { title: 'Check the assessment wording', where: 'Assessments', href: '/assessments',
      detail: 'Choose isiZulu to read each draft question and average label beside its English source.' },
    { title: 'Check Design Studio controls', where: 'Design Studio', href: '/design',
      detail: 'Choose isiZulu and inspect photo import, map measurements, contour wording, and the draft notice.' },
  ] },
  { when: '25 September 2026', sha: '08a46c34', changes: [
    'The site report water balance has isiZulu labels and shortfall wording.',
  ], tour: [
    { title: 'Check the water balance', where: 'Site report → Water balance', href: '/reports',
      detail: 'Choose isiZulu; check the chart labels and possible shortfall wording.' },
  ] },
  { when: '25 September 2026', sha: '9ad29a75', changes: [
    'Design Studio labels and guide actions show draft isiZulu with English sources.',
    'Farming and measurement guidance stays in English pending review.',
  ], tour: [
    { title: 'Check Design Studio language', where: 'Design Studio', href: '/design',
      detail: 'Choose isiZulu; step names and guide controls show their English source. Farming guidance remains in English.' },
  ] },
  { when: '25 September 2026', sha: 'dd9e1562', changes: [
    'Garden Survey save and PDF errors show draft isiZulu beside English.',
    'A failed save now says to keep the screen open and retry.',
  ], tour: [
    { title: 'Check Garden Survey saving', where: 'Garden Survey', href: '/survey',
      detail: 'Choose isiZulu, reach your plan, then check Save and PDF messages.' },
  ] },
  { when: '25 September 2026', sha: '81ce3442', changes: [
    'Settings now shows Simple or All tools straight under the language choice.',
  ], tour: [
    { title: 'Find Simple or All tools', where: 'Home → Settings', href: '/home',
      detail: 'Tap the gear on Home: How much to show is right under the languages.' },
  ] },
  { when: '25 September 2026', sha: '19ea566f', changes: [
    'Simple mode now tidies Records, Crop plan, the Map, Study, Invoice and Exchange.',
    'In Simple the menu is shorter; All tools in Settings still shows everything.',
    'The Planting calendar now follows the crops in your own plan.',
    'Mentor, NGO and funder screens get a Simple view; Assessments has its menu back.',
  ], tour: [
    { title: 'Records in Simple', where: 'My Records', href: '/records',
      detail: 'See how much you kept, in one line; the charts are under All tools.' },
    { title: 'Crop plan in Simple', where: 'Crop plan', href: '/facilitator/crops',
      detail: 'Your beds by month, with one button to suggest a plan.' },
    { title: 'Your planting month', where: 'Planting calendar', href: '/calendar',
      detail: 'This month\'s planting, harvesting and care, for the crops you planned.' },
  ] },
  { when: '25 September 2026', sha: '403d0444', changes: [
    'Calendar advice and crop tasks show draft isiZulu beside English sources.',
    'Design Studio adds draft isiZulu controls; swale terminology remains held.',
  ], tour: [
    { title: 'Check planting advice', where: 'Planting Calendar', href: '/calendar',
      detail: 'Choose isiZulu; monthly chores and Lima advice retain their English source.' },
    { title: 'Check Design controls', where: 'Design Studio', href: '/design',
      detail: 'Choose isiZulu; swale width and photo controls keep source wording.' },
  ] },
  { when: '25 September 2026', sha: 'fd12838f', changes: [
    'Farmer Exchange controls add draft isiZulu beside English.',
    'Listing details stay as entered; transaction wording keeps its English source.',
  ], tour: [
    { title: 'Check Exchange language', where: 'Farmer Exchange', href: '/exchange',
      detail: 'Choose isiZulu and inspect the board and listing form. User-entered listing details remain unchanged.' },
  ] },
  { when: '25 September 2026', sha: '4a234130', changes: [
    'Settings has a new choice: Simple or All tools. Farmers start on Simple.',
    'Simple Home names your site once, with your next step on the green card.',
  ], tour: [
    { title: 'Try Simple and All tools', where: 'Home → Settings', href: '/home',
      detail: 'Tap the gear on Home, then choose under How much to show. All tools is the old Home.' },
  ] },
  { when: '25 September 2026', sha: '8e9bbdf6', changes: [
    'Garden Atlas search and map labels add draft isiZulu; site data stays as supplied.',
  ], tour: [
    { title: 'Check Atlas labels', where: 'Garden Atlas', href: '/atlas',
      detail: 'Choose isiZulu and open a point; data, sources and farming cautions remain unchanged.' },
  ] },
  { when: '25 September 2026', sha: 'd39ac418', changes: [
    'Training records add draft isiZulu for attendance, photos and sharing.',
  ], tour: [
    { title: 'Check the training record', where: 'Programme evidence', href: '/ngo',
      detail: 'Choose isiZulu and open a training session to check attendance and sharing wording.' },
  ] },
  { when: '25 September 2026', sha: '658185d2', changes: [
    'The site survey now opens over the full phone screen from the Farmer map.',
  ], tour: [
    { title: 'Open the site survey', where: 'Farmer map', href: '/farmer',
      detail: 'On a phone, open Site Survey; its introduction and questions should appear above the map.' },
  ] },
  { when: '25 September 2026', sha: 'c1e79c39', changes: [
    'The design learning pathway adds marked isiZulu drafts for navigation and exercises.',
    'Design lessons, model measurements and narration still identify their English content.',
  ], tour: [
    { title: 'Check design pathway language', where: 'My Studies', href: '/student/design',
      detail: 'Choose isiZulu; draft prompts show English source, while core lessons remain English.' },
  ] },
  { when: '25 September 2026', sha: '5f610aae', changes: [
    'A failed organisation survey send keeps your answers and lets you retry.',
    'Crop plan controls and chart accessibility labels add isiZulu drafts.',
  ], tour: [
    { title: 'Check survey retry', where: 'Surveys', href: '/surveys',
      detail: 'Choose isiZulu; if a send fails, your answers stay available for retry.' },
    { title: 'Check crop plan labels', where: 'Crop plan', href: '/facilitator/crops',
      detail: 'Choose isiZulu and inspect the plan controls; farming guidance remains in English.' },
  ] },
  { when: '25 September 2026', sha: 'fd4bd6ae', changes: [
    'Field visit controls and save notices show draft isiZulu beside English.',
    'Programme progress explains evidence and totals in draft isiZulu beside English.',
    'Training photo and report sharing choices show both languages before sharing.',
  ], tour: [
    { title: 'Check field visit wording', where: 'Mentor visits', href: '/mentor',
      detail: 'Choose isiZulu and open a visit; check the source beside draft controls.' },
    { title: 'Check programme sharing', where: 'Programme evidence', href: '/ngo',
      detail: 'Choose isiZulu and inspect training photo and funder sharing choices.' },
  ] },
  { when: '25 September 2026', sha: '949e0fd6', changes: [
    'Harvest and money charts now explain their figures in draft isiZulu beside English.',
    'The charts clarify unrecorded costs, harvest gaps and estimates before you act.',
  ], tour: [
    { title: 'Check record explanations', where: 'My Records', href: '/records',
      detail: 'Choose isiZulu and compare the chart notes with their English source.' },
  ] },
  { when: '25 September 2026', sha: '7f249ba4', changes: [
    'The login, password gate and sharing consent show marked isiZulu drafts beside English.',
    'The farmer map explains site data in isiZulu with the English farming source beside it.',
    'Community location and profile deletion choices show isiZulu drafts beside English.',
    'Crop prices show draft isiZulu beside English source and estimate labels.',
  ], tour: [
    { title: 'Check community privacy', where: 'Community profile', href: '/community/profile',
      detail: 'Choose isiZulu and read the paired location and deletion descriptions.' },
    { title: 'Check price explanations', where: 'Prices', href: '/prices',
      detail: 'Choose isiZulu and open a crop; compare the draft with its English source.' },
  ] },
  { when: '25 September 2026', sha: '05636cde', changes: [
    'Feedback form labels now follow the isiZulu setting.',
    'Feedback privacy and send consent show isiZulu drafts beside their English source.',
  ], tour: [
    { title: 'Check feedback privacy', where: 'Feedback', href: '/feedback',
      detail: 'Choose isiZulu and read what is sent before ticking the consent box.' },
  ] },
  { when: '25 September 2026', sha: '439db958', changes: [
    'Home marks its isiZulu interface as an unreviewed draft.',
    'Deleting a saved site shows isiZulu beside the exact English action.',
    'Study pages explain whether this module’s slides or audio remain in English.',
  ], tour: [
    { title: 'Check study media language', where: 'My Studies', href: '/student',
      detail: 'Choose isiZulu and open a module; any English slides or audio are identified.' },
  ] },
  { when: '25 September 2026', sha: 'cdae7c95', changes: [
    'Survey creators can add isiZulu labels to new and existing surveys.',
    'Farmers see any supplied isiZulu labels beside the English questions and choices.',
  ], tour: [
    { title: 'Check survey labels', where: 'Surveys', href: '/surveys',
      detail: 'Choose isiZulu. Organisation surveys show supplied labels beside their English source.' },
  ] },
  { when: '25 September 2026', sha: 'a2200c89', changes: [
    'The farmer goal and Design Studio link have marked isiZulu drafts.',
    'Soil suggestions pair isiZulu drafts with exact English source wording.',
  ], tour: [
    { title: 'Check soil wording', where: 'Farmer map', href: '/farmer',
      detail: 'Choose isiZulu and open soil details; read the English source beside each draft suggestion.' },
  ] },
  { when: '25 September 2026', sha: '315bbfe0', changes: [
    'Account access and consent choices show marked isiZulu drafts beside English.',
    'Design photo and size controls now follow the isiZulu setting.',
  ], tour: [
    { title: 'Check sharing choices', where: 'Account', href: '/account',
      detail: 'Choose isiZulu; each sharing choice keeps its English source beside the draft.' },
    { title: 'Check design controls', where: 'Design Studio', href: '/design',
      detail: 'Photo, status and dimension controls follow your language setting.' },
  ] },
  { when: '25 September 2026', sha: '98ce2fe1', changes: [
    'The site survey pairs isiZulu and English for saving and roof water checks.',
    'The crop planner has isiZulu controls; farming guidance remains in English.',
    'Records and invoices pair sensitive money guidance with isiZulu drafts.',
    'Programme report controls and PDF labels now follow the isiZulu setting.',
    'Back and menu controls now follow your isiZulu setting.',
  ], tour: [
    { title: 'Open the site survey', where: 'Sample farm', href: '/samples/farm',
      detail: 'Choose isiZulu and open Edit site survey. Roof water and save instructions show their English source.' },
    { title: 'Check your records', where: 'My Records', href: '/records',
      detail: 'Money and sync guidance keeps the English wording beside the isiZulu draft.' },
    { title: 'See the crop planner', where: 'Crop plan', href: '/facilitator/crops',
      detail: 'The note explains which crop instructions are still in English.' },
  ] },
  { when: '25 September 2026', sha: '95be15e8', changes: [
    'Calendar month labels now appear in isiZulu.',
    'Task Planner labels its English farming guidance.',
    'Report preparation headings and actions have isiZulu drafts.',
    'Offline sync keeps its isiZulu drafts with English source details.',
    'Garden Survey choices and plan show paired isiZulu drafts.',
  ], tour: [
    { title: 'See isiZulu calendar months', where: 'Planting Calendar', href: '/calendar',
      detail: 'Choose isiZulu and open the calendar month strip.' },
    { title: 'Check Task Planner language', where: 'Task Planner', href: '/cropplan',
      detail: 'The note above the plan says which guidance remains in English.' },
    { title: 'See the Garden Survey draft', where: 'Garden Survey', href: '/survey',
      detail: 'The choices and plan pair isiZulu drafts with their English source.' },
  ] },
  { when: '25 September 2026', sha: '16056954', changes: [
    'Contact messages now reach your mentor or organisation when your account is linked to one.',
    'The partners and pitch pages appear straight away when opened from a link.',
    'The partner pitch slide stays on screen when you turn your phone.',
  ], tour: [
    { title: 'Send a message', where: 'Contact', href: '/contact',
      detail: 'Choose your mentor, organisation or support and send a message.' },
    { title: 'Open the partner page', where: 'For partners', href: '/partners',
      detail: 'The page content is available as soon as the link opens.' },
  ] },
  { when: '25 September 2026', sha: 'f3ae3586', changes: [
    'The top bar now clears your phone\u2019s clock on every screen, not just some.',
  ], tour: [
    { title: 'Check the top bar on Journal', where: 'Field Journal', href: '/journal',
      detail: 'The title and Back button now sit clear of the clock and battery.' },
  ] },
  { when: '25 September 2026', sha: '44f938b4', changes: [
    'The Journal card on Home says “Notes & photos” in isiZulu.',
  ] },
  { when: '24 September 2026', sha: '25dfb01a', changes: [
    'The top bar no longer sits under your phone\u2019s clock and battery.',
    'Lesson slides are wider on a phone, so the picture is easier to see.',
  ], tour: [
    { title: 'See the wider lesson slides', where: 'My Studies \u00b7 Introduction to Permaculture', href: '/student',
      detail: 'Open the module and look at the slide \u2014 it now reaches the edge of its card.' },
  ] },
  { when: '24 September 2026', sha: 'af29e1cc', changes: [
    'Survey controls have isiZulu drafts and a review notice.',
  ] },
  { when: '24 September 2026', sha: 'b20f40eb', changes: [
    'Faint grey text across the app is darker, so it holds up in bright sun.',
    'Dark mode now works properly — cards, text and borders all follow it.',
  ], tour: [
    { title: 'Try dark mode on your screens', where: 'Account · Appearance & language', href: '/account',
      detail: 'Switch to dark, then open Journal and Calendar — both follow it now.' },
  ] },
  { when: '24 September 2026', sha: '01504a6d', changes: [
    'Plant Guilds lessons now show isiZulu reading and quiz drafts.',
    'Each lesson says language and local farming review is still due.',
  ], tour: [
    { title: 'Read Plant Guilds in isiZulu', where: 'My Studies · Plant Selection & Guilds', href: '/student',
      detail: 'Choose isiZulu, open Plant Selection & Guilds, and read a labelled lesson draft.' },
  ] },
  { when: '24 September 2026', sha: '5a9f11af', changes: [
    'Small Livestock now has twenty isiZulu slides and the woman’s narration.',
    'Its three isiZulu lessons and quizzes are marked as drafts for review.',
  ], tour: [
    { title: 'Hear Small Livestock in isiZulu', where: 'My Studies · Small Livestock Integration', href: '/student',
      detail: 'Choose isiZulu, open Small Livestock, and play a narrated slide.' },
  ] },
  { when: '24 September 2026', sha: '8483e254', changes: [
    'Water Harvesting now has isiZulu slides and the same woman’s voice as Seeds.',
    'The greywater lesson asks for qualified local advice before any reuse.',
    'The isiZulu lessons are marked as drafts.',
  ], tour: [
    { title: 'Hear Water Harvesting in isiZulu', where: 'My Studies · Water Harvesting', href: '/student',
      detail: 'Choose isiZulu, open Water Harvesting, and play a narrated slide. The greywater lesson is lesson 4.' },
  ] },
  { when: '24 September 2026', sha: 'f249ea06', changes: [
    'Soil Health now has isiZulu slides and the same woman’s voice as Seeds.',
    'Both are review drafts; slides 10–11 use matching still pictures.',
  ], tour: [
    { title: 'Hear Soil Health in isiZulu', where: 'My Studies · Soil Health', href: '/student',
      detail: 'Choose isiZulu, open Soil Health, then play a narrated slide. Review drafts are labelled.' },
  ] },
  { when: '24 September 2026', sha: '6d0c39b2', changes: [
    'Small Livestock now explains bee ranges and movement rules.',
    'Bee registration guidance names the activities covered by national rules.',
  ], tour: [
    { title: 'Read the bee lesson', where: 'My Studies · Small Livestock Integration', href: '/student',
      detail: 'Open Small Livestock and choose the bees lesson.' },
  ] },
  { when: '24 September 2026', sha: '072257f8', changes: [
    'Vegetables and Staples now has 18 isiZulu slides and the woman’s narration.',
    'The isiZulu lesson remains a draft for language and farming review.',
  ], tour: [
    { title: 'Hear Vegetables and Staples in isiZulu', where: 'My Studies · Vegetables and Staples', href: '/student',
      detail: 'Choose isiZulu, open Vegetables and Staples, and play a slide.' },
  ] },
  { when: '24 September 2026', sha: '9a3326e0', changes: [
    'The Introduction zones slide now shows a walking path with Zones 0–5.',
  ], tour: [
    { title: 'See the Zones picture', where: 'My Studies · Introduction to Permaculture', href: '/student',
      detail: 'Choose isiZulu, open Introduction, and view slide 15.' },
  ] },
  { when: '24 September 2026', sha: 'a59fbec9', changes: [
    'Food Forest Design now has 20 isiZulu slides.',
    'Hear the woman’s isiZulu narration; both are drafts for review.',
  ], tour: [
    { title: 'Hear Food Forest Design in isiZulu', where: 'My Studies · Food Forest Design', href: '/student',
      detail: 'Choose isiZulu, open Food Forest Design, then play a narrated slide.' },
  ] },
  { when: '24 September 2026', sha: '897edc38', changes: [
    'Reading the Landscape now has 21 isiZulu slides.',
    'Hear the woman’s isiZulu narration; both are drafts for review.',
  ], tour: [
    { title: 'Hear Reading the Landscape in isiZulu', where: 'My Studies · Reading the Landscape', href: '/student',
      detail: 'Choose isiZulu, open Reading the Landscape, then play a narrated slide.' },
  ] },
  { when: '24 September 2026', sha: '3b87d7c9', changes: [
    'Full-screen lesson text now fits your phone; use − and + to change its size.',
  ], tour: [
    { title: 'Fit a lesson slide', where: 'My Studies · Introduction to Permaculture', href: '/student',
      detail: 'Open Learning Outcomes full screen and use the size buttons above the slide.' },
  ] },
  { when: '24 September 2026', sha: '146257a1', changes: [
    'Market Gardening now shows 20 isiZulu still slides with its isiZulu narration.',
    'Three teaching diagrams show the farm record, sales routes and neighbour network.',
  ], tour: [
    { title: 'View Market Gardening in isiZulu', where: 'My Studies · Market Gardening', href: '/student',
      detail: 'Choose isiZulu, open Market Gardening, and view the narrated slides.' },
  ] },
  { when: '24 September 2026', sha: '66f24e47', changes: [
    'Seeds lessons 2 and 3 now show isiZulu reading and quiz drafts.',
    'Seed lessons now explain tomato crossing and why stored seed must be dry.',
  ], tour: [
    { title: 'Read more Seeds lessons in isiZulu', where: 'My Studies · Seeds', href: '/student',
      detail: 'Choose isiZulu, open Seeds lessons 2 and 3, and read the language review notice.' },
  ] },
  { when: '24 September 2026', sha: '1d40dcc6', changes: [
    'Introduction now has isiZulu slides and the same woman’s voice as Seeds.',
    'Seeds lesson 1 now has isiZulu reading and a quiz draft, labelled for review.',
    'The guided tour follows isiZulu when you choose it in Settings.',
  ], tour: [
    { title: 'Hear Introduction in isiZulu', where: 'My Studies · Introduction to Permaculture', href: '/student',
      detail: 'Choose isiZulu, open Introduction to Permaculture, then play a narrated slide.' },
  ] },
  { when: '24 September 2026', sha: '77b49be9', changes: [
    'Design views on your phone opens any Studio section, including Preview & Export.',
    'Map, Crop plan and Print / Export are under More in the Studio.',
    'In isiZulu, course cards show when slides or audio are still in English.',
  ], tour: [
    { title: 'Switch design views', where: 'Farmer map → Design Studio', href: '/farmer',
      detail: 'Open your site in Design Studio, then use Design views to choose a section.' },
  ] },
  { when: '24 September 2026', sha: '1ce587e1', changes: [
    'Your course comes first in My Studies; other courses have photos and guides are last.',
    'Landscape slides open clear; tap the picture to show or hide controls.',
  ], tour: [
    { title: 'View a lesson sideways', where: 'My Studies · lesson slides', href: '/student',
      detail: 'Open a lesson full screen, turn your phone sideways, then tap the slide to show or hide controls.' },
  ] },
  { when: '24 September 2026', sha: '81a0adf0', changes: [
    'Market Gardening now has 20 isiZulu voice clips marked as unreviewed drafts.',
    'The English voice remains available; lesson text has its own draft status.',
  ], tour: [
    { title: 'Hear Market Gardening', where: 'My Studies · Market Gardening', href: '/student',
      detail: 'Choose isiZulu, open Market Gardening, then play a narrated slide.' },
  ] },
  { when: '24 September 2026', sha: 'e1a0d221', changes: [
    'All 10 core module cards show labelled isiZulu draft names and descriptions.',
    'Lesson slides and narration still show their own language status.',
  ], tour: [
    { title: 'Check module names', where: 'My Studies · course list', href: '/student',
      detail: 'Choose isiZulu and look at the ten course cards and their draft labels.' },
  ] },
  { when: '24 September 2026', sha: '3bcbed40', changes: [
    'Slide images open inside My Studies with a visible Close button and zoom controls.',
  ], tour: [
    { title: 'View a slide image', where: 'My Studies · lesson slides', href: '/student',
      detail: 'Tap View slide image, zoom if needed, then tap Close to return to the same slide.' },
  ] },
  { when: '24 September 2026', sha: 'bae05c01', changes: [
    '24 core lessons now show unreviewed isiZulu reading and quizzes.',
    '3 held lessons stay in English; narration may also be English.',
  ], tour: [
    { title: 'Check draft lessons', where: 'Student course', href: '/student',
      detail: 'Choose isiZulu, open a core lesson, and check its draft notice and quiz.' },
  ] },
  { when: '24 September 2026', sha: '79653b5b', changes: [
    'Settings, offline map status and the map tool guide follow isiZulu as review drafts.',
    'Farming advice and technical report content still need source and language review.',
  ], tour: [
    { title: 'Check the map guide', where: 'Farmer map', href: '/farmer',
      detail: 'Choose isiZulu, open map tools, then open Lima’s map guide.' },
  ] },
  { when: '24 September 2026', sha: 'e282a368', changes: [
    'Map add choices and site progress labels follow isiZulu as review drafts.',
    'Next-step buttons follow isiZulu; farming guidance remains in English.',
  ], tour: [
    { title: 'Check farmer language', where: 'Farmer map and site report', href: '/farmer',
      detail: 'Choose isiZulu, open Add to my map, then view the site progress card.' },
  ] },
  { when: '24 September 2026', sha: 'e3d4e286', changes: [
    'More map drawing, naming and place controls follow isiZulu.',
    'Map category names and technical guidance remain in English for review.',
  ], tour: [
    { title: 'Check map controls', where: 'Farmer map', href: '/farmer',
      detail: 'Choose isiZulu, open map tools and inspect drawing and naming controls.' },
  ] },
  { when: '24 September 2026', sha: 'e56a5d2b', changes: [
    'Map place and drawing controls follow isiZulu; print details remain in English.',
    'Sample assessment statuses follow isiZulu; questions still need language review.',
  ], tour: [
    { title: 'Check map and assessment language', where: 'Farmer map and project assessments', href: '/farmer',
      detail: 'Choose isiZulu to see the map controls; assessment questions remain under review.' },
  ] },
  { when: '24 September 2026', sha: 'a94ac88a', changes: [
    'Offline download progress follows isiZulu and marks any English lesson media.',
    'Project assessment controls follow isiZulu; question wording still needs review.',
  ], tour: [
    { title: 'Check assessment language', where: 'Project assessments', href: '/assessments',
      detail: 'Choose isiZulu and read the review notice before using translated assessment text.' },
  ] },
  { when: '24 September 2026', sha: 'e252926a', changes: [
    'Settings and Field Journal controls follow isiZulu; example notes remain in English.',
  ], tour: [
    { title: 'Use the field journal in isiZulu', where: 'Field Journal', href: '/journal',
      detail: 'Choose isiZulu in Settings, then open a journal entry to see its controls.' },
  ] },
  { when: '24 September 2026', sha: 'ffebaba4', changes: [
    'My Studies shows the English lesson notice before the course list in isiZulu mode.',
    'Downloads flag English media; Plant Guilds voice flags pending review.',
    'More organisation access and portfolio controls respond to the isiZulu setting.',
  ], tour: [
    { title: 'Check a lesson download', where: 'My Studies → a module', href: '/student',
      detail: 'Choose isiZulu and open a module. Read the language notice before downloading or playing narration.' },
  ] },
  { when: '24 September 2026', sha: '106ca711', changes: [
    'More Design Studio, mentor and organisation controls respond to the isiZulu setting.',
    'Programme reports now say when their evidence and PDF text remain in English.',
  ], tour: [
    { title: 'Check the language of a programme report', where: 'Organisation → Reports', href: '/ngo',
      detail: 'Choose isiZulu and open Reports. The notice explains which report content remains in English.' },
  ] },
  { when: '24 September 2026', sha: '02ce8aa9', changes: [
    'Full-screen lesson slides now use large text that fits your phone in either direction.',
    'Animations fill the available height when you turn your phone sideways.',
  ], tour: [
    { title: 'See a lesson full screen', where: 'My Studies → a module → slides', href: '/student',
      detail: 'Tap Full screen. Turn your phone sideways for a larger animation. Tap the slide to show the controls.' },
  ] },
  { when: '24 September 2026', sha: '28e5beb2', changes: [
    'My Studies folds the courses and app guides until you open them.',
    'Lesson slides gained a full-screen view and picture zoom.',
    'IsiZulu screens now say when a lesson, quiz or voice is still in English.',
    'English lessons give clearer cautions for water, soil and planting decisions.',
  ], tour: [
    { title: 'Open a study course', where: 'My Studies', href: '/student',
      detail: 'Open the course list, then choose a module or the Design preview.' },
    { title: 'Read a slide on your phone', where: 'My Studies → lesson slides', href: '/student',
      detail: 'Tap Full screen on a lesson slide. Tap the slide to show its controls.' },
  ] },
  { when: '23 September 2026', sha: '39ebc4e9', changes: [
    'Raised Bed opens the bed block sizes and count above the Elements list.',
    'Ubhejane tree choices now reflect its warm climate; saved site analyses refresh.',
    'Frost-sensitive planting choices stay out of the palette when a site may freeze.',
    'Listed invasive plants stay out of new planting choices and site report recommendations.',
  ], tour: [
    { title: 'Place a bed block', where: 'Design Studio → Planting', href: '/design',
      detail: 'Tap Raised Bed, set the count and sizes, then place and rotate the block on the map.' },
    { title: 'Review planting advice', where: 'Site reports', href: '/reports',
      detail: 'Open a site report and review the suggested plants for your location.' },
  ] },
  { when: '23 September 2026', sha: '1d184155', changes: [
    'Lesson slides gained larger phone text and picture zoom.',
  ], tour: [
    { title: 'Read a lesson slide', where: 'My Studies → a module → slides', href: '/student',
      detail: 'Tap Full screen on a lesson slide, then tap the slide to show its controls.' },
  ] },
  { when: '23 September 2026', sha: 'd7f2299a', changes: [
    'My Studies folds the courses and app guides until you open them.',
    'Open lesson slides full screen and turn your phone sideways for a larger view.',
  ], tour: [
    { title: 'Choose a course', where: 'My Studies', href: '/student',
      detail: 'Open a course section to see its lessons or preview, and open the app guides when needed.' },
    { title: 'Make slides larger', where: 'My Studies → a module → slides', href: '/student',
      detail: 'Tap Full screen on the slide player. Turn your phone sideways, then tap Exit full screen.' },
  ] },
  { when: '23 September 2026', sha: '3730584f', changes: [
    'Food Forest lesson 3 now says cardboard can reduce grass growth; check for regrowth.',
  ], tour: [
    { title: 'Review the Food Forest quiz', where: 'Studies → Food Forest Design → lesson 3', href: '/student',
      detail: 'Read the sheet-mulching question and its explanation.' },
  ] },
  { when: '23 September 2026', sha: '71f4a1be', changes: [
    'Check variety rights and permission before sharing seed with neighbours.',
    'The quiz and final action card now show the permission check.',
  ], tour: [
    { title: 'Review community seed sharing', where: 'Studies → Market Gardening & Community → lesson 3', href: '/student',
      detail: 'Read the seed-sharing caution, answer the quiz and listen to slide 15.' },
  ] },
  { when: '23 September 2026', sha: 'dbf4a468', changes: [
    'Bee lesson 2 now describes what its flower video actually shows.',
    'Its honeybee ranges are described more carefully for South Africa.',
  ], tour: [
    { title: 'Review bee lesson', where: 'Studies → Small Livestock → lesson 2', href: '/student',
      detail: 'Watch the bee on slide 9 and read the native honeybee card on slide 11.' },
  ] },
  { when: '23 September 2026', sha: '5f41be93', changes: [
    'Water lesson 3 now asks you to check your roof material before collecting rain.',
    'The first-flush diagram is labelled as a concept still, with no drinking-water promise.',
  ], tour: [
    { title: 'Check roof collection', where: 'Studies → Water Harvesting → lesson 3', href: '/student',
      detail: 'Read lesson 3, listen to slide 14, and view the first-flush concept on slide 16.' },
  ] },
  { when: '23 September 2026', sha: '89bbca73', changes: [
    'Water lesson 2 now explains that catchment runoff alone cannot size a dam.',
    'Its dam picture and narration call for qualified site and spillway design.',
  ], tour: [
    { title: 'Review dam design', where: 'Studies → Water Harvesting → lesson 2', href: '/student',
      detail: 'Open Watch and listen, view slide 12, then review the dam safety questions.' },
  ] },
  { when: '23 September 2026', sha: 'cba197fc', changes: [
    'Water lesson 1 now compares two swale designs and calls for a local site check.',
    'Its pictures no longer promise deep root moisture or a safe overflow route.',
  ], tour: [
    { title: 'Check a swale site', where: 'Studies → Water Harvesting → lesson 1', href: '/student',
      detail: 'Open Watch and listen, view slides 2 to 7, then answer the contour and steep-land questions.' },
  ] },
  { when: '23 September 2026', sha: 'c3a85757', changes: [
    'Landscape lesson 3 now asks you to check local wind and frost before siting crops.',
    'Its pictures and narration show that a bed move alone cannot control late blight.',
  ], tour: [
    { title: 'Check wind and frost', where: 'Studies → Reading the Landscape → lesson 3', href: '/student',
      detail: 'Open Watch and listen, view slides 12 to 15, then answer the nursery and tomato questions.' },
  ] },
  { when: '23 September 2026', sha: '4f63b841', changes: [
    'Landscape lesson 2 now asks you to check your own sun, shade and frost pockets.',
    'Its frost picture and spoken lesson no longer promise protection from a wall.',
  ], tour: [
    { title: 'Check sun and frost', where: 'Studies → Reading the Landscape → lesson 2', href: '/student',
      detail: 'Open Watch and listen, view slides 8 to 11, then answer the two sun and frost questions.' },
  ] },
  { when: '23 September 2026', sha: 'ccd07edb', changes: [
    'Landscape lesson 1 now checks where rainwater goes before any digging.',
    'Its pictures and narration explain when excess water needs a safe route.',
  ], tour: [
    { title: 'Observe water safely', where: 'Studies → Reading the Landscape → lesson 1', href: '/student',
      detail: 'Open Watch and listen, view slides 4 to 7, then answer the water questions.' },
  ] },
  { when: '23 September 2026', sha: 'dc13ce50', changes: [
    'Introduction lesson 3 now asks you to check local wind before marking sectors.',
    'Its zone and windbreak pictures label the examples more clearly.',
  ], tour: [
    { title: 'Check zones and sectors', where: 'Studies → Introduction → lesson 3', href: '/student',
      detail: 'Open Watch and listen, view slides 15 to 20, then answer the windbreak question.' },
  ] },
  { when: '23 September 2026', sha: 'fdd773e9', changes: [
    'My Studies now keeps each course and guide list folded until you open it.',
  ], tour: [
    { title: 'Open a course', where: 'My Studies', href: '/student',
      detail: 'Tap a course heading to see its lessons or guides.' },
  ] },
  { when: '23 September 2026', sha: 'b336a9ec', changes: [
    'Introduction lesson 2 now checks the site before any water earthworks.',
    'Four pictures and the narration no longer promise crops will survive hail.',
  ], tour: [
    { title: 'Review the principles', where: 'Studies → Introduction → lesson 2', href: '/student',
      detail: 'Open Watch and listen, view slides 9 to 14, then answer the two lesson questions.' },
  ] },
  { when: '23 September 2026', sha: 'ff2668f1', changes: [
    'Small Livestock lesson 3 now shows feed entering and farm products leaving.',
    'Its stills and narration explain that only some nutrients return through compost.',
  ], tour: [
    { title: 'Follow nutrients through the farm', where: 'Studies → Small Livestock → lesson 3', href: '/student',
      detail: 'Open Watch and listen, then view slides 14 and 15 and the lesson diagram.' },
  ] },
  { when: '23 September 2026', sha: '36fd9746', changes: [
    'Introduction lesson 1 now checks water-sharing rules and supply before an agreement.',
    'Its two matching pictures and spoken explanations have been updated.',
  ], tour: [
    { title: 'Review the borehole example', where: 'Studies → Introduction → lesson 1', href: '/student',
      detail: 'Open Watch and listen, view slides 7 and 8, then answer the borehole quiz.' },
  ] },
  { when: '23 September 2026', sha: '12fdc12d', changes: [
    'Soil Health lesson 2 now explains why a wet compost heap needs air and dry material.',
  ], tour: [
    { title: 'Review the compost quiz', where: 'Studies → Soil Health → lesson 2', href: '/student',
      detail: 'Answer the question about a wet, slimy compost heap and read the explanation.' },
  ] },
  { when: '23 September 2026', sha: 'b184b7c5', changes: [
    'Small Livestock lesson 1 shows the chicken-tractor cautions in larger type.',
  ], tour: [
    { title: 'Read the chicken-tractor cautions', where: 'Studies → Small Livestock → lesson 1', href: '/student',
      detail: 'Open Watch and listen, then go to Rotate the Tractor Across the Plot.' },
  ] },
  { when: '23 September 2026', sha: '781a2a7c', changes: [
    'In Vegetables lesson 1, watch a seedling go into the bed and stay planted.',
    'In Market Gardening lesson 1, read the four harvest destinations at phone size.',
  ], tour: [
    { title: 'Watch the transplant', where: 'Studies → Vegetables → lesson 1', href: '/student',
      detail: 'Open Watch and listen, go to Seed or Seedling?, then play the eight-second clip.' },
  ] },
  { when: '22 September 2026', sha: '528e077a', changes: [
    'In Soil Health lesson 2, watch dry leaves and straw cover fresh green material.',
  ], tour: [
    { title: 'Watch the compost heap take shape', where: 'Studies → Soil Health → lesson 2', href: '/student',
      detail: 'Open Watch and listen, then play Build the Compost Heap.' },
  ] },
  { when: '22 September 2026', sha: 'a51ca51c', changes: [
    'In Small Livestock lesson 2, watch one bee move between two blossoms.',
    'Study clips awaiting visual review now show their lesson still pictures.',
  ], tour: [
    { title: 'Watch the bee move between blossoms', where: 'Studies → Small Livestock → lesson 2', href: '/student',
      detail: 'Open Watch and listen, then play Bees Moving Between Hive and Crops.' },
  ] },
  { when: '22 September 2026', sha: 'ff9577cc', changes: [
    'Plant Guilds lesson 3 uses its still picture while a new film is reviewed.',
    'Vegetables lessons 1 and 4 use their still pictures while new films are reviewed.',
  ], tour: [
    { title: 'Review the study stills', where: 'Studies → Plant Guilds or Vegetables', href: '/student',
      detail: 'Open Watch and listen; check Plant Guilds lesson 3, Vegetables lesson 1 or Vegetables lesson 4.' },
  ] },
  { when: '22 September 2026', sha: '714b1786', changes: [
    'The larger garden photo now stays on Home, even after many visits.',
  ], tour: [
    { title: 'See the garden', where: 'Home → Take a tour', href: '/home',
      detail: 'Scroll below the shortcuts to see the garden photo whenever you return.' },
  ] },
  { when: '22 September 2026', sha: '8eba11cf', changes: [
    'The garden photo on Home is much larger, with more of the farm in view.',
    'The seed animation card has been removed from Home.',
  ], tour: [
    { title: 'See the garden', where: 'Home → Take a tour', href: '/home',
      detail: 'Scroll below the shortcuts to see the larger garden photo and open the tour.' },
  ] },
  { when: '22 September 2026', sha: '154b49cb', changes: [
    'The farm plan sprout now waves when you hover over or tap it.',
  ], tour: [
    { title: 'Meet your farm plan sprout', where: 'Home → green card', href: '/home',
      detail: 'Hover over or tap the sprout to see it wave and read what it means.' },
  ] },
  { when: '22 September 2026', sha: '633fcf3f', changes: [
    'In Food Forest lesson 3, watch hands spread mulch over cardboard.',
  ], tour: [
    { title: 'Watch mulch cover cardboard', where: 'Studies → Food Forest → lesson 3', href: '/student',
      detail: 'Open Watch and listen, then view Prepare a Manageable First Area on slide 3 of 5.' },
  ] },
  { when: '22 September 2026', sha: '26472a11', changes: [
    'In Food Forest lesson 3, see mulch above cardboard in the overview picture.',
    'In Water Harvesting lesson 4, see the labelled greywater route and enlarge slide pictures.',
    'In Small Livestock, watch hens forage and a bee visit a blossom.',
    'In Farm Finance lesson 2, follow sales, cash and money owed across the source cards.',
  ], tour: [
    { title: 'See the mulch layer', where: 'Studies → Food Forest → lesson 3', href: '/student',
      detail: 'Open Watch and listen, then view slide 16.' },
    { title: 'Read greywater slides', where: 'Studies → Water Harvesting → lesson 4', href: '/student',
      detail: 'Open Watch and listen; enlarge a still or watch the labelled greywater route.' },
    { title: 'Watch the livestock clips', where: 'Studies → Small Livestock → lessons 1 and 2', href: '/student',
      detail: 'Open Watch and listen to see the hens and bee scenes.' },
    { title: 'Follow the finance cards', where: 'Studies → Farm Finance → lesson 2', href: '/student/finance',
      detail: 'Use Next card to see how a sale, cash and a later payment differ.' },
  ] },
  { when: '22 September 2026', sha: '5c606c8a', changes: [
    'The Take a tour garden photo on Home now stays fully visible.',
  ], tour: [
    { title: 'Garden tour photo', where: 'Home → Take a tour', href: '/home',
      detail: 'Scroll below the shortcut cards to see the full garden photo and tour invitation.' },
  ] },
  { when: '22 September 2026', sha: '9d216d80', changes: [
    'Open any Study slide picture at full size to read its details on your phone.',
  ], tour: [
    { title: 'Enlarge greywater slides', where: 'Studies → Water Harvesting → lesson 4', href: '/student',
      detail: 'Open Watch and listen, then use Open still image on slide 2 or 4.' },
  ] },
  { when: '22 September 2026', sha: '67ac4bf2', changes: [
    'Water Harvesting lesson 4 now labels non-food planting and washwater sources.',
  ], tour: [
    { title: 'Check the greywater route', where: 'Studies → Water Harvesting → lesson 4', href: '/student',
      detail: 'Open Watch and listen, then view slide 21.' },
  ] },
  { when: '22 September 2026', sha: '80c81387', changes: [
    'Food Forest lesson 3 now shows mulch over cardboard in its overview picture.',
    'Watch a bee on a blossom in Small Livestock lesson 2.',
  ], tour: [
    { title: 'See the mulch layers', where: 'Studies → Food Forest → lesson 3', href: '/student',
      detail: 'Open the lesson overview and look at the first planting stage.' },
    { title: 'Watch the bee visit', where: 'Studies → Small Livestock → lesson 2', href: '/student',
      detail: 'Open Watch and listen, then view slide 9.' },
  ] },
  { when: '22 September 2026', sha: '98ac62c1', changes: [
    'Open a lesson animation still at full size, then tap to zoom in.',
  ], tour: [
    { title: 'Read the farm record', where: 'Studies → Market Gardening → lesson 1', href: '/student',
      detail: 'Open Watch and listen. Use Open still image to read the whole record.' },
  ] },
  { when: '22 September 2026', sha: '51132398', changes: [
    'In Farm Finance lesson 2, see cash, sales and money owed change with each card.',
    'In Small Livestock lesson 1, watch real hens peck among plant remains.',
  ], tour: [
    { title: 'Follow the finance cards', where: 'Studies → Farm Finance → lesson 2', href: '/student/finance',
      detail: 'Open lesson 2. Use Next card to see why a later buyer payment is not another sale.' },
    { title: 'Watch hens forage', where: 'Studies → Small Livestock → lesson 1', href: '/student',
      detail: 'Open Watch and listen, then watch the first slide.' },
  ] },
  { when: '22 September 2026', sha: 'e8cf8ece', changes: [
    'The bottom navigation now responds as you move between pages.',
    'Journal entries, Contact choices and My Records pages now open with clear motion.',
  ], tour: [
    { title: 'Write in your journal', where: 'Home → Journal → New entry', href: '/journal',
      detail: 'Open a new entry, then choose a category to see your entries appear.' },
    { title: 'Choose who to contact', where: 'Home → Contact', href: '/contact',
      detail: 'Choose a recipient to see which contact is selected.' },
    { title: 'Switch records pages', where: 'My Records', href: '/records',
      detail: 'Move between Picked, Sold, Spent and Charts to see each page arrive.' },
  ] },
  { when: '22 September 2026', sha: '2692ad6d', changes: [
    'Tap the sprout on Home to see what it means and how your farm plan is growing.',
    'The next step, tour and farm-gate price cards now respond when you use them.',
  ], tour: [
    { title: 'Your farm plan sprout', where: 'Home → sprout on the green card', href: '/home',
      detail: 'Hover over or tap the sprout to see the five plan steps and your progress.' },
    { title: 'Farm-gate prices', where: 'Home → Prices', href: '/prices',
      detail: 'Choose a crop to see its price card appear.' },
  ] },
  { when: '22 September 2026', sha: '19506d4d', changes: [
    'Home shortcuts now respond as you open them, and the farm plan sprout is easier to see.',
    'Study lessons and crop plan months now open with a short, clear transition.',
    'My Records tabs now respond as you switch pages.',
  ], tour: [
    { title: 'Home shortcuts', where: 'Home', href: '/home',
      detail: 'Move over or tap a shortcut to see how it responds.' },
    { title: 'Study lessons', where: 'Study → a module and lesson', href: '/student',
      detail: 'Open a module, then a lesson, to see its content appear.' },
    { title: 'Crop plan months', where: 'Crop Planner → month availability', href: '/facilitator/crops',
      detail: 'Tap a month to see its crop details appear beneath the chart.' },
  ] },
  { when: '22 September 2026', sha: '17747f7', changes: [
    'Soil lessons now show living cover crops and the different effects of wind and rain.',
    'Lesson buttons fit small screens, and audio arrow keys no longer turn the page.',
    'App guides include sample screens to follow while you practise.',
  ], tour: [
    { title: 'Protecting your soil', where: 'Studies → Soil Health → Mulching and Cover Crops',
      href: '/student',
      detail: 'Open Watch and listen to see the new cover-crop and seasonal-risk pictures.' },
    { title: 'Practise making an invoice', where: 'Studies → Using ImbewuField → Make and manage an invoice',
      href: '/student/guides/invoices',
      detail: 'Follow the sample screens and check the saved invoice before sharing it.' },
  ] },
  { when: '22 September 2026', sha: '8b84d6f', changes: [
    'Your farm plan sprout now sways gently as you finish steps',
  ] },
  { when: '21 September 2026', sha: 'a831e18', changes: [
    'Your farm plan sprout grows as you finish steps',
    'Upcoming tasks now respond when you mark them done',
  ] },
  { when: '21 September 2026', sha: '91e28ca', changes: [
    'After refreshing, choose a short guide to the pages that changed.',
  ], tour: [
    { title: 'What’s new', where: 'Menu → What’s new', href: '/updates',
      detail: 'Find the full update history here whenever you want to revisit a change.' },
  ] },
  { when: '21 September 2026', sha: 'ec56c4e', changes: [
    'Save the Finance or Design reading pathway and check every page before leaving signal.',
    'Compare design options and download diagrams with their work, cost and care record.',
  ], tour: [
    { title: 'Offline learning pathways', where: 'Studies → Design or Farm Finance',
      href: '/student',
      detail: 'Open a pathway, save it, and check its pages before leaving signal.' },
  ] },
  { when: '21 September 2026', sha: '0f1c415', changes: [
    'Follow the full worked design decision from sources through care, cost and revision.',
    'Download the fictional model diagram and check its dimensions before using a real plan.',
  ], tour: [
    { title: 'Worked design demonstration', where: 'Studies → Design → Worked demonstration',
      href: '/student/design/worked',
      detail: 'Follow the source pack, compare two designs and see how later evidence changes the plan.' },
  ] },
  { when: '21 September 2026', sha: '51f019a', changes: [
    'Follow a fictional yard plan from source cards to a revised design decision.',
    'Compare two options, keep unknowns visible and discuss the evidence with a facilitator.',
  ], tour: [
    { title: 'Practice household', where: 'Studies → Design → Practice household',
      href: '/student/design/case',
      detail: 'See the fictional yard and the evidence behind its first design choices.' },
  ] },
  { when: '21 September 2026', sha: '98efb4e', changes: [
    'Keep your finance practice answers safe when another tab has saved a newer copy.',
    'Download your current practice answers as text if this device cannot save them.',
  ] },
  { when: '21 September 2026', sha: 'd6304a7', changes: [
    'Compare bed outlines with a gap, touching edges or overlap in a scale exercise.',
    'Check the areas and download the diagram with its sample dimensions.',
  ] },
  { when: '21 September 2026', sha: 'f9970ac', changes: [
    'Keep your design brief, evidence, choices and revisions together in a learning folder.',
    'Save the folder on this device or download your notes to discuss beside the plan.',
  ] },
  { when: '21 September 2026', sha: '7a31942', changes: [
    'Explore 18 design lesson drafts, from your household brief to reviewing a whole plan.',
    'Follow a practice household and check which design decisions the evidence supports.',
  ] },
  { when: '21 September 2026', sha: 'b6ee6ad', changes: [
    'Practise farm finance with connected source cards, checked calculations and a fresh retry.',
    'Save or print your practice answers; a facilitator reviews your explanations.',
  ] },
  { when: '21 September 2026', sha: '18f91b1c', changes: [
    'Explore Farm Finance: 24 English lesson drafts with worked practice.',
    'Use finance workbooks and a reading checklist; final assessment is still being prepared.',
  ] },
  { when: '21 September 2026', sha: 'b7613809', changes: [
    'Save an app guide with its picture and English recordings before leaving signal.',
    'Check what is saved, finish an interrupted download, or remove a guide’s recordings.',
  ] },
  { when: '21 September 2026', sha: 'f7530bf5', changes: [
    'Listen to each app-guide step in English, with controls to pause and replay.',
    'Practice feedback has its own recording after you choose an answer.',
  ] },
  { when: '21 September 2026', sha: 'e65025df', changes: [
    'Studies now explains how to turn mapped beds into a checked crop plan.',
    'Long crop details scroll on small screens so you can reach Edit and Close.',
  ] },
  { when: '21 September 2026', sha: 'e36e2d43', changes: [
    'Studies now guides you through Design Studio, Undo and checking a downloaded plan.',
    'Practise moving a sample bed while keeping its dimensions correct.',
  ] },
  { when: '21 September 2026', sha: '13725c81', changes: [
    'Studies now guides you through downloading lessons and checking them without signal.',
    'The download message now reminds you to check saved lessons before leaving signal.',
  ] },
  { when: '21 September 2026', sha: 'e9c92821', changes: [
    'Studies now explains how to connect site evidence, test results and saved reports.',
    'Practise checking source labels, report dates and exported copies before sharing.',
  ] },
  { when: '21 September 2026', sha: '0fb0f893', changes: [
    'Studies now guides you through exporting records and checking the evidence behind them.',
    'The phone CSV button now says it exports this month; chart periods are separate.',
  ] },
  { when: '21 September 2026', sha: '57d0419b', changes: [
    'Studies now guides you through past paper sales and checking invoice payments.',
    'Paid invoice copies say Invoice total instead of asking for that amount again.',
  ] },
  { when: '21 September 2026', sha: 'd983bfe7', changes: [
    'Studies now has a getting-started guide for practice, navigation and save checks.',
    'Learn how to leave the sample farm and find the same record again.',
  ] },
  { when: '21 September 2026', sha: '4f3fd9c9', changes: [
    'Back returns to your app guide after opening Records or another page.',
  ] },
  { when: '21 September 2026', sha: 'a6ef09af', changes: [
    'Studies now has a guide to reading Charts and tracing a figure to its record.',
    'A practice example shows why a running total is not your bank balance.',
    'Check each chart’s period, growing area and missing costs before comparing results.',
  ] },
  { when: '21 September 2026', sha: '02b445e7', changes: [
    'Studies now has a guide to recording a sale once and finding its invoice.',
    'Follow one invoice through two payments in a step-by-step practice example.',
    'Learn which payment details need a separate record, including instalment dates.',
  ] },
  { when: '21 September 2026', sha: 'a8cd790', changes: [
    'The windbreak lesson now shows wind moving through shelter toward the crops.',
    'A detailed homestead picture has clear labels and matching narration.',
    'Save Introduction to Permaculture again for the updated offline lesson.',
  ] },
  { when: '21 September 2026', sha: '1aad607', changes: [
    'Food Forest now takes you closer to mulch, tree care and weeding in a young garden.',
    'The illustrated tour has clear labels and matching narration.',
    'Forest and soil close-ups stay with the voice when you pause or skip ahead.',
    'Save Food Forest again to keep the updated picture and audio offline.',
  ] },
  { when: '21 September 2026', sha: 'af2b6c5', changes: [
    'Studies now has a guide to finding, mapping and reopening your site.',
    'Explore the difference between a place pin, a land boundary and growing beds.',
    'Practise the save and boundary steps with the sample farm.',
  ] },
  { when: '21 September 2026', sha: '71f65a3', changes: [
    'Studies now has guides for harvests and costs, beside the invoice guide.',
    'Practise checking weights, receipts and saved entries.',
    'My Records now shows cents: R12.50 stays R12.50.',
  ] },
  { when: '20 September 2026', sha: '4c08747', changes: [
    'Studies now includes a Using ImbewuField section with an invoice guide.',
    'Follow the steps to check payment, find saved invoices and avoid recording a sale twice.',
    'Print the guide or practise with the sample farm.',
  ] },
  { when: '20 September 2026', sha: 'ecb917a', changes: [
    'Soil Health now guides you through close-ups of soil structure, roots and surface cover.',
    'The new illustrated soil tour has clear labels and matching narration.',
    'Save Soil Health again to use its updated picture and audio offline.',
  ] },
  { when: '20 September 2026', sha: 'c9194d7', changes: [
    'Food Forest now guides you through seven planting layers in a detailed illustrated garden.',
    'Each highlighted layer has a clear label and matching narration.',
    'Save Food Forest again to use its updated picture and audio offline.',
  ] },
  { when: '20 September 2026', sha: '802d223', changes: [
    'Small Livestock now shows lifelike hens foraging after harvest.',
    'The new chicken scene has matching narration and readable lesson text.',
    'Save Small Livestock again to use its updated picture and audio offline.',
  ] },
  { when: '20 September 2026', sha: 'b067813', changes: [
    'Studies now has richer lesson pictures and eight new scenes you can watch.',
    'Read the full slide narration below each lesson picture.',
    'If audio or video fails, retry it or keep reading the lesson.',
    'Water, soil, seeds, growing and animal guidance has clearer local checks.',
    'On phones, Ask Lima sits above Studies so it no longer covers lesson text.',
    'Download updated study modules again to keep the corrected lessons offline.',
  ] },
  { when: '20 September 2026', sha: '1a1b532', changes: [
    'Market Gardening now has 20 English slides and three teaching animations.',
    'Watch harvest records, surplus routes and growers sharing resources.',
  ] },
  { when: '20 September 2026', sha: 'b5aec11', changes: [
    'Small Livestock now has 20 English slides and three teaching animations.',
    'Watch a chicken tractor, bee pollination and the manure-to-compost nutrient loop.',
  ] },
  { when: '20 September 2026', sha: 'fc71778', changes: [
    'Food Forest now has 20 English slides and three teaching animations.',
    'Watch the seven layers, climate choices and the planting sequence.',
  ] },
  { when: '20 September 2026', sha: '7814c97', changes: [
    'Vegetables and Staple Crops now has 18 English slides with its original narration.',
  ] },
  { when: '20 September 2026', sha: '235c5da', changes: [
    'Soil Health now has 20 English slides and three teaching animations.',
    'Watch living soil, compost layers and how mulch protects soil from rain.',
  ] },
  { when: '20 September 2026', sha: 'a391236', changes: [
    'Reading the Landscape now has 21 English slides and four teaching animations.',
    'Watch water flow, seasonal shadows, wind and cold air, and a site map being drawn.',
  ] },
  { when: '20 September 2026', sha: 'e2bdb6b', changes: [
    'Introduction now has 22 English slides and three optional teaching animations.',
    'Watch borehole choices, planting diversity and windbreak placement.',
  ] },
  { when: '20 September 2026', sha: '97e22ef', changes: [
    'Water Harvesting now has 24 English slides and six optional teaching animations.',
    'Mzomoyethu clips show swales soaking water and safely overflowing into the pond.',
    'Animations fit their full frame and finish before the lesson turns the page.',
    'English audio fallback is clearly labelled and included in offline downloads.',
  ] },
  { when: '20 September 2026', sha: 'b69d7bf', changes: [
    'Open report diagrams and charts at full size, then zoom and scroll to read details.',
    'Close the enlarged view to return to the same place in your report.',
  ] },
  { when: '20 September 2026', sha: 'd28077d', changes: [
    'Choose a short or comprehensive site survey, with illustrated guidance along the way.',
    'Review your observations and harvest months before saving your survey.',
    'Production records now inform your site report; blank quantities stay unknown.',
    'Read reports at a glance, as a field guide, or with every chapter and visual.',
    'Find full-report chapters quickly and see charts in the shorter screen views.',
    'iPad reports have more reading room, and survey Save stays visible with larger text.',
  ] },
  { when: '19 September 2026', sha: 'cbd4841', changes: [
    'Site reports for a saved design open with a drawn plan: boundary, house, beds and trees.',
    'New report pictures show rain by month, your water budget, sun and wind, and soil.',
    'A build timeline, land use and design progress show what to do first and what is left.',
    'Chapters carry concept pictures, such as roof to tank, swales, compost and windbreaks.',
    'The downloaded PDF has the same pictures, starting with the site plan on the cover.',
    'On a phone the report fills the screen. Open View and print options when you need them.',
    'Wide report pictures tell you when they slide sideways.',
    'The sample farm plan no longer draws plots and paths through the house.',
  ] },
  { when: '10 September 2026', sha: '91dba96', changes: [
    'Assessments now puts response progress, review work and learning actions first.',
    'Tap a summary or assessment stage to filter the list, then open its results.',
    'Expand the assessment guide when needed. The active bottom tab is easier to read.',
  ] },
  { when: '9 September 2026', sha: 'ab14d5f', changes: [
    'The Home Photo button opens your camera or photo library without taking you to the map.',
    'Review your photo in Lima before sending it, or close to return to Home.',
  ] },
  { when: '9 September 2026', sha: '066bcd0', changes: [
    'Organisations, mentors, funders and admins can open every lesson.',
    'Farmers unlock lessons as they progress; student previews can browse the course.',
    'Plant Guilds now includes isiZulu slides, narration and labelled video.',
  ] },
  { when: '9 September 2026', sha: 'ed9a797b', changes: [
    'Prepare your device in Offline & sync before closing the app without internet.',
    'Save visits, attendance, signatures, photos and assessment answers without signal.',
    'Keep unfinished fieldwork drafts and send saved entries when you reconnect.',
    'See waiting entries, review conflicts and download a copy of unsent work.',
    'Read downloaded programme records and use the map’s Offline canvas.',
  ] },
  { when: '9 September 2026', sha: '332d934', changes: [
    'Mentor actions and visit records show profile photos and garden names.',
    'An illustrated garden visit guide and coverage bar make fieldwork easier to scan.',
    'Saved profile photos now appear in mentor fieldwork and learning cards.',
    'Choose indicators for donated food, nurseries, training and environmental work.',
  ] },
  { when: '9 September 2026', sha: 'fa36a38', changes: [
    'Plant Guilds now has illustrated slides, English narration and eight short videos.',
    'Learn how to choose support plants, prune for mulch and thin as fruit trees grow.',
    'Download Plant Guilds again to update any saved offline narration.',
  ] },
  { when: '8 September 2026', sha: 'c72705a0', changes: [
    'Mentor priorities show due actions, participant coverage and practical visit guidance.',
    'Choose ACT SEF food security or general support as the field team’s programme focus.',
    'Record garden skills, GPS locations and dated evidence when completing visit actions.',
    'Search assigned gardens and keep visit filters, report figures and charts together.',
  ] },
  { when: '8 September 2026', sha: '650c7bf', changes: [
    'Add attendance IDs, signatures, certificates, photos and feedback to training records.',
    'Save the training venue with GPS, view its map or open Google Maps directions.',
    'Programme reports include key figures, charts and signed attendance tables.',
    'Tour screens have fewer repeated notices and clearer text on cards and controls.',
    'Record past sales with the original paper invoice reference and payment date.',
    'Link an existing sale to an invoice without counting kilograms or income twice.',
    'Keep original expense slip photos on this device and reopen or download them.',
    'Mentor visits now retain agreed actions, responsible people and follow-up dates.',
  ] },
  { when: '8 September 2026', sha: '27810ae', changes: [
    'Tour and Tips stay at the top of the menu; Home invites you for your first 30 openings.',
    'Saving a sale creates its invoice, ready to view, share or print.',
    'Explore orchard harvests and sales alongside vegetables in the tour.',
    'Garden invoices have a logo and complete contact and banking details.',
    'Dictate visit notes, review AI cleanup and attach photos to each mentor visit.',
    'Switch paid AI tools on or off in Settings.',
    'Money charts label the balance as cash surplus or cash shortfall.',
  ] },
  { when: '7 September 2026', sha: '435f97f', changes: [
    'Choose the saved map versions for each report and track which maps you have reviewed.',
    'Report maps have sharper previews; the checklist opens the relevant design step.',
    'Read one sowing calendar and open the full crop-plan report separately.',
    'New reports group suitable crops, fruit, nuts and useful indigenous plants together.',
  ] },
  { when: '7 September 2026', sha: '3b8a689', changes: [
    'Report checks now show saved boundary dimensions and available design maps.',
    'Open your saved maps from the checklist without generating another set.',
  ] },
  { when: '7 September 2026', sha: 'eac00d5', changes: [
    'Site reports now use compact crop rows, a monthly bed drawing and one seasonal calendar.',
    'Add your seed variety and download or attach the saved crop working plan.',
  ] },
  { when: '7 September 2026', sha: 'b37644a', changes: [
    'Site reports show the garden name, saved date and original settings when recorded.',
    'New reports save as separate versions. Choose a map, photo or no cover picture.',
    'Phone headers and field-team statistics take less space, with single-line tabs.',
    'My Studies has illustrated modules and lessons, with compact progress and offline tools.',
    'Tour crop rows show harvests and sales, with clearer headings and lighter record cards.',
    'View invoices and receipts from the records, and open a complete lender summary.',
    'Design Map replaces Exact Canvas. Gates have a move handle and length-only sizing.',
    'Finished maps show an open gate and a gap in the fence. Tour stops open feature tips.',
  ] },
  { when: '6 September 2026', sha: '9df6298', changes: [
    'Tour learning, invoices, mentor support and programme reporting in about 15 minutes.',
    'Use the Tour button beside the menu for instructions, previous and next stops.',
    'Tour progress stays in your tab when you reload. Practice farm edits still reset.',
    'Start with garden pictures, try an editable plan, and reach every Records header control.',
    'Detailed report photos now compress to fit, so the sample PDF can finish.',
  ] },
  { when: '6 September 2026', sha: '9c6bf79', changes: [
    'Reports now opens Saved sites and Saved reports, with a new-site map option.',
    'The report checklist helps you add photos, test results, survey details and your design.',
    'Tree illustrations and visual guides appear within the full-colour report chapters.',
    'Funder progress now includes growing areas, harvests, sales, costs and other indicators.',
  ] },
  { when: '6 September 2026', sha: 'a120d93', changes: [
    'Site reports now open with photographs, key figures and charts from the saved plan.',
    'Choose a full-colour PDF with charts and images, or a separate ink-saving edition.',
    'All 18 garden examples have new visual reports with their own photographs and figures.',
  ] },
  { when: '6 September 2026', sha: '5a13fe9', changes: [
    'Sample controls moved into the menu, freeing the bottom of the screen.',
    'The chooser shows all five roles and checks your real account access.',
    'Back buttons added to missing page headers, including Account and Map.',
  ] },
  { when: '6 September 2026', sha: '12502e5', changes: [
    'Every sample garden has a completed report PDF, with its photo, layout and figures.',
    'Open reports directly from garden cards, or generate a fresh copy from the garden view.',
  ] },
  { when: '6 September 2026', sha: 'b7bdeef', changes: [
    'Sample gardens have their own reference photos and planted-area records.',
    'Browse funded gardens by area, and try a Lima example for your role.',
    'Sample reports open ready to read; Generate new report sits beside the report options.',
    'Harvest examples now show produce reference photographs.',
  ] },
  { when: '6 September 2026', sha: '337b832', changes: [
    'Crop-plan pictures fit inside the timeline bars, with crop names beside them.',
    'Recent harvests show matching crop artwork when you have not added a photo.',
    'Map sheets open with Plain paper selected; you can still choose a photo or satellite.',
    'The illustrated card palette is now standard, without a view-switch button.',
  ] },
  { when: '6 September 2026', sha: '8b1f9d4', changes: [
    'Open Browse sample gardens from the menu to choose among 18 examples.',
    'Each garden now opens on its own layout, with people and an example report.',
    'The reused aerial picture is clearly labelled as a shared reference photo.',
  ] },
  { when: '5 September 2026', sha: 'a83605e', changes: [
    'Tap profile and site photos to open a larger view.',
    'Explore 18 sample gardens, with regional names and Sesotho-speaking groups.',
    'Try the farm tour, sample evidence report and feedback form from Settings.',
  ] },
  { when: '5 September 2026', sha: 'c7f5940', changes: [
    'Organisation: check a member’s saved access and assigned farmer group.',
    'Sample chooser: scroll to every card and button above the bottom banner.',
  ] },
  { when: '5 September', sha: 'e3d817fb', changes: [
    'Record training attendance, venue photos and progress milestones.',
    'Add partner logos to reports; try new sample photos and a smaller sample bar.',
    'Crop pictures in lists are larger and easier to recognise.',
    'Organisation replaces NGO, with a Control centre for people and mentor teams.',
    'Try sample area edits, inbox replies, field visits and downloadable programme reports.',
  ] },
  { when: '5 September', sha: '3e79be00', changes: [
    'NGO and funder dashboards have clearer labels and matching white cards.',
    'Sample views have aligned buttons, clearer icons and one language control.',
  ] },
  { when: '5 September', sha: 'b38ef59e', changes: [
    'Choose NGO, funder and farmer samples from one shared sample workspace',
    'Scroll dashboard sections and find People & access directly in the NGO dashboard',
    'Try sample assessment summaries and practise changing what funders can see',
  ] },
  {
    when: '5 September',
    sha: '048ab920',
    changes: ['Sign-in errors now identify the method that failed, instead of always blaming Google'],
  },
  {
    when: '5 September',
    sha: 'ce2daed4',
    changes: [
      'Sample returns now show assigned bed sales, staple preparation and shared costs',
      'Google sign-in on phones avoids the redirect that can return you to the login screen',
    ],
  },
  {
    when: '5 September',
    sha: 'dd019b65',
    changes: [
      'Track recorded returns per m² for vegetable beds, staple plots and both together',
      'Assign sales and costs to growing areas without guessing how shared costs are split',
      'NGOs can record checked production areas and share selected totals with funders',
    ],
  },
  {
    when: '5 September',
    sha: '32331d62',
    changes: [
      'Site reports show larger saved maps, photos and crop illustrations',
      'Choose one-page, five-page or full reports and print with less ink',
      'Report summaries and section controls now include isiZulu',
      'Report figures follow your saved design and show missing readings',
    ],
  },
  {
    when: '5 September',
    sha: '2fc94c72',
    changes: [
      'NGOs can assign project assessments, review responses and share approved funder summaries',
      'Assessment questions are available in English and isiZulu',
      'Your account explains your access and lets you explore sample roles',
      'Funders see a simpler menu with their own workspace',
    ],
  },
  {
    when: '5 September',
    sha: '5a58548d',
    changes: [
      'Food and field charts line up with all 24 crop-plan months and scroll together',
      'From today keeps one-off crops in their own season, including across New Year',
    ],
  },
  {
    when: '5 September',
    sha: '9111dea1',
    changes: [
      'AI map controls stay hidden unless you are approved for experimental testing',
      'Your Exact Canvas and saved maps remain available',
    ],
  },
  {
    when: '4 September',
    sha: 'f6d1ea1',
    changes: [
      'Invoices show the editor beside a larger preview on a laptop or landscape tablet',
      'Prices, tasks and community cards spread across the space on larger screens',
      'The farmer exchange scrolls through every listing',
      'Account, contact, survey and journal pages now adjust to phone, tablet and desktop widths',
      'Printed invoices still fill an A4 page',
    ],
  },
  {
    when: '4 September',
    sha: '0631f44',
    changes: [
      'Month tasks are grouped by job and crop — spacing is said once, not once per bed',
      'The harvest list shows each crop as a share of your total, with a bar to compare',
      'The food months chart is drawn bigger, with the number of crops on each bar',
      'Your crop plan now fills a laptop or tablet screen — year two is no longer off the side',
      'The home screen uses the whole width of a laptop instead of one narrow column',
      'The month row stays put at the top while you scroll down your beds',
      'Crop names in the suggested plan are readable again on the dark theme',
      'Your money sheet now uses the full width of a laptop screen',
      'The design map now always opens as the exact map you drew',
    ],
  },
  {
    when: '29 August',
    sha: '452fec7',
    changes: [
      "Home now puts Lima's next step before site figures and weather",
      'The home screen now uses desktop space while keeping the phone order clear',
      'Repeated site details stay hidden when the last and main site are the same',
      'Turnips, chillies and true spinach now show their own crop pictures',
      'The sample farm now opens from a welcoming South African garden picture',
      'Crop pictures now use far less data without losing phone-sized detail',
      'A slideshow for meetings now shows the live app to partners, with a print-to-PDF copy',
      'Your picked, sold and spent money now lives in one book',
      "Lima's chat button now stays out of the way of other buttons on busy pages",
      'Tap Picked, Sold or Spent at the top — the charts are in there too',
      'What you sold and spent this month now shows on every page of that book',
      'One money door on the home screen and in the menu, not two',
      'Programme reports now remember which organisation they belong to',
      'Catalogue plants now show their own picture, with fruit and flowers easy to see',
      'The design map now uses the matching overhead crown for each named plant',
      'Fair-use limits now share the AI helpers out, so one visitor cannot use them all up',
      'The funder money chart now says when no one shares sales, instead of inventing a scale',
      'Funder charts now say when picked and sold come from different farmers, never guessing',
      'A sold bar is never drawn shorter than the sold figure printed above it',
      'Lima now knows about your sharing settings and can say who sees what',
      'The smallest text on farmer pages has been bumped up to stay readable in the sun',
      'Map trees and garden pictures now stay on your phone after an update',
      'Those pictures are also much smaller now, so the first download costs far less data',
      'Tapping a report with no signal now tells you, instead of doing nothing at all',
      'When writing a report fails for lack of signal, it now says so in plain words',
      'Programme funders get their own view: progress, harvests and sales across a cohort',
      'That funder view only ever shows what each farmer has agreed to share',
      'A public page now introduces the app to NGOs and funders, with a link to get it',
      'Trying the app without an account now shows the funder and NGO screens with sample data',
      'The sample farm now says AI pictures are off there, instead of quietly spending',
      'Each organisation now provably sees only its own gardens, visits and courses',
      'Sharing switches in the try-it farm now hold, instead of switching themselves off',
      'Text on the funder and NGO programme views is now easier to read on a phone',
      'Trying the app without an account now also opens the Study and Mentor pages',
      'Mentors now see the course work they assigned a trainee, not a blank list',
    ],
  },
  {
    when: '27 August (late)',
    sha: 'f9b5338',
    changes: [
      'Choose your language first, before the Start button, when you set the app up',
      'You can change language on a phone now — Settings, at the top',
      'The language you pick in your account now actually changes the app',
      'The bar at the bottom asks Lima for help instead of waiting for typing',
    ],
  },
  {
    when: '27 August (evening)',
    sha: '80ae8f2',
    changes: [
      'The Journal is for notes and photos, not for logging harvests',
      'Harvest weights and sales go in My Records — the Journal now says so',
      'The Journal also tells you it is kept on this phone only',
      'The menu shows only the pages your account can open',
    ],
  },
  {
    when: '27 August',
    sha: '2a35eed',
    changes: [
      'The sharing switches you set yesterday now actually reach your programme',
      'Your programme sees only the categories you switched on — and only your own organisation',
      'If you share nothing, you are not on their list at all',
    ],
  },
  {
    when: '26 August',
    sha: '67080d0',
    changes: [
      'You decide what your programme can see: Account → What you share',
      'Nothing is shared until you switch it on — each thing separately',
      'Sharing what you harvested no longer shares what you earned',
      'One button stops all sharing, any time',
    ],
  },
  {
    when: '24 August',
    sha: '9e27855',
    changes: [
      'Your lender pack adds up: the table now matches the total above it',
      'Avocado and Avocados are one tree again, not two',
      'The panel your funder opens names your real crop, with the right picture',
      'Malabar spinach and pigeon peas stay in the orchard, not on a vegetable bed',
      'Your records are visible to your own organisation only',
    ],
  },
  {
    when: '23 August',
    sha: 'aec85dc',
    changes: [
      'Fruit, nuts and berries can be recorded now — your orchard is in the crop list',
      'The orchard has its own figures: kilograms picked, rand taken, and price a kilogram',
      'One fruit is one row, however you spelt its name when you logged it',
      'A staple plot standing bare for months is now named on your plan, with the reason',
      'An Orchard button counts the trees in your totals, or leaves them out',
      'When it leaves them out, the screen names the fruit and the kilograms \u2014 picked and sold',
      'Rand totals always count every sale — only the kilograms follow that button',
      'Finance opens with a cash-flow graph — money in against money out, month by month',
      'A harvest graph shows what you picked, what you sold, and what stayed on the farm',
      'A second view puts your plan\u2019s benchmark beside what you have actually picked',
      'Finance now lists what the crop plan says is coming up to harvest',
      'The menu button is on every screen, so no screen is a dead end',
      'Invoices head with your enterprise name and logo, with prices already suggested',
      'The finance demo runs in sample mode instead of writing rows into your real books',
      'The crop-plan picker draws each farm instead of listing it by name',
      'Kale can be scheduled now; its yield figure is labelled international, not South African',
    ],
  },
  {
    when: '22 August',
    sha: '3f44004',
    changes: [
      'A Production score says what a square metre of your plan earns, in rands',
      'That score is split between vegetable beds and staple plots, which earn very differently',
      'The score card names what it assumes you sell, what is lost, and which price',
      'A two-page quick print: a calendar for the wall, and the tasks that go with it',
      'The workload chart in the crop-plan PDF agrees with the field sheets beside it again',
      'The Field utilization chart lines up with its own month labels again',
      'Chilli is its own crop now, separate from peppers',
      'Onion, Swiss chard and potato sowing months follow the KZN department\u2019s own table',
    ],
  },
  {
    when: '21 August',
    sha: 'cfd0bd9',
    changes: [
      'A new figure says whether your plan\u2019s yield is in line with the ground it uses',
      'When a crop you chose does not make it into the plan, the plan says why',
      'A bed that is only part taken can take a starter crop in the room that is left',
      'A one-off sowing whose month has passed reads as history, not as work still ahead',
      'First-season notes no longer promise a gap the repeating cycle cannot close',
      'Starter crops are ranked by months they feed you, not how fast they clear ground',
    ],
  },
  {
    when: '20 August (evening)',
    sha: 'eb1fe7a',
    changes: [
      'The whole-year plan now adds one-off starter sowings to cover your first bare months',
      'Those rows are marked "first season only" — on screen, in the PDF and in the report',
      'A bed or plot is no longer shown carrying more crops at once than it has room for',
      'A starter raised in trays keeps its planting-out job and seedling list for that month',
      'A plot no longer gets two main crops sown over each other in its first season',
    ],
  },
  {
    when: '20 August',
    sha: '5187094',
    changes: [
      'Suggest a plan can now plan the whole year, not just from today',
      'It tries all 12 starting months and keeps the one with the fewest fresh-harvest gaps',
      'The whole-year card says what to sow now and which sowings wait for next season',
      'A crop whose window is open but has no room yet is named, with the month a spot opens',
      'Delete questions now show as proper in-app dialogs instead of quietly cancelling',
      '"Clear all" on the crop plan works again; the Back button no longer covers the header',
      "The map's Layers panel can be resized by its corner handle again",
      'Design Studio: a crop plan link in the header, and no more doubled preview map',
      'The crop plan farm picker lists Design Studio farms and tells twin names apart',
    ],
  },
  {
    when: '20 August',
    sha: 'f4d7acf',
    changes: [
      'Plan notes now lead with warnings in plain words; long lists fold behind one line',
      'Your plan keeps those notes after you accept it — "Why this plan chose what it chose"',
      'Crops waiting for their sowing window are listed with the month they can go in',
      'Adding a crop to a busy bed now names the crops it would compete with, and when',
      'The Seeds & seedlings list is grouped by the month to buy each packet or tray',
      'Task Planner shows the real jobs from your crop plan in every month they are due',
      'Stored crops now say how long they keep and what storage they need — tap a chart month',
      'Turnips now carry a sourced price; true spinach says honestly why it has none',
    ],
  },
  {
    when: '20 August',
    sha: '7fa68e3',
    changes: [
      'Commercial plans now use every bed you set aside — none are skipped in silence',
      'The plan now says why any bed was left empty, and what you can do about it',
      'Stored crops like maize and beans now show how long they feed you after harvest',
      'Two new crops: true spinach and turnips, with sourced planting windows',
      'Coastal farms can now be offered pepper and tomato sowings through spring',
      'Winter cover crops now prefer the rotation-friendly choice for each plot',
    ],
  },
  {
    when: '19 August',
    sha: '5f783d9',
    changes: [
      "Planting windows now follow your farm's own rainfall, not the nearest big city's",
      'Crop families no longer repeat in beds; seedlings stay there from planting month',
      'Harvest-loss slider now starts at 25% — the researched figure for SA farmers',
      'Your household size shows how much veg your family needs year-round',
      'Orange, Lemon and Grapefruit now have their own tree cards',
      'Painted map styles no longer cover the exact master drawing',
      'Weather panel icons are bigger and easier to read',
    ],
  },
  {
    when: '19 August',
    sha: '6c453fd',
    changes: [
      'Full-design maps now give the drawing more room and use one clear grouped legend',
    ],
  },
  {
    when: '19 August',
    sha: 'cb7290b',
    changes: [
      'Named tree cards now place immediately; use Other to choose from the full catalogue',
      'High-quality Gemini map renders now use Gemini Pro instead of the draft model',
    ],
  },
  {
    when: '18 August',
    sha: '032c90d',
    changes: [
      'Every expanded layer group now has its own Select box',
      'Saved maps now fill the centre so you can judge them at a useful size',
      'You can lock a map layer from moving while keeping it visible',
      'The Moringa card now has a larger, clearer tree picture',
    ],
  },
  {
    when: '18 August',
    sha: 'e95c732',
    changes: [
      'Gemini maps now start from cleaner placement marks for a less sticker-like aerial plan',
    ],
  },
  {
    when: '18 August',
    sha: 'e4efffe',
    changes: [
      'Every Layers row now opens so you can see the controls beneath it',
      'Planting controls are now a neater, single-column list',
      'The Moringa tree card now shows its long seed pods',
    ],
  },
  {
    when: '18 August',
    sha: 'e2a7bf7',
    changes: [
      'Tree cards show recognisable front views again while plan maps keep measured top views',
      'Water controls now open inside the Water layer instead of sitting in a separate section',
      'Whole-design AI maps no longer keep a result that erases the site into blank paper',
      'The full Layers panel now fits on desktop without scrolling',
      'Each saved map now has its own delete button',
    ],
  },
  {
    when: '17 August',
    sha: '01e05fb',
    changes: [
      'Preview & Export now opens your latest saved map for the selected sheet',
    ],
  },
  {
    when: '17 August',
    sha: 'fcdae3d',
    changes: [
      'Studio panels now switch layouts and resize from three element cards down to one',
    ],
  },
  {
    when: '17 August',
    sha: 'd416b12',
    changes: [
      'Layers now have clear map icons, visibility eyes and select-all ticks',
    ],
  },
  {
    when: '17 August',
    sha: 'da4ca5f',
    changes: [
      'Large saved-map galleries no longer crash phones before a sheet can render',
    ],
  },
  {
    when: '17 August',
    sha: 'dc5dd03',
    changes: [
      'Phone renders no longer get stuck while locking a High-quality exact map',
    ],
  },
  {
    when: '16 August',
    sha: '0d2f282',
    changes: [
      'Saved maps now marks older layouts clearly instead of presenting them as current',
    ],
  },
  {
    when: '16 August',
    sha: 'b731a32',
    changes: [
      'Try the photo again now restores the design photo after the app opens in light mode',
    ],
  },
  {
    when: '16 August',
    sha: '91712fb',
    changes: [
      'Gemini Zone maps now show exact colours and badges without leader lines crossing the farm',
      'Reference Blueprint Zone borders are thinner and roofs stay clear on soft satellite images',
      'Saved Gemini maps now say Gemini instead of gpt-image-2',
    ],
  },
  {
    when: '16 August',
    sha: 'feb3304',
    changes: [
      'Shade tunnels now fit their saved footprint and JoJo tanks have no dark halo',
      'Field Journal and My Records show examples when you have no entries yet',
      'Home quick actions now use clear illustrated pictures',
      'Upcoming farm tasks now show crop pictures instead of emoji',
      'The desktop LABELS control no longer covers the Elements panel',
    ],
  },
  {
    when: '16 August',
    sha: 'e2d0314',
    changes: [
      'Saved maps now lets you switch sites without leaving Preview & Export',
    ],
  },
  {
    when: '16 August',
    sha: '6e97f17',
    changes: [
      'JoJo tanks now look like upright ribbed tanks instead of dark rings on the map',
      'Shade tunnels and polytunnels now show the crops growing underneath',
      'Both tunnels keep the exact width and length you set in the Design Studio',
    ],
  },
  {
    when: '16 August',
    sha: 'dc08fd2464738dc6e260ae6030243d0011d08aef',
    changes: [
      'Weather now shows a real picture for the sky, not an emoji',
      'Field Journal entry types now show a real picture instead of an emoji',
    ],
  },
  {
    when: '16 August',
    sha: '6ee6919f5a7e925ac7885dc1dae6a91e6f8e67e2',
    changes: [
      'Playground now has a real picture in the Design Palette instead of an emoji',
    ],
  },
  {
    when: '16 August',
    sha: '2bdaa93b20e0b4ff62787a1fdc079a0f0a8748ad',
    changes: [
      'The banana circle now shows real banana bunches, not just leaves',
    ],
  },
  {
    when: '15 August',
    // Swarm round 2 — 15 branches, squash-merged into main this session.
    sha: '789d8dfadfa8a350f5de9c8f077f9ed232401994',
    changes: [
      'Dark mode no longer flashes bright white menus and buttons when the app opens',
      'Print buttons no longer go silent',
      'Multi-page reports keep their footer and header on every page',
      'No more raw error codes on the sale, insights and life-guide screens',
      'A failed load now shows a Retry button instead of looking empty or zero',
      'This covers Contact, Design, My Records and the facilitator dashboard',
      'My Records no longer double-counts a paid invoice',
      'December sales no longer disappear from the season view',
      'A failed message, post or report now tells you — it no longer pretends to send',
      'Reports, farm records and the site survey panel now open faster',
      '"Trace your boundary" on Home now actually starts tracing',
      'Crop Planner is no longer listed twice in the menu',
      'Crop Plan no longer crashes for a one-bed farm',
      'Maize now shows its real October sowing month',
      'The Planting Calendar now has its own menu entry',
      'Prices, weights and kg entries now accept a comma decimal',
      'The site survey warns before discarding your answers',
      'Traced ground features no longer vanish after switching a map layer off',
      'Undo and Redo no longer say Saved when a save actually failed',
      "Funders no longer see farmers' ID numbers",
      'A missing profile can no longer slip anyone into a staff dashboard',
      'Muted text, the Home date and the Back button are easier to read and tap in bright sun',
      'The wind compass arrow now matches its own text',
      'The Tank Calculator caption shows the right runoff number',
      'Evidence, profile and survey sheets now close with Escape',
      'These sheets now read properly with a screen reader',
    ],
  },
  {
    when: '15 August',
    sha: '7aa368b09cdab2ead8d96b4397b19de5519c5bc8',
    changes: [
      'A design with years of saved sheets and its own photo now opens without crashing',
      'Your saved sheets open with one tap instead of loading themselves and slowing things down',
    ],
  },
  {
    when: '15 August',
    sha: 'efc9884',
    changes: [
      'Share a listing straight to WhatsApp, so what you have to sell can reach a buyer',
      'A new Prices screen — tap a crop and see the wholesale and retail price per kg',
      'It says when a price is only an estimate, so you know what you are standing on',
      'The papers a funder asks for — PTO, ID, water licence — now have a place to live',
      'My Records can export a summary of your own harvests and sales to show a lender',
    ],
  },
  {
    when: '15 August',
    // Eight branches from the audit swarm. The language-plumbing commit (ba57337) is deliberately
    // NOT listed: it routes three farmer-facing strings through the dictionary but only adds the
    // ENGLISH keys, so nobody's screen changes until a first-language reviewer supplies the words.
    // Saying "now follows your language" would be a promise the build does not keep.
    sha: '92dd6a6',
    changes: [
      'The sign-in screen now follows your light or dark setting, like the rest of the app',
      'Signing up keeps the journal and crop plan you wrote before you had an account',
      'Logging a sale on a weak signal finishes instead of spinning forever',
      'The Task Planner says when it is showing an example, not your own beds',
      'Garden Survey now opens the survey that actually moves your progress bar',
      'The Planting Calendar finally has its own place in the menu',
      'The design page opens lighter, and pinch-zoom stops stuttering on a small phone',
    ],
  },
  {
    when: '15 August',
    sha: 'f65e6fa',
    changes: [
      'The sign-in screen now opens with a picture of a smallholding, not an empty box',
      'The example farm page does the same',
    ],
  },
  {
    when: '15 August',
    sha: '43f9692',
    changes: [
      'The designer now loads in parts, so it starts faster and fits weaker phones',
      'Photo import, the advisor and the step guide arrive when needed, not up front',
      'On phones, photo and satellite work now uses phone-sized memory, not print-sized',
      'Plans made on a laptop keep full print quality',
      'The automatic switch to the simple page is off — every page opens normally again',
      'It was catching healthy computers too, not only crashing phones',
    ],
  },
  {
    when: '15 August',
    sha: '74c67d7',
    changes: [
      'The crash rescue now steps in one reload sooner, before the grey error can appear',
      'The farm map page now has the same rescue as the designer',
      'Trying again from the simple page can never end on the grey error either',
      'When even the light designer cannot open, the simple page says so honestly',
    ],
  },
  {
    when: '15 August',
    sha: '2475744',
    changes: [
      'A phone that cannot open the designer at all now gets a simple page, never a grey error',
      'That page keeps your design safe and offers light and full ways back in',
      'After a single crash, the page now comes straight back light instead of dying again',
      'This now covers crashes at any moment — generating a map or a report included',
      'Switching apps or closing normally never counts as a crash',
      'This works even when the app is opened from a link inside another app',
    ],
  },
  {
    when: '14 August',
    sha: '5d3c231',
    changes: [
      'If generating a report keeps closing the app, the next try goes lighter and finishes',
      'When it does, the report says so — your maps still show on screen and in the PDF',
      'A design that keeps closing now says which step it closed on, so it can be fixed faster',
      'Your report now looks at the photos you took of your land, not just their number',
      'And it shows them, on screen and in the downloaded PDF, with your own notes',
      'So the soil, water and tree advice describes what is actually on the ground',
      'Photos saved before you picked a farm now reach the report instead of being lost',
    ],
  },
  {
    when: '14 August',
    sha: '9809304',
    changes: [
      'A design that kept crashing on a slow connection now opens light on its own',
      'The farmer map does the same — after repeated crashes it pauses and offers itself back',
      'Your reports, photos and places all keep working while the map waits',
      'Nothing is lost either way — drawings and measurements stay exact, only the pictures wait',
    ],
  },
  {
    when: '14 August',
    sha: '3ac34d5',
    changes: [
      'Fruit and nut trees now have larger, easier-to-see fruit and leaves on every map',
      'Avocados are olive-green instead of aubergine-purple, with fruit visible at map scale',
      'All five indigenous fruit trees now have their own recognisable fruit and foliage',
      'Apple, pear, plum, peach, fig, pomegranate and olive no longer share one tree picture',
      'Litchis show coral-red clusters, and banana clumps show curved yellow hands from above',
    ],
  },
  {
    when: '14 August',
    sha: 'e805e1c',
    changes: [
      'Preview & Export now keeps the same numbered layout whether you open Glossy or Preview map',
      'Sheet, underlay, labels, style, quality and finish now follow one numbered workflow',
      'The tiny Elements and Layers width sliders are gone — drag a panel edge to resize it',
      'The design steps now fill the top bar, and editing shortcuts leave more room for the map',
      'Citrus trees have larger leaves and oranges, with some fruit tucked behind the leaves',
      'Banana circles now show several banana plants around the open centre',
      'Taps, gates, nursery tables and other plan features now use an overhead view',
    ],
  },
  {
    when: '13 August',
    sha: '558f733',
    changes: [
      'The small update button now shows which build is waiting',
      'Elements and Layers stay beside the map, and both panels can resize or float',
      'Guidance stays at the bottom without hiding tools behind Guided or Pro modes',
      'AI finish choices appear sooner, with the longer explanation folded away',
      'Rain barrels, citrus fruit and shade structures are easier to recognise on the plan',
      'Click the full-screen map itself to minimise it',
      'Preview & Export now scrolls to every map and finish option on phones',
      'The mobile map header fits without hiding controls off the side',
      'The empty Wind and Seasonal sun badges no longer cover the map preview',
    ],
  },
  {
    when: '13 August',
    sha: '558f733',
    changes: [
      'Tap any plan preview to open it full screen, then use the top-right close button to return',
      'Place names and pins on the map are far easier to hit with a finger',
      'Tapping a place name on the map opens that place again on phones',
      'Buttons across the app now respond to the first tap, not the second',
      'Plan previews open straight onto the sheet instead of showing a large black area',
    ],
  },
  {
    when: '12 August',
    sha: 'd8aa77a',
    changes: [
      'Pull the bar at the top of any sheet downwards to close it',
      'Lima\u2019s button now steps aside while a sheet is open',
      'Find your land is no longer hidden behind the map\u2019s label switches',
      'Lima\u2019s button no longer sits on top of Add on the map',
      'Sites you had already analysed now pick up the corrected biome',
      'The report list in the menu now opens even before you have picked your farm',
      'All nine sheets can now be seen at once in Preview & Export',
      'Preview & Export now puts settings, your map and saved maps together',
      'The map preview now uses the full screen on computers and tablets',
      'Preview & Export now stacks cleanly on phones without a crowded header',
      'Your biome now comes from the national vegetation map, not a guess',
      'Inland farms are no longer called coastal',
      'So the trees, crops and water advice that follow from it are right too',
      'Farms on the coast are no longer told they are outside South Africa',
    ],
  },
  {
    when: '11 August',
    sha: 'f6e81b1',
    changes: [
      'Your design maps now show inside the report itself, not only in the download',
      'Tap any map in the report to see it full size',
      'The advice now reads those maps — where things sit, not just how big they are',
      'Site report is now in the menu, so you no longer have to find it on the map',
      'An empty report list now tells you how to make your first one',
    ],
  },
  {
    when: '10 August',
    // STAMPED. An unstamped top entry does not mean "not yet released" to the gate — it means the
    // gate falls through to the NEXT entry's sha and reports every commit since as unnoted. That
    // is how main sat red for 27 commits while every PR went green: the notes were written, the
    // stamp was not. Stamp at merge, always.
    //
    // AND THE STAMP CAN ONLY BE APPLIED AFTER THE MERGE, because the sha it names does not exist
    // until then — so a green PR is never evidence that this line is current. Main went red again
    // on 10 August with all 2247 tests passing and all three notes already written, purely
    // because this read fbecef9 while main had moved to 81d424c. A commit touching ONLY this file
    // is ignored by the gate (IGNORE in scripts/release-notes-pending.mjs), which is what makes a
    // follow-up restamp commit both safe and, after every merge, necessary.
    sha: 'a602888',
    changes: [
      'The report prints your latest version of each sheet, not every map you ever saved',
      'Shade tunnels and shade houses are see-through, so the beds under them still show',
      'Your design maps are now printed in the report, one to a page at the back',
      'Reports you download now have a contents page and numbered sections',
      'Tree and crop advice now matches the vegetation the map finds at your spot',
      'Fire risk is judged on that same vegetation, so fire-prone veld is told so',
      'The planting palette shows three drawings a row, so you scroll less to find one',
      'The species list now opens where there is room instead of off the top of the screen',
      'AI Polished now really is polished — the app no longer paints over what you paid for',
      'Your plants are the AI\u2019s artwork; ground, roofs and boundary stay exact as before',
      'A design that keeps closing the app now opens without its background photo',
      'Everything you drew, and every measurement, stays exactly the same when it does',
      'Add &safe=1 to a design link to open it that light way straight away',
      'If opening an AI render keeps crashing the app, it now stops retrying and tells you',
      'Finishing an AI render uses far less phone memory, so it should now survive',
      'The Seeds and Vegetables modules show their names instead of the word Title',
      'Making a sheet no longer throws you back to the start of the studio on phones',
      'Course module covers now show their real titles instead of "Title"',
      'The picture the AI is given is now white paper too, not a tan field',
      'On plain paper the AI now leaves the paper white instead of inventing a field',
      'Every building on your plan keeps its name and its legend row',
      'Pressing AI Polished now says AI Polished on the result, not hybrid',
      'Big numbers read the same way all through your report',
      'The "get a local quote" warning no longer prints stray underscores',
      'Your report sections are numbered in order, and every one of them is in the Contents',
      'The exported PDF starts with one cover page instead of two',
      'The report cover names only the map, survey and crop plan you actually gave it',
      'Plain paper plans now print on white, so your drawing is no longer tinted twice',
      'The Sector sheet draws its arrows and arcs on white instead of dark grey',
      'Buildings are painted once, so no roof on a plan comes out darker than another',
      'With 50 reports saved, the app asks you to delete one instead of dropping the oldest',
      'Round beds are measured as circles, so their size and cost are honest',
      'Your crop planner warns you the moment it can no longer keep your changes',
      'If your phone is too full to save, the app now says so instead of Saved',
      'Rain arrows now show on the roof itself, running down to each gutter',
      'The month calendar now matches the crop guide, so nothing is listed too early',
      'Your bill no longer charges you for tanks and trees you already have',
      'Water runs off the roof, into your tank, and spreads out in the swale',
      'Every drawing on your plans is now the new artwork — sheds, hives, basins and beds',
      'Beds sit under tree canopies, and their vegetables are finally big enough to see',
      'Big canopies sit over small trees, and every plant carries a label',
      'Vetiver looks ragged and real, and berms have grassy edges',
      'Underlay always offers all three: your photo, satellite, or plain paper',
      'Your design now shows on the farmer map, read-only',
      'Two sheet finishes: Exact Canvas, free and instant, or AI Polished for one paid render',
      'Sheet labels and legend are never handed to the AI, so they stay sharp',
      'The labels and underlay buttons fit properly on a phone now',
    ],
  },
  {
    when: '9 August',
    sha: 'fbecef9',
    changes: [
      'Water tanks now wear their real colours — black, green, teal and sandstone by size',
      'The rain barrel card shows its typical size (about 200 litres)',
      'New Greywater section on the Water step — diverter, outlet, basin and soakaway',
      'Updated element palette with larger illustrations',
      'Saved maps open faster and no longer crash the app on phones',
      'Ten identical beds now share one label with a count, instead of ten',
      'New Quality setting: High redraws sheets at 1.5x resolution for printing',
      'Buildings on plain-paper sheets now show a corrugated iron roof',
      'Staple plots are now painted fields — maize, beans and pumpkin in rows',
      'Staple rows now run with each plot, roofs are bolder, bed veg drawn bigger',
      'Sharper maps are now the default on computers; phones can switch in Quality',
      'Roofs lose their outline and gain real corrugated ribs',
      'The dashed circle around big trees is gone — plants still show on top',
      'Water arrows now stop and spread at swales and beds instead of crossing them',
      'Bed rows are painted vegetables now — cabbages, tomatoes, beans and more',
      'Tanks on the water map now wear their capacity colours from above',
    ],
  },
  {
    when: '9 August',
    sha: 'a4611f7',
    changes: [
      'Every tree in the palette now has its own drawing instead of an emoji',
      'Taps, filters, kraals and terraces are drawn instead of shown as symbols',
    ],
  },
  {
    when: '9 August',
    sha: '9c7243d',
    changes: [
      'Every element in the palette now has its own drawing instead of an emoji',
      'Water tanks are drawn at their real sizes, so you can tell 1000L from 10000L',
    ],
  },
  {
    when: '9 August',
    sha: '540c025',
    changes: [
      'Indigenous fruit trees now have their own section in the planting palette',
      'Marula and kei apple added — both with their own drawing on the planting sheet',
      'The planting palette is split into sections instead of one long row',
    ],
  },
  {
    when: '8 August',
    sha: '2179fd7',
    changes: [
      'Try Finance with sample data before you sign in',
      'Home and Finance have a lighter, cleaner background',
      'Avocado trees now have their own drawing on the planting sheet',
      'Your crop plan reads rain and frost from your mapped site instead of asking you',
      'Beds can be planted in full, half, third or quarter sections again',
    ],
  },
  {
    when: '7 August',
    changes: [
      'Invoices print on a full A4 page instead of a narrow tinted strip',
      'An invoice keeps the date it was issued, even if you reopen it later',
      'Cents print correctly — R37.50 no longer prints as R37,5',
      'A long invoice no longer loses items off the bottom of the page',
      'A family food plan is ready without choosing crops first',
      'Fewer long gaps between harvests, and less repeated garlic',
    ],
  },
  {
    when: '6 August',
    changes: [
      'Choose Satellite, your drone photo, or Blank to see the same plan on paper',
      'Blank keeps the same measurements as the base you just left',
      'Finance now shows yield, turnover and price per planted square metre',
      'Crop costs stay unassigned until you choose the crop they were for',
      'Moved the chat button and Add buttons so they do not cover the map logo',
    ],
  },
  {
    when: '6 August',
    sha: 'f28f34b',
    changes: [
      'Crop suggestions use only crops you choose; coriander is never assumed',
      'One crop no longer takes every bed while another chosen crop is available',
      'A one-bed plan starts a full crop now instead of reserving a tiny strip',
      'Sowing and harvest dates stay in order when a crop crosses New Year',
      'Unknown yield, spacing and storage figures are now shown as unknown',
    ],
  },
  {
    when: '6 August',
    sha: '78df299',
    changes: [
      'Your survey can now record food, livestock and sales you report yourself',
      'Food groups say what you reported, never a made-up nutrition score',
    ],
  },
  {
    when: '6 August',
    sha: 'df2a98d',
    changes: [
      'Design Studio tools now sit beside your map on a tablet or computer',
      'Water marks can be shown one at a time or faded while you explain the plan',
      'Element tiles show their real size and are ready for hand-drawn pictures',
    ],
  },
  {
    when: '6 August',
    sha: '41774a4',
    changes: [
      'Card and panel outlines are all the same colour now, instead of two shades',
      'When you sold more than you logged picking, Finance now says the kept amount is not known',
      'It no longer blames a short harvest on you when the picking was simply not written down',
      'The printed crop plan shows your climate again, instead of saying "Not set"',
      'The work-load chart no longer counts mulching twice, so busy months are not overstated',
      'The year summary now says when crops already growing are not counted in its total',
    ],
  },
  {
    when: '6 August',
    sha: 'aaa19e1',
    changes: [
      'Harvests, sales and invoices now have crop pickers with honest guide prices',
      'Paid invoice kg lines now appear in My Records automatically and count once',
    ],
  },
  {
    when: '6 August',
    sha: 'f19d925',
    changes: [
      'Log harvest now opens a full records page, without the map beside it',
    ],
  },
  {
    when: '6 August',
    sha: 'a5d9cc0',
    changes: [
      'Sample finance never shows income dated later today',
    ],
  },
  {
    when: '6 August',
    sha: 'a3f0977',
    changes: [
      'Money: Log harvest now opens your crop record, even before you map a site',
    ],
  },
  {
    when: '5 August (night)',
    sha: '96f0250',
    changes: [
      'Money: sales you log now appear in your sales total and recent-sales list',
    ],
  },
  {
    when: '5 August (night)',
    sha: '66b5ba2',
    changes: [
      'Money: log a harvest straight from Finance — no need to find a hidden screen',
    ],
  },
  {
    when: '6 August (evening)',
    sha: '451cd18',
    changes: [
      'Your report now opens with a cover page and contents, and its sections are numbered',
      'It ends with a costed bill of quantities, measured off your own map',
      'It says plainly which items it could not price, instead of leaving them out',
      'It now carries a monitoring plan and a risk list, both built from your own figures',
      'New Network map: every farm in the programme - open one to read its record',
      'New Exchange and Field Journal pages, both in the menu',
      'New Atlas: look up growing conditions anywhere in the world',
      'Seed quantities corrected for 11 crops, from the KZN agriculture spacing table',
    ],
  },
  {
    when: '6 August',
    changes: [
      'The crop plan timeline now runs two full years - pan sideways to see year two',
      'Year two is drawn faded: the same cycle again, not a plan you have decided on',
      'No more empty months at the end of the timeline',
    ],
  },
  {
    when: '5 August (late night)',
    sha: '092e10a',
    changes: [
      'Bed 1 keeps its July planting - one crop no longer swallows a whole bed',
      'Every bed now sows into the winter tail - July is planted, not skipped',
      'The AI-polished map gets its legend and labels back, without ghost ribbons',
    ],
  },
  {
    when: '5 August (night)',
    sha: '5b7d3b5',
    changes: [
      'Gardens of 25-75 beds waste less bed space and plan more food',
      'The field sheet says "Beds 3, 7, 12" once, not the same job per bed',
    ],
  },
  {
    when: '5 August (evening)',
    sha: '36d41c9',
    changes: [
      'Beds no longer end up with a strip too small to plant anything in',
      'Bed 1 goes from 78% to 89% used, and July is no longer bare',
    ],
  },
  {
    when: '5 August (later)',
    sha: '038bfcc',
    changes: [
      'The printed plan now opens with your year at a glance, not a wall of text',
      'One page shows every bed and plot across all twelve months',
      'Each month is a tick-off field sheet with room to write what you did',
      'Sowing into trays and planting into the bed are now separate jobs',
    ],
  },
  {
    when: '5 August',
    sha: 'e84e988',
    changes: [
      'The kg beside each bed now add up to the year total on the cover',
      'The plan no longer says more beds are staggered than your farm has',
    ],
  },
  {
    when: '4 August (late night)',
    sha: 'd12447a',
    changes: [
      'A bed now stays busy while its crop is still being picked, so no bed is planned twice over',
      'Seed amounts match the spacing printed beside them — beans, peas and garlic were too high',
      'The harvest figure in the chart and in the words beside it are now the same number',
      'On a computer the plan saves to your downloads, or opens ready to print',
    ],
  },
  {
    when: '4 August (night)',
    sha: 'c76dbc0',
    changes: [
      'Send your whole crop plan to your phone calendar, with a reminder before each job',
      'Print the crop plan, including when to buy each seed and seedling',
      'The "(tr)" mark on the timeline now says "transplant" — tap it to see what it means',
    ],
  },
  {
    when: '4 August (late)',
    sha: 'f56e4b7',
    changes: [
      'Your staple plots now grow staples — maize, beans, pumpkin, potatoes — not salad crops',
      'Maize goes in the field where it can be block-planted, never in a narrow raised bed',
      'One crop can no longer take over half your beds, and more of your crops get planted',
      'Site reports no longer describe a dam or borehole your farm does not have',
      'Export PDF works on the report, and the report now fits and reads properly on a phone',
      'Saving the course to your phone now includes the spoken lessons, not just the pictures',
    ],
  },
  {
    when: '4 August (evening)',
    sha: 'f8f98dd',
    changes: [
      'The crop plan now plants something in every sowable month — winter included',
      'Charts show "An established year" by default: the full rhythm once your plan repeats',
      'Your staple plots from the map are now rows in the crop plan — one crop, full plot',
      'Auto-suggest gives four plots four different courses and rotates them each season',
      'A beds button in the crop plan header lists every bed and plot with its real size',
    ],
  },
  {
    when: '4 August (afternoon)',
    sha: 'c22fa37',
    changes: [
      'Generate report and photo analysis work again — both were failing with a plain "500"',
      'The old Design canvas is retired — the Design Studio is the one place designs are made',
      '"What’s new" in the menu keeps the full list of updates and fixed bugs',
    ],
  },
  {
    when: '4 August',
    // Stamped at commit time by the same push that carries these changes.
    sha: 'e79c07e',
    changes: [
      'The crop plan no longer rests half the garden all winter — long crops bridge May–August',
      'Suggested sowings can start later in the year and flow into next season',
      'Field utilization no longer counts crops that already finished — it matches your beds',
      'The questionnaire fills in roof areas from your traced roofs — store room included',
      '"Boundary traced" now accepts a boundary drawn in the Design Studio',
      'The "Your land" card shows area and perimeter from your Studio boundary too',
      'iPhone HEIC photos convert automatically; an unreadable photo now says so',
      'Comprehensive reports no longer fail with a plain "500"',
    ],
  },
  {
    when: '3 August',
    sha: '40bc865',
    changes: [
      'The Studio drew narrow things too wide — a hedge is now its real width',
      'Printed and exported sheets are half as sharp again (150 dpi pages were the cause)',
      'Trees on the fence line are no longer sliced off by the edge of the page',
      'Vegetable beds get their name back on the plan',
      'An area like a staple garden is named across the area, not on a line off the side',
      'Plant labels have a third choice: the name printed under each plant',
      'A tree with planting under it now has a dashed edge, so you can see what is beneath it',
      'Every tree is now named on the plan — no more "Moringa x5" pointing at one of them',
      'Labels moved off the drawing into a clear margin down each side of the map',
      'Beds, rows and strips stay grouped with a count, so a big garden is one label not thirty',
      'Plant labels are now a choice: short codes on every plant, or names in the margin',
      'Vetiver hedges are drawn at the width you set them, not wider',
      'On plain paper the house and driveway sit back — the planting is the subject',
      'New "Plain paper" choice: your plan drawn on paper, with no photo behind it',
      'Every tree now stands in a mulched basin instead of on a white disc',
      'Each staple plot is one crop — maize on one, beans on the next',
      'Vetiver is drawn as a hedge seen from above, not a photo taken from the side',
      'Map callouts keep one size — a long name drops one step, never five sizes',
      'Trees wear a thin dark outline instead of a white halo',
      'Unassigned veg beds show a mixed garden, not seven identical patches',
      'The swale is back on the water sheet, so the runoff arrows point at something',
      'The property line no longer draws across tree canopies',
      'Summer sun is warm and winter sun cool, and the two noon suns no longer overlap',
    ],
  },
  {
    when: '2 August',
    sha: 'a6d035f',
    changes: [
      'Plan sheets fill the whole page now — the blank border is real aerial photo instead',
      'Money: one sale could be counted twice, and the app pushed you into doing it',
      'Money: with no signal the app showed R0 as if it were true, and offered to write it in',
      'Clearing a crop price no longer wipes that crop\'s income for good',
      'Invoices: 12.5 kg was billed as 12 kg, and a save that failed still printed',
      'Only invited mentors can see your farm — signing up as one no longer works',
      'The bill of quantities stops charging you for things already standing on your land',
      'Save several sheets at once: pick the format and size, then download or share',
      'Zones are flat colour you can tell apart, and your buildings are no longer black holes',
      'Water sheet shows where rain runs on the ground, separately from where it runs off a roof',
      'Earthworks 05: what you dig now appears on the sheet that tells you to dig it',
      'The legend says which parts of the plan are already there and which are still to build',
      'Map callouts sit on their own plaque, and merge when crowded instead of vanishing',
      'Nothing on a sheet with a scale bar is drawn bigger than it really is',
      'Printed PDFs use the same renderer as the screen — that is why fixes kept missing paper',
      'Trees in the examples are drawn as trees; the artwork was never being loaded',
    ],
  },
  {
    when: '1 August',
    sha: '1ec415e',
    changes: [
      'NEW: Earthworks is its own step — swales, berms and terraces have their own place',
      'NEW: a Staple garden — mielies, beans and pumpkin grow there on the AI maps',
      'Earthworks 05 prints the Earthworks sheet, not the masterplan',
      'Preview map opens with all nine sheets, so Earthworks is one tap away',
      'Zone numbers stop landing on top of each other, and stay where you drag them',
      'Pick a tree species and it goes down as a tree, not a square',
      'The winter sun path is drawn at its real angle, with a sun at each end',
      'Vegetable beds on the AI maps grow vegetables instead of turning into a hedge',
      'On a Photo Plan your real photo stays sharp — the design sits on top of it',
      'The staple garden turns off with your planting, not with what was already here',
      'Map labels stop marching all the way to the edge of the sheet',
    ],
  },
  {
    when: '31 July',
    changes: [
      'The sun diagram shows summer and winter paths, at your latitude\'s real angles',
      'It also gives the midwinter shadow length — where a shade tree can stand',
      'Zone numbers no longer land on top of each other',
      'NEW: a Playground, so play areas are on the plan and kept clear',
      'The bed-block row only appears when you are actually placing beds',
      'Your traced house and driveway now follow the Fill slider like everything else',
      'Fill and Plants sliders go all the way to 100%',
      'Drip all beds in one tap — a line down the centre of each; you add the mainline',
      'Tidy now squares up a slab or shed you traced by hand',
      'Legend text is bigger and in one clear typeface on every sheet',
      'Snap reaches further when nothing is close enough, and says so',
      'Snap to neighbour works — the update notice was sitting on top of its Confirm button',
      'The update notice shrinks out of the way, and you can close it',
      'Zone numbers sit on top of the shapes instead of being buried under them',
      'Select anything and its chip lights up, so you can tell what it is',
      'Zones can be see-through colour instead of hatching, with a strength slider',
      'Pick a shape and the ones around it stop grabbing your taps — tap the map to let it go',
      'A shape only moves once your finger really moves, so a tap no longer nudges it',
      'Zone numbers grow with the Size slider like every other label',
      'The ruler is now the only thing listening — measuring never selects a shape by mistake',
      'The selected chip is unmistakable now, on every colour',
      'Drag the edge handle and the panel follows your finger — down to just the map',
      'Every section has an ×, so you can close the one that is in your way and keep the rest',
      'The photo controls now stay while everything else folds away, instead of going first',
      'Your own photo now goes in at the right size, not leaving your farm a tiny patch',
      'Photos keep their detail instead of being shrunk when you add them',
      'Switch between satellite and your photo freely — your photo is kept either way',
      'Turn and resize your photo to line it up, without changing any measurement',
      'Hold an arrow down to keep nudging, instead of tapping over and over',
      'You can remove a photo you no longer want',
      'The studio no longer freezes while you are working on your photo',
      'Bed paths show up between your beds',
      'Your parcels stay with their own place, instead of showing under every place',
      'Every screen has a way back',
      'Tips close themselves, and you can close them yourself',
      'Plan sheets know which shapes are buildings, so slabs stop growing roofs',
    ],
  },
  {
    when: 'Earlier',
    changes: [
      'Paid AI maps are checked — if one comes back unchanged, you are told, not shown a copy',
      'Water sheets stop numbering the beds your irrigation feeds',
      'Zone maps keep zone names in the key instead of scattering them over the map',
      'Water notes say where the overflow goes, instead of implying your tank is too small',
      'A plan area nobody measured is left unpriced instead of printed as free',
      'The whole design studio speaks your language now, not just parts of it',
      'The same design gives the same advice every time you open it',
      'Snap now works on zones — it reaches the gaps, and stops claiming moves it never made',
      'Map labels are readable: they now match the size the AI picks on the same plan',
      'AI maps stop numbering your beds — seven beds get one label, not "×1" to "×7"',
      'Plan sheets print evenly: the phasing sheet is now the same shape as the rest',
      'The phasing schedule no longer strikes a line through its own week dates',
      'Map labels grow and shrink with the sheet instead of staying one size',
      'Long labels stay on the map on every sheet, not just Water',
      'Hand-drawn shapes read as clean plan lines — your saved drawing is untouched',
      'Crop rotation really rotates: the same plant family cannot follow itself in a bed',
      'The design studio steps can now speak your language',
      'Slide 13 now shows the dry method it teaches, not the wet one',
      'NEW: a Higher quality download for facilitators and funders on wifi — more data',
      'Plan sheets now take the shape of your farm — a long thin plot fills the page',
      'NEW: Open a module and the slides are there — press Play and it teaches itself through',
      'Downloaded clips now play by themselves; ones you have not downloaded still ask first',
      'NEW: Download a module, or the whole course, and use it with no airtime',
      'A downloaded module now survives app updates instead of being cleared',
      'Lessons are half the size to download — isiZulu slides and clips are much smaller',
      'The size on every play button is now the real size of the file',
      'The isiZulu deck is complete — slide 13 no longer shows in English',
      'Long water labels no longer run off the edge of the map',
      'Finished-map labels are larger and feature art no longer has white sticker outlines',
      'Sector maps now use three large slope arrows instead of five thin ones',
      'Sector wind and driving rain now stand out over a quieter aerial photo',
      'AI polish now keeps your selected style',
      'AI polish now paints your saved trees, beds, tanks and structures',
      'Protected roofs, driveways and boundaries are restored exactly',
      'The exact master stays in Saved maps while AI polish runs',
      'One press now continues from the exact map into paid AI polish',
      'AI-polished and Exact-only finishes are both clearly shown',
      'Sector maps now have bold marks, labels and illustrated keys',
      'Small Structures symbols now print clearly and paths no longer border the driveway',
      'Planting now distinguishes banana, pawpaw, moringa, keyhole beds, herb spirals and hedges',
      'Ponds, tree basins, greywater basins, taps, pumps and diverters now use painted artwork',
      'Hand-painted tanks, beds, trees and planting strips stay inside their saved footprints',
      'Structures now show painted compost, hives, chicken tractors, nursery tables and gates',
      'Drip is clear blue with fewer emitters; filtered greywater is now a solid purple line',
      'Water, Planting and Structures now share grouped editorial legends',
      'Unknown elements keep their safe exact symbol instead of becoming a guessed object',
      'Water uses a dark illustrated forest around a clear olive and moss property',
      'Blue, purple and drip routes now use slimmer technical ink',
      'Route labels name each network once; tank and basin counts stay factual',
      'Driveways stay quiet, flat and charcoal; traced geometry stays exact',
    ],
  },
  {
    when: 'Previous',
    changes: [
      'Water artwork is brighter and more natural; exact routes stay locked',
      'Illustrated Water maps keep the driveway and traced ground quieter behind the water system',
      'JoJo tanks and colour-coded water lines are now much easier to read on phones',
      'Water legends are now grouped into rainwater, irrigation, greywater and earthworks',
      'Geometry Lock Water sheets now use the full Water, Greywater & Irrigation title',
      'Water tanks, fittings and routes now stand out clearly over illustrated ground',
      'Rendered driveways are quieter, without a heavy decorative border',
      'Tiny aligned gaps in matching Water routes now close neatly on rendered maps',
      'AI receives only the Water features you saved; missing systems stay absent',
      'Drip and greywater routes now read as real tubing, emitters and inspection points',
      'Water sheets now stay focused: Vetiver Bank appears on Planting and Whole',
      'Vetiver banks now read as dense green hedges instead of brown strips',
      'Trees use finer top-down canopy texture instead of large circular blobs',
      'Duck ponds, animal pens and site fixtures now use their own plan symbols',
      'Sector numbers now separate cleanly when sun, wind and access share a bearing',
      'Refresh update now detects the new build even when it arrives before the first check',
      'Sector numbers now match the exact sun, wind, fire, access and fall marks on the map',
      'Water and infrastructure now use clear illustrated plan symbols',
      'Water maps now name and draw the old Mulch Bank correctly as Vetiver Bank',
      'Planting and Whole use fewer callouts; their legends still list everything',
      'Sector energies are decluttered and fully explained in the numbered legend',
      'The driveway is quieter and the full Phasing schedule now fits its cream panel',
      'Sector analysis now shows driveway access as its own energy, when a driveway is traced',
      'Stacked terraces each get their own fall arrow, not just one for the whole hillside',
      'You can now duplicate a placed, sized element instead of re-placing it from scratch',
      'Drawn lines (swales and the rest) can finally be named and labelled on the canvas',
      'A placed element no longer gets stuck locked the moment you place it, on some steps',
      'AI Sector: the data-strip and sources line stay readable, not just the title',
      'Placing a terrace now tells you the right method for your slope, and when to ask an expert',
      'Sector analysis shows real sun arcs, named winds and a fuller numbered legend',
      'A new Master Atlas style joins the style picker',
      'Sector title stays readable on AI, and labels can no longer hide behind the legend',
      'AI renders finally know what a tree basin, banana circle and greywater line look like',
      'Sector analysis can now be AI-styled too — the bearings are still measured, never guessed',
      'Sector analysis: your ground is drawn quietly so the sun, wind and water arrows read first',
      'Sector labels no longer print on top of each other, and the fire note is no longer cut off',
      'Sector analysis is exact-only again — the AI version kept drawing it off-register',
      'Fire sector removed until we can point it the right way — see below',
      'Sector analysis now shows and names your lawn, veg garden and cleared ground',
      'Picking a style on Site or Sector actually switches that sheet to AI',
      'One legend row per element — four taps no longer take three lines',
      'You can now draw a greywater line — Water step, next to Drip',
      'The driveway draws as tar on the ground, not as another roof',
      'Tree basins draw as the earthwork alone — no invented plant on the mound',
      'Your driveway now stays on every sheet',
      'Water plans stop drawing taps, valves and greywater pipes you never placed',
      'Tree basins draw correctly: tree up on a mound, mulched moat around it',
      'Planting and Structures sheets stop inventing irrigation lines that were never drawn',
      'Older saved maps are now marked, so you can tell them from freshly rendered ones',
      'The property boundary draws as a fence line, not a hatch over the whole plot',
      'Label leaders point at the edge of the area they name, not its middle',
      'Traced areas now nest — lawn cuts out the house, house cuts out the patio',
      'Area labels no longer pile on top of each other (drag one to move it)',
      'New "Other" element on Water, Planting and Structures — place it, then name it yourself',
      'Driveways draw flat, not as a raised slab beside the house',
      'Water plans name the beds and basins the irrigation feeds, under EXISTING',
      'The house, driveway and lawn stay unlabelled so the design stands out',
      'Sector analysis now reads on a light paper base instead of a dark one',
      'The boundary is now a proper post-and-wire fence, not a ticked line',
      'No more invented trees scattered across your plan',
      'Your driveway stays on every sheet',
      'Water plans now show the beds and basins your irrigation runs to',
      'Driveways stay driveways instead of being repainted as lawn',
      'Site and Sector sheets can now be AI-styled, not just exact',
      'Zone maps follow the zones you actually drew',
      'Your rendered maps are saved on this device and survive closing the app',
      'Fixed the phantom hedge along the fence, and the driveway merging into the house',
      'Beds, banana circles and tree basins moved to the Planting sheet where they belong',
    ],
  },
];

/** Never let the banner become a wall of text over the map. */
export const MAX_SHOWN = 5;

/** The lines to render, flattened and capped. Kept pure so it is testable without a DOM. */
export function visibleNotes(notes: ReleaseNote[] = RELEASE_NOTES, max = MAX_SHOWN): string[] {
  return notes.flatMap((n) => n.changes).slice(0, max);
}

/** Match the guide to the same recent changes the update notice actually announces. */
export function visibleUpdateTour(notes: ReleaseNote[] = RELEASE_NOTES, max = MAX_SHOWN): UpdateTourStop[] {
  let shown = 0;
  const stops: UpdateTourStop[] = [];
  for (const note of notes) {
    if (shown >= max) break;
    const remaining = max - shown;
    shown += note.changes.length;
    if (remaining > 0 && note.tour) stops.push(...note.tour);
  }
  return stops.slice(0, MAX_TOUR_STOPS);
}
