import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

// "A third of the app's type is set below 12px." — the Gogo Test audit, 27 August, run against
// an isiZulu-speaking KZN smallholder on a hand-me-down Android at 375 × 812.
//
// 584 of 1,632 font-size declarations were under 12px, the smallest at 7.5px. Past about
// forty-five, 10px grey-on-cream is not small — it is gone. The audit's own fairness applies:
// most of the tiny type is in the facilitator, design-studio and NGO tools, where the reader is
// younger and sitting at a laptop. Her four screens are the better part of the app. But the home
// tile subtitles she needs to tell Journal from My Records from Finance were among the small ones,
// and so was the tab-bar label under every screen.
//
// This file is the guard, modelled on tests/tap-targets.test.ts — a source-shape test that fails
// when someone shrinks something a farmer has to read.
//
// TWO REGISTERS, AND NEITHER IS AN EXEMPTION.
//
//   FARMER_SURFACES — floor of 12px, budget zero. Anything she reads to navigate, to find her own
//   numbers, or to record something. No sub-12 declaration may exist here at all.
//
//   EXPERT_SURFACES — a RATCHET, not a pass. Each file carries the count of sub-12 declarations it
//   had when this test was written. The count is asserted EXACTLY: adding one fails, and so does
//   removing one without lowering the number. A blanket exemption would let these files quietly
//   get worse forever and would let a fix go unrecorded; a ratchet cannot. The numbers are meant
//   to come down, and every one of them is a line of work still owed.
//
// The third test is the one that actually stops the regression: every .tsx reachable from the
// routes below must appear in exactly one register. Drop a new component onto /home and this
// file fails until someone has decided, in writing, which kind of screen it is.

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const FLOOR = 12;

// /finances is still listed even though the Picked · Sold · Spent merge left it a thin
// server-side redirect onto /records: it is a route a farmer still reaches (an installed PWA's
// old tab, a bookmark, the Journal's link), so if anyone ever puts markup back on it, the floor
// should apply from the first line rather than from whenever someone remembers this file.
const ROUTES = [
  'app/offline/page.tsx',
  'app/tips/page.tsx',
  'app/home/page.tsx',
  'app/records/page.tsx',
  // Records links to invoice editing and saved summaries by href, not an import.
  'app/invoice/page.tsx',
  'app/finances/page.tsx',
  'app/farmer/page.tsx',
  'app/samples/market-garden/page.tsx',
  'app/reports/page.tsx',
  // Added 24 September. The audit measured the rendered pages at 390x844 and found 46 sub-12px
  // text nodes on /journal (the smallest at 10.5px), 19 on /calendar (every month chip at 10px)
  // and 15 on /cropplan — none of them covered by this file, because none of these routes was on
  // the list. They are four of the five things the bottom nav and the home tiles send her to.
  // All three are now at the floor; these entries are what stops them drifting back.
  'app/journal/page.tsx',
  'app/calendar/page.tsx',
  'app/cropplan/page.tsx',
  // Added with wave 15 (code-10): the exchange, community, contact and prices captions sat at
  // 10-11.5px because none of these routes was scanned.
  'app/exchange/page.tsx',
  'app/community/page.tsx',
  'app/community/profile/page.tsx',
  'app/community/messages/[threadId]/page.tsx',
  'app/contact/page.tsx',
  'app/prices/page.tsx',
  'app/watershed/page.tsx',
];

// The NGO, funder and public-showcase routes — added 29 August after the same audit found
// /funder and /ngo permanently mounting components/NgoDashboard.tsx (PR #371) with two live
// sub-floor lines, and /partners uncovered entirely. Walked into the SAME reachable() sweep as
// the farmer routes above, so nothing they mount goes unclassified either — but the reader here
// is an NGO coordinator, a funder or a prospective partner, at a laptop far more often than not,
// the same "expert" audience tests/type-floor.test.ts already carves out for components/Map.tsx
// and components/DataPanel.tsx, not the phone-literacy-constrained farmer FARMER_SURFACES exists
// to protect. That is why everything newly reachable ONLY from these three lands in
// EXPERT_SURFACES below, never FARMER_SURFACES — audited (they are opened on phones too, and
// this whole file exists because 375×812 is where tiny type disappears), but ratcheted, not
// held to a zero floor.
const STAFF_ROUTES = [
  // Growers reach the full production planner directly from Home/Records. Href
  // links are not import edges, so seed this actual route to keep its panels
  // in the graph; their own new input/review surfaces retain the zero-debt floor.
  'app/facilitator/crops/page.tsx',
  'app/funder/page.tsx',
  'app/ngo/page.tsx',
  'app/partners/page.tsx',
  // Added with the wave-13 visual-ux audit (code-02): /network is the funder/NGO portfolio map,
  // the same laptop-first audience as /funder and /ngo, and was not swept by this file at all —
  // which is how FarmerPanel.tsx's EXPERT_SURFACES ratchet quietly let a 12px caption regress to
  // 9px with nothing here to catch it.
  'app/network/page.tsx',
  // Added with wave 16 (w16-05): the worked-example farm. A farmer opens it from /samples.
  'app/samples/production/page.tsx',
];

