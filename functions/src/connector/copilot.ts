import { registerSiteAnalysis } from './site-analysis';
import { productionRows } from './production-report';
import { productionReview, siteObservations } from './site-observations';
import { reportPage, sharedReport } from './shared-report';
import { matchesReportPin } from '../../../lib/assistant-report-record';
import { customFunderSummary, funderBrief, funderReportSections } from './funder-export';
import { z } from 'zod';
import { animatePlan } from './animated-plan';
import { farmRecordsReport, farmRecordMonths } from './farm-report';
import { recordSummaryCsv } from './record-summary-csv';
import { surveyGaps, surveyReview } from './survey';
import { revision, type Tool } from './authoring';
import { budgetSummary, personalSpending, siteReport, type SiteBrief, type CostBrief } from '../../../lib/assistant-brief';
import { quantityTotals, recordQuantity, recordUnit } from '../../../lib/farm-records';
import { productionAreaAccess, productionAreaSummary } from '../../../lib/production-sites';
import { decideNetworkAccess } from '../../../lib/network-access';
import { type Context, type ConnectorStorage } from './storage';
import { type ConnectorMedia } from './media';
import { fail, hash, identifier, parseStore } from './policy';
import { confirmInput, costInput, preview, saveBrief, siteInput } from './new-site';
import { inspectPhoto } from './photo-check';
import type { DocumentData, Transaction } from 'firebase-admin/firestore';

const sid = {siteId:z.string().min(1).max(160).describe('Use an exact current list_sites id.')};
const windowInput = {from:z.iso.datetime({offset:true}), through:z.iso.datetime({offset:true})};
const site = ({name, goals, keep, check, pin}:SiteBrief):SiteBrief => ({kind:'site',name,goals,keep,check,pin});
const cost = ({item, category, amountCents, spentAt}:CostBrief):CostBrief => ({kind:'cost',item,category,amountCents,spentAt});

async function own(store:ConnectorStorage, c:Context, collection:string, tx?: Transaction) {
  const query = store.db.collection(collection).where('profile_id','==',c.grant.uid).limit(2001);
  const snapshot = await (tx ? tx.get(query) : query.get());
  const rows = snapshot.docs.map(d=>d.data());
  if (rows.length > 2000) fail('Too many records to return a reliable total. Use My records.',422);
  if (rows.some(r => r.profile_id !== c.grant.uid)) fail('Could not verify the account for these records.',403);
  return rows;
}
type RecordWindow = { from: string; through: string };
const ledgerTime = { harvest: 'logged_at', sales: 'sold_at', spending: 'spent_at' } as const;
type FarmRows = Record<keyof typeof ledgerTime, DocumentData[]>;

function sumSpending({ from, through }: RecordWindow, uid: string, rows: DocumentData[]) {
  try { return personalSpending(rows, uid, from, through); }
  catch { fail('Some records could not be totalled. Check dates, currencies and amounts in My records.', 422); }
}

function sumHarvest({ from, through }: RecordWindow, rows: DocumentData[]) {
  if (rows.some(row => recordQuantity(row) === null)) fail('Check missing units or invalid harvest amounts in My records.', 422);
  const totals = quantityTotals(rows);
  if (totals.length !== new Set(rows.map(recordUnit)).size) fail('Some harvest totals are too large to report accurately.', 422);
  return { from, through, coverage: 'Own synced harvests across all sites', entries: rows.length, totals };
}

function sumSales({ from, through }: RecordWindow, uid: string, rows: DocumentData[]) {
  const standalone = rows.filter(row => row.invoice_id == null && row.invoice_line == null && !row.invoice_source_sale);
  try {
    const { totalCents } = personalSpending(standalone.map(row => ({ ...row, spent_at: row.sold_at })), uid, from, through);
    return { from, through, currency: 'ZAR', standaloneRows: standalone.length, standaloneCents: totalCents,
      excludedInvoiceRows: rows.length - standalone.length,
      coverage: 'Personal synced sales rows only. Review invoices and duplicates in My records before calculating income.' };
  } catch { fail('Check currencies and amounts in My records.', 422); }
}

