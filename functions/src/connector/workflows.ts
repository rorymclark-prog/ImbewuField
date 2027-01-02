// List the steps people ask for together. Permissions and host visibility come
// from discovery at call time, so this guide can never grant or invoke a tool.
import { GARDEN_SCOPES } from './policy';
import { connectorRole, type ConnectorRole } from './role-tools';

type Workflow = { page: string; tools: string[]; limit: string };
function task(page: string, tools: string, limit: string): Workflow {
  return { page, tools: tools ? tools.split(' ') : [], limit };
}
const workflows = {
  access: task('/connect/imbewu', 'get_profile get_connection list_sites get_tool_coverage',
    'Only the owner can approve access. Check the connection reference for this chat.'),
  sites: task('/farmer?guided=1', 'prepare_new_site create_site get_site update_site_notes update_site delete_site',
    'Confirm the location. A pin cannot establish a boundary. Deleting a garden is permanent and needs its exact name from the owner.'),
  survey: task('/farmer?openSurvey=1', 'get_site_survey save_survey_draft discard_survey_draft submit_site_survey',
    'Choose the saved garden first. Draft answers stay separate until the grower approves submission.'),
  visit: task('/farmer?openSurvey=1', 'prepare_site_visit get_site_conditions get_site_water_evidence',
    'Choose the saved garden and review its evidence. A checklist does not book an appointment.'),
  design: task('/design', 'get_design get_design_inventory create_design project_site_points draw_boundary add_design_features place_bed_grid update_feature delete_design_features',
    'Use a reviewed position in the saved drawing. A sidebar cannot see a pointer on the map. For a saved Pen mark, use get_design section positions. Match mapSketchNotes and mapSketchContext by note ID and verify the referenced features.'),
  'live-app': task('/connect/imbewu', 'get_design get_live_app control_live_app export_design_drawing',
    'Needs the app open and signed in, with screen control allowed on that device. It moves the view, never the drawing. With the app closed, export a map with background photo.'),
  'design-versions': task('/design', 'list_design_versions get_design save_design_version add_design_features place_bed_grid move_proposed_items reshape_proposed_features rename_design_features delete_design_features export_design_drawing restore_design_version',
    'Preview and approve a named version. For changes from a saved version, use its nextCopyEdit tools with alternative {name, fromVersionId} and expectedRevision. Only restore a version when the owner asks for it back. For a private JPEG of an alternative use export_design_drawing with its versionId, expectedRevision, format map and a sheet. Compare the same registrationId if the frames match. Open saved versions in Studio.'),
  imagery: task('/design', 'project_site_points list_photo_registrations get_site_imagery inspect_site_photo',
    'Use the 2021 satellite composite only for landscape context. Check photographic control points and distinguish historical features from present conditions.'),
  'whole-site-plan': task('/design', 'get_site get_site_survey prepare_site_visit prepare_site_report get_design project_site_points list_attachments list_photo_registrations get_site_imagery get_site_analysis get_site_conditions get_site_water_evidence get_design_catalogue create_design add_design_features get_design_inventory export_design_drawing',
    'Use the sites workflow for a new garden. Check the limiting season, labour, water and access before expansion. On existing plans use get_design section review. Preview, save only approved changes and verify each page.'),
  'bed-grid': task('/design', 'get_design place_bed_grid export_design_drawing restore_design_version',
    'Ask for the bed length, width, path width and number. Preview with includeDrawing. Lining up beds already drawn keeps a named copy of the earlier drawing, and planted areas, paths and drip lines stay put.'),
  reshape: task('/design', 'get_design project_site_points reshape_proposed_features export_design_drawing',
    'Review replacement corners on a proposed area or route. Boundaries, measured areas and generated field blocks stay fixed.'),
  delete: task('/design', 'get_design delete_design_features export_design_drawing list_design_versions restore_design_version',
    'Find the exact feature IDs on the current revision. Read out every name, status and warning in the preview before asking for approval. Saving keeps a named copy of the earlier drawing, which restore_design_version or Studio can bring back.'),
  'move-tree': task('/design', 'get_design export_design_drawing compare_garden_layouts move_proposed_items',
    'Check saved positions. Compare a fraction towards a landmark or use the picker. Direct saves require an explicit instruction and an enabled connection.'),
  windbreak: task('/design', 'get_site_conditions get_site_analysis get_design_catalogue get_design add_design_features',
    'Check the wind and local growing conditions. Preview a line and only add trees at confirmed centres.'),
  'chat-attachment': task('/connect/imbewu#originals', 'list_attachments import_chat_file get_attachment',
    'Requires a host-provided ChatGPT file. Check the returned checksum against the source before claiming byte-for-byte identity.'),
  'import-photo': task('/connect/imbewu#originals', 'list_attachments prepare_upload upload_original_bytes get_upload_status finish_upload get_attachment delete_attachment',
    'Large files use the issued upload URL. A link alone cannot attach a file. Site originals also accepts device uploads. Deleting a file is permanent.'),
  'design-background': task('/design', 'get_design list_photo_registrations set_design_background set_satellite_alignment',
    'Use a reviewed full-frame registration as the Studio background or switch back to satellite. Keep partial photos in Photo history. Check against real landmarks.'),
  'align-photo': task('/design', 'list_attachments inspect_site_photo compare_site_photos prepare_photo_registration list_photo_registrations align_illustrative_design',
    'Use matched landmarks. Check the overlay in Studio. Only eligible illustrative first sketches can move as a group.'),
  export: task('/design', 'get_design export_design_drawing export_design_geojson',
    'Use a drawing for any valid base. GeoJSON requires an unscaled satellite frame.'),
  maps: task('/design', 'get_design request_studio_maps get_studio_map_status list_photo_registrations export_design_drawing get_ai_map_access list_render_jobs get_render_job inspect_render_artwork list_map_packs preview_map_batch submit_map_batch list_finished_maps get_finished_map',
    'For exact saved maps, open the returned Studio link on the signed-in device, then check its receipt. For a JPEG use export_design_drawing with format map. Use prepared Studio sheets only. Quote first, obtain signed-in approval of the ceiling and submit once. Worker completion is not final assembly or gallery persistence; inspect retained artwork without a new charge.'),
  report: task('/reports', 'prepare_site_report get_design_inventory get_site_conditions get_site_water_evidence',
    'Compare the live brief with any dated owner-shared report. In Reports, choose the saved garden to share or withdraw a copy. Check missing evidence before advising.'),
  tour: task('/design', 'get_design prepare_tour_stops',
    'Review the returned stops and optional animated SVG. They are not loaded into the app. Open Studio separately to inspect the saved plan.'),
  budget: task('/records', 'plan_budget compare_budget_to_spending prepare_expense record_expense',
    'Quotes stay outside the ledger. Account spending can include several sites.'),
  records: task('/records', 'get_spending_summary get_sales_summary get_harvest_summary export_record_summary record_harvest list_my_records update_record delete_record',
    'Correct or delete one record at a time from list_my_records, after the owner approves it. Only synced personal records are included. Keep harvest units separate. Sales exclude invoice rows pending currency and duplicate checks. They do not establish total income or profit.'),
  sales: task('/invoice', 'prepare_sale record_sale list_my_records get_sales_summary',
    'Record a cash sale once, or invoice it, never both. Issue invoices and reconcile payments in the invoice book on the device.'),
  learning: task('/student', 'get_my_learning', 'Complete lessons and quizzes in the app.'),
  'visit-report': task('/mentor', 'prepare_field_visit_report',
    'Use a separate visit permission. Mentors see their current assigned team. People managers see their linked organisation. Counts and printable drafts exclude names, notes and photos. Distinguish assignments, people visited and visits. Check the reporting period and current follow-up date. Never infer who needs support from totals.'),
  organisation: task('/ngo', 'get_organization_production prepare_programme_report get_assessment_summary',
    'Choose a summary, printable HTML or CSV. Use publishedOnly to review the published figures. Organisation role, membership, grants and publication controls still apply. For training use from and asOf for an inclusive period. Separate sessions, attendances and distinct people. Match observations to the project, cutoff, target unit and population. A reporting gap needs verification.'),
  funder: task('/funder', 'list_funded_organisations get_portfolio_overview export_portfolio get_funder_report get_organization_production prepare_programme_report get_shared_training_evidence get_assessment_summary', 'Start with list_funded_organisations for names and IDs. The portfolio overview covers only growers who agreed to share, and a null figure is withheld, never zero. Choose production area, observation coverage, training or indicators with the relevant report. Requires an eligible funder and active grants. Only published aggregates and shared indicators may appear. For training use from and asOf. Check for older indicator observations. For tools that accept publishedOnly set it to true. Start afresh after an internal review. Never infer hidden counts, yield from area or impact from attendance.'),
  operator: task('/account', 'get_platform_health set_ai_map_kill_switch', 'Requires the verified platform operator.'),
  'crop-proposal': task('/facilitator/crops', 'get_design get_planting_calendar prepare_crop_proposal get_crop_proposal_status',
    'Send proposed annual sowings to the device holding the plan. The grower checks the beds and saves in Crop Planner. Confirm the site country and calendar first. No access to the private crop book.'),
  'crop-plan': task('/facilitator/crops', 'get_shared_crop_plan', 'Read an owner-shared dated plan. Plan sowings and change bed allocations on the device holding the crop plan. Choose the supported site and calendar basis first.'),
  calendar: task('/calendar', 'get_planting_calendar', 'Choose a supported reference context and sowing calendar. Read seasonal planting guidance in the app.'),
  tasks: task('/cropplan', 'get_shared_crop_plan', 'Review the shared work schedule when available. Check planned jobs and mark or reopen checklist items on the device holding the crop plan. A completed checklist is not an observed harvest.'),
  'harvest-cycles': task('/cropplan', 'get_shared_handover', 'Review the approved daily evidence. Link or unlink a recorded harvest to its crop cycle only in the app.'),
  nursery: task('/facilitator/crops', 'get_shared_crop_plan', 'Read a shared nursery forecast if present. Review nursery batches, equipment and reference acknowledgements on the device holding the plan.'),
  'seed-sourcing': task('/facilitator/crops', 'get_shared_crop_plan', 'Read planting material estimates from a shared plan. Review seed packs, supply choices and shortages against the current crop plan. Confirm the actual stock before using it.'),
  'buyer-orders': task('/facilitator/crops', 'get_shared_crop_plan', 'Read optional weekly buyer demand and plans in an approved copy. Check actual picks and deliveries in Crop Planner.'),
  'daily-handover': task('/facilitator/crops', 'get_shared_handover', 'Read an approved dated handover. Recheck the day and records before downloading its printable sheet.'),
  produce: task('/facilitator/crops', 'get_shared_crop_plan', 'Inspect shared monthly produce entries. Review perennial and animal product seasons and enter expected or actual monthly production. Map symbols do not establish observed production.'),
  'preserved-stock': task('/facilitator/crops', 'get_shared_crop_plan', 'Check selected dated stock rows. Record and review preserved or stored food on the device holding the plan. A stock observation is not a repeated harvest.'),
  'production-projection': task('/facilitator/crops', 'get_shared_crop_plan', 'Read a shared planning projection with its coverage limits. Review production references and projections with their assumptions. Missing quantities remain unknown.'),
  'crop-export': task('/facilitator/crops', 'get_shared_crop_plan', 'Export the shared copy as CSV. Use the app for the full book. Review the crop plan and export its documents or planned calendar. Confirm the current site and source records first.'),
  'farm-reports': task('/records', 'prepare_farm_records_report', 'Download private HTML or CSV summaries for the signed-in account across all sites. Choose the report period and review the farmer report before downloading it. The device invoice book and recorded currencies must be checked.'),
  'own-prices': task('/records', 'get_shared_finance', 'Read saved price assumptions from the account copy. Edit local prices in Crop Planner. A reference price is not a confirmed buyer quote.'),
  cashflow: task('/records', 'get_shared_finance', 'Review the dated account cash flow copy if shared. Missing entries stay unknown. Reconcile invoices and payments in Records.'),
  weather: task('/farmer', 'get_shared_forecast', 'Check the date of the forecast shared from the garden overview. Ask for a refreshed copy when it is old.'),
  advice: task('/farmer?chat=1', 'get_site_conditions get_site_analysis get_planting_calendar get_crop_reference_prices', 'Use the site evidence and distinguish reference values from local data. Ask Lima separately in the app. Local advice needs the current supported site and country context and may use allowance.'),
  'design-advice': task('/design', 'get_site_analysis estimate_site_water_harvest get_design_inventory get_design compare_garden_layouts', 'Use get_design section review. Trace supply and access. Compare alternative layouts against site evidence with a trial and a stop condition. Ask Lima separately for the current Studio step. Review suggestions before changing the drawing.'),
  journal: task('/journal', 'get_shared_journal', 'Read or export selected observations from a shared copy. Make edits in the app. Read or write observations on the device holding the journal.'),
  prices: task('/prices', 'get_crop_reference_prices', 'Review crop price references and their dates. Edit your own prices in the crop planner.'),
  atlas: task('/atlas', 'get_site_atlas', 'Check the shared monthly evidence and climate classification. Explore map layers in the app.'),
  watershed: task('/watershed', 'run_watershed_lesson', 'Compare edits under the same simulated weather. The grid teaches concepts and has no surveyed location.'),
  'record-visit': task('/mentor', 'find_visit_participant prepare_field_visit record_field_visit', 'Mentors can record a new visit for one assigned person after reviewing supplied observations. Use the app to add photos.'),
  'manage-visits': task('/mentor', 'list_field_visits prepare_visit_update update_field_visit', 'Mentors can list their own visits to assigned growers, find open or overdue follow-ups, correct a visit and close an action after reviewing the change. Names and saved wording are withheld. Read them in the app.'),
  mentor: task('/mentor', 'prepare_field_visit_report prepare_programme_report get_training_cohort_summary', 'Review the assigned cohort, visits and your own training. Use the mentor view for assignments and learner records.'),
  facilitator: task('/mentor', 'prepare_programme_report get_assessment_summary', 'Use the authorised mentor workspace for enrolment, assignments, field teams and programme evidence.'),
  assessments: task('/assessments', 'get_assessment_summary', 'Read permitted aggregate results. Use the authorised monitoring and evaluation view to record and review programme assessments.'),
  network: task('/network', 'get_network_summary', 'NGO staff may check grouped consent and record coverage. Review the authorised organisation and grower portfolio. Role, grants and each grower consent determine what is visible.'),
  exchange: task('/exchange', '', 'Explore example listings locally. The exchange is a demonstration.'),
  community: task('/community', '', 'If community is enabled, choose who will see a post and publish from the app.'),
  account: task('/account', '', 'Manage sign-in, subscriptions and privacy in your own account.'),
  'workflow-tests': task('/connect/imbewu', 'log_workflow_test get_workflow_tests',
    'Only record a result when the user explicitly requests it. Preview the workflow, tool, outcome and issue. Keep only the latest 20 results per account, organisation and saved garden. Never copy a prompt, garden details or evidence into the log.'),
  feedback: task('/feedback', '', 'Review the exact text before submitting feedback in the app.'),
  international: task('/international', 'get_country_reference', 'Review provisional country evidence and its gaps. A country dossier does not establish local crop planning support.'),
  projects: task('/international/projects', 'get_project_workflow', 'Review grower led project workflows and fictional evidence examples in the app.'),
  'organisation-surveys': task('/surveys', 'get_organisation_questionnaire_summary', 'Read questionnaire titles and submission counts with analyst access. Create or answer organisation questionnaires in the app with the required role. These are separate from the garden site survey.'),
  'product-tour': task('/tour', '', 'Explore the app through its isolated demonstration workspace. This does not open a tour of your saved garden.'),
};
export const workflowKeys = Object.keys(workflows) as [keyof typeof workflows, ...(keyof typeof workflows)[]];
type Action = { name: string; scope: string; scopeGranted: boolean };