/** Files whose type she reads. Floor of 12px, no allowance. */
const FARMER_SURFACES: Record<string, string> = {
  'components/crops/AssistantCropProposalReview.tsx': 'growers check proposed crops, beds and sowing dates on their phones before saving',
  'app/watershed/page.tsx': 'farmers and students sculpt 3D voxel watersheds and read ecological meters; zero-debt 12px floor',
  'components/watershed/WatershedVoxelGame.tsx': 'players operate the 3D watershed HUD, meters, weather and tool strip; zero-debt 12px floor',
  'components/watershed/WatershedFallbackBoard.tsx': 'players operate the 2D watershed fallback grid; zero-debt 12px floor',
  'app/samples/market-garden/page.tsx': 'growers explore their way into the market-garden example from a phone',
  'components/samples/FieldStudyFilmsCard.tsx': 'growers read film controls, chapter names and study notes on phones',
  'components/samples/GreenHorizonSuccessionLab.tsx': 'growers test staggered sowing intervals for the market-garden lettuce box target on phones; zero-debt 12px floor',
  'app/invoice/page.tsx': 'farmers enter and read their own saved invoice amounts; zero-debt 12px floor',
  'components/invoice/InvoiceCurrencyChoice.tsx': 'farmers explicitly choose and review the recorded invoice currency; zero-debt 12px floor',
  'components/invoice/QuickSaleCurrencyNotice.tsx': 'growers distinguish rand quick entry from other invoice currencies before recording money; zero-debt 12px floor',
  'components/invoice/InvoiceDocument.tsx': 'farmers read the shared on-screen and printable invoice document; zero-debt 12px floor',
  'components/invoice/InvoiceCurrencySummaryPanel.tsx': 'growers read saved invoice amounts, currency choices and source holds on phones; zero-debt 12px floor',
  'components/CropPlanStorageStatus.tsx': 'farmers read storage recovery and retained-copy choices on their crop and records screens',
  'components/JournalStorageStatus.tsx': 'farmers read journal recovery and retained-copy choices before saving field observations; zero-debt 12px floor',
  'components/InvoiceStorageStatus.tsx': 'farmers read invoice recovery and copy-conflict choices on Records and invoice screens; zero-debt 12px floor',
  'components/crops/GrowerOperationsPanel.tsx': 'growers read exact planned dates and operate checklists on phones; zero-debt 12px floor',
  'components/crops/CycleHarvestLinkForm.tsx': 'growers match actual harvest records and dates on phones; zero-debt 12px floor',
  'components/crops/GardenProgressReport.tsx': 'growers choose, review and download mapped-garden evidence on phones; zero-debt 12px floor',
  // Direct crop-route traversal exposes these existing record/confirmation forms.
  // Each is already at zero debt in HEAD; keep the phone-readable floor, not a ratchet.
  'components/crops/HarvestTargetsPanel.tsx': 'growers enter buyer targets and own records; zero-debt 12px floor',
  'components/crops/NurseryForecastSummary.tsx': 'growers read seedling and space quantities before acting; zero-debt 12px floor',
  'components/crops/NurseryPlanPanel.tsx': 'growers enter their own nursery settings; zero-debt 12px floor',
  'components/crops/TreeAgeEditor.tsx': 'growers record their own tree ages; zero-debt 12px floor',
  'components/international/countries/PlannerSupportHold.tsx': 'growers must read why local advice is held; zero-debt 12px floor',
  'components/international/countries/SiteCountryPanel.tsx': 'growers confirm their own country details; zero-debt 12px floor',
  'components/international/countries/SavedSiteNwsReference.tsx': 'growers read saved-point weather values and reference limitations on phones; zero-debt 12px floor',
  'components/international/countries/SavedSiteUpdates.tsx': 'farmers read account delivery and offline status before trusting saved country details; zero-debt 12px floor',
  'components/international/countries/WorkspaceReferencePanel.tsx': 'farmers must read and explicitly confirm a workspace reference basis; zero-debt 12px floor',
  'components/crops/GrowerPlanningPanel.tsx': 'growers enter their own density, yield and date assumptions; no small-print exemption',
  'components/crops/ProvisionalCropPreview.tsx': 'growers review source limits, unknowns and explicit profile-save choices on phones; zero-debt 12px floor',
  'components/crops/EcccObservationPanel.tsx': 'growers read station rows and quality flags on phones; zero-debt 12px floor',
  'components/crops/DwdKlObservationPanel.tsx': 'growers read DWD station intervals and source quality on phones; zero-debt 12px floor',
  'components/crops/GrowerAutoPlanPanel.tsx': 'growers review buyer priorities and dated whole-bed proposals before acting; no small-print exemption',
  'components/crops/RivierSeason.tsx': 'growers compare picking dates, bed allocation and customer orders',
  'components/crops/GreenHorizonProductionPlan.tsx': 'growers read mapped crops, buyer quantities, picking dates and planning gaps on phones; zero-debt 12px floor',
  'components/crops/BuyerFulfilmentPanel.tsx': 'growers reconcile buyer entries and checked quantities on phones; zero-debt 12px floor',
  'components/crops/GrowerWeeklyRecords.tsx': 'growers read dated linked harvests and separate sales on phones; zero-debt 12px floor',
  'components/crops/GrowerDailyHandover.tsx': 'growers read the selected day and the buyer window on phones; zero-debt 12px floor',
  'components/crops/GrowerWeeklyProduction.tsx': 'growers compare weekly order quantities and bed dates on phones; zero-debt 12px floor',
  'components/crops/GrowerNurseryReviewPanel.tsx': 'growers review seed, tray and surface requirements and incomplete budgets; no small-print exemption',
  'components/crops/GrowerFieldSeedSourcingSection.tsx': 'growers enter gross field seed counts and review held requirements on phones; zero-debt 12px floor',
  'components/crops/GrowerSeedPackBudget.tsx': 'growers enter prices and read unknown costs and incomplete budgets on phones; zero-debt 12px floor',
  'components/crops/GrowerSeedSourcingForm.tsx': 'growers enter supply groups, seed allocations and pack counts on phones; zero-debt 12px floor',
  'components/crops/GrowerSeedSourcingPanel.tsx': 'growers operate their seed sourcing review controls on phones; zero-debt 12px floor',
  'components/crops/GrowerSeedSourcingSummary.tsx': 'growers read seed requirements, purchase estimates and held notices on phones; zero-debt 12px floor',
  // Direct nursery observation and saved batch review components must remain legible outdoors on phones.
  // Growers enter actual sowings, counts and field plantings, and read historical snapshots and held notices; zero-debt 12px floor.
  'components/crops/NurseryFieldPlantingObservationForm.tsx': 'growers enter observed field plantings and read held evidence on phones; zero-debt 12px floor',
  'components/crops/NurseryProgressObservationForm.tsx': 'growers enter observed nursery plant counts and stages on phones; zero-debt 12px floor',
  'components/crops/NurserySowingObservationForm.tsx': 'growers enter observed tray sowings and dates on phones; zero-debt 12px floor',
  'components/crops/SavedGrowerNurseryReviewPanel.tsx': 'growers review saved planned batches and enter references on phones; zero-debt 12px floor',
  'components/journal/JournalNurseryFieldPlantingSummary.tsx': 'growers read observed field planting entries and retained references in the journal; zero-debt 12px floor',
  'components/journal/JournalNurseryProgressSummary.tsx': 'growers read observed nursery plant counts and stages in the journal; zero-debt 12px floor',
  'components/journal/JournalNurserySowingSummary.tsx': 'growers read observed nursery sowings and tray counts in the journal; zero-debt 12px floor',
  'components/AiMapSettings.tsx': 'farmers must read their own paid-map switch and service-access status in Settings; enforce the zero-debt 12px floor',
  // Added with wave 15 (code-10): the exchange, community, contact and prices captions.
  'app/community/messages/[threadId]/page.tsx': 'wave 15 code-10: the community message thread; no sub-12px type',
  'app/community/page.tsx': 'wave 15 code-10: the community board; no sub-12px type',
  'app/community/profile/page.tsx': 'wave 15 code-10: the community profile; no sub-12px type',
  'app/contact/page.tsx': 'wave 15 code-10: the contact page; no sub-12px type',
  'app/exchange/page.tsx': 'wave 15 code-10: the exchange route; no sub-12px type',
  'app/prices/page.tsx': 'wave 15 code-10: the crop prices route; no sub-12px type',
  'components/community/NearbyMap.tsx': 'wave 15 code-10: the nearby-farmers map popup; no sub-12px type',
  'components/exchange/ExchangeBoard.tsx': 'wave 15 code-10: the seed and produce exchange board; no sub-12px type',
  'components/exchange/ExchangeCopy.tsx': 'wave 15 code-10: exchange disclaimers; no sub-12px type',
  'components/exchange/ExchangeGuide.tsx': 'wave 15 code-10: the exchange how-to guide; no sub-12px type',
  'components/exchange/ExchangeHeader.tsx': 'wave 15 code-10: the exchange header; no sub-12px type',
  'components/exchange/ExchangeLede.tsx': 'wave 15 code-10: the exchange lede; no sub-12px type',
  'components/exchange/ListingCard.tsx': 'wave 15 code-10: an exchange listing card; no sub-12px type',
  'components/exchange/NewListingForm.tsx': 'wave 15 code-10: the new-listing form; no sub-12px type',
  'components/exchange/ShareListingButton.tsx': 'wave 15 code-10: the share-a-listing menu; no sub-12px type',
  'components/prices/CropPriceGuide.tsx': 'wave 15 code-10: the crop price guide; no sub-12px type',
  'components/prices/PriceGapBars.tsx': 'wholesale vs retail gap bars under the price guide; no sub-12px type',
  'components/ChallengeIcon.tsx': 'decorative animated challenge icon; no text, no font sizes',
  'components/LanguageDraftNote.tsx': 'the shared isiZulu-draft notice (wave 14, zu-04) is read on farmer-facing phones',
  'components/records/RecordQuantityFields.tsx': 'a farmer must read the production quantity and its unit before saving',
  'components/records/RecordQuantitySummary.tsx': 'eggs and packages need readable separate totals beside weighed harvests',
  'components/SiteSurveySheet.tsx': 'the field survey now has no sub-12px labels; keep that gain',
  'components/SiteSurveyElevation.tsx': 'farmers read terrain evidence and enter separate benchmarks on phones',
  'components/SiteSurveyEnergy.tsx': 'farmers enter wind observations and review solar assumptions on phones',
  'components/SiteSurveyReview.tsx': 'farmers must read their own survey answers before saving',
  // The annual product plan and report-purpose choices are read by the same farmers as their
  // saved survey answers. New components must inherit the zero-debt floor from the first release.
  'components/SiteSurveyProductionYear.tsx': 'farmers open the site-linked annual product plan from survey review',
  'components/report/ProductionYearOverview.tsx': 'farmers read dated product windows and evidence qualifiers on phones',
  'components/report/ReportPurposeGuide.tsx': 'farmers distinguish site potential from the complete plan before generating',
  'components/SurveyZuluDraftPair.tsx': 'paired draft translations and English sources must stay readable on phones',
  'app/offline/page.tsx': 'device preparation and unsent fieldwork are read on phones',
  'components/FieldDataStatus.tsx': 'cached and unconfirmed data need readable status',
  'components/FieldDraft.tsx': 'draft preservation and restore controls are used in the field',
  'components/FieldSyncBadge.tsx': 'offline and waiting counts must stay legible',
  'components/ProfileAvatar.tsx': 'names and profile fallbacks must remain readable on phones',
  'components/FieldVisitGuide.tsx': 'visual visit prompts are used outdoors on phones',
  'components/TourDiscovery.tsx': 'tour menu reminder is read on phones',
  'components/AiFeatureSettings.tsx': 'cost controls must be readable on phones',
  'components/VisitCapture.tsx': 'mentors capture notes and photographs on phones',
  'app/tips/page.tsx': 'short how-to guides are for every app user',
  'components/report/SiteCropPlanPreview.tsx': 'saved-site crop previews and their opening links on phones',
  'components/MiniPlanPlate.tsx': 'shared geometry thumbnail on farmers’ saved-site cards; no visible type',
  'components/records/ReceiptPreview.tsx': 'receipt totals and viewing controls on farmers’ phones',
  'components/ProductTourProvider.tsx': 'tour instructions and navigation must remain readable on farmers’ phones',
  'app/reports/page.tsx': 'farmers choose their saved sites and reports',
  'components/ProgrammeProgress.tsx': 'readable programme indicators and source coverage',
  'components/assistant/AssistantDeviceShare.tsx': 'growers review exactly which rows reach a connected assistant',
  'components/assistant/JournalShareSelection.tsx': 'growers select journal observations on the phone',
  'components/report/ReportPreparation.tsx': 'farmers find and complete missing report evidence',
  'components/report/ReportChapterGraphics.tsx': 'illustrated report captions remain readable on phones',
  'components/MemberAccessPreview.tsx': 'readable member access checks on phones',
  'components/ProgrammeEvidence.tsx': 'readable training evidence and branding on phones',
  'components/TrainingFeedback.tsx': 'five-question field feedback with readable labels',
  'components/TrainingSignature.tsx': 'finger signing and confirmation on field devices',
  'components/VenueLocation.tsx': 'one-tap venue location on phones',
  'components/SampleGardenVisual.tsx': 'readable example location and design',
  'components/OrganisationControlCentre.tsx': 'organisation controls and role previews on phones',
  'components/FieldTeams.tsx': 'mentor field work on phones',
  'components/ReportComposer.tsx': 'shared readable report preview and export',
  'components/FarmReports.tsx': 'farmers read their own production, money and report-scope controls on phones',
  'components/FacilitatorReport.tsx': 'facilitators review session evidence and export readable reports on field devices',
  'components/MelEvidenceReport.tsx': 'staff and funders read assessment coverage and matched evidence on field devices',
  'components/report/ReportMapStocktake.tsx': 'map choices and review read by farmers',
  'components/report/ReportCropPlan.tsx': 'saved crop plan read by farmers',
  'components/report/AssistantReportShare.tsx': 'farmers need to read exactly which evidence they share or withdraw on a phone',
  'components/report/ReportVersionDetails.tsx': 'saved report settings and dates read by farmers',
  'components/report/ReportVisualOverview.tsx': 'site charts, values and captions read by farmers on phones',
  'components/report/ReportReadingGuide.tsx': 'report depth choices and chapter links must remain readable on phones',
  'components/report/SidewaysScroller.tsx': 'the words that tell a farmer a wide report picture slides sideways on a phone',
  'components/ProgrammeReports.tsx': 'organisation and funder reporting',
  'components/DashboardTabs.tsx': 'touch and keyboard navigation across staff sections',
  'components/layout/AppHeader.tsx': 'the shared header title and desktop nav links on /reports and other farmer-reachable routes; no sub-12px type (title is 12px, desktop nav links are 16px)',
  'components/layout/DesktopPrimaryNav.tsx': 'the lg+ primary links in the /farmer, farmer Home, /records and /invoice headers; 16px, the same as AppHeader\'s desktop nav',
  'components/SampleProgramme.tsx': 'NGO and funder sample analysis and access controls',
  'components/AreaReturnCards.tsx': 'farmers compare the recorded return from their growing space',
  'components/ProductionAreas.tsx': 'staff record and read checked production areas',
  'components/MelCoverage.tsx': 'shared assessment cycle and app improvement navigation',
  'components/MelOverview.tsx': 'assessment progress and stage controls must stay readable on phones',
  'components/SampleLimaConversation.tsx': 'role-specific sample conversation with readable messages',
  'components/MelDashboard.tsx': 'farmer assessment forms and NGO analysis',
  'components/funder/FunderAssessments.tsx': 'approved assessment summaries',
  'app/journal/page.tsx': 'the journal she writes her own season into',
  'components/journal/GardenPlate.tsx': 'crop planner illustration on the farmer task screen',
  'components/journal/FieldJournal.tsx': 'every entry, its date, its kind and its bed — 46 sub-12px nodes before 24 September',
  'components/journal/JournalEntrySheet.tsx': 'the sheet she writes an entry in',
  'components/journal/PhaseObservationPicker.tsx': 'growers match a saved site, phase and mapped feature on phones',
  'components/journal/PhaseObservationContext.tsx': 'growers read the saved phase and feature beside their dated note',
  'components/journal/PhaseWorkReview.tsx': 'growers check mapped work and journal references by phase on phones',
  'components/journal/PhaseHandoverDownload.tsx': 'growers select reporting dates and checked journal references on phones',
  'components/journal/JournalPhotoReview.tsx': 'her own dated observations and comparison controls; the same zero-debt farmer type floor',
  'app/calendar/page.tsx': 'when to sow and when to pick — every month chip was 10px',
  'app/cropplan/page.tsx': 'the month grid and the job list the home card links into',
  'app/home/page.tsx': 'the first screen, and the tile subtitles the audit was about',
  'app/records/page.tsx': 'the money book — Picked, Sold, Spent, and the charts inside it',
  'app/finances/page.tsx': 'the old money door, now a redirect onto the book — it must stay empty of type',
  'app/farmer/page.tsx': 'her own farm',
  'components/TabBar.tsx': 'the four labels under every single screen',
  'components/NavDrawer.tsx': 'the menu',
  'components/MyRecords.tsx': 'the records list itself',
  'components/FinanceGraphs.tsx': 'picked and sold, in her own numbers',
  'components/IsiZuluDraftSource.tsx': 'financial isiZulu drafts keep a 12px floor beside their exact English sources',
  'components/CashflowChart.tsx': 'in and out, in her own numbers',
  'components/HarvestReconciliation.tsx': 'picked against sold — the arithmetic she is checking',
  'components/ComingUpHarvests.tsx': 'what is ready soon',
  'components/WeatherWidget.tsx': 'the rain, on the home screen',
  'components/RainfallChart.tsx': 'the rain again, with its axis',
  'components/WaterBalance.tsx': 'whether the water lasts',
  'components/NextStepCoach.tsx': 'the one thing to do next',
  'components/LifeGuide.tsx': 'when to sow and when to pick',
  'components/home/HomeHeroCard.tsx': 'the card at the top of the first screen',
  'components/home/ProgressSprout.tsx': 'the farm-plan sprout on the first screen has no small type',
  'components/home/RiveProgressSprout.tsx': 'the animated farm-plan sprout has no type to read',
  'components/AddSheet.tsx': 'the sheet she records into',
  'components/PhotoUpload.tsx': 'adding a photo',
  'components/ProfileSheet.tsx': 'her own account',
  'components/ThemePanel.tsx': 'language and text size — the last place that may be unreadable',
  'components/design/LessonLink.tsx': 'the "Learn" button in the /finances and /home headers — farmer chrome, '
    + 'despite living under design/. The deployed build settled this: it renders in her header.',
  'components/LimaBar.tsx': 'the help she is offered',
  'components/ChatPanel.tsx': 'the answer she is given',
  'components/EmptyState.tsx': 'what a screen says when it has nothing yet',
  'components/AppConfirm.tsx': 'a yes/no she cannot afford to misread',
  'components/CropSelect.tsx': 'choosing what she planted',
  'components/CropIcon.tsx': 'the crop label beside it',
  'components/SpeakButton.tsx': 'the read-aloud control — the fallback for not reading at all',
  'components/LangSwitcher.tsx': 'changing language',
  'components/AccountButton.tsx': 'chrome she taps',
  'components/MenuButton.tsx': 'chrome she taps',
  'components/SettingsButton.tsx': 'chrome she taps',
  'components/BackButton.tsx': 'chrome she taps',
  'components/BackControl.tsx': 'chrome she taps',
  'components/BrandLogo.tsx': 'chrome she looks at',
  'components/Illustration.tsx': 'chrome she looks at',
  'components/ChartBreakMark.tsx': 'the mark that says a bar was drawn short',
  'components/SavedPlaces.tsx': 'the names she gave her own land',
  'components/PeoplePanel.tsx': 'the people on her farm',
  'lib/auth.tsx': 'renders sign-in state',
  'lib/i18n.tsx': 'the language provider',
  'lib/theme.tsx': 'the theme provider',
};

