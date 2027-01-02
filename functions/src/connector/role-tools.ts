// WHO IS OFFERED WHAT. This is the one place that maps an app role to assistant
// tools and to the permission bundle on the approval screen.
//
// It follows scopes, not tool names, so a tool added later lands with the right
// people because of the permission it asks for. Only the few tools whose scope is
// shared with someone who cannot use them are named below.
//
// This narrows what is OFFERED. It never grants anything: site selection, consent,
// funding grants, publication and each tool's own live role check still decide.
import { CUSTOMER_SCOPES, GARDEN_SCOPES, SCOPES } from './policy';

export type ConnectorRole = 'farmer' | 'student' | 'mentor' | 'ngo' | 'funder' | 'admin';

// A person's own gardens and own books. Extension officers and organisation staff
// keep these because the app gives them the same garden pages (lib/role-navigation.ts).
const OWN = [...GARDEN_SCOPES, 'field:harvest', 'field:records', 'field:costs', 'field:learning',
  // Reading, correcting and deleting one's own records or gardens. Each is ticked by
  // itself, so neither may join a bundle below.
  'field:ledger', 'field:remove'];
type RolePolicy = { label: string; scopes: string[]; bundle: string[]; summary: string };

const POLICY: Record<ConnectorRole, RolePolicy> = {
  farmer: {
    label: 'Farmer', scopes: OWN, bundle: GARDEN_SCOPES,
    summary: 'Work on all my gardens, now and in future. This assistant can add gardens, edit plans and notes, attach files and save surveys.',
  },
  student: {
    label: 'Student', scopes: OWN, bundle: [...GARDEN_SCOPES, 'field:learning'],
    summary: 'Work on all my gardens, now and in future, and read my own course progress.',
  },
  mentor: {
    label: 'Extension officer',
    scopes: [...OWN, 'field:programme', 'field:cohort', 'field:questionnaires', 'field:assessments', 'field:visit-write', 'field:visit-list', 'field:visit-edit', 'field:visits'],
    bundle: [...GARDEN_SCOPES, 'field:programme', 'field:cohort', 'field:questionnaires', 'field:assessments', 'field:visit-write', 'field:visit-list', 'field:visit-edit', 'field:visits'],
    summary: 'Record visits, review and correct my own visits, close their follow-up actions, and read totals for the people assigned to me.',
  },
  ngo: {
    label: 'Organisation',
    scopes: [...OWN, 'field:network', 'field:org', 'field:programme', 'field:questionnaires', 'field:assessments', 'field:visits'],
    bundle: [...GARDEN_SCOPES, 'field:network', 'field:org', 'field:programme', 'field:questionnaires', 'field:assessments', 'field:visits'],
    summary: 'Read production, training, visit and assessment totals for my organisation.',
  },
  funder: {
    label: 'Funder',
    // field:read is the base of every connection. For a funder it reaches only the
    // account tools named in FUNDER_BASE, because funders have no garden pages.
    scopes: ['field:read', 'field:org', 'field:programme', 'field:assessments', 'field:portfolio', 'field:evidence'],
    bundle: ['field:read', 'field:org', 'field:programme', 'field:assessments', 'field:portfolio', 'field:evidence'],
    summary: 'Read what the organisations I fund have agreed to share with me. This assistant cannot change anything.',
  },
  admin: {
    label: 'Platform admin',
    scopes: [...OWN, 'field:org', 'field:programme', 'field:questionnaires', 'field:assessments', 'field:visits', 'field:operator'],
    bundle: [...GARDEN_SCOPES, 'field:org', 'field:programme', 'field:questionnaires', 'field:assessments', 'field:visits'],
    summary: 'Read totals for the organisations on the platform.',
  },
};
const FUNDER_BASE = ['get_profile', 'get_connection', 'get_tool_coverage'];
// These share field:org with the organisation's own reports.
const FUNDER_ONLY = ['get_funder_report', 'list_funded_organisations'];

/** A profile with no role yet is a grower who signed up alone. Never read an
 * unknown value as staff. */
export function connectorRole(role: unknown): ConnectorRole {
  return typeof role === 'string' && Object.prototype.hasOwnProperty.call(POLICY, role) ? role as ConnectorRole : 'farmer';
}
export const roleLabel = (role: unknown) => POLICY[connectorRole(role)].label;

/** The platform owner claim is separate from the role, so it is passed in. */
export function roleAllowsScope(role: unknown, scope: string, operator = false): boolean {
  return scope === 'field:operator' ? operator : POLICY[connectorRole(role)].scopes.includes(scope);
}
export function roleOffersTool(role: unknown, tool: { name: string; scope: string }, operator = false): boolean {
  if (!roleAllowsScope(role, tool.scope, operator)) return false;
  const funder = connectorRole(role) === 'funder';
  if (FUNDER_ONLY.includes(tool.name)) return funder;
  return !funder || tool.scope !== 'field:read' || FUNDER_BASE.includes(tool.name);
}

/** Funders have no garden pages, so they are never asked to choose a garden. */
export const roleHasGardens = (role: unknown) => connectorRole(role) !== 'funder';
/** The words on the approval screen. The shared description of field:read promises
 * sites and designs, which a funder's connection never opens. */
export function describeScope(role: unknown, scope: keyof typeof SCOPES): string {
  return scope === 'field:read' && !roleHasGardens(role)
    ? 'See which account this is and what this connection may do' : SCOPES[scope];
}

/** What one tap approves for this role, never more than the assistant requested.
 * Money, harvest and account-wide records stay out. The owner ticks those one by one. */
export function roleBundle(role: unknown, requested: string[]) {
  const key = connectorRole(role);
  // Operator controls are approved on their own, never inside a bundle.
  if (requested.some(scope => !CUSTOMER_SCOPES.includes(scope))) return null;
  // Opening every garden is only offered when the assistant asked for the whole
  // set. A narrower request goes through the garden picker instead.
  const gardens = roleHasGardens(role) && GARDEN_SCOPES.every(scope => requested.includes(scope));
  const scopes = POLICY[key].bundle.filter(scope => requested.includes(scope)
    && (gardens || scope === 'field:read' || !GARDEN_SCOPES.includes(scope)));
  if (!scopes.some(scope => scope !== 'field:read')) return null;
  const staff = key !== 'farmer' && key !== 'student';
  const summary = POLICY[key].summary + (gardens && staff ? ' Also work on all my own gardens, now and in future.' : '');
  return { name: POLICY[key].label, summary, gardens, scopes };
}