function farmLedger(window: RecordWindow, uid: string, rows: FarmRows) {
  return { harvest: sumHarvest(window, rows.harvest), sales: sumSales(window, uid, rows.sales), spending: sumSpending(window, uid, rows.spending) };
}
function period(from:string, through:string) {
  if (Date.parse(through) < Date.parse(from)) fail('Use a closing time on or after the start.');
  return (value:unknown) => {
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) fail('Check dates in My records before reporting totals.',422);
    return Date.parse(value) >= Date.parse(from) && Date.parse(value) <= Date.parse(through);
  };
}
export async function siteData(store:ConnectorStorage, c:Context, id:string) {
  const current = await store.requireSite(c,id);
  const read = async (name:string) => (await store.map(c.grant.uid,name).get()).data();
  const [places,surveys,canvas] = await Promise.all([read('places'), read('surveys'), read('design_canvas')]);
  const place = current.placeId && places?.places?.find((p:any)=>p.id===current.placeId);
  const survey = surveys?.surveys?.[id] ?? (current.placeId ? surveys?.surveys?.[current.placeId] : undefined);
  const design = parseStore(canvas?.designCanvasJson)[id];
  if ((survey?.siteId && survey.siteId !== id) || (design?.siteId && design.siteId !== id)) fail('Site evidence changed. Request the site again.',409);
  const uniquePin = !!current.placeId && matchesReportPin(places?.places,current.placeId,id);
  return {current:{...current,uniquePin}, place, survey, design};
}
// Use the same permission-filtered gaps as the visit brief. A stored file
// might be a PDF, and even a dated photo cannot settle present conditions.
function designerChecklist(missing: readonly string[], hasDesign: boolean, hasPhoto: boolean, moreFiles: boolean, canAttach: boolean) {
  const prompts = [
    ...(missing.includes('goals') ? [{ topic:'goals', ask:'What should this place do first for the people using it?', examples:'Food for home, teaching or selling a surplus?' }] : []),
    { topic:'access', ask:hasDesign ? 'What has changed since this drawing, and what must stay?' : 'Where do you enter the land you can use?', photo:'From the entrance looking across the site, include a fixed landmark. This helps locate the working area.' },
    ...(missing.includes('waterSource') ? [{ topic:'waterSource', ask:'Where does water come from in the driest month?', examples:'A tap, a tank, another source, none or unsure?' }] : []),
    ...(missing.includes('waterDelivery') ? [{ topic:'waterDelivery', ask:'How do you get water to the furthest bed?' }] : []),
    { topic:'waterCheck', ask:'What happens at the far end when water is scarce?', photo:'Show the last water point and the bed it serves to help trace the gap.' },
    { topic:'ground', ask:'After rain, where does water collect or carry soil away?', photo:'From a safe dry spot, show the wet patch and the land around it to locate runoff.' },
    { topic:'exposure', ask:'Which part loses sun or takes the strongest wind when you want to grow?', photo:'Show the growing area and what casts shade. Include the time of day.' },
    { topic:'work', ask:'Who can look after this on the busiest day?', examples:'Trace the route from the growing area to the kitchen or collection point.' },
    { topic:'resources', ask:'What can you use now without buying anything or taking it from another job?' },
    { topic:'trial', ask:'Which change could you try first and what would tell you it helped?' },
  ];
  return {
    pace:'For guided design only. Check the conversation, authorised draft and files first. Skip known, irrelevant or declined topics. Ask one question in plain language, explain the decision it changes and accept unsure. Offer a provisional option without making up facts.',
    prompts,
    photos:{
      first: hasPhoto ? 'review-existing' : moreFiles ? 'check-next-page' : 'offer-if-useful',
      canAttach,
      advice:'Check saved photos first. Ask for one optional permitted view tied to the current decision. Ask when and where it was taken. Avoid faces and private details. Offer a Pen mark or description instead. Saving a file requires permission and a verified receipt.',
    },
  };
}

async function reviewedBrief(store: ConnectorStorage, c: Context, siteId: string) {
  const { current, place, survey, design } = await siteData(store, c, siteId);
  const review = c.grant.scopes.includes('field:survey')
    ? await surveyReview(store, c.grant.uid, siteId, survey ?? null)
    : null;
  const brief = siteReport(current.name, place?.notes, survey, design, {
    canDesign:c.grant.scopes.includes('field:design'), pending:review?.pending, stale:review?.status==='stale',
  });
  return {current, survey, design, review, brief};
}