// Some hosts only surface a short prefix of MCP instructions. Keep the
// decision guide on normal reads too, without ingesting any customer text.
export const fieldGuide = {
  skill: 'field-work',
  production: 'For permaculture, agroecology or organic production, consult the field-work farm guide and get_site_conditions productionReview. Compare against what already works. Check dated bed history before suggesting a sequence. Verify certification separately.',
  guidedDesign: 'Use prepare_site_visit for a guided design. Skip known answers, ask one question at a time and offer one optional photo or sketch only where it changes the choice.',
  approach: 'Use the user’s goal and the latest authorised evidence. Ask only for a missing fact that changes the next decision. Distinguish dated records, proposals and unknowns. Verify saves before reporting success.',
  workflows: ['whole-site-plan', 'design-versions', 'imagery', 'survey', 'crop-proposal', 'report', 'visit-report', 'organisation', 'funder'] satisfies (keyof typeof workflows)[],
  audience: 'For extension work check coverage and plan a field comparison. For organisation decisions separate delivery, reach and outcomes. For funders use a fresh published-only view. Keep private records out of external briefs.',
  research: 'When an evidence gap changes the decision and outside sources are allowed, research public sources if available. Use a broad region without private details. Cite date and scope. Separate external context from measured results.',
  help: 'Use get_tool_coverage with the relevant workflow for steps and limits. Use published evidence for funders. Permissions still apply.',
};

