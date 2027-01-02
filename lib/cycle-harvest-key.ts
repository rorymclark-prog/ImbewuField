// Kept apart from the crop-cycle code so the connector can find a harvest's
// private link without loading browser storage into the server.
export const CYCLE_HARVEST_LINK_KIND = 'cycle-harvest-link';
export const cycleHarvestDocumentId = (recordId: string) => `${CYCLE_HARVEST_LINK_KIND}-${recordId}`;