/**
 * A ratchet, not a pass. `budget` is the number of sub-12px declarations the file had on
 * 27 August 2026. It is asserted exactly, so it can only ever be edited downwards on purpose.
 */
const EXPERT_SURFACES: Record<string, { reason: string; budget: number }> = {
  'components/Map.tsx': {
    reason: 'the map toolbar — layer toggles, ruler ticks, draw-mode chrome. The two labels a '
      + 'farmer actually taps are 12px and 13px already and are guarded by tap-targets.test.ts.',
    budget: 23,
  },
  'components/DataPanel.tsx': {
    reason: 'the site analysis panel — dense climate and soil figures read at a laptop. '
      + 'a11y-12 (2026-10-10) raised its three sub-11px attribution/legend captions to a '
      + 'clamp(12px, …) floor, down from 32. Wave 13 (code-09, swarm/w13-farmer-dark) raised '
      + 'every other sub-12px fontSize/font-shorthand declaration in the file to 12px, down to '
      + '29. The remaining 5 are the climate-calendar month strip (12 single-letter labels at '
      + '7.5px in a tight flex row) and the wind-compass rose\'s four N/E/S/W labels (tests/'
      + 'wind-compass-rose.test.ts owns that SVG\'s layout) — both need a layout change, not a '
      + 'number, to raise further. 11 November 2026 (finding CP-117): the Overview Grow / Dry / Rest '
      + 'strip is removed with its unsourced month classes, and its 11px month letter with it, '
      + 'down to 4.',
    budget: 4,
  },

  'components/ReportView.tsx': {
    reason: 'screen report captions are now at least 12px; PDF type is handled separately',
    budget: 0,
  },
  'components/report/CompletionScore.tsx': {
    reason: 'the report scorecard, same print scale',
    budget: 0,
  },
  'components/design/LessonPanel.tsx': { reason: 'design studio, laptop tool', budget: 3 },
  'components/AreaPanel.tsx': { reason: 'the drawing tool\'s measurement readout', budget: 0 },
  'components/InsightsPanel.tsx': { reason: 'the analysis side panel', budget: 0 },
  'components/EvidenceCatalogue.tsx': { reason: 'the NGO evidence library', budget: 0 },
  'components/EvidenceSheet.tsx': { reason: 'the NGO evidence library', budget: 0 },
  'components/SiteDesign.tsx': { reason: 'the design surface', budget: 0 },
  'components/SiteManageMenu.tsx': { reason: 'site administration', budget: 0 },
  'components/RoleSwitcher.tsx': { reason: 'an operator control, not a farmer one', budget: 0 },
  'components/report/SavedReportsList.tsx': { reason: 'the report shelf', budget: 0 },

  // STAFF_ROUTES — /funder, /ngo, /partners. See that const's own comment for why these land
  // here and not in FARMER_SURFACES.
  'app/funder/page.tsx': { reason: 'the funder dashboard shell — a funder at a laptop', budget: 0 },
  'app/ngo/page.tsx': { reason: 'the NGO dashboard shell — a coordinator at a laptop', budget: 0 },
  'app/partners/page.tsx': {
    reason: 'the public showcase for NGOs and funders, deliberately outside the farmer app shell '
      + '(no auth check, not linked from TabBar or NavDrawer)',
    budget: 0,
  },
  'components/partners/ProgrammeEvidenceLoop.tsx': {
    reason: 'the interactive offline-to-funder evidence pipeline on /partners',
    budget: 0,
  },
  'app/network/page.tsx': {
    reason: 'the funder/NGO portfolio map shell — a coordinator or funder at a laptop. code-02 '
      + '(wave 13) raised the regressed 9.5-10.5px captions to 12px; the remaining declarations '
      + 'are 11-11.5px secondary text (error banners, chip labels, roster meta), within the '
      + '11px floor CLAUDE.md sets for non-farmer screens generally, just not this file\'s own '
      + 'zero-tolerance 12px floor yet.',
    budget: 0,
  },
  'components/NgoDashboard.tsx': {
    reason: 'the NGO/funder gardens-and-gardeners dashboard (PR #371). Its two sub-floor lines '
      + '(the produce-photo crop-name label, the 26px avatar initials) were fixed outright rather '
      + 'than budgeted, so this starts at zero — any new one here is a genuine regression.',
    budget: 0,
  },
  'components/funder/CohortDashboard.tsx': { reason: 'the funder cohort dashboard', budget: 0 },
  'components/funder/CohortCharts.tsx': { reason: 'the funder cohort charts', budget: 0 },
  'components/network/FarmerPanel.tsx': {
    reason: 'a funder/NGO\'s drill-down into one farmer\'s record, reached from the cohort '
      + 'dashboard — dense metrics read at a laptop by staff, not the farmer\'s own screen. '
      + 'code-02 (wave 13): raised the 9–11px captions a11y-12 had already marked implemented '
      + 'back to 12px, now that /network is in STAFF_ROUTES to catch a future regression.',
    budget: 0,
  },
  'components/network/NetworkMap.tsx': {
    reason: 'the funder/NGO portfolio map canvas, legend and chip controls — laptop-first staff '
      + 'tool. Owned by a different swarm track (map fallback / chrome-and-states) this wave, so '
      + 'its sub-floor captions were raised to 12px in wave 16 (w16-06).',
    budget: 0,
  },
  // Adding the actual /facilitator/crops seed reveals legacy dense planner cards
  // that href navigation never traversed. Counts below were checked against HEAD
  // 104155365584b4baca6bc15b0f418f22e0e964f3 and are unchanged in this worktree:
  // this records existing debt, never an allowance for the new grower surfaces.
  'app/facilitator/crops/page.tsx': { reason: 'legacy full production planner timeline, reference tables and expert controls; unchanged HEAD debt', budget: 146 },
  'components/crops/AnimalEnterprisesCard.tsx': { reason: 'legacy livestock enterprise reference details; unchanged HEAD debt', budget: 6 },
  'components/crops/PoultryGuidanceCard.tsx': { reason: 'legacy poultry reference qualifier; unchanged HEAD debt', budget: 1 },
  'components/crops/ProductionGuideCard.tsx': { reason: 'legacy production reference citations; unchanged HEAD debt', budget: 1 },
  'components/crops/ProductionProjectionCard.tsx': { reason: 'legacy projection table and subtotal qualifier; unchanged HEAD debt', budget: 2 },
  'components/crops/TreeSeasonsCard.tsx': { reason: 'legacy device-only tree season qualifier; unchanged HEAD debt', budget: 1 },
  'components/crops/VarietyGuidance.tsx': { reason: 'legacy variety research labels and source notes; unchanged HEAD debt', budget: 6 },
  'components/crops/YearOfFoodCard.tsx': { reason: 'legacy household food reference labels and legend; unchanged HEAD debt', budget: 2 },
  // w16-05: the worked-example farm at /samples/production mounts Codex-owned crop components.
  // They are classified at their current counts so the ratchet holds; this track does not edit them.
  'app/samples/production/page.tsx': { reason: 'the worked-example farm page; no sub-12px type', budget: 0 },
  'components/crops/CropPlanExportCard.tsx': { reason: 'crop-plan export card mounted on the example (Codex-owned)', budget: 2 },
  'components/crops/ProductArtworkGallery.tsx': { reason: 'product artwork gallery on the example (Codex-owned)', budget: 0 },
  'components/crops/ProductionAvailabilityGraphs.tsx': { reason: 'availability graphs on the example (Codex-owned)', budget: 0 },
  'components/crops/ProductionRecordsEditor.tsx': { reason: 'production records editor on the example (Codex-owned)', budget: 0 },
  'components/partners/Screenshot.tsx': {
    reason: 'a captioned screenshot tile on the public /partners showcase',
    budget: 0,
  },
  'components/ContactInbox.tsx': {
    reason: 'the mentor/org side of the farmer contact inbox, mounted on /ngo — staff reading and '
      + 'replying, not the farmer\'s own /contact screen',
    budget: 0,
  },
};