// Some workflows share a tool with people they are not written for. Everything else
// follows from the tools the role is offered.
const WRITTEN_FOR: Partial<Record<keyof typeof workflows, ConnectorRole[]>> = {
  organisation: ['ngo', 'admin'],
  funder: ['funder'],
  // A funder's reports are all in the funder workflow.
  facilitator: ['mentor', 'ngo', 'admin'], assessments: ['mentor', 'ngo', 'admin'],
  mentor: ['mentor', 'ngo', 'admin'],
  exchange: ['farmer', 'student', 'mentor', 'ngo', 'admin'],
  community: ['farmer', 'student', 'mentor', 'ngo', 'admin'],
};
function writtenFor(key: keyof typeof workflows, role: ConnectorRole) {
  return WRITTEN_FOR[key]?.includes(role) ?? true;
}
export function fieldGuideFor(role: unknown) {
  const key = connectorRole(role);
  const garden: readonly string[] = ['whole-site-plan', 'design-versions', 'imagery', 'survey', 'crop-proposal', 'report'];
  return { ...fieldGuide, workflows: fieldGuide.workflows.filter(name => garden.includes(name) ? key !== 'funder'
    : name === 'visit-report' ? ['mentor', 'ngo', 'admin'].includes(key) : writtenFor(name, key)) };
}

