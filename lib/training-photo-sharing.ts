/** Paper registers and unreviewed photographs never enter a funder projection.
 * Apart from the browser-side evidence tools so the app and the assistant
 * connector answer "may a funder see this photo" with the same line of code. */
export function sharedTrainingPhotos<T extends { kind?: string; shared?: boolean }>(photos: T[]): T[] {
  return photos.filter(p => p.kind !== 'register' && p.shared === true);
}
