'use client';

// Facilitator crop plan — a Tend-style planting timeline built on the beds
// the facilitator has already placed on the design canvas (Planting layer).
//
// Reads the shared facilitator design (localStorage, read-only) for bed
// geometry + derives the site's rainfall pattern from bgSite, then keeps its
// own crop-plan store (lib/crop-plan.ts) for what's actually sown where.
// Zero network, zero new deps.

import { numberLabel } from '@/lib/format-figures';
import { useLanguage } from '@/lib/i18n';
import { useAppLevel } from '@/lib/app-level';
import { Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import { Search, X, ChevronDown, Home, Shovel, Sprout, Trees, Droplets, ShoppingBasket, Scissors, Leaf, Bug, Ruler, Wheat, Sun, CloudRain, CloudSun, Cloud, Sparkles, Trash2, ClipboardList, Share2, Salad, BookOpen, Compass, UtensilsCrossed, Coins, SearchCheck, RefreshCw, Undo2, Circle, Grape, TriangleAlert, Star, Grid2x2, Plus, PawPrint, Save, Check } from 'lucide-react';
import MenuButton from '@/components/MenuButton';
import LimaBar from '@/components/LimaBar';
import { useRegisterBackControl } from '@/components/BackControl';
import { useDialogFocus } from '@/lib/use-dialog-focus';
import { useEscapeClose } from '@/lib/use-escape-close';
import LessonLink from '@/components/design/LessonLink';
import CropPlanExportCard from '@/components/crops/CropPlanExportCard';
import { AssistantDeviceShare } from '@/components/assistant/AssistantDeviceShare';
import AssistantCropProposalReview, { type CropProposalOperation } from '@/components/crops/AssistantCropProposalReview';
import { ASSISTANT_CROP_EXTRAS, captureAssistantCropSnapshot, type AssistantCropExtra } from '@/lib/assistant-crop-snapshot';
import { prepareAssistantCropProposal, readCropProposalDrawing, type AssistantCropProposal } from '@/lib/assistant-crop-proposal';
import type { DeviceSnapshot } from '@/lib/assistant-device-share';
import ProductionAvailabilityGraphs from '@/components/crops/ProductionAvailabilityGraphs';
import ProductionRecordsEditor from '@/components/crops/ProductionRecordsEditor';
import HarvestTargetsPanel from '@/components/crops/HarvestTargetsPanel';
import NurseryPlanPanel from '@/components/crops/NurseryPlanPanel';
import { createNurserySaveAuthority, revokeNurserySaveAuthority, createNurserySaveContext, beginNurserySaveRequest, commitNurserySaveRequest, readNurserySaveConfirmation, createHarvestSaveContext, beginHarvestSaveRequest, commitHarvestSaveRequest, readHarvestSaveConfirmation, harvestTargetsSourceKey, type HarvestSaveContext, type HarvestSaveRequest, type HarvestSaveResult, type NurserySaveAuthority, type NurserySaveContext, type NurserySaveRequest, type NurserySaveResult } from '@/lib/nursery-save-receipt';
import GrowerPlanningPanel from '@/components/crops/GrowerPlanningPanel';
import ProvisionalCropPreview from '@/components/crops/ProvisionalCropPreview';
import { provisionalSiteConditions, createProvisionalCycleContext, type ProvisionalProfileSaveResult } from '@/lib/international/provisional-profile';
import GrowerAutoPlanPanel, { type ReviewedBedAvailability } from '@/components/crops/GrowerAutoPlanPanel';
import GreenHorizonProductionPlan from '@/components/crops/GreenHorizonProductionPlan';
import GrowerWeeklyProduction from '@/components/crops/GrowerWeeklyProduction';
import { weeklyAcceptedCycles } from '@/lib/international/grower-weekly-production';
import GrowerNurseryReviewPanel from '@/components/crops/GrowerNurseryReviewPanel';
import SavedGrowerNurseryReviewPanel from '@/components/crops/SavedGrowerNurseryReviewPanel';
import { useGrowerWorkflow, type GrowerWorkflowBookReceipt, type GrowerWorkflowAcceptanceCommit, type GrowerWorkflowAcceptanceResult,
  type GrowerNurseryReferenceCommit, type GrowerNurseryReferenceCommitResult } from '@/components/crops/useGrowerWorkflow';
import { prepareGrowerNurseryBatchReferenceChanges } from '@/lib/international/grower-nursery';
import { hasGrowerCycleMarker, isProvenForeignGrowerCycle, normaliseGrowerCycleAttachment, type GrowerCycleContext } from '@/lib/international/grower-cycle';
import { projectGrowerCycles } from '@/lib/international/grower-cycle-projection';
import { buildProvisionalCycleEvidence, buildAdoptedProvisionalCycleHtml } from '@/lib/international/provisional-crop-export';
import { downloadFile } from '@/lib/crop-export-deliver';
import GrowerCycleIntent from '@/components/crops/GrowerCycleIntent';
import { prepareGrowerWorkflowAcceptance } from '@/lib/international/grower-workflow';
import { activeAccountLocalStorageKey, activeAccountUid } from '@/lib/account-local-storage';
import { getFirebase, isBackendConfigured } from '@/lib/firebase/init';
import { getSampleWorkspace, isFictionalSampleLocation, isSampleMode, SAMPLE_MODE_EVENT } from '@/lib/sample-mode';
import { buildGreenHorizonLettuceTarget, buildGreenHorizonPlanningDraft, buildGreenHorizonWeeklyPracticeDraft } from '@/lib/green-horizon-demo';
import { buildRivierUitsigPlanningDraft } from '@/lib/rivier-uitsig-demo';
import { RIVIER_UITSIG_SITE_ID } from '@/lib/rivier-uitsig-layout';
import { sampleSowingCalendarFor } from '@/lib/sample-sowing-calendar';
import { growerPlanningScopeKey, normaliseGrowerPlanningProfiles, normaliseGrowerPlanningScope, type GrowerPlanningProfile, type GrowerPlanningScope } from '@/lib/international/grower-planning';
import NurseryForecastSummary from '@/components/crops/NurseryForecastSummary';
import { sanitiseNurserySettings, type NurserySettings } from '@/lib/nursery-settings';
import ProductionGuideCard from '@/components/crops/ProductionGuideCard';
import PoultryGuidanceCard from '@/components/crops/PoultryGuidanceCard';
import SiteSurveySheet from '@/components/SiteSurveySheet';
import { loadSurvey, type SiteSurvey } from '@/lib/site-survey';
import { canonicalCoordinateSiteId } from '@/lib/site-id';
import CropIcon from '@/components/CropIcon';
import MiniPlanPlate from '@/components/MiniPlanPlate';
import { planValue } from '@/lib/plan-value';
import { miniPlanFromCanvas, miniPlanFromFacilitator, type MiniPlan } from '@/lib/mini-plan';
import { loadCanvasState, readCanvasSourceReceipt, DESIGN_CANVAS_CHANGED_EVENT } from '@/lib/design-canvas';
import { bananaCirclesIn, buildTreeAvailability, confirmedTreeMonths, formatMonthSpan, formatRange, isHouseholdFoodHarvest, loadTreeSeasonChoices, placedTreeGroups, saveTreeSeasonChoices, sourcedSeasonMonths, treePickingByMonth, treePickingPhrase, unidentifiedPlantGroups, type PlacedTreeGroup, type TreeAvailabilityItem, type TreePickingLine, type TreeSeasonChoices, type UnidentifiedPlantGroup } from '@/lib/perennial-harvest';
import { DEFAULT_INCLUDE_PERENNIALS, loadIncludePerennials, saveIncludePerennials } from '@/lib/produce-scope';
import { ANIMAL_ENTERPRISES, ANIMAL_LABEL, animalReferenceQualifier, formatAmountRange, DEFAULT_INCLUDE_ANIMALS, PRODUCT_LABEL, buildAnimalAvailability, loadAnimalSeasonChoices, loadEnterpriseChoices, loadIncludeAnimals, placedAnimalGroups, poultryGuidance, saveAnimalSeasonChoices, saveEnterpriseChoices, saveIncludeAnimals, sourcedProductMonths, type AnimalAvailabilityItem, type AnimalKind, type AnimalSeasonChoices, type HousingKind, type PlacedAnimalGroup } from '@/lib/animal-enterprises';
import AnimalEnterprisesCard, { PRODUCT_ICON } from '@/components/crops/AnimalEnterprisesCard';
import { HOUSING_ANIMALS } from '@/lib/animal-enterprises';
import TreeSeasonsCard from '@/components/crops/TreeSeasonsCard';
import ProductionProjectionCard from '@/components/crops/ProductionProjectionCard';
import { buildProductionProjection, treeAgeCalendarNote } from '@/lib/production-projection';
import YearOfFoodCard from '@/components/crops/YearOfFoodCard';
import { monthAxisSlots, type MonthAxisSlot } from '@/lib/month-axis';
import { planningTreeSeasons, type ExpectedSeason } from '@/lib/production-product-guidance';
import { buildProductionAvailabilityGraphs, printableAvailability, type ProductionKgGraphInput } from '@/lib/crop-export-availability';
import { productionRecordsForSite, preservedFoodRecordsForSite, replaceProductionRecordsForSite,
  replacePreservedFoodRecordsForSite, sanitiseProductionRecords, sanitisePreservedFoodRecords,
  type DatedProductionRecord, type PreservedFoodRecord } from '@/lib/production-records';
import { resolveAvailability } from '@/lib/crop-export-pdf';
import { animalProductArtUrl, enterpriseProductArtUrl } from '@/lib/animal-art';
import { isStapleCropKey } from '@/lib/staple-crops';
import { speciesFruitArtworkUrl } from '@/lib/species-art';
import { animalLineText, animalsNotShownNote, calendarProduceByMonth, flowRecordText, produceLanes, treeLineText, unmarkedAnimalLines, unmarkedLineText, type CalendarAnimalLine, type CalendarProduceMonth, type CalendarTreeLine, type CalendarUnmarkedLine, type ProduceLane } from '@/lib/calendar-produce';
import { buildYearOfFood, suggestGapFills, type GapFillSuggestion } from '@/lib/year-of-food';
import { climateGateFrom } from '@/lib/crop-climate-gate';
import { bedsFromDesignCanvas, canvasSiteIdForPlace, studioPlanChoices, type StudioPlanChoice } from '@/lib/design-beds-bridge';
import { loadPlaces, readPlacesForPhaseObservation, resolveMainSite, type SavedPlace } from '@/lib/saved-places';
import { currentPlanningSupport, resolvePlanningSupport } from '@/lib/international/planning-support';
import { resolveWorkspacePlanningReference, replaceWorkspacePlanningReference, sanitiseWorkspacePlanningReferences, workspacePlanningIdForDesign, type WorkspacePlanningReference } from '@/lib/international/workspace-context';
import WorkspaceReferencePanel from '@/components/international/countries/WorkspaceReferencePanel';
import SavedSiteUpdates from '@/components/international/countries/SavedSiteUpdates';
import { CropPlanStorageNotice } from '@/components/CropPlanStorageStatus';
import { CROP_PLAN_STORAGE_EVENT } from '@/lib/crop-plan-storage';
import SiteCountryPanel, { type CountrySaveNotice } from '@/components/international/countries/SiteCountryPanel';
import PlannerSupportHold from '@/components/international/countries/PlannerSupportHold';
import type { FacilitatorDesignState } from '@/lib/facilitator-design';
import { loadFacilitatorState } from '@/lib/facilitator-design';
import type { Design } from '@/lib/db/types';
import { myDesigns } from '@/lib/db/queries';
import { nearestRainfall, referenceSowingCalendar } from '@/lib/water-calc';
import { SAMPLE_FARM_CALENDAR_REASON, SOWING_CALENDAR_LABEL, SOWING_CALENDAR_OPTIONS, printedSowingCalendarLine, siteClimateMissingNote, sowingCalendarLabel, sowingCalendarOptionText, sowingCalendarReasons, printedLocationLine } from '@/lib/sowing-calendar-label';
import { SOWING_CALENDAR_NOTICE_HIDDEN_KEY, calendarCanJudgeSavedSowings, hiddenCalendarNoticeWrite, outOfCalendarLine, outOfCalendarSignature, parseHiddenCalendarNotices, planMayPredateCorrection, sowingsOutsideCalendar } from '@/lib/sowing-calendar-review';
import { sowingCalendarInUse, driestMonths, resolveSiteClimate, type CalendarBasis, type SiteClimate, type SiteClimateMissingReason } from '@/lib/site-climate';
import type { CropDef, RainPattern } from '@/lib/crop-catalog';
import { growingZonesForClimate, type GrowingZoneId } from '@/lib/growing-zones';
import { VarietyGuidance } from '@/components/crops/VarietyGuidance';
import { CROPS, cropByKey, hasAutomaticPlanningBasis, hasPlanningYield, hasVerifiedSchedule, MONTHS_SHORT } from '@/lib/crop-catalog';
import type { CropPlanWriteAdmission, GrowerProfileChangeRequest, PlanBed, Planting, CropPlanState, HarvestTarget, FoodAvailabilityItem, PlanYieldBenchmark, CashflowSettings, BedOverlapWarning, CropTask } from '@/lib/crop-plan';
import {
  loadCropPlan, loadCropPlanWithWriteAdmission, cropPlanWriteAdmissionMatches, cropPlanWriteCandidateIsLossless, createGrowerProfileChangePermit, readRawCropPlanReceipt, saveCropPlanWithReceipt, cropPlanWriteToken, sanitiseHarvestTargets, bedEntryMonth, latestBedEntryMonth, plannedBedEntryMonth, harvestEndMonthForCrop, harvestMonthForCrop, tasksForPlan, taskMonthsFromNow, estimatedYieldKgAdjusted, nextValidSowMonth,
  isSpaceHungry, bedOverlapWarning, benchmarkAreaConflictDetails, bedHasUnverifiedTiming, buildYearReport, buildFoodAvailability, buildPlanYieldBenchmark,
  buildFieldUtilizationByMonth, totalGrowingAreaM2, loadFavouriteCropKeys, saveFavouriteCropKeys, isGenuinelyIntercropped, plantingBedEntryOffsets, plantingIsActiveOrPlanned, recurringPlanPlantings,
  loadAllowBedSharing, saveAllowBedSharing, loadCashflowSettings, saveCashflowSettings, DEFAULT_CASHFLOW_SETTINGS, planNotesDateLabel,
  restampEditedOnce, confirmOnceSowing, sowingCalendarChoiceFor, withSowingCalendarChoice,
  CROP_PLAN_CHANGED_EVENT,
} from '@/lib/crop-plan';
import type { FoodGroup } from '@/lib/crop-groups';
import { FOOD_GROUP_META, foodGroupOf, ROTATION_FAMILY_META, rotationFamilyOf } from '@/lib/crop-groups';
import { clearCropMix, loadCropMix, saveCropMix, type CropMix } from '@/lib/crop-mix-preference';
import type { AutoSuggestAnswers, AutoSuggestResult, GardenGoal, HarvestRhythm, PlanNote } from '@/lib/crop-autosuggest';
import { autoSuggestPlan, PLAN_NOTES_PANEL_COPY } from '@/lib/crop-autosuggest';
import type { IdealYearPlan, PlanTiming } from '@/lib/crop-plan-ideal';
import { IDEAL_PLAN_COPY, suggestIdealYearPlan } from '@/lib/crop-plan-ideal';
import type { CropPrice } from '@/lib/crop-prices';
import { UNPRICED_CROPS, asFarmerOwnPrice, isUsablePrice, priceFor, loadCropPriceOverrides, saveCropPriceOverrides } from '@/lib/crop-prices';
// The one place the price book's dates become farmer-visible copy on this page. Imported rather
// than retyped so the wording cannot drift from the book it describes (that drift is exactly what
// left this sentence naming a single day after a crop was priced five weeks later).
import { PRICE_SNAPSHOT_MONTHS } from '@/components/prices/CropPriceGuide.format';
// Task wording lives in the export module now, not here: the screen, the
// calendar file and the printed plan all have to describe a task the same way,
// and three copies of that sentence is how they stop doing so.
import type { BuyingMonth } from '@/lib/crop-export-schedule';
import {
  buildBuyingSchedule, buildProductionGuide, buildNurseryForecast, MONTH_NAMES, positionRangeLabel, sowingInstruction, SUCCESSION_TIMING_GUIDANCE,
  taskSentence, groupTasksByAction, TRANSPLANT_NURSERY_GUIDANCE, weightRangeLabel,
} from '@/lib/crop-export-schedule';

/** Same ticked tiles and exact crops, ignoring order. */
function sameMix(a: CropMix, b: CropMix): boolean {
  const same = (x: readonly string[], y: readonly string[]) => x.length === y.length && x.every((v) => y.includes(v));
  return same(a.groups, b.groups) && same(a.cropKeys, b.cropKeys);
}
const ALL_GROUPS: FoodGroup[] = ['leafy_green', 'legume', 'root_tuber', 'allium', 'herb', 'fruiting_veg', 'squash_melon', 'staple_grain', 'less_common', 'cover_crop'];

// This route has sourced crop timing, climate, price and task claims mixed with
// ordinary controls. Only pass interface labels through this helper; keep the
// source-backed farming copy in its original English until it is reviewed.
const cropUi = (lang: string, english: string, isiZulu: string) => lang === 'zu' ? isiZulu : english;

function CropShareSelection({ lang, siteId, placeId, siteName, allowNursery, allowProjection, allowBuyerPlan, capture }: {
  lang: string; siteId: string; placeId: string; siteName: string;
  allowNursery: boolean; allowProjection: boolean; allowBuyerPlan: boolean;
  capture: (sections: readonly AssistantCropExtra[]) => DeviceSnapshot | null;
}) {
  const [picked, setPicked] = useState<readonly AssistantCropExtra[]>([]);
  const current = useRef(picked);
  const active = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const labels = {
    nursery: cropUi(lang, 'Nursery batches and seed quantities', 'Amaqoqo enkulisa nezibalo zembewu'),
    produce: cropUi(lang, 'Monthly produce records', 'Amarekhodi omkhiqizo wenyanga'),
    stock: cropUi(lang, 'Preserved food stock', 'Ukudla okulondoloziwe'),
    projection: cropUi(lang, 'Production projection', 'Isilinganiso sokukhiqiza'),
    buyer: cropUi(lang, 'Buyer demand and plans', 'Izidingo zabathengi nezinhlelo'),
  };
  const options = ASSISTANT_CROP_EXTRAS.filter(option => option === 'nursery' ? allowNursery
    : option === 'projection' ? allowProjection : option === 'buyer' ? allowBuyerPlan : true);
  return (
    <>
      <details className="mb-2 rounded-xl border border-[var(--border)] bg-[var(--bg-1)] px-3" data-crop-share-extras>
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">
          {cropUi(lang, 'Optional sections for assistant sharing', 'Izigaba ongakhetha ukwabelana ngazo nomsizi')}
        </summary>
        <fieldset className="pb-2">
          <legend className="text-sm">
            {cropUi(lang, 'Choose extra tables for the garden copy before previewing.', 'Khetha amathebula engeziwe ale ngadi ngaphambi kokubuka ikhophi.')}
          </legend>
          {options.map(option => (
            <label key={option} className="flex min-h-11 items-center gap-3 text-sm">
              <input type="checkbox" value={option} className="h-5 w-5 shrink-0" checked={picked.includes(option)}
                onChange={event => {
                  const checked = event.target.checked;
                  const next = options.filter(key => key === option ? checked : current.current.includes(key));
                  current.current = next;
                  setPicked(next);
                }} />
              <span>{labels[option]}</span>
            </label>
          ))}
        </fieldset>
      </details>
      <AssistantDeviceShare key={picked.join(',')} kind="crop" siteId={siteId} placeId={placeId} siteName={siteName}
        capture={() => active.current && current.current === picked ? capture(picked) : null} />
    </>
  );
}

// The rolling timeline shows this many months ahead from today (column 0),
// scrollable. TWO FULL YEARS as of 2026-08-05 (Rory: "the last month i feel
// is not fully utilised... should we make it 2 years and then we just pan
// sideways").
//
// The previous 15 was a half-measure that actively created the problem it
// was meant to soften. A planting is drawn from an offset forced into 0-11
// (the first annual occurrence), so NO bar can ever START in column 12, 13 or 14 —
// those columns could only ever hold the tail of something sown earlier.
// The window's last months were therefore blank BY CONSTRUCTION, on every
// bed, however good the plan was. Widening alone would have made that
// worse; the fix is width PLUS drawing the cycle's repeat (see
// barInstances), which is what this plan literally is — one annual cycle
// repeated for visibility, not a stored second-season rotation.
const DISPLAY_MONTHS = 24;
// The task list keeps its shorter reading window; both charts share the
// calendar's full axis so a month below always sits under that month above.
const LOOK_AHEAD_MONTHS = 15;
const GRID_MIN_WIDTH = Math.round((760 * DISPLAY_MONTHS) / 12);
const BED_LABEL_WIDTH = 128;

// The three sheets' Close buttons draw a 16-18px icon. The hit area is 44x44 (house touch rule) and
// the negative margins hand the extra size back, so the header keeps its height and the icon stays
// where it was.
const SHEET_CLOSE_STYLE: CSSProperties = {
  background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)',
  width: 44, height: 44, margin: '-12px -13px -12px 0', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
};
/**
 * Notes in the fruit and animal rows sit in the 1,520px grid. A bare maxWidth of
 * 560–640 is wider than a phone's visible strip, so the sentence ran off the right
 * edge mid-way ("…picking months to confirm"). Capped to what is left of the
 * viewport after the bed-label column, as the reference note above the trees does.
 */
const stickyNoteMaxWidth = (max: number) => `min(${max}px, calc(100cqw - ${BED_LABEL_WIDTH + 12}px))`;
const MONTH_COLUMNS: CSSProperties = { display: 'grid', gridTemplateColumns: `repeat(${DISPLAY_MONTHS}, minmax(0, 1fr))` };

// One emoji per kind of work, so a farmer scanning the month sees the SHAPE of
// it — three rows of ground prep, one of harvest — before reading a word. Kept
// here and not beside TASK_TITLE in lib/, because that module also feeds the
// ICS export and the PDF, and pdfSafe strips emoji outright.
const TASK_ACTION_ICON: Record<CropTask['action'], LucideIcon> = {
  prep: Shovel,
  sow: Sprout,
  transplant: Trees,
  mulch: Droplets,
  harvest: ShoppingBasket,
  'terminate-cover': Scissors,
  'weed-early': Leaf,
  'weed-mid': Bug,
};

/**
 * One line of the harvest list: what it is, how much, and how big a share of the
 * plan's total it is.
 *
 * Rory, 2026-09-04: "on the percentage of veg make graphics bigger make a slider
 * o show proportions". The list was icon + name + kg and nothing else, so which
 * crop actually carried the plan was arithmetic you had to do yourself across a
 * dozen rows.
 *
 * `share` is null for a crop with no verified kg/m² benchmark and for a soil-cover
 * crop, and those rows then draw NO bar at all — an empty track beside them would
 * read as 0%, which is exactly the claim the rest of this panel refuses to make.
 */
function HarvestShareRow({
  cropKey, icon, name, share, relative, children,
}: {
  cropKey?: string;
  icon?: string;
  name: string;
  /** Share of the plan's verified kg total — the number printed beside the bar. */
  share: number | null;
  /** Length of the bar as a fraction of the biggest row's, so the comparison
   *  uses the whole track instead of the left sixth of it. Still one shared
   *  linear scale from zero — only the reference point differs from `share`,
   *  and the caption above the list says which is which. */
  relative: number | null;
  children: React.ReactNode;
}) {
  return (
    <div style={{ marginBottom: 7 }}>
      <div className="flex items-center justify-between gap-2 font-sans" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
        <span className="font-sans" style={{ color: 'var(--text-primary)' }}>
          {cropKey ? <CropIcon cropKey={cropKey} icon={icon ?? '🌱'} size={20} /> : null} {name}
        </span>
        <span className="font-mono flex-shrink-0" style={{ fontVariantNumeric: 'tabular-nums' }}>{children}</span>
      </div>
      {share !== null && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
          <div style={{ flex: 1, height: 8, background: 'var(--bg-2)', borderRadius: 4, overflow: 'hidden' }}>
            {/* Floor of 2% so a real but tiny crop still draws something. The
                number beside it is the honest figure; the bar is the glance. */}
            <div style={{ width: `${Math.max(2, Math.round((relative ?? share) * 100))}%`, height: '100%', background: '#5B8F4E', borderRadius: '0 4px 4px 0' }} />
          </div>
          <span className="font-mono flex-shrink-0" style={{ fontSize: 11, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums', minWidth: 30, textAlign: 'right' }}>
            {Math.round(share * 100)}%
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * A month's work as a grouped list.
 *
 * REPLACES a single ` · `-joined sentence. Rory, 2026-09-04: "i cant see whats
 * happening on the tasks make this much much better". On a twelve-bed plan that
 * sentence ran to several hundred words, because every bed repeated its crop's
 * full spacing instruction — the same twenty-two words five times over. Nothing
 * was missing from it; it just could not be read. Same tasks, same wording,
 * grouped by kind of work, then by crop, with the beds as chips and the how-to
 * stated once. taskSentence() stays for the WhatsApp share and the PDF, where a
 * flat line is the right shape.
 */
/**
 * Standing trees in their sourced SA picking season this month. Not a bed task — no bed, no
 * sowing date — so it sits under the month's jobs rather than inside TaskList's action groups.
 */
function TreePickingList({ lines }: { lines: TreePickingLine[] }) {
  const { lang } = useLanguage();
  if (lines.length === 0) return null;
  return (
    <div className="rounded-xl mt-2" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', padding: '7px 9px' }}>
      <div className="flex items-baseline gap-1.5">
        <Trees size={14} aria-hidden style={{ flexShrink: 0, color: 'var(--emerald)' }} />
        <span className="font-display font-semibold" style={{ fontSize: 13, color: 'var(--text-primary)' }}>{cropUi(lang, 'From your trees', 'Ezihlahleni zakho')}</span>
      </div>
      <div className="space-y-0.5 mt-1">
        {lines.map((line) => (
          <div key={line.speciesId} className="font-sans" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>{treePickingPhrase(line)}</div>
        ))}
      </div>
      <div className="font-sans mt-1" style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
        {cropUi(lang, 'Sourced South African seasons, all regions together — your own trees may start or finish a month either side.', 'Izikhathi zaseNingizimu Afrika ezicashunwe emithonjeni, zonke izifunda ndawonye — izihlahla zakho zingaqala noma ziphele ngenyanga ngaphambili noma ngemuva.')}
      </div>
    </div>
  );
}

function TaskList({ tasks }: { tasks: CropTask[] }) {
  const { lang } = useLanguage();
  const groups = groupTasksByAction(tasks);
  if (groups.length === 0) {
    return <div className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{cropUi(lang, 'Nothing due.', 'Akukho okumele kwenziwe okwamanje.')}</div>;
  }
  return (
    <div className="space-y-2">
      {groups.map((group) => {
        // Ground prep says the same sentence for every crop in the month — it is
        // about the ground, not the crop — so four crops meant four identical
        // lines. When the whole group shares one how-to, it is said once under
        // the heading and the crop rows carry only their beds. Sowing, where
        // each crop's spacing genuinely differs, keeps its per-crop line.
        const shared = group.crops.length > 1 && group.crops[0].detail
          && group.crops.every((c) => c.detail === group.crops[0].detail)
          ? group.crops[0].detail
          : null;
        return (
          <div key={group.action} className="rounded-xl" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', padding: '7px 9px' }}>
            <div className="flex items-baseline gap-1.5">
              {(() => { const ActionIcon = TASK_ACTION_ICON[group.action]; return <ActionIcon size={14} aria-hidden style={{ flexShrink: 0 }} />; })()}
              <span className="font-display font-semibold" style={{ fontSize: 13, color: 'var(--text-primary)' }}>{group.label}</span>
              <span className="font-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                {group.jobCount} {group.jobCount === 1 ? 'job' : 'jobs'}
              </span>
            </div>
            {shared && (
              <div className="font-sans mb-1.5" style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{shared}</div>
            )}
            <div className={shared ? 'space-y-1' : 'space-y-1.5 mt-1'}>
              {group.crops.map((row) => (
                <div key={`${row.cropKey}-${row.bedLabels[0]}`}>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span className="font-sans font-semibold" style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                      <CropIcon cropKey={row.cropKey} icon={row.icon} size={16} /> {row.cropName}
                    </span>
                    {row.bedLabels.map((bed) => (
                      <span
                        key={bed}
                        className="font-sans"
                        style={{ fontSize: 10.5, color: 'var(--color-forest-800)', background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-2)', borderRadius: 999, padding: '1px 7px', whiteSpace: 'nowrap' }}
                      >
                        {bed}
                      </span>
                    ))}
                  </div>
                  {!shared && row.detail && (
                    <div className="font-sans" style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.4, marginTop: 1 }}>{row.detail}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
// Widest the planning page is allowed to get on a desktop or landscape tablet.
// Not an arbitrary round number: the wrapper carries 20px of padding a side at
// md and up (40px) and the timeline card draws a 1px border on each side (2px),
// so GRID_MIN_WIDTH + 42 leaves exactly GRID_MIN_WIDTH of content — the width at
// which every one of the DISPLAY_MONTHS columns is on screen and the timeline's
// own horizontal scrollbar disappears. Measured, not assumed: at +40 the grid
// still had 2px of scroll left, which is enough to summon a classic scrollbar on
// a platform that draws one. Below this the page is fluid and fills whatever it
// is given; the timeline keeps scrolling.
const PAGE_MAX_WIDTH = GRID_MIN_WIDTH + 42;

// Bed-sharing presets — "half a bed" or a 3-way intercrop split. A custom
// fraction can still be reached by adding more crops of the same preset.
const FRACTION_PRESETS: { label: string; value: number }[] = [
  { label: 'Whole bed', value: 1 },
  { label: 'Half', value: 0.5 },
  { label: 'Third', value: 1 / 3 },
  { label: 'Quarter', value: 0.25 },
];

// ── Local helpers ────────────────────────────────────────────────────────
// Months throughout lib/crop-plan.ts are 1-12 (Jan-Dec), wrapping via the
// same rule as that module's internal wrapMonth — kept in sync here since
// it isn't exported.

/** The header below carries its own ways back (Home, "Back to design", "All crop
 *  plans"), so the global floating Back pill must stand down — without this it
 *  rendered on top of those very controls. Rendered INSIDE the header so the
 *  registration exactly mirrors the header's own presence. */
function RegisterInFlowBack() {
  useRegisterBackControl();
  return null;
}

function wrapMonth(m: number): number {
  return ((m - 1) % 12 + 12) % 12 + 1;
}
function monthLabel(m: number): string {
  return MONTHS_SHORT[wrapMonth(m) - 1];
}

/** "Jun", "Jun–Aug", or "Jun, Aug, Oct" — a run of months reads as a span, a
 * broken set stays a list rather than being smoothed into a false range. */
function monthSpanLabel(months: number[]): string {
  if (months.length === 0) return '';
  if (months.length === 1) return monthLabel(months[0]);
  const contiguous = months.every((month, i) => i === 0 || month === wrapMonth(months[i - 1] + 1));
  return contiguous
    ? `${monthLabel(months[0])}–${monthLabel(months[months.length - 1])}`
    : months.map(monthLabel).join(', ');
}

/** "maize", "maize and cabbage", "maize, cabbage and beans". */
function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function cropDurationLabel(crop: CropDef): string {
  if (crop.timingVerified === false) return 'timing not verified';
  if (crop.daysToHarvestRange) {
    const [minimum, maximum] = crop.daysToHarvestRange;
    return `${minimum}–${maximum} days`;
  }
  return `about ${crop.daysToHarvest} days`;
}

function pickingPeriodLabel(crop: CropDef): string | null {
  if (crop.harvestPeriodNote) return crop.harvestPeriodNote;
  if (crop.harvestPeriodRangeWeeks) {
    const [minimum, maximum] = crop.harvestPeriodRangeWeeks;
    return minimum === maximum
      ? `${minimum} week${minimum === 1 ? '' : 's'}`
      : `${minimum}–${maximum} weeks`;
  }
  if (!crop.harvestPeriodRangeMonths) return null;
  const [minimum, maximum] = crop.harvestPeriodRangeMonths;
  return minimum === maximum
    ? `${minimum} month${minimum === 1 ? '' : 's'}`
    : `${minimum}–${maximum} months`;
}
function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Compact glyph for a bed-share fraction — falls back to a rounded percentage. */
function fractionLabel(f: number): string {
  if (f >= 1) return '1/1';
  if (Math.abs(f - 0.5) < 0.01) return '½';
  if (Math.abs(f - 1 / 3) < 0.01) return '⅓';
  if (Math.abs(f - 0.25) < 0.01) return '¼';
  return `${Math.round(f * 100)}%`;
}

/** Trees = started as a seedling and transplanted, Sprout = sown direct from seed. */
function SeedBadge({ transplant, large }: { transplant: boolean; large?: boolean }) {
  const Icon = transplant ? Trees : Sprout;
  return (
    <span
      title={transplant ? 'Started as a seedling, then transplanted' : 'Sown direct from seed'}
      style={{ display: 'inline-flex', alignItems: 'center' }}
    >
      <Icon size={large ? 14 : 12} aria-hidden />
    </span>
  );
}

/** How many buying months stay open on screen. The rest sit behind a
 * disclosure: a shopping list you can act on this season is the point, and a
 * full year of months scrolled the actionable ones off a phone. */
const VISIBLE_BUYING_MONTHS = 3;

/** One month of the buying calendar. Same rows the printed plan's buying
 * schedule prints, in the same order, so the paper and the screen agree. */
function BuyingMonthBlock({ monthGroup, isNow }: { monthGroup: BuyingMonth; isNow: boolean }) {
  return (
    <div>
      <div className="font-display font-semibold mb-1" style={{ fontSize: 13, color: isNow ? 'var(--color-forest-800)' : 'var(--text-primary)' }}>
        {monthLabel(monthGroup.month)}{isNow ? ' · this month' : ''}
      </div>
      <div className="space-y-2">
        {monthGroup.items.map((item) => (
          <div key={`${item.cropKey}-${item.sowMonth}`} className="pb-2" style={{ borderBottom: '1px solid var(--border)' }}>
            <div className="flex items-center justify-between font-sans gap-2" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              <span><CropIcon cropKey={item.cropKey} icon={item.icon} size={14} /> {item.cropName}</span>
              <span className="font-mono text-right" style={{ color: 'var(--text-primary)' }}>
                {item.quantityStatus === 'spacing-confirmation-required'
                  ? 'confirm spacing first'
                  : item.quantityStatus === 'packet-rate-required'
                    ? 'packet rate needed'
                    : item.quantityStatus === 'sourced-weight-range' && item.countRange
                      ? weightRangeLabel(item.countRange)
                    : item.quantityStatus === 'counted-piece-range' && item.countRange
                      ? `~${positionRangeLabel(item.countRange)} ${item.unit} positions`
                      : item.count === null
                        ? 'confirm quantity'
                        : `~${numberLabel(item.count)} ${item.unit} positions`}
              </span>
            </div>
            <div className="font-sans mt-0.5 flex items-start gap-1" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
              <SeedBadge transplant={item.transplant} />
              <span>{item.note}{item.bedLabels.length > 0 ? ` · for ${item.bedLabels.join(', ')}` : ''}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Segment.start/end are already DISPLAY-COLUMN indices (0 = this month) —
// not real calendar months — clipped to the visible window if the span runs
// off either edge. `rawStart` is the UNCLIPPED start, kept because the
// harvest-cap geometry has to measure from where the crop actually began,
// not from where the left edge happened to cut it — and because which side of
// the year-two seam a copy belongs to is decided by where it STARTED, not by
// where clipping left it (see isYearTwo).
interface Segment { start: number; end: number; rawStart: number }

// The grid is a ROLLING 12-month window starting from the current real
// month (column 0 = this month), not a fixed Jan-Dec calendar year — a
// farmer opening the plan in July should see Jul-Jun ahead, not stare at
// six already-past, unfillable months before anything useful starts.
//
// A sowMonth on its own is ambiguous without a year (there's no year field
// anywhere in this data model) — it could mean "the next time this month
// comes around" OR "the most recent time it happened" (e.g. an `existing`
// crop sown a couple of months ago, already growing). For an EXISTING crop,
/**
 * Every visible copy of a sow→harvest span, in display-column space, clipped
 * to the DISPLAY_MONTHS-column window. `harvest` is always the crop's OWN
 * forward span from `sowMonth` (a crop never takes longer than ~12 months, so
 * this offset is unambiguous regardless of "today"); `sowOffset` is the
 * `sowOffsets` carries the caller's absolute bed-entry occurrences. Planned
 * rows repeat annually; an existing row contributes one observed cohort.
 *
 * WHY MORE THAN ONE COPY: this plan holds no year field anywhere — it is a
 * single annual cycle that recurs until the farmer re-runs auto-suggest with
 * Rotate crops on (the caption under the grid has always said so). Drawing
 * each planting exactly once was therefore an under-drawing of the plan, not
 * a faithful one, and it is what made the far columns look barren: a sow
 * offset is forced into 0-11, so nothing could ever START past column 11 and
 * the tail of the window could only ever hold leftovers. Repeating the cycle
 * every 12 columns fills those months with what actually happens in them.
 *
 * Only FORWARD repeats (cycle >= 0). A backward repeat would put crops in the
 * ground at column 0 that this plan never sowed — the establishment-year lie
 * tracked separately as "the printed plan has no first year". The left edge
 * stays honestly "from today"; it is the right edge this fixes.
 *
 * Returns [] if no copy lands in the window (a long-since-harvested existing
 * crop, or a genuinely far-future manual entry).
 */
function barInstances(sowOffsets: number[], sowMonth: number, harvest: number): Segment[] {
  const spanMonths = ((harvest - sowMonth) % 12 + 12) % 12; // crop's own forward duration, 0-11
  const out: Segment[] = [];
  for (const rawStart of sowOffsets) {
    const start = Math.max(rawStart, 0);
    const end = Math.min(rawStart + spanMonths, DISPLAY_MONTHS - 1);
    if (end >= start) out.push({ start, end, rawStart });
  }
  return out;
}

const COL_PCT = 100 / DISPLAY_MONTHS;
// Segment values are already clipped display-column indices, so
// position/width are now a plain, always-safe index calculation.
const leftPct = (idx: number) => idx * COL_PCT;
const widthPct = (seg: Segment) => (seg.end - seg.start + 1) * COL_PCT;

/** Linear-interpolate between two '#rrggbb' hex colours, t clamped to [0,1]. */
function lerpHex(a: string, b: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const mix = pa.map((v, i) => Math.round(v + (pb[i] - v) * c));
  return `#${mix.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * CSS gradient for one bar segment, representing its slice of the OVERALL
 * sow→harvest span (not just the segment alone) — so a wrapped bar (e.g.
 * Nov→Feb, drawn as two DOM pieces either side of the Dec/Jan seam) still
 * reads as one continuous "growing → ready to harvest" fade across both.
 */
function barGradient(seg: Segment, sowMonth: number, totalMonths: number, from: string, to: string): string {
  const startFrac = ((seg.start - sowMonth + 12) % 12) / totalMonths;
  const endFrac = (((seg.end - sowMonth + 12) % 12) + 1) / totalMonths;
  return `linear-gradient(to right, ${lerpHex(from, to, startFrac)}, ${lerpHex(from, to, endFrac)})`;
}

/**
 * 2026-07-14: Rory asked to try a Tend-style flat colour + boundary line
 * instead of the smooth growing→harvest gradient blend (the gradient reads
 * as smudgy at a glance; a solid block + a crisp "ready" marker line reads
 * faster). `barGradient`/`lerpHex` above are kept fully intact — flip this
 * one constant back to 'gradient' to revert instantly if the solid style
 * doesn't work out in practice.
 */
const BAR_STYLE: 'gradient' | 'solid' = 'solid';

/**
 * Earth light declares --bg-2 as rgba(236,227,201,0.35) on purpose, so the pinned
 * month header let bed names and "+ crop" buttons show through it while the grower
 * scrolled. The same tint over the card's own opaque --bg-1 looks the same when
 * nothing is behind it. Dark and slate declare an opaque --bg-2, which this
 * leaves unchanged. Scoped here: --bg-2 itself is used app-wide and stays as is.
 */
const PINNED_HEADER_SURFACE = 'linear-gradient(var(--bg-2), var(--bg-2)), var(--bg-1)';

/**
 * The planting-bar fills are fixed hexes in every theme, so the label on them
 * cannot follow the theme either: white on them measured 2.57:1 (planned),
 * 3.71:1 (already growing) and 2.87:1 over the gold cap, and the dark theme's
 * light --text-primary would be no better. The palette's Ink reads 6.78 / 4.68 /
 * 7.32 / 6.05:1 on the four fills (tests/component-text-contrast.test.ts pins
 * every pair), so change a fill and that test says whether the label survives.
 */
const BAR_LABEL_INK = '#20190F';
/** [growing colour, harvest-cap colour]; already-growing stays olive so it still differs from planned. */
const BAR_FILL_PLANNED: [string, string] = ['#7FAE6E', '#D4A017'];
const BAR_FILL_EXISTING: [string, string] = ['#8C8654', '#B8934A'];

const VIRTUAL_BED: PlanBed = { id: 'virtual-bed-1', label: 'Bed 1', areaM2: 10 };

/**
 * A saved cloud design's items/lines already carry wM/hM in real metres
 * regardless of geomVersion (only x/y/points differ between px-v1 and
 * metres-v2) — so no coordinate conversion is needed just to read bed areas
 * and the site info. Only the fields the crop planner actually reads.
 */
function designStateFromCloudRow(d: Design): FacilitatorDesignState {
  const data = (d.data ?? {}) as Partial<FacilitatorDesignState>;
  return {
    version: 1,
    items: data.items ?? [],
    lines: data.lines ?? [],
    sectors: data.sectors ?? [],
    pxPerM: data.pxPerM ?? 26,
    activeLayer: data.activeLayer ?? 'base',
    hiddenLayers: data.hiddenLayers ?? [],
    title: d.title,
    bgSite: data.bgSite ?? undefined,
    savedAt: Date.now(),
  };
}


/**
 * One site in the crop-plan picker.
 *
 * The picture is the point. Before this card the picker was a stack of text
 * rows, and two saved designs of the same farm — or two farms with six beds
 * each — read identically; a farmer had to open one to find out which it was.
 * The geometry was already in memory in both cases (see lib/mini-plan.ts), so
 * the plate costs nothing but pixels.
 *
 * NOTE THE MISSING TOTAL. There is deliberately no "N designs · X beds · Y m²
 * altogether" line across the cards: two saved designs are very often two
 * versions of ONE farm, so summing them would report a farmer's land as twice
 * its size. Per-card numbers are the only ones that are true.
 */
function SiteCard({
  title, plan, bedCount, plotCount, areaM2, source, tag, href, onClick,
}: {
  title: string;
  plan: MiniPlan | null;
  bedCount: number;
  plotCount: number;
  areaM2: number;
  /** Where this design lives — shown only so two similar cards are tellable apart. */
  source: string;
  /** Extra distinguishing detail, set ONLY when another card shares this title. */
  tag: string | null;
  href?: string;
  onClick?: () => void;
}) {
  const parts: string[] = [];
  // Em-dash, never a zero: a site with no beds at all says so in words, and a
  // site with no staple plot simply does not mention staple plots.
  parts.push(bedCount === 0 ? 'No beds yet' : `${bedCount} bed${bedCount === 1 ? '' : 's'}`);
  if (plotCount > 0) parts.push(`${plotCount} staple plot${plotCount === 1 ? '' : 's'}`);
  if (areaM2 > 0) parts.push(`${areaM2.toFixed(1)} m²`);

  const inner = (
    <>
      <div style={{ borderBottom: '1px solid var(--border)', background: 'var(--bg-1)' }}>
        {plan ? (
          <MiniPlanPlate plan={plan} />
        ) : (
          <div
            className="flex items-center justify-center font-sans"
            style={{ aspectRatio: '8 / 5', fontSize: 11.5, color: 'var(--text-muted)' }}
          >
            No map traced for this one
          </div>
        )}
      </div>
      <div className="px-3 py-2.5 flex flex-col" style={{ gap: 2 }}>
        <div className="flex items-baseline justify-between gap-2">
          <span className="font-display font-semibold truncate" style={{ fontSize: 14, color: 'var(--text-primary)' }}>{title}</span>
          <span className="font-sans flex-shrink-0" style={{ fontSize: 12, color: 'var(--text-muted)' }}>›</span>
        </div>
        <span className="font-sans" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{parts.join(' · ')}</span>
        <span className="font-sans" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
          {source}{tag ? ` · ${tag}` : ''}
        </span>
      </div>
    </>
  );

  const style = {
    background: 'var(--bg-1)',
    border: '1px solid var(--border)',
    borderRadius: 14,
    overflow: 'hidden',
    textAlign: 'left' as const,
    textDecoration: 'none',
    display: 'block',
    padding: 0,
    cursor: 'pointer',
  };

  return href ? (
    <Link href={href} onClick={onClick} className="w-full transition-all" style={style}>{inner}</Link>
  ) : (
    <button type="button" onClick={onClick} className="w-full transition-all" style={style}>{inner}</button>
  );
}

/** Beds = design items of type 'bed'/'hugel', in placement (array) order. */
function computeDesignBeds(state: FacilitatorDesignState | null): PlanBed[] {
  if (!state) return [];
  const beds: PlanBed[] = [];
  let bedN = 0;
  let hugelN = 0;
  for (const it of state.items) {
    if (it.type === 'bed') {
      bedN += 1;
      beds.push({ id: it.id, label: `Bed ${bedN}`, areaM2: (it.wM || 1) * (it.hM || 1), minDimM: Math.min(it.wM || 1, it.hM || 1) });
    } else if (it.type === 'hugel') {
      hugelN += 1;
      beds.push({ id: it.id, label: `Hügel ${hugelN}`, areaM2: (it.wM || 1) * (it.hM || 1), minDimM: Math.min(it.wM || 1, it.hM || 1) });
    }
  }
  return beds;
}

// Labels come from lib/sowing-calendar-label.ts: the four columns are FROST regimes, and the
// old "Summer / All-year rainfall" names told a hot Lowveld grower the wrong thing.
const PATTERN_META: Record<RainPattern, { Icon: LucideIcon; label: string }> = {
  summer: { Icon: Sun, label: SOWING_CALENDAR_LABEL.summer },
  winter: { Icon: CloudRain, label: SOWING_CALENDAR_LABEL.winter },
  'all-year': { Icon: Cloud, label: SOWING_CALENDAR_LABEL['all-year'] },
  'mild-frost': { Icon: CloudSun, label: SOWING_CALENDAR_LABEL['mild-frost'] },
};

// ── Page ─────────────────────────────────────────────────────────────────

function FacilitatorCropsPageInner() {
  const { lang } = useLanguage();
  // Simple / All tools (lib/app-level.ts). The bed×month grid itself is the
  // same in both — Rory: "the actual crop plan in the calendar months I am
  // not sure should be simplified further" — Simple strips everything layered
  // on and around it: percentage labels, task chips over the bars, unlabelled
  // food-group icons, the destructive Clear-all button, and the long expert
  // sections below the grid.
  const simple = useAppLevel() === 'simple';
  // Deep-link entry from the Design Studio Simple Path: ?canvasSite=<siteId> feeds
  // beds straight from the DesignCanvasState (via the bridge) instead of the
  // facilitator/Firestore design picker; &auto=1 opens the auto-suggest
  // questionnaire once beds are loaded. Absent → behaviour 100% unchanged.
  const searchParams = useSearchParams();
  const canvasSiteParam = searchParams.get('canvasSite');
  const autoParam = searchParams.get('auto');
  // ?switch=1 — arrive with the site picker open and the main-site fallback held
  // back. This is how a plan that IS on a Studio canvas offers "All crop plans":
  // the picker needs a bare URL to render, but a bare URL would otherwise
  // auto-jump straight back into the main site's canvas.
  const switchParam = searchParams.get('switch');

  // FALLBACK when no ?canvasSite (home progress card, task board, nav drawer, /cropplan, /plan
  // all link here bare): use the MAIN saved place's Design-Studio canvas if it has beds. Without
  // this, a farmer who designed beds in /design and tapped 'Plan your crops' from Home landed on
  // 'No beds designed yet' with a back-link to the OLD canvas — the flow audit's worst blocker.
  const [fallbackCanvasSite, setFallbackCanvasSite] = useState<string | null>(null);
  useEffect(() => {
    // Not just an early-out: client-side nav from a plan's "All crop plans" chip
    // arrives with the fallback ALREADY set from the previous render, and a stale
    // fallback keeps canvasSite truthy — which is exactly what blocks the picker.
    if (switchParam === '1') { setFallbackCanvasSite(null); return; }
    if (canvasSiteParam) return;
    try {
      const main = resolveMainSite(loadPlaces());
      if (!main) return;
      const sid = canvasSiteIdForPlace(main);
      if (bedsFromDesignCanvas(loadCanvasState(sid)).length > 0) setFallbackCanvasSite(sid);
    } catch { /* corrupt cache — legacy behaviour stands */ }
  }, [canvasSiteParam, switchParam]);
  const rawCanvasSite = canvasSiteParam ?? fallbackCanvasSite;
  const canvasSite = canonicalCoordinateSiteId(rawCanvasSite);
  const invalidCanvasSite = canvasSiteParam !== null && !canonicalCoordinateSiteId(canvasSiteParam);

  // The saved place's own name, for the printed plan's cover. Beds coming from
  // the Design Studio canvas carry no design title at all, so without this a
  // farmer's printout is headed "Garden design" while every other screen calls
  // it by name. `site:<lat>,<lon>` is the canvas key format built above.
  const [placeName, setPlaceName] = useState<string | null>(null);
  useEffect(() => {
    if (!canvasSite?.startsWith('site:')) return;
    try {
      const [lat, lon] = canvasSite.slice(5).split(',');
      const match = loadPlaces().find((p) => p.lat.toFixed(5) === lat && p.lon.toFixed(5) === lon);
      if (match?.name) setPlaceName(match.name);
    } catch { /* corrupt cache — the design title stands */ }
  }, [canvasSite]);
  // "Back to design" always means the NEW Design Studio — the flow audit caught these links
  // pointing at the legacy /facilitator canvas, which made farmers think their design vanished.
  const designHref = canvasSite?.startsWith('site:')
    ? `/design?lat=${canvasSite.slice(5).split(',')[0]}&lon=${canvasSite.slice(5).split(',')[1]}`
    : '/design';

  const [design, setDesign] = useState<FacilitatorDesignState | null | undefined>(undefined);
  // Beds read from the Design Studio canvas when arriving via ?canvasSite.
  const [canvasBeds, setCanvasBeds] = useState<PlanBed[]>([]);
  // The design's fruit trees, for the availability chart's own row. Read from the same canvas
  // as the beds and refreshed on the same event, so a tree placed in the Studio shows up here.
  const [bananaCircles, setBananaCircles] = useState(0);
  const [canvasTrees, setCanvasTrees] = useState<PlacedTreeGroup[]>([]);
  const [unidentifiedPlants, setUnidentifiedPlants] = useState<UnidentifiedPlantGroup[]>([]);
  const [treeSeasons, setTreeSeasons] = useState<TreeSeasonChoices>({});
  const [treeSaveFailed, setTreeSaveFailed] = useState(false);
  // The same orchard switch as Money and Records (lib/produce-scope.ts) — one preference, so
  // turning the orchard off in one place is not quietly undone in another.
  const [includeTrees, setIncludeTrees] = useState(DEFAULT_INCLUDE_PERENNIALS);
  useEffect(() => { setIncludeTrees(loadIncludePerennials()); }, []);
  // The design's coops, pens, hutches and hives (lib/animal-enterprises.ts), what the farmer says
  // each kind is kept for, and the animals' own switch. A coop is housing, not a head count, and
  // not an enterprise either — so nothing is charted for a kind until the farmer picks one.
  const [canvasAnimals, setCanvasAnimals] = useState<PlacedAnimalGroup[]>([]);
  const [animalChoices, setAnimalChoices] = useState<Partial<Record<HousingKind, string>>>({});
  const [animalSeasons, setAnimalSeasons] = useState<AnimalSeasonChoices>({});
  const [animalSaveFailed, setAnimalSaveFailed] = useState(false);
  const [includeAnimals, setIncludeAnimals] = useState(DEFAULT_INCLUDE_ANIMALS);
  useEffect(() => { setIncludeAnimals(loadIncludeAnimals()); }, []);
  const [plan, setPlan] = useState<CropPlanState | null>(null);
  const planWriteBase = useRef<{ owner: string | null; sample: boolean; token: string | null; planKey: string; admission: CropPlanWriteAdmission } | null>(null);
  function rememberStoredPlan(value: CropPlanState, token: string) {
    const loaded = loadCropPlanWithWriteAdmission();
    const key = JSON.stringify(value);
    const admission: CropPlanWriteAdmission = loaded.token === token ? loaded.admission
      : { status: 'held', reasons: ['written-receipt-no-longer-current'] };
    const owner = activeAccountUid(), sample = isSampleMode();
    const previous = planWriteBase.current;
    const admitted = cropPlanWriteAdmissionMatches(admission, key, token);
    // A no-op autosave must not revoke open editors still bound to this exact book and lease.
    if (admitted && previous?.owner === owner && previous.sample === sample && previous.token === token
      && previous.planKey === key && cropPlanWriteAdmissionMatches(previous.admission, key, token)) return;
    planWriteBase.current = { owner, sample, token, planKey: key, admission };
    if (!admitted) setPlanSaveConflict(true);
  }
  // One-level-per-action undo, mirroring FacilitatorCanvas's own pushHistory
  // pattern — mainly for undoing a whole auto-suggested batch in one tap
  // instead of deleting every planting by hand, but it covers manual
  // add/edit/remove too since they all go through the same mutating
  // functions below. Capped so it can't grow unbounded across a long session.
  const [planHistory, setPlanHistory] = useState<CropPlanState[]>([]);
  const PLAN_HISTORY_LIMIT = 10;
  type PlanHistoryMetadata = { [K in 'rainPattern' | 'planNotes' | 'planNotesAt']: { present: boolean; value?: CropPlanState[K] } };
  type PlanHistoryBinding = { owner: string | null; sample: boolean; scopeKey: string; authoredMetadata?: { before: string; after: string } };
  const planHistoryContext = useRef(new WeakMap<object, PlanHistoryBinding>());
  const suggestedPlanHistory = useRef(new WeakMap<object, { before: CropPlanState; context: PlanHistoryBinding }>());
  useEffect(() => {
    if (!plan) return;
    const committed = suggestedPlanHistory.current.get(plan);
    if (!committed) return;
    // Updaters may be replayed or abandoned. Only a committed action receives
    // undo authority, and deleting first makes effect replay idempotent too.
    suggestedPlanHistory.current.delete(plan);
    planHistoryContext.current.set(committed.before, committed.context);
    setPlanHistory(previous => [...previous.slice(-(PLAN_HISTORY_LIMIT - 1)), committed.before]);
  }, [plan]);
  const [mounted, setMounted] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(1);
  const [currentYear, setCurrentYear] = useState(2026);
  const [useVirtual, setUseVirtual] = useState(false);

  const [pickerBedId, setPickerBedId] = useState<string | null>(null);
  const [showBedCheck, setShowBedCheck] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCrop, setPickerCrop] = useState<CropDef | null>(null);
  const [pickerMonth, setPickerMonth] = useState(1);
  const [pickerFraction, setPickerFraction] = useState(1);
  const [pickerExisting, setPickerExisting] = useState(false);
  const [pickerVariety, setPickerVariety] = useState('');
  // Set when the picker was opened via "Edit" on an existing planting rather
  // than "+ crop" on a bed — confirmAdd checks this to update in place.
  const [editingPlantingId, setEditingPlantingId] = useState<string | null>(null);

  const [activePlanting, setActivePlanting] = useState<Planting | null>(null);

  // Auto-suggest — a short goals questionnaire that generates a proposed
  // plan (via lib/crop-autosuggest.ts, a deterministic rules engine — no
  // network call). Reviewed before anything is saved; never replaces
  // existing plantings, only adds to them (safe to re-run).
  const [autoPhase, setAutoPhase] = useState<'idle' | 'questions' | 'review'>('idle');
  const [aGoal, setAGoal] = useState<GardenGoal>('family');
  const [aFocusCount, setAFocusCount] = useState(1);
  const [aGroups, setAGroups] = useState<FoodGroup[]>(ALL_GROUPS);
  const [aCropKeys, setACropKeys] = useState<string[]>([]);
  // The farmer's saved crop mix for this map and goal (lib/crop-mix-preference.ts), or null when
  // they have not saved one and the recommended mix applies.
  const [savedMix, setSavedMix] = useState<CropMix | null>(null);
  const [aRhythm, setARhythm] = useState<HarvestRhythm>('steady');
  // Default on — prevents an immediate repeat of the same botanical family.
  // This one-year plan does not claim to hold a complete multi-year history.
  const [aRotateCrops, setARotateCrops] = useState(true);
  // Default off — a vine dedicating a whole veg bed for months, filling it
  // with nothing else all year, is a bad outcome for precious rotational bed
  // space. Off by default = recommend a dedicated plot/edge/food-forest area
  // instead; the farmer has to actively opt in to place one in a veg bed.
  const [aAllowVinesInBeds, setAAllowVinesInBeds] = useState(false);
  // Rory asked for full, half, third and quarter-bed plantings so one long
  // crop does not force the rest of a bed to sit blank. These are adjacent
  // bed sections, not an invented claim that arbitrary crops intercrop well.
  const [aAllowMixedCropsInBed, setAAllowMixedCropsInBed] = useState(true);
  const [aReliableIrrigation, setAReliableIrrigation] = useState(false);
  const [autoResult, setAutoResult] = useState<AutoSuggestResult | null>(null);
  // Whole-year mode (lib/crop-plan-ideal.ts): 'fromNow' keeps today's exact
  // behaviour; 'idealYear' sweeps all 12 starting months and keeps the best
  // repeating cycle. idealMeta is transient review-only metadata (like
  // laterThisYear) — nothing new is persisted, the whole-year basis note
  // rides the existing planNotes contract.
  // Defaults to the whole-year plan: it is the better plan on almost every
  // farm, and left opt-in behind this toggle most farmers never saw it. The
  // review card names the two years out loud (twoYearLine) so a thin first
  // year reads as a farm filling up rather than a broken plan.
  const [aPlanTiming, setAPlanTiming] = useState<PlanTiming>('idealYear');
  const [idealMeta, setIdealMeta] = useState<IdealYearPlan | null>(null);
  const [autoGenerating, setAutoGenerating] = useState(false);

  function openAutoSuggest() {
    if (hasOwnRecords) return;
    if (!currentPlanningScopeAllowed() || beds.length === 0) return;
    const suggestionBase = planWriteBase.current;
    if (!plan || planSaveConflict || !suggestionBase || suggestionBase.planKey !== JSON.stringify(plan)
      || !plannerActorIsCurrent(suggestionBase.owner, suggestionBase.sample)
      || !cropPlanWriteAdmissionMatches(suggestionBase.admission, suggestionBase.planKey, suggestionBase.token)
      || cropPlanWriteToken() !== suggestionBase.token) return;
    setAGoal('family');
    setAFocusCount(1);
    applyGoalMix('family');
    setARhythm('steady');
    setARotateCrops(true);
    setAAllowVinesInBeds(false);
    setAAllowMixedCropsInBed(true);
    setAReliableIrrigation(false);
    setAPlanTiming('idealYear');
    setIdealMeta(null);
    setAutoGenerating(false);
    setAutoResult(null);
    setAutoPhase('questions');
  }
  function chooseGoal(g: GardenGoal) {
    setAGoal(g);
    applyGoalMix(g);
  }
  // A saved mix for this map and goal wins; otherwise family and hybrid start with every tile
  // on (diversify) and commercial starts empty (must actively concentrate).
  function applyGoalMix(g: GardenGoal) {
    const saved = mixSiteKey ? loadCropMix(mixSiteKey, g) : null;
    setSavedMix(saved);
    setAGroups(saved?.groups ?? (g === 'commercial' ? [] : ALL_GROUPS));
    setACropKeys(saved?.cropKeys ?? []);
  }
  function saveMix() {
    if (!mixSiteKey) return;
    saveCropMix(mixSiteKey, aGoal, { groups: aGroups, cropKeys: aCropKeys });
    setSavedMix(loadCropMix(mixSiteKey, aGoal));
  }
  function resetMix() {
    if (mixSiteKey) clearCropMix(mixSiteKey, aGoal);
    setSavedMix(null);
    setAGroups(aGoal === 'commercial' ? [] : ALL_GROUPS);
    setACropKeys([]);
  }
  function toggleGroup(g: FoodGroup) {
    setAGroups((prev) => (prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g]));
  }
  function toggleAutoCrop(cropKey: string) {
    setACropKeys((prev) => prev.includes(cropKey) ? prev.filter((key) => key !== cropKey) : [...prev, cropKey]);
  }
  function runAutoSuggest() {
    if (hasOwnRecords) return;
    if (!currentPlanningScopeAllowed() || beds.length === 0) return;
    const suggestionBase = planWriteBase.current;
    if (!plan || planSaveConflict || !suggestionBase || suggestionBase.planKey !== JSON.stringify(plan)
      || !plannerActorIsCurrent(suggestionBase.owner, suggestionBase.sample)
      || !cropPlanWriteAdmissionMatches(suggestionBase.admission, suggestionBase.planKey, suggestionBase.token)
      || cropPlanWriteToken() !== suggestionBase.token) return;
    suggestionScopeRef.current = planningScopeKey;
    const answers: AutoSuggestAnswers = {
      goal: aGoal,
      focusCropCount: aGoal !== 'family' ? aFocusCount : undefined,
      groups: aGroups,
      cropKeys: aCropKeys,
      rhythm: aRhythm,
      rotateCrops: aRotateCrops,
      allowVinesInBeds: aAllowVinesInBeds,
      allowMixedCropsInBed: aAllowMixedCropsInBed,
      reliableIrrigation: aReliableIrrigation,
      // The site's own monthly climate: the heat check always reads the
      // temperatures; rainfall and latitude matter only for a rain-fed plan
      // (irrigation off). Absent when the site climate did not resolve.
      siteMonthlyTempC: siteClimate?.monthlyTempC,
      siteMonthlyRainMm: siteClimate?.monthlyRainMm,
      siteLatitude: siteClimate && hasSiteCoords ? siteLat : undefined,
      observedFrostMonths: siteSurvey?.productionConditions?.frost === 'yes' ? siteSurvey.productionConditions.frostMonths : undefined,
    };
    // Say WHERE the climate came from, not just what it is — a satellite-derived
    // per-site profile and a reference city 250 km away are different claims.
    // Resolved at generate time for BOTH branches: climate can still be loading
    // when the modal opens, so it is never precomputed.
    const climateNote = calendarBasis === 'grower-choice'
      ? `Sowing calendar chosen by the grower: ${calendarLabel}.`
      : calendarBasis === 'sample-farm'
      ? `Sowing calendar set for the sample farm: ${calendarLabel}.`
      : climateSource === 'site'
      ? `Sowing calendar from satellite climate records for this site: ${calendarLabel}.`
      : climateSource === 'reference'
        ? `Climate from nearest reference region — ${region?.name} (fallback): ${calendarLabel}.`
        : `No mapped site — assuming ${calendarLabel.toLowerCase()}.`;
    if (aPlanTiming === 'idealYear') {
      // Busy label first, sweep second: the 12-anchor sweep is synchronous
      // (~0.5 s on a 12-bed farm, more on a low-end phone), so the button must
      // repaint to its busy state before the work starts. The flag also
      // guards a double tap while the sweep runs.
      setAutoGenerating(true);
      setTimeout(() => {
        if (!currentPlanningScopeAllowed() || suggestionScopeRef.current !== planningScopeKey) return;
        const ideal = suggestIdealYearPlan(answers, pattern, beds, plantings, currentMonth, new Date().getFullYear());
        setIdealMeta(ideal);
        setAutoResult({
          ...ideal.best.result,
          notes: [{ kind: 'basis', text: climateNote }, ...ideal.best.result.notes],
        });
        setAutoGenerating(false);
        setAutoPhase('review');
      }, 30);
      return;
    }
    setIdealMeta(null);
    const suggested = autoSuggestPlan(
      answers, pattern, beds, plantings, currentMonth,
      { year: new Date().getFullYear(), month: currentMonth },
    );
    setAutoResult({
      ...suggested,
      notes: [{ kind: 'basis', text: climateNote }, ...suggested.notes],
    });
    setAutoPhase('review');
  }
  // Snapshot the plan as it stood BEFORE a mutation, onto the undo stack —
  // called at the top of every plan-mutating action below. No-ops on an
  // empty plan (nothing to undo back to).
  function pushPlanHistory() {
    if (!plan) return;
    planHistoryContext.current.set(plan, { owner: activeAccountUid(), sample: isSampleMode(), scopeKey: planningScopeKey });
    setPlanHistory((prev) => [...prev.slice(-(PLAN_HISTORY_LIMIT - 1)), plan]);
  }
  function planHistoryMetadataKey(value: Pick<CropPlanState, 'rainPattern' | 'planNotes' | 'planNotesAt'>): string {
    const metadata: PlanHistoryMetadata = {
      rainPattern: { present: Object.prototype.hasOwnProperty.call(value, 'rainPattern'), value: value.rainPattern },
      planNotes: { present: Object.prototype.hasOwnProperty.call(value, 'planNotes'), value: value.planNotes },
      planNotesAt: { present: Object.prototype.hasOwnProperty.call(value, 'planNotesAt'), value: value.planNotesAt },
    };
    return JSON.stringify(metadata);
  }
  function stageSuggestedPlanHistory(before: CropPlanState | null, next: CropPlanState): CropPlanState {
    if (before) suggestedPlanHistory.current.set(next, { before,
      context: { owner: activeAccountUid(), sample: isSampleMode(), scopeKey: planningScopeKey,
        authoredMetadata: { before: planHistoryMetadataKey(before), after: planHistoryMetadataKey(next) } } });
    return next;
  }
  function undoLastChange() {
    if (!plan || !planHistory.length) return;
    const base = planWriteBase.current, previous = planHistory[planHistory.length - 1];
    const context = planHistoryContext.current.get(previous);
    if (!base || !context || context.owner !== base.owner || context.sample !== base.sample || context.scopeKey !== planningScopeKey
      || !plannerActorIsCurrent(base.owner, base.sample) || !currentPlanningScopeAllowed()
      || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token) || cropPlanWriteToken() !== base.token) {
      setPlanSaveConflict(true); return;
    }
    // Undo is scoped to shown legacy plantings. A later profile/target/record
    // save may have rebased newer foreign facts, which history cannot erase.
    const shown = new Set(beds.map(bed => bed.id));
    const preserved = plan.plantings.filter(row => hasGrowerCycleMarker(row) || !shown.has(row.bedId));
    const restored = previous.plantings.filter(row => !hasGrowerCycleMarker(row) && shown.has(row.bedId));
    const plantings = [...preserved, ...restored];
    if (new Set(plantings.map(row => row.id)).size !== plantings.length
      || JSON.stringify(plantings) === JSON.stringify(plan.plantings)) { setPlanSaveConflict(true); return; }
    let next = { ...plan, plantings, updatedAt: Date.now() };
    // A suggestion's explanations belong to its own action. Restore the prior
    // group only while all three authored values remain current; otherwise a
    // newer explanation/date/basis must survive this older planting undo.
    if (context.authoredMetadata && context.authoredMetadata.after === planHistoryMetadataKey(plan)) {
      const metadata = JSON.parse(context.authoredMetadata.before) as PlanHistoryMetadata;
      const { rainPattern: _pattern, planNotes: _notes, planNotesAt: _notesAt, ...unrelated } = next;
      next = { ...unrelated,
        ...(metadata.rainPattern.present ? { rainPattern: metadata.rainPattern.value } : {}),
        ...(metadata.planNotes.present ? { planNotes: metadata.planNotes.value } : {}),
        ...(metadata.planNotesAt.present ? { planNotesAt: metadata.planNotesAt.value } : {}) };
    }
    if (!cropPlanWriteCandidateIsLossless(next) || planWriteBase.current !== base || !plannerActorIsCurrent(base.owner, base.sample)
      || cropPlanWriteToken() !== base.token) { setPlanSaveConflict(true); return; }
    setPlan(next);
    setPlanHistory(prev => prev.slice(0, -1));
  }
  function acceptAutoSuggest() {
    if (!currentPlanningScopeAllowed() || suggestionScopeRef.current !== planningScopeKey || !autoResult || beds.length === 0) return;
    if (hasOwnRecords) return;
    const suggestionBase = planWriteBase.current;
    if (!plan || planSaveConflict || !suggestionBase || suggestionBase.planKey !== JSON.stringify(plan)
      || !plannerActorIsCurrent(suggestionBase.owner, suggestionBase.sample)
      || !cropPlanWriteAdmissionMatches(suggestionBase.admission, suggestionBase.planKey, suggestionBase.token)
      || cropPlanWriteToken() !== suggestionBase.token) return;
    // The reasons the farmer just read replace earlier explanations: suggestions
    // run months apart describe different plans and cannot share one date label.
    const authoredMetadata = { rainPattern: pattern, planNotes: autoResult.notes, planNotesAt: Date.now() };
    setPlan((prev) => {
      if (autoResult.plantings.length === 0 || prev?.plantings.some(p => beds.some(b => b.id === p.bedId) && hasGrowerCycleMarker(p))) return prev;
      const base = prev ?? { version: 1 as const, plantings: [], updatedAt: Date.now() };
      return stageSuggestedPlanHistory(prev, {
        ...base,
        version: 1,
        ...authoredMetadata,
        plantings: [...base.plantings, ...autoResult.plantings],
        updatedAt: Date.now(),
      });
    });
    // Clear immediately (not just close the modal) — a second click landing
    // before React re-renders would otherwise still see a non-null
    // autoResult and append the same suggestions twice.
    setAutoResult(null);
    setAutoPhase('idle');
  }

  // Site picker — only matters once there's real ambiguity (2+ saved cloud
  // designs); with 0 or 1, behaviour is unchanged (straight to the device's
  // local design, same as before this feature existed).
  const [myDesignsList, setMyDesignsList] = useState<Design[] | null>(null);
  const proposalCloudDesignOwner = useRef<string | null>(null);
  const [chosenDesignId, setChosenDesignId] = useState<string | null>(null);
  // Which map a saved crop mix belongs to: the Design Studio site, or the chosen facilitator design.
  const mixSiteKey = canvasSite ?? (chosenDesignId ? `design:${chosenDesignId}` : null);
  // Reopened on demand (e.g. "switch site") so the picker acts as a proper
  // crop-planning landing page you can always get back to, not just a
  // one-time gate on first load.
  const [switchingSite, setSwitchingSite] = useState(false);
  useEffect(() => {
    if (switchParam === '1') setSwitchingSite(true);
  }, [switchParam]);
  // Design Studio sites on this device whose canvas holds plantable beds — the
  // picker lists these alongside the cloud designs, because a farm designed
  // purely in the Studio otherwise never appears there at all (it was reachable
  // only through the Studio's own "plan crops" deep link).
  const [studioChoices, setStudioChoices] = useState<StudioPlanChoice[]>([]);
  // When beds come from the Design Studio (?canvasSite) the facilitator/Firestore
  // picker is bypassed entirely — there's exactly one source of beds. A single
  // cloud design still skips the picker as before — unless Studio sites exist
  // too, at which point there is real ambiguity, or the ONLY designs are Studio
  // ones, which a bare URL could otherwise never reach.
  const needsSitePicker = !canvasSite && !!myDesignsList && (switchingSite || (chosenDesignId === null
    && (myDesignsList.length + studioChoices.length > 1 || (myDesignsList.length === 0 && studioChoices.length > 0))));

  // ── the picker's cards ────────────────────────────────────────────────────
  //
  // Both sources already hold their geometry in memory — a cloud row carries its
  // items in the row itself, and a Studio canvas has to be read from localStorage
  // to be counted at all — so drawing each site costs one more pass over data
  // already in hand, and no network. A design whose geometry will not parse is
  // still listed, just without its picture: losing a site from the picker is far
  // worse than a card with no plate on it.
  const cloudCards = useMemo(() => (myDesignsList ?? []).map((d) => {
    let plan: MiniPlan | null = null;
    let beds: PlanBed[] = [];
    try {
      const st = designStateFromCloudRow(d);
      plan = miniPlanFromFacilitator(st);
      beds = computeDesignBeds(st);
    } catch { /* unreadable row data — the card still identifies it */ }
    const t = d as { updated_at?: { toMillis?: () => number }; created_at?: { toMillis?: () => number } };
    const ms = t.updated_at?.toMillis?.() ?? t.created_at?.toMillis?.() ?? null;
    return {
      id: d.id,
      title: (d.title || '').trim() || 'Untitled design',
      plan,
      bedCount: beds.length,
      areaM2: beds.reduce((sum, b) => sum + b.areaM2, 0),
      savedLabel: ms
        ? `saved ${new Date(ms).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}`
        : null,
    };
  }), [myDesignsList]);

  const studioCards = useMemo(() => studioChoices.map((c) => {
    let plan: MiniPlan | null = null;
    let beds: PlanBed[] = [];
    try {
      const st = loadCanvasState(c.siteId);
      plan = miniPlanFromCanvas(st);
      beds = bedsFromDesignCanvas(st);
    } catch { /* as above — the card lists, the plate is what is lost */ }
    return {
      siteId: c.siteId,
      title: c.name,
      plan,
      bedCount: c.bedCount,
      plotCount: c.plotCount,
      areaM2: beds.reduce((sum, b) => sum + b.areaM2, 0),
      // Two saved places really can share a name; their coordinates never do.
      coordLabel: c.siteId.replace(/^site:/, '').split(',').map((n) => Number(n).toFixed(3)).join(', '),
    };
  }), [studioChoices]);

  // A distinguishing tag ONLY where two cards share a title. Tagging every card
  // with its date or its coordinates would bury the one case it exists for.
  const duplicateTitles = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of [...cloudCards.map((c) => c.title), ...studioCards.map((c) => c.title)]) {
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, n]) => n > 1).map(([t]) => t));
  }, [cloudCards, studioCards]);

  const [favouriteCropKeys, setFavouriteCropKeys] = useState<Set<string>>(new Set());
  function toggleFavourite(cropKey: string) {
    setFavouriteCropKeys((prev) => {
      const next = new Set(prev);
      if (next.has(cropKey)) next.delete(cropKey); else next.add(cropKey);
      saveFavouriteCropKeys(next);
      return next;
    });
  }

  // Off by default — sharing a bed between crops (intercropping, or just a
  // manual split) needs a bit of gardening judgement, so it's a one-time
  // opt-in rather than offered unprompted on every crop added (same
  // reasoning as space-hungry vines defaulting to "grow elsewhere").
  const [allowBedSharing, setAllowBedSharing] = useState(false);
  const [showLookingAhead, setShowLookingAhead] = useState(false);
  const monthHeaderScrollRef = useRef<HTMLDivElement>(null);
  const bedRowsScrollRef = useRef<HTMLDivElement>(null);
  const foodChartScrollRef = useRef<HTMLDivElement | null>(null);
  const timelineScrollLeftRef = useRef(0);
  // The month header and the food chart can scroll less far than the bed rows (the chart's phone
  // gutter is 120px narrower; a "check / transplant" chip overhangs the bed rows' right edge). A
  // follower that the browser clamps then fires its own scroll event, which used to drag every
  // other scroller back to the smallest maximum and left the last ~140px of the 24-month axis
  // unreachable at 390px. A scroll event whose position is exactly what this function just set
  // is that echo, not the farmer, so it is ignored.
  const echoedScrollRef = useRef(new WeakMap<HTMLDivElement, number>());
  const syncMonthScroll = useCallback((source: HTMLDivElement) => {
    const left = source.scrollLeft;
    if (echoedScrollRef.current.get(source) === left) { echoedScrollRef.current.delete(source); return; }
    timelineScrollLeftRef.current = left;
    for (const node of [monthHeaderScrollRef.current, bedRowsScrollRef.current, foodChartScrollRef.current]) {
      if (node && node !== source && Math.abs(node.scrollLeft - left) > 0.5) {
        const before = node.scrollLeft;
        node.scrollLeft = left;
        // Only a node that actually moved will fire an event to ignore.
        if (node.scrollLeft !== before) echoedScrollRef.current.set(node, node.scrollLeft);
      }
    }
  }, []);
  const registerFoodChartScroll = useCallback((node: HTMLDivElement | null) => {
    foodChartScrollRef.current = node;
    // Changing chart tabs must keep the month the farmer was looking at.
    if (node) node.scrollLeft = timelineScrollLeftRef.current;
  }, []);
  function toggleAllowBedSharing() {
    setAllowBedSharing((prev) => {
      const next = !prev;
      saveAllowBedSharing(next);
      return next;
    });
  }

  // Farmer edits to the researched default retail/wholesale prices (see
  // lib/crop-prices.ts) — persisted so a correction sticks across sessions.
  const [priceOverrides, setPriceOverrides] = useState<Record<string, CropPrice>>({});
  function updatePriceOverride(cropKey: string, price: CropPrice) {
    setPriceOverrides((prev) => {
      const next = { ...prev };
      // The inputs below build the edit by spreading the researched default, so the book's own
      // research date would ride along into the farmer's number — and the farm-gate card would
      // then date a figure typed today to a market day weeks ago. asFarmerOwnPrice strips it,
      // the same reset the inputs already apply to `confidence`. Applied to the in-memory state
      // too, not just on save, so the current session shows the honest date immediately.
      const own = asFarmerOwnPrice(price);
      if (isUsablePrice(own)) next[cropKey] = own;
      else delete next[cropKey];
      saveCropPriceOverrides(next);
      return next;
    });
  }

  // Cashflow view settings — % of harvestable value actually sold (the rest
  // feeds the household) and % assumed lost to disease/failure/underperformance
  // before it ever becomes harvestable. The loss slider OPENS at the sourced
  // 25% SA-smallholder figure (see DEFAULT_CASHFLOW_SETTINGS in lib/crop-plan.ts
  // for the citations) but stays behind confirmed:false — the farmer still
  // reviews both sliders before any Rand figure is shown.
  const [cashflowSettings, setCashflowSettings] = useState<CashflowSettings>({ ...DEFAULT_CASHFLOW_SETTINGS });
  function updateCashflowSettings(next: CashflowSettings) {
    setCashflowSettings(next);
    saveCashflowSettings(next);
  }

  // Estimated-harvest box view — defaults to per-crop since that's the more
  // commonly wanted read ("how much tomato will I get"), with per-bed as the
  // other view of the exact same underlying total (see yieldByCrop's doc comment).
  const [harvestBoxView, setHarvestBoxView] = useState<'crop' | 'bed'>('crop');

  useEffect(() => {
    setDesign(loadFacilitatorState());
    const owner = activeAccountUid(), sample = isSampleMode(), loaded = loadCropPlanWithWriteAdmission();
    const storedPlan = loaded.book;
    const base = { owner, sample, token: loaded.token, planKey: JSON.stringify(storedPlan), admission: loaded.admission };
    planWriteBase.current = base;
    setPlan(storedPlan);
    if (!plannerActorIsCurrent(owner, sample) || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)) setPlanSaveConflict(true);
    setCurrentMonth(new Date().getMonth() + 1);
    setCurrentYear(new Date().getFullYear());
    setFavouriteCropKeys(loadFavouriteCropKeys());
    setAllowBedSharing(loadAllowBedSharing());
    setPriceOverrides(loadCropPriceOverrides());
    setCashflowSettings(loadCashflowSettings());
    setMounted(true);
    myDesigns().then(rows => {
      if (plannerActorIsCurrent(owner, sample)) proposalCloudDesignOwner.current = owner;
      setMyDesignsList(rows);
    }).catch(() => setMyDesignsList([]));
    try {
      setStudioChoices(studioPlanChoices(loadPlaces(), loadCanvasState));
    } catch { /* corrupt cache — the cloud rows still render */ }
  }, []);

  // Live bed feed from the Design Studio canvas when arriving via ?canvasSite —
  // loads on mount and re-reads on every canvas change (mirrors how the planner
  // reloads facilitator state), so placing another bed in the Studio (another
  // tab) refreshes the bed list here without a reload.
  useEffect(() => {
    setTreeSaveFailed(false);
    setAnimalSaveFailed(false);
    if (!canvasSite) { setBananaCircles(0); setCanvasTrees([]); setUnidentifiedPlants([]); setTreeSeasons({}); setCanvasAnimals([]); setAnimalChoices({}); setAnimalSeasons({}); return; }
    setAnimalChoices(loadEnterpriseChoices(canvasSite));
    setTreeSeasons(loadTreeSeasonChoices(canvasSite));
    setAnimalSeasons(loadAnimalSeasonChoices(canvasSite));
    const refresh = () => {
      const state = loadCanvasState(canvasSite);
      setCanvasBeds(bedsFromDesignCanvas(state));
      setCanvasTrees(placedTreeGroups(state?.items ?? []));
      setBananaCircles(bananaCirclesIn(state?.items ?? []));
      setUnidentifiedPlants(unidentifiedPlantGroups(state?.items ?? []));
      setCanvasAnimals(placedAnimalGroups(state?.items ?? []));
    };
    refresh();
    window.addEventListener(DESIGN_CANVAS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(DESIGN_CANVAS_CHANGED_EVENT, refresh);
  }, [canvasSite]);

  function chooseSite(id: string) {
    setChosenDesignId(id);
    setSwitchingSite(false);
    // A cloud choice replaced the in-memory design. Returning to local must restore its
    // map too, or local quantities are printed against the previous cloud farm's beds.
    if (id === 'local') { setDesign(loadFacilitatorState()); return; }
    const row = myDesignsList?.find((d) => d.id === id);
    if (row) setDesign(designStateFromCloudRow(row));
  }

  // Debounced persistence — saves ~400ms after the last edit.
  //
  // THIS IS AN AUTOSAVE, so there is no button and no confirmation — which is precisely why a
  // failure has to announce itself. A farmer whose phone is full otherwise keeps planning into
  // nothing and only finds out after a reload, by which point the session cannot be recovered.
  const [planSaveFailed, setPlanSaveFailed] = useState(false);
  const [planSaveConflict, setPlanSaveConflict] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function plannerActorIsCurrent(owner: string | null, sample: boolean): boolean {
    if (activeAccountUid() !== owner || isSampleMode() !== sample) return false;
    // Mounted storage ownership can lag Firebase during an account transition.
    // Every writer must reject that gap, including already queued autosaves.
    try { return sample || !isBackendConfigured() || (getFirebase()?.auth.currentUser?.uid ?? null) === owner; }
    catch { return false; }
  }
  useEffect(() => {
    if (!plan || planSaveConflict) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const base = planWriteBase.current;
    if (!base || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)) { setPlanSaveConflict(true); return; }
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      if (!base || planWriteBase.current !== base || !plannerActorIsCurrent(base.owner, base.sample)) return;
      // Local edits cannot re-authorise a stale book: compare the loaded/saved
      // base, not whatever happens to be stored when a later timer is queued.
      if (!cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
        || !cropPlanWriteCandidateIsLossless(plan) || base.token === null || cropPlanWriteToken() !== base.token) {
        setPlanSaveConflict(true);
        return;
      }
      if (planWriteBase.current !== base || !plannerActorIsCurrent(base.owner, base.sample)) return;
      const receipt = saveCropPlanWithReceipt(plan);
      setPlanSaveFailed(!receipt.saved);
      if (receipt.saved) rememberStoredPlan(plan, receipt.token);
    }, 400);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [plan, planSaveConflict]);

  const [planStorageRevision, setPlanStorageRevision] = useState(0);
  const handledPlanStorageRevision = useRef(0);
  function refreshAdmittedStoredPlan() {
    const base = planWriteBase.current;
    if (!plan || !base) return;
    // Switching tabs and unrelated storage events also trigger this check.
    // Leave the pending edit with its original timer only while that same
    // account, editing lease and saved book still authorise the write.
    if (saveTimer.current && JSON.stringify(plan) !== base.planKey
      && plannerActorIsCurrent(base.owner, base.sample)
      && cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
      && base.token !== null && cropPlanWriteToken() === base.token
      && planWriteBase.current === base) return;
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    // A newly acquired lease can refresh a clean view. It cannot turn edits
    // based on an older or unreadable book into authorised current records.
    if (!plannerActorIsCurrent(base.owner, base.sample) || !cropPlanWriteCandidateIsLossless(plan)
      || JSON.stringify(plan) !== base.planKey) { setPlanSaveConflict(true); return; }
    const loaded = loadCropPlanWithWriteAdmission(), fresh = loaded.book, key = JSON.stringify(fresh);
    if (loaded.token === null || loaded.admission.status !== 'ready'
      || !cropPlanWriteAdmissionMatches(loaded.admission, key, loaded.token)
      || !plannerActorIsCurrent(base.owner, base.sample) || planWriteBase.current !== base
      || cropPlanWriteToken() !== loaded.token) { setPlanSaveConflict(true); return; }
    if (base.token !== loaded.token || base.planKey !== key
      || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)) {
      if (base.planKey !== key) {
        // These transient actions were reviewed against different occupancy.
        // A clean saved-view refresh does not carry their old write intent.
        suggestionScopeRef.current = null;
        setAutoPhase('idle'); setAutoResult(null); setIdealMeta(null); setAutoGenerating(false);
        setPickerBedId(null); setPickerCrop(null); setActivePlanting(null);
        setPlanHistory([]);
        planHistoryContext.current = new WeakMap();
        suggestedPlanHistory.current = new WeakMap();
      }
      planWriteBase.current = { owner: base.owner, sample: base.sample, token: loaded.token, planKey: key, admission: loaded.admission };
      if (JSON.stringify(plan) !== key) setPlan(fresh);
    }
    setPlanSaveConflict(false);
    setPlanSaveFailed(false);
  }
  useEffect(() => {
    const changed = () => {
      // A revoked lease must cancel the old callback synchronously, even
      // if another tab releases its lock before React gets to render.
      const base = planWriteBase.current;
      if (saveTimer.current && (!base || !plannerActorIsCurrent(base.owner, base.sample)
        || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
        || base.token === null || cropPlanWriteToken() !== base.token)) {
        clearTimeout(saveTimer.current);
        saveTimer.current = null;
      }
      setPlanStorageRevision(value => value + 1);
    };
    const events = [CROP_PLAN_CHANGED_EVENT, CROP_PLAN_STORAGE_EVENT, 'storage', 'focus'];
    events.forEach(event => window.addEventListener(event, changed));
    return () => events.forEach(event => window.removeEventListener(event, changed));
  }, []);
  useEffect(() => {
    if (handledPlanStorageRevision.current === planStorageRevision) return;
    if (!plan || !planWriteBase.current) return;
    handledPlanStorageRevision.current = planStorageRevision;
    // A writer emits before returning its receipt. Wait for the committed
    // React plan/base, including pending local edits, before classifying it.
    refreshAdmittedStoredPlan();
  }, [planStorageRevision, plan]);

  const designBeds = useMemo(() => computeDesignBeds(design ?? null), [design]);
  const beds = canvasSite
    ? canvasBeds
    : (designBeds.length > 0 ? designBeds : (useVirtual ? [VIRTUAL_BED] : []));

  // ?canvasSite carries the real lat/lon in its "site:<lat>,<lon>" form (5 dp) —
  // parse it so the Simple-Path plan uses the correct rainfall pattern rather
  // than whatever facilitator design happens to be cached on the device.
  const canvasLatLon = useMemo(() => {
    if (!canvasSite) return null;
    const m = /^site:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(canvasSite);
    if (!m) return null;
    const lat = parseFloat(m[1]);
    const lon = parseFloat(m[2]);
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
  }, [canvasSite]);



  // Per-site climate (Task: climatically correct plans for ANY SA site). When the
  // site has coordinates, the pattern comes from the site's OWN monthly climate —
  // the same NASA POWER/Open-Meteo → Köppen path the Atlas and site reports use —
  // via the shared imbewu_loc_v6 localStorage cache (offline-safe) with a network
  // fetch behind it. nearestRainfall() above remains the explicit, labelled
  // fallback: it put the demo farm's frost-free Mkuze-valley coordinates on
  // Durban's mild-frost profile from 255 km away, which is exactly the mistake
  // this path exists to stop.
  const siteLat = invalidCanvasSite ? undefined : canvasLatLon?.lat ?? design?.bgSite?.lat;
  const siteLon = invalidCanvasSite ? undefined : canvasLatLon?.lon ?? design?.bgSite?.lon;
  const hasSiteCoords = typeof siteLat === 'number' && typeof siteLon === 'number';
  const surveySiteId = hasSiteCoords ? canonicalCoordinateSiteId(`site:${siteLat!.toFixed(5)},${siteLon!.toFixed(5)}`) : null;
  const [countryPlaces, setCountryPlaces] = useState<SavedPlace[]>([]);
  const [countrySaveNotice, setCountrySaveNotice] = useState<CountrySaveNotice | null>(null);
  const receiveCountrySaveNotice = useCallback((notice: CountrySaveNotice) => {
    setCountrySaveNotice(previous => notice.phase === 'local' || previous?.attempt === notice.attempt ? notice : previous);
  }, []);
  const refreshCountryPlaces = useCallback(() => setCountryPlaces(loadPlaces()), []);
  useEffect(() => {
    refreshCountryPlaces();
    window.addEventListener('permamap-places-changed', refreshCountryPlaces);
    window.addEventListener('storage', refreshCountryPlaces);
    return () => {
      window.removeEventListener('permamap-places-changed', refreshCountryPlaces);
      window.removeEventListener('storage', refreshCountryPlaces);
    };
  }, [refreshCountryPlaces]);
  const planningWorkspaceId = surveySiteId || invalidCanvasSite ? null
    : design ? workspacePlanningIdForDesign(design, chosenDesignId) : useVirtual ? 'virtual-bed' : null;
  const growerScope = normaliseGrowerPlanningScope(surveySiteId
    ? { kind: 'mapped-site', siteId: surveySiteId }
    : planningWorkspaceId ? { kind: 'unmapped-workspace', workspaceId: planningWorkspaceId } : null);
  const growerScopeKey = growerPlanningScopeKey(growerScope);
  const growerOwner = activeAccountUid();
  const growerSample = isSampleMode();
  const productionSiteId = canvasSite ?? (chosenDesignId && chosenDesignId !== 'local' ? `design:${chosenDesignId}`
    : surveySiteId ?? (design ? 'design:local' : useVirtual ? 'virtual-bed' : null));
  const growerBookContext = useRef({ siteId: productionSiteId, owner: growerOwner, sample: growerSample, scopeKey: growerScopeKey });
  growerBookContext.current = { siteId: productionSiteId, owner: growerOwner, sample: growerSample, scopeKey: growerScopeKey };
  const planningSupport = resolvePlanningSupport({ places: countryPlaces, siteId: surveySiteId,
    workspaceId: planningWorkspaceId, workspaceReferences: plan?.workspaceReferences });
  const siteCountry = planningSupport.siteCountry;
  const [provisionalClimateRevision, setProvisionalClimateRevision] = useState(0);
  const growerConditions = provisionalSiteConditions(planningSupport);
  const growerWorkflow = useGrowerWorkflow({ scope: growerScope, resourceSiteId: productionSiteId, book: plan,
    provisionalSiteConditions: growerConditions,
    readCurrentProvisionalSiteConditions: () => provisionalSiteConditions(currentPlanningSupport(surveySiteId, planningWorkspaceId)),
    selection: canvasSite ? { kind: 'studio-canvas', sourceId: canvasSite }
      : design ? chosenDesignId && chosenDesignId !== 'local' ? { kind: 'facilitator-cloud', sourceId: chosenDesignId }
        : { kind: 'facilitator-local', sourceId: 'local' } : null,
    actorIsCurrent: growerActorIsCurrent, readCurrentBook: readCurrentGrowerBook,
    commitAcceptance: commitGrowerAcceptance, commitNurseryReferences: commitNurseryBatchReferences, createPlantingId: () => genId('grower') });
  const [reviewedAvailability, setReviewedAvailability] = useState<ReviewedBedAvailability | null>(null);
  const selectedGrowerSource = growerWorkflow.source && growerWorkflow.source.resourceSiteId === productionSiteId
    && growerPlanningScopeKey(growerWorkflow.source.scope) === growerScopeKey
    && (canvasSite ? growerWorkflow.source.kind === 'studio-canvas' && growerWorkflow.source.sourceId === canvasSite
      : chosenDesignId && chosenDesignId !== 'local' ? growerWorkflow.source.kind === 'facilitator-cloud' && growerWorkflow.source.sourceId === chosenDesignId
        : growerWorkflow.source.kind === 'facilitator-local') ? growerWorkflow.source : null;
  const growerWriteScope = useRef({ key: growerScopeKey, owner: growerOwner, sample: growerSample });
  growerWriteScope.current = { key: growerScopeKey, owner: growerOwner, sample: growerSample };
  function saveGrowerProfiles(value: GrowerPlanningProfile[], request?: GrowerProfileChangeRequest,
    writeIsCurrent?: () => boolean, onWritten?: (token: string) => void): boolean {
    if (writeIsCurrent && !writeIsCurrent()) return false;
    const live = growerWriteScope.current;
    if (!plan || !growerActorIsCurrent() || planSaveConflict || !growerScopeKey || live.key !== growerScopeKey || live.owner !== growerOwner
      || activeAccountUid() !== growerOwner || live.sample !== growerSample || isSampleMode() !== growerSample) return false;
    const base = planWriteBase.current;
    if (!base || base.owner !== growerOwner || base.sample !== growerSample || base.planKey !== JSON.stringify(plan)) return false;
    if (!cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
      || !cropPlanWriteCandidateIsLossless({ ...plan, growerPlanningProfiles: value })) { setPlanSaveConflict(true); return false; }
    const nextProfiles = normaliseGrowerPlanningProfiles(value);
    if (nextProfiles.length !== value.length) return false;
    const expected = normaliseGrowerPlanningProfiles(plan.growerPlanningProfiles);
    const own = (rows: readonly GrowerPlanningProfile[]) => rows.filter(row => growerPlanningScopeKey(row.scope) === growerScopeKey);
    const other = (rows: readonly GrowerPlanningProfile[]) => rows.filter(row => growerPlanningScopeKey(row.scope) !== growerScopeKey);
    if (JSON.stringify(other(nextProfiles)) !== JSON.stringify(other(expected))) return false;
    const expectedStore = cropPlanWriteToken();
    if (expectedStore === null) return false;
    const loaded = loadCropPlanWithWriteAdmission(), fresh = loaded.book;
    if (loaded.token !== expectedStore || !cropPlanWriteAdmissionMatches(loaded.admission, JSON.stringify(fresh), loaded.token)) {
      setPlanSaveConflict(true); return false;
    }
    // Preserve unrelated changes from another tab, but never overwrite newer
    // assumptions for this scope or an edit still awaiting this page's autosave.
    if (JSON.stringify(own(fresh.growerPlanningProfiles ?? [])) !== JSON.stringify(own(expected))) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setPlanSaveConflict(true);
      return false;
    }
    if (loaded.admission.status === 'ready' && loaded.admission.source === 'present' && fresh.updatedAt < plan.updatedAt) return false;
    const next = { ...fresh, growerPlanningProfiles: [...other(fresh.growerPlanningProfiles ?? []), ...own(nextProfiles)], updatedAt: Date.now() };
    // The mounted owner may still be the old account after Firebase has moved.
    // Recheck the same actor and loaded base immediately before the writer.
    if (!cropPlanWriteCandidateIsLossless(next) || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
      || !growerActorIsCurrent() || planWriteBase.current !== base || cropPlanWriteToken() !== expectedStore) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setPlanSaveConflict(true);
      return false;
    }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const profileChange = request ? createGrowerProfileChangePermit(loaded.admission, fresh, next, request) : undefined;
    if (request && !profileChange) { setPlanSaveConflict(true); return false; }
    const receipt = saveCropPlanWithReceipt(next, { ...(profileChange ? { growerProfileChange: profileChange } : {}),
      ...(writeIsCurrent ? { writeIsCurrent: () => writeIsCurrent() && growerActorIsCurrent()
        && planWriteBase.current === base && writeIsCurrent() } : {}) });
    if (receipt.saved) onWritten?.(receipt.token);
    // Guarded adoption owns its admitted readback and state installation. An
    // own write event can already have changed actor or source at this point.
    if (writeIsCurrent) return receipt.saved;
    setPlanSaveFailed(!receipt.saved);
    if (receipt.saved) { rememberStoredPlan(next, receipt.token); setPlan(next); }
    return receipt.saved;
  }
  function saveProvisionalProfile(profile: GrowerPlanningProfile, isCurrent: () => boolean): ProvisionalProfileSaveResult {
    let written = false;
    let writtenToken: string | null = null;
    try {
      if (!plan || !isCurrent() || !growerActorIsCurrent() || !profile.provisionalOrigin
        || growerPlanningScopeKey(profile.scope) !== growerScopeKey) return { status: 'held' };
      const admitted = loadCropPlanWithWriteAdmission();
      // Admission must be lossless before considering every raw profile ID;
      // damaged/foreign rows cannot disappear through display normalization.
      if (admitted.admission.status !== 'ready' || !cropPlanWriteAdmissionMatches(admitted.admission, JSON.stringify(admitted.book), admitted.token)
        || (admitted.book.growerPlanningProfiles ?? []).some(row => row.profileId === profile.profileId)
        || (plan.growerPlanningProfiles ?? []).some(row => row.profileId === profile.profileId)) return { status: 'held' };
      const base = planWriteBase.current;
      if (!saveGrowerProfiles([...(plan.growerPlanningProfiles ?? []), profile],
        { kind: 'edit', profileId: profile.profileId, expectedProfile: null }, isCurrent,
        token => { written = true; writtenToken = token; })) return { status: 'held' };
      written = true;
      const confirmed = loadCropPlanWithWriteAdmission();
      const rows = (confirmed.book.growerPlanningProfiles ?? []).filter(row => row.profileId === profile.profileId);
      if (!isCurrent() || !growerActorIsCurrent() || !base || planWriteBase.current !== base
        || confirmed.token !== writtenToken || cropPlanWriteToken() !== confirmed.token
        || !cropPlanWriteAdmissionMatches(confirmed.admission, JSON.stringify(confirmed.book), confirmed.token)
        || rows.length !== 1 || JSON.stringify(rows[0]) !== JSON.stringify(profile)
        || !isCurrent() || !growerActorIsCurrent() || planWriteBase.current !== base) {
        setPlanSaveConflict(true); return { status: 'superseded' };
      }
      planWriteBase.current = { owner: base.owner, sample: base.sample, token: confirmed.token,
        planKey: JSON.stringify(confirmed.book), admission: confirmed.admission };
      setPlanSaveFailed(false);
      setPlan(confirmed.book);
      return { status: 'confirmed', profileId: profile.profileId };
    } catch {
      if (written) { setPlanSaveConflict(true); return { status: 'superseded' }; }
      return { status: 'held' };
    }
  }

  const allowCataloguePlanning = planningSupport.allowCataloguePlanning;
  const planningGeometryKey = JSON.stringify([canvasSite, chosenDesignId, beds]);
  const planningScopeKey = JSON.stringify([planningGeometryKey, planningSupport.fingerprint]);
  const workspaceReference = resolveWorkspacePlanningReference(plan?.workspaceReferences, planningWorkspaceId);
  useEffect(() => {
    if (!hasSiteCoords && !design && resolveWorkspacePlanningReference(plan?.workspaceReferences, 'virtual-bed')) setUseVirtual(true);
  }, [hasSiteCoords, design, plan?.workspaceReferences]);
  function saveWorkspaceReference(reference: WorkspacePlanningReference | null): boolean {
    if (!plan || surveySiteId || !planningWorkspaceId) return false;
    const base = planWriteBase.current;
    if (!base || !plannerActorIsCurrent(base.owner, base.sample) || base.planKey !== JSON.stringify(plan)) return false;
    if (!cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token) || base.token === null || cropPlanWriteToken() !== base.token) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      setPlanSaveConflict(true);
      return false;
    }
    // A reference acknowledgement is not permission to overwrite a newer plan
    // received from another tab while this form was open.
    const loaded = loadCropPlanWithWriteAdmission(), fresh = loaded.book;
    if (loaded.token !== base.token || !cropPlanWriteAdmissionMatches(loaded.admission, JSON.stringify(fresh), loaded.token)) { setPlanSaveConflict(true); return false; }
    if (loaded.admission.status === 'ready' && loaded.admission.source === 'present' && fresh.updatedAt > plan.updatedAt) return false;
    if (reference && !cropPlanWriteCandidateIsLossless({ ...plan, workspaceReferences: [reference] })) { setPlanSaveConflict(true); return false; }
    const workspaceReferences = reference
      ? replaceWorkspacePlanningReference(plan.workspaceReferences, reference)
      : sanitiseWorkspacePlanningReferences(plan.workspaceReferences).filter(row => row.workspaceId !== planningWorkspaceId);
    const next = { ...plan, workspaceReferences, updatedAt: Date.now() };
    if (!cropPlanWriteCandidateIsLossless(next) || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
      || planWriteBase.current !== base || cropPlanWriteToken() !== base.token || !plannerActorIsCurrent(base.owner, base.sample)) { setPlanSaveConflict(true); return false; }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const receipt = saveCropPlanWithReceipt(next);
    setPlanSaveFailed(!receipt.saved);
    if (receipt.saved) { rememberStoredPlan(next, receipt.token); setPlan(next); }
    return receipt.saved;
  }
  const planningScopeRef = useRef({ key: planningScopeKey, allowed: allowCataloguePlanning });
  planningScopeRef.current = { key: planningScopeKey, allowed: allowCataloguePlanning };
  const suggestionScopeRef = useRef<string | null>(null);
  // A queued callback or a second tab can outlive the country shown when it opened.
  // Re-read the existing site store at mutation time as well as checking this render.
  function currentPlanningScopeAllowed() {
    if (!planningScopeRef.current.allowed || planningScopeRef.current.key !== planningScopeKey) return false;
    const fresh = currentPlanningSupport(surveySiteId, planningWorkspaceId);
    return fresh.allowCataloguePlanning
      && JSON.stringify([planningGeometryKey, fresh.fingerprint]) === planningScopeKey;
  }
  useEffect(() => {
    setAutoPhase('idle'); setAutoResult(null); setIdealMeta(null); setAutoGenerating(false);
    setPickerBedId(null); setPickerCrop(null); setActivePlanting(null);
    suggestionScopeRef.current = null;
  }, [planningScopeKey]);
  const region = allowCataloguePlanning
    ? canvasLatLon ? nearestRainfall(canvasLatLon.lat, canvasLatLon.lon)
      : design?.bgSite ? nearestRainfall(design.bgSite.lat, design.bgSite.lon) : null
    : null;
  const [surveySnapshot, setSurveySnapshot] = useState<{ siteId: string; survey: SiteSurvey | null } | null>(null);
  const siteSurvey = surveySnapshot?.siteId === surveySiteId ? surveySnapshot?.survey ?? null : null;
  const [siteSurveyOpen, setSiteSurveyOpen] = useState(false);
  useEffect(() => {
    setSiteSurveyOpen(false);
    if (!surveySiteId) { setSurveySnapshot(null); return; }
    const refresh = () => setSurveySnapshot({ siteId: surveySiteId, survey: loadSurvey(surveySiteId) });
    refresh();
    window.addEventListener('imbewu-surveys-changed', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('imbewu-surveys-changed', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [surveySiteId]);
  const climateSiteKey = hasSiteCoords ? `${siteLat},${siteLon}` : null;
  const [climateSnapshot, setClimateSnapshot] = useState<{ siteKey: string; climate: SiteClimate | null; missing: SiteClimateMissingReason | null } | null>(null);
  const climateAnswered = allowCataloguePlanning && climateSnapshot?.siteKey === climateSiteKey;
  const siteClimate = climateAnswered ? climateSnapshot?.climate ?? null : null;
  // Why a mapped site has no reading of its own: still loading, refused until sign-in, or
  // not available now. The fallback's wording follows this instead of guessing (CP-096).
  const climateMissing: SiteClimateMissingReason | 'loading' = climateAnswered ? climateSnapshot?.missing ?? 'unavailable' : 'loading';
  useEffect(() => {
    if (!allowCataloguePlanning || !climateSiteKey) { setClimateSnapshot(null); return; }
    if (getSampleWorkspace() === 'rivier-uitsig' || isFictionalSampleLocation(siteLat!, siteLon!)) {
      setClimateSnapshot({ siteKey: climateSiteKey, climate: null, missing: 'unavailable' });
      return;
    }
    let cancelled = false;
    // The render guard also blocks the old site's climate before this effect runs.
    setClimateSnapshot(null);
    let missing: SiteClimateMissingReason | null = null;
    resolveSiteClimate(siteLat!, siteLon!, (reason) => { missing = reason; }).then((sc) => {
      if (!cancelled) setClimateSnapshot({ siteKey: climateSiteKey, climate: sc, missing: sc ? null : missing ?? 'unavailable' });
    });
    return () => { cancelled = true; };
  }, [allowCataloguePlanning, climateSiteKey, siteLat, siteLon]);

  // ?canvasSite&auto=1 → open the auto-suggest questionnaire once, as soon as at
  // least one bed has loaded. Ref-guarded so a bed refresh (canvas-change event)
  // can't reopen it after the farmer has moved on.
  const autoParamHandled = useRef(false);
  useEffect(() => {
    if (autoParamHandled.current) return;
    if (!mounted || !allowCataloguePlanning || autoParam !== '1' || beds.length < 1) return;
    autoParamHandled.current = true;
    openAutoSuggest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, autoParam, beds.length, allowCataloguePlanning]);
  // The reference region's `pattern` is RAIN timing, not a frost regime, so it must not be
  // used as the sowing column: a Karoo fallback used to get the frost-free column. The
  // calendar leans cold unless the region is flagged mild (water-calc referenceSowingCalendar).
  // Shown to the farmer for transparency but not turned into a rainfall quiz.
  const mapPattern: RainPattern = referenceSowingCalendar(region);
  // Climate is a site fact, not a questionnaire. Rory's field test made the
  // problem plain: many farmers do not know which rainfall label describes
  // them, while the app already has the mapped location needed to decide it.
  // A plan made without a mapped site uses the visible summer-rain fallback;
  // it never invites the farmer to make an uninformed climate guess.
  //
  // Resolution order: the site's own satellite-derived climate wins; the
  // 7-point nearest-reference table is the labelled fallback (no coords, API
  // down, offline with nothing cached); no site at all assumes summer rain.
  // `climateSource` travels with the pattern so every surface that prints the
  // climate can say WHICH of the three it is printing.
  // Precedence (lib/site-climate.ts sowingCalendarInUse): the calendar the grower CHOSE, else
  // the site climate moved by their frost answer, else the reference fallback. A grower knows
  // whether frost reaches their beds; the grid cell does not (2026-11-10 accuracy audit:
  // Mbombela, Tzaneen, Worcester). `calendarBasis` says which one decided; `climateSource`
  // below still says where the AUTOMATIC calendar came from. Choosing is an optional
  // override in Auto-suggest, never a question the grower must answer.
  const calendarScopeId = surveySiteId ?? planningWorkspaceId ?? null;
  const chosenCalendar = sowingCalendarChoiceFor(plan, calendarScopeId);
  // The sample farm's calendar is declared in its sample data and never read from a live call
  // (Rory, 10 November 2026). Outside sample mode, and for any other site, this is null.
  const sampleCalendar = sampleSowingCalendarFor(calendarScopeId);
  const calendarInUse = sowingCalendarInUse({ chosen: chosenCalendar, sample: sampleCalendar, site: siteClimate, observedFrost: siteSurvey?.productionConditions?.frost, reference: mapPattern });
  const pattern: RainPattern = calendarInUse.pattern;
  const calendarBasis: CalendarBasis = calendarInUse.basis === 'reference' ? 'site-climate' : calendarInUse.basis;
  // Rain season for the label: the site's own, else the reference region's rain timing (which
  // IS a rain season), else unknown with no site.
  const calendarRainSeason = siteClimate?.rainSeason ?? region?.pattern ?? undefined;
  const climateSource: 'site' | 'reference' | 'none' = siteClimate ? 'site' : (region ? 'reference' : 'none');
  const patternMeta = PATTERN_META[pattern];
  const calendarLabel = sowingCalendarLabel(pattern, calendarRainSeason);
  // Which of the eight growing zones this site's own climate points to — for the picker's
  // variety guidance only. Empty without a site climate: a reference city is not the site.
  const growingZones = useMemo<GrowingZoneId[]>(
    () => (siteClimate && hasSiteCoords ? growingZonesForClimate(siteClimate.monthlyTempC, siteClimate.monthlyRainMm, siteLat!) : []),
    [siteClimate, hasSiteCoords, siteLat],
  );
  const designTitle = design?.title || design?.bgSite?.name || 'Garden design';

  // Plantings whose bed no longer exists in the current design (a bed was
  // deleted/replaced since they were added) are dropped from every computed
  // view — they'd otherwise surface as a confusing "Unknown bed" in tasks/
  // yield/BOQ/report while already being invisible on the bed grid itself
  // (each BedRow only ever shows plantings matching its OWN bed.id). The
  // underlying plan.plantings array is left untouched, only this derived
  // read is filtered, so nothing is actually deleted.
  const currentBedIds = new Set([...beds.map(b => b.id), ...(selectedGrowerSource ? [
    ...selectedGrowerSource.beds.map(b => b.id), ...selectedGrowerSource.heldBeds.map(b => b.bedId),
  ] : [])]);
  const plantings = useMemo(() => {
    return (plan?.plantings ?? []).filter(p => beds.some(b => b.id === p.bedId) || hasGrowerCycleMarker(p)
      && !(selectedGrowerSource && isProvenForeignGrowerCycle(p, growerScope, currentBedIds)));
  }, [plan, beds, selectedGrowerSource, growerScopeKey]);
  // Marker evidence must reach totals and print even when its old bed is gone.
  // Only the shared intact foreign/disjoint proof can exclude another source.
  const legacyPlantings = useMemo(() => plantings.filter(p => !hasGrowerCycleMarker(p)), [plantings]);
  const markedPlantings = useMemo(() => plantings.filter(hasGrowerCycleMarker), [plantings]);
  // Sowings the site's calendar no longer offers. legacyPlantings is the right set: already
  // limited to this page's beds, and without the grower-cycle rows whose basis is the
  // grower's own estimates rather than the catalogue months. Nothing here moves a sowing.
  // A mapped site whose own climate has not loaded is on a fallback guess, and a guess does
  // not get to call a saved sowing out of season (calendarCanJudgeSavedSowings).
  const canJudgeSavedSowings = calendarCanJudgeSavedSowings(calendarInUse.basis, hasSiteCoords);
  const outOfCalendar = useMemo(
    () => allowCataloguePlanning && canJudgeSavedSowings ? sowingsOutsideCalendar(legacyPlantings.filter((planting) => beds.some((bed) => bed.id === planting.bedId)), pattern, { year: currentYear, month: currentMonth }) : [],
    [allowCataloguePlanning, canJudgeSavedSowings, legacyPlantings, beds, pattern, currentYear, currentMonth],
  );
  const outOfCalendarScope = calendarScopeId ?? 'no-site';
  const outOfCalendarKey = outOfCalendarSignature(outOfCalendar, pattern);
  // Which lists this grower hid, kept per ACCOUNT: the record names a farm and its crops, so on
  // a shared phone it must not pass from one account to the next (the bare key did exactly
  // that). Read after mount only: the page is server-rendered and localStorage does not exist
  // there. A record read for one account is never applied to another.
  const hiddenNoticeStorageKey = activeAccountLocalStorageKey(SOWING_CALENDAR_NOTICE_HIDDEN_KEY);
  const [hiddenCalendarNotice, setHiddenCalendarNotice] = useState<{ storageKey: string; byScope: Record<string, string> }>({ storageKey: '', byScope: {} });
  useEffect(() => {
    let byScope: Record<string, string> = {};
    try { byScope = parseHiddenCalendarNotices(localStorage.getItem(hiddenNoticeStorageKey)); } catch { /* private window or blocked storage: the notice simply shows */ }
    setHiddenCalendarNotice({ storageKey: hiddenNoticeStorageKey, byScope });
  }, [hiddenNoticeStorageKey]);
  const hiddenForThisAccount = hiddenCalendarNotice.storageKey === hiddenNoticeStorageKey ? hiddenCalendarNotice.byScope : {};
  function hideCalendarNotice() {
    // This handler carries the site and the list of the render that drew it. Kept past a change
    // of account, sample mode or site, it must write nothing: working out the new account's key
    // here would only choose where to put the OLD render's farm. Ask the page's own admission
    // first, and write only under the key this render was drawn for (hiddenCalendarNoticeWrite).
    const currentStorageKey = activeAccountLocalStorageKey(SOWING_CALENDAR_NOTICE_HIDDEN_KEY);
    const actorIsCurrent = growerActorIsCurrent() && currentPlanningScopeAllowed();
    const readStored = () => { try { return localStorage.getItem(currentStorageKey); } catch { return null; } };
    const write = hiddenCalendarNoticeWrite({
      renderedStorageKey: hiddenNoticeStorageKey, currentStorageKey, actorIsCurrent,
      scope: outOfCalendarScope, signature: outOfCalendarKey,
      storedRaw: actorIsCurrent && currentStorageKey === hiddenNoticeStorageKey ? readStored() : null,
    });
    if (!write) return;
    setHiddenCalendarNotice(write);
    try { localStorage.setItem(write.storageKey, JSON.stringify(write.byScope)); } catch { /* the notice stays hidden for this visit only */ }
  }
  const hasOwnRecords = markedPlantings.length > 0;
  const legacyAddBlocked = (bedId: string, rows = plan?.plantings ?? []) => rows.some(p => hasGrowerCycleMarker(p)
    && (p.bedId === bedId || !currentBedIds.has(p.bedId)
      && !(selectedGrowerSource && isProvenForeignGrowerCycle(p, growerScope, currentBedIds))));
  const productionGuide = useMemo(() => buildProductionGuide(siteSurvey, plantings, growingZones, currentMonth, { bananaCircles, trees: includeTrees ? canvasTrees : [], animals: includeAnimals ? canvasAnimals : [], animalChoices }), [siteSurvey, plantings, growingZones, currentMonth, bananaCircles, canvasTrees, canvasAnimals, animalChoices, includeTrees, includeAnimals]);
  const chickenGuide = useMemo(() => {
    const coop = canvasAnimals.find((group) => group.housing === 'chicken');
    if (!coop && !siteSurvey?.livestock.includes('chickens') && !siteSurvey?.poultryManagement) return undefined;
    return poultryGuidance(siteSurvey?.poultryManagement, siteSurvey?.productionConditions, coop ? animalChoices[coop.housing] : undefined);
  }, [canvasAnimals, animalChoices, siteSurvey]);
  const bedAreaFor = (bedId: string) => beds.find((b) => b.id === bedId)?.areaM2 ?? 0;

  function addPlanting(bedId: string, cropKey: string, sowMonth: number, areaFraction: number, existing: boolean, variety: string) {
    if (!currentPlanningScopeAllowed() || legacyAddBlocked(bedId)) return;
    pushPlanHistory();
    setPlan((prev) => {
      if (legacyAddBlocked(bedId, prev?.plantings ?? [])) return prev;
      const base = prev ?? { version: 1 as const, plantings: [], updatedAt: Date.now() };
      const next: Planting = {
        id: genId('pl'), bedId, cropKey, sowMonth,
        areaFraction: areaFraction < 1 ? areaFraction : undefined,
        existing: existing || undefined,
        variety: variety.trim().slice(0, 120) || undefined,
      };
      return { ...base, version: 1, plantings: [...base.plantings, next], updatedAt: Date.now() };
    });
  }
  // A calendar choice rides the page's ordinary autosave (no save call here, no undo entry):
  // it is a setting of the plan book, not an edit of a sowing.
  function chooseSowingCalendar(calendar: RainPattern | null) {
    // The scope id is this render's site. A handler kept past a change of account or site must
    // not put that site into whichever plan is on screen now.
    if (!calendarScopeId || !currentPlanningScopeAllowed() || !growerActorIsCurrent()) return;
    setPlan((prev) => {
      const base = prev ?? { version: 1 as const, plantings: [], updatedAt: Date.now() };
      return { ...withSowingCalendarChoice(base, calendarScopeId, calendar), version: 1 as const, updatedAt: Date.now() };
    });
  }
  function updatePlanting(id: string, cropKey: string, sowMonth: number, areaFraction: number, existing: boolean, variety: string) {
    if (!currentPlanningScopeAllowed()) return;
    pushPlanHistory();
    setPlan((prev) => {
      if (!prev) return prev;
      const matches = prev.plantings.filter(p => p.id === id), shown = legacyPlantings.find(p => p.id === id);
      if (matches.length !== 1 || !shown || hasGrowerCycleMarker(matches[0]) || legacyAddBlocked(matches[0].bedId, prev.plantings)
        || JSON.stringify(matches[0]) !== JSON.stringify(shown)) return prev;
      return {
        ...prev,
        version: 1,
        // A hand-edited one-time starter needs its stamp re-derived, not just
        // carried through the spread: the stamp is what settleOnceRows reads,
        // so a stale one settles the row against the month the farmer moved
        // away from. See restampEditedOnce.
        plantings: prev.plantings.map((p) => p.id === id
          ? restampEditedOnce(
            { ...p, cropKey, sowMonth, areaFraction: areaFraction < 1 ? areaFraction : undefined, existing: existing || undefined, variety: variety.trim().slice(0, 120) || undefined },
            new Date().getFullYear(),
            currentMonth,
          )
          : p),
        updatedAt: Date.now(),
      };
    });
  }
  function removePlanting(id: string) {
    if (!currentPlanningScopeAllowed()) return;
    pushPlanHistory();
    setPlan((prev) => {
      if (!prev) return prev;
      const matches = prev.plantings.filter(p => p.id === id), shown = legacyPlantings.find(p => p.id === id);
      if (matches.length !== 1 || !shown || hasGrowerCycleMarker(matches[0]) || JSON.stringify(matches[0]) !== JSON.stringify(shown)) return prev;
      return { ...prev, version: 1, plantings: prev.plantings.filter(p => p.id !== id), updatedAt: Date.now() };
    });
  }
  function confirmPastSowing(id: string) {
    if (!currentPlanningScopeAllowed()) return;
    pushPlanHistory();
    setPlan((prev) => {
      if (!prev) return prev;
      const matches = prev.plantings.filter(p => p.id === id), shown = legacyPlantings.find(p => p.id === id);
      if (matches.length !== 1 || !shown || hasGrowerCycleMarker(matches[0]) || JSON.stringify(matches[0]) !== JSON.stringify(shown)) return prev;
      return { ...prev, plantings: prev.plantings.map(p => p.id === id ? confirmOnceSowing(p, currentYear, currentMonth) : p), updatedAt: Date.now() };
    });
  }
  // Only drops plantings on beds actually shown right now (matches the
  // `plantings` derived read below) — never touches plantings parked under a
  // bed id that no longer exists in this design, same care as removePlanting.
  //
  // The confirmation is an IN-APP two-step, not window.confirm: embedded
  // webviews (the Claude browser pane, some Android PWA wrappers) suppress
  // native dialogs and return false without ever showing anything, which made
  // this button silently dead there. confirmingClear swaps the button row for
  // an inline question instead — no native dialog anywhere in this flow.
  const [confirmingClear, setConfirmingClear] = useState(false);
  function clearAllPlantings() {
    if (!currentPlanningScopeAllowed() || !legacyPlantings.length) return;
    setConfirmingClear(false);
    pushPlanHistory();
    setPlan((prev) => {
      if (!prev) return prev;
      const next = prev.plantings.filter(p => {
        const shown = legacyPlantings.find(row => row.id === p.id);
        return hasGrowerCycleMarker(p) || !shown || prev.plantings.filter(row => row.id === p.id).length !== 1
          || JSON.stringify(p) !== JSON.stringify(shown);
      });
      return next.length === prev.plantings.length ? prev : { ...prev, version: 1, plantings: next, updatedAt: Date.now() };
    });
  }

  // Existing crops are real, one-off plantings rather than an annual template:
  // pass today so a harvest that already happened is not rolled forward and
  // shown again next year on screen or in the PDF built from this same list.
  const allTasks = useMemo(
    () => (mounted ? tasksForPlan(plantings, beds, currentMonth) : []),
    [mounted, plantings, beds, currentMonth],
  );
  const nextMonth = wrapMonth(currentMonth + 1);
  const currentTasks = allTasks.filter((task) => taskMonthsFromNow(task, currentMonth) === 0);
  const nextTasks = allTasks.filter((task) => taskMonthsFromNow(task, currentMonth) === 1);
  // The rolling DISPLAY_MONTHS-month display order — column 0 is always THIS
  // month, not always January, so opening the plan never shows already-past
  // months before anything useful starts. Scrollable out to a full 2 years
  // ahead rather than a hard 12-month wall.
  const monthOrder = useMemo(() => Array.from({ length: DISPLAY_MONTHS }, (_, i) => wrapMonth(currentMonth + i)), [currentMonth]);
  const monthAxis = useMemo(() => monthAxisSlots(currentMonth, currentYear, DISPLAY_MONTHS), [currentMonth, currentYear]);
  // Keep the task list concise; the charts use monthOrder to align with the beds.
  const lookAheadMonthOrder = useMemo(() => Array.from({ length: LOOK_AHEAD_MONTHS }, (_, i) => wrapMonth(currentMonth + i)), [currentMonth]);
  // Tree picking by look-ahead slot, only for the first twelve: a season repeats every year, so
  // "(next year)" slots would only say the same thing again. Follows the chart's food-forest switch.
  const treePicking = useMemo(
    () => (includeTrees ? treePickingByMonth(canvasTrees, lookAheadMonthOrder.slice(0, 12), treeSeasons) : []),
    [includeTrees, canvasTrees, lookAheadMonthOrder, treeSeasons],
  );

  const benchmarkPlantings = useMemo(
    () => plantings.filter((planting) => plantingIsActiveOrPlanned(planting, currentMonth)),
    [plantings, currentMonth],
  );
  const planYieldBenchmark = useMemo(
    () => buildPlanYieldBenchmark(plantings, beds, currentMonth),
    [plantings, beds, currentMonth],
  );
  const hasAreaConflict = planYieldBenchmark.areaConflictBedLabels.length > 0;
  // Naming the bed was never enough to act on: the farmer still had to find
  // which two crops were standing on it. Same authority as the labels above,
  // so the headline and this list cannot disagree.
  const areaConflictDetails = useMemo(
    () => benchmarkAreaConflictDetails(plantings, beds, currentMonth),
    [plantings, beds, currentMonth],
  );
  const totalYieldKg = hasOwnRecords ? null : planYieldBenchmark.knownKg;
  // Share of the VERIFIED kg total — the same number printed above the list, so
  // the bars and the headline cannot disagree. Null whenever there is no total to
  // be a share of (bed space in conflict, nothing planted, no verified crop), and
  // the row then draws no bar rather than a 0% one.
  const shareOfHarvest = (kg: number): number | null =>
    totalYieldKg !== null && totalYieldKg > 0 && Number.isFinite(kg) ? kg / totalYieldKg : null;
  const unknownYieldPlantings = benchmarkPlantings.filter((planting) => {
    const crop = cropByKey(planting.cropKey);
    return crop?.yieldKgPerM2 === null;
  });
  const coverCropPlantings = benchmarkPlantings.filter((planting) => cropByKey(planting.cropKey)?.yieldKgPerM2 === 0);
  const unknownYieldNames = planYieldBenchmark.unknownYieldCrops;
  const coverCropNames = planYieldBenchmark.nonFoodCrops;
  const hasKnownYield = !hasAreaConflict && benchmarkPlantings.some((planting) => {
    const crop = cropByKey(planting.cropKey);
    return crop !== undefined && hasPlanningYield(crop);
  });
  const yieldByBed = hasAreaConflict ? [] : beds
    .map((bed) => {
      const bedPlantings = benchmarkPlantings.filter((planting) => planting.bedId === bed.id);
      return {
        bed,
        kg: bedPlantings.reduce((sum, planting) => sum + estimatedYieldKgAdjusted(planting, bed.areaM2, plantings), 0),
        unknownNames: [...new Set(bedPlantings.flatMap((planting) => {
          const crop = cropByKey(planting.cropKey);
          return crop?.yieldKgPerM2 === null ? [crop.name] : [];
        }))],
        coverNames: [...new Set(bedPlantings.flatMap((planting) => {
          const crop = cropByKey(planting.cropKey);
          return crop?.yieldKgPerM2 === 0 ? [crop.name] : [];
        }))],
        hasPlantings: bedPlantings.length > 0,
      };
    })
    .filter((row) => row.hasPlantings);
  const yieldByCropList = planYieldBenchmark.byCrop;
  // The biggest single row in whichever view is showing, so the longest bar
  // fills the track. Against the TOTAL the longest bar was 16% of a 622px row
  // and all twelve crops crushed into the left sixth of it — technically
  // truthful, useless to compare.
  const biggestCropKg = Math.max(0, ...yieldByCropList.map((row) => row.kg));
  const biggestBedKg = Math.max(0, ...yieldByBed.map((row) => row.kg));
  const relativeTo = (kg: number, biggest: number): number | null =>
    biggest > 0 && Number.isFinite(kg) ? kg / biggest : null;
  const buyingSchedule = useMemo(
    () => (mounted ? buildBuyingSchedule(plantings, beds, currentMonth) : []),
    [mounted, plantings, beds, currentMonth],
  );
  // Existing crops can be ready while new sowings are still growing. Only the selected food
  // chart answers which months have food; this comparison must not declare a separate gap.
  const yearReport = useMemo(
    () => buildYearReport(plantings, beds, { includeCalendarNarrative: false }),
    [plantings, beds],
  );
  // A dated field plan must not wrap a future crop into an earlier month. Start from today;
  // the established-year option remains an explicitly chosen recurring-cycle reference.
  const [yearMode, setYearMode] = useState<'established' | 'fromToday'>('fromToday');
  const chartNowMonth = yearMode === 'fromToday' ? currentMonth : undefined;
  const chartPlantings = useMemo(
    () => yearMode === 'established' ? recurringPlanPlantings(plantings) : plantings,
    [yearMode, plantings],
  );
  const foodAvailability = useMemo(() => {
    if (chartNowMonth !== undefined) return buildFoodAvailability(chartPlantings, beds, chartNowMonth, DISPLAY_MONTHS);
    const annual = buildFoodAvailability(chartPlantings, beds);
    return monthOrder.map((month) => annual[month]);
  }, [chartPlantings, beds, chartNowMonth, monthOrder]);
  // Trees get their own row, never a share of the bars: the bars count planned bed crops, and
  // a mango tree is not a bed crop (lib/perennial-produce.ts). "From today" leaves out proposed
  // trees, which are years from a first crop; the established year shows the whole design.
  const treeAvailability = useMemo(
    () => buildTreeAvailability(canvasTrees, monthOrder, yearMode === 'fromToday', treeSeasons),
    [canvasTrees, monthOrder, yearMode, treeSeasons],
  );
  // Animals get their own row too, by the same rule: a coop drawn as proposed has no hens yet.
  const animalAvailability = useMemo(
    () => buildAnimalAvailability(canvasAnimals, animalChoices, monthOrder, yearMode === 'fromToday', animalSeasons),
    [canvasAnimals, animalChoices, monthOrder, yearMode, animalSeasons],
  );
  // The bed calendar's own food-forest and animal rows: the whole design, proposed kept apart
  // (lib/calendar-produce.ts), over the same rolling columns as the beds above them.
  const planningTrees = useMemo(() => planningTreeSeasons(canvasTrees, growingZones, siteSurvey?.productionConditions, treeSeasons), [canvasTrees, growingZones, siteSurvey, treeSeasons]);
  const calendarProduce = useMemo(
    () => calendarProduceByMonth(canvasTrees, canvasAnimals, animalChoices, monthOrder, treeSeasons, animalSeasons, planningTrees, monthAxis),
    [canvasTrees, canvasAnimals, animalChoices, monthOrder, treeSeasons, animalSeasons, planningTrees, monthAxis],
  );
  const productionProjection = useMemo(() => buildProductionProjection({ plantings, beds, trees: includeTrees ? canvasTrees : [], choices: treeSeasons, now: new Date(currentYear, currentMonth - 1, 1) }), [plantings, beds, includeTrees, canvasTrees, treeSeasons, currentYear, currentMonth]);
  const ageCalendarNotes = canvasTrees.flatMap(g => { const note = treeAgeCalendarNote(g, treeSeasons[g.harvest.speciesId], currentYear * 12 + currentMonth - 1); return note ? [`${g.harvest.name}: ${note}.`] : []; });
  // Plants on the map whose harvest record has no sourced picking month yet: named under the row,
  // so a pawpaw that never appears is explained rather than silently missing.
  const treesWithoutSeason = useMemo(
    () => [...canvasTrees.filter((g) => confirmedTreeMonths(g.harvest, treeSeasons).length === 0).map((g) => g.harvest.name), ...unidentifiedPlants.map((g) => g.label)],
    [canvasTrees, treeSeasons, unidentifiedPlants],
  );
  const animalsNotShown = useMemo(() => animalsNotShownNote(canvasAnimals, animalChoices, animalSeasons), [canvasAnimals, animalChoices, animalSeasons]);
  // Honey: on the map, but no source puts it in months — a line with no bar (see unmarkedAnimalLines).
  const animalsUnmarked = useMemo(() => unmarkedAnimalLines(canvasAnimals, animalChoices, animalSeasons), [canvasAnimals, animalChoices, animalSeasons]);
  // The year of food folds the chart's own first twelve slots into one verdict per month, so it
  // follows the year mode and the orchard/animal switches exactly as the chart does.
  const yearOfFood = useMemo(
    () => buildYearOfFood(
      monthOrder, foodAvailability,
      includeTrees ? treeAvailability : undefined,
      includeAnimals ? animalAvailability : undefined,
    ),
    [monthOrder, foodAvailability, includeTrees, treeAvailability, includeAnimals, animalAvailability],
  );
  // The same climate gate auto-suggest applies: temperatures always, rainfall only when the
  // plan is rain-fed. Null when the site climate has not resolved, and then only the region's
  // sowing windows filter the suggestions.
  const yearGate = useMemo(() => climateGateFrom({
    siteMonthlyTempC: siteClimate?.monthlyTempC,
    siteMonthlyRainMm: siteClimate?.monthlyRainMm,
    siteLatitude: siteClimate && hasSiteCoords ? siteLat : undefined,
  }, !aReliableIrrigation), [siteClimate, hasSiteCoords, siteLat, aReliableIrrigation]);
  const gapFills = useMemo(
    () => allowCataloguePlanning && !hasOwnRecords ? suggestGapFills({ year: yearOfFood, beds, plantings, pattern, currentMonth, gate: yearGate, observedFrostMonths: siteSurvey?.productionConditions?.frost === 'yes' ? siteSurvey.productionConditions.frostMonths : undefined }) : [],
    [allowCataloguePlanning, hasOwnRecords, yearOfFood, beds, plantings, pattern, currentMonth, yearGate, siteSurvey],
  );
  function chooseAnimalEnterprise(housing: HousingKind, enterpriseId: string | null) {
    if (!canvasSite) return;
    const next = { ...animalChoices };
    if (enterpriseId) next[housing] = enterpriseId; else delete next[housing];
    setAnimalChoices(next);
    const enterpriseSaved = saveEnterpriseChoices(canvasSite, next);
    const nextSeasons = { ...animalSeasons };
    delete nextSeasons[housing];
    setAnimalSeasons(nextSeasons);
    const seasonsSaved = saveAnimalSeasonChoices(canvasSite, nextSeasons);
    setAnimalSaveFailed(!enterpriseSaved || !seasonsSaved);
  }
  function chooseTreeSeason(speciesId: string, choice: NonNullable<TreeSeasonChoices[string]>) {
    if (!canvasSite) return;
    const next = { ...treeSeasons, [speciesId]: choice };
    setTreeSeasons(next);
    setTreeSaveFailed(!saveTreeSeasonChoices(canvasSite, next));
  }
  function chooseAnimalSeason(housing: HousingKind, enterpriseId: string, months: number[]) {
    if (!canvasSite) return;
    const next = { ...animalSeasons, [housing]: { enterpriseId, months } };
    setAnimalSeasons(next);
    const enterpriseSaved = saveEnterpriseChoices(canvasSite, animalChoices);
    const seasonsSaved = saveAnimalSeasonChoices(canvasSite, next);
    setAnimalSaveFailed(!enterpriseSaved || !seasonsSaved);
  }
  const fieldUtilization = useMemo(() => {
    if (chartNowMonth !== undefined) return buildFieldUtilizationByMonth(chartPlantings, beds, chartNowMonth, DISPLAY_MONTHS);
    const annual = buildFieldUtilizationByMonth(chartPlantings, beds);
    return monthOrder.map((month) => annual[month]);
  }, [chartPlantings, beds, chartNowMonth, monthOrder]);

  // The printed "Food availability" page: the first twelve columns of the chart above, with the
  // tree and animal rows only when the farmer has them switched on there.
  const printAvailability = useMemo(() => printableAvailability({
    now: new Date(currentYear, currentMonth - 1, 1),
    yearMode: 'fromToday', veg: buildFoodAvailability(plantings, beds, currentMonth, 12), utilization: buildFieldUtilizationByMonth(plantings, beds, currentMonth, 12),
    trees: buildTreeAvailability(canvasTrees, monthOrder, true, treeSeasons), animals: buildAnimalAvailability(canvasAnimals, animalChoices, monthOrder, true, animalSeasons), includeTrees, includeAnimals,
    treeGroups: canvasTrees, unidentifiedPlants, treeSeasons, animalGroups: canvasAnimals, animalChoices, animalSeasons,
    planning: { months: monthOrder, trees: planningTrees, dates: monthAxis },
  }), [plantings, beds, currentYear, currentMonth, monthOrder, monthAxis, canvasTrees, treeSeasons, canvasAnimals, animalChoices, animalSeasons, includeTrees, includeAnimals, unidentifiedPlants, planningTrees]);

  // Cover-page facts for the printed plan and the calendar's name. Built from
  // the same values the header and the bed-check strip already show, so the
  // paper copy can't claim a different garden from the screen.
  const exportMeta = useMemo(() => {
    const plotCount = beds.filter((b) => b.kind === 'plot').length;
    const bedCount = beds.length - plotCount;
    // Provenance travels onto paper too: a printed plan must say whether its
    // climate is the site's own satellite-derived profile or a reference city.
    const locationLine = printedLocationLine(calendarBasis, climateSource, region?.name);
    // Paper says whose call the calendar was, as the screen does ("chosen by you").
    const climateLine = printedSowingCalendarLine(calendarLabel, calendarBasis, climateSource);
    return {
      planTitle: (canvasSite ? placeName : null) ?? designTitle,
      siteLine: climateSource === 'none' && calendarBasis !== 'grower-choice' && calendarBasis !== 'sample-farm'
        ? `No site set · assuming ${calendarLabel.toLowerCase()}`
        : `${locationLine} · ${climateLine}`,
      // The same two facts as separate values, because the PDF needs them apart and recovering
      // them by splitting siteLine printed "Climate: Not set" for every region in the country.
      locationLine,
      climateLine,
      // Lets the PDF flag frost-tender harvest windows that run into Jun–Jul at a light-frost site.
      rainPattern: pattern,
      bedsSummary: `${bedCount} bed${bedCount === 1 ? '' : 's'}`
        + `${plotCount ? ` · ${plotCount} staple plot${plotCount === 1 ? '' : 's'}` : ''}`
        + ` · ${beds.reduce((s, b) => s + b.areaM2, 0).toFixed(1)} m² of growing space`,
      dateLabel: new Date().toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric' }),
      estimatedKgPerYear: totalYieldKg,
      lossPercent: cashflowSettings.lossPercent,
      lossAllowanceConfirmed: cashflowSettings.confirmed === true,
    };
  }, [beds, canvasSite, placeName, designTitle, region, pattern, calendarLabel, calendarBasis, climateSource, totalYieldKg, cashflowSettings.lossPercent, cashflowSettings.confirmed]);

  // One account holds several maps. A shared food name and month cannot tell us which
  // farm produced it; records without a site remain saved outside this site's totals.
  function growerActorIsCurrent() {
    const live = growerBookContext.current;
    if (live.owner !== growerOwner || live.sample !== growerSample || live.siteId !== productionSiteId
      || live.scopeKey !== growerScopeKey) return false;
    return plannerActorIsCurrent(growerOwner, growerSample);
  }
  function readCurrentGrowerBook(): GrowerWorkflowBookReceipt {
    if (!plan || !growerActorIsCurrent()) return { status: 'held', reason: 'context-changed' };
    const base = planWriteBase.current;
    if (!base || base.owner !== growerOwner || base.sample !== growerSample || base.planKey !== JSON.stringify(plan)) {
      return { status: 'held', reason: 'pending-plan-edits' };
    }
    if (planSaveConflict || base.token === null || cropPlanWriteToken() !== base.token) return { status: 'held', reason: 'saved-plan-changed' };
    // Review the authored whole book, not loadCropPlan's display normalizer:
    // one corrupt row must not erase reservations into an apparently empty plan.
    const receipt = readRawCropPlanReceipt();
    if (receipt.status !== 'ready' || receipt.token !== base.token || !receipt.raw || typeof receipt.raw !== 'object'
      || Array.isArray(receipt.raw) || (receipt.raw as CropPlanState).version !== 1 || !Array.isArray((receipt.raw as CropPlanState).plantings)) {
      return { status: 'held', reason: 'saved-plan-changed' };
    }
    const book = receipt.raw as CropPlanState;
    if (!growerActorIsCurrent() || planWriteBase.current !== base || cropPlanWriteToken() !== base.token) {
      return { status: 'held', reason: 'saved-plan-changed' };
    }
    return { status: 'ready', book, token: base.token,
      // This is revocation bound to the actual loaded base, not permission
      // derived from a token that a later callback might happen to recapture.
      isCurrent: () => growerActorIsCurrent() && !planSaveConflict && planWriteBase.current === base
        && base.planKey === JSON.stringify(plan) && cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
        && cropPlanWriteToken() === base.token };

  }
  function commitGrowerAcceptance(request: GrowerWorkflowAcceptanceCommit): GrowerWorkflowAcceptanceResult {
    const held = (reason: string): GrowerWorkflowAcceptanceResult => ({ status: 'held', reasons: [reason] });
    let written = false;
    try {
      if (!plan || !growerActorIsCurrent() || planSaveConflict || !request.isCurrent()
        || (request.sourceIsCurrent ? !request.sourceIsCurrent() : !!request.review.request.provisionalContext)) return held('context-changed');
      const base = planWriteBase.current;
      if (!base || base.owner !== growerOwner || base.sample !== growerSample || base.planKey !== JSON.stringify(plan)
        || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)) return held('pending-plan-edits');
      if (base.token !== request.expectedBookToken || cropPlanWriteToken() !== base.token) return held('saved-plan-changed');
      if (request.source.resourceSiteId !== productionSiteId || growerPlanningScopeKey(request.source.scope) !== growerScopeKey) return held('source-changed');
      const current = readCurrentGrowerBook();
      if (current.status !== 'ready' || current.token !== request.expectedBookToken) return held('saved-plan-changed');
      const admitted = loadCropPlanWithWriteAdmission();
      if (admitted.token !== current.token || !cropPlanWriteAdmissionMatches(admitted.admission, JSON.stringify(admitted.book), admitted.token)) {
        setPlanSaveConflict(true); return held('saved-plan-changed');
      }
      // Only the hook supplies its private original data binding. The pure
      // helper receives no functions or reconstructed display fingerprints.
      const prepared = prepareGrowerWorkflowAcceptance({ review: request.review, binding: request.binding,
        scope: growerScope, source: request.source, book: current.book, acceptedAt: request.acceptedAt, plantingIds: request.plantingIds,
        ...(request.binding.provisionalSiteConditions ? { provisionalSiteConditions: provisionalSiteConditions(currentPlanningSupport(surveySiteId, planningWorkspaceId)) } : {}) });
      if (prepared.status === 'held') return { status: 'held', reasons: prepared.reasons };
      if (!cropPlanWriteCandidateIsLossless(prepared.book)) return held('acceptance-write-lossy');
      if (!request.isCurrent() || !growerActorIsCurrent() || planWriteBase.current !== base
        || base.planKey !== JSON.stringify(plan) || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
        || !cropPlanWriteAdmissionMatches(admitted.admission, JSON.stringify(admitted.book), admitted.token)
        || cropPlanWriteToken() !== current.token) return held('saved-plan-changed');
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const receipt = saveCropPlanWithReceipt(prepared.book, { writeIsCurrent: () => request.isCurrent()
        && (request.sourceIsCurrent?.() ?? true) && growerActorIsCurrent()
        && cropPlanWriteToken() === current.token && planWriteBase.current === base });
      // Retain the actual write before state callbacks or readback can fail.
      if (receipt.saved) written = true;
      setPlanSaveFailed(!receipt.saved);
      if (!receipt.saved) return !request.isCurrent() || !(request.sourceIsCurrent?.() ?? true)
        ? held('context-changed') : { status: 'failed' };
      if (!(request.sourceIsCurrent?.() ?? true) || !growerActorIsCurrent() || planWriteBase.current !== base) { setPlanSaveConflict(true); return { status: 'superseded' }; }
      const confirmed = loadCropPlanWithWriteAdmission(), key = JSON.stringify(confirmed.book);
      if (confirmed.token !== receipt.token || !cropPlanWriteAdmissionMatches(confirmed.admission, key, receipt.token)
        || cropPlanWriteToken() !== receipt.token || !(request.sourceIsCurrent?.() ?? true)
        || !growerActorIsCurrent() || planWriteBase.current !== base) {
        setPlanSaveConflict(true); return { status: 'superseded' };
      }
      // The raw appended book can legitimately project old once-row settlement.
      // Install that actual admitted display, bound only to this exact receipt.
      planWriteBase.current = { owner: base.owner, sample: base.sample, token: receipt.token, planKey: key, admission: confirmed.admission };
      setPlan(confirmed.book);
      return { status: 'confirmed', rows: prepared.rows.length, sample: base.sample };
    } catch {
      if (written) { setPlanSaveConflict(true); return { status: 'superseded' }; }
      return held('acceptance-check-failed');
    }
  }
  async function exportSavedGrowerRecord(row: Planting): Promise<boolean> {
    try {
      const base = planWriteBase.current, receipt = readCurrentGrowerBook();
      if (!base || receipt.status !== 'ready') return false;
      const matches = receipt.book.plantings.filter(candidate => candidate.id === row.id);
      if (matches.length !== 1 || JSON.stringify(matches[0]) !== JSON.stringify(row)) return false;
      const attachment = normaliseGrowerCycleAttachment(matches[0].growerCycle);
      if (!attachment?.assessmentSnapshot.profile.provisionalOrigin) return false;
      const current = () => growerActorIsCurrent() && receipt.isCurrent?.() === true && planWriteBase.current === base;
      if (!current()) return false;
      const document = buildAdoptedProvisionalCycleHtml(attachment, {
        bedLabel: attachment.assessmentSnapshot.profile.provisionalOrigin.bedLabel, sample: growerSample,
      });
      if (!document || !current()) return false;
      return await downloadFile(new Blob([document.html], { type: 'text/html;charset=utf-8' }),
        `ImbewuField${growerSample ? '-demo' : ''}-saved-provisional-cycle.html`, async () => current(), current) === 'downloaded';
    } catch { return false; }
  }
  function commitNurseryBatchReferences(request: GrowerNurseryReferenceCommit): GrowerNurseryReferenceCommitResult {
    const held = (...reasons: string[]): GrowerNurseryReferenceCommitResult => ({ status: 'held', reasons });
    let written = false;
    try {
      if (!plan || !growerActorIsCurrent() || planSaveConflict || !request.isCurrent()) return held('context-changed');
      const base = planWriteBase.current;
      if (!base || base.owner !== growerOwner || base.sample !== growerSample || base.planKey !== JSON.stringify(plan)
        || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)) return held('pending-plan-edits');
      if (base.token !== request.expectedBookToken || cropPlanWriteToken() !== base.token) return held('saved-plan-changed');
      if (request.source.resourceSiteId !== productionSiteId || growerPlanningScopeKey(request.source.scope) !== growerScopeKey) return held('source-changed');
      const current = readCurrentGrowerBook();
      if (current.status !== 'ready' || current.token !== request.expectedBookToken || !current.isCurrent?.()) return held('saved-plan-changed');
      const admitted = loadCropPlanWithWriteAdmission();
      if (admitted.token !== current.token || !cropPlanWriteAdmissionMatches(admitted.admission, JSON.stringify(admitted.book), admitted.token)) {
        setPlanSaveConflict(true); return held('saved-plan-changed');
      }
      const prepared = prepareGrowerNurseryBatchReferenceChanges({ book: current.book,
        originalRows: request.originalRows, originalContext: request.originalContext,
        currentContext: { scope: request.source.scope, beds: request.source.beds, geometryFingerprint: request.source.geometryFingerprint },
        changes: request.changes });
      if (prepared.status === 'held') return held(...prepared.reasons);
      if (!request.isCurrent() || !request.sourceIsCurrent() || !current.isCurrent?.() || !growerActorIsCurrent()
        || planWriteBase.current !== base || cropPlanWriteToken() !== current.token) return held('context-changed');
      if (prepared.status === 'unchanged') return { status: 'unchanged' };
      const next = { ...prepared.book, updatedAt: Date.now() };
      if (!cropPlanWriteCandidateIsLossless(next)) return held('reference-write-lossy');
      if (!request.isCurrent() || !current.isCurrent?.() || !growerActorIsCurrent() || planWriteBase.current !== base
        || base.planKey !== JSON.stringify(plan) || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
        || !cropPlanWriteAdmissionMatches(admitted.admission, JSON.stringify(admitted.book), admitted.token)
        || cropPlanWriteToken() !== current.token) return held('saved-plan-changed');
      if (saveTimer.current) clearTimeout(saveTimer.current);
      const receipt = saveCropPlanWithReceipt(next, { writeIsCurrent: () => request.isCurrent() && request.sourceIsCurrent()
        && growerActorIsCurrent() && planWriteBase.current === base && base.planKey === JSON.stringify(plan) });
      setPlanSaveFailed(!receipt.saved);
      if (!receipt.saved) return { status: 'failed' };
      written = true;
      if (!growerActorIsCurrent() || !request.sourceIsCurrent() || planWriteBase.current !== base) { setPlanSaveConflict(true); return { status: 'superseded' }; }
      const confirmed = loadCropPlanWithWriteAdmission(), key = JSON.stringify(confirmed.book);
      if (confirmed.token !== receipt.token || !cropPlanWriteAdmissionMatches(confirmed.admission, key, receipt.token)
        || !growerActorIsCurrent() || !request.sourceIsCurrent() || planWriteBase.current !== base || cropPlanWriteToken() !== receipt.token) {
        setPlanSaveConflict(true); return { status: 'superseded' };
      }
      const installed = { owner: base.owner, sample: base.sample, token: receipt.token, planKey: key, admission: confirmed.admission };
      planWriteBase.current = installed; setPlan(confirmed.book);
      return { status: 'confirmed', rows: prepared.changedPlantingIds.length, sample: base.sample,
        readbackIsCurrent: () => growerActorIsCurrent() && request.sourceIsCurrent() && planWriteBase.current === installed
          && cropPlanWriteToken() === receipt.token && cropPlanWriteAdmissionMatches(installed.admission, key, receipt.token) };
    } catch {
      if (written) { setPlanSaveConflict(true); return { status: 'superseded' }; }
      return held('reference-save-check-failed');
    }
  }
  // The parent lifecycle survives its own successful base replacement. A form
  // still binds one original context; a later render cannot grant old drafts a
  // fresh actor, site or source merely by passing a new settings prop.
  // The legacy nursery names retain fixture/API compatibility; this is the
  // single actor/site/sample/scope authority for both closed input purposes.
  const nurseryProducerLive = useRef({ plan, conflict: planSaveConflict });
  nurseryProducerLive.current = { plan, conflict: planSaveConflict };
  const [nurserySaveAuthority, setNurserySaveAuthority] = useState<NurserySaveAuthority | null>(null);
  useEffect(() => {
    if (!productionSiteId || !growerScopeKey) { setNurserySaveAuthority(null); return; }
    let active = true;
    const siteId = productionSiteId, scopeKey = growerScopeKey, owner = growerOwner, sample = growerSample;
    const authority = createNurserySaveAuthority({ siteId, scopeKey,
      current: () => { const book = nurseryProducerLive.current.plan, base = planWriteBase.current; return book && base ? { book, base } : null; },
      isCurrent: () => active && !nurseryProducerLive.current.conflict && plannerActorIsCurrent(owner, sample)
        && growerBookContext.current.owner === owner && growerBookContext.current.sample === sample
        && growerBookContext.current.siteId === siteId && growerBookContext.current.scopeKey === scopeKey });
    setNurserySaveAuthority(authority);
    return () => { active = false; revokeNurserySaveAuthority(authority); };
  }, [growerOwner, growerSample, productionSiteId, growerScopeKey, planSaveConflict]);
  const [nurserySaveContext, setNurserySaveContext] = useState<NurserySaveContext | null>(null);
  useEffect(() => {
    // The earlier storage-readiness effect may replace a lease/base without
    // changing any saved values. Capture only after that actual revalidation.
    setNurserySaveContext(createNurserySaveContext(nurserySaveAuthority));
  }, [nurserySaveAuthority, plan, planSaveConflict, planStorageRevision]);
  const [harvestSaveContext, setHarvestSaveContext] = useState<HarvestSaveContext | null>(null);
  useEffect(() => {
    setHarvestSaveContext(createHarvestSaveContext(nurserySaveAuthority));
  }, [nurserySaveAuthority, plan, planSaveConflict, planStorageRevision]);
  function saveHarvestTargets(value: HarvestTarget[], request?: HarvestSaveRequest): HarvestSaveResult | false {
    if (!request) return { status: 'held', reason: 'original-context-required' };
    return saveScopedGrowerInputs('harvestTargets', value, request);
  }
  function saveNurserySettings(value: NurserySettings, request?: NurserySaveRequest): NurserySaveResult | false {
    if (!request) return { status: 'held', reason: 'original-context-required' };
    return saveScopedGrowerInputs('nursery', value, request);
  }
  function saveScopedGrowerInputs(fieldName: 'harvestTargets' | 'nursery', value: HarvestTarget[] | NurserySettings): boolean;
  function saveScopedGrowerInputs(fieldName: 'nursery', value: NurserySettings, inputRequest: NurserySaveRequest): NurserySaveResult | false;
  function saveScopedGrowerInputs(fieldName: 'harvestTargets', value: HarvestTarget[], inputRequest: HarvestSaveRequest): HarvestSaveResult | false;
  function saveScopedGrowerInputs(fieldName: 'harvestTargets' | 'nursery', value: HarvestTarget[] | NurserySettings, inputRequest?: NurserySaveRequest | HarvestSaveRequest): boolean | NurserySaveResult | HarvestSaveResult {
    if (inputRequest) {
      if (fieldName === 'nursery') {
        if (Array.isArray(value)) return false;
        const bound = beginNurserySaveRequest(inputRequest as NurserySaveRequest, nurserySaveContext, value);
        if (!bound) return { status: 'held', reason: 'original-context-changed' };
        value = bound;
      } else {
        if (!Array.isArray(value)) return false;
        const bound = beginHarvestSaveRequest(inputRequest as HarvestSaveRequest, harvestSaveContext, value);
        if (!bound) return { status: 'held', reason: 'original-context-changed' };
        value = bound;
      }
    }
    if (!plan || !productionSiteId || !growerActorIsCurrent() || planSaveConflict) return false;
    const base = planWriteBase.current;
    if (!base || base.owner !== growerOwner || base.sample !== growerSample || base.planKey !== JSON.stringify(plan)) return false;
    if (!cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)) { setPlanSaveConflict(true); return false; }
    const token = cropPlanWriteToken(); if (token === null) return false;
    const loaded = loadCropPlanWithWriteAdmission(), fresh = loaded.book;
    if (loaded.token !== token || !cropPlanWriteAdmissionMatches(loaded.admission, JSON.stringify(fresh), loaded.token)) { setPlanSaveConflict(true); return false; }
    if (loaded.admission.status === 'ready' && loaded.admission.source === 'present' && fresh.updatedAt < plan.updatedAt) return false;
    let next: CropPlanState;
    if (fieldName === 'harvestTargets') {
      if (!Array.isArray(value)) return false;
      if (!cropPlanWriteCandidateIsLossless({ ...fresh, harvestTargets: value })) { setPlanSaveConflict(true); return false; }
      const rows = sanitiseHarvestTargets(value); if (rows.length !== value.length) return false;
      if (!cropPlanWriteCandidateIsLossless({ ...fresh, harvestTargets: value }, { ...fresh, harvestTargets: rows })) { setPlanSaveConflict(true); return false; }
      const own = (items: readonly HarvestTarget[]) => items.filter(row => row.siteId === productionSiteId);
      const other = (items: readonly HarvestTarget[]) => items.filter(row => row.siteId !== productionSiteId);
      const expected = plan.harvestTargets ?? [], current = fresh.harvestTargets ?? [];
      const sameTargetData = (a: readonly HarvestTarget[], b: readonly HarvestTarget[]) => {
        // Sample books retain authored object key order. Compare every raw
        // value and array position without turning key order into permission.
        const key = harvestTargetsSourceKey(productionSiteId, a);
        return key !== null && key === harvestTargetsSourceKey(productionSiteId, b);
      };
      if (!sameTargetData(other(rows), other(expected))) return false;
      if (!sameTargetData(own(current), own(expected))) { setPlanSaveConflict(true); return false; }
      next = { ...fresh, harvestTargets: [...other(current), ...own(rows)], updatedAt: Date.now() };
    } else {
      if (Array.isArray(value)) return false;
      if (!cropPlanWriteCandidateIsLossless({ ...fresh, nursery: value })) { setPlanSaveConflict(true); return false; }
      const rows = sanitiseNurserySettings(value), expected = sanitiseNurserySettings(plan.nursery), current = sanitiseNurserySettings(fresh.nursery);
      if (!cropPlanWriteCandidateIsLossless({ ...fresh, nursery: value }, { ...fresh, nursery: rows })) { setPlanSaveConflict(true); return false; }
      const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
      if (!same(rows.sourceIssues, expected.sourceIssues) || !same(current.sourceIssues, expected.sourceIssues)
        || !same(rows.heldInputs, expected.heldInputs) || !same(current.heldInputs, expected.heldInputs)) return false;
      const merged = { ...current };
      for (const collection of ['spaces', 'containers', 'profiles'] as const) {
        const own = (items: readonly { siteId: string }[]) => items.filter(row => row.siteId === productionSiteId);
        const other = (items: readonly { siteId: string }[]) => items.filter(row => row.siteId !== productionSiteId);
        if (!same(other(rows[collection]), other(expected[collection]))) return false;
        if (!same(own(current[collection]), own(expected[collection]))) { setPlanSaveConflict(true); return false; }
        // Each collection retains its own schema; the guarded union only selects its namespace.
        (merged[collection] as Array<{ siteId: string }>) = [...other(current[collection]), ...own(rows[collection])];
      }
      next = { ...fresh, nursery: merged, updatedAt: Date.now() };
    }
    if (!cropPlanWriteCandidateIsLossless(next) || !cropPlanWriteAdmissionMatches(base.admission, base.planKey, base.token)
      || !growerActorIsCurrent() || planWriteBase.current !== base || cropPlanWriteToken() !== token) { setPlanSaveConflict(true); return false; }
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (inputRequest) {
      const result = fieldName === 'nursery'
        ? commitNurserySaveRequest(inputRequest as NurserySaveRequest, next, token)
        : commitHarvestSaveRequest(inputRequest as HarvestSaveRequest, next, token);
      setPlanSaveFailed(result.status !== 'confirmed');
      if (result.status === 'confirmed') {
        const confirmed = fieldName === 'nursery'
          ? readNurserySaveConfirmation(result, inputRequest as NurserySaveRequest)
          : readHarvestSaveConfirmation(result, inputRequest as HarvestSaveRequest);
        if (!confirmed || !growerActorIsCurrent()) {
          setPlanSaveConflict(true); return { status: 'performed-unconfirmed', reason: 'confirmation-no-longer-current' };
        }
        planWriteBase.current = { owner: base.owner, sample: base.sample, token: confirmed.token,
          planKey: JSON.stringify(confirmed.book), admission: confirmed.admission };
        nurseryProducerLive.current = { plan: confirmed.book, conflict: false };
        setPlan(confirmed.book);
      } else if (result.status === 'performed-unconfirmed') {
        setPlanSaveConflict(true);
        nurseryProducerLive.current = { ...nurseryProducerLive.current, conflict: true };
      }
      return result;
    }
    const receipt = saveCropPlanWithReceipt(next);
    setPlanSaveFailed(!receipt.saved);
    if (receipt.saved) { rememberStoredPlan(next, receipt.token); setPlan(next); }
    return receipt.saved;
  }
  const nurseryPlanningForecast = useMemo(() => allowCataloguePlanning && mounted && productionSiteId
    ? buildNurseryForecast(plantings, beds, productionSiteId, sanitiseNurserySettings(plan?.nursery), { year: currentYear, month: currentMonth })
    : null, [allowCataloguePlanning, mounted, productionSiteId, plantings, beds, plan?.nursery, currentYear, currentMonth]);
  const siteProductionRecords = useMemo(() => productionRecordsForSite(plan?.productionRecords, productionSiteId), [plan?.productionRecords, productionSiteId]);
  const sitePreservedProducts = useMemo(() => preservedFoodRecordsForSite(plan?.preservedProducts, productionSiteId), [plan?.preservedProducts, productionSiteId]);
  const unassignedProductionRecords = useMemo(() => sanitiseProductionRecords(plan?.productionRecords).filter(record => !record.siteId), [plan?.productionRecords]);
  const unassignedPreservedProducts = useMemo(() => sanitisePreservedFoodRecords(plan?.preservedProducts).filter(record => !record.siteId), [plan?.preservedProducts]);

  // The first dated year matches the print; reference trees cannot fill a real food gap.
  const productionGraphInput = useMemo<ProductionKgGraphInput>(() => ({
    availability: resolveAvailability({ plantings, beds, tasks: allTasks, meta: exportMeta,
      now: new Date(currentYear, currentMonth - 1, 1), availability: printAvailability }, currentMonth),
    dates: Array.from({ length: 12 }, (_, i) => ({
      year: currentYear + Math.floor((currentMonth - 1 + i) / 12), month: wrapMonth(currentMonth + i),
    })),
    growingAreaM2: totalGrowingAreaM2(beds),
    now: new Date(currentYear, currentMonth - 1, 1), plantings, beds,
    treeGroups: includeTrees ? canvasTrees : undefined, treeSeasons,
    includeTrees, includeAnimals,
    productionRecords: siteProductionRecords, preservedProducts: sitePreservedProducts,
  }), [plantings, beds, allTasks, exportMeta, currentYear, currentMonth, printAvailability, includeTrees, includeAnimals, canvasTrees, treeSeasons, siteProductionRecords, sitePreservedProducts]);
  const productionAvailabilityGraphs = useMemo(() => buildProductionAvailabilityGraphs(productionGraphInput), [productionGraphInput]);
  const recordProducts = useMemo(() => {
    const options = new Map<string, { iconKey: string; label: string }>();
    // Choosing the identity of an actual recorded crop supplies no sowing calendar,
    // planting permission or yield assumption. New growers need not accept a plan first.
    if (!allowCataloguePlanning) for (const crop of CROPS) {
      options.set(`crop:${crop.key}`, { iconKey: `crop:${crop.key}`, label: crop.name });
    }
    for (const planting of plantings) {
      const crop = cropByKey(planting.cropKey);
      if (crop && crop.yieldKgPerM2 !== 0) options.set(`crop:${crop.key}`, { iconKey: `crop:${crop.key}`, label: crop.name });
    }
    for (const tree of canvasTrees) if (isHouseholdFoodHarvest(tree.harvest)) options.set(`tree:${tree.harvest.speciesId}`, { iconKey: `tree:${tree.harvest.speciesId}`, label: tree.harvest.name });
    for (const group of canvasAnimals) {
      const enterprise = ANIMAL_ENTERPRISES[animalChoices[group.housing] ?? ''];
      if (enterprise && HOUSING_ANIMALS[group.housing].includes(enterprise.animal) && enterprise.product !== 'wool') options.set(`animal:${enterprise.enterpriseId}`, { iconKey: `animal:${enterprise.enterpriseId}`, label: `${enterprise.name} · ${PRODUCT_LABEL[enterprise.product]}` });
    }
    return [...options.values()];
  }, [allowCataloguePlanning, plantings, canvasTrees, canvasAnimals, animalChoices]);
  function updateProductionRecords(productionRecords: DatedProductionRecord[]) {
    if (!productionSiteId) return;
    pushPlanHistory();
    setPlan(previous => ({ ...(previous ?? { version: 1 as const, plantings: [] }), productionRecords: replaceProductionRecordsForSite(previous?.productionRecords, productionSiteId, productionRecords), updatedAt: Date.now() }));
  }
  function updatePreservedProducts(preservedProducts: PreservedFoodRecord[]) {
    if (!productionSiteId) return;
    pushPlanHistory();
    setPlan(previous => ({ ...(previous ?? { version: 1 as const, plantings: [] }), preservedProducts: replacePreservedFoodRecordsForSite(previous?.preservedProducts, productionSiteId, preservedProducts), updatedAt: Date.now() }));
  }

  function shareTasks() {
    if (!currentPlanningScopeAllowed()) return;
    const picking = (i: number) => (treePicking[i] ?? []).map((line) => `\n  ${treePickingPhrase(line)}`).join('');
    const text = `🌱 Production plan tasks\n${monthLabel(currentMonth)}: ${taskSentence(currentTasks)}${picking(0)}\n${monthLabel(nextMonth)}: ${taskSentence(nextTasks)}${picking(1)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  }

  function openPicker(bedId: string) {
    if (!currentPlanningScopeAllowed() || legacyAddBlocked(bedId)) return;
    setEditingPlantingId(null);
    setPickerBedId(bedId);
    setPickerSearch('');
    setPickerCrop(null);
    setPickerFraction(1);
    setPickerExisting(false);
    setPickerVariety('');
  }
  // Reopens the same picker pre-filled with an existing planting's values —
  // the crop is already set so the modal opens straight on the detail view
  // (the crop-search list only shows when pickerCrop is null), skipping the
  // "pick a crop" step. confirmAdd below detects editingPlantingId and
  // updates in place instead of creating a new planting.
  function openEditPicker(p: Planting) {
    if (!currentPlanningScopeAllowed() || hasGrowerCycleMarker(p) || legacyAddBlocked(p.bedId)) return;
    const crop = cropByKey(p.cropKey);
    if (!crop) return;
    setEditingPlantingId(p.id);
    setPickerBedId(p.bedId);
    setPickerSearch('');
    setPickerCrop(crop);
    setPickerMonth(p.sowMonth);
    setPickerFraction(p.areaFraction ?? 1);
    setPickerExisting(!!p.existing);
    setPickerVariety(p.variety ?? '');
  }
  // A gap-fill suggestion opens the ordinary picker already filled in, so the farmer sees the
  // same sowing-window note and overlap warning as any other planting before it is added.
  function planGapFill(s: GapFillSuggestion) {
    if (!currentPlanningScopeAllowed()) return;
    openPicker(s.bed.id);
    setPickerCrop(s.crop);
    setPickerMonth(s.sowMonth);
    setPickerFraction(s.areaFraction);
  }
  function closePicker() {
    setPickerBedId(null);
    setPickerCrop(null);
    setEditingPlantingId(null);
  }
  function pickCrop(crop: CropDef) {
    setPickerCrop(crop);
    setPickerVariety('');
    setPickerMonth(nextValidSowMonth(crop, pattern, currentMonth));
    // Space-hungry crops default to their own whole bed rather than a split —
    // the recommendation is enforced as a sane default, not a hard block.
    setPickerFraction(isSpaceHungry(crop) ? 1 : pickerFraction);
  }
  function confirmAdd() {
    if (!currentPlanningScopeAllowed() || !pickerBedId || !pickerCrop) return;
    if (pickerCrop.timingVerified === false || legacyAddBlocked(pickerBedId)) return;
    if (editingPlantingId) {
      updatePlanting(editingPlantingId, pickerCrop.key, pickerMonth, pickerFraction, pickerExisting, pickerVariety);
    } else {
      addPlanting(pickerBedId, pickerCrop.key, pickerMonth, pickerFraction, pickerExisting, pickerVariety);
    }
    closePicker();
  }
  // Overlap warning: which OTHER crops are already holding this bed over the
  // same months, and how much of it they hold — a soft nudge, never a block.
  //
  // This used to be computed for the fraction picker and rendered inside it,
  // so the DEFAULT whole-bed add (which shows no fraction picker) got no
  // capacity feedback at all: the farmer only found out later, from the
  // benchmark card's "Resolve overlapping bed space". It now runs for every
  // share, whole bed included, and is rendered outside that branch.
  const pickerOverlapWarning = useMemo(() => {
    if (!pickerBedId || !pickerCrop) return null;
    // The reservation edge: the bed is committed from the printed earliest
    // field-entry month (see TRANSPLANT_BED_RESERVED_FROM_MONTHS).
    const entry = bedEntryMonth(pickerMonth, pickerCrop);
    const harvest = harvestEndMonthForCrop(pickerMonth, pickerCrop);
    // Exclude the planting being edited from its own overlap check — otherwise
    // editing would always see itself as "already committed" on this bed.
    const candidate = restampEditedOnce({
      ...legacyPlantings.find(p => p.id === editingPlantingId),
      id: editingPlantingId ?? '', bedId: pickerBedId, cropKey: pickerCrop.key, sowMonth: pickerMonth,
      areaFraction: pickerFraction < 1 ? pickerFraction : undefined, existing: pickerExisting || undefined,
    }, currentYear, currentMonth);
    return bedOverlapWarning(
      pickerBedId, entry, harvest, pickerFraction, plantings, editingPlantingId ?? undefined,
      { now: { year: currentYear, month: currentMonth }, candidate },
    );
  }, [pickerBedId, pickerCrop, pickerMonth, pickerFraction, pickerExisting, plantings, legacyPlantings, editingPlantingId, currentYear, currentMonth]);
  const pickerHasUnverifiedTiming = useMemo(() =>
    pickerBedId
      ? bedHasUnverifiedTiming(pickerBedId, plantings, editingPlantingId ?? undefined)
      : false,
  [pickerBedId, plantings, editingPlantingId]);

  const loading = design === undefined || plan === null || !mounted;
  const proposalPlanner = useRef({ plan, pattern, canJudgeSavedSowings, planSaveConflict });
  proposalPlanner.current = { plan, pattern, canJudgeSavedSowings, planSaveConflict };
  const proposalSampleRevision = useRef(0);
  useEffect(() => {
    const change = () => { proposalSampleRevision.current += 1; };
    window.addEventListener(SAMPLE_MODE_EVENT, change);
    return () => window.removeEventListener(SAMPLE_MODE_EVENT, change);
  }, []);

  function prepareCropProposal(proposal: AssistantCropProposal, owner: string): CropProposalOperation {
    const base = planWriteBase.current;
    if (!plan || !base || loading || planSaveFailed || planSaveConflict || base.sample || base.owner !== owner
      || growerOwner !== owner || growerSample || !growerActorIsCurrent()) {
      return { error: 'Open the signed-in garden in a tab that can save to Crop Planner, then try again.' };
    }
    if (canvasSiteParam !== proposal.siteId || !currentPlanningScopeAllowed()) {
      return { error: 'This proposal needs its saved garden and a confirmed South African planning basis.' };
    }
    if (!canJudgeSavedSowings || pattern !== proposal.calendar) {
      return { error: 'This proposal needs the same supported sowing calendar as your planner. Check the calendar for this garden and ask your assistant to update the proposal if needed.' };
    }
    const planKey = JSON.stringify(plan);
    if (base.planKey !== planKey || !cropPlanWriteAdmissionMatches(base.admission, planKey, base.token)
      || base.token === null || cropPlanWriteToken() !== base.token) {
      return { error: 'A plan edit or storage check is still pending. Check that your current plan is saved before trying again.' };
    }

    const findSite = () => readPlacesForPhaseObservation().find(place => canvasSiteIdForPlace(place) === proposal.siteId);
    const site = findSite();
    const targetIds = new Set(proposal.rows.map(row => row.bedId));
    const drawing = readCropProposalDrawing(proposal.siteId, owner, targetIds);
    if (!drawing || !site || site.name !== proposal.siteName || JSON.stringify(drawing.beds) !== JSON.stringify(beds)
      || proposalCloudDesignOwner.current !== owner || !myDesignsList || myDesignsList.some(row => row.owner_id === owner
        && computeDesignBeds(designStateFromCloudRow(row)).some(bed => targetIds.has(bed.id)))) {
      return { error: 'The proposed beds could not be matched to the saved drawing on this device. Open this garden in Design Studio and check the beds.' };
    }
    if (proposal.rows.some(row => legacyAddBlocked(row.bedId))) {
      return { error: 'Crop Planner needs to review saved grower records before it can add these plantings.' };
    }
    const reviewTime = new Date();
    const sampleRevision = proposalSampleRevision.current;
    const prepared = prepareAssistantCropProposal(proposal, plan, beds, reviewTime);
    if (prepared.status === 'held') {
      const reason = {
        bed: 'At least one planting needs a different growing area or bed share.',
        calendar: 'At least one sowing month is outside the verified window for this calendar.',
        overlap: 'At least one planting would overlap saved crops and exceed the space in its bed.',
        duplicate: 'At least one of these plantings is already in your plan.',
        unverified: 'At least one crop or saved planting needs its timing or bed share checked.',
      }[prepared.reason];
      return { error: reason };
    }
    if (!cropPlanWriteCandidateIsLossless(prepared.book)) {
      return { error: 'Crop Planner could not preserve every saved record in this plan. Review the saved plan first.' };
    }
    const isCurrent = () => {
      const now = new Date();
      const live = proposalPlanner.current;
      if (now.getTime() >= proposal.expiresAt || now.getFullYear() !== reviewTime.getFullYear()
        || now.getMonth() !== reviewTime.getMonth() || proposalSampleRevision.current !== sampleRevision
        || live.plan !== plan || live.planSaveConflict
        || !live.canJudgeSavedSowings || live.pattern !== proposal.calendar
        || !growerActorIsCurrent() || planWriteBase.current !== base || !currentPlanningScopeAllowed()
        || !cropPlanWriteAdmissionMatches(base.admission, planKey, base.token) || cropPlanWriteToken() !== base.token) return false;
      const currentSite = findSite();
      const currentDrawing = readCanvasSourceReceipt(proposal.siteId, { requireLosslessJson: true });
      const calendar = sowingCalendarInUse({ chosen: sowingCalendarChoiceFor(plan, proposal.siteId), site: siteClimate,
        observedFrost: loadSurvey(proposal.siteId)?.productionConditions?.frost, reference: mapPattern });
      return currentSite?.id === site.id && currentSite.name === proposal.siteName
        && currentDrawing.status === 'ready' && currentDrawing.ownerUid === owner
        && !currentDrawing.sample && currentDrawing.revision === drawing.revision
        && calendar.pattern === proposal.calendar && calendarCanJudgeSavedSowings(calendar.basis, true);
    };
    return {
      geometry: drawing.geometry, isCurrent,
      commit: () => {
        if (!isCurrent() || readCropProposalDrawing(proposal.siteId, owner, targetIds)?.revision !== drawing.revision) return false;
        if (saveTimer.current) clearTimeout(saveTimer.current);
        const receipt = saveCropPlanWithReceipt({ ...prepared.book, updatedAt: Date.now() }, { writeIsCurrent: isCurrent });
        setPlanSaveFailed(!receipt.saved);
        if (!receipt.saved) return false;
        const confirmed = loadCropPlanWithWriteAdmission();
        const confirmedKey = JSON.stringify(confirmed.book);
        if (confirmed.token === receipt.token && cropPlanWriteAdmissionMatches(confirmed.admission, confirmedKey, receipt.token)
          && growerActorIsCurrent() && planWriteBase.current === base) {
          pushPlanHistory();
          planWriteBase.current = { ...base, token: confirmed.token, admission: confirmed.admission, planKey: confirmedKey };
          setPlan(confirmed.book);
        } else setPlanSaveConflict(true);
        return true;
      },
    };
  }

  const cropSharePlaces = canvasSite ? countryPlaces.filter(place => canvasSiteIdForPlace(place) === canvasSite) : [];
  const cropSharePlace = cropSharePlaces.length === 1 ? cropSharePlaces[0] : null;
  const cropShareNursery = allowCataloguePlanning && !hasOwnRecords && beds.length > 0;
  const cropShareProjection = allowCataloguePlanning && !hasOwnRecords && (beds.length > 0 || includeTrees && canvasTrees.length > 0);
  const cropShareBuyerPlan = !!canvasSite && plan?.harvestTargets?.some(target => target.siteId === canvasSite) === true;
  const cropDeviceShare = !loading && canvasSite && cropSharePlace && growerOwner && !growerSample && (
    <CropShareSelection key={JSON.stringify([growerOwner, canvasSite, cropSharePlace.id, lang, cropShareNursery, cropShareProjection, cropShareBuyerPlan])}
      lang={lang} siteId={canvasSite} placeId={cropSharePlace.id} siteName={cropSharePlace.name}
      allowNursery={cropShareNursery} allowProjection={cropShareProjection} allowBuyerPlan={cropShareBuyerPlan}
      capture={additionalSections => {
        const receipt = readCurrentGrowerBook();
        if (receipt.status !== 'ready' || planSaveFailed || !myDesignsList) return null;
        const otherDesignBedIds = myDesignsList.filter(row => row.owner_id === growerOwner)
          .flatMap(row => computeDesignBeds(designStateFromCloudRow(row)).map(bed => bed.id));
        return captureAssistantCropSnapshot({
          owner: growerOwner, siteId: canvasSite, placeId: cropSharePlace.id, siteName: cropSharePlace.name,
          planToken: receipt.token, renderedBeds: beds, otherDesignBedIds, startMonth: currentMonth, startYear: currentYear,
          calendar: allowCataloguePlanning ? exportMeta.siteLine : null,
          planningFingerprint: planningSupport.fingerprint, allowSchedule: !hasOwnRecords,
          additionalSections,
          projectionBasis: { includeTrees, trees: includeTrees ? canvasTrees : [], choices: includeTrees ? treeSeasons : {} },
          isCurrent: () => receipt.isCurrent?.() === true && planningScopeRef.current.key === planningScopeKey,
        });
      }} />
  );
  const greenHorizonProduction = getSampleWorkspace() === 'green-horizon'
    && productionSiteId === buildGreenHorizonLettuceTarget().siteId
    ? <GreenHorizonProductionPlan siteId={productionSiteId} beds={beds} plan={plan} source={selectedGrowerSource}
      fulfilmentSave={{ context: harvestSaveContext, onSave: saveHarvestTargets }} /> : null;
  // The chosen sample lives in this tab. The first client render must use
  // the same heading and update controls as the server until it mounts.
  const rivierUitsigPractice = mounted && getSampleWorkspace() === 'rivier-uitsig' && productionSiteId === RIVIER_UITSIG_SITE_ID
    ? buildRivierUitsigPlanningDraft() : undefined;
  const rivierUitsigProduction = productionSiteId && rivierUitsigPractice
    ? <GreenHorizonProductionPlan siteId={productionSiteId} beds={beds} plan={plan} source={selectedGrowerSource}
      rivierPractice={rivierUitsigPractice} /> : null;
  const checkedGrowerCycleContext: GrowerCycleContext | null = selectedGrowerSource ? {
    scope: growerScope,
    beds: selectedGrowerSource.beds,
    geometryFingerprint: selectedGrowerSource.geometryFingerprint,
    provisionalContext: createProvisionalCycleContext(selectedGrowerSource, growerConditions, new Date().toISOString()),
  } : null;
  const weeklyTargets = !growerSample && growerScope?.kind === 'mapped-site'
    ? plan?.harvestTargets?.filter(target => target.siteId === productionSiteId) ?? [] : [];
  const weeklyProduction = !growerSample && productionSiteId && growerScope?.kind === 'mapped-site' && plan
    ? <GrowerWeeklyProduction siteId={growerScope.siteId} targetSiteId={productionSiteId} beds={beds} targets={weeklyTargets} plantings={plan.plantings}
      availability={reviewedAvailability?.source === selectedGrowerSource
        && reviewedAvailability.revision === growerWorkflow.contextRevision ? reviewedAvailability.periods : undefined}
      cycles={weeklyAcceptedCycles(growerScope.siteId, plan.plantings, checkedGrowerCycleContext, productionSiteId)}
      fulfilmentSave={{ context: harvestSaveContext, onSave: saveHarvestTargets }} /> : null;
  const growerPlanningPanel = <>
    {weeklyProduction}
    <SavedGrowerRows rows={markedPlantings} wholeBookRows={plan?.plantings ?? []} context={checkedGrowerCycleContext} onExport={exportSavedGrowerRecord} />
    {productionSiteId && growerScope?.kind === 'mapped-site' && <HarvestTargetsPanel
      key={`own-targets:${productionSiteId}:${growerScopeKey}`} basis="own-records" siteId={productionSiteId}
      targets={plan?.harvestTargets ?? []} beds={beds} plantings={plantings} pattern={pattern} climate={{}}
      saveContext={harvestSaveContext} onTargets={saveHarvestTargets}
      onSaveTargets={saveHarvestTargets} onAccept={() => {}} />}
    <ProvisionalCropPreview sample={growerSample} ownerKey={`${growerOwner}:${growerSample}`} scope={growerScope}
      sitePoint={hasSiteCoords && getSampleWorkspace() !== 'rivier-uitsig' ? { latitude: siteLat!, longitude: siteLon! } : null}
      policyFingerprint={planningSupport.fingerprint}
      onClimateChanged={() => setProvisionalClimateRevision(value => value + 1)}
      source={selectedGrowerSource} actorIsCurrent={growerActorIsCurrent}
      sourceName={growerScope?.kind === 'mapped-site'
        ? countryPlaces.filter(place => siteCountry.placeIds.includes(place.id)).map(place => place.name.trim()).filter(Boolean).join(' / ')
        : design?.title || design?.bgSite?.name}
      countryCode={siteCountry.status === 'confirmed' ? siteCountry.context?.countryCode ?? null : null}
      agriculturalRegionReference={siteCountry.status === 'confirmed' ? siteCountry.context?.agriculturalRegionReference ?? null : null}
      contextRevision={`${growerWorkflow.contextRevision}:${planningSupport.fingerprint}:${provisionalClimateRevision}`}
      checking={growerWorkflow.checking} onRefresh={growerWorkflow.onRefresh} onCheckSource={growerWorkflow.onCheckPreviewSource}
      profiles={plan?.growerPlanningProfiles ?? []} onSaveProfile={saveProvisionalProfile} />
    <GrowerPlanningPanel scope={growerScope}
      beds={selectedGrowerSource?.beds ?? (canvasSite || design ? [] : designBeds)}
      measuredAreas={selectedGrowerSource?.measuredAreas} measurementsFingerprint={selectedGrowerSource?.geometryFingerprint ?? null}
      measurementsRequired={!!canvasSite || !!design} measurementsReady={!!selectedGrowerSource}
      checkingMeasurements={growerWorkflow.checking} onCheckMeasurements={growerWorkflow.onRefresh}
      profiles={plan?.growerPlanningProfiles ?? []} onSaveProfiles={saveGrowerProfiles} />
    <GrowerAutoPlanPanel key={`own-review:${growerScopeKey}:${productionSiteId}`} scope={growerScope}
      source={growerWorkflow.source} sourceName={placeName || designTitle} sourceIssue={growerWorkflow.sourceIssue}
      checking={growerWorkflow.checking} contextRevision={growerWorkflow.contextRevision}
      targets={plan?.harvestTargets ?? []} targetSiteId={productionSiteId} profiles={plan?.growerPlanningProfiles ?? []}
      rivierPractice={!!rivierUitsigPractice}
      practiceDraft={rivierUitsigPractice ?? (getSampleWorkspace() === 'green-horizon' && productionSiteId === buildGreenHorizonLettuceTarget().siteId
        ? buildGreenHorizonPlanningDraft() : undefined)}
      weeklyPracticeDraft={getSampleWorkspace() === 'green-horizon' && productionSiteId === buildGreenHorizonLettuceTarget().siteId
        ? buildGreenHorizonWeeklyPracticeDraft() : undefined}
      onRefresh={growerWorkflow.onRefresh} onReview={growerWorkflow.onReview}
      onReviewAvailability={setReviewedAvailability}
      onAccept={growerWorkflow.onAccept} acceptance={growerWorkflow.acceptance}
      nurseryReview={review => growerWorkflow.source && <GrowerNurseryReviewPanel review={review}
        source={growerWorkflow.source} settings={plan?.nursery} contextRevision={growerWorkflow.contextRevision}
        onCheckCurrent={growerWorkflow.onCheckCurrent} sample={growerSample} />} />
    <SavedGrowerNurseryReviewPanel key={`saved-nursery:${growerOwner}:${growerSample}:${growerScopeKey}:${productionSiteId}`}
      review={growerWorkflow.savedNurseryReview} checking={growerWorkflow.savedNurseryChecking}
      settings={plan?.nursery} contextRevision={growerWorkflow.contextRevision} sample={growerSample}
      onRefresh={growerWorkflow.onReadSavedNursery} onCheckCurrent={growerWorkflow.onCheckSavedNurseryCurrent}
      onCheckBindingCurrent={growerWorkflow.onCheckSavedNurseryBindingCurrent}
      onSaveReferences={growerWorkflow.onSaveNurseryBatchReferences}
      onRecordSowing={growerWorkflow.onRecordNurserySowing}
      onRecordProgress={growerWorkflow.onRecordNurseryProgress}
      onRecordFieldPlanting={growerWorkflow.onRecordNurseryFieldPlanting} />
  </>;

  // The planner view had no h1. The site picker, the invalid-link notice and the country hold each
  // render their own, so the header title is the page heading only when none of those is on screen.
  const TitleTag = !invalidCanvasSite && !needsSitePicker && allowCataloguePlanning ? 'h1' : 'span';
  // The global h1 rule adds tight letter-spacing and the tag brings margins; the title must look
  // exactly as the span drew it.
  const TITLE_RESET: CSSProperties = { margin: 0, letterSpacing: 'inherit' };

  return (
    // Every surface on this screen now reads the per-theme tokens (--bg-0 page,
    // --bg-1 cards, --bg-2 insets) instead of the hard-coded light hex this screen
    // used to carry, so earth/slate and light/dark all resolve correctly. Text
    // colour is still pinned at the root rather than left to inherit: a child that
    // names no colour of its own falls back to var(--text-primary) here rather than
    // whatever the body happens to inherit, so it can't go invisible the way the
    // Auto-suggest crop names once did against a dark theme.
    <div className="flex flex-col overflow-hidden" style={{ height: '100dvh', background: 'var(--bg-0)', color: 'var(--text-primary)' }}>
      {planSaveConflict && <p role="alert" className="flex-shrink-0 border-b border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-sm text-[var(--text-primary)]">
        The saved plan changed or could not be checked. Its display may omit stored data. Further changes have not been saved. Reopen and review the saved records before continuing.
      </p>}
      {/* AUTOSAVE FAILED — above the header, because everything below it is now unsaved work.
          It stays until a later autosave succeeds; there is no dismiss, since dismissing it would
          not save anything and the farmer would be back to believing the plan is stored. */}
      {planSaveFailed && (
        <div
          role="alert"
          className="flex-shrink-0 px-3 md:px-5 py-2"
          style={{ background: '#9A3412', color: '#FDF3EC', fontSize: 12.5, lineHeight: 1.35 }}
        >
          <strong>Not saving.</strong> This phone has no space left, so changes to your production plan
          are not being kept. Free up space — your plan is still on screen until you close it.
        </div>
      )}
      {/* Header */}
      <header className="flex-shrink-0 flex items-center px-3 md:px-5 gap-2 md:gap-3 overflow-x-auto" style={{ height: 56, background: 'var(--bg-1)', borderBottom: '1px solid var(--border)' }}>
        <RegisterInFlowBack />
        <MenuButton />
        <Link
          href="/home"
          aria-label={cropUi(lang, 'Home', 'Ikhaya')}
          title={cropUi(lang, 'Home', 'Ikhaya')}
          className="flex-shrink-0 flex items-center justify-center"
          // 44x44 hit area (house touch rule) around the same 34px drawn button.
          style={{ width: 44, height: 44, color: 'var(--text-secondary)', textDecoration: 'none' }}
        >
          <span className="flex items-center justify-center rounded-xl" style={{ width: 34, height: 34, background: 'rgba(32,25,15,0.06)', border: '1px solid var(--border)' }}>
            <Home size={16} strokeWidth={1.7} />
          </span>
        </Link>
        {!simple && (
          <Link
            href={designHref}
            aria-label={cropUi(lang, 'Back to design', 'Buyela ekwakhiweni')}
            className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-display"
            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-primary)', textDecoration: 'none' }}
          >
            ‹ {cropUi(lang, 'Back to design', 'Umklamo')}
          </Link>
        )}
        {!canvasSite && myDesignsList && myDesignsList.length > 0 && (
          <button
            onClick={() => setSwitchingSite(true)}
            className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-display"
            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-primary)', cursor: 'pointer' }}
            title={cropUi(lang, "Switch to a different design's production plan", 'Shintshela ohlelweni lokukhiqiza lomunye umklamo')}
          >
            ‹ {cropUi(lang, 'All production plans', 'Zonke izinhlelo zokukhiqiza')}
          </button>
        )}
        {canvasSite && ((myDesignsList?.length ?? 0) + studioChoices.length > 1) && (
          // On a Studio-canvas plan the picker can't render in place (beds are
          // pinned to ?canvasSite), so "All crop plans" goes through ?switch=1 —
          // a bare URL with the fallback held back and the picker forced open.
          <Link
            href="/facilitator/crops?switch=1"
            className="flex-shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-display"
            style={{ background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-primary)', textDecoration: 'none' }}
            title={cropUi(lang, "Switch to a different design's production plan", 'Shintshela ohlelweni lokukhiqiza lomunye umklamo')}
          >
            ‹ {cropUi(lang, 'All production plans', 'Zonke izinhlelo zokukhiqiza')}
          </Link>
        )}
        <div className="w-px h-5 flex-shrink-0" style={{ background: 'var(--border)' }} />
        {!canvasSite && myDesignsList && myDesignsList.length > 0 ? (
          <TitleTag className="flex-shrink-0 min-w-0" style={TITLE_RESET}>
          <button
            onClick={() => setSwitchingSite(true)}
            className="flex-shrink-0 flex items-center gap-1.5 min-w-0"
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, textAlign: 'left' }}
          >
            <div className="flex flex-col min-w-0">
              <span className="font-display font-semibold" style={{ fontSize: 'clamp(15px, 1.15vw, 18px)', color: 'var(--text-primary)' }}>{cropUi(lang, 'Production plan', 'Uhlelo lokukhiqiza')}</span>
              <span className="font-sans truncate" style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 220 }}>{designTitle}</span>
            </div>
            <ChevronDown size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          </button>
          </TitleTag>
        ) : (
          <div className="flex flex-col min-w-0 flex-shrink-0">
            <TitleTag className="font-display font-semibold" style={{ ...TITLE_RESET, fontSize: 'clamp(15px, 1.15vw, 18px)', color: 'var(--text-primary)' }}>{cropUi(lang, 'Production plan', 'Uhlelo lokukhiqiza')}</TitleTag>
            <span className="font-sans truncate" style={{ fontSize: 11, color: 'var(--text-muted)', maxWidth: 220 }}>
              {rivierUitsigPractice ? 'Rivier Uitsig' : canvasSite ? cropUi(lang, 'Plants and housing from your map', 'Izitshalo nezindlu zezilwane ezisemephini yakho') : designTitle}
            </span>
          </div>
        )}
        <div className="flex-1" />
        {!simple && beds.length > 0 && (
          <button
            onClick={() => setShowBedCheck((v) => !v)}
            className="flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-sans font-semibold"
            title={cropUi(lang, 'Check the beds and plots this plan is using — count, sizes and where they came from', 'Hlola imibhede namapuloti asetshenziswa yilolu hlelo — inani, ubukhulu nomthombo')}
            style={{
              fontSize: 12, cursor: 'pointer',
              background: showBedCheck ? '#1F4D2B' : 'var(--bg-2)',
              color: showBedCheck ? '#F7F2E9' : 'var(--text-secondary)',
              border: `1px solid ${showBedCheck ? '#1F4D2B' : 'var(--border)'}`,
            }}
          >
            <Ruler size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> {beds.filter((b) => b.kind !== 'plot').length} beds{beds.some((b) => b.kind === 'plot') ? ` · ${beds.filter((b) => b.kind === 'plot').length} plots` : ''}
          </button>
        )}
        {!simple && <LessonLink id="crops:planner" label={cropUi(lang, 'Learn', 'Funda')} />}
        {!simple && allowCataloguePlanning && (calendarBasis === 'sample-farm' ? (
          <span
            className="flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-sans"
            title="The sample farm's sowing calendar is part of the sample. It is not read from climate records."
            style={{ fontSize: 13, background: 'rgba(31,77,43,0.08)', color: 'var(--color-forest-800)', border: '1px solid rgba(31,77,43,0.18)' }}
          >
            <patternMeta.Icon size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> {calendarLabel} · set for the sample farm
          </span>
        ) : calendarBasis === 'grower-choice' ? (
          <span
            className="flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-sans"
            title="You chose this sowing calendar in Auto-suggest a plan"
            style={{ fontSize: 13, background: 'rgba(31,77,43,0.08)', color: 'var(--color-forest-800)', border: '1px solid rgba(31,77,43,0.18)' }}
          >
            <patternMeta.Icon size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> {calendarLabel} · chosen by you
          </span>
        ) : climateSource === 'site' ? (
          <span
            className="flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-sans"
            title="Sowing calendar derived from satellite climate records (NASA POWER / ERA5) for this site's own coordinates"
            style={{ fontSize: 12, background: 'rgba(31,77,43,0.08)', color: 'var(--color-forest-800)', border: '1px solid rgba(31,77,43,0.18)' }}
          >
            <patternMeta.Icon size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> {calendarLabel} · satellite records for this site
          </span>
        ) : region ? (
          <span
            className="flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-sans"
            title={siteClimateMissingNote(climateMissing, region.name)}
            style={{ fontSize: 12, background: 'rgba(31,77,43,0.08)', color: 'var(--color-forest-800)', border: '1px solid rgba(31,77,43,0.18)' }}
          >
            <patternMeta.Icon size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> {calendarLabel} · nearest reference: {region.name} (fallback)
          </span>
        ) : (
          <span className="flex-shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-sans" style={{ fontSize: 12, background: 'var(--bg-2)', color: 'var(--text-muted)', border: '1px solid var(--border)' }}>
            <patternMeta.Icon size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> No site set · assuming {calendarLabel.toLowerCase()}
          </span>
        ))}
      </header>

      {!rivierUitsigPractice && <div className="flex-shrink-0 px-3 md:px-5 py-2 font-sans" style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--text-secondary)', background: 'var(--bg-1)', borderBottom: '1px solid var(--border)' }}>
        Vegetables and staples · Fruit, nuts &amp; berries · Animal products. Housing is listed. Use the site survey for animal numbers and care checks.
      </div>}

      {lang === 'zu' && (
        <div role="note" className="flex-shrink-0 px-3 md:px-5 py-2" style={{ background: 'rgba(192,122,30,0.08)', borderBottom: '1px solid rgba(154,96,24,0.3)', color: 'var(--text-secondary)', fontSize: 12, lineHeight: 1.45 }}>
          <strong>IsiZulu draft · Isaziso senguqulo yesiZulu esalungiswa.</strong> This interface draft has not been reviewed by a fluent isiZulu speaker. Crop names, planting times, climate and price assumptions, and task instructions remain in English pending source and local farming review. Amagama ezitshalo, izikhathi zokutshala, isimo sezulu, amanani nemiyalelo yemisebenzi kuseNgisini kuze kubuyekezwe imithombo nolwazi lwezolimo lwendawo.
        </div>
      )}

      {/* Bed check — "button or clicker... to verify number and size" (Rory, 2026-08-03).
          Reads the SAME beds array the plan itself uses, so what it lists is by
          construction what the engine plans over — no separate lookup to drift. */}
      {showBedCheck && beds.length > 0 && (
        <div className="flex-shrink-0 px-4 py-3" style={{ background: 'var(--bg-1)', borderBottom: '1px solid var(--border)' }}>
          <div className="font-sans mb-2" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            This plan grows on{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {beds.filter((b) => b.kind !== 'plot').length} bed{beds.filter((b) => b.kind !== 'plot').length === 1 ? '' : 's'}
              {beds.some((b) => b.kind === 'plot') ? ` and ${beds.filter((b) => b.kind === 'plot').length} staple plot${beds.filter((b) => b.kind === 'plot').length === 1 ? '' : 's'}` : ''}
            </strong>{' '}
            — {beds.reduce((s, b) => s + b.areaM2, 0).toFixed(1)} m² of growing space
            {canvasSite ? ', traced in your Design Studio map. Resize or add beds there and they update here.' : '.'}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {beds.map((b) => (
              <span
                key={b.id}
                className="font-mono inline-flex items-center gap-1 px-2 py-1 rounded-lg"
                style={{ fontSize: 11, color: 'var(--text-primary)', background: 'var(--bg-1)', border: `1px solid ${b.kind === 'plot' ? 'rgba(192,122,30,0.35)' : 'var(--border)'}` }}
              >
                {b.kind === 'plot' ? <Wheat size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> : <Sprout size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} />} {b.label} · {b.areaM2.toFixed(1)} m²
                {b.minDimM !== undefined ? ` · ${b.minDimM.toFixed(1)}m wide` : ''}
              </span>
            ))}
          </div>
        </div>
      )}

      {rivierUitsigPractice
        ? <details className="flex-shrink-0 px-3 text-xs md:px-5"><summary className="cursor-pointer py-1">Practice workspace · Site updates</summary><SavedSiteUpdates cropPlanner onPlaces={refreshCountryPlaces} /></details>
        : <SavedSiteUpdates cropPlanner onPlaces={refreshCountryPlaces} />}
      {countrySaveNotice?.siteId === surveySiteId && <p role={countrySaveNotice.rejected ? 'alert' : 'status'} className="flex-shrink-0 px-3 py-2 font-sans text-sm md:px-5">{countrySaveNotice.message}</p>}
      <AssistantCropProposalReview siteId={canonicalCoordinateSiteId(canvasSiteParam)} beds={beds} prepare={prepareCropProposal} />
      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <span className="font-display text-sm" style={{ color: 'var(--text-muted)' }}>{cropUi(lang, 'Loading production plan…', 'Kulayishwa uhlelo lokukhiqiza…')}</span>
        </div>
      ) : invalidCanvasSite ? (
        <section className="flex-1 overflow-y-auto p-5 font-sans" aria-label="Invalid site link">
          <CropPlanStorageNotice />
          <h1 className="font-display text-xl font-semibold">This site link is not valid</h1>
          <p className="mt-2">Open a saved mapped site to plan its crops. No other site’s planning context has been substituted.</p>
          <Link href="/facilitator/crops?switch=1" className="mt-3 inline-block underline">Choose a saved site</Link>
        </section>
      ) : needsSitePicker ? (
        <div className="flex-1 overflow-y-auto py-7 px-4">
          <div className="mx-auto w-full" style={{ maxWidth: 760 }}>
            <CropPlanStorageNotice />
            <div className="flex items-start justify-between gap-3">
              <h1 className="font-display font-semibold" style={{ fontSize: 'clamp(19px, 1.7vw, 23px)', color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>{cropUi(lang, 'Which site are you planning?', 'Uhlela siphi isiza?')}</h1>
              {chosenDesignId !== null && (
                <button
                  onClick={() => setSwitchingSite(false)}
                  aria-label={cropUi(lang, 'Cancel', 'Khansela')}
                  className="flex-shrink-0 flex items-center justify-center rounded-full"
                  style={{ width: 28, height: 28, background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <p className="font-sans mb-4" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              {/* Zero IS reachable — arriving with ?switch=1 opens the picker before any
                  design exists — and "0 saved designs. Each one is drawn…" was nonsense
                  in exactly the moment a farmer most needs telling what to do next. */}
              {cloudCards.length + studioCards.length === 0
                ? cropUi(lang, 'No saved designs yet. Draw your beds in the Design Studio and this is where they will appear.', 'Azikho izakhiwo ezilondoloziwe okwamanje. Dweba imibhede yakho ku-Design Studio; izovela lapha.')
                : cloudCards.length + studioCards.length === 1
                  ? 'One saved design — here is what is on it.'
                  : `${cloudCards.length + studioCards.length} ${cropUi(lang, 'saved designs. Each one is drawn as it sits on the ground.', 'imiklamo elondoloziwe. Ngayinye iboniswa njengoba injalo emhlabeni.')}`}
            </p>

            <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))' }}>
              {cloudCards.map((c) => (
                <SiteCard
                  key={c.id}
                  title={c.title}
                  plan={c.plan}
                  bedCount={c.bedCount}
                  plotCount={0}
                  areaM2={c.areaM2}
                  source={c.savedLabel ? `Saved design · ${c.savedLabel}` : 'Saved design'}
                  tag={duplicateTitles.has(c.title) && !c.savedLabel ? 'this device' : null}
                  onClick={() => chooseSite(c.id)}
                />
              ))}
              {studioCards.map((c) => (
                <SiteCard
                  key={c.siteId}
                  title={c.title}
                  plan={c.plan}
                  bedCount={c.bedCount}
                  plotCount={c.plotCount}
                  areaM2={c.areaM2}
                  source="Design Studio map"
                  tag={duplicateTitles.has(c.title) ? c.coordLabel : null}
                  href={`/facilitator/crops?canvasSite=${encodeURIComponent(c.siteId)}`}
                  onClick={() => setSwitchingSite(false)}
                />
              ))}
            </div>

            <button
              onClick={() => chooseSite('local')}
              className="w-full mt-3 px-4 py-3 rounded-xl text-left font-sans transition-all"
              style={{ background: 'transparent', border: '1px dashed var(--border)', color: 'var(--text-muted)', fontSize: 13 }}
            >
              {cropUi(lang, 'Or use the design already open on this device', 'Noma sebenzisa umklamo ovuliwe kule divayisi')}
            </button>
          </div>
        </div>
      // An orchard, unresolved food layout or animal housing is still a production plan.
      // Requiring a crop bed here hid its confirmation controls and printed inventory.
      ) : !allowCataloguePlanning ? (
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full px-3 md:px-5 py-4" style={{ maxWidth: PAGE_MAX_WIDTH }}>
            <CropPlanStorageNotice />
            {cropDeviceShare}
            {greenHorizonProduction}
            {rivierUitsigProduction}
            {surveySiteId ? <SiteCountryPanel key={planningScopeKey} resolution={siteCountry} onSaved={refreshCountryPlaces} onDelivery={receiveCountrySaveNotice} />
              : <WorkspaceReferencePanel key={`reference:${planningWorkspaceId}`} workspaceId={planningWorkspaceId} reference={workspaceReference} onReference={saveWorkspaceReference} />}
            {!surveySiteId && !planningWorkspaceId && <button type="button" onClick={() => setUseVirtual(true)} className="mb-4 min-h-11 rounded-xl border border-[var(--border)] bg-[var(--bg-1)] px-4 py-2 font-sans">Try a virtual reference bed</button>}
            <PlannerSupportHold resolution={siteCountry} unmapped={!surveySiteId} beds={beds} plantings={plantings} />
            {growerPlanningPanel}
            {productionSiteId && <NurseryPlanPanel key={`nursery-equipment:${productionSiteId}`} siteId={productionSiteId}
              siteName={placeName || designTitle} settings={plan?.nursery} beds={beds} plantings={plantings}
              now={{ year: currentYear, month: currentMonth }} allowCatalogueForecast={false}
              saveContext={nurserySaveContext} onSettings={saveNurserySettings} />}
            <ProductionRecordsEditor key={productionSiteId ?? 'no-site'} products={productionSiteId ? recordProducts : []}
              dates={productionGraphInput.dates} productionRecords={siteProductionRecords} preservedProducts={sitePreservedProducts}
              onProductionRecordsChange={updateProductionRecords} onPreservedProductsChange={updatePreservedProducts} />
          </div>
        </div>
      ) : beds.length === 0 && canvasTrees.length === 0 && unidentifiedPlants.length === 0 && canvasAnimals.length === 0 ? (
        <div className="flex-1 overflow-y-auto"><div className="mx-auto w-full px-3 md:px-5 py-4" style={{ maxWidth: PAGE_MAX_WIDTH }}>
          <CropPlanStorageNotice />
          {cropDeviceShare}
          {greenHorizonProduction}
          {rivierUitsigProduction}
          {growerPlanningPanel}<EmptyState onVirtual={() => setUseVirtual(true)} designHref={designHref} />
        </div></div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full px-3 md:px-5 py-4" style={{ maxWidth: PAGE_MAX_WIDTH }}>
            <CropPlanStorageNotice />
            {cropDeviceShare}
            {greenHorizonProduction}
            {rivierUitsigProduction}
            {growerPlanningPanel}
            {surveySiteId ? <SiteCountryPanel key={planningScopeKey} resolution={siteCountry} onSaved={refreshCountryPlaces} onDelivery={receiveCountrySaveNotice} />
              : <WorkspaceReferencePanel key={`reference:${planningWorkspaceId}`} workspaceId={planningWorkspaceId} reference={workspaceReference} onReference={saveWorkspaceReference} />}
            {useVirtual && designBeds.length === 0 && (
              <div className="mb-3 px-3 py-2 rounded-xl font-sans" style={{ fontSize: 12, background: 'rgba(192,122,30,0.08)', border: '1px solid rgba(192,122,30,0.25)', color: 'var(--gold)' }}>
                Planning without a map — one virtual 10 m² bed.{' '}
                <Link href={designHref} style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}>{cropUi(lang, 'Place real beds on the Planting step', 'Faka imibhede yangempela esigabeni sokuTshala')}</Link> {cropUi(lang, 'to replace it.', 'ukuze uwushintshe.')}
              </div>
            )}

            {!simple && confirmingClear && legacyPlantings.length > 0 ? (
              <div
                className="flex items-center gap-2 mb-3 px-3 py-2 rounded-xl"
                style={{ background: 'rgba(179,58,58,0.06)', border: '1px solid rgba(179,58,58,0.3)' }}
              >
                <span className="font-sans flex-1" style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                  Clear {legacyPlantings.length} catalogue planting{legacyPlantings.length > 1 ? 's' : ''} shown here? Own dated records remain saved. You can undo once right after.
                </span>
                <button
                  onClick={clearAllPlantings}
                  className="px-4 py-2 rounded-xl font-display font-semibold flex-shrink-0"
                  style={{ fontSize: 13, background: '#B33A3A', border: '1px solid #B33A3A', color: '#FFFFFF', cursor: 'pointer' }}
                >
                  Yes, clear
                </button>
                <button
                  onClick={() => setConfirmingClear(false)}
                  className="px-4 py-2 rounded-xl font-display font-semibold flex-shrink-0"
                  style={{ fontSize: 13, background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}
                >
                  Keep
                </button>
              </div>
            ) : (
            <div className="flex gap-2 mb-3">
              <button
                onClick={openAutoSuggest}
                disabled={beds.length === 0 || hasOwnRecords}
                title={hasOwnRecords ? 'Own dated records need their checked reservations in the Task Planner.' : beds.length === 0 ? 'Add a vegetable bed or staple plot to auto-suggest crops.' : undefined}
                // min-h-11 (44px), not py-2.5: the padding made this 43px, one under the house tap rule. "Clear all" beside it stretches to match.
                className="flex-1 min-h-11 rounded-xl font-display font-semibold transition-all inline-flex items-center justify-center gap-1.5"
                style={{ fontSize: 14, background: '#1F4D2B', border: '1px solid #1F4D2B', color: '#F7F2E9', cursor: beds.length === 0 ? 'not-allowed' : 'pointer', opacity: beds.length === 0 ? 0.55 : 1 }}
              >
                <Sparkles size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> {cropUi(lang, 'Auto-suggest a plan', 'Phakamisa uhlelo ngokuzenzakalelayo')}
              </button>
              {!simple && planHistory.length > 0 && (
                <button
                  onClick={undoLastChange}
                  className="px-4 py-2.5 rounded-xl font-display font-semibold transition-all inline-flex items-center justify-center gap-1"
                  style={{ fontSize: 13, background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}
                  title={cropUi(lang, 'Undo the last change to this plan', 'Buyisela emuva ushintsho lokugcina kulolu hlelo')}
                >
                  <Undo2 size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> {cropUi(lang, 'Undo', 'Buyisela emuva')}
                </button>
              )}
              {!simple && legacyPlantings.length > 0 && (
                <button
                  onClick={() => setConfirmingClear(true)}
                  className="px-4 py-2.5 rounded-xl font-display font-semibold transition-all inline-flex items-center justify-center gap-1"
                  style={{ fontSize: 13, background: 'var(--bg-1)', border: '1px solid rgba(179,58,58,0.3)', color: 'var(--orange)', cursor: 'pointer' }}
                  title="Clear catalogue plantings shown here; own dated records remain saved"
                >
                  <Trash2 size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> {lang === 'zu' ? <span style={{ lineHeight: 1.1 }}>Sula konke<br/><small lang="en">Clear all</small></span> : 'Clear all'}
                </button>
              )}
            </div>
            )}
            {beds.length === 0 && <p className="font-sans mb-3" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Your mapped plants and animal housing are listed below. To plan vegetable or staple crops, <Link href={designHref} style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}>add a bed or plot in the Design Studio</Link>.
            </p>}

            {productionSiteId && beds.length > 0 && <HarvestTargetsPanel
              key={`harvest-targets:${productionSiteId}:${planningScopeKey}`}
              siteId={productionSiteId}
              targets={plan?.harvestTargets ?? []}
              nurserySettings={plan?.nursery}
              beds={beds} plantings={plantings} pattern={pattern}
              climate={{
                siteMonthlyTempC: siteClimate?.monthlyTempC,
                siteMonthlyRainMm: siteClimate?.monthlyRainMm,
                siteLatitude: siteClimate && hasSiteCoords ? siteLat : undefined,
                observedFrostMonths: siteSurvey?.productionConditions?.frost === 'yes' ? siteSurvey.productionConditions.frostMonths : undefined,
              }}
              saveContext={harvestSaveContext} onTargets={saveHarvestTargets}
              onSaveTargets={saveHarvestTargets}
              onAccept={(result) => {
                if (!currentPlanningScopeAllowed() || hasOwnRecords) return;
                const authoredMetadata = { rainPattern: pattern, planNotes: result.notes, planNotesAt: Date.now() };
                setPlan((previous) => {
                  if (previous?.plantings.some(p => beds.some(b => b.id === p.bedId) && hasGrowerCycleMarker(p))) return previous;
                  const base = previous ?? { version: 1 as const, plantings: [], updatedAt: Date.now() };
                  const savedIds = new Set(base.plantings.map((p) => p.id));
                  const additions = result.plantings.filter((p) => !savedIds.has(p.id));
                  if (additions.length === 0) return previous;
                  return stageSuggestedPlanHistory(previous, { ...base, ...authoredMetadata,
                    plantings: [...base.plantings, ...additions], updatedAt: Date.now() });
                });
              }}
            />}

            {productionSiteId && beds.length > 0 && <NurseryPlanPanel
              key={`nursery-plan:${productionSiteId}`}
              siteId={productionSiteId}
              siteName={placeName || designTitle}
              settings={plan?.nursery}
              showBuyingCalendar={!simple}
              beds={beds} plantings={plantings}
              now={{ year: new Date().getFullYear(), month: currentMonth }}
              saveContext={nurserySaveContext} onSettings={saveNurserySettings}
            />}

            {outOfCalendar.length > 0 && hiddenForThisAccount[outOfCalendarScope] !== outOfCalendarKey && (
              <section aria-label="Sowings outside the sowing calendar" className="rounded-2xl px-4 py-3 mb-3 font-sans" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', borderLeft: '4px solid var(--gold)' }}>
                <h2 className="font-display font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)' }}>{outOfCalendar.length === 1 ? '1 planned sowing is' : `${outOfCalendar.length} planned sowings are`} outside this site&apos;s sowing months</h2>
                {/* Say WHY these are out of season, and only what is known: the grower's own calendar
                    choice explains it outright; otherwise a plan that may predate the correction. */}
                {calendarBasis === 'grower-choice'
                  ? <p style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--text-secondary)' }} className="mt-1">You chose the &quot;{SOWING_CALENDAR_LABEL[pattern]}&quot; calendar for this site. These sowings were planned on a different one.</p>
                  : planMayPredateCorrection(plan?.planNotesAt) && <p style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--text-secondary)' }} className="mt-1">Sowing months and calendars were corrected on 10 November 2026. A plan made before then can be out of season.</p>}
                <ul className="mt-2 space-y-1" style={{ fontSize: 14, lineHeight: 1.45, color: 'var(--text-primary)' }}>
                  {outOfCalendar.slice(0, 6).map((row) => <li key={row.plantingId}>{outOfCalendarLine(row, beds.find((bed) => bed.id === row.bedId)?.label)}</li>)}
                  {outOfCalendar.length > 6 && <li>and {outOfCalendar.length - 6} more.</li>}
                </ul>
                <p className="mt-2" style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--text-secondary)' }}>Nothing has been changed. Move each sowing, or keep it if you know it works on your land.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="min-h-11 px-4 rounded-full font-sans font-semibold" style={{ fontSize: 14, background: 'var(--color-forest-800)', color: 'var(--on-forest-800)' }} onClick={openAutoSuggest}>Make a new plan</button>
                  <button type="button" className="min-h-11 px-4 rounded-full font-sans" style={{ fontSize: 14, background: 'transparent', color: 'var(--text-primary)', border: '1px solid var(--border)' }} onClick={hideCalendarNotice}>Hide this list</button>
                </div>
              </section>
            )}

            {/* Timeline. The month header and the bed-rows body are TWO
                separate horizontal-scroll regions kept in sync by JS
                (headerScrollRef mirrors bodyScrollRef's scrollLeft on every
                scroll), not one shared overflow-x:auto wrapper. This is
                deliberate, not an oversight: position:sticky only tracks the
                real page scroll if NO ancestor between it and the page has
                overflow set to anything but 'visible' — but overflow-x:auto
                on a shared wrapper implicitly forces overflow-y:auto too
                (CSS spec: a 'visible'/non-'visible' pair on the two axes
                isn't allowed, the visible one is promoted), which silently
                turns that wrapper into the sticky row's containing block
                instead of the page — so the header would scroll away with
                the body instead of freezing, exactly the bug this fixes. */}
            <div className="rounded-2xl mb-5" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
              {/* Month header row — sticky top so it stays visible past many
                  bed rows; the Bed-label cell below keeps its own
                  sticky-left independently, so both axes pin correctly. */}
              <div
                className="flex"
                style={{
                  borderBottom: '1px solid var(--border-strong)',
                  position: 'sticky',
                  // top:0, not 52. The 56px page header is a FLEX SIBLING of the
                  // scroll container, not an overlay inside it, so the scrollport
                  // already begins below it — the old 52px offset was pure dead
                  // band, and the crop grid scrolled past *above* the frozen row
                  // instead of under it.
                  top: 0,
                  // Above every mark in the body (the tallest is the transplant
                  // chip at 2) with headroom, so nothing can paint over the row.
                  zIndex: 5,
                  // Warm paper, not the card's own var(--bg-1): frozen chrome has to
                  // read as chrome. With both the same colour there was nothing
                  // to tell a farmer this row was pinned rather than scrolled to.
                  background: PINNED_HEADER_SURFACE,
                  // Content passes underneath, so say so.
                  boxShadow: '0 6px 12px -6px rgba(32,25,15,0.28)',
                  borderTopLeftRadius: 16,
                  borderTopRightRadius: 16,
                }}
              >
                {/* Same paper as the row around it — otherwise the frozen bar
                    is two-tone and the corner cell reads as a separate card. */}
                <div style={{ position: 'sticky', left: 0, zIndex: 2, width: BED_LABEL_WIDTH, flexShrink: 0, background: PINNED_HEADER_SURFACE, borderRight: '1px solid var(--border-strong)', padding: '8px 10px', display: 'flex', alignItems: 'flex-end' }}>
                  <span className="font-sans uppercase tracking-widest" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{cropUi(lang, 'Bed', 'Umbhede')}</span>
                </div>
                <div
                  ref={monthHeaderScrollRef}
                  className="flex-1"
                  style={{ overflowX: 'hidden', minWidth: 0 }}
                >
                  <div style={{ minWidth: GRID_MIN_WIDTH - BED_LABEL_WIDTH }}>
                    {/* Year band. The two years were already on this axis —
                        DISPLAY_MONTHS has been 24 for a long time — but the
                        only thing naming them was a ↻ glyph and a paragraph
                        below the grid, so a farmer scrolling right had no way
                        to tell the settled year from the one being filled.
                        Spans are derived from DISPLAY_MONTHS, not two 12s, so
                        widening the window doesn't silently mislabel it. */}
                    <div className="flex" style={{ borderBottom: '1px solid var(--bg-2)' }}>
                      <div
                        className="font-sans uppercase tracking-widest"
                        style={{ flex: 12, padding: '5px 8px', fontSize: 9.5, letterSpacing: '0.08em', color: 'var(--color-forest-800)', background: 'rgba(31,77,43,0.05)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                      >
                        {IDEAL_PLAN_COPY.yearOneBand}
                      </div>
                      {DISPLAY_MONTHS > 12 && (
                        <div
                          className="font-sans uppercase tracking-widest"
                          style={{ flex: DISPLAY_MONTHS - 12, padding: '5px 8px', fontSize: 9.5, letterSpacing: '0.08em', color: 'var(--text-muted)', borderLeft: '2px solid #C4A46A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                        >
                          {IDEAL_PLAN_COPY.yearTwoBand}
                        </div>
                      )}
                    </div>
                    <div style={MONTH_COLUMNS} data-crop-month-header>
                    {monthOrder.map((m, i) => (
                      <div
                        key={i}
                        className="text-center font-sans"
                        style={{
                          minWidth: 0, padding: '8px 2px', fontSize: 'clamp(12px, 0.85vw, 13px)',
                          fontWeight: i === 0 ? 700 : 500,
                          // Forest hardcoded here read 1.72:1 on the dark header; the token flips to leaf.
                          color: i === 0 ? 'var(--color-forest-800)' : 'var(--text-muted)',
                          // 0.04, not 0.07 on year two: the heavier tint lifted the dark
                          // header under --text-muted to 4.43:1; this one is 4.66:1.
                          background: i === 0 ? 'rgba(31,77,43,0.08)' : i >= 12 ? 'rgba(196,164,106,0.04)' : 'transparent',
                          // A month label repeats every 12 columns (no year field
                          // anywhere in this data model) — a visible seam at the
                          // 1-year mark stops "Jul" (this year) and "Jul" (next
                          // year) reading as the same column.
                          borderLeft: i === 12 ? '2px solid #C4A46A' : undefined,
                        }}
                        title={monthAxisTitle(monthAxis[i], m)}
                      >
                        {i === 12 ? '↻ ' : ''}{MONTHS_SHORT[m - 1]}
                        <MonthAxisTag slot={monthAxis[i]} />
                      </div>
                    ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Either the beds or the food chart can pan the shared axis. */}
              <div
                ref={bedRowsScrollRef}
                onScroll={(e) => syncMonthScroll(e.currentTarget)}
                data-crop-bed-scroll
                className="crop-plan-lanes"
                // containerType so the notes below can size to this box: 100vw ignores the
                // text-size slider's html zoom and ran the notes off the edge at 1.4.
                style={{ overflowX: 'auto', containerType: 'inline-size' }}
              >
                <div style={{ minWidth: GRID_MIN_WIDTH }}>
                  {/* Four fixed sections, each with its place whether or not anything is in
                      it yet. Rory, 2026-10-01: "veg staple crops fruit nuts and berries and
                      animal products must all have their place". */}
                  {([['veg', beds.filter((b) => b.kind !== 'plot')], ['staple', beds.filter((b) => b.kind === 'plot')]] as const).map(([section, sectionBeds]) => (
                    <Fragment key={section}>
                      <CalendarSectionHeader section={section} />
                      {sectionBeds.length === 0 ? (
                        <CalendarSectionNote>
                          {section === 'veg'
                            ? 'No vegetable beds on your map yet. Draw beds in the Design Studio and they show here.'
                            : 'No staple plots on your map yet. Draw a plot in the Design Studio for maize, beans, pumpkins or sweet potato.'}
                        </CalendarSectionNote>
                      ) : sectionBeds.map((bed) => (
                        <BedRow
                          key={bed.id}
                          bed={bed}
                          plantings={legacyPlantings.filter((p) => p.bedId === bed.id)}
                          currentMonth={currentMonth}
                          onAddCrop={() => openPicker(bed.id)}
                          ownRecordsHeld={legacyAddBlocked(bed.id)}
                          onTapPlanting={(p) => setActivePlanting(p)}
                          simple={simple}
                        />
                      ))}
                    </Fragment>
                  ))}
                  <CalendarSectionHeader section="trees" />
                  {includeTrees ? (
                    <ProduceCalendarRow
                      kind="trees"
                      months={calendarProduce}
                      axis={monthAxis}
                      emptyText="No locally confirmed picking months yet. Plants on your map are listed below; confirm when they already give food here."
                      footnote={[...(treesWithoutSeason.length ? [`On your map, with picking months to confirm: ${treesWithoutSeason.join(', ')}. They stay listed on the printed plan.`] : []), ...ageCalendarNotes].join(' ') || null}
                    />
                  ) : (
                    <CalendarSectionNote action={{ label: 'Show fruit, nuts & berries', onClick: () => { setIncludeTrees(true); saveIncludePerennials(true); } }}>
                      Hidden: the orchard switch is off. It is the same switch as on Money and Records, so showing them here counts the orchard there too.
                    </CalendarSectionNote>
                  )}
                  <CalendarSectionHeader section="animals" />
                  {includeAnimals ? (
                    <ProduceCalendarRow
                      kind="animals"
                      months={calendarProduce}
                      axis={monthAxis}
                      emptyText="No locally confirmed production months yet. Hives, coops and pens on your map stay listed below and on the printed plan."
                      footnote={animalsNotShown}
                      unmarked={animalsUnmarked}
                    />
                  ) : (
                    <CalendarSectionNote action={{ label: 'Show animal products', onClick: () => { setIncludeAnimals(true); saveIncludeAnimals(true); } }}>
                      Hidden: the animals switch is off.
                    </CalendarSectionNote>
                  )}
                </div>
              </div>
            </div>

            {/* Simple mode: the grid is the screen. One add action below it —
                the same picker each bed's own "+ crop" button opens, reused
                rather than a second planner — and none of the expert layers
                below (explanations, charts, nutrition, exports). All tools
                keeps every one of those layers exactly as it was. */}
            {simple && beds.length > 0 && (
              <div className="mb-5">
                <button
                  onClick={() => openPicker(beds[0].id)}
                  className="w-full min-h-11 rounded-xl font-display font-semibold transition-all inline-flex items-center justify-center gap-1.5"
                  style={{ fontSize: 14, background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--color-forest-800)', cursor: 'pointer' }}
                >
                  <Plus size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> {cropUi(lang, 'Add a crop', 'Engeza isilimo')}
                </button>
              </div>
            )}

            {/* Simple mode's own compact conflict warning — the full
                bed×crop breakdown lives in the advanced Harvest total card
                below (inside !simple), so this stays a plain-language
                summary rather than a duplicate of it. */}
            {simple && hasAreaConflict && (
              <div className="mb-5 rounded-xl px-3 py-2.5" style={{ background: 'rgba(184,58,40,0.06)', border: '1px solid rgba(184,58,40,0.25)' }}>
                <div className="font-display font-semibold mb-1 inline-flex items-center gap-1.5" style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                  <TriangleAlert size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} />
                  {cropUi(lang, 'Some beds are double-booked', 'Eminye imibhede ibhukhwe kabili')}
                </div>
                <div className="font-sans space-y-1" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {areaConflictDetails.map((conflict) => {
                    const names = listNames([...new Set(conflict.plantings.map((p) => p.cropName))]);
                    const months = [...new Set(conflict.plantings.flatMap((p) => p.months))].sort((a, b) => a - b);
                    const span = months.length > 0 ? ` (${monthSpanLabel(months)})` : '';
                    return (
                      <div key={conflict.bedId}>
                        <strong style={{ color: 'var(--text-primary)' }}>{conflict.bedLabel}</strong>: {names}{span}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {(plan?.plantings ?? []).some((p) => p.awaitingSowingConfirmation && beds.some((b) => b.id === p.bedId)) && <div className="rounded-2xl p-4 mt-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--gold)' }} data-sowing-confirmation>
              <div className="font-display font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)' }}>Were these crops planted?</div>
              <p className="font-sans mt-1 mb-3" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>Their one-time sowing month has passed. Confirm what happened before the plan counts their harvest or field work.</p>
              {(plan?.plantings ?? []).filter((p) => p.awaitingSowingConfirmation && beds.some((b) => b.id === p.bedId)).map((p) => <div key={p.id} className="font-sans flex flex-wrap items-center justify-between gap-2 py-2" style={{ fontSize: 13, borderTop: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                <span><strong>{cropByKey(p.cropKey)?.name ?? p.cropKey}</strong> · {beds.find((b) => b.id === p.bedId)?.label} · {p.once}</span>
                <div className="flex gap-2"><button type="button" onClick={() => confirmPastSowing(p.id)} className="rounded-lg px-3 py-2" style={{ background: 'var(--bg-2)', border: '1px solid var(--emerald)', cursor: 'pointer' }}>Already planted</button><button type="button" onClick={() => removePlanting(p.id)} className="rounded-lg px-3 py-2" style={{ background: 'transparent', border: '1px solid var(--border)', cursor: 'pointer' }}>Not planted</button></div>
              </div>)}
            </div>}

            <TreeSeasonsCard groups={canvasTrees} unidentified={unidentifiedPlants} choices={treeSeasons} onChoose={chooseTreeSeason} />
            {treeSaveFailed && <p role="alert" className="font-sans mt-2" style={{ color: 'var(--gold)', fontSize: 13 }}>Plant ages and picking months could not be saved on this device. Keep this page open and download the plan before leaving.</p>}
            <ProductionProjectionCard projection={productionProjection} />
            <ProductionGuideCard guide={productionGuide} canSurvey={!!surveySiteId} onSurvey={() => setSiteSurveyOpen(true)} />
            {chickenGuide && <PoultryGuidanceCard guidance={chickenGuide} />}
            <AnimalEnterprisesCard groups={canvasAnimals} choices={animalChoices} onChoose={chooseAnimalEnterprise} seasons={animalSeasons} onSeasonsChange={chooseAnimalSeason} compact={simple} />
            {animalSaveFailed && <p role="alert" className="font-sans mt-2" style={{ color: 'var(--gold)', fontSize: 13 }}>Animal products and production months could not be saved on this device. Keep this page open and download the plan before leaving.</p>}
            <details className="rounded-2xl p-4 mt-4" style={{ border: '1px solid var(--border)', background: 'var(--bg-1)' }}><summary className="font-display font-semibold" style={{ cursor: 'pointer', minHeight: 32 }}>Food, production kg and growing space graphs</summary><ProductionAvailabilityGraphs series={productionAvailabilityGraphs} input={productionGraphInput} preservedProducts={sitePreservedProducts} /><p className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>The map supplies growing areas and plant counts. Record monthly quantities below. For crop R/m², use All tools → Food, field &amp; value → Plan-cycle value and review prices, losses and the amount sold.</p></details>
            {(unassignedProductionRecords.length > 0 || unassignedPreservedProducts.length > 0) && <p className="font-sans text-sm mt-3" style={{ color: 'var(--text-muted)' }}>Earlier records without a site are retained outside this site's totals: {unassignedProductionRecords.length} production records and {unassignedPreservedProducts.length} stock records.</p>}
            <ProductionRecordsEditor key={productionSiteId ?? 'no-site'} products={productionSiteId ? recordProducts : []} dates={productionGraphInput.dates} productionRecords={siteProductionRecords} preservedProducts={sitePreservedProducts} onProductionRecordsChange={updateProductionRecords} onPreservedProductsChange={updatePreservedProducts} />
            {simple && <CropPlanExportCard plantings={plantings} beds={beds} tasks={allTasks} yearReport={yearReport} planNotes={plan?.planNotes} planNotesAt={plan?.planNotesAt} meta={exportMeta} availability={printAvailability} treeGroups={includeTrees ? canvasTrees : undefined} treeSeasons={treeSeasons} productionGuide={productionGuide} productionProjection={productionProjection} poultryGuidance={includeAnimals ? chickenGuide : undefined} productionRecords={siteProductionRecords} preservedProducts={sitePreservedProducts} />}

            {!simple && (
            <>
            <div className="font-sans mb-5" style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.5, marginTop: -12, maxWidth: 820 }}>
              <span
                className="font-sans"
                style={{ fontWeight: 600, color: 'var(--gold-dim)', border: '1px solid rgba(154,96,24,0.35)', borderRadius: 4, padding: '0 3px', fontSize: 10 }}
              >
                <Trees size={12} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> check / transplant
              </span>{' '}
              marks when to start checking seedlings raised in a tray. The crop bar starts at the planned transplant month;
              if seedlings are delayed, update the planting instead of treating the bed as occupied. Tap it (or the crop bar) for details.
              <details className="mt-1.5">
                <summary className="font-sans" style={{ cursor: 'pointer', color: 'var(--text-secondary)', fontWeight: 600 }}>
                  How the two-year timeline works (↻, faded bars, rotation)
                </summary>
                <div className="mt-1">
                  ↻ marks where year two begins. The timeline shows <strong style={{ color: 'var(--text-secondary)' }}>two full years</strong> — pan
                  sideways to reach the second one. This plan holds one annual cycle rather than a separate plan per
                  year, so year two is that same cycle coming round again, drawn <em>faded</em> to say so: it is what
                  these beds do if nothing changes, not a second year you have decided on.{' '}
                  <strong style={{ color: 'var(--text-secondary)' }}>Rotate crops</strong> only avoids immediate same-family
                  sequences inside this annual plan and after a crop marked as already growing. A sound multi-year
                  rotation needs dated records from earlier seasons; this screen does not store or invent them.
                </div>
              </details>
            </div>

            {/* Food/field/cashflow resilience — moved directly under the plan
                itself (Tend-style) rather than buried below Tasks/BOQ/Year-ahead,
                since it's the single view most likely to answer "am I actually
                covered month to month" at a glance. */}
            <FoodAvailabilityChart
              monthOrder={monthOrder}
              axis={monthAxis}
              availability={foodAvailability}
              yieldBenchmark={planYieldBenchmark}
              utilization={fieldUtilization}
              registerScroll={registerFoodChartScroll}
              onMonthScroll={syncMonthScroll}
              plantings={plantings}
              priceOverrides={priceOverrides}
              onPriceOverrideChange={updatePriceOverride}
              cashflowSettings={cashflowSettings}
              onCashflowSettingsChange={updateCashflowSettings}
              yearMode={yearMode}
              onYearModeChange={setYearMode}
              treeGroups={canvasTrees}
              treeAvailability={treeAvailability}
              includeTrees={includeTrees}
              onIncludeTreesChange={(next) => { setIncludeTrees(next); saveIncludePerennials(next); }}
              animalAvailability={animalAvailability}
              includeAnimals={includeAnimals}
              onIncludeAnimalsChange={(next) => { setIncludeAnimals(next); saveIncludeAnimals(next); }}
            />
            {!hasOwnRecords && <YearOfFoodCard
              year={yearOfFood}
              gapFills={gapFills}
              yearMode={yearMode}
              hasBeds={beds.some((b) => b.kind !== 'plot')}
              climateKnown={!!yearGate?.tempC}
              onPlan={planGapFill}
            />}

            {/* Tasks + harvest */}
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              <div className="rounded-2xl p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                <div className="font-display font-semibold mb-2" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}><ClipboardList size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> {cropUi(lang, 'Tasks', 'Imisebenzi')}</div>
                {([[currentMonth, currentTasks], [nextMonth, nextTasks]] as [number, CropTask[]][]).map(([m, t], idx) => (
                  <div key={m} className="mb-2.5">
                    <div className="font-display font-semibold flex items-baseline gap-2 mb-1" style={{ fontSize: 13.5, color: 'var(--text-primary)' }}>
                      {monthLabel(m)}
                      <span className="font-sans" style={{ fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                        {idx === 0 ? 'this month' : 'next month'}
                      </span>
                    </div>
                    <TaskList tasks={t} />
                    <TreePickingList lines={treePicking[idx] ?? []} />
                  </div>
                ))}
                <div className="font-sans rounded-lg px-2.5 py-2 mb-3" style={{ fontSize: 11.5, color: 'var(--gold-dim)', lineHeight: 1.45, background: 'rgba(192,122,30,0.08)', border: '1px solid rgba(154,96,24,0.3)' }}>
                  {SUCCESSION_TIMING_GUIDANCE}
                </div>
                <button
                  onClick={shareTasks}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-display font-semibold mb-3"
                  style={{ fontSize: 12, background: '#1F4D2B', color: '#F7F2E9', border: 'none', cursor: 'pointer' }}
                >
                  <Share2 size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> {cropUi(lang, 'Share tasks', 'Yabelana ngemisebenzi')}
                </button>
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                  <button
                    onClick={() => setShowLookingAhead((v) => !v)}
                    className="font-sans uppercase tracking-widest w-full flex items-center justify-between"
                    style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  >
                    <span>{cropUi(lang, 'Looking ahead', 'Okulandelayo')}</span>
                    <span>{showLookingAhead ? '▾' : '▸'}</span>
                  </button>
                  {showLookingAhead && (
                    <div className="space-y-1 mt-1.5">
                      {/* i<2 (this month, next month) is already shown above — repeating it here just eats space for no new information. */}
                      {lookAheadMonthOrder.map((m, i) => {
                        if (i < 2) return null;
                        const t = allTasks.filter((task) => taskMonthsFromNow(task, currentMonth) === i);
                        const picking = treePicking[i] ?? [];
                        if (t.length === 0 && picking.length === 0) return null;
                        return (
                          <div key={i} className="mb-2">
                            <div className="font-display font-semibold mb-1" style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>
                              {monthLabel(m)}{i >= 12 ? ' (next year)' : ''}
                            </div>
                            {t.length > 0 && <TaskList tasks={t} />}
                            <TreePickingList lines={picking} />
                          </div>
                        );
                      })}
                      {allTasks.length === 0 && (
                        <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{cropUi(lang, 'No plantings yet — tap + crop on a bed above.', 'Akukho okutshalwe okwamanje — cindezela + crop embhedeni ongenhla.')}</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                <div className="flex items-center justify-between mb-2 gap-2">
                  <div className="font-display font-semibold" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}><Salad size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> Harvest total — conservative benchmark</div>
                  <div className="flex rounded-lg overflow-hidden flex-shrink-0" style={{ border: '1px solid var(--border)' }}>
                    {(['crop', 'bed'] as const).map((v) => (
                      <button
                        key={v}
                        onClick={() => setHarvestBoxView(v)}
                        className="font-sans"
                        style={{
                          fontSize: 11, padding: '3px 9px', cursor: 'pointer',
                          // Forest and its on-colour move together: --bg-1 on the old
                          // hardcoded forest was 1.91:1 in dark.
                          background: harvestBoxView === v ? 'var(--color-forest-800)' : 'transparent',
                          color: harvestBoxView === v ? 'var(--on-forest-800)' : 'var(--text-secondary)',
                        }}
                      >
                        {v === 'crop' ? cropUi(lang, 'By crop', 'Ngesilimo') : cropUi(lang, 'By bed', 'Ngombhede')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="font-mono font-bold mb-1" style={{ fontSize: 26, color: 'var(--color-forest-800)' }}>
                  {hasAreaConflict ? (
                    <span style={{ fontSize: 18 }}>Resolve overlapping bed space</span>
                  ) : hasOwnRecords ? (
                    <span style={{ fontSize: 18 }}>Own dated records · catalogue total withheld</span>
                  ) : hasKnownYield && totalYieldKg !== null ? (
                    <>{totalYieldKg.toFixed(1)} <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-muted)' }}>kg across active and planned crop cycles</span></>
                  ) : unknownYieldNames.length > 0 ? (
                    <span style={{ fontSize: 18 }}>No verified kg total</span>
                  ) : coverCropNames.length > 0 ? (
                    <span style={{ fontSize: 18 }}>No food-yield total</span>
                  ) : (
                    <>0.0 <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text-muted)' }}>kg · no crops to plant</span></>
                  )}
                </div>
                {!hasAreaConflict && hasKnownYield && planYieldBenchmark.kgPerM2 !== null && (
                  <div className="mb-2" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {planYieldBenchmark.kgPerM2.toFixed(2)} kg/m² across {planYieldBenchmark.growingAreaM2.toFixed(1)} m² of growing space — a density figure for comparing plans, not a yield promise
                  </div>
                )}
                {hasAreaConflict && (
                  <div className="mb-2">
                    {/* One sentence that has to hold for EVERY row the list can
                        contain. A bed reaches this state for three different
                        reasons — crops sharing months, a share that is not a
                        usable fraction, or a crop whose finish timing the app
                        will not reason about — so the headline says only the
                        thing all three have in common, and each row states its
                        own reason underneath. */}
                    <div className="font-sans mb-1.5" style={{ fontSize: 11.5, color: 'var(--orange)', lineHeight: 1.45 }}>
                      No kg or value total is shown because the space on these beds does not add up. Open a crop below and change its bed, month or share — the app will not guess which crop loses space.
                    </div>
                    {areaConflictDetails.map((conflict) => (
                      <div key={conflict.bedId} className="mb-1.5">
                        <div className="font-display font-semibold" style={{ fontSize: 12, color: 'var(--text-primary)' }}>{conflict.bedLabel}</div>
                        {conflict.plantings.map((row) => {
                          const planting = plantings.find((p) => p.id === row.plantingId);
                          const span = monthSpanLabel(row.months);
                          const detail = row.reason === 'invalid-share'
                            ? (Number.isFinite(row.areaFraction)
                              ? `share recorded as ${Math.round(row.areaFraction * 100)}% of the bed`
                              : 'no usable share recorded')
                            : row.reason === 'unverified-timing'
                              ? 'finish timing not verified, so its months cannot be checked'
                              : [span, row.areaFraction < 1 ? `${Math.round(row.areaFraction * 100)}% of the bed` : '']
                                .filter(Boolean).join(' · ');
                          return (
                            <button
                              key={row.plantingId}
                              onClick={() => { if (planting) setActivePlanting(planting); }}
                              disabled={!planting}
                              className="w-full flex items-center justify-between font-sans text-left rounded-lg px-2 py-1 mt-0.5"
                              style={{
                                fontSize: 12, color: 'var(--text-secondary)', background: 'rgba(184,58,40,0.06)',
                                border: '1px solid rgba(184,58,40,0.25)', cursor: planting ? 'pointer' : 'default',
                              }}
                            >
                              <span>
                                <CropIcon cropKey={row.cropKey} icon={cropByKey(row.cropKey)?.icon ?? '🌱'} size={14} /> {row.cropName}
                                {detail ? <span style={{ color: 'var(--text-muted)' }}> · {detail}</span> : null}
                              </span>
                              <span className="font-sans" style={{ fontSize: 11, color: 'var(--orange)' }}>Open ›</span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
                {hasKnownYield && (
                  <div className="font-sans mb-2" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    Conservative mapped-area comparison for one cycle of each active or planned planting; no loss allowance or within-month picking curve is applied here. A finished one-off crop is not repeated into a later year.
                  </div>
                )}
                {unknownYieldNames.length > 0 && (
                  <div className="font-sans mb-2" style={{ fontSize: 11, color: 'var(--gold)', lineHeight: 1.45 }}>
                    Excludes {unknownYieldNames.join(', ')}: no verified kg/m² benchmark is available, so the app does not turn those crops into zero or invent a total.
                  </div>
                )}
                {coverCropNames.length > 0 && (
                  <div className="font-sans mb-2" style={{ fontSize: 11, color: 'var(--gold-dim)', lineHeight: 1.45 }}>
                    {coverCropNames.join(', ')} {coverCropNames.length === 1 ? 'is a' : 'are'} soil-cover crop{coverCropNames.length === 1 ? '' : 's'}, recorded as 0 food kg rather than counted as harvest.
                  </div>
                )}

                {totalYieldKg !== null && totalYieldKg > 0 && (
                  <div className="font-sans mb-1.5" style={{ fontSize: 10.5, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                    Bar length compares crops · % is share of the {totalYieldKg.toFixed(1)} kg above
                  </div>
                )}
                <div>
                  {harvestBoxView === 'crop' ? (
                    <>
                      {yieldByCropList.map(({ cropKey, name, icon, kg }) => (
                        <HarvestShareRow
                          key={cropKey}
                          cropKey={cropKey}
                          icon={icon}
                          name={name}
                          share={shareOfHarvest(kg)}
                          relative={relativeTo(kg, biggestCropKg)}
                        >
                          <span style={{ color: 'var(--text-primary)' }}>{kg.toFixed(1)} kg</span>
                        </HarvestShareRow>
                      ))}
                      {[...new Set(unknownYieldPlantings.map((planting) => planting.cropKey))].map((cropKey) => {
                        const crop = cropByKey(cropKey);
                        if (!crop) return null;
                        return (
                          <HarvestShareRow key={cropKey} cropKey={crop.key} icon={crop.icon} name={crop.name} share={null} relative={null}>
                            <span style={{ color: 'var(--gold)' }}>not verified</span>
                          </HarvestShareRow>
                        );
                      })}
                      {[...new Set(coverCropPlantings.map((planting) => planting.cropKey))].map((cropKey) => {
                        const crop = cropByKey(cropKey);
                        if (!crop) return null;
                        return (
                          <HarvestShareRow key={cropKey} cropKey={crop.key} icon={crop.icon} name={crop.name} share={null} relative={null}>
                            <span style={{ color: 'var(--gold-dim)' }}>soil cover · 0 food kg</span>
                          </HarvestShareRow>
                        );
                      })}
                      {legacyPlantings.length === 0 && !hasOwnRecords && (
                        <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{cropUi(lang, 'Nothing planted yet.', 'Akukho okutshalwe okwamanje.')}</div>
                      )}
                    </>
                  ) : (
                    <>
                      {yieldByBed.map(({ bed, kg, unknownNames, coverNames }) => (
                        <HarvestShareRow key={bed.id} name={bed.label} share={kg > 0 ? shareOfHarvest(kg) : null} relative={kg > 0 ? relativeTo(kg, biggestBedKg) : null}>
                          <span className="text-right" style={{ color: 'var(--text-primary)', display: 'inline-block' }}>
                            {kg > 0 && `${kg.toFixed(1)} kg known`}
                            {kg > 0 && unknownNames.length > 0 && <br />}
                            {unknownNames.length > 0 && <span style={{ color: 'var(--gold)' }}>{unknownNames.join(', ')} not verified</span>}
                            {(kg > 0 || unknownNames.length > 0) && coverNames.length > 0 && <br />}
                            {coverNames.length > 0 && <span style={{ color: 'var(--gold-dim)' }}>{coverNames.join(', ')} soil cover</span>}
                          </span>
                        </HarvestShareRow>
                      ))}
                      {legacyPlantings.length === 0 && !hasOwnRecords && (
                        <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{cropUi(lang, 'Nothing planted yet.', 'Akukho okutshalwe okwamanje.')}</div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Off the screen and onto a calendar / a piece of paper. Sits
                between the task list it exports and the seed BOQ it prints,
                so it is next to both things it is about. */}
            <CropPlanExportCard
              plantings={plantings}
              beds={beds}
              tasks={allTasks}
              yearReport={yearReport}
              planNotes={plan?.planNotes}
              planNotesAt={plan?.planNotesAt}
              meta={exportMeta}
              availability={printAvailability}
              treeGroups={includeTrees ? canvasTrees : undefined}
              treeSeasons={treeSeasons}
              productionGuide={productionGuide}
              productionProjection={productionProjection}
              poultryGuidance={includeAnimals ? chickenGuide : undefined}
              productionRecords={siteProductionRecords}
              preservedProducts={sitePreservedProducts}
            />

            {/* Seed BOQ + year-ahead report */}
            <div className="grid gap-4 mt-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
              <div id="nursery-purchasing" className="scroll-mt-24 rounded-2xl p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                <div className="font-display font-semibold" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}><Sprout size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> Seeds &amp; seedlings — what to buy, and when{lang === 'zu' && <small className="block" lang="zu" style={{ fontSize: 12 }}>Imbewu nezithombo — okuthengwayo nesikhathi</small>}</div>
                <p className="font-sans mb-2 mt-0.5" style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  {/* The subtitle must not promise which month comes first:
                      buildBuyingSchedule drops months with nothing to buy, so
                      the first block is frequently a later one. The month
                      headings say which months these actually are. */}
                  Grouped by the month to get it. Ready-grown seedlings are listed for the month they go in the ground.
                </p>
                {/* Was one flat alphabetical list of every crop in the plan — the
                    same aggregate the PDF stopped printing. buildBuyingSchedule
                    is the calendar the printed plan already uses, including the
                    buy-seedlings-at-planting-month distinction, so the screen and
                    the paper now say the same thing in the same order. */}
                <div className="space-y-3">
                  {buyingSchedule.slice(0, VISIBLE_BUYING_MONTHS).map((monthGroup) => (
                    <BuyingMonthBlock key={monthGroup.month} monthGroup={monthGroup} isNow={monthGroup.month === currentMonth} />
                  ))}
                  {buyingSchedule.length > VISIBLE_BUYING_MONTHS && (
                    <details className="rounded-xl px-3 py-2" style={{ border: '1px solid var(--border)', background: 'var(--bg-1)' }}>
                      <summary className="font-display font-semibold" style={{ fontSize: 12.5, color: 'var(--color-forest-800)', cursor: 'pointer' }}>
                        {/* The schedule is a ROLLING twelve months from this
                            one (rollingMonths), so for any plan opened after
                            about March "later in the year" named the wrong
                            year for half these months. */}
                        Later in the next 12 months ({buyingSchedule.length - VISIBLE_BUYING_MONTHS} more {buyingSchedule.length - VISIBLE_BUYING_MONTHS === 1 ? 'month' : 'months'})
                      </summary>
                      <div className="space-y-3 mt-2">
                        {buyingSchedule.slice(VISIBLE_BUYING_MONTHS).map((monthGroup) => (
                          <BuyingMonthBlock key={monthGroup.month} monthGroup={monthGroup} isNow={false} />
                        ))}
                      </div>
                    </details>
                  )}
                  {buyingSchedule.length === 0 && (
                    <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Nothing new to buy yet.</div>
                  )}
                </div>
                <details className="mt-2">
                  <summary className="font-sans" style={{ fontSize: 11, color: 'var(--text-muted)', cursor: 'pointer' }}>
                    What these quantities do and do not cover
                  </summary>
                  <p className="font-mono mt-1" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                    Field-position ranges come from mapped area and published spacing; they are not guaranteed buy quantities
                    or germination/loss allowances. Supplier and crop-specific guidance may change what to purchase. Botanical seed quantity is
                    not inferred from mature spacing: use the packet&apos;s crop-specific direct-sowing rate and germination
                    guidance. Planting-piece ranges are shown only for seedlings, cloves, corms, slips and seed potatoes when both spacing
                    axes are verified. Where a row layout is not verified, confirm it locally before buying material.
                  </p>
                </details>
                {nurseryPlanningForecast && nurseryPlanningForecast.cohorts.length > 0 && <details className="mb-3 rounded-xl border border-[var(--border)] p-3">
                  <summary className="min-h-11 cursor-pointer py-2 font-sans text-sm font-semibold">Raising your own: seeds and equipment to source</summary>
                  <p className="my-2 font-sans text-xs text-[var(--text-secondary)]">Use seeds to sow for planned cohorts and the named resource shortages below. These are your nursery estimates, separate from the field-position references in the buying calendar. Already confirmed sowings show historical seed requirements, not a new seed order. No packet size, price or procurement lead time is assumed.</p>
                  <NurseryForecastSummary forecast={nurseryPlanningForecast} beds={beds} compact title="Nursery estimates for sourcing" />
                  <a href="/cropplan" className="mt-3 inline-flex min-h-11 items-center font-sans text-sm underline">Open the existing task planner</a>
                </details>}
              </div>

              <div className="rounded-2xl p-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                <div className="font-display font-semibold mb-2" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}><BookOpen size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> Planned crop comparison</div>
                <p className="font-sans mb-2" style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  New vegetable and staple crop cycles, using published yield benchmarks. See Year of food above for picking months and gaps.
                </p>
                {yearReport.length > 0 ? (
                  <div className="space-y-2">
                    {yearReport.map((line, i) => (
                      <p key={i} className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{line}</p>
                    ))}
                  </div>
                ) : (
                  <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Add a planned bed or plot sowing to see its crop-cycle comparison.</div>
                )}
              </div>
            </div>

            {/* Only for a plan that came from an accepted suggestion — a
                hand-built plan has no such notes and must not get an empty
                card implying it does. */}
            {plan?.planNotes?.length && plan.planNotesAt && plantings.length > 0
              ? <AcceptedPlanNotesCard notes={plan.planNotes} generatedAt={plan.planNotesAt} />
              : null}

            <DisclosureCard
              title="What the planner can prove"
              // The card collapses; the CLAIM does not. This line is always on
              // screen, so the honesty statement itself is what a farmer reads
              // at a glance and the eleven sentences of method sit behind the
              // tap — rather than the claim going behind it too.
              summary="Every yield figure and date here is either from a published source or labelled as an estimate to confirm locally — tap for the method and the sources."
            >
              <p className="font-sans mb-2" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Yield points use the conservative end of published commercial KZN benchmarks where that crop is
                listed. They compare plans; they do not predict this household&apos;s harvest. The warm/light-frost
                windows, spacing and duration use the official tables where those tables cover the crop; catalog
                fallbacks and other regional patterns still need local confirmation. Bed occupancy uses the upper
                published maturity/picking endpoint so two crops are not booked onto the same ground, but the
                source says these times are approximate and assume optimum conditions; actual crops may mature later.
                Every later sowing or transplant is conditional on observing that the previous crop is finished and the bed is clear. The
                app does not split a crop-cycle total into invented monthly kilograms. Auto-suggest only ranks crops
                with verified yield, duration and field-spacing support. A family plan starts from a supported diverse
                mix; an exact crop list becomes a strict whitelist. It requires irrigation because intensive
                succession without a farm water plan is not defensible. Its packing is a transparent
                heuristic, not proof of a global maximum or of a physical row layout. Commercial ranking is fresh
                weight per crop cycle; it is not profit, nutrition or evidence of buyer demand.
              </p>
              <p className="font-sans" style={{ fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                Official KZN DARD tables:{' '}
                <a href="https://www.kzndard.gov.za/images/Documents/Horticulture/Veg_prod/expected_yields.pdf" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}>yield benchmarks</a>,{' '}
                <a href="https://www.kzndard.gov.za/images/Documents/Horticulture/Veg_prod/plant_establishment.pdf" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}>sowing and establishment</a>,{' '}
                <a href="https://www.kzndard.gov.za/images/Documents/Horticulture/Veg_prod/length_of_growing_period.pdf" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}>growing and picking periods</a>, and{' '}
                <a href="https://www.kzndard.gov.za/images/Documents/Horticulture/Veg_prod/successional_cropping.pdf" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}>succession limits and farmer choice</a>.
              </p>
            </DisclosureCard>

            {/* Two standing explainers. Side by side once there is room for
                two readable columns, stacked below that — left full-width they
                would run to a 200-character measure on a desktop. */}
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))' }}>
              <RotationExplanationCard />
              <OrganicGuideCard />
            </div>

            <div className="font-sans mt-4 text-center mx-auto" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5, maxWidth: 820 }}>
              Planning guide only — sow windows are general. Adjust to your local rainfall, frost dates and microclimate.
            </div>
            </>
            )}
          </div>
        </div>
      )}

      {/* Crop picker modal */}
      {allowCataloguePlanning && pickerBedId && (
        <CropPickerModal
          search={pickerSearch}
          onSearch={setPickerSearch}
          crop={pickerCrop}
          month={pickerMonth}
          pattern={pattern}
          fraction={pickerFraction}
          onFraction={setPickerFraction}
          variety={pickerVariety}
          onVariety={setPickerVariety}
          growingZones={growingZones}
          existing={pickerExisting}
          onExisting={setPickerExisting}
          overlapWarning={pickerOverlapWarning}
          hasUnverifiedTiming={pickerHasUnverifiedTiming}
          isEditing={!!editingPlantingId}
          favouriteCropKeys={favouriteCropKeys}
          onToggleFavourite={toggleFavourite}
          allowBedSharing={allowBedSharing}
          onEnableBedSharing={toggleAllowBedSharing}
          onPick={pickCrop}
          onBack={() => setPickerCrop(null)}
          onMonth={setPickerMonth}
          onConfirm={confirmAdd}
          onClose={closePicker}
          isPlot={beds.find((b) => b.id === pickerBedId)?.kind === 'plot'}
        />
      )}

      {/* Planting popover */}
      {siteSurveyOpen && surveySiteId && <SiteSurveySheet
        key={surveySiteId}
        placeId={siteSurvey?.placeId || surveySiteId}
        coords={{ lat: siteLat!, lon: siteLon! }}
        annualRainfallMm={siteClimate?.annualMm}
        onSaved={(survey) => { setSurveySnapshot({ siteId: surveySiteId, survey }); setSiteSurveyOpen(false); }}
        onClose={() => setSiteSurveyOpen(false)}
      />}
      {allowCataloguePlanning && activePlanting && !hasGrowerCycleMarker(activePlanting) && (
        <PlantingPopover
          planting={activePlanting}
          bedAreaM2={bedAreaFor(activePlanting.bedId)}
          allPlantings={plantings}
          onEdit={() => { openEditPicker(activePlanting); setActivePlanting(null); }}
          onRemove={() => { removePlanting(activePlanting.id); setActivePlanting(null); }}
          onClose={() => setActivePlanting(null)}
        />
      )}

      {/* Auto-suggest: questionnaire + review */}
      {allowCataloguePlanning && !hasOwnRecords && autoPhase !== 'idle' && beds.length > 0 && (
        <AutoSuggestModal
          phase={autoPhase}
          goal={aGoal} onGoal={chooseGoal}
          focusCount={aFocusCount} onFocusCount={setAFocusCount}
          groups={aGroups} onToggleGroup={toggleGroup}
          cropKeys={aCropKeys} onToggleCrop={toggleAutoCrop} onSetCrops={setACropKeys}
          mixState={!mixSiteKey ? 'unavailable' : !savedMix ? 'none' : sameMix(savedMix, { groups: aGroups, cropKeys: aCropKeys }) ? 'saved' : 'changed'}
          onSaveMix={saveMix} onResetMix={resetMix}
          rhythm={aRhythm} onRhythm={setARhythm}
          planTiming={aPlanTiming} onPlanTiming={setAPlanTiming}
          generating={autoGenerating} idealMeta={idealMeta}
          hasCurrentPlantings={plantings.length > 0}
          pattern={pattern} calendarLabel={calendarLabel} calendarBasis={calendarBasis} climateSource={climateSource} climateMissing={climateMissing} referenceName={region?.name ?? null}
          calendarChoice={chosenCalendar} automaticCalendar={calendarInUse.automatic} sampleCalendarSet={sampleCalendar !== null} canChooseCalendar={!!calendarScopeId} onCalendarChoice={chooseSowingCalendar}
          rotateCrops={aRotateCrops} onRotateCrops={setARotateCrops}
          allowVinesInBeds={aAllowVinesInBeds} onAllowVinesInBeds={setAAllowVinesInBeds}
          allowMixedCropsInBed={aAllowMixedCropsInBed} onAllowMixedCropsInBed={setAAllowMixedCropsInBed}
          reliableIrrigation={aReliableIrrigation} onReliableIrrigation={setAReliableIrrigation}
          siteClimate={siteClimate}
          siteObservationNotes={productionGuide.siteObservations.slice(0, 2).flatMap((item) => item.lines)}
          beds={beds}
          siteId={productionSiteId}
          nurserySettings={plan?.nursery}
          currentPlantings={plantings}
          now={{ year: new Date().getFullYear(), month: currentMonth }}
          result={autoResult}
          onGenerate={runAutoSuggest}
          onAccept={acceptAutoSuggest}
          onBackToQuestions={() => setAutoPhase('questions')}
          onClose={() => setAutoPhase('idle')}
        />
      )}

      {/* Lima in the document flow. The draggable FAB was measured covering a "Green beans
          (69%)" Gantt bar button here even after the right-dock offset it had been given —
          the plan scrolls horizontally, so no resting position is safe. components/ChatWidget.tsx
          excludes this route; this is the help it owes. */}
      <LimaBar />

    </div>
  );
}

export default function FacilitatorCropsPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100dvh', background: 'var(--bg-0)' }} />}>
      <FacilitatorCropsPageInner />
    </Suspense>
  );
}

// ── Empty state ──────────────────────────────────────────────────────────

function EmptyState({ onVirtual, designHref }: { onVirtual: () => void; designHref: string }) {
  const { lang } = useLanguage();
  return (
    <div className="flex-1 flex items-center justify-center px-6">
      <div className="text-center" style={{ maxWidth: 360 }}>
        <div><Sprout size={40} aria-hidden style={{ color: 'var(--color-forest-700)' }} /></div>
        <div className="font-display font-semibold mt-2" style={{ fontSize: 'clamp(18px, 1.5vw, 21px)', color: 'var(--text-primary)' }}>{cropUi(lang, 'No beds designed yet', 'Ayikho imibhede eklanyiwe okwamanje')}</div>
        <p className="font-sans mt-1.5" style={{ fontSize: 14, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {cropUi(lang, 'Place veg beds on the Planting step first — then come back here to plan what goes in them.', 'Qala ngokubeka imibhede yemifino esigabeni sokuTshala — bese ubuya lapha uzohlela okuzotshalwa kuyo.')}
        </p>
        <Link
          href={designHref}
          className="inline-flex items-center justify-center mt-4 px-4 py-2 rounded-xl font-display font-semibold"
          style={{ fontSize: 14, background: '#1F4D2B', color: '#F7F2E9', textDecoration: 'none' }}
        >
          ‹ {cropUi(lang, 'Back to design', 'Buyela ekwakhiweni')}
        </Link>
        <div className="mt-3">
          <button
            onClick={onVirtual}
            className="font-sans underline"
            style={{ fontSize: 13, color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}
          >
            or plan without a map — use one 10 m² bed
          </button>
        </div>
      </div>
    </div>
  );
}

// ── The storage story, in one place ─────────────────────────────────────
//
// The catalog has carried a sourced storageMonths, the storage CONDITIONS it
// depends on, and the source URL for ten crops — and none of it reached a
// farmer. The shelf life became a gold bar on one chart; the conditions and the
// source rendered nowhere at all. A shelf life without its conditions is not a
// fact about food, it is a number: FAO's two months for butternut is two months
// for a CURED, undamaged, ventilated fruit and nothing at all for a bruised one.
// So the two always travel together, from here, wherever storage is mentioned.

function CropStorageLine({ crop }: { crop: CropDef }) {
  if (crop.storageMonths === undefined || !crop.storageConditions) return null;
  return (
    <div>
      Keeps about {crop.storageMonths} month{crop.storageMonths === 1 ? '' : 's'} in store — {crop.storageConditions}
      {crop.storageSourceUrl && (
        <>
          {' '}
          <a
            href={crop.storageSourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}
          >
            source
          </a>
        </>
      )}
    </div>
  );
}

/**
 * One month of the availability chart, opened by tapping its column.
 *
 * Fresh rows say only that the crop is in its picking window — that is all the
 * chart ever claimed. Stored rows carry the shelf life, the conditions and the
 * source, exactly as the planting sheet does, because those three together are
 * what make a "stored" square mean anything.
 */
function MonthAvailabilityDetail({
  month, items, trees = [], treeGroups = [], animals = [], onClose,
}: {
  month: number;
  items: FoodAvailabilityItem[];
  trees?: TreeAvailabilityItem[];
  treeGroups?: PlacedTreeGroup[];
  animals?: AnimalAvailabilityItem[];
  onClose: () => void;
}) {
  const { lang } = useLanguage();
  const fresh = items.filter((item) => item.status === 'fresh');
  const stored = items.filter((item) => item.status === 'stored');
  return (
    <div className="rounded-xl p-3 mt-3" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
      <div className="flex items-start justify-between gap-2 mb-1.5">
        <div className="font-display font-semibold" style={{ fontSize: 13, color: 'var(--text-primary)' }}>{monthLabel(month)}</div>
        <button onClick={onClose} aria-label={cropUi(lang, `Close ${monthLabel(month)} detail`, `Vala imininingwane ka-${monthLabel(month)}`)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 0 }}>
          <X size={14} />
        </button>
      </div>
      {/* "with a sourced shelf life", not "inside its shelf life": only crops
          with a researched storageMonths ever show as stored, so about every
          other crop this panel knows nothing — it must not claim the pantry
          is empty, only that it has nothing sourced to report. */}
      {items.length === 0 && (
        <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Nothing is scheduled for picking in the beds, and nothing with a sourced shelf life is still in store.</div>
      )}
      {trees.length > 0 && (
        <div className="mb-2 mt-1.5">
          <div className="font-sans uppercase tracking-widest mb-1" style={{ fontSize: 9.5, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>From your trees (local picking months)</div>
          {trees.map((tree) => {
            const harvest = treeGroups.find((g) => g.harvest.speciesId === tree.speciesId)?.harvest;
            const first = harvest?.yearsToFirstCrop;
            return (
              <div key={tree.speciesId} className="font-sans" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                <span className="inline-flex items-center gap-1.5"><Trees size={12} aria-hidden style={{ color: 'var(--emerald)' }} /> {tree.name} × {tree.trees}</span>
                {harvest && (
                  <span style={{ color: 'var(--text-muted)' }}>
                    {' '}— reference across SA: {formatMonthSpan(sourcedSeasonMonths(harvest))}{first ? `; first crop ${formatRange(first.value)} yrs after planting` : ''}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {animals.length > 0 && (
        <div className="mb-2 mt-1.5">
          <div className="font-sans uppercase tracking-widest mb-1" style={{ fontSize: 9.5, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>From your animals (local production months)</div>
          {animals.map((a) => {
            const e = ANIMAL_ENTERPRISES[a.enterpriseId];
            const Icon = PRODUCT_ICON[a.product];
            return (
              <div key={a.enterpriseId} className="font-sans" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                <span className="inline-flex items-center gap-1.5"><TrayArt src={enterpriseProductArtUrl(a.enterpriseId) ?? animalProductArtUrl(a.product)} label={PRODUCT_LABEL[a.product]} Fallback={Icon} color="var(--gold-dim)" /> {PRODUCT_LABEL[a.product]} · {e?.name ?? ANIMAL_LABEL[a.animal]}</span>
                {e && (
                  <span style={{ color: 'var(--text-muted)' }}>
                    {' '}— source reference: {formatMonthSpan(sourcedProductMonths(e))}{e.outputPerAnimal ? `; ${formatAmountRange(e.outputPerAnimal.value)} ${e.outputUnit}. ${animalReferenceQualifier(e, 'outputPerAnimal') ?? e.outputPerAnimal.note ?? ''}` : ''}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
      {fresh.length > 0 && (
        <div className="mb-2">
          <div className="font-sans uppercase tracking-widest mb-1" style={{ fontSize: 9.5, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>Ready to pick</div>
          {fresh.map((item) => (
            <div key={item.cropKey} className="font-sans flex items-center gap-1.5" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              <CropIcon cropKey={item.cropKey} icon={item.icon} size={13} /> {item.name}
            </div>
          ))}
        </div>
      )}
      {stored.length > 0 && (
        <div>
          <div className="font-sans uppercase tracking-widest mb-1" style={{ fontSize: 9.5, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>From store</div>
          {stored.map((item) => {
            const crop = cropByKey(item.cropKey);
            return (
              <div key={item.cropKey} className="mb-1.5">
                <div className="font-sans flex items-center gap-1.5" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                  <CropIcon cropKey={item.cropKey} icon={item.icon} size={13} /> {item.name}
                </div>
                {crop && (
                  <div className="font-sans" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                    <CropStorageLine crop={crop} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Plan notes, grouped by kind ─────────────────────────────────────────
//
// ONE renderer, two places. The review modal shows the notes of a suggestion
// the farmer has not accepted yet; the plan page shows the notes of the
// suggestion they DID accept, read back off the saved plan. They are the same
// sentences and must be ranked, grouped and collapsed the same way — a second
// copy of this markup is how the two drift until the persisted one quietly
// becomes the flat amber wall this grouping was written to kill.

function PlanNoteGroups({ notes }: { notes: PlanNote[] }) {
  // Grouped by kind, not stacked into one amber wall: the two load-bearing
  // vine warnings used to sit at positions 5-6 under twenty-six copies of a
  // per-bed rest note.
  const warnings = notes.filter((n) => n.kind === 'warning');
  const choices = notes.filter((n) => n.kind === 'choice');
  const gaps = notes.filter((n) => n.kind === 'gap');
  const basis = notes.filter((n) => n.kind === 'basis');
  return (
    <div className="flex flex-col gap-2">
      {warnings.length > 0 && (
        <div className="px-3 py-2 rounded-lg font-sans flex flex-col gap-1.5" style={{ fontSize: 12.5, background: 'rgba(192,122,30,0.12)', border: '1px solid rgba(192,122,30,0.4)', color: 'var(--gold-dim)' }}>
          {warnings.map((n, i) => <div key={i}>{n.text}</div>)}
        </div>
      )}
      {choices.length > 0 && (
        <details className="px-3 py-2 rounded-lg font-sans" style={{ fontSize: 11.5, background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
          <summary style={{ cursor: 'pointer' }}>What the planner chose, bed by bed ({choices.length})</summary>
          <ul className="flex flex-col gap-1 pt-1.5" style={{ listStyle: 'disc', paddingInlineStart: 26 }}>
            {choices.map((n, i) => <li key={i}>{n.text}</li>)}
          </ul>
        </details>
      )}
      {gaps.length > 0 && (
        <details className="px-3 py-2 rounded-lg font-sans" style={{ fontSize: 11.5, background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
          <summary style={{ cursor: 'pointer' }}>
            {/* Count BEDS, deduped: one bed can be named by two gap notes (a
                stranded-bed note plus a grouped rest one), and summing bedIds
                lengths counted it twice. */}
            {PLAN_NOTES_PANEL_COPY.gapsHeading} ({(() => {
              const seen = new Set<string>();
              let unattributed = 0;
              for (const n of gaps) {
                if (n.bedIds?.length) for (const id of n.bedIds) seen.add(id);
                else unattributed++;
              }
              return seen.size + unattributed;
            })()})
          </summary>
          <div className="flex flex-col gap-1.5 pt-1.5">
            {gaps.map((n, i) => <div key={i}>{n.text}</div>)}
          </div>
        </details>
      )}
      {basis.length > 0 && (
        <details className="px-3 py-2 rounded-lg font-sans" style={{ fontSize: 10.5, background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-muted)' }}>
          <summary style={{ cursor: 'pointer' }}>{PLAN_NOTES_PANEL_COPY.basisHeading}</summary>
          <div className="flex flex-col gap-1.5 pt-1.5">
            {basis.map((n, i) => <div key={i}>{n.text}</div>)}
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * The accepted suggestion's reasons, on the plan page itself.
 *
 * The date label is not decoration. Nothing invalidates these notes when the
 * farmer edits the plan afterwards — they describe the suggestion as it was
 * made, and the honest fix for that is to SAY when it was made rather than to
 * silently drop notes on the first hand edit (which would delete the warnings
 * exactly when a farmer started changing things).
 */
function AcceptedPlanNotesCard({ notes, generatedAt }: { notes: PlanNote[]; generatedAt: number }) {
  return (
    <div className="rounded-2xl p-4 mt-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
      <div className="font-display font-semibold" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}><Compass size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> Why this plan chose what it chose</div>
      <p className="font-sans mb-3 mt-0.5" style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
        From the plan suggested in {planNotesDateLabel(generatedAt)}. Anything you have changed by hand since is not
        described here.
      </p>
      <PlanNoteGroups notes={notes} />
    </div>
  );
}

// ── Food availability + rotation explanation ────────────────────────────

/**
 * Shared line-chart renderer for utilization/retail/wholesale — a
 * continuous trend over the month axis reads a gap or a dip far faster
 * than comparing adjacent bar heights, and a dashed reference line (100%
 * bed capacity) only makes sense as a line a series can cross. Availability
 * stays a stacked bar (fresh vs storage is a composition, not a single
 * trend, so a bar reads better there).
 */
function CropMonthViewport({ children, registerScroll, onMonthScroll }: {
  children: ReactNode;
  registerScroll: (node: HTMLDivElement | null) => void;
  onMonthScroll: (node: HTMLDivElement) => void;
}) {
  const { lang } = useLanguage();
  return (
    <div ref={registerScroll} onScroll={(event) => onMonthScroll(event.currentTarget)}
      role="region" aria-label={cropUi(lang, 'Crop chart months, scroll to match the planting calendar', 'Izinyanga zeshadi lezitshalo; skrola ukuze zihambisane nekhalenda lokutshala')} tabIndex={0}
      data-crop-chart-scroll style={{ overflowX: 'auto', marginInline: -16 }}>
      {/* Undo the card padding and reserve the same bed-label gutter. The
          plot, labels and calendar then have identical edges and scroll range.
          On a phone the gutter shrinks to a margin (globals.css .crop-chart-gutter):
          Rory, 2026-10-01, "just for the phone can we get rid of that blank space on
          the left it would give more space to show the crops". The months keep their
          width, so the shared scroll still lands on the same columns. */}
      <div className="crop-chart-track" style={{ display: 'flex', minWidth: `calc(${GRID_MIN_WIDTH}px - var(--crop-chart-gutter-cut, 0px))` }}>
        <div aria-hidden="true" className="crop-chart-gutter" style={{ width: `calc(${BED_LABEL_WIDTH}px - var(--crop-chart-gutter-cut, 0px))`, flexShrink: 0, position: 'sticky', left: 0, zIndex: 1, background: 'var(--bg-1)' }} />
        <div style={{ flex: 1, minWidth: 0 }}>{children}</div>
      </div>
    </div>
  );
}

/**
 * The line under a month name that says WHICH month it is: a "Now" pill on the first column and
 * the calendar year on every January. Always the same height, so a column with no tag keeps its
 * neighbours' baseline. See lib/month-axis.ts for why.
 */
function MonthAxisTag({ slot, fontSize = 9.5 }: { slot?: MonthAxisSlot; fontSize?: number }) {
  const tag = !slot ? null : slot.isNow ? (
    <span
      className="font-sans font-bold uppercase"
      style={{ fontSize, letterSpacing: '0.06em', padding: '0 5px', borderRadius: 999, background: 'var(--color-forest-800)', color: 'var(--bg-1)' }}
    >
      Now
    </span>
  ) : slot.showYear ? (
    <span className="font-sans font-semibold" style={{ fontSize, color: 'var(--text-secondary)' }}>{slot.year}</span>
  ) : null;
  return <div aria-hidden style={{ height: fontSize + 5, lineHeight: `${fontSize + 5}px`, whiteSpace: 'nowrap' }}>{tag}</div>;
}

/** "September 2026 (now)" — the words a screen reader and a hover tooltip get for one column. */
function monthAxisTitle(slot: MonthAxisSlot | undefined, m: number): string {
  if (!slot) return MONTHS_SHORT[m - 1];
  return `${MONTH_NAMES[slot.month - 1]} ${slot.year}${slot.isNow ? ' (now)' : ''}`;
}

function MonthLineChart({
  monthOrder, axis, values, max, color, formatLabel, labelColor, dotColor, referenceValue, tooltipFor,
}: {
  monthOrder: number[];
  /** Calendar tags per column (lib/month-axis.ts); absent = month names only. */
  axis?: MonthAxisSlot[];
  values: number[];
  max: number;
  color: string;
  formatLabel: (v: number) => string;
  labelColor?: (v: number) => string;
  dotColor?: (v: number) => string;
  referenceValue?: number;
  /** Optional per-point hover text (e.g. a crop-by-crop kg breakdown) — rendered as a native SVG <title>. */
  tooltipFor?: (i: number) => string | undefined;
}) {
  const H = 56;
  const plotRef = useRef<HTMLDivElement>(null);
  const [W, setWidth] = useState(GRID_MIN_WIDTH - BED_LABEL_WIDTH);
  useEffect(() => {
    const node = plotRef.current;
    if (!node) return;
    setWidth(node.clientWidth);
    // Content-box units match the SVG viewport even when the farmer uses
    // the app's Large text setting (root CSS zoom).
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const xAt = (i: number) => (i + 0.5) * W / monthOrder.length;
  const yAt = (v: number) => H - Math.max(0, Math.min(1, v / max)) * (H - 6) - 3;
  const points = monthOrder.map((_, i) => ({ x: xAt(i), y: yAt(values[i]), v: values[i] }));
  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${H} L ${points[0].x.toFixed(1)} ${H} Z`;
  const defaultDotColor = (v: number) => (v <= 0 ? '#D8CFBC' : color);
  return (
    <div ref={plotRef}>
      {/* Measure the shared column container: stretching only the SVG once
          left the month labels behind. Both now fill the same responsive
          width, while the measured viewBox keeps dots round after resizing. */}
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ display: 'block' }} data-crop-utilization-plot>
          {referenceValue !== undefined && (
            <line x1={0} x2={W} y1={yAt(referenceValue)} y2={yAt(referenceValue)} stroke="#C4A46A" strokeWidth={1} strokeDasharray="4 3" />
          )}
          <path d={areaPath} fill={color} opacity={0.15} />
          <path d={linePath} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={4} fill={(dotColor ?? defaultDotColor)(p.v)} stroke="var(--bg-1)" strokeWidth={1.5}>
              {tooltipFor?.(i) && <title>{tooltipFor(i)}</title>}
            </circle>
          ))}
        </svg>
        <div style={MONTH_COLUMNS} data-crop-chart-labels>
          {monthOrder.map((m, i) => (
            <div key={i} style={{ minWidth: 0, textAlign: 'center', borderLeft: i === 12 ? '2px solid #C4A46A' : undefined }} title={monthAxisTitle(axis?.[i], m)}>
              <div className="font-sans" style={{ fontSize: 10, fontWeight: i === 0 ? 700 : 500, color: i === 0 ? 'var(--color-forest-800)' : 'var(--text-muted)', marginTop: 4 }}>
                {i === 12 ? '↻ ' : ''}{MONTHS_SHORT[m - 1]}
              </div>
              <MonthAxisTag slot={axis?.[i]} fontSize={9} />
              <div className="font-mono font-semibold" style={{ fontSize: 11, color: labelColor ? labelColor(values[i]) : 'var(--text-primary)', marginTop: 2 }}>
                {formatLabel(values[i])}
              </div>
            </div>
          ))}
        </div>
    </div>
  );
}

const TRAY_COLS = 2;
const TRAY_ICON = 18;
const TRAY_GAP = 4;

/** The bounded, tinted box one month's icons sit in — two to a row, so a month's picture can't
 * run into the next column. `rows` is the tallest month's row count, so every tray in a row of
 * the chart starts and ends on the same line. */
function IconTray({ count, tint, rows, dashed = false, children }: { count: number; tint: string; rows: number; dashed?: boolean; children?: ReactNode }) {
  if (rows === 0) return null;
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: `repeat(${TRAY_COLS}, ${TRAY_ICON}px)`,
      gridAutoRows: TRAY_ICON,
      gap: TRAY_GAP,
      justifyContent: 'center',
      alignContent: count === 0 ? 'center' : 'start',
      minHeight: rows * TRAY_ICON + (rows - 1) * TRAY_GAP + 8,
      margin: '4px 4px 0',
      padding: 4,
      borderRadius: 6,
      background: count === 0 ? 'transparent' : `rgba(${tint},0.14)`,
      border: count === 0 || dashed ? '1px dashed var(--border)' : `1px solid rgba(${tint},0.4)`,
    }}>
      {children}
    </div>
  );
}

function AvailabilityIconTray({ items, tint, rows }: { items: FoodAvailabilityItem[]; tint: string; rows: number }) {
  return (
    <IconTray count={items.length} tint={tint} rows={rows}>
      {items.map((item, idx) => (
        <CropIcon key={`${item.cropKey}-${idx}`} cropKey={item.cropKey} icon={item.icon} size={TRAY_ICON} />
      ))}
    </IconTray>
  );
}

function AvailabilityRowLabel({ children }: { children: ReactNode }) {
  return <div className="font-sans" style={{ gridColumn: '1 / -1', fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', margin: '8px 4px 2px' }}>{children}</div>;
}

// A named row stops field staples disappearing among fresh vegetables. Both
// use the same crop artwork and retain their sourced fresh/storage status.
function CropAvailabilityRow({ label, slots, axis, openMonth, onToggleMonth }: {
  label: string; slots: FoodAvailabilityItem[][]; axis: MonthAxisSlot[];
  openMonth: number | null; onToggleMonth: (index: number) => void;
}) {
  const fresh = slots.map(slot => slot.filter(item => item.status === 'fresh'));
  const stored = slots.map(slot => slot.filter(item => item.status === 'stored'));
  const freshRows = Math.max(1, Math.ceil(Math.max(0, ...fresh.map(slot => slot.length)) / TRAY_COLS));
  const storedRows = Math.ceil(Math.max(0, ...stored.map(slot => slot.length)) / TRAY_COLS);
  return <div style={{ ...MONTH_COLUMNS, marginTop: 6 }} data-crop-food-row={label}>
    <AvailabilityRowLabel>{label}</AvailabilityRowLabel>
    {slots.map((slot, i) => <button key={i} type="button"
      onClick={() => onToggleMonth(i)} aria-expanded={openMonth === i}
      aria-label={`${monthAxisTitle(axis[i], axis[i]?.month ?? 1)}: ${label} — ${slot.length ? slot.map(item => `${item.name}, ${item.status}`).join('; ') : 'nothing scheduled'}, tap for detail`}
      style={{ minWidth: 0, minHeight: 44, border: 'none', borderLeft: i === 12 ? '2px solid #C4A46A' : undefined, borderRadius: 6, background: openMonth === i ? 'var(--bg-2)' : 'none', padding: '0 0 2px', cursor: 'pointer' }}>
      <AvailabilityIconTray items={fresh[i]} tint="127,174,110" rows={freshRows} />
      {storedRows > 0 && <AvailabilityIconTray items={stored[i]} tint="212,160,23" rows={storedRows} />}
    </button>)}
  </div>;
}

/** One picture in a tree or animal tray: the studio's own artwork, or a Lucide stand-in when a
 * kind has none yet (never an emoji — CLAUDE.md). */
function TrayArt({ src, label, Fallback, color }: { src: string | null; label: string; Fallback: LucideIcon; color: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- 18px sprite, next/image adds nothing here
    <img src={src} alt="" title={label} width={TRAY_ICON} height={TRAY_ICON} style={{ width: TRAY_ICON, height: TRAY_ICON, objectFit: 'contain' }} />
  ) : (
    <span title={label} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: TRAY_ICON, height: TRAY_ICON }}>
      <Fallback size={14} aria-hidden style={{ color }} />
    </span>
  );
}

/** A month's animal items, one per enterprise: a layer flock giving eggs AND meat is one hen in
 * the tray (the detail panel lists both products), not two identical pictures. */
function animalTrayItems(slot: AnimalAvailabilityItem[]): AnimalAvailabilityItem[][] {
  const byEnterprise = new Map<string, AnimalAvailabilityItem[]>();
  for (const item of slot) byEnterprise.set(item.enterpriseId, [...(byEnterprise.get(item.enterpriseId) ?? []), item]);
  return [...byEnterprise.values()];
}

/**
 * The food forest's tray under each month, a third box after the veg's fresh and stored ones.
 *
 * Rory, 2026-09-29: "i would prefer icons of fruit and berries just like the others so a 3rd, 4th
 * little box … food forest products etc with icons". It used to be a count of tree kinds beside a
 * Lucide tree, which said how many but not which. Each kind in season now shows what it gives —
 * the fruit, nut or berry (lib/species-art.ts speciesFruitArtworkUrl), not the tree: "instead of
 * fruit trees as the icons make them actual fruit" (Rory, 2026-09-29). Still no kilograms: the
 * sources give a picking span, not a monthly curve, the same reason the bars above carry none.
 * The tray is a button onto the same month detail as its bar.
 */
function TreeAvailabilityRow({ slots, axis, openMonth, onToggleMonth }: {
  slots: TreeAvailabilityItem[][];
  axis: MonthAxisSlot[];
  openMonth: number | null;
  onToggleMonth: (index: number) => void;
}) {
  const rows = Math.max(1, Math.ceil(Math.max(0, ...slots.map((slot) => slot.length)) / TRAY_COLS));
  return (
    <div style={{ ...MONTH_COLUMNS, marginTop: 6 }} data-crop-tree-availability>
      <AvailabilityRowLabel>Fruit, nuts &amp; berries</AvailabilityRowLabel>
      {slots.map((slot, i) => (
        <div key={i} style={{ minWidth: 0, textAlign: 'center', borderLeft: i === 12 ? '2px solid #C4A46A' : undefined }}>
          <button
            type="button"
            onClick={() => onToggleMonth(i)}
            aria-expanded={openMonth === i}
            aria-label={`${monthAxisTitle(axis[i], axis[i]?.month ?? 1)}: ${slot.length === 0 ? 'no tree season' : `${slot.map((t) => t.name).join(', ')} in season`}, tap for detail`}
            style={{ display: 'block', width: '100%', minHeight: 44, background: openMonth === i ? 'var(--bg-2)' : 'none', border: 'none', borderRadius: 6, padding: '0 0 2px', cursor: 'pointer' }}
          >
            <IconTray count={slot.length} tint="46,107,58" rows={rows}>
              {slot.map((tree) => (
                <TrayArt key={tree.speciesId} src={speciesFruitArtworkUrl(tree.speciesId)} label={`${tree.name} × ${tree.trees}`} Fallback={Trees} color="var(--emerald)" />
              ))}
            </IconTray>
          </button>
        </div>
      ))}
    </div>
  );
}

/** Chosen enterprises show their food product; unassigned housing never enters this tray. */
function AnimalAvailabilityRow({ slots, axis, openMonth, onToggleMonth }: {
  slots: AnimalAvailabilityItem[][];
  axis: MonthAxisSlot[];
  openMonth: number | null;
  onToggleMonth: (index: number) => void;
}) {
  const grouped = slots.map(animalTrayItems);
  const rows = Math.max(1, Math.ceil(Math.max(0, ...grouped.map((g) => g.length)) / TRAY_COLS));
  return (
    <div style={{ ...MONTH_COLUMNS, marginTop: 6 }} data-crop-animal-availability>
      <AvailabilityRowLabel>Animal products</AvailabilityRowLabel>
      {grouped.map((groups, i) => (
        <div key={i} style={{ minWidth: 0, textAlign: 'center', borderLeft: i === 12 ? '2px solid #C4A46A' : undefined }}>
          <button
            type="button"
            onClick={() => onToggleMonth(i)}
            aria-expanded={openMonth === i}
            aria-label={`${monthAxisTitle(axis[i], axis[i]?.month ?? 1)}: ${groups.length === 0 ? 'no animal product' : slots[i].map((a) => `${PRODUCT_LABEL[a.product]} from ${ANIMAL_LABEL[a.animal].toLowerCase()}`).join(', ')}, tap for detail`}
            style={{ display: 'block', width: '100%', minHeight: 44, background: openMonth === i ? 'var(--bg-2)' : 'none', border: 'none', borderRadius: 6, padding: '0 0 2px', cursor: 'pointer' }}
          >
            <IconTray count={groups.length} tint="192,122,30" rows={rows}>
              {groups.map((items) => (
                <TrayArt
                  key={items[0].enterpriseId}
                  src={enterpriseProductArtUrl(items[0].enterpriseId) ?? animalProductArtUrl(items[0].product)}
                  label={`${ANIMAL_LABEL[items[0].animal]}: ${items.map((a) => PRODUCT_LABEL[a.product].toLowerCase()).join(', ')}`}
                  Fallback={PRODUCT_ICON[items[0].product]}
                  color="var(--gold-dim)"
                />
              ))}
            </IconTray>
          </button>
        </div>
      ))}
    </div>
  );
}

type FoodValueMode = 'availability' | 'utilization' | 'value';

function FoodAvailabilityChart({
  monthOrder, axis, availability, yieldBenchmark, utilization, plantings, priceOverrides, onPriceOverrideChange,
  cashflowSettings, onCashflowSettingsChange, yearMode, onYearModeChange, registerScroll, onMonthScroll,
  treeGroups, treeAvailability, includeTrees, onIncludeTreesChange,
  animalAvailability, includeAnimals, onIncludeAnimalsChange,
}: {
  monthOrder: number[];
  axis: MonthAxisSlot[];
  availability: FoodAvailabilityItem[][];
  treeGroups: PlacedTreeGroup[];
  treeAvailability: TreeAvailabilityItem[][];
  includeTrees: boolean;
  onIncludeTreesChange: (next: boolean) => void;
  animalAvailability: AnimalAvailabilityItem[][];
  includeAnimals: boolean;
  onIncludeAnimalsChange: (next: boolean) => void;
  yieldBenchmark: PlanYieldBenchmark;
  utilization: number[];
  registerScroll: (node: HTMLDivElement | null) => void;
  onMonthScroll: (node: HTMLDivElement) => void;
  plantings: Planting[];
  priceOverrides: Record<string, CropPrice>;
  onPriceOverrideChange: (cropKey: string, price: CropPrice) => void;
  cashflowSettings: CashflowSettings;
  onCashflowSettingsChange: (s: CashflowSettings) => void;
  yearMode: 'established' | 'fromToday';
  onYearModeChange: (m: 'established' | 'fromToday') => void;
}) {
  const [mode, setMode] = useState<FoodValueMode>('availability');
  // Which month column is expanded. Null = none; tapping the open one closes it.
  const [openMonth, setOpenMonth] = useState<number | null>(null);
  const [valuePriceMode, setValuePriceMode] = useState<'retail' | 'wholesale'>('retail');
  const [editingPrices, setEditingPrices] = useState(false);
  // Collapsed by default: the comparison bands are orientation, not part of
  // the plan's own numbers, and the card is already dense.
  const [showComparison, setShowComparison] = useState(false);
  // DISPLAY-ONLY household guideline (docs/CROP-PLAN-TRUTH-AUDIT-2026-08-06.md
  // bans headcount as a planting input). This state exists purely to render a
  // consumption-guideline sentence; it is never persisted and must never be
  // passed to autoSuggestPlan, bed sizing, repetitions or any lib/ function.
  // The household-guideline-guardrail test enforces both properties.
  const [householdSizeGuideline, setHouseholdSizeGuideline] = useState('');
  const cols = monthOrder.map((m, i) => {
    const items = availability[i] ?? [];
    return { m, fresh: items.filter((it) => it.status === 'fresh'), stored: items.filter((it) => it.status === 'stored') };
  });
  const maxTotal = Math.max(1, ...cols.map((c) => c.fresh.length + c.stored.length));
  const hasStoredItems = cols.some((c) => c.stored.length > 0);
  const vegetableSlots = availability.map(slot => slot.filter(item => !isStapleCropKey(item.cropKey)));
  const stapleSlots = availability.map(slot => slot.filter(item => isStapleCropKey(item.cropKey)));
  const showTreeRow = includeTrees && treeAvailability.some((slot) => slot.length > 0);
  // Only kinds with a chosen enterprise AND sourced months can put anything on the chart; a
  // switch for the rest would be a dead control (their card still says "When: not sourced").
  const chartableAnimals = (Object.keys(ANIMAL_LABEL) as AnimalKind[])
    .filter((a) => animalAvailability.some((slot) => slot.some((it) => it.animal === a)));
  const showAnimalRow = includeAnimals && chartableAnimals.length > 0;
  const isAvailabilityEmpty = cols.every((c) => c.fresh.length + c.stored.length === 0) && !showTreeRow && !showAnimalRow;
  const utilMax = Math.max(1, ...utilization);
  const pricedCropKeys = [...new Set(plantings.map((p) => p.cropKey))].filter((key) => !UNPRICED_CROPS.has(key)).sort();
  const unpricedBenchmarkCrops = yieldBenchmark.byCrop.filter((row) => !priceFor(row.cropKey, priceOverrides)).map((row) => row.name);
  const assumptionsConfirmed = cashflowSettings.confirmed === true;
  // ONE value computation for the blended Production score AND the per-kind
  // beds/plots split under it (2026-08-22, Rory: "should we give a veg beds
  // figure and a staple crops figure seperately?") — three R/m² figures off
  // one formula, so they cannot drift onto different price/slider rules.
  //
  // The formula itself now lives in lib/plan-value.ts, because the Finance
  // screen's forward card values kilograms the same way. A second inline copy
  // there would have been a second answer to "what is my plan worth", drifting
  // the first time either the loss slider, the sale channel or the home-
  // consumption rule changed — with nothing failing to say so. (That module also
  // keeps the rule that produce kept at home is valued at RETAIL whichever
  // channel is selected: reusing the wholesale toggle there understated the home
  // side and made one label describe two different calculations.)
  const scenarioValues = (rows: PlanYieldBenchmark['byCrop']) =>
    planValue(rows, priceOverrides, valuePriceMode, cashflowSettings);
  const { cash: cashIncome, home: homeValue } = scenarioValues(yieldBenchmark.byCrop);
  // 128, not the 56 it was. Rory, 2026-09-04, on a laptop: "can you make these
  // graphics bigger we have space so make use of it so we can see them better".
  // At 56px a one-crop month and a three-crop month were 8px apart and read
  // the same. Keep the larger bars when aligning them with the calendar.
  const BAR_MAX_H = 128;

  return (
    <div className="rounded-2xl p-4 mt-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
      <div className="font-display font-semibold mb-1" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}><UtensilsCrossed size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> Food, field &amp; value</div>
      <div className="inline-flex flex-wrap rounded-full p-0.5 mb-3" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
        {([['availability', 'Availability'], ['utilization', 'Field utilization'], ['value', 'Plan-cycle value']] as [FoodValueMode, string][]).map(([nextMode, label]) => (
          <button key={nextMode} onClick={() => setMode(nextMode)} className="font-sans font-semibold" style={{ fontSize: 11.5, padding: '5px 12px', borderRadius: 999, border: 'none', cursor: 'pointer', background: mode === nextMode ? '#1F4D2B' : 'transparent', color: mode === nextMode ? '#F7F2E9' : 'var(--text-secondary)' }}>
            {label}
          </button>
        ))}
      </div>

      {mode !== 'value' && (
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="inline-flex rounded-full p-0.5" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
            {([['established', 'An established year'], ['fromToday', 'From today']] as ['established' | 'fromToday', string][]).map(([nextYearMode, label]) => (
              <button key={nextYearMode} onClick={() => onYearModeChange(nextYearMode)} className="font-sans font-semibold" style={{ fontSize: 11, padding: '4px 10px', borderRadius: 999, border: 'none', cursor: 'pointer', background: yearMode === nextYearMode ? 'var(--text-secondary)' : 'transparent', color: yearMode === nextYearMode ? 'var(--bg-1)' : 'var(--text-secondary)' }}>
                {label}
              </button>
            ))}
          </div>
          <span className="font-sans" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
            {yearMode === 'established' ? 'The repeated annual timing of planned rows; one-off existing crops are not repeated.' : 'Follows the planting calendar from today; existing and one-off crops appear only in their own season.'}
          </span>
        </div>
      )}

      {mode === 'availability' && (
        <>
          {(treeGroups.length > 0 || chartableAnimals.length > 0) && (
          <div className="flex flex-wrap gap-2 mb-3">
          {treeGroups.length > 0 && (
            <button
              type="button"
              onClick={() => onIncludeTreesChange(!includeTrees)}
              aria-pressed={includeTrees}
              className="font-sans rounded-full inline-flex items-center gap-1"
              style={{ fontSize: 12, fontWeight: includeTrees ? 600 : 400, padding: '4px 10px', cursor: 'pointer', border: `1px solid ${includeTrees ? 'var(--emerald)' : 'var(--border)'}`, background: includeTrees ? 'var(--bg-2)' : 'transparent', color: includeTrees ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              <Trees size={12} aria-hidden strokeWidth={includeTrees ? 2.2 : 1.6} />
              {/* Named for what it shows. "Orchard out" read as a status, not a switch, and
                  left a farmer asking where their fruit had gone. */}
              {includeTrees ? `Fruit, nuts & berries shown · ${treeGroups.length} kind${treeGroups.length === 1 ? '' : 's'} on your map` : 'Fruit, nuts & berries hidden · tap to show'}
            </button>
          )}
          {chartableAnimals.length > 0 && (
            <button
              type="button"
              onClick={() => onIncludeAnimalsChange(!includeAnimals)}
              aria-pressed={includeAnimals}
              className="font-sans rounded-full inline-flex items-center gap-1"
              style={{ fontSize: 12, fontWeight: includeAnimals ? 600 : 400, padding: '4px 10px', cursor: 'pointer', border: `1px solid ${includeAnimals ? 'var(--gold)' : 'var(--border)'}`, background: includeAnimals ? 'var(--bg-2)' : 'transparent', color: includeAnimals ? 'var(--text-primary)' : 'var(--text-muted)' }}
            >
              <PawPrint size={12} aria-hidden strokeWidth={includeAnimals ? 2.2 : 1.6} />
              {includeAnimals ? `Animal products shown · ${chartableAnimals.map((a) => ANIMAL_LABEL[a].toLowerCase()).join(', ')}` : 'Animal products hidden · tap to show'}
            </button>
          )}
          </div>
          )}
          <p className="font-sans mb-3" style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
            Vegetables and staple crops are shown in separate rows. Green means ready to pick; gold means stored under sourced conditions. The source does not provide a within-window kg curve, so this chart deliberately shows no monthly kilograms or money.
          </p>
          {isAvailabilityEmpty ? (
            <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Add a planting with verified timing to see availability.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-3 font-sans" style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                <span className="inline-flex items-center gap-1.5"><span style={{ width: 9, height: 9, borderRadius: 2, background: '#7FAE6E', display: 'inline-block' }} /> Ready to pick</span>
                {hasStoredItems && <span className="inline-flex items-center gap-1.5"><span style={{ width: 9, height: 9, borderRadius: 2, background: '#D4A017', display: 'inline-block' }} /> Stored under named conditions</span>}
                {showTreeRow && <span className="inline-flex items-center gap-1.5"><span style={{ width: 9, height: 9, borderRadius: 2, background: 'rgba(46,107,58,0.3)', border: '1px solid rgba(46,107,58,0.6)', display: 'inline-block' }} /> Fruit, nuts &amp; berries: local picking months</span>}
                {showAnimalRow && <span className="inline-flex items-center gap-1.5"><span style={{ width: 9, height: 9, borderRadius: 2, background: 'rgba(192,122,30,0.3)', border: '1px solid rgba(192,122,30,0.6)', display: 'inline-block' }} /> Animal products: local production months</span>}
              </div>
              {showTreeRow && (
                <p className="font-sans mb-3" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  Tree months are confirmed for this farm under Fruit, nuts &amp; berries on your map{yearMode === 'fromToday' ? '; proposed plants are left out' : ''}. Regional source windows remain references until you confirm the local season and that plants already give food.
                </p>
              )}
              {showAnimalRow && (
                <p className="font-sans mb-3" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  Animal months are confirmed for this farm under Animals on your map{yearMode === 'fromToday' ? '; proposed housing is left out' : ''}. Choosing layers does not promise year-round eggs. Animals are never added to the bed bars or any per-m² figure.
                </p>
              )}
              <CropMonthViewport registerScroll={registerScroll} onMonthScroll={onMonthScroll}>
                <>
                <div style={MONTH_COLUMNS} data-crop-availability-columns>
                  {cols.map(({ m, fresh, stored }, i) => {
                    const total = fresh.length + stored.length;
                    const height = total === 0 ? 0 : Math.max(10, Math.round((total / maxTotal) * BAR_MAX_H));
                    // The two fills are separated by a 2px strip of the card, so
                    // a stored month reads as two quantities rather than one bar
                    // with a colour change. That gap has to come OUT of the bar,
                    // not be added to it, or a split month would stand taller
                    // than a solid month holding the same number of crops.
                    const GAP = 2;
                    const split = stored.length > 0 && fresh.length > 0;
                    const body = Math.max(0, height - (split ? GAP : 0));
                    const storedHeight = total === 0 ? 0 : Math.round((stored.length / total) * body);
                    const freshHeight = body - storedHeight;
                    return (
                      <div key={i} style={{ textAlign: 'center', minWidth: 0, borderLeft: i === 12 ? '2px solid #C4A46A' : undefined }}>
                        {/* A BUTTON, not a div with a tooltip. The stored half of
                            this chart carried its only explanation in a `title`
                            attribute, which on a phone — where this app is used —
                            never appears at all: the sourced shelf life and the
                            conditions it depends on were desktop-only. The hover
                            text stays for a mouse; the tap opens the same detail. */}
                        <button
                          type="button"
                          onClick={() => setOpenMonth(openMonth === i ? null : i)}
                          aria-expanded={openMonth === i}
                          aria-label={`${monthAxisTitle(axis[i], m)} — ${total === 0 ? 'nothing scheduled' : `${total} crop${total === 1 ? '' : 's'}`}, tap for detail`}
                          className="crop-availability-month"
                          style={{ display: 'block', width: '100%', background: openMonth === i ? 'var(--bg-2)' : 'none', border: 'none', borderRadius: 6, padding: '2px 0', cursor: 'pointer' }}
                        >
                          {/* Month on top, count under the bar. Rory, 2026-10-01: "change the
                              number of products with the month just switch them". The month
                              heads the column the way it heads the calendar's. */}
                          <div className="font-sans" style={{ fontSize: 12, fontWeight: i === 0 ? 700 : 500, color: i === 0 ? 'var(--color-forest-800)' : 'var(--text-muted)' }}>{i === 12 ? '↻ ' : ''}{MONTHS_SHORT[m - 1]}</div>
                          <MonthAxisTag slot={axis[i]} />
                          <div style={{ height: BAR_MAX_H, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                            {total === 0 ? <div style={{ width: '68%', height: 3, background: 'var(--border)', borderRadius: 2 }} /> : (
                              <div title={[...stored, ...fresh].map((item) => `${item.icon} ${item.name} — ${item.status}`).join('\n')} style={{ width: '68%', display: 'flex', flexDirection: 'column', gap: split ? GAP : 0 }}>
                                {/* Rounded at the data end only — the top of the
                                    column, away from the baseline it grows off. */}
                                {storedHeight > 0 && <div style={{ height: storedHeight, background: '#D4A017', borderRadius: '4px 4px 0 0' }} />}
                                {freshHeight > 0 && <div style={{ height: freshHeight, background: '#7FAE6E', borderRadius: '4px 4px 0 0' }} />}
                              </div>
                            )}
                          </div>
                          {/* The bar's own number. The icon rows below say WHICH crops;
                              without this you had to count them to learn how many, which is
                              the one thing the bar height is there to tell you. */}
                          <div className="font-mono" style={{ fontSize: 12, fontWeight: 700, height: 16, marginTop: 4, marginBottom: 2, color: total === 0 ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                            {total === 0 ? '–' : total}
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
                <CropAvailabilityRow label="Vegetables" slots={vegetableSlots} axis={axis} openMonth={openMonth} onToggleMonth={(i) => setOpenMonth(openMonth === i ? null : i)} />
                <CropAvailabilityRow label="Staple crops" slots={stapleSlots} axis={axis} openMonth={openMonth} onToggleMonth={(i) => setOpenMonth(openMonth === i ? null : i)} />
                {showTreeRow && (
                  <TreeAvailabilityRow slots={treeAvailability} axis={axis} openMonth={openMonth} onToggleMonth={(i) => setOpenMonth(openMonth === i ? null : i)} />
                )}
                {showAnimalRow && (
                  <AnimalAvailabilityRow slots={animalAvailability} axis={axis} openMonth={openMonth} onToggleMonth={(i) => setOpenMonth(openMonth === i ? null : i)} />
                )}
                </>
              </CropMonthViewport>
              {openMonth !== null && (
                <div key={openMonth} className="crop-availability-detail">
                  <MonthAvailabilityDetail
                    month={monthOrder[openMonth]}
                    items={availability[openMonth] ?? []}
                    trees={showTreeRow ? (treeAvailability[openMonth] ?? []) : []}
                    treeGroups={treeGroups}
                    animals={showAnimalRow ? (animalAvailability[openMonth] ?? []) : []}
                    onClose={() => setOpenMonth(null)}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}

      {mode === 'utilization' && (
        <>
          <p className="font-sans mb-3" style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
            Share of mapped growing area occupied each month. The planner reserves each crop through the upper end of its supported maturity and picking range to avoid double-booking; finish a crop earlier only after checking the bed.
          </p>
          <CropMonthViewport registerScroll={registerScroll} onMonthScroll={onMonthScroll}>
            <MonthLineChart monthOrder={monthOrder} axis={axis} values={utilization} max={utilMax} color="#5C7FA6" referenceValue={1} dotColor={(value) => (value <= 0 ? '#D8CFBC' : value > 1 ? '#B33A3A' : '#5C7FA6')} labelColor={(value) => (value > 1 ? '#B33A3A' : 'var(--text-primary)')} formatLabel={(value) => `${Math.round(value * 100)}%`} />
          </CropMonthViewport>
        </>
      )}

      {mode === 'value' && (
        <>
          <p className="font-sans mb-3" style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45 }}>
            What-if value for the saved plan&apos;s crop-cycle benchmark totals. It is not a monthly cashflow forecast, annual profit, live market quote or harvest promise. Default prices are an editable South African snapshot from {PRICE_SNAPSHOT_MONTHS}; confirm a real buyer and current local price before planting for sale.
          </p>
          <div className="inline-flex rounded-full p-0.5 mb-3" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
            {(['retail', 'wholesale'] as const).map((priceMode) => <button key={priceMode} onClick={() => setValuePriceMode(priceMode)} className="font-sans font-semibold" style={{ fontSize: 11, padding: '4px 10px', borderRadius: 999, border: 'none', cursor: 'pointer', background: valuePriceMode === priceMode ? 'var(--text-secondary)' : 'transparent', color: valuePriceMode === priceMode ? '#F7F2E9' : 'var(--text-secondary)' }}>{priceMode === 'retail' ? 'Direct retail' : 'Wholesale'}</button>)}
          </div>
          {plantings.length === 0 ? <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>Add plantings before building a value scenario.</div> : yieldBenchmark.areaConflictBedLabels.length > 0 ? (
            <div className="font-sans rounded-xl p-3" style={{ fontSize: 12, color: 'var(--orange)', lineHeight: 1.45, background: 'rgba(184,58,40,0.06)', border: '1px solid rgba(168,58,44,0.25)' }}>
              No value subtotal is calculated because {yieldBenchmark.areaConflictBedLabels.join(', ')} {yieldBenchmark.areaConflictBedLabels.length === 1 ? 'has' : 'have'} overlapping or invalid planting shares. Resolve the bed layout first.
            </div>
          ) : (
            <div className="rounded-xl p-3" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
              <div className="flex items-center justify-between mb-1"><span className="font-sans" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>% sold (rest kept at home)</span><span className="font-mono font-semibold" style={{ fontSize: 12 }}>{cashflowSettings.sellPercent}%</span></div>
              <input aria-label="Percent sold" type="range" min={0} max={100} value={cashflowSettings.sellPercent} onChange={(event) => onCashflowSettingsChange({ ...cashflowSettings, sellPercent: Number(event.target.value), confirmed: false })} style={{ width: '100%', accentColor: '#1F4D2B' }} />
              <div className="flex items-center justify-between mb-1 mt-2"><span className="font-sans" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>% loss or underperformance</span><span className="font-mono font-semibold" style={{ fontSize: 12 }}>{cashflowSettings.lossPercent}%</span></div>
              <input aria-label="Percent loss" type="range" min={0} max={100} value={cashflowSettings.lossPercent} onChange={(event) => onCashflowSettingsChange({ ...cashflowSettings, lossPercent: Number(event.target.value), confirmed: false })} style={{ width: '100%', accentColor: '#B33A3A' }} />
              {/* The 25% starting position and this 10-50% context come from CSIR (2021)
                  9% production + 18.3% post-harvest ≈ 25.6% cumulative, FAO Food Loss Index
                  fruit & veg 25.4%, and Molelekoa et al. (2025) 25.15% measured on 3,115
                  tomatoes across 8 SA smallholder farms — triangulation with shared data
                  ancestry, not three independent lines. */}
              <div className="font-sans mt-1" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                Typical South African smallholder losses run 10–50%. A home garden eaten within the week is often around 15%; far from a market, or in a first season, 35–50% is common.
              </div>
              <div className="mt-3 pt-3" style={{ borderTop: '1px dashed var(--border)' }}>
                <label className="font-sans flex items-center gap-2" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  <span>Household size (optional, context only)</span>
                  <input
                    aria-label="Household size for the eating guideline"
                    type="number" min={1} max={30} inputMode="numeric" placeholder="e.g. 4"
                    value={householdSizeGuideline}
                    onChange={(event) => setHouseholdSizeGuideline(event.target.value)}
                    className="font-mono rounded-lg px-2 py-1"
                    style={{ width: 64, fontSize: 12, border: '1px solid var(--border)', background: 'var(--bg-1)', color: 'var(--text-primary)' }}
                  />
                </label>
                {(() => {
                  // Display-only guideline: SA food-based dietary guidelines' 240 g of
                  // vegetables per person per day ≈ 88 kg per person per year. It describes
                  // what a household eats from ALL sources (garden, shops, neighbours); it
                  // is not a planting target and never reaches the planner.
                  const n = Math.floor(Number(householdSizeGuideline));
                  const valid = Number.isFinite(n) && n >= 1 && n <= 30;
                  return (
                    <div className="font-sans mt-1" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                      {valid
                        ? `A household of ${n} typically eats about ${n} × 88 ≈ ${Math.round((n * 88) / 10) * 10} kg of vegetables a year (South African dietary guidelines: 240 g per person per day). A household of 4 ≈ 350 kg. This is an eating guideline covering all food sources — garden and shops together — not a planting target; it does not change your plan.`
                        : 'A household of N typically eats about N × 88 kg of vegetables a year (South African dietary guidelines: 240 g per person per day). A household of 4 ≈ 350 kg. This is an eating guideline covering all food sources, not a planting target — it does not change your plan.'}
                    </div>
                  );
                })()}
              </div>
              {!assumptionsConfirmed ? (
                <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
                  <div className="font-sans mb-2" style={{ fontSize: 12, color: 'var(--gold)' }}>Not calculated yet: the sliders start at typical placeholders (100% sold, 25% loss), not an estimate for your farm. Review both assumptions first.</div>
                  <button onClick={() => onCashflowSettingsChange({ ...cashflowSettings, confirmed: true })} className="font-display font-semibold rounded-lg px-3 py-2" style={{ fontSize: 12.5, color: '#F7F2E9', background: '#1F4D2B', border: 'none', cursor: 'pointer' }}>Use these assumptions</button>
                </div>
              ) : (
                <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
                  {yieldBenchmark.growingAreaM2 > 0 && (
                    // Prominent by request (2026-08-22, Rory: "where oh where is my
                    // production score metric!!!! R/m2!"). Cash + home-use value
                    // together, because a garden that's mostly eaten at home is not
                    // less productive — it just cashes out differently. Divided by
                    // the SAME mapped growing area the kg/m² density card above
                    // uses, so the two density figures are directly comparable.
                    <div className="rounded-xl p-3 mb-3" style={{ background: '#1F4D2B' }}>
                      <div className="font-sans uppercase tracking-widest" style={{ fontSize: 10, color: '#B9CDB4' }}>Production score</div>
                      <div className="font-mono font-bold" style={{ fontSize: 'clamp(28px, 2.4vw, 34px)', color: '#F7F2E9' }}>
                        R{numberLabel(Math.round((cashIncome + homeValue) / yieldBenchmark.growingAreaM2))}
                        <span style={{ fontSize: 13, fontWeight: 500, color: '#B9CDB4' }}> /m² this plan cycle</span>
                      </div>
                      <div className="font-sans mt-1" style={{ fontSize: 11, color: '#B9CDB4', lineHeight: 1.4 }}>
                        {/* 2026-08-22, Rory: "so thats the value regardless if selling or
                            consumption and its wholesale or retail" — the one-line caption
                            said "cash + home-use value" without saying what mix of selling
                            vs. eating that blends, or which price basis the sold half uses.
                            Spell out both: it is BOTH scenarios blended by the sliders above
                            (not "regardless of" them — the split is exactly what you set),
                            and the two halves are priced differently on purpose (sold produce
                            at whichever channel is picked above; produce you eat is always
                            valued at retail, since that is the cost it replaces). */}
                        Blends both: {cashflowSettings.sellPercent}% of the harvest sold at {valuePriceMode === 'retail' ? 'direct retail' : 'wholesale'} prices, the rest ({100 - cashflowSettings.sellPercent}%) valued at what it would have cost to buy at retail instead of growing it — divided by {yieldBenchmark.growingAreaM2.toFixed(1)} m² of mapped growing area. A density figure for comparing plans or layouts, not a profit guarantee.
                      </div>
                      {/* 2026-08-22, Rory: "should we give a veg beds figure and a
                          staple crops figure seperately? that would be more heloful
                          i think" — the blend hides that beds and staple plots are
                          different economic animals: maize/dry-bean ground reads at
                          field-crop value per m² by NATURE, and averaging it into
                          the veg beds makes both halves unreadable. Shown only when
                          the plan actually has both kinds of ground — a beds-only
                          plan's split would just restate the headline. Same
                          scenarioValues() formula and the benchmark's own partition
                          fields, so the two sub-figures can never disagree with the
                          blend they sit under. */}
                      {yieldBenchmark.bedAreaM2 > 0 && yieldBenchmark.plotAreaM2 > 0 && (() => {
                        const bedsSplit = scenarioValues(yieldBenchmark.byCropBeds);
                        const plotsSplit = scenarioValues(yieldBenchmark.byCropPlots);
                        const rows: [string, { cash: number; home: number }, number][] = [
                          ['Veg beds', bedsSplit, yieldBenchmark.bedAreaM2],
                          ['Staple plots', plotsSplit, yieldBenchmark.plotAreaM2],
                        ];
                        return (
                          <div className="mt-2 pt-2" style={{ borderTop: '1px dashed rgba(185,205,180,0.4)' }}>
                            {rows.map(([label, split, areaM2]) => (
                              <div key={label} className="flex items-baseline justify-between" style={{ gap: 8 }}>
                                <span className="font-sans" style={{ fontSize: 11, color: '#B9CDB4' }}>{label} · {areaM2.toFixed(1).replace(/\.0$/, '')} m²</span>
                                <span className="font-mono font-semibold" style={{ fontSize: 14, color: '#F7F2E9' }}>
                                  R{numberLabel(Math.round((split.cash + split.home) / areaM2))}<span style={{ fontSize: 10.5, fontWeight: 500, color: '#B9CDB4' }}> /m²</span>
                                </span>
                              </div>
                            ))}
                            <div className="font-sans mt-1" style={{ fontSize: 10.5, color: '#B9CDB4', lineHeight: 1.4 }}>
                              Same sliders and prices as the blended figure. Staple ground reads low per m² by nature — maize, beans and potatoes are cheap per kilogram but store and feed the household through the year — so compare beds with beds and plots with plots, not one against the other.
                            </div>
                          </div>
                        );
                      })()}
                      {/* 2026-08-22, Rory: "can you also add what is typical forr
                          farmers market gardeners small scale farmers with limited
                          irrigation and maybe add what will reduce prodiction value
                          sucha badd irrigation etc etc". The bands below are NOT a
                          published statistic — nobody publishes smallholder value
                          in R/m² — they are derived: SA home-garden productivity
                          averages ~1.8 kg/m²/yr (≈18 t/ha across cabbage, chard,
                          beans, tomato, potato — Khumalo et al. 2021, S.Afr.J.Sci
                          home-gardening/food-insecurity study), intensive
                          market-garden beds reach 3–6 kg/m²/yr, dryland maize runs
                          0.1–0.5 kg/m² smallholder — each valued at the same
                          typical mixed retail R20–35/kg era as the price snapshot
                          this card already uses. That derivation MUST stay stated
                          in the on-screen caveat below; bands presented as a
                          published benchmark would be invented authority (see
                          docs/CROP-PLAN-TRUTH-AUDIT-2026-08-06.md's ban on
                          invented precision — the page-ux test pins the caveat to
                          this block). */}
                      <div className="mt-2 pt-2" style={{ borderTop: '1px dashed rgba(185,205,180,0.4)' }}>
                        <button onClick={() => setShowComparison((open) => !open)} className="font-sans underline" style={{ fontSize: 11, color: '#B9CDB4', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                          {showComparison ? 'Hide the comparison' : 'How does this compare to other growers?'}
                        </button>
                        {showComparison && (
                          <div className="mt-2">
                            {([
                              ['Dryland staple plot — maize, dry beans, pumpkin, no irrigation', 'R2–10'],
                              ['Home garden, limited watering', 'R10–30'],
                              ['Community or school garden, reliable basic irrigation', 'R30–60'],
                              ['Intensive market-garden beds — drip, tight succession', 'R60–150+'],
                            ] as [string, string][]).map(([label, band]) => (
                              <div key={label} className="flex items-baseline justify-between" style={{ gap: 8, marginBottom: 2 }}>
                                <span className="font-sans" style={{ fontSize: 10.5, color: '#B9CDB4', lineHeight: 1.35 }}>{label}</span>
                                <span className="font-mono" style={{ fontSize: 11.5, color: '#F7F2E9', whiteSpace: 'nowrap' }}>{band} /m²</span>
                              </div>
                            ))}
                            <div className="font-sans mt-1.5" style={{ fontSize: 10, color: '#B9CDB4', lineHeight: 1.4, fontStyle: 'italic' }}>
                              Rough bands, not a published statistic: derived from published South African yields valued at typical retail prices from the same era as this card&apos;s price snapshot. Orientation only — not targets, and not promises.
                            </div>
                            <div className="font-sans uppercase tracking-widest mt-2.5" style={{ fontSize: 9.5, color: '#B9CDB4' }}>What pulls the figure down</div>
                            <ul className="font-sans mt-1" style={{ fontSize: 10.5, color: '#B9CDB4', lineHeight: 1.5, paddingLeft: 16, margin: '4px 0 0' }}>
                              <li>Water that fails in the dry months — the single biggest driver here; one missed month can cost the whole crop cycle, which is the gap between the two irrigated bands above and the two that are not.</li>
                              <li>Ground standing bare between crops — the Field utilization tab above shows exactly which months yours stands empty.</li>
                              <li>Harvest lost or unsold — that is the % loss slider above, already in this figure.</li>
                              <li>A crop mix weighted to low price-per-kg crops. That can still be the right choice — staples store and feed the household — which is why the beds and plots figures are shown separately.</li>
                              <li>Patchy stands: poor germination never re-sown, or spacing wider than the packet calls for, quietly harvests a fraction of the bed you prepared.</li>
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  <div className="font-sans uppercase tracking-widest" style={{ fontSize: 10, color: 'var(--text-muted)' }}>Known benchmark subtotal for this plan cycle</div>
                  <div className="font-mono font-bold" style={{ fontSize: 20, color: 'var(--color-forest-800)' }}>R{numberLabel(Math.round(cashIncome))} <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-muted)' }}>cash scenario</span></div>
                  <div className="font-sans" style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.35 }}>{cashflowSettings.sellPercent}% of harvest sold, priced at {valuePriceMode === 'retail' ? 'direct retail' : 'wholesale'} rates (change the price toggle above to switch).</div>
                  {homeValue > 0.5 && (
                    <>
                      <div className="font-mono mt-1.5" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>+ R{numberLabel(Math.round(homeValue))} <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>home-use replacement-value scenario</span></div>
                      <div className="font-sans" style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.35 }}>The {100 - cashflowSettings.sellPercent}% kept at home — always valued at retail, whichever price toggle is selected above, because retail is the price you'd otherwise pay to replace it.</div>
                    </>
                  )}
                </div>
              )}
              {(yieldBenchmark.unknownYieldCrops.length > 0 || unpricedBenchmarkCrops.length > 0) && <div className="font-sans mt-2" style={{ fontSize: 11, color: 'var(--gold)', lineHeight: 1.4 }}>Subtotal excludes {[...new Set([...yieldBenchmark.unknownYieldCrops, ...unpricedBenchmarkCrops])].join(', ')} because a verified yield or usable per-kg price is missing.</div>}
            </div>
          )}
          {pricedCropKeys.length > 0 && (
            <div className="mt-3" style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
              <button onClick={() => setEditingPrices((open) => !open)} className="font-sans underline" style={{ fontSize: 11.5, color: 'var(--color-forest-800)', background: 'none', border: 'none', cursor: 'pointer' }}>{editingPrices ? 'Hide price assumptions' : '️ Review and edit price assumptions'}</button>
              {editingPrices && <div className="mt-2 space-y-2">{pricedCropKeys.map((cropKey) => {
                const crop = cropByKey(cropKey);
                const price = priceFor(cropKey, priceOverrides);
                if (!crop || !price) return null;
                return <div key={cropKey} className="font-sans rounded-lg p-2" style={{ fontSize: 12, color: 'var(--text-secondary)', background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                  <div className="flex items-center justify-between mb-1"><span><CropIcon cropKey={crop.key} icon={crop.icon} size={14} /> {crop.name}</span><span style={{ fontSize: 10, color: price.confidence === 'sourced' ? '#1F4D2B' : price.confidence === 'recommended' ? 'var(--blue)' : 'var(--gold)' }}>{price.confidence === 'sourced' ? 'dated source snapshot' : price.confidence === 'recommended' ? 'recommended price (average of prices found)' : 'rough estimate'}</span></div>
                  <div className="flex flex-wrap gap-2">
                    <label>Retail R <input type="number" min="0.01" step="0.01" value={price.retailPerKg} onChange={(event) => onPriceOverrideChange(cropKey, { ...price, retailPerKg: Number(event.target.value), confidence: 'estimated' })} style={{ width: 62, padding: '2px 4px', border: '1px solid var(--border)', borderRadius: 4 }} /> /kg</label>
                    <label>Wholesale R <input type="number" min="0.01" step="0.01" value={price.wholesalePerKg} onChange={(event) => onPriceOverrideChange(cropKey, { ...price, wholesalePerKg: Number(event.target.value), confidence: 'estimated' })} style={{ width: 62, padding: '2px 4px', border: '1px solid var(--border)', borderRadius: 4 }} /> /kg</label>
                  </div>
                </div>;
              })}</div>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/**
 * A reference card that opens when the farmer wants it. Same collapsed-by-
 * default behaviour as the Feeding/Protecting sections below, applied to the
 * two long reference cards that were permanently expanded: on a phone they put
 * ten-odd sentences of caveat between the plan and the rest of the page. The
 * always-visible summary line says what is inside, so nothing is hidden — no
 * text is removed, it is one tap away.
 */
function DisclosureCard({ title, summary, children }: {
  title: string;
  summary: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl p-4 mt-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 text-left"
        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
      >
        <span>
          <span className="font-display font-semibold block" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}>{title}</span>
          <span className="font-sans block mt-0.5" style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>{summary}</span>
        </span>
        <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="mt-3">{children}</div>}
    </div>
  );
}

function RotationExplanationCard() {
  return (
    <DisclosureCard
      title="Rotate by botanical family"
      summary="Which crops count as relatives, and why that is not the same as a food group."
    >
      <p className="font-sans mb-3" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
        Food groups describe what a household eats; rotation follows plant relatives that share pests and
        diseases. With &quot;Rotate crops&quot; on, Auto-suggest avoids an immediate repeat of the same family — for
        example potato after tomato, or beetroot after Swiss chard. It does not prescribe a universal sequence.
        The ARC crop-rotation manual treats rotation as a multi-season decision, so keep earlier-season records too.{' '}
        <a href="https://www.arc.agric.za/arc-iscw/CSA-Toolbox/Climate%20Smart%20Production%20Types/Manual/Microsoft%20Word%20-%20CA%20Crop%20rotation%20Manual.pdf" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}>Read the ARC manual</a>.
      </p>
      <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
        {Object.entries(ROTATION_FAMILY_META).map(([family, meta]) => {
          const names = CROPS.filter((crop) => rotationFamilyOf(crop) === family).map((crop) => crop.name).join(', ');
          return <div key={family}><strong style={{ color: 'var(--text-primary)' }}>{meta.label}:</strong> {names}</div>;
        })}
      </div>
    </DisclosureCard>
  );
}

/** Read-only safety boundaries for inputs and crop protection. The previous
 * card printed generic product rates and efficacy/safety claims without a
 * current registered label for the farmer's exact crop and problem. */
function OrganicGuideCard() {
  const [openSection, setOpenSection] = useState<'feed' | 'protect' | null>(null);
  return (
    <div className="rounded-2xl p-4 mt-4" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
      <div className="font-display font-semibold mb-1" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}><Leaf size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Growing organically</div>
      <p className="font-sans mb-2" style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
        This plan does not prescribe a fertiliser or pesticide programme. Soil condition, the diagnosed problem,
        the exact crop and the current South African label all matter; ask a local extension officer or qualified adviser where possible.
      </p>

      <button
        onClick={() => setOpenSection((s) => (s === 'feed' ? null : 'feed'))}
        className="w-full flex items-center justify-between font-display font-semibold"
        style={{ fontSize: 13, color: 'var(--text-primary)', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 0' }}
      >
        <span><Wheat size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Feeding your crops</span><span>{openSection === 'feed' ? '▾' : '▸'}</span>
      </button>
      {openSection === 'feed' && (
        <div className="space-y-2 pb-2 mb-2" style={{ borderBottom: '1px solid var(--border)' }}>
          <p className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            <strong>Check before adding:</strong> look at drainage, soil condition and prior amendments. Use a soil or compost analysis where accessible and local advice before deciding whether an amendment is needed. The app does not turn a generic crop name into a compost, manure, lime or fertiliser rate.
          </p>
          <p className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            <strong>Legumes can support a following crop:</strong> dry beans, green beans, peas, broad beans and groundnuts are useful rotation crops. This planner avoids immediate family repeats; it does not calculate a fertiliser credit.
          </p>
          <p className="font-sans" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            If you use a commercial input, check the current product label and your certifier&apos;s current rules. “Organic” does not establish a safe dose or prove that a product suits this soil.
          </p>
        </div>
      )}

      <button
        onClick={() => setOpenSection((s) => (s === 'protect' ? null : 'protect'))}
        className="w-full flex items-center justify-between font-display font-semibold"
        style={{ fontSize: 13, color: 'var(--text-primary)', background: 'none', border: 'none', cursor: 'pointer', padding: '6px 0' }}
      >
        <span><Bug size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} /> Protecting your crops</span><span>{openSection === 'protect' ? '▾' : '▸'}</span>
      </button>
      {openSection === 'protect' && (
        <div className="space-y-2">
          <p className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            <strong>Observe and record:</strong> note the affected crop, symptoms, which part of the plant is damaged and how the problem changes. Confirm the pest, disease or nutrient problem before treating it; similar symptoms can need different responses.
          </p>
          <p className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            <strong>Use the least hazardous suitable response:</strong> after a sound diagnosis, consider appropriate sanitation, barriers, removal or other non-chemical controls. This app does not claim that a named companion plant controls a pest.
          </p>
          <p className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-primary)', lineHeight: 1.5 }}>
            <strong>If an agricultural remedy is needed in South Africa:</strong> use only a product currently registered for the exact crop and problem. Follow its current label for dose, protective equipment, re-entry, pre-harvest interval, storage and disposal. Never infer safety from “natural” or “organic.”
          </p>
          <p className="font-sans" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Check the Department of Agriculture&apos;s{' '}
            <a href="https://www.nda.gov.za/index.php/publication/616-registered-products" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-forest-800)', textDecoration: 'underline' }}>current registered-products lists</a>{' '}
            and the label on the product in hand. Nothing in this crop plan automatically schedules a spray.
          </p>
        </div>
      )}
    </div>
  );
}

// ── Bed row + planting bars ─────────────────────────────────────────────

/**
 * The food forest's and the animals' rows in the bed calendar, under the beds.
 *
 * Rory, 2026-09-29: "include fruit and nuts and berries (also add for animal products) into this
 * calendar … instead of fruit trees as the icons make them actual fruit and if you hover … it opens
 * up as a written version of what's in that month." Each month shows what is picked — the fruit,
 * nut, berry or pod, or the egg, milk or honey — never the tree or the animal. Hover, focus or tap a
 * month for the written list. A plant or coop drawn as PROPOSED is shown faded and said to be
 * proposed: it is in the plan, but it is not cropping this year.
 */
// Rory, 2026-09-30: "I want the avocado like a cabbage planting … this makes it more clearly
// visible." Each tree kind and each animal product is its own lane of bars across the months it
// is picked, drawn like a bed's planting bars. Hover, focus or tap a bar for the written line.
const PRODUCE_ICON = 22;
// Fills under white type, fixed like the bed bars' colours: mid-green for the food forest, the
// deep ochre fill for animals.
const PRODUCE_FILL = { trees: '#2E6B3A', animals: 'var(--color-ochre-dark)' } as const;

const CALENDAR_SECTIONS = {
  veg: { label: 'Vegetables', Icon: Salad, color: 'var(--emerald)' },
  staple: { label: 'Staple crops', Icon: Wheat, color: 'var(--gold-dim)' },
  trees: { label: 'Fruit, nuts & berries', Icon: Grape, color: 'var(--emerald)' },
  animals: { label: 'Animal products', Icon: PawPrint, color: 'var(--gold-dim)' },
} as const;

/** The band that opens each of the calendar's four sections. The label sticks to the left edge,
 * so it stays readable however far the months are scrolled. */
function CalendarSectionHeader({ section }: { section: keyof typeof CALENDAR_SECTIONS }) {
  const { label, Icon, color } = CALENDAR_SECTIONS[section];
  return (
    <div data-crop-calendar-section={section} style={{ background: 'var(--bg-2)', borderBottom: '1px solid var(--border)' }}>
      <div
        className="font-sans font-semibold uppercase"
        style={{ position: 'sticky', left: 0, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', fontSize: 'clamp(10.5px, 0.8vw, 12px)', letterSpacing: '0.08em', color: 'var(--text-secondary)' }}
      >
        <Icon size={13} aria-hidden style={{ color, flexShrink: 0 }} />
        {label}
      </div>
    </div>
  );
}

/** A section with nothing to draw still keeps its place: one line saying why, and the one tap
 * that fills it when a switch is all that is hiding it. */
function CalendarSectionNote({ children, action }: { children: ReactNode; action?: { label: string; onClick: () => void } }) {
  return (
    <div style={{ borderBottom: '1px solid var(--border)' }}>
      <div className="font-sans" style={{ position: 'sticky', left: 0, maxWidth: 'min(100vw - 32px, 560px)', padding: '10px 12px', fontSize: 12.5, lineHeight: 1.4, color: 'var(--text-muted)' }}>
        {children}
        {action && (
          <button
            type="button"
            onClick={action.onClick}
            className="font-sans font-semibold rounded-full"
            style={{ display: 'block', marginTop: 8, fontSize: 12.5, padding: '6px 12px', cursor: 'pointer', border: '1px solid var(--border)', background: 'var(--bg-1)', color: 'var(--text-primary)' }}
          >
            {action.label}
          </button>
        )}
      </div>
    </div>
  );
}

function ProduceCalendarRow({ kind, months, axis, emptyText, footnote, unmarked = [] }: {
  kind: 'trees' | 'animals';
  months: CalendarProduceMonth[];
  axis: MonthAxisSlot[];
  emptyText: string;
  footnote: string | null;
  /** Products shown as a line with no month bar — honey, whose flows the sources tie to plants and rain. */
  unmarked?: CalendarUnmarkedLine[];
}) {
  const [open, setOpen] = useState<{ id: string; left: number; top: number; above: boolean } | null>(null);
  const pinned = useRef(false);
  useEffect(() => {
    if (!open) return;
    const close = () => { pinned.current = false; setOpen(null); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);

  const lanes: { key: string; name: string; text: string; standing: number; planning?: ExpectedSeason; runs: { start: number; end: number }[]; art: ReactNode }[] =
    kind === 'trees'
      ? (produceLanes(months, 'trees') as ProduceLane<CalendarTreeLine>[]).map(({ key, line, runs }) => {
        const src = speciesFruitArtworkUrl(line.speciesId);
        return {
          key, runs, name: line.name, text: treeLineText(line), standing: line.standing, planning: line.planning,
          art: src
            // eslint-disable-next-line @next/next/no-img-element -- 18px sprite
            ? <img src={src} alt="" width={PRODUCE_ICON} height={PRODUCE_ICON} style={{ width: PRODUCE_ICON, height: PRODUCE_ICON, flexShrink: 0 }} />
            : <Grape size={14} aria-hidden style={{ flexShrink: 0 }} />,
        };
      })
      : (produceLanes(months, 'animals') as ProduceLane<CalendarAnimalLine>[]).map(({ key, line, runs }) => {
        const Icon = PRODUCT_ICON[line.product];
        return {
          key, runs, name: `${PRODUCT_LABEL[line.product]} · ${line.name}`, text: animalLineText(line), standing: line.standing,
          art: <TrayArt src={enterpriseProductArtUrl(line.enterpriseId) ?? animalProductArtUrl(line.product)} label={PRODUCT_LABEL[line.product]} Fallback={Icon} color="var(--gold-dim)" />,
        };
      });
  const show = (id: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const width = 280;
    const above = r.bottom + 180 > window.innerHeight && r.top > 200;
    setOpen({ id, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: above ? r.top - 6 : r.bottom + 6, above });
  };
  const hide = () => { if (!pinned.current) setOpen(null); };
  // The section band above already says "Fruit, nuts & berries" / "Animal products".
  const title = kind === 'trees' ? 'Your trees & bushes' : 'Your animals';
  const LabelIcon = kind === 'trees' ? Grape : PawPrint;
  const monthName = (col: number) => monthAxisTitle(axis[col], axis[col]?.month ?? 1);
  const span = (run: { start: number; end: number }) =>
    run.start === run.end ? monthName(run.start) : `${monthName(run.start)} to ${monthName(run.end)}`;
  const openLane = open ? lanes.find((l) => open.id.startsWith(`${l.key}@`)) : undefined;
  const openRun = openLane?.runs[Number(open!.id.split('@')[1])];

  return (
    <div className="flex" style={{ borderBottom: '1px solid var(--border)' }} data-crop-calendar-produce={kind}>
      <div style={{ position: 'sticky', left: 0, zIndex: 2, width: BED_LABEL_WIDTH, flexShrink: 0, background: 'var(--bg-1)', borderRight: '1px solid var(--border)', padding: '10px 10px' }}>
        <div className="font-display font-semibold" style={{ fontSize: 'clamp(13px, 1vw, 15px)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 5, lineHeight: 1.2 }}>
          <LabelIcon size={14} aria-hidden style={{ color: kind === 'trees' ? 'var(--emerald)' : 'var(--gold-dim)', flexShrink: 0 }} />
          {title}
        </div>
        <div className="font-sans" style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3, lineHeight: 1.3 }}>
          From your map · tap or click a bar
        </div>
      </div>
      <div style={{ flex: '1 1 auto', minWidth: 0, position: 'relative' }}>
        {kind === 'trees' && lanes.some(lane => lane.planning) && <p className="font-sans" style={{ padding: '8px 12px 2px', fontSize: 11, color: 'var(--text-secondary)', position: 'sticky', left: BED_LABEL_WIDTH, width: stickyNoteMaxWidth(560) }}>Outlined bars: sourced planning references when established. Solid bars: locally confirmed picking months. New plants need time; references do not count towards food totals.</p>}
        {lanes.length > 0 ? (
          <div style={{ position: 'relative', padding: '6px 0' }}>
            <div style={{ ...MONTH_COLUMNS, position: 'absolute', inset: 0, pointerEvents: 'none' }}>
              {Array.from({ length: DISPLAY_MONTHS }, (_, i) => i).map((i) => (
                <div
                  key={i}
                  style={{
                    minWidth: 0,
                    borderRight: i < DISPLAY_MONTHS - 1 ? '1px solid var(--bg-2)' : 'none',
                    borderLeft: i === 12 ? '2px solid #C4A46A' : undefined,
                    background: i === 0 ? 'rgba(31,77,43,0.05)' : i >= 12 ? 'rgba(196,164,106,0.07)' : 'transparent',
                  }}
                />
              ))}
            </div>
            {lanes.map((lane) => (
              // Same touch rule as the planting lanes: 34px (30px bar) with a mouse, 48px (44px bar) on touch or a narrow window.
              <div key={lane.key} style={{ position: 'relative', height: 'var(--crop-produce-lane-h, 34px)', marginBottom: 4 }}>
                {lane.runs.map((run, r) => {
                  const id = `${lane.key}@${r}`;
                  // Proposed plants are faded, as the month list did; year two is quieter, as a bed's is.
                  const opacity = lane.planning ? (run.start >= 12 ? 0.85 : 1) : lane.standing === 0 ? (run.start >= 12 ? 0.35 : 0.45) : run.start >= 12 ? 0.55 : 1;
                  return (
                    <button
                      key={id}
                      type="button"
                      className="font-sans"
                      aria-label={`${lane.text} · ${span(run)}`}
                      aria-expanded={open?.id === id}
                      onMouseEnter={(e) => { if (!pinned.current) show(id, e.currentTarget); }}
                      onMouseLeave={hide}
                      onFocus={(e) => show(id, e.currentTarget)}
                      onBlur={() => { pinned.current = false; setOpen(null); }}
                      onClick={(e) => {
                        if (open?.id === id && pinned.current) { pinned.current = false; setOpen(null); return; }
                        pinned.current = true;
                        show(id, e.currentTarget);
                      }}
                      style={{
                        position: 'absolute', left: `${leftPct(run.start)}%`, width: `${(run.end - run.start + 1) * COL_PCT}%`, top: 2, bottom: 2,
                        background: lane.planning ? 'var(--bg-2)' : PRODUCE_FILL[kind], color: lane.planning ? 'var(--text-primary)' : '#fff', border: lane.planning ? '1.5px dashed var(--gold-dim)' : 'none', borderRadius: 6, opacity,
                        fontSize: 11, fontWeight: 600, textAlign: 'left', padding: '0 4px 0 5px', cursor: 'pointer',
                        // clip-path, not overflow: an overflow-hidden button would become the scroll
                        // box and stop the name below from sticking.
                        display: 'flex', alignItems: 'center', clipPath: 'inset(0 round 6px)', whiteSpace: 'nowrap',
                      }}
                    >
                      {/* The name sticks just right of the bed labels, so a bar that starts
                          off-screen to the left still says what it is. */}
                      <span style={{ position: 'sticky', left: BED_LABEL_WIDTH + 4, display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: '100%', minWidth: 0, overflow: 'hidden' }}>
                      {kind === 'trees' ? (
                        // A light chip, so a small fruit picture still reads on the dark bar.
                        <span style={{ width: 26, height: 26, borderRadius: 7, background: 'rgba(255,255,255,0.96)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: 'var(--emerald)' }}>
                          {lane.art}
                        </span>
                      ) : lane.art}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {lane.name}{lane.planning ? ' · reference' : ''}{lane.standing === 0 ? ' (proposed)' : ''}
                      </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        ) : unmarked.length ? null : (
          <div className="font-sans" style={{ padding: '12px 12px', fontSize: 12.5, color: 'var(--text-muted)', position: 'sticky', left: BED_LABEL_WIDTH, maxWidth: stickyNoteMaxWidth(560) }}>
            {emptyText}
          </div>
        )}
        {unmarked.map((line) => <UnmarkedProduceLine key={line.enterpriseId} line={line} />)}
        {footnote && (
          <div className="font-sans" style={{ padding: '0 12px 6px', fontSize: 11, color: 'var(--text-muted)', position: 'sticky', left: BED_LABEL_WIDTH, maxWidth: stickyNoteMaxWidth(560) }}>
            {footnote}
          </div>
        )}
      </div>
      {open && openLane && openRun && (
        <div
          role="tooltip"
          className="font-sans"
          style={{
            position: 'fixed', left: open.left, top: open.top, transform: open.above ? 'translateY(-100%)' : undefined,
            width: 280, zIndex: 60, background: 'var(--bg-1)', color: 'var(--text-primary)', border: '1px solid var(--border-strong)',
            borderRadius: 10, boxShadow: '0 8px 24px rgba(32,25,15,0.18)', padding: '10px 12px', pointerEvents: 'none',
          }}
        >
          <div className="font-display font-semibold" style={{ fontSize: 'clamp(15px, 1.1vw, 16px)', marginBottom: 2 }}>{span(openRun)}</div>
          <div style={{ fontSize: 10.5, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: 6 }}>
            {openLane.planning ? 'Planning reference - when established' : kind === 'trees' ? 'In season from your food forest' : 'From your animals'}
          </div>
          <div style={{ display: 'flex', gap: 7, alignItems: 'flex-start', fontSize: 12.5, lineHeight: 1.35, color: openLane.standing === 0 ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
            <span style={{ color: kind === 'trees' ? 'var(--emerald)' : 'var(--gold-dim)', display: 'inline-flex' }}>{openLane.art}</span>
            <span>{openLane.text}</span>
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 7, lineHeight: 1.35 }}>
            {openLane.planning ? 'Confirm local picking dates. This reference is excluded from food totals and scheduled picking jobs.' : 'Locally confirmed months for this farm. No monthly quantities are assumed.'}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Honey's line in the Animal products row: what is on the map, the rain note in place of a month
 * bar, and the recorded flows — each with its region, timing words and source — on hover, focus
 * or tap. Rory, 2026-09-30, option 1. No month is drawn, because every record is one plant's flow
 * in one place and year, not a region's honey season.
 */
function UnmarkedProduceLine({ line }: { line: CalendarUnmarkedLine }) {
  const [open, setOpen] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const pinned = useRef(false);
  useEffect(() => {
    if (!open) return;
    const close = () => { pinned.current = false; setOpen(null); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [open]);
  const width = 320;
  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const above = r.bottom + 320 > window.innerHeight && r.top > 340;
    setOpen({ left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)), top: above ? r.top - 6 : r.bottom + 6, above });
  };
  const Icon = PRODUCT_ICON[line.product];
  const docs = [...new Set(line.records.map((r) => r.source.doc))];
  const noteText = line.note?.text ?? 'Local production months are not confirmed, so no months are marked.';

  return (
    <div
      className="font-sans"
      data-crop-calendar-unmarked={line.enterpriseId}
      style={{ position: 'sticky', left: BED_LABEL_WIDTH, maxWidth: stickyNoteMaxWidth(640), padding: '8px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', borderTop: '1px dashed var(--border)' }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: line.standing === 0 ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
        <TrayArt src={enterpriseProductArtUrl(line.enterpriseId) ?? animalProductArtUrl(line.product)} label={PRODUCT_LABEL[line.product]} Fallback={Icon} color="var(--gold-dim)" />
        {unmarkedLineText(line)}
      </span>
      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{noteText}</span>
      {line.records.length > 0 && (
        <button
          type="button"
          aria-expanded={!!open}
          onMouseEnter={(e) => { if (!pinned.current) show(e.currentTarget); }}
          onMouseLeave={() => { if (!pinned.current) setOpen(null); }}
          onFocus={(e) => show(e.currentTarget)}
          onBlur={() => { pinned.current = false; setOpen(null); }}
          onClick={(e) => {
            if (open && pinned.current) { pinned.current = false; setOpen(null); return; }
            pinned.current = true;
            show(e.currentTarget);
          }}
          className="font-sans"
          style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--gold-dim)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline', textUnderlineOffset: 2 }}
        >
          {line.records.length} recorded flow{line.records.length === 1 ? '' : 's'}
        </button>
      )}
      {open && (
        <div
          role="tooltip"
          className="font-sans"
          style={{
            position: 'fixed', left: open.left, top: open.top, transform: open.above ? 'translateY(-100%)' : undefined,
            width, maxHeight: '60vh', overflowY: 'auto', zIndex: 60, background: 'var(--bg-1)', color: 'var(--text-primary)', border: '1px solid var(--border-strong)',
            borderRadius: 10, boxShadow: '0 8px 24px rgba(32,25,15,0.18)', padding: '10px 12px', pointerEvents: 'none',
          }}
        >
          <div className="font-display font-semibold" style={{ fontSize: 'clamp(15px, 1.1vw, 16px)', marginBottom: 2 }}>Recorded honey flows</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 7, lineHeight: 1.35 }}>
            Each is one plant&apos;s flow in one place, not a season for your area, so no months are marked.
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
            {line.records.map((r) => (
              <li key={`${r.region}-${r.source.page}`} style={{ fontSize: 12.5, lineHeight: 1.35 }}>
                <div style={{ fontWeight: 600 }}>{flowRecordText(r)}</div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)', fontStyle: 'italic', marginTop: 2 }}>
                  &ldquo;{r.source.quote}&rdquo;{r.source.page !== null ? ` (p. ${r.source.page})` : ''}
                </div>
                {docs.length > 1 && <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 2 }}>{r.source.doc}</div>}
              </li>
            ))}
          </ul>
          {docs.length === 1 && (
            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 8, lineHeight: 1.35 }}>Source: {docs[0]}</div>
          )}
          {line.note && (
            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', marginTop: 4, lineHeight: 1.35 }}>
              &ldquo;{line.note.source.quote}&rdquo;{line.note.source.page !== null ? ` (p. ${line.note.source.page})` : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SavedGrowerRows({ rows, wholeBookRows, context, onExport }: {
  rows: readonly Planting[]; wholeBookRows: readonly Planting[];
  context: GrowerCycleContext | null; onExport: (row: Planting) => Promise<boolean>;
}) {
  const [exportMessage, setExportMessage] = useState('');
  if (!rows.length) return null;
  const projection = context ? projectGrowerCycles(wholeBookRows, context) : null;
  return <section aria-label="Saved own dated records" className="my-4 rounded-xl border p-4 text-sm" style={{ borderColor: 'var(--border)' }}>
    <h2 className="font-display text-lg font-semibold">Saved own dated records</h2>
    <p>These records remain saved. Catalogue dates, quantities and complete food or free-land coverage are withheld for them. Legacy controls cannot edit or clear them.</p>
    {!context && <p role="status">Current saved source not checked. These records are held until their site, geometry and measured space are checked again.</p>}
    <ul className="my-2 space-y-2">{rows.map((row, i) => {
      const cycle = projection?.ownCycles.find(cycle => cycle.plantingId === row.id);
      const history = normaliseGrowerCycleAttachment(row.growerCycle);
      const evidence = history ? buildProvisionalCycleEvidence(history.assessmentSnapshot) : null;
      return <li key={`${row.id}:${i}`}><strong>{cropByKey(row.cropKey)?.name ?? 'Saved crop record'}</strong> · {cycle
        ? `Own estimates: field entry ${cycle.assessment.schedule.fieldEntryDate}; next field entry ${cycle.assessment.schedule.nextFieldEntryDate}. Planned, not an observation.`
        : 'Held: source, scope, geometry or record identity needs review. No replacement catalogue schedule is supplied.'}
        {cycle && <GrowerCycleIntent view={cycle.origin} />}
        {evidence && <details className="min-w-0 [overflow-wrap:anywhere]"><summary className="min-h-11 cursor-pointer font-semibold">Historical evidence as accepted</summary>
          <p>Saved estimates, not observed crops or current farming approval. Current operations may be held while this history remains readable.</p>
          <ul className="space-y-2">{evidence.lines.map((line, index) => <li key={index}>{line}</li>)}</ul>
          <button type="button" className="my-2 min-h-11 rounded-lg border px-3 py-2" onClick={async () => {
            setExportMessage(await onExport(row) ? 'Historical record download requested. Open the HTML file in a browser to print it.' : 'The saved record changed or could not be checked. Reopen it before downloading.');
          }}>Download historical record</button>
        </details>}</li>;
    })}</ul>
    {exportMessage && <p role="status">{exportMessage}</p>}
    <Link href="/cropplan" className="underline">Open Task Planner</Link>
  </section>;
}

function BedRow({ bed, plantings, currentMonth, onAddCrop, onTapPlanting, simple, ownRecordsHeld }: {
  bed: PlanBed;
  plantings: Planting[];
  currentMonth: number;
  onAddCrop: () => void;
  onTapPlanting: (p: Planting) => void;
  ownRecordsHeld?: boolean;
  simple: boolean;
}) {
  // Which food group(s) are currently in this bed — usually just one, but an
  // intercropped/split bed or a rolling window spanning a succession swap can
  // show more than one. Purely informational (rotation is chosen by the
  // farmer or the auto-suggest engine, not enforced here).
  const bedGroups = Array.from(new Set(
    plantings.map((p) => cropByKey(p.cropKey)).filter((c): c is CropDef => !!c).map((c) => foodGroupOf(c)),
  ));

  return (
    <div className="flex" style={{ borderBottom: '1px solid var(--border)' }}>
      <div style={{ position: 'sticky', left: 0, zIndex: 2, width: BED_LABEL_WIDTH, flexShrink: 0, background: bed.kind === 'plot' ? 'var(--bg-1)' : 'var(--bg-1)', borderRight: '1px solid var(--border)', padding: '10px 10px' }}>
        <div className="font-display font-semibold" style={{ fontSize: 'clamp(13px, 1vw, 15px)', color: 'var(--text-primary)' }}>
          {bed.label}
          {bed.kind === 'plot' && (
            <span
              className="font-sans font-semibold uppercase"
              title="A staple plot from your Design Studio map — one field crop at full area; multi-year rotation needs dated records"
              style={{ fontSize: 8.5, letterSpacing: '0.06em', color: 'var(--gold-dim)', background: 'rgba(192,122,30,0.15)', border: '1px solid rgba(192,122,30,0.35)', borderRadius: 6, padding: '1px 5px', marginLeft: 5, verticalAlign: 'middle' }}
            >
              <Wheat size={10} aria-hidden style={{ display: 'inline', verticalAlign: '-1px' }} /> plot
            </span>
          )}
        </div>
        <div className="font-mono" style={{ fontSize: 'clamp(11px, 0.85vw, 12.5px)', color: 'var(--text-muted)' }}>{bed.areaM2.toFixed(1)} m²</div>
        {bedGroups.length > 0 && (!simple || bedGroups.length === 1) && (
          <div
            className="font-sans"
            style={{ fontSize: 10, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.3 }}
            title={bedGroups.map((g) => FOOD_GROUP_META[g].label).join(', ')}
          >
            {bedGroups.map((g, i) => {
              const GroupIcon = FOOD_GROUP_META[g].Icon;
              return (
                <span key={g} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginRight: 5 }}>
                  <GroupIcon size={12} aria-hidden />
                  {bedGroups.length === 1 ? FOOD_GROUP_META[g].label : null}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <div style={{ flex: '1 1 auto', minWidth: 0, position: 'relative' }}>
        {/* month gridlines (background) — column 0 is always "this month" now */}
        <div style={{ ...MONTH_COLUMNS, position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {Array.from({ length: DISPLAY_MONTHS }, (_, i) => i).map((i) => (
            <div
              key={i}
              style={{
                minWidth: 0,
                borderRight: i < DISPLAY_MONTHS - 1 ? '1px solid var(--bg-2)' : 'none',
                borderLeft: i === 12 ? '2px solid #C4A46A' : undefined,
                background: i === 0 ? 'rgba(31,77,43,0.05)' : i >= 12 ? 'rgba(196,164,106,0.07)' : 'transparent',
              }}
            />
          ))}
        </div>
        <div style={{ position: 'relative', padding: '6px 0' }}>
          {plantings.map((p) => (
            <PlantingBar key={p.id} planting={p} currentMonth={currentMonth} onTap={() => onTapPlanting(p)} simple={simple} />
          ))}
          <div style={{ padding: '2px 8px' }}>
            <button
              onClick={onAddCrop}
              disabled={ownRecordsHeld}
              className="font-sans"
              style={{ fontSize: 12, color: 'var(--color-forest-800)', background: 'rgba(31,77,43,0.08)', border: '1px dashed rgba(31,77,43,0.3)', borderRadius: 8, padding: '3px 10px', cursor: 'pointer', minHeight: 'var(--crop-add-min-h, 26px)' }}
            >
              {ownRecordsHeld ? 'Own dated records · check Task Planner' : '+ crop'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlantingBar({ planting, currentMonth, onTap, simple }: { planting: Planting; currentMonth: number; onTap: () => void; simple: boolean }) {
  if (hasGrowerCycleMarker(planting)) return <p className="px-2 text-sm">Own dated record held from this catalogue calendar. Open the Task Planner.</p>;
  const crop = cropByKey(planting.cropKey);
  if (!crop) return null;
  const readinessStart = bedEntryMonth(planting.sowMonth, crop);
  // `entry` stays the PLANNED working transplant month for the tooltip copy;
  // the BAR geometry starts at the reservation edge (readinessStart), the
  // same edge plantingBedEntryOffsets and occupiedMonthsForPlanting use —
  // mixing the two edges drew the bar one month late and released it one
  // month past the true bed hold for tray crops.
  const entry = plannedBedEntryMonth(planting.sowMonth, crop);
  const holdStart = readinessStart;
  const harvest = crop.timingVerified === false
    ? entry
    : harvestMonthForCrop(planting.sowMonth, crop);
  // Harvest isn't always a single-month instant — cut-and-come-again crops
  // (harvestWindowMonths) go on yielding for several more months after the
  // first picking, and the bar should show the WHOLE window you can pick
  // from, not just claim "ready" for one month then vanish while the plant
  // is still actively producing. storageMonths crops (one-shot harvest,
  // kept afterward) are deliberately NOT extended here — that's a
  // fresh-in-the-BED question, not a stored-on-the-shelf one; see the Food
  // availability chart for the storage story.
  const harvestEnd = crop.timingVerified === false
    ? entry
    : harvestEndMonthForCrop(planting.sowMonth, crop);
  const latestEntry = latestBedEntryMonth(planting.sowMonth, crop);
  // Resolve the recorded SOW occurrence first, then add the nursery offset.
  // Resolving January field-entry independently from a December sowing moves
  // an existing tray cohort back a year. Planned rows repeat annually for the
  // second-year preview; observed existing rows have exactly one occurrence.
  const entryOffsets = plantingBedEntryOffsets(planting, currentMonth, DISPLAY_MONTHS);
  const instances = barInstances(entryOffsets, holdStart, harvestEnd);
  if (!instances.length) return null; // entirely outside the visible window
  const fraction = planting.areaFraction ?? 1;
  const fLabel = fractionLabel(fraction);
  // Existing (already-growing) crops get a muted olive treatment so the eye
  // separates "already there" from "still to sow" at a glance. Each bar also
  // fades from "just sown" to a golden "ready to harvest" tone across its
  // length, so you can see how far along a planting is at a glance.
  const [barFrom, barTo] = planting.existing ? BAR_FILL_EXISTING : BAR_FILL_PLANNED;
  const segMonthCount = (seg: Segment) => seg.end - seg.start + 1;
  // How many of a copy's months are its "ready to pick" window. Anchored to
  // where harvest actually STARTS (that copy's OWN unclipped start + green
  // duration), not a flat harvestWindowMonths+1 count — a flat count is only
  // correct when nothing gets clipped. When the window's right edge clips the
  // bar (a long harvestWindowMonths crop landing near the far edge), a flat
  // count swallows still-green months into the gold cap, painting the whole
  // bar as "ready" when part of it hasn't started growing yet. Clamping
  // against seg.start also still correctly renders 100% gold for an existing
  // crop whose green phase is entirely in the past.
  //
  // Measured per COPY (seg.rawStart, not the shared sowOffset): the second
  // cycle's harvest starts 12 months after the first one's, and measuring
  // both from cycle 0 would paint the repeat gold from end to end.
  const greenSpan = ((harvest - holdStart) % 12 + 12) % 12;
  const readyMonthsFor = (seg: Segment) =>
    Math.max(0, Math.min(seg.end - Math.max(seg.rawStart + greenSpan, seg.start) + 1, segMonthCount(seg)));
  // Year two is a POSITION on the axis (past the ↻ seam), not "the second copy
  // of this bar". Those two are not the same thing and using the copy index
  // looked wrong on screen: an already-growing crop resolves to a negative sow
  // offset, so ITS second copy lands in, say, March — inside year one — and
  // faded it while the bed's other bars stayed solid. Whatever sits left of the
  // seam is the year the farmer is planting; that reads full strength.
  const isYearTwo = (seg: Segment) => seg.rawStart >= 12;
  const harvestLabel = crop.harvestWindowMonths ? `${monthLabel(harvest)}-${monthLabel(harvestEnd)}` : monthLabel(harvest);
  const finishLabel = crop.timingVerified === false
    ? 'termination timing not verified'
    : crop.yieldKgPerM2 === 0 ? `cut or roll down ${harvestLabel}` : `harvest ${harvestLabel}`;

  const hasTransplantChip = !simple && !!crop.transplant && (!planting.existing || !!planting.inNursery);
  const barLabel = `${crop.name}${!simple && fLabel ? ` (${fLabel})` : ''}`;

  return (
    // Type set once here: the bar buttons and the name drawn beside a one-month bar inherit it.
    <div style={{ position: 'relative', height: 'var(--crop-lane-h, 30px)', marginBottom: 3, fontSize: 11, fontWeight: 600 }}>
      {instances.map((seg, i) => {
        const yearTwo = isYearTwo(seg);
        // A one-month bar is ~58px wide: the icon and padding leave room for
        // about "Oni…", so Onions, Lettuce, Green beans and Maize (mielies)
        // all lost their name. The bar keeps the icon and the name is drawn
        // beside it; each planting has its own lane (30px, 48px on touch), so the space is free.
        const nameBeside = segMonthCount(seg) === 1;
        // Three columns, not two: the longest label ("Maize (mielies) (83%)",
        // about 130px) is wider than the two columns that remain to the right of
        // the 22nd and would run past the grid and add scroll width.
        const nameOnLeft = seg.start >= DISPLAY_MONTHS - 3;
        const barFill = BAR_STYLE === 'gradient' ? barGradient(seg, seg.start, segMonthCount(seg), barFrom, barTo) : barFrom;
        const capShare = readyMonthsFor(seg) / segMonthCount(seg);
        // The "ready to harvest" marker — a hard colour + a line, not a blend: a
        // solid gold cap over the crop's WHOLE fresh-harvest window (one month for
        // a one-shot harvest, several for a cut-and-come-again crop), with a crisp
        // divider where it meets the growing colour. Can legitimately reach 100%
        // width (viewing a crop from partway through its own harvest window, once
        // the growing part has scrolled off the left edge), so it is drawn BEHIND
        // the name or a wide cap blots the name out. Its own corner radius stands
        // in for the clip the button no longer has.
        const harvestCap = BAR_STYLE === 'solid' ? (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute', top: 0, bottom: 0, right: 0, width: `${100 * capShare}%`,
              background: barTo, borderLeft: '2px solid rgba(255,255,255,0.85)',
              borderRadius: capShare >= 1 ? 6 : '0 6px 6px 0',
            }}
          />
        ) : null;
        return (
          <Fragment key={i}>
            <button
              onClick={onTap}
              className="font-sans"
              // The visible name sits outside a one-month button, so give the
              // button its own: an icon-only button would otherwise be unnamed.
              aria-label={nameBeside ? barLabel : undefined}
              style={{
                position: 'absolute', left: `${leftPct(seg.start)}%`, width: `${widthPct(seg)}%`, top: 2, bottom: 2,
                // Year one paints its fill on the button itself, so the label has
                // the fill as its ancestor. Year two leaves the button clear and
                // fades the fill in a layer below, so the name keeps full strength
                // (white at 50% was 1.61:1).
                background: yearTwo ? 'transparent' : barFill,
                color: yearTwo ? 'var(--text-primary)' : BAR_LABEL_INK, border: 'none', borderRadius: 6,
                fontSize: 'inherit', fontWeight: 'inherit', textAlign: 'left', padding: nameBeside ? 0 : '0 4px 0 6px',
                display: 'flex', alignItems: 'center', justifyContent: nameBeside ? 'center' : undefined,
                whiteSpace: 'nowrap', cursor: 'pointer',
              }}
              title={`${crop.name} — sow ${monthLabel(planting.sowMonth)}, ${finishLabel} · ${fLabel} bed${planting.inNursery ? ' · trays sown, not yet planted out' : planting.existing ? ' · already growing' : ''}${yearTwo ? ' · year two, the same cycle coming round again' : ''}`}
            >
              {yearTwo ? (
                // Year two is drawn quieter than the year you are about to plant.
                // It is the same plan coming round again, not a second, separately-
                // decided year — and with Rotate crops on it is explicitly NOT what
                // next season will look like. Full-strength colour on both would
                // claim a certainty this plan doesn't have. Only these layers fade.
                // The layer clips itself because an overflow-hidden button would
                // become the sticky container and the name could not follow the pan.
                <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: 6, overflow: 'hidden', opacity: 0.5, background: barFill }}>
                  {harvestCap}
                </span>
              ) : harvestCap}
              {/* Every copy carries the crop name. A repeat with no label is the
                  thing that made the far columns unreadable in the first place —
                  a farmer panning right must be able to see WHAT is in the bed
                  there without panning back a year to find out. The name sticks
                  just right of the bed labels, as the fruit rows do, so a bar
                  that starts off-screen to the left still says what it is. */}
              {nameBeside ? (
                <span style={{ position: 'relative', zIndex: 1, display: 'inline-flex' }}>
                  <CropIcon cropKey={crop.key} icon={crop.icon} size={14} />
                </span>
              ) : (
                <span style={{ position: 'sticky', left: BED_LABEL_WIDTH + 4, zIndex: 1, display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: '100%', minWidth: 0, overflow: 'hidden', lineHeight: 1 }}>
                  <CropIcon cropKey={crop.key} icon={crop.icon} size={14} />
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{barLabel}</span>
                </span>
              )}
            </button>
            {nameBeside && (
              // Not focusable and hidden from assistive tech: the button above
              // already carries this text as its name, so a second reading or a
              // second tab stop would only repeat it.
              <span
                aria-hidden="true"
                className="font-sans"
                style={{
                  position: 'absolute', top: 2, bottom: 2,
                  ...(nameOnLeft
                    ? { right: `calc(${100 - leftPct(seg.start)}% + 4px)` }
                    : { left: `calc(${leftPct(seg.start) + widthPct(seg)}% + 4px)` }),
                  display: 'flex',
                  // The "check / transplant" chip hangs over the top edge of the
                  // lane and, for a bar near the right edge, sits where the
                  // name goes; dropping the name to the lower half keeps them apart.
                  alignItems: hasTransplantChip ? 'var(--crop-chip-name-align, flex-end)' : 'center',
                  paddingBottom: hasTransplantChip ? 'var(--crop-chip-name-pad, 2px)' : 0,
                  lineHeight: 1, whiteSpace: 'nowrap',
                  color: 'var(--text-primary)', pointerEvents: 'none',
                }}
              >
                {barLabel}
              </span>
            )}
          </Fragment>
        );
      })}
      {/* The transplant marker. It used to read "(tr)", which the app's own
          owner looked at and asked what it stood for — an abbreviation nobody
          can decode is not a label, it's a puzzle. It now says the word, wears
          the same 🪴 seedling glyph the picker and the seed BOQ use for
          "raised in a tray first", and is TAPPABLE (opening the same planting
          popover the bar itself opens) so the meaning is reachable rather than
          guessable. The timeline legend below the grid spells it out too. */}
      {!simple && crop.transplant && (!planting.existing || planting.inNursery) && instances.map((seg, i) => {
        // Anchored to THIS copy's own unclipped sow offset (not re-derived
        // independently, and not shared across copies) so it always lands
        // right after that copy's sow month and never contradicts the bar
        // it belongs to.
        const trOffset = seg.rawStart;
        if (trOffset < 0 || trOffset > DISPLAY_MONTHS - 1) return null;
        return (
          <button
            key={`tr${i}`}
            onClick={onTap}
            className="font-sans"
            style={{
              // The button is the hit area, centred where the 16px chip used to sit (its centre was
              // 5px below the lane top); the drawn chip is the inner span. 24px tall on every
              // screen (WCAG 2.5.8). It is NOT 44px on touch: it sits over its bar's top edge, and a
              // taller hit area took taps from that bar and from the lane above (app/globals.css).
              // min(): a chip centred in the last columns hung ~21px past the grid's right edge, which made the
              // bed rows scroll further than the month header and drew the header 21px out of step at the far end.
              position: 'absolute', left: `min(${leftPct(trOffset) + COL_PCT / 2}%, calc(100% - 52px))`, top: 5, transform: 'translate(-50%, -50%)',
              height: 'var(--crop-chip-hit-h, 24px)', padding: 0, background: 'transparent', border: 'none',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              // --gold-dim, not --gold: 9px text on the card is 3.85:1 in --gold
              // and 5.78:1 here. The year-two fade below touches the fill and
              // border only; fading the whole chip took the label to 2.09:1.
              fontSize: 9, fontWeight: 700, color: 'var(--gold-dim)',
              whiteSpace: 'nowrap', cursor: 'pointer', lineHeight: 1.5, zIndex: 2,
            }}
            title={`Plan to transplant ${crop.name.toLowerCase()} in ${monthLabel(entry)}. Start checking seedlings in ${monthLabel(readinessStart)}; if they are still not ready by ${monthLabel(latestEntry)}, update the plan instead of treating the bed as occupied.`}
            aria-label={`Plan to transplant ${crop.name} in ${monthLabel(entry)}`}
          >
            <span style={{ position: 'relative', padding: '0 3px' }}>
              <span
                aria-hidden="true"
                style={{ position: 'absolute', inset: -1, background: 'var(--bg-1)', border: '1px solid rgba(154,96,24,0.35)', borderRadius: 4, opacity: isYearTwo(seg) ? 0.5 : 1 }}
              />
              <span style={{ position: 'relative' }}>
                <Trees size={12} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> check / transplant
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ── Crop picker modal ────────────────────────────────────────────────────

function CropPickerModal({
  search, onSearch, crop, month, pattern, fraction, onFraction, existing, onExisting, variety, onVariety, growingZones, overlapWarning, hasUnverifiedTiming,
  isEditing, favouriteCropKeys, onToggleFavourite, allowBedSharing, onEnableBedSharing, onPick, onBack, onMonth, onConfirm, onClose,
  isPlot,
}: {
  search: string;
  onSearch: (v: string) => void;
  crop: CropDef | null;
  month: number;
  pattern: RainPattern;
  fraction: number;
  onFraction: (f: number) => void;
  existing: boolean;
  onExisting: (v: boolean) => void;
  variety: string;
  onVariety: (v: string) => void;
  /** The site's growing zone(s), most likely first; empty when the site climate is unknown. */
  growingZones: GrowingZoneId[];
  /** Null when the bed can carry this planting alongside what is already there. */
  overlapWarning: BedOverlapWarning | null;
  hasUnverifiedTiming: boolean;
  isEditing: boolean;
  favouriteCropKeys: Set<string>;
  onToggleFavourite: (cropKey: string) => void;
  allowBedSharing: boolean;
  onEnableBedSharing: () => void;
  onPick: (c: CropDef) => void;
  onBack: () => void;
  onMonth: (m: number) => void;
  onConfirm: () => void;
  onClose: () => void;
  /** A staple plot takes one crop at FULL area — no fraction presets, no sharing opt-in. */
  isPlot: boolean;
}) {
  const { lang } = useLanguage();
  // The sheet is mounted only while open, so `true`: focus lands on the search field (data-autofocus),
  // Tab stays inside, Escape closes, and focus goes back to the "+ crop" or bar that opened it.
  // No `autoFocus` on the input: React applies it before effects run, so the hook would record the
  // input as the opener and hand focus back to a field that no longer exists.
  const dialogRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useDialogFocus(true, dialogRef);
  useEscapeClose(true, onClose);
  // "Back to list" remounts the search field; put the cursor back in it.
  useEffect(() => { if (!crop) searchRef.current?.focus({ preventScroll: true }); }, [crop]);
  // Favourites sort to the top of whatever's currently filtered — a quick-
  // access shortlist, same idea as Tend's personal Crop Library, just
  // without per-farmer custom crop data.
  const filtered = CROPS
    // A crop with no verified duration cannot truthfully be placed onto this
    // month-by-month schedule. Keep it in the catalog for legacy records, but
    // do not offer it as a new manual planting.
    .filter((c) => c.timingVerified !== false)
    .filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => Number(favouriteCropKeys.has(b.key)) - Number(favouriteCropKeys.has(a.key)));
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(20,16,10,0.35)' }} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="crop-picker-title"
        className="rounded-2xl"
        style={{ position: 'relative', width: '100%', maxWidth: 440, maxHeight: '82vh', overflowY: 'auto', background: 'var(--bg-1)', border: '1px solid var(--border)', boxShadow: '0 8px 32px rgba(32,25,15,0.2)' }}
      >
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--bg-1)', zIndex: 1 }}>
          <span id="crop-picker-title" className="font-display font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            {crop ? (<><CropIcon cropKey={crop.key} icon={crop.icon} size={16} /> {crop.name}</>) : cropUi(lang, 'Add a crop', 'Engeza isilimo')}
          </span>
          <button onClick={onClose} aria-label={cropUi(lang, 'Close', 'Vala')} style={SHEET_CLOSE_STYLE}>
            <X size={18} />
          </button>
        </div>

        {!crop ? (
          <div className="p-4">
            <div className="flex items-center gap-2 rounded-xl px-3 py-2 mb-3" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
              <Search size={14} style={{ color: 'var(--text-muted)' }} />
              <input
                ref={searchRef}
                data-autofocus
                value={search}
                onChange={(e) => onSearch(e.target.value)}
                placeholder={cropUi(lang, 'Search crops…', 'Sesha izitshalo…')}
                className="flex-1 font-sans outline-none bg-transparent"
                style={{ fontSize: 14, color: 'var(--text-primary)' }}
              />
            </div>
            <p className="font-sans mb-2" style={{ fontSize: 11, color: 'var(--text-muted)', lineHeight: 1.4 }}>
              Twelve dots = Jan to Dec. Green marks the months you can sow that crop in this site's rainfall pattern.
            </p>
            <div className="space-y-1">
              {filtered.map((c) => {
                const windowMonths = c.sowMonths[pattern];
                const isFav = favouriteCropKeys.has(c.key);
                return (
                  <div
                    key={c.key}
                    className="w-full flex items-center gap-1 pl-2.5 pr-1.5 py-2 rounded-xl"
                    style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}
                  >
                    <button
                      onClick={() => onPick(c)}
                      className="flex-1 min-w-0 flex items-center gap-2.5 text-left"
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    >
                      <CropIcon cropKey={c.key} icon={c.icon} size={20} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-semibold" style={{ fontSize: 13, color: 'var(--text-primary)' }}>{c.name}</span>
                          <SeedBadge transplant={!!c.transplant} />
                          {isSpaceHungry(c) && <span title="Space-hungry — wants its own bed" style={{ display: 'inline-flex', alignItems: 'center' }}><Ruler size={12} aria-hidden /></span>}
                        </div>
                        <div className="flex gap-0.5 mt-1">
                          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                            <span key={m} style={{ width: 6, height: 6, borderRadius: 2, background: windowMonths.includes(m) ? '#3F7A3C' : 'var(--border)' }} />
                          ))}
                        </div>
                      </div>
                    </button>
                    <button
                      onClick={() => onToggleFavourite(c.key)}
                      aria-label={isFav ? cropUi(lang, 'Remove from favourites', 'Susa ezintandokazini') : cropUi(lang, 'Add to favourites', 'Engeza ezintandokazini')}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 6, fontSize: 16, color: isFav ? 'var(--gold)' : '#D8CFBC' }}
                    >
                      <Star size={16} aria-hidden fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                );
              })}
              {filtered.length === 0 && (
                <div className="font-sans text-center py-6" style={{ fontSize: 13, color: 'var(--text-muted)' }}>{cropUi(lang, `No crops match “${search}”.`, `Azikho izitshalo ezihambisana nokuthi “${search}”.`)}</div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-4">
            <div className="flex items-center justify-between mb-3">
              <button onClick={onBack} className="font-sans" style={{ fontSize: 12, color: 'var(--color-forest-800)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                ‹ {cropUi(lang, 'Back to list', 'Buyela ohlwini')}
              </button>
              <button
                onClick={() => onToggleFavourite(crop.key)}
                aria-label={favouriteCropKeys.has(crop.key) ? 'Remove from favourites' : 'Add to favourites'}
                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: favouriteCropKeys.has(crop.key) ? 'var(--gold)' : '#D8CFBC' }}
              >
                <Star size={18} aria-hidden fill={favouriteCropKeys.has(crop.key) ? 'currentColor' : 'none'} />
              </button>
            </div>
            <div className="flex items-center gap-1.5 mb-2">
              <SeedBadge transplant={!!crop.transplant} large />
              {isSpaceHungry(crop) && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-sans" style={{ fontSize: 11, background: 'rgba(192,122,30,0.12)', color: 'var(--gold)', border: '1px solid rgba(192,122,30,0.3)' }}>
                  <Ruler size={12} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> space-hungry
                </span>
              )}
            </div>
            <div className="font-sans mb-3" style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {sowingInstruction(crop)}
              {crop.timingVerified === false
                ? ' · exact sow-to-finish timing is not verified'
                : ` · ${cropDurationLabel(crop)} ${crop.yieldKgPerM2 === 0 ? 'to flowering, then cut or roll down' : crop.transplant ? 'from transplant to harvest' : 'from sowing to harvest'}`}<br />
              {pickingPeriodLabel(crop) && <>Usual picking period: {pickingPeriodLabel(crop)}; the plan keeps the bed occupied through the upper end unless you finish it earlier.<br /></>}
              {crop.note}
            </div>
            {isSpaceHungry(crop) && (
              <div className="font-sans mb-3 px-2.5 py-2 rounded-lg" style={{ fontSize: 12, background: 'rgba(192,122,30,0.08)', border: '1px solid rgba(192,122,30,0.25)', color: 'var(--gold)' }}>
                <Ruler size={12} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> {crop.name} wants room to spread — best in its own dedicated bed rather than shared or split with other crops.
              </div>
            )}
            <label className="block my-4 font-sans text-sm" style={{ color: 'var(--text-primary)' }}>
              Variety / cultivar (optional)
              <input value={variety} onChange={e => onVariety(e.target.value)} maxLength={120} placeholder="Name on your seed packet" className="block w-full mt-2 rounded-lg border p-3" style={{ background: 'var(--bg-1)', color: 'var(--text-primary)' }} />
              <span className="block mt-1">Leave blank if you have not chosen one. Timing remains the crop’s general guidance.</span>
            </label>
            <VarietyGuidance crop={crop} zones={growingZones} />
            {crop.timingVerified === false && (
              <div className="font-sans mb-3 px-2.5 py-2 rounded-lg" style={{ fontSize: 12, background: 'rgba(192,122,30,0.08)', border: '1px solid rgba(192,122,30,0.25)', color: 'var(--gold)' }}>
                This legacy record can be kept or removed, but it cannot be rescheduled until a source-backed local duration is available.
              </div>
            )}
            {crop.timingVerified === false ? (
              <div className="font-sans mb-3" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Recorded sowing: <strong style={{ color: 'var(--text-primary)' }}>{monthLabel(month)}</strong> · finish timing: <strong style={{ color: 'var(--text-primary)' }}>confirm locally</strong>
              </div>
            ) : (
              <>
                <div className="font-sans uppercase tracking-widest mb-1.5" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>Sow month</div>
                <div className="grid grid-cols-6 gap-1.5 mb-1.5">
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
                    const inWindow = crop.sowMonths[pattern].includes(m);
                    const selected = m === month;
                    return (
                      <button
                        key={m}
                        onClick={() => onMonth(m)}
                        className="font-sans font-semibold rounded-lg py-1.5"
                        style={{
                          fontSize: 12,
                          background: selected ? '#1F4D2B' : inWindow ? 'rgba(63,122,60,0.12)' : 'rgba(192,122,30,0.12)',
                          color: selected ? '#F7F2E9' : inWindow ? '#1F4D2B' : 'var(--gold)',
                          border: selected ? 'none' : `1px solid ${inWindow ? 'rgba(63,122,60,0.3)' : 'rgba(192,122,30,0.35)'}`,
                          cursor: 'pointer',
                        }}
                      >
                        {MONTHS_SHORT[m - 1]}
                      </button>
                    );
                  })}
                </div>
                <div className="font-sans mb-1.5" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {crop.transplant ? 'Conservative harvest window' : 'Harvest window'}: <strong style={{ color: 'var(--text-primary)' }}>
                    {(() => {
                      const start = harvestMonthForCrop(month, crop);
                      const end = harvestEndMonthForCrop(month, crop);
                      return start === end ? monthLabel(start) : `${monthLabel(start)}–${monthLabel(end)}`;
                    })()}
                  </strong>
                  {crop.transplant && <> · check/transplant when ready <strong style={{ color: 'var(--text-primary)' }}>{monthLabel(bedEntryMonth(month, crop))}–{monthLabel(latestBedEntryMonth(month, crop))}</strong></>}
                </div>
              </>
            )}
            {crop.transplant && (
              <div className="font-sans mb-2" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{TRANSPLANT_NURSERY_GUIDANCE}</div>
            )}
            {crop.timingVerified !== false && !crop.sowMonths[pattern].includes(month) && (
              <div className="font-sans mb-3" style={{ fontSize: 11, color: 'var(--gold)' }}><TriangleAlert size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> Outside the usual sowing window for this region — still allowed.</div>
            )}

            <div className="font-sans uppercase tracking-widest mb-1.5 mt-2" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{isPlot ? 'How much of the plot?' : 'How much of the bed?'}</div>
            {isPlot ? (
              <div className="font-sans mb-2 px-2.5 py-2 rounded-lg" style={{ fontSize: 11.5, color: 'var(--text-secondary)', background: 'var(--bg-1)', border: '1px solid rgba(192,122,30,0.35)' }}>
                <Wheat size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> The whole plot — a staple plot grows one field crop at a time and rotates to a
                different botanical family in a later rotation, so there are no half-shares here.
              </div>
            ) : allowBedSharing || fraction < 1 ? (
              <>
                <div className="grid grid-cols-4 gap-1.5 mb-2">
                  {FRACTION_PRESETS.map((f) => (
                    <button
                      key={f.label}
                      onClick={() => onFraction(f.value)}
                      className="font-sans font-semibold rounded-lg py-1.5"
                      style={{
                        fontSize: 11.5,
                        background: fraction === f.value ? '#1F4D2B' : 'var(--bg-2)',
                        color: fraction === f.value ? '#F7F2E9' : 'var(--text-secondary)',
                        border: `1px solid ${fraction === f.value ? '#1F4D2B' : 'var(--border)'}`,
                        cursor: 'pointer',
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              // Off by default — splitting/intercropping a bed needs a bit of
              // gardening judgement, so it's a one-time opt-in rather than
              // offered unprompted on every crop (same reasoning as vines
              // defaulting to "grow elsewhere"). Once enabled it stays on.
              <div className="flex items-center justify-between mb-2 px-2.5 py-2 rounded-lg" style={{ background: 'var(--bg-2)', border: '1px solid var(--border)' }}>
                <span className="font-sans font-semibold" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Whole bed</span>
                <button
                  onClick={onEnableBedSharing}
                  className="font-sans underline"
                  style={{ fontSize: 11.5, color: 'var(--color-forest-800)', background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  Split this bed (intercrop or stagger a succession)?
                </button>
              </div>
            )}

            {/* Outside the fraction branch on purpose: the DEFAULT add is a whole
                bed, which shows no fraction picker, and used to get no capacity
                feedback at all. Plain words first, arithmetic in brackets after —
                this screen is read by farmers, not by a spreadsheet. */}
            {overlapWarning && crop && (
              <div className="font-sans mb-2" style={{ fontSize: 11.5, color: 'var(--gold)', lineHeight: 1.45 }}>
                {/* A staple plot reaches this too — "+ crop" is unconditional on
                    every row, and two whole-plot crops in the same months is
                    exactly the double-booking a plot most needs told about. So
                    it gets its own wording rather than being called a bed four
                    lines under "there are no half-shares here", and no
                    percentage: on a plot the answer is never a share. */}
                <TriangleAlert size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> This {isPlot ? 'plot' : 'bed'} is already carrying {listNames(overlapWarning.clashes.map((clash) => (
                  clash.months.length > 0 ? `${clash.cropName} in ${monthSpanLabel(clash.months)}` : clash.cropName
                )))}
                {' — '}adding {crop.name}{isPlot ? '' : fraction >= 1 ? ' to the whole bed' : ' on top of that'} means
                they compete for the same ground{isPlot ? ', and a staple plot grows one field crop at a time' : ''}. Still allowed.
                {isPlot ? null : (
                  <>
                    {' '}
                    <span style={{ color: 'var(--text-muted)' }}>
                      (At the busiest point they need {Math.round(overlapWarning.totalFraction * 100)}% of the bed.)
                    </span>
                  </>
                )}
              </div>
            )}

            {hasUnverifiedTiming && (
              <div className="font-sans mb-2" style={{ fontSize: 11, color: 'var(--gold)' }}>
                {/* "the space check above" is only a real reference when the
                    overlap warning actually rendered — with no overlap it
                    pointed at nothing on screen. */}
                <TriangleAlert size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> This {isPlot ? 'plot' : 'bed'} has a legacy crop whose finish timing is not verified.{' '}
                {overlapWarning
                  ? 'It is left out of the space check above; check that the ground is actually free before adding another crop.'
                  : 'The app cannot tell whether it still holds this ground, so check that the ground is actually free before adding another crop.'}
              </div>
            )}

            <label className="flex items-center gap-2 font-sans mb-3 cursor-pointer" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              <input type="checkbox" checked={existing} onChange={(e) => onExisting(e.target.checked)} style={{ accentColor: '#1F4D2B' }} />
              This is already growing (not a new planting)
            </label>

            <button
              onClick={onConfirm}
              disabled={crop.timingVerified === false}
              className="w-full font-display font-semibold rounded-xl py-2.5 mt-1"
              style={{ fontSize: 14, background: crop.timingVerified === false ? 'var(--bg-2)' : '#1F4D2B', color: crop.timingVerified === false ? 'var(--text-muted)' : '#F7F2E9', border: 'none', cursor: crop.timingVerified === false ? 'not-allowed' : 'pointer' }}
            >
              {isEditing ? cropUi(lang, 'Save changes', 'Londoloza izinguquko / Save changes') : existing ? cropUi(lang, 'Add as existing', 'Engeza njengokukhona kakade') : cropUi(lang, 'Add to bed', 'Engeza embhedeni')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Planting popover ─────────────────────────────────────────────────────

function PlantingPopover({ planting, bedAreaM2, allPlantings, onEdit, onRemove, onClose }: {
  planting: Planting;
  bedAreaM2: number;
  allPlantings: Planting[];
  onEdit: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { lang } = useLanguage();
  // Removal stays deliberately separate from choosing a crop. The accepted
  // plan does not persist the farmer's original whitelist, so this screen
  // cannot safely infer which alternative food they would actually choose.
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  // Hooks sit above the early return below. Edit (the safe, primary action) takes focus on open.
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, dialogRef);
  useEscapeClose(true, onClose);
  const crop = cropByKey(planting.cropKey);
  if (!crop) return null;
  const harvest = harvestMonthForCrop(planting.sowMonth, crop);
  const harvestEnd = harvestEndMonthForCrop(planting.sowMonth, crop);
  const harvestLabel = crop.harvestWindowMonths ? `${monthLabel(harvest)}-${monthLabel(harvestEnd)}` : monthLabel(harvest);
  const isCoverCrop = crop.yieldKgPerM2 === 0;
  const yieldKg = estimatedYieldKgAdjusted(planting, bedAreaM2, allPlantings);
  const genuinelyIntercropped = isGenuinelyIntercropped(planting, allPlantings);
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 61, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(20,16,10,0.35)' }} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="planting-detail-title"
        className="rounded-2xl p-4"
        // Long transplant and storage notes pushed Edit below a phone's screen with no way to scroll.
        style={{ position: 'relative', width: '100%', maxWidth: 300, maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', overscrollBehavior: 'contain', background: 'var(--bg-1)', border: '1px solid var(--border)', boxShadow: '0 8px 32px rgba(32,25,15,0.2)' }}
      >
        <div className="flex items-start justify-between mb-2">
          <span id="planting-detail-title" className="font-display font-semibold flex items-center gap-1.5" style={{ fontSize: 'clamp(15px, 1.15vw, 17px)', color: 'var(--text-primary)' }}>
            <CropIcon cropKey={crop.key} icon={crop.icon} size={15} /> {crop.name} <SeedBadge transplant={!!crop.transplant} />
          </span>
          <button onClick={onClose} aria-label={cropUi(lang, 'Close', 'Vala')} style={SHEET_CLOSE_STYLE}>
            <X size={16} />
          </button>
        </div>
        <div className="inline-block font-sans font-semibold mb-2 px-2 py-0.5 rounded-full" style={{ fontSize: 11, background: 'rgba(63,122,60,0.12)', color: 'var(--color-forest-800)' }}>
          {fractionLabel(planting.areaFraction ?? 1)} bed{genuinelyIntercropped ? ' — intercropped' : ''}
        </div>
        {genuinelyIntercropped && (
          <p className="font-sans mb-2" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Sharing this bed with another crop at the same time. The kilogram comparison uses each crop&apos;s allocated area only; no generic intercropping bonus or penalty is invented.
          </p>
        )}
        {planting.existing && (
          <div className="inline-block font-sans font-semibold mb-2 ml-1 px-2 py-0.5 rounded-full" style={{ fontSize: 11, background: 'rgba(140,134,84,0.18)', color: 'var(--text-secondary)' }}>
            {planting.inNursery ? 'Trays sown — not yet planted out' : 'Already growing'}
          </div>
        )}
        <div className="font-sans space-y-1 mb-3" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          <div>{crop.timingVerified === false
            ? `Recorded sowing: ${monthLabel(planting.sowMonth)} · finish timing not verified`
            : `Sow ${monthLabel(planting.sowMonth)} → ${isCoverCrop ? 'cut or roll down' : 'harvest'} ${harvestLabel}`}</div>
          <div>{sowingInstruction(crop)}{crop.timingVerified === false ? '' : ` · ${cropDurationLabel(crop)} ${crop.transplant ? 'after transplant' : 'from sowing'} ${isCoverCrop ? 'to flowering' : 'to first harvest'}`}</div>
          {pickingPeriodLabel(crop) && <div>Usual picking period: {pickingPeriodLabel(crop)} · bed reserved through the upper end unless you finish it earlier</div>}
          {crop.transplant && <div>Field-readiness window: {monthLabel(bedEntryMonth(planting.sowMonth, crop))}–{monthLabel(latestBedEntryMonth(planting.sowMonth, crop))}; transplant when ready.</div>}
          {crop.transplant && <div>{TRANSPLANT_NURSERY_GUIDANCE}</div>}
          <CropStorageLine crop={crop} />
          <div>{crop.note}</div>
        </div>
        <div className="font-mono font-bold mb-3" style={{ fontSize: 18, color: 'var(--color-forest-800)' }}>
          {hasPlanningYield(crop)
            ? `≈ ${yieldKg.toFixed(1)} kg benchmark`
            : crop.yieldKgPerM2 === 0
              ? 'Soil cover crop · no food yield'
              : 'Yield benchmark not verified'}
        </div>
        {confirmingRemove ? (
          <div className="space-y-2">
            <div className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Remove {crop.name}? To choose another crop yourself, cancel and use Edit.
            </div>
            <div className="flex gap-2">
              <button
                // The safe answer takes focus: Remove's button just unmounted under the pointer or key.
                autoFocus
                onClick={() => setConfirmingRemove(false)}
                className="flex-1 font-display font-semibold rounded-xl py-2"
                style={{ fontSize: 13, background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                {cropUi(lang, 'Cancel', 'Khansela')}
              </button>
              <button
                onClick={onRemove}
                className="flex-1 font-display font-semibold rounded-xl py-2"
                style={{ fontSize: 13, background: 'rgba(180,50,40,0.1)', color: 'var(--orange)', border: '1px solid rgba(180,50,40,0.25)', cursor: 'pointer' }}
              >
                {cropUi(lang, 'Remove crop', 'Susa isilimo / Remove crop')}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              onClick={onEdit}
              data-autofocus
              className="flex-1 font-display font-semibold rounded-xl py-2"
              style={{ fontSize: 13, background: '#1F4D2B', color: '#F7F2E9', border: 'none', cursor: 'pointer' }}
            >
              {cropUi(lang, 'Edit', 'Hlela')}
            </button>
            <button
              onClick={() => setConfirmingRemove(true)}
              className="flex-1 font-display font-semibold rounded-xl py-2"
              style={{ fontSize: 13, background: 'rgba(180,50,40,0.1)', color: 'var(--orange)', border: '1px solid rgba(180,50,40,0.25)', cursor: 'pointer' }}
            >
              {cropUi(lang, 'Remove', 'Susa / Remove')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Auto-suggest: goals questionnaire + review ──────────────────────────

const GOAL_OPTIONS: { key: GardenGoal; label: string; blurb: string }[] = [
  { key: 'family', label: 'Feed my family', blurb: 'Grow a variety for the household' },
  { key: 'commercial', label: 'Grow crops to sell', blurb: 'Concentrate chosen sale crops in a few beds' },
  { key: 'hybrid', label: 'Household and sales', blurb: 'Set aside sale beds and use the rest for household crops' },
];
const RHYTHM_OPTIONS: { key: HarvestRhythm; label: string; blurb: string }[] = [
  { key: 'steady', label: 'More regular harvests', blurb: 'Prefer staggered opportunities' },
  { key: 'few-big', label: 'A few big harvests', blurb: 'One flush at a time is fine' },
];
// Labels live in lib (IDEAL_PLAN_COPY), not here — the voice lint and the
// truth gates read the lib, and a sentence hardcoded in a component is a
// sentence no test reads.
const TIMING_OPTIONS: { key: PlanTiming; label: string; blurb: string }[] = [
  { key: 'fromNow', label: IDEAL_PLAN_COPY.fromNowLabel, blurb: IDEAL_PLAN_COPY.fromNowBlurb },
  { key: 'idealYear', label: IDEAL_PLAN_COPY.idealLabel, blurb: IDEAL_PLAN_COPY.idealBlurb },
];
function AutoSuggestModal({
  phase, goal, onGoal, focusCount, onFocusCount,
  groups, onToggleGroup, cropKeys, onToggleCrop, onSetCrops, mixState, onSaveMix, onResetMix, rhythm, onRhythm,
  planTiming, onPlanTiming, generating, idealMeta, hasCurrentPlantings,
  pattern, calendarLabel, calendarBasis, climateSource, climateMissing, referenceName, calendarChoice, automaticCalendar, sampleCalendarSet, canChooseCalendar, onCalendarChoice, rotateCrops, onRotateCrops,
  allowVinesInBeds, onAllowVinesInBeds, allowMixedCropsInBed, onAllowMixedCropsInBed, reliableIrrigation, onReliableIrrigation,
  siteClimate, siteObservationNotes, beds, siteId, nurserySettings, currentPlantings, now, result, onGenerate, onAccept, onBackToQuestions, onClose,
}: {
  phase: 'questions' | 'review';
  goal: GardenGoal; onGoal: (g: GardenGoal) => void;
  focusCount: number; onFocusCount: (n: number) => void;
  groups: FoodGroup[]; onToggleGroup: (g: FoodGroup) => void;
  cropKeys: string[]; onToggleCrop: (cropKey: string) => void; onSetCrops: (cropKeys: string[]) => void;
  /** 'unavailable' when no map is chosen to save against; 'changed' = saved mix exists but the tiles differ. */
  mixState: 'unavailable' | 'none' | 'saved' | 'changed';
  onSaveMix: () => void; onResetMix: () => void;
  rhythm: HarvestRhythm; onRhythm: (r: HarvestRhythm) => void;
  planTiming: PlanTiming; onPlanTiming: (t: PlanTiming) => void;
  /** True while the whole-year sweep runs — the Suggest button shows its busy label. */
  generating: boolean;
  /** Whole-year review metadata; null in from-now mode (review stays pixel-identical to before). */
  idealMeta: IdealYearPlan | null;
  hasCurrentPlantings: boolean;
  pattern: RainPattern;
  /** The calendar named for the grower (lib/sowing-calendar-label.ts), rain season included. */
  calendarLabel: string;
  /** Whether the grower's frost answer or the site climate chose `pattern`. */
  calendarBasis: CalendarBasis;
  /** Where the pattern came from: the site's own satellite climate, the nearest reference region, or no site at all. */
  climateSource: 'site' | 'reference' | 'none';
  /** Why a mapped site is on the fallback (read only when climateSource is 'reference'). */
  climateMissing: SiteClimateMissingReason | 'loading';
  /** Reference-region name when climateSource is 'reference'. */
  referenceName: string | null;
  /** The calendar the grower chose for this site, or null when the app decides. */
  calendarChoice: RainPattern | null;
  /** The calendar the app would use with no choice, so the "Let the app decide" option can name it. */
  automaticCalendar: RainPattern;
  /** True on the sample farm, whose automatic calendar is declared in the sample data. */
  sampleCalendarSet: boolean;
  /** False with no site or workspace to save a choice against. */
  canChooseCalendar: boolean;
  onCalendarChoice: (calendar: RainPattern | null) => void;
  rotateCrops: boolean; onRotateCrops: (v: boolean) => void;
  allowVinesInBeds: boolean; onAllowVinesInBeds: (v: boolean) => void;
  allowMixedCropsInBed: boolean; onAllowMixedCropsInBed: (v: boolean) => void;
  reliableIrrigation: boolean; onReliableIrrigation: (v: boolean) => void;
  /** The site's own monthly climate, when it resolved. Null keeps the irrigation
   * question generic rather than quoting a reference region's rain as this site's. */
  siteClimate: SiteClimate | null;
  siteObservationNotes?: string[];
  /** Beds in the parent's scope, used to label each suggested planting with its bed. */
  beds: PlanBed[];
  siteId: string | null;
  nurserySettings?: NurserySettings;
  currentPlantings: Planting[];
  now: { year: number; month: number };
  result: AutoSuggestResult | null;
  onGenerate: () => void; onAccept: () => void; onBackToQuestions: () => void; onClose: () => void;
}) {
  const { lang } = useLanguage();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, dialogRef, { initialFocus: 'container' });
  useEscapeClose(true, onClose);
  const [cropSearch, setCropSearch] = useState('');
  const nurseryForecast = useMemo(() => siteId && result
    ? buildNurseryForecast([...currentPlantings, ...result.plantings], beds, siteId, sanitiseNurserySettings(nurserySettings), now)
    : null, [currentPlantings, result, beds, siteId, nurserySettings, now]);
  const tileStyle = (active: boolean): CSSProperties => ({
    background: active ? '#1F4D2B' : 'var(--bg-1)', color: active ? '#F7F2E9' : 'var(--text-secondary)',
    border: `1px solid ${active ? '#1F4D2B' : 'var(--border)'}`, cursor: 'pointer',
  });
  const cropChoices = CROPS
    .filter((crop) => groups.length === 0 || groups.includes(foodGroupOf(crop)))
    .filter((crop) => crop.name.toLowerCase().includes(cropSearch.trim().toLowerCase()));

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 70, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={onClose} style={{ position: 'absolute', inset: 0, background: 'rgba(20,16,10,0.35)' }} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auto-suggest-title"
        // The container takes focus (not Close): the sheet is a long form and the first control is
        // a dismiss, so Enter right after opening must not throw the questions away. It is not a
        // control, so it draws no focus ring.
        className="rounded-2xl outline-none"
        style={{ position: 'relative', width: '100%', maxWidth: 480, maxHeight: '86vh', overflowY: 'auto', background: 'var(--bg-1)', border: '1px solid var(--border)', boxShadow: '0 8px 32px rgba(32,25,15,0.2)' }}
      >
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--bg-1)', zIndex: 1 }}>
          <span id="auto-suggest-title" className="font-display font-semibold inline-flex items-center gap-1.5" style={{ fontSize: 16, color: 'var(--text-primary)' }}>
            <Sparkles size={14} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', flexShrink: 0 }} /> {phase === 'questions' ? 'Auto-suggest a plan' : 'Suggested plan'}
          </span>
          <button onClick={onClose} aria-label={cropUi(lang, 'Close', 'Vala')} style={SHEET_CLOSE_STYLE}>
            <X size={18} />
          </button>
        </div>

        {phase === 'questions' ? (
          <div className="p-4 space-y-4">
            <div>
              <div className="font-sans uppercase tracking-widest mb-1.5" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>What's the main reason you're growing this year?</div>
              <div className="space-y-1.5">
                {GOAL_OPTIONS.map((o) => (
                  <button key={o.key} onClick={() => onGoal(o.key)} className="w-full text-left px-3 py-2 rounded-xl transition-all" style={tileStyle(goal === o.key)}>
                    <div className="font-display font-semibold" style={{ fontSize: 13 }}>{o.label}</div>
                    <div className="font-mono" style={{ fontSize: 10.5, opacity: 0.85 }}>{o.blurb}</div>
                  </button>
                ))}
              </div>
            </div>

            {goal !== 'family' && (
              <div>
                <div className="font-sans uppercase tracking-widest mb-1.5" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>How many crops do you want to focus on selling?</div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3].map((n) => (
                    <button key={n} onClick={() => onFocusCount(n)} className="py-1.5 rounded-lg text-center font-display font-semibold transition-all" style={{ ...tileStyle(focusCount === n), fontSize: 12.5 }}>
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <details className="rounded-xl px-3 py-2.5" style={{ border: '1px solid var(--border)', background: 'var(--bg-1)' }}>
              <summary className="font-display font-semibold" style={{ fontSize: 12.5, color: 'var(--color-forest-800)', cursor: 'pointer' }}>
                {mixState === 'saved' || mixState === 'changed'
                  ? 'Crop mix: your saved mix for this map'
                  : 'Optional: change the recommended crop mix'}
              </summary>
              <div className="mt-3 space-y-3">
            <div>
              <div className="font-sans uppercase tracking-widest mb-1.5" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
                Filter crop types (optional)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_GROUPS.map((g) => {
                  const meta = FOOD_GROUP_META[g];
                  const GroupIcon = meta.Icon;
                  return (
                    <button key={g} onClick={() => onToggleGroup(g)} className="py-1.5 px-2 rounded-lg text-left font-sans font-semibold transition-all inline-flex items-center gap-1.5" style={{ ...tileStyle(groups.includes(g)), fontSize: 12 }}>
                      <GroupIcon size={14} aria-hidden /> {meta.label}
                    </button>
                  );
                })}
              </div>
              <p className="font-mono mt-1.5" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                {groups.length === 0
                  ? 'No type filter: the crop list below shows every crop. Crops without enough local evidence stay selectable for manual review but are not auto-scheduled.'
                  : `${groups.length} of ${ALL_GROUPS.length} selected.`}
              </p>
            </div>

            <div>
              <div className="font-sans uppercase tracking-widest mb-1.5" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>
                Only use these exact crops (optional)
              </div>
              <input
                value={cropSearch}
                onChange={(event) => setCropSearch(event.target.value)}
                placeholder="Search crops, e.g. maize or tomatoes"
                className="w-full font-sans rounded-lg px-2.5 py-2"
                style={{ fontSize: 12.5, color: 'var(--text-secondary)', background: 'var(--bg-1)', border: '1px solid var(--border)' }}
              />
              <div className="flex gap-2 my-2">
                <button type="button" onClick={() => onSetCrops([...new Set([...cropKeys, ...cropChoices.map((crop) => crop.key)])])} className="font-sans rounded-lg px-2 py-1" style={{ fontSize: 11, border: '1px solid var(--brand-soft-2)', color: 'var(--color-forest-800)', background: 'var(--brand-soft)' }}>Select all shown</button>
                <button type="button" onClick={() => onSetCrops([])} className="font-sans rounded-lg px-2 py-1" style={{ fontSize: 11, border: '1px solid var(--border)', color: 'var(--text-secondary)', background: 'var(--bg-1)' }}>Clear</button>
              </div>
              <div className="rounded-lg" style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border)', background: 'var(--bg-1)' }}>
                {cropChoices.map((crop) => {
                  const schedulable = hasVerifiedSchedule(crop);
                  const hasYieldBenchmark = hasAutomaticPlanningBasis(crop);
                  return (
                    <label key={crop.key} className="flex items-center gap-2 px-2.5 py-2 font-sans" style={{ fontSize: 12, borderBottom: '1px solid var(--border)', cursor: 'pointer' }}>
                      <input type="checkbox" checked={cropKeys.includes(crop.key)} onChange={() => onToggleCrop(crop.key)} />
                      <span style={{ flex: 1, display: 'inline-flex', alignItems: 'center', gap: 4 }}><CropIcon cropKey={crop.key} icon={crop.icon} size={14} /> {crop.name}</span>
                      {schedulable && !hasYieldBenchmark && <span style={{ fontSize: 9.5, color: 'var(--gold)' }}>no yield estimate</span>}
                      {!schedulable && <span style={{ fontSize: 9.5, color: 'var(--gold)' }}>selected for manual review</span>}
                    </label>
                  );
                })}
              </div>
              <p className="font-mono mt-1.5" style={{ fontSize: 10.5, color: 'var(--gold)', lineHeight: 1.4 }}>
                Every crop can be ticked. Crops with verified field timing and establishment can be scheduled; a crop still missing those facts remains selected for manual review and is not silently replaced. “No yield estimate” leaves kilograms and value blank rather than guessing.
              </p>
              {cropKeys.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {cropKeys.map((key) => {
                    const crop = cropByKey(key);
                    if (!crop) return null;
                    return (
                      <button key={key} onClick={() => onToggleCrop(key)} className="font-sans rounded-full px-2 py-1" style={{ fontSize: 11, color: 'var(--color-forest-800)', background: 'rgba(31,77,43,0.09)', border: '1px solid rgba(31,77,43,0.22)', cursor: 'pointer' }}>
                        <CropIcon cropKey={crop.key} icon={crop.icon} size={12} /> {crop.name} ×
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="font-mono mt-1.5" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                {cropKeys.length
                  ? (goal === 'commercial'
                    ? 'Only these crops will be used. Commercial mode compares conservative fresh-weight kg/m² per crop cycle where a supported sowing slot fits; it is not profit, nutrition, buyer demand or proof of a global annual maximum.'
                    : 'Only these crops will be used. The planner balances supported sowing slots, variety and your harvest rhythm; it will not substitute an unchosen crop or claim a guaranteed maximum.')
                  : 'No exact list selected: the family plan will use a diverse supported mix, including the mapped staple plots. Open this section only when you want to exclude crops or name exact household choices.'}
              </p>
            </div>

            {mixState !== 'unavailable' && (
              <div className="flex flex-wrap items-center gap-2 pt-2" style={{ borderTop: '1px solid var(--border)' }}>
                {mixState !== 'saved' && (
                  <button type="button" onClick={onSaveMix} className="font-sans font-semibold rounded-lg px-2.5 py-1.5 inline-flex items-center gap-1.5" style={{ fontSize: 12, color: 'var(--color-forest-800)', background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-2)', cursor: 'pointer' }}>
                    <Save size={13} aria-hidden /> {mixState === 'changed' ? 'Save changes to my crop mix' : 'Save this crop mix for this map'}
                  </button>
                )}
                {mixState === 'saved' && (
                  <span className="font-sans inline-flex items-center gap-1.5" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    <Check size={13} aria-hidden /> Saved for this map. Used every time you plan here.
                  </span>
                )}
                {mixState !== 'none' && (
                  <button type="button" onClick={onResetMix} className="font-sans rounded-lg px-2 py-1" style={{ fontSize: 11, color: 'var(--text-secondary)', background: 'var(--bg-1)', border: '1px solid var(--border)', cursor: 'pointer' }}>
                    Reset to recommended
                  </button>
                )}
              </div>
            )}
              </div>
            </details>

            <div>
              <div className="font-sans uppercase tracking-widest mb-1.5" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>How do you want your harvests spread out?</div>
              <div className="grid grid-cols-2 gap-1.5">
                {RHYTHM_OPTIONS.map((o) => (
                  <button key={o.key} onClick={() => onRhythm(o.key)} className="py-1.5 px-2 rounded-lg text-left transition-all" style={tileStyle(rhythm === o.key)}>
                    <div className="font-display font-semibold" style={{ fontSize: 12.5 }}>{o.label}</div>
                    <div className="font-mono" style={{ fontSize: 10, opacity: 0.85 }}>{o.blurb}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="font-sans uppercase tracking-widest mb-1.5" style={{ fontSize: 10, color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{IDEAL_PLAN_COPY.timingHeading}</div>
              <div className="grid grid-cols-2 gap-1.5">
                {TIMING_OPTIONS.map((o) => (
                  <button key={o.key} onClick={() => onPlanTiming(o.key)} className="py-1.5 px-2 rounded-lg text-left transition-all" style={tileStyle(planTiming === o.key)}>
                    <div className="font-display font-semibold" style={{ fontSize: 12.5 }}>{o.label}</div>
                    <div className="font-mono" style={{ fontSize: 10, opacity: 0.85 }}>{o.blurb}</div>
                  </button>
                ))}
              </div>
              {planTiming === 'idealYear' && hasCurrentPlantings && (
                <p className="font-mono mt-1.5" style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                  {IDEAL_PLAN_COPY.fullPlanHint}
                </p>
              )}
            </div>

            <div className="rounded-xl px-3 py-2.5" style={{ background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-2)' }}>
              <div className="font-sans uppercase tracking-widest mb-1" style={{ fontSize: 10, color: 'var(--color-forest-800)', letterSpacing: '0.08em' }}>{calendarBasis === 'grower-choice' ? 'Sowing calendar you chose' : calendarBasis === 'sample-farm' ? 'Sample farm calendar' : 'Climate used automatically'}</div>
              <div className="font-display font-semibold" style={{ fontSize: 12.5, color: 'var(--color-forest-800)' }}>
                {(() => { const PatternIcon = PATTERN_META[pattern].Icon; return <PatternIcon size={13} aria-hidden style={{ display: 'inline', verticalAlign: '-2px' }} />; })()} {calendarLabel}
              </div>
              {calendarBasis === 'sample-farm' ? (
                <p className="font-sans mt-1" style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--text-secondary)' }}>{SAMPLE_FARM_CALENDAR_REASON}</p>
              ) : siteClimate && sowingCalendarReasons(siteClimate, { pattern, basis: calendarBasis }).map((line) => (
                <p key={line} className="font-sans mt-1" style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--text-secondary)' }}>{line}</p>
              ))}
              {calendarBasis === 'grower-choice' && !siteClimate && (
                <p className="font-sans mt-1" style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--text-secondary)' }}>You chose this calendar yourself.</p>
              )}
              {canChooseCalendar && (
                <>
                  <label className="block font-sans mt-3" style={{ fontSize: 13, color: 'var(--text-primary)' }}>
                    Sowing calendar for this site
                    <select className="mt-1 w-full rounded-lg border px-3 min-h-11 font-sans" style={{ fontSize: 14, background: 'var(--bg-0)', color: 'var(--text-primary)', borderColor: 'var(--border)' }}
                      value={calendarChoice ?? ''} onChange={(event) => onCalendarChoice(SOWING_CALENDAR_OPTIONS.find((option) => option.value === event.target.value)?.value ?? null)}>
                      <option value="">{sampleCalendarSet ? 'Sample farm' : 'Let the app decide'}: {SOWING_CALENDAR_LABEL[automaticCalendar]}</option>
                      {SOWING_CALENDAR_OPTIONS.map((option) => <option key={option.value} value={option.value}>{sowingCalendarOptionText(option)}</option>)}
                    </select>
                  </label>
                  <p className="font-sans mt-1" style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--text-secondary)' }}>Choose one only if you know your land. The months offered for every crop change with it. Crops already on your plan stay where they are.</p>
                </>
              )}
              <p className="font-mono mt-1" style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                {calendarBasis === 'sample-farm'
                  ? 'Set in the sample farm itself, not read from climate records. Pick another calendar above to see the months change.'
                  : calendarBasis === 'grower-choice'
                  ? (sampleCalendarSet ? 'You chose this calendar. Choose "Sample farm" in the list to go back.' : 'You chose this calendar. Choose "Let the app decide" to go back to the climate records.')
                  : climateSource === 'site'
                  ? 'Derived from satellite climate records for this site. You do not need to choose a sowing calendar.'
                  : climateSource === 'reference'
                    ? siteClimateMissingNote(climateMissing, referenceName)
                    : 'No mapped location is attached, so the planner is using the cautious winter-frost fallback. Map the garden for a location-based climate profile.'}
              </p>
            </div>

            <button
              onClick={() => onAllowMixedCropsInBed(!allowMixedCropsInBed)}
              className="w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-start gap-2.5"
              style={tileStyle(allowMixedCropsInBed)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center' }}>{allowMixedCropsInBed ? <Grid2x2 size={16} aria-hidden /> : <Circle size={16} aria-hidden />}</span>
              <span>
                <div className="font-display font-semibold" style={{ fontSize: 12.5 }}>Divide beds into crop sections</div>
                <div className="font-mono" style={{ fontSize: 10.5, opacity: 0.85 }}>
                  On by default: Auto-suggest may use full, half, third or quarter-bed sections side by side so a long crop does not leave the whole bed blank. These are area shares, not a claimed intercropping row layout; check the section positions on the ground.
                </div>
              </span>
            </button>

            <button
              onClick={() => onRotateCrops(!rotateCrops)}
              className="w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-start gap-2.5"
              style={tileStyle(rotateCrops)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center' }}>{rotateCrops ? <RefreshCw size={16} aria-hidden /> : <Circle size={16} aria-hidden />}</span>
              <span>
                <div className="font-display font-semibold" style={{ fontSize: 12.5 }}>Rotate crops between beds</div>
                <div className="font-mono" style={{ fontSize: 10.5, opacity: 0.85 }}>
                  Avoids immediate same-family sequences inside this plan and after a crop marked already
                  growing — including tomato after potato and beetroot after Swiss chard. This is not a stored
                  multi-year rotation history.
                </div>
              </span>
            </button>

            <button
              onClick={() => onAllowVinesInBeds(!allowVinesInBeds)}
              className="w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-start gap-2.5"
              style={tileStyle(allowVinesInBeds)}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center' }}>{allowVinesInBeds ? <Grape size={16} aria-hidden /> : <Circle size={16} aria-hidden />}</span>
              <span>
                <div className="font-display font-semibold" style={{ fontSize: 12.5 }}>Grow big vines in a veg bed anyway</div>
                <div className="font-mono" style={{ fontSize: 10.5, opacity: 0.85 }}>
                  Off by default: watermelon, pumpkin and butternut sprawl too much for a veg bed and only fill it
                  for part of the year — we'll recommend a dedicated plot, a property edge, or a food forest area
                  instead. Turn this on only if you'd rather use one of your regular beds for them anyway.
                </div>
              </span>
            </button>

            {!!siteObservationNotes?.length && <div className="rounded-xl px-3 py-2.5" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
              <p className="font-sans font-semibold" style={{ fontSize: 12, color: 'var(--text-primary)' }}>Site survey: water and frost</p>
              {siteObservationNotes.map((note) => <p key={note} className="font-sans mt-1" style={{ fontSize: 11.5, lineHeight: 1.45, color: 'var(--text-secondary)' }}>{note}</p>)}
              <p className="font-sans mt-1" style={{ fontSize: 11.5, lineHeight: 1.45, color: 'var(--text-secondary)' }}>Confirm your current water supply before switching irrigation on. Observed frost months are checked when the plan is suggested.</p>
            </div>}
            <button
              onClick={() => onReliableIrrigation(!reliableIrrigation)}
              className="w-full text-left px-3 py-2.5 rounded-xl transition-all flex items-start gap-2.5"
              style={reliableIrrigation ? tileStyle(true) : { ...tileStyle(false), background: 'rgba(192,122,30,0.08)', border: '1px solid rgba(192,122,30,0.35)' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center' }}>{reliableIrrigation ? <Droplets size={16} aria-hidden /> : <Circle size={16} aria-hidden />}</span>
              <span>
                <div className="font-display font-semibold" style={{ fontSize: 12.5 }}>
                  Reliable irrigation for every crop cycle{siteClimate ? '' : ' (required)'}
                </div>
                <div className="font-mono" style={{ fontSize: 10.5, opacity: 0.85 }}>
                  This automatic plan deliberately packs successive crop cycles. A rainfall region does not
                  prove farm water, so it stays off unless you can irrigate throughout every suggested cycle.
                  {siteClimate && !reliableIrrigation
                    ? ' Left off, you get a rain-fed plan: crops only in the months this site’s own rain can carry them.'
                    : ''}
                </div>
              </span>
            </button>

            {/* The site's OWN driest months, in its own numbers — the page already
                resolves this record and was throwing everything but the pattern
                away. Descriptive only: rainfall as recorded, no water requirement
                and no evaporation maths invented on top of it. */}
            {(() => {
              const driest = siteClimate ? driestMonths(siteClimate.monthlyRainMm, 3) : [];
              if (driest.length === 0) return null;
              return (
                <div className="rounded-xl px-3 py-2.5" style={{ background: 'rgba(28,90,158,0.08)', border: '1px solid rgba(28,90,158,0.3)' }}>
                  <div className="font-sans uppercase tracking-widest mb-1" style={{ fontSize: 10, color: 'var(--blue)', letterSpacing: '0.08em' }}>Your driest months</div>
                  <p className="font-sans" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    This site gets about {driest.map((m) => Math.round(m.rainMm)).join(' / ')} mm of rain
                    in {driest.map((m) => monthLabel(m.month)).join(' / ')} — its three driest months
                    (satellite record for this location).
                  </p>
                  <p className="font-sans mt-1" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                    “Reliable irrigation” means your water, not the rain, carries every crop through months like these.
                  </p>
                </div>
              );
            })()}

            <p className="font-mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
              {allowMixedCropsInBed
                ? 'Auto-suggest will use only full, half, third or quarter-bed sections. It does not claim a globally maximum plan or invent an exact row layout.'
                : 'Whole-bed mode is on. Short blank periods can remain between full-bed crop cycles because the planner will not overlap two different crops in one bed.'}
            </p>

            {/* WHY THE BUTTON IS GREY. Both gates are deliberate, but neither
                said anything: tapping a dead button just did nothing. The
                irrigation gate stays on — it is an honesty gate, not a default
                to soften — so the fix is to say what to tap, not to pre-tick it. */}
            {(() => {
              const needsCrops = goal !== 'family' && cropKeys.length === 0;
              const blockers = [
                needsCrops ? 'Pick at least one crop above before the planner can suggest anything.' : null,
                reliableIrrigation || siteClimate
                  ? null
                  : 'Turn on “Reliable irrigation for every crop cycle” above to generate a plan. This plan packs crop cycles back to back, so it only holds if you can water them through. Or map this farm’s location, and a rain-fed plan can use its own rainfall.',
              ].filter((line): line is string => line !== null);
              const canGenerate = blockers.length === 0 && !generating;
              return (
                <>
                  <button
                    onClick={onGenerate}
                    disabled={!canGenerate}
                    className="w-full font-display font-semibold rounded-xl py-2.5"
                    style={{
                      fontSize: 14,
                      background: canGenerate ? '#1F4D2B' : 'var(--bg-2)',
                      color: canGenerate ? '#F7F2E9' : 'var(--text-muted)',
                      border: 'none',
                      cursor: canGenerate ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {generating ? IDEAL_PLAN_COPY.busyLabel : <><Sparkles size={14} aria-hidden /> Suggest a plan</>}
                  </button>
                  {blockers.map((line) => (
                    <p key={line} className="font-sans mt-1.5" style={{ fontSize: 12, color: 'var(--gold)', lineHeight: 1.45 }}>{line}</p>
                  ))}
                </>
              );
            })()}
          </div>
        ) : (
          <div className="p-4 space-y-3">
            {!result || result.plantings.length === 0 ? (
              <p className="font-sans" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Nothing fit this time — your beds may already be full, or the exact crops you picked have no supported slot that fits. Review the climate choice or crop list, or check "Waiting for their sowing window" below.
              </p>
            ) : (
              <>
                {idealMeta && (() => {
                  // The whole-year story, all sentences from IDEAL_PLAN_COPY so
                  // the truth gates read them. Ramp lines only when the winner
                  // differs from today; the residual/transition gap lines only
                  // when the gaps are real — never a promise of 12/12.
                  const startNowNames = idealMeta.startNowCropKeys
                    .map((key) => cropByKey(key)?.name)
                    .filter((name): name is string => Boolean(name))
                    .join(', ');
                  const transitionOnly = idealMeta.firstYearZeroFreshMonths
                    .filter((month) => !idealMeta.best.score.zeroFreshMonths.includes(month));
                  const line = { fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.45 } as const;
                  return (
                    <div className="rounded-xl px-3 py-2.5 mb-2 space-y-1" style={{ background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-2)' }}>
                      <div className="font-sans uppercase tracking-widest" style={{ fontSize: 10, color: 'var(--color-forest-800)', letterSpacing: '0.08em' }}>{IDEAL_PLAN_COPY.twoYearHeading}</div>
                      <p className="font-sans" style={line}>{IDEAL_PLAN_COPY.twoYearLine}</p>
                      <p className="font-sans" style={line}>{IDEAL_PLAN_COPY.fullBedsLine}</p>
                      <p className="font-sans" style={line}>
                        {idealMeta.sameAsToday ? IDEAL_PLAN_COPY.sameAsTodayLine : IDEAL_PLAN_COPY.chosenLine}
                      </p>
                      {!idealMeta.sameAsToday && startNowNames && (
                        <p className="font-sans" style={line}>{IDEAL_PLAN_COPY.startNowLine(startNowNames)}</p>
                      )}
                      {!idealMeta.sameAsToday && idealMeta.rampInMonths.length > 0 && (
                        <p className="font-sans" style={line}>
                          {IDEAL_PLAN_COPY.rampInLine(idealMeta.rampInMonths.length, monthLabel(idealMeta.fullCycleByMonth))}
                        </p>
                      )}
                      {(() => {
                        // One-time starters ride the plantings list itself (the
                        // `once` stamp), so the card derives rather than stores.
                        // Not gated on sameAsToday: a from-now-optimal cycle has
                        // the same first-year holes and gets the same starters.
                        const starterNames = idealMeta.best.result.plantings
                          .filter((p) => typeof p.once === 'string')
                          .map((p) => {
                            const crop = cropByKey(p.cropKey);
                            return crop ? `${crop.name} (${monthLabel(p.sowMonth)})` : null;
                          })
                          .filter((name): name is string => Boolean(name))
                          .join(', ');
                        return starterNames
                          ? <p className="font-sans" style={line}>{IDEAL_PLAN_COPY.starterLine(starterNames)}</p>
                          : null;
                      })()}
                      {idealMeta.best.score.zeroFreshMonths.length > 0 && (
                        <p className="font-sans" style={line}>
                          {IDEAL_PLAN_COPY.residualGapLine(idealMeta.best.score.zeroFreshMonths.map(monthLabel).join(', '))}
                        </p>
                      )}
                      {transitionOnly.length > 0 && (
                        <p className="font-sans" style={line}>
                          {IDEAL_PLAN_COPY.transitionGapLine(transitionOnly.map(monthLabel).join(', '))}
                        </p>
                      )}
                      {rhythm === 'few-big' && <p className="font-sans" style={line}>{IDEAL_PLAN_COPY.fewBigNote}</p>}
                      {goal === 'commercial' && <p className="font-sans" style={line}>{IDEAL_PLAN_COPY.commercialNote}</p>}
                    </div>
                  );
                })()}
                <p className="font-sans mb-2" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{result.plantings.length} planting{result.plantings.length > 1 ? 's' : ''} suggested:</p>
                <div className="space-y-1 mb-2">
                  {result.plantings.map((p) => {
                    const crop = cropByKey(p.cropKey);
                    if (!crop) return null;
                    const h = harvestMonthForCrop(p.sowMonth, crop);
                    const fieldEntry = plannedBedEntryMonth(p.sowMonth, crop);
                    const bedLabel = beds.find((b) => b.id === p.bedId)?.label ?? null;
                    return (
                      <div key={p.id} className="flex items-center justify-between px-3 py-2 rounded-lg font-sans" style={{ fontSize: 12.5, background: 'var(--bg-1)', border: '1px solid var(--border)' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                          <CropIcon cropKey={crop.key} icon={crop.icon} size={14} /> {crop.name} ({fractionLabel(p.areaFraction ?? 1)} bed)
                          {bedLabel && (
                            <span className="font-sans" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                              {bedLabel}
                            </span>
                          )}
                          {typeof p.once === 'string' && (
                            <span className="font-sans uppercase" style={{ fontSize: 8.5, letterSpacing: '0.06em', color: 'var(--color-forest-800)', background: 'var(--brand-soft)', border: '1px solid var(--brand-soft-2)', borderRadius: 6, padding: '1px 5px' }}>
                              {IDEAL_PLAN_COPY.starterBadge}
                            </span>
                          )}
                        </span>
                        <span style={{ color: 'var(--text-muted)', textAlign: 'right' }}>
                          {crop.transplant
                            ? `start tray ${monthLabel(p.sowMonth)} → transplant ${monthLabel(fieldEntry)} → harvest ${monthLabel(h)} (${cropDurationLabel(crop)} in bed)`
                            : `sow ${monthLabel(p.sowMonth)} → ${crop.yieldKgPerM2 === 0 ? 'cut/roll down' : 'harvest'} ${monthLabel(h)}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            {result && result.notes.length > 0 && <PlanNoteGroups notes={result.notes} />}
            {result && result.plantings.length > 0 && (nurseryForecast ? <NurseryForecastSummary
              forecast={nurseryForecast} beds={beds} compact title="Nursery check before adding sowings"
            /> : <p className="font-sans text-sm text-[var(--gold)]">Nursery availability is unverified without a site. Select a site to use its saved equipment and crop estimates.</p>)}
            {result && result.laterThisYear.length > 0 && (
              <div className="px-3 py-2 rounded-lg font-sans" style={{ fontSize: 11.5, background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
                <div className="font-display font-semibold" style={{ fontSize: 11.5, color: 'var(--text-primary)' }}>{PLAN_NOTES_PANEL_COPY.laterHeading}</div>
                <div className="mb-1" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                  {PLAN_NOTES_PANEL_COPY.laterSubtitle}
                </div>
                {/* The sentence is written in lib (LaterThisYearEntry.text) so
                    the voice lint and the truth gates can read it — and so the
                    "window opens in X but nothing can take it until Y" case is
                    never flattened back into a single month here. */}
                {result.laterThisYear.map((l) => {
                  const crop = cropByKey(l.cropKey);
                  return (
                    <div key={l.cropKey} style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
                      {crop && <CropIcon cropKey={l.cropKey} icon={crop.icon} size={14} />} {l.text}
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2 pt-1">
              <button onClick={onBackToQuestions} className="px-3 py-2 rounded-xl font-mono transition-all" style={{ fontSize: 12, background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                ‹ {cropUi(lang, 'Back', 'Buyela')}
              </button>
              {result && result.plantings.length > 0 && (
                <button onClick={onAccept} className="flex-1 font-display font-semibold rounded-xl py-2" style={{ fontSize: 13, background: '#1F4D2B', color: '#F7F2E9', border: 'none', cursor: 'pointer' }}>
                  Add {result.plantings.length} planting{result.plantings.length > 1 ? 's' : ''} to my plan
                </button>
              )}
              <button onClick={onClose} className="px-3 py-2 rounded-xl font-mono transition-all" style={{ fontSize: 12, background: 'var(--bg-2)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                {cropUi(lang, 'Discard', 'Lahla / Discard')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