// This advice belongs to the task, never to the saved geometry or its hash.
export const farmDesignGuide = {
  production: fieldGuide.production,
  resilience: 'Trace one busy-day route and one dry or wet season failure across layers. Check whether backup systems share a weak point, who loses access or resources, and what the design needs as trees mature.',
  interview: 'For design help use prepare_site_visit. Check existing evidence before requesting an optional photo. Ask one question at a time.',
  evidence: ['get_site_analysis', 'get_site_water_evidence', 'get_site_conditions'],
  design: 'For a redesign, start with the grower’s goal and the hardest season. Check exposure, drainage and soil cover. Zone by actual trips. Trace water to the far bed and harvest to use or collection. Check competing uses of residues, shade and labour. For sales check handling, buyers and cash before expansion.',
  decision: 'Preserve what works. Compare a small change with a different layout at named landmarks. Explain the cost in labour or resources. Recommend one, a reversible trial, what to observe and when to switch. Leave unverified earthworks out. Distinguish plans from measured outcomes.',
};

export function drawingGuide(versionId?: string) {
  return {
    ...(versionId ? { forVersionMap: { tool:'export_design_drawing', versionId, format:'map', sheet:'whole' } } : {}),
    forMapNotes: { tool:'get_design', section:'positions', ...(versionId ? { versionId } : {}) },
    forLayoutAdvice: {
      tool: 'get_design',
      section: 'review',
      ...(versionId ? { versionId } : {}),
    },
    approach: 'Stay on this site, version and revision. Match review IDs to items, lines and zones. Check status and dated images. Trace a daily route and water supply. Compare distinct layouts at named landmarks, recommend one and give a reversible trial with a reason to switch. A drawing cannot confirm current conditions.',
  };
}