const source = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

/** Resolve a `@/…` or relative import to a repo-relative file, or null if it is a package. */
function resolveImport(spec: string, fromFile: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(path.join(ROOT, fromFile)), spec);
  else return null;
  for (const c of [`${base}.tsx`, `${base}.ts`, path.join(base, 'index.tsx'), path.join(base, 'index.ts')]) {
    if (existsSync(c)) return path.relative(ROOT, c);
  }
  return null;
}

/** Every file reachable from the farmer routes or the staff routes, static imports and dynamic alike. */
function reachable(): string[] {
  const seen = new Set<string>();
  const queue = [...ROUTES, ...STAFF_ROUTES];
  while (queue.length) {
    const f = queue.shift() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    const src = source(f);
    const specs = [...src.matchAll(/from\s+'([^']+)'/g), ...src.matchAll(/import\(\s*'([^']+)'/g)];
    for (const m of specs) {
      const r = resolveImport(m[1], f);
      if (r && !seen.has(r)) queue.push(r);
    }
  }
  return [...seen].sort();
}

type Small = { line: number; px: number; text: string };

/**
 * SVG font-size ATTRIBUTES, counted apart from DOM type.
 *
 * `fontSize="7"` on a <text> inside a chart is a different animal from `style={{ fontSize: 7 }}`,
 * and this test was blind to it on its first run — the source scan reported a clean sweep while
 * the deployed /finances at 375px still had 32 labels rendering at 6–7px. Measured in the browser,
 * not inferred. LOOK AT THE SCREEN.
 *
 * They are not fixed here because the fix is not a number. The axis lives in a 320-unit-wide
 * viewBox with a 28–34 unit gutter: "−R6.3k" at 12px needs ~45 units, and twelve month labels at
 * 12px need ~260 of the ~262 units the plot has, so they would collide. Making these legible means
 * widening the gutter and labelling every third month — a chart change worth looking at, not
 * worth guessing at.
 *
 * So they are COUNTED. Exactly, like every other ratchet here. They cannot grow, they cannot be
 * forgotten, and the day someone lays the axes out properly this table goes to zero.
 */
