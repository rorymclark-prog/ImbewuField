/** Hard ceiling for the encoded data URL. Comfortably inside Firestore's 1 MB document
 *  limit even alongside the rest of the profile. */
export const LOGO_MAX_BYTES = 200_000;

/** Training and field-visit evidence share the encoder's bounded image format. */
export const validEvidenceImage = (value: unknown): value is string => typeof value === 'string'
  && value.length <= LOGO_MAX_BYTES && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