export function registerCopilot(tool:Tool,store:ConnectorStorage,media:ConnectorMedia,origin:string) {
  registerSiteAnalysis(tool, store, siteData);
  tool('inspect_site_photo','Read EXIF camera GPS and capture time from a selected original assetId OR a JPEG metadata segment produced by photo-metadata.mjs. No URL, file search, upload to storage, feature recognition or site creation.', 'field:read', {
    assetId:z.string().min(1).max(160).optional(),
    jpegExifBase64:z.string().min(1).max(88000).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional(),
  },false,async(a,c)=>inspectPhoto(c,store,media,a));

  tool('prepare_new_site','Draft a private site from the grower’s goals and fixed features. Omit an uncertain pin. Confirm location and notes with the owner before saving.', 'field:read',siteInput,false,async(a,c)=>preview(c,site(a)));
  tool('create_site','Save one new private place only after explicit approval of the preview and confirmed pin. Never overwrites an existing garden. All-garden connections include it immediately. Otherwise the owner can add it in Assistant connections.', 'field:create',
    {...siteInput,...confirmInput},true,async(a,c)=>({...await saveBrief(store,c,site(a),a),manageUrl:origin+'/connect/imbewu',
      studioUrl:origin+'/design?lat='+a.pin.lat+'&lon='+a.pin.lon}));
  tool('prepare_site_report','Read a private brief and any owner-shared historical report. Use reportPage with the returned token to read optional text. An absent sharedReport does not mean no report exists on the device. No generation or publishing.', 'field:read',{...sid,reportPage},false,async({siteId,reportPage:page},c)=>{
    const {brief,review,current} = await reviewedBrief(store,c,siteId);
    return {...brief,surveyReview:review,siteId,reportsUrl:origin+'/reports',sharedReport:await sharedReport(store,c,current,page)};
  });
  tool('get_site_water_evidence','Check recorded water sources, storage, delivery and roof areas. No inferred yield, forecast or capacity.', 'field:read',sid,false,async({siteId},c)=>{
    const {survey} = await siteData(store,c,siteId);
    const area = (m:unknown) => typeof m==='number' && Number.isFinite(m) && m>=0 ? m : null;
    const answers = (a:unknown) => Array.isArray(a) ? a.filter(v=>typeof v==='string') : null;
    return {siteId,surveyPresent:!!survey,sources:answers(survey?.waterSource),storage:answers(survey?.waterStorage),delivery:answers(survey?.waterDelivery),
      roofMainM2:area(survey?.roofMainM2),roofSecondaryM2:area(survey?.roofSecondaryM2),roofAreaSource:survey?.roofAreaSource??null};
  });
  tool('get_design_inventory','Count saved map symbols by type and recorded status. These counts do not measure installed equipment, planting density or costs.', 'field:read',sid,false,async({siteId},c)=>{
    const {design} = await siteData(store,c,siteId);
    if (!design) return {siteId,hasDesign:false,symbols:[],zones:0,lines:0,
      next:c.grant.scopes.includes('field:design')?'Preview create_design with expectedRevision=new or open Studio.':'Open Studio to start the site plan.'};
    if (!Array.isArray(design.items)) fail('Check this design in Studio before using its inventory.',422);
    const rows = new Map<string,{definition:string;existing:number;proposed:number;unspecified:number}>();
    for (const item of design.items) {
      const definition = typeof item?.defId==='string' ? item.defId : 'unknown';
      const row = rows.get(definition) ?? {definition,existing:0,proposed:0,unspecified:0};
      if (item?.status==='existing') row.existing++;
      else if (item?.status==='proposed') row.proposed++;
      else row.unspecified++;
      rows.set(definition,row);
    }
    return {siteId,hasDesign:true,symbols:[...rows.values()],zones:design.zones?.length??0,lines:design.lines?.length??0};
  });
  tool('prepare_site_visit','Guide a design interview one question at a time with designerChecklist, optional photo prompts and gaps in the selected survey, drawing and evidence. No visit or measurements are recorded.',
    'field:read',sid,false,async({siteId},c)=>{
      const {current,survey,design,brief,review}=await reviewedBrief(store,c,siteId);
      const checks=[...brief.checks];
      if (!design?.zones?.some((z:any)=>z.feature==='boundary')) checks.push('Check the map with the grower and walk the boundary. Record confirmed corners.');
      if (!survey?.waterStorage?.length) checks.push('Check storage and trace connections from source to point of use.');
      const page=await media.list(c,siteId);
      if (!page.assets.length && !page.nextCursor) checks.push('Ask permission to record the site and collect dated originals.');
      const missingAnswers = review?.missing ?? surveyGaps(survey ?? {});
      const hasPhoto = page.assets.some(a => typeof a.mime === 'string' && a.mime.startsWith('image/'));
      return {siteId,status:'draft',name:current.name,checks,surveyReview:review,missingAnswers,
        designerChecklist:designerChecklist(missingAnswers, !!design, hasPhoto, !!page.nextCursor,
          !c.grant.gardenEditingPaused && c.grant.scopes.includes('field:write')),
        attachmentPage:{files:page.assets.length,nextCursor:page.nextCursor},visitRecorded:false};
    });
  tool('get_site_conditions','Read site observations and owner-shared climate, terrain, soil and market evidence. For organic and agroecological advice use productionReview to compare water, soil, damage, labour and market constraints. Keep reported facts, modelled estimates and external advice separate. No forecast.',
    'field:read',sid,false,async({siteId},c)=>{
      const {current,survey,place,design}=await siteData(store,c,siteId);
      const observations = siteObservations(place,survey,design);
      return {siteId,observations,productionReview:productionReview(observations.field),
        sharedReport:await sharedReport(store,c,current),
        interpretation:'Local readings apply only where observed. Do not infer earthworks suitability from slope, water supply from annual rain, or buyers and prices from market notes.',
        place:{elevation:place?.elevation??null,biome:place?.biome||null},
        survey:{savedAt:survey?.savedAt??null,soilCondition:survey?.soilCondition||null,soilAmendments:survey?.soilAmendments??null,
          conditions:survey?.productionConditions??null,elevation:survey?.elevationEvidence??null,energy:survey?.energyEvidence??null},
        design:{localWind:design?.localWind??null,dailyWaterUseL:design?.dailyWaterUseL??null}};
    });
  tool('prepare_tour_stops','Draft stops from specific saved feature IDs in the requested order. Request animatedPlan for a private SVG highlighting up to 12 saved stops in order. No 3D rendering, audio, paid generation or publishing.',
    'field:read',{...sid,expectedRevision:revision,featureIds:z.array(z.string().min(1).max(160)).min(1).max(60),animatedPlan:z.boolean().optional()},false,async(a,c)=>{
      const {current,design}=await siteData(store,c,a.siteId);
      if (!design || hash(JSON.stringify(design))!==a.expectedRevision) fail('Read the current design first.',409);
      const all=[...design.items,...design.zones,...design.lines];
      const stops=a.featureIds.map((id:string)=>{
        const matches=all.filter(row=>row.id===id);
        if(matches.length!==1) fail('Choose an unambiguous feature on this map.');
        const row=matches[0];
        const pts=Array.isArray(row.points)?row.points:[[row.x,row.y]];
        if(!pts.length||!pts.every((p:any)=>Array.isArray(p)&&p.length===2&&p.every((v:any)=>Number.isFinite(v)&&v>=0&&v<=1))) fail('Review this feature in Studio first.');
        const xs=pts.map((p:number[])=>p[0]),ys=pts.map((p:number[])=>p[1]);
        const recorded=row.status==='existing',proposed=row.status==='proposed';
        return {featureId:id,subject:row.feature??row.kind??row.defId??'zone',name:row.name??row.label??null,
          status:recorded?'existing':proposed?'proposed':'unspecified',
          bounds:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],
          prompt:recorded?'Show the recorded feature and ask what needs looking after.':proposed?'Show this as an option and ask what must be checked before work starts.':'Confirm whether this is present or proposed.'};
      });
      return {status:'draft',name:current.name,siteId:a.siteId,revision:a.expectedRevision,coordinateSystem:'Studio fractions from top left',stops,
        ...(a.animatedPlan?{animation:animatePlan(current.name,stops.map((stop:{featureId:string})=>all.find(row=>row.id===stop.featureId)),design.frame)}:{})};
    });
  tool('compare_budget_to_spending','Compare a supplied whole-cent account budget with personal synced rand spending across all sites for this period. No invoices or forecasts.',
    'field:records',{...windowInput,budgetCents:z.number().int().nonnegative()},false,async({from,through,budgetCents},c)=>{
      period(from,through);
      const rows=await own(store,c,'expense_logs');
      try {
        const used=personalSpending(rows,c.grant.uid,from,through);
        return {...used,budgetCents,remainingCents:budgetCents-used.totalCents};
      }catch{fail('Review dates, amounts and currency before comparing.',422);}
    });
  tool('plan_budget','Calculate a draft rand budget from supplied quantities and prices in cents. No prices are looked up. Nothing is posted to My records.', 'field:read',{
    lines:z.array(z.object({item:z.string().trim().min(1).max(150),quantity:z.number().int().positive(),unitCents:z.number().int().nonnegative()}).strict()).min(1).max(100),
    availableCents:z.number().int().nonnegative().optional(),
  },false,async a=>{try{return budgetSummary(a.lines,a.availableCents);}catch{fail('Check quantities and amounts in whole cents.');}});
  tool('prepare_expense','Preview one cost actually incurred, in ZAR cents, with the original date and time. No debit or posting.', 'field:read',costInput,false,async(a,c)=>preview(c,cost(a)));
  tool('record_expense','After explicit approval, add a confirmed cost to the owner’s personal My records. Never makes a payment. Use the same preview and retry key if the response was lost.', 'field:costs',
    {...costInput,...confirmInput},true,async(a,c)=>saveBrief(store,c,cost(a),a));

  const spendingSummary = async (window: RecordWindow, c: Context) => {
    period(window.from, window.through);
    return sumSpending(window, c.grant.uid, await own(store, c, 'expense_logs'));
  };
  const harvestSummary = async (window: RecordWindow, c: Context) => {
    const within = period(window.from, window.through);
    return sumHarvest(window, (await own(store, c, 'production_logs')).filter(row => within(row.logged_at)));
  };
  const salesSummary = async (window: RecordWindow, c: Context) => {
    const within = period(window.from, window.through);
    return sumSales(window, c.grant.uid, (await own(store, c, 'sales_logs')).filter(row => within(row.sold_at)));
  };
  tool('get_spending_summary','Own synced account expenses by category across all sites. Use inclusive timestamps with offset. No names or receipts.', 'field:records',windowInput,false,spendingSummary);
  tool('get_harvest_summary','Summarise the connected grower’s own synced harvests across all sites. Retain the recorded units without conversion.', 'field:records',windowInput,false,harvestSummary);
  tool('get_sales_summary','Count personal synced sales records across all sites. Total standalone rand sales only. Invoice lines are excluded pending invoice book and currency reconciliation. Never use as profit.', 'field:records',windowInput,false,salesSummary);
  tool('export_record_summary','Export a private CSV of the same own synced harvest, standalone ZAR sales and spending summaries. Account-wide inclusive period, recorded harvest units, amounts in cents. Excludes invoice sales, customer details and unsynced device books. No profit calculation or publishing.', 'field:records',windowInput,false,async(a,c)=>{
    // Export through the same readers as consultation so a CSV cannot silently
    // claim a more complete ledger than the summaries the grower reviewed.
    const harvest = await harvestSummary(a,c);
    const sales = await salesSummary(a,c);
    const spending = await spendingSummary(a,c);
    const coverage = 'Own synced records across all sites only. Unsynced device books are excluded. Invoice sales are excluded pending invoice book, currency and duplicate reconciliation. Not total income or profit.';
    const rows = [
      {section:'harvest',metric:'entries',unit:'records',value:harvest.entries,currency:'',coverage:harvest.coverage},
      ...harvest.totals.map(t=>({section:'harvest',metric:'quantity',unit:t.unit,value:t.quantity,currency:'',coverage:harvest.coverage})),
      {section:'sales',metric:'standalone_entries',unit:'records',value:sales.standaloneRows,currency:'',coverage:sales.coverage},
      {section:'sales',metric:'standalone_amount',unit:'cents',value:sales.standaloneCents,currency:sales.currency,coverage},
      {section:'sales',metric:'excluded_invoice_entries',unit:'records',value:sales.excludedInvoiceRows,currency:'',coverage},
      {section:'spending',metric:'entries',unit:'records',value:spending.entries,currency:'',coverage:spending.coverage},
      {section:'spending',metric:'total_amount',unit:'cents',value:spending.totalCents,currency:spending.currency,coverage:spending.coverage},
      ...Object.entries(spending.byCategoryCents).map(([category,value])=>({section:'spending',metric:category,unit:'cents',value,currency:spending.currency,coverage:spending.coverage})),
    ];
    return {filename:'imbewu-record-summary.csv',mimeType:'text/csv;charset=utf-8',from:a.from,through:a.through,coverage,
      csv:recordSummaryCsv(rows,a.from,a.through)};
  });
  tool('prepare_farm_records_report', 'Prepare a private printable HTML or CSV draft of your own synced harvest, spending and standalone rand sales across all sites. Includes selected period totals and monthly breakdowns. Specify inclusive timestamps with offsets. Months use UTC unless you choose an IANA time zone. Excludes device-only invoice books and counts excluded invoice-linked rows. No income, profit or cash-flow calculation.', 'field:records',
    { ...windowInput, format: z.enum(['html', 'csv']).default('html'), timeZone: z.string().min(1).max(64).default('UTC') }, false,
    async ({ from, through, format, timeZone }, c) => {
      const window = { from, through };
      const within = period(from, through);
      const calendar = farmRecordMonths(timeZone);
      // One snapshot keeps the whole-period totals and monthly views of each
      // ledger together if another device is syncing while the report runs.
      const [harvest, sales, spending] = await store.db.runTransaction(async tx => {
        await store.reportProfile(tx, c, 'field:records');
        return Promise.all([
          own(store, c, 'production_logs', tx), own(store, c, 'sales_logs', tx), own(store, c, 'expense_logs', tx),
        ]);
      }, { readOnly: true });
      const included: FarmRows = { harvest: [], sales: [], spending: [] };
      const months = new Map<string, FarmRows>();
      const raw = { harvest, sales, spending };
      for (const key of Object.keys(ledgerTime) as (keyof FarmRows)[]) {
        for (const row of raw[key]) {
          const date = row[ledgerTime[key]];
          if (!within(date)) continue;
          included[key].push(row);
          const month = calendar.monthOf(date);
          const group = months.get(month) ?? { harvest: [], sales: [], spending: [] };
          group[key].push(row);
          months.set(month, group);
        }
      }
      return farmRecordsReport({ ...window, timeZone: calendar.timeZone, overall: farmLedger(window, c.grant.uid, included),
        months: [...months.entries()].sort(([a], [b]) => a.localeCompare(b))
          .map(([month, rows]) => ({ month, ledger: farmLedger(window, c.grant.uid, rows) })) }, format);
    });
  tool('get_my_learning','Read your own completed module identifiers and assigned modules with due dates. Excludes quiz answers, mentor notes and other learners.', 'field:learning',{},false,async(_,c)=>{
    const [progress,assignments] = await Promise.all([own(store,c,'course_progress'),own(store,c,'course_assignments')]);
    const completed = [...new Set(progress.filter(r=>r.done===true && typeof r.module==='string').map(r=>r.module))];
    return {completed,assigned:assignments.filter(r=>typeof r.module==='string').map(r=>({module:r.module,due:typeof r.due_at==='string'?r.due_at:null}))};
  });
  tool('get_funder_report','Prepare an unpublished draft covering published production areas for the connected funder’s active grants. Choose sections for a focused draft with evidence sources and gaps. Choose html for a printable, private aggregate draft without IDs or names.', 'field:org',{
    format:z.enum(['summary','html']).default('summary'), sections:funderReportSections,
  },false,async({format,sections},c)=>{
    if (c.profile.role!=='funder' || !c.grant.orgId) fail('A connected funder organisation is required.',403);
    const funderId = c.grant.orgId;
    const programmes = await store.db.runTransaction(async tx => {
      const live = await store.reportProfile(tx, c, 'field:org');
      if (live.role !== 'funder') fail('A current funder role is required.',403);
      const grants = await tx.get(store.db.collection('grants').where('funder_org_id','==',funderId).limit(51));
      if (grants.size>50) fail('Use a single organisation for this large portfolio.',422);
      const ids = grants.docs.flatMap(doc => {
        const row = doc.data();
        const id = row.ngo_org_id;
        return typeof id === 'string' && id && row.funder_org_id === funderId && doc.id === funderId + '_' + id ? [id] : [];
      });
      const access = decideNetworkAccess({id:c.grant.uid,role:'funder',org_id:funderId,fundedOrgIds:ids});
      if (!access.ok) fail('No current funder view.',403);
      const permitted = [];
      for (const id of ids) {
        identifier(id);
        const controls = (await tx.get(store.db.doc('organization_controls/'+id))).data();
        if (!productionAreaAccess(access,id,null,controls?.funderAccess!==false,true)?.publishedOnly) continue;
        const published = await productionRows(store, tx, id, true);
        permitted.push({organizationId:id,summary:productionAreaSummary(published,true)});
      }
      return permitted;
    }, { readOnly: true });
    const report = {status:'draft',programmes,coverage:'Published NGO production-area observations. No audited impact or financial claims.'};
    if (format==='html') return {
      status:'draft', mimeType:'text/html;charset=utf-8', filename:'production-area-brief.html', html:funderBrief(report,sections),
    };
    return sections ? customFunderSummary(report,sections) : report;
  });
}