const CHART_AXIS_DEBT: Record<string, { reason: string; budget: number }> = {
  'components/FinanceGraphs.tsx': { reason: 'picked/sold y-ticks and month labels', budget: 3 },
  'components/CashflowChart.tsx': { reason: 'in/out ticks, running-total ticks, month + year', budget: 7 },
  'components/WaterBalance.tsx': { reason: 'the water chart\'s own axis', budget: 2 },
};

const DOM_SIZE = [
  /text-\[(\d+(?:\.\d+)?)px\]/g,                          // text-[10px]
  /fontSize:\s*'?"?(\d+(?:\.\d+)?)(?:px)?'?"?/g,           // style={{ fontSize: 10 }}
] as const;
const SVG_ATTR_SIZE = /fontSize=(?:"(\d+(?:\.\d+)?)"|\{(\d+(?:\.\d+)?)\})/g;

/** Font-size declarations under the floor. `kind` picks DOM styling or SVG attributes. */
function belowFloor(rel: string, kind: 'dom' | 'svg'): Small[] {
  assert.ok(
    existsSync(path.join(ROOT, rel)),
    `${rel} is listed in a register but does not exist. Remove it — a classification pointing at `
    + 'nothing protects nothing.',
  );
  const out: Small[] = [];
  source(rel).split('\n').forEach((line, i) => {
    const add = (px: number) => {
      if (px < FLOOR) out.push({ line: i + 1, px, text: line.trim().slice(0, 100) });
    };
    if (kind === 'dom') {
      for (const re of DOM_SIZE) for (const m of line.matchAll(re)) add(Number(m[1]));
      for (const m of line.matchAll(/text-\[(\d*\.?\d+)rem\]/g)) add(Number(m[1]) * 16);
    } else {
      for (const m of line.matchAll(SVG_ATTR_SIZE)) add(Number(m[1] ?? m[2]));
    }
  });
  return out;
}