export function workflowGuide(
  key: keyof typeof workflows | 'all' | undefined, actions: Action[], hostTools: string[] | undefined,
  paused: boolean, origin: string, manageAccessUrl: string, role: ConnectorRole
) {
  const byName = new Map(actions.map(action => [action.name, action]));
  // A task with no tool this role can use is left out, so nobody is sent to a page
  // their account cannot open. Tasks that are only ever done in the app stay.
  const index = workflowKeys.filter(k => writtenFor(k, role)
    && (!workflows[k].tools.length || workflows[k].tools.some(name => byName.has(name))));
  if (!key) return { workflowNames: index };
  if (key !== 'all' && !index.includes(key))
    return { workflows: [], workflowNames: index, note: 'This task is not part of this account’s role. Choose one of workflowNames.' };
  const guides = index.filter(k => key === k || key === 'all').map(k => {
    const { page, tools, limit } = workflows[k];
    const steps = tools.filter(name => byName.has(name)).map(name => {
      const action = byName.get(name)!;
      const hostVisible = hostTools === undefined ? null : hostTools.includes(name);
      const {scope, scopeGranted} = action;
      // A host can show a disabled tool or omit one the owner has granted.
      const state = paused && scope !== 'field:read' && GARDEN_SCOPES.includes(scope) ? 'paused'
        : !scopeGranted ? 'needs-permission' : hostVisible === false ? 'missing-from-host'
        : hostVisible === null ? 'host-unchecked' : 'scope-and-host-present';
      return { name, scope, hostVisible, state };
    });
    return { task: k, steps, appOnly: !steps.length, limit,
      ...(k === 'whole-site-plan' ? { fieldGuide: farmDesignGuide } : {}),
      appUrl: k === 'access' ? manageAccessUrl : new URL(page, origin).href };
  });
  return { workflows: guides };
}