const all = (rel: string) => [...belowFloor(rel, 'dom'), ...belowFloor(rel, 'svg')];

const report = (rel: string, small: Small[]) =>
  small.map((s) => `\n    ${rel}:${s.line}  ${s.px}px  ${s.text}`).join('');

test('Rivier season CSS keeps its small labels at the farmer floor on phones and desktop', () => {
  const sizes = [...source('components/crops/RivierSeason.module.css').matchAll(/font-size:\s*(?:clamp\(\s*)?([\d.]+)px/g)];
  assert.ok(sizes.length > 0);
  for (const [, value] of sizes) assert.ok(Number(value) >= FLOOR, `Rivier season sets type at ${value}px`);
});

test('nothing a farmer has to read is set below 12px', () => {
  const failures: string[] = [];
  for (const [rel, why] of Object.entries(FARMER_SURFACES)) {
    const small = belowFloor(rel, 'dom');
    if (small.length) failures.push(`\n  ${rel} — ${why}${report(rel, small)}`);
  }
  assert.equal(
    failures.length, 0,
    `${failures.length} farmer surface(s) set type below ${FLOOR}px. Past about forty-five this `
    + `is not small, it is gone:${failures.join('')}\n`,
  );
});

test('the chart axes she cannot read are counted, not overlooked', () => {
  // Exact, both directions — the same ratchet as the expert tools. These are the 6–8px labels the
  // browser found on the deployed /finances while the source scan said the sweep was clean.
  for (const [rel, { reason, budget }] of Object.entries(CHART_AXIS_DEBT)) {
    const found = belowFloor(rel, 'svg').length;
    assert.ok(
      found <= budget,
      `${rel} (${reason}) now draws ${found} axis labels under ${FLOOR}px, up from ${budget}. `
      + `Her money screen does not need more type she cannot read:${report(rel, belowFloor(rel, 'svg'))}\n`,
    );
    assert.equal(
      found, budget,
      `${rel} is down to ${found} sub-${FLOOR}px axis labels from ${budget}. Lower its budget in `
      + 'CHART_AXIS_DEBT to lock that in.',
    );
  }
  // A farmer file that starts drawing SVG text without declaring the debt is the real leak: the
  // DOM check above would pass it, and nobody would be looking at the chart.
  const undeclared = Object.keys(FARMER_SURFACES)
    .filter((rel) => !(rel in CHART_AXIS_DEBT) && belowFloor(rel, 'svg').length > 0);
  assert.deepEqual(
    undeclared, [],
    `${undeclared.length} farmer surface(s) draw sub-${FLOOR}px SVG text without an entry in `
    + `CHART_AXIS_DEBT:\n    ${undeclared.join('\n    ')}\n`,
  );
});

test('the expert tools cannot get worse, and a fix cannot go unrecorded', () => {
  // Exact equality in BOTH directions, the same shape as tests/nav-role-filtering.test.ts. Over
  // budget means someone added tiny type. Under budget means someone fixed some and left the
  // ratchet where it was — which would leave room for a future regression to slip in unseen.
  for (const [rel, { reason, budget }] of Object.entries(EXPERT_SURFACES)) {
    const found = all(rel).length;
    assert.ok(
      found <= budget,
      `${rel} (${reason}) now has ${found} declarations under ${FLOOR}px, up from ${budget}. `
      + `The ratchet only turns one way:${report(rel, all(rel))}\n`,
    );
    assert.equal(
      found, budget,
      `${rel} is down to ${found} sub-${FLOOR}px declarations from ${budget} — good. Lower its `
      + 'budget in EXPERT_SURFACES to lock the win in, or the room you just made stays open.',
    );
  }
});

test('every screen reachable from a farmer or staff route has been classified', () => {
  // The regression this whole file exists to stop: a new component lands on /home (or /funder,
  // /ngo, /partners), nobody thinks about type size, and the floor quietly applies to one file
  // fewer than it used to.
  const known = new Set<string>([...Object.keys(FARMER_SURFACES), ...Object.keys(EXPERT_SURFACES)]);
  const seen = reachable().filter((f) => f.endsWith('.tsx'));

  const unclassified = seen.filter((f) => !known.has(f));
  assert.deepEqual(
    unclassified, [],
    `${unclassified.length} file(s) render on a farmer or staff route but are in neither register. `
    + 'Add each to FARMER_SURFACES (floor of 12px) or to EXPERT_SURFACES with its current count '
    + `and a reason:\n    ${unclassified.join('\n    ')}\n`,
  );

  const stale = [...known].filter((f) => !seen.includes(f));
  assert.deepEqual(
    stale, [],
    `${stale.length} classified file(s) no longer render on any farmer or staff route. Remove `
    + `them, or the registers drift into fiction:\n    ${stale.join('\n    ')}\n`,
  );

  const both = Object.keys(FARMER_SURFACES).filter((f) => f in EXPERT_SURFACES);
  assert.deepEqual(both, [], `classified twice, with opposite meanings: ${both.join(', ')}`);
});

test('the floor cannot be undercut by a named Tailwind size', () => {
  // `text-xs` is 12px and sits exactly on the floor. The escape hatch is a custom smaller step in
  // the config — `text-2xs` at 10px would sail past every check above, because the number would
  // live in the config rather than in the markup.
  const config = source('tailwind.config.ts');
  const block = config.match(/fontSize:\s*\{([\s\S]*?)\n\s{6}\}/);
  if (!block) return; // no custom scale at all, which is the state this was written in
  for (const m of block[1].matchAll(/(\d+(?:\.\d+)?)(px|rem)/g)) {
    const px = m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1]);
    assert.ok(
      px >= FLOOR,
      `tailwind.config.ts declares a ${px}px font size. A named step below ${FLOOR}px puts the `
      + 'number out of reach of every check in this file.',
    );
  }
});
