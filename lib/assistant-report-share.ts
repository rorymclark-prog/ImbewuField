'use client';

import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { getFirebase } from './firebase/init';
import { activeAccountUid } from './account-local-storage';
import { isSampleMode } from './sample-mode';
import { designSiteIdFromLocation } from './design-studio';
import { locationDataCacheKey } from './location-cache-key';
import { mapEvidence, reportEvidence, type AssistantReportEvidence } from './assistant-report-evidence';
import { matchesReportPin, reportShareDocument, SHARE_TEXT_LIMIT } from './assistant-report-record';
import type { SavedPlace } from './saved-places';
import type { SavedReport } from './saved-reports';

function currentOwner(uid: string) {
  const handles = getFirebase();
  if (!uid || isSampleMode() || activeAccountUid() !== uid || handles?.auth.currentUser?.uid !== uid) {
    throw new Error('Sign in to your garden account again.');
  }
  return handles.db;
}

function reference(uid: string, place: SavedPlace) {
  const name = reportShareDocument(place.id);
  if (!name) throw new Error('Check the saved garden.');
  return doc(currentOwner(uid), 'user_map_data', uid, 'data', name);
}

function status(data: Record<string, unknown> | undefined) {
  if (!data) return null;
  if (typeof data.token !== 'string' || typeof data.savedAt !== 'string' || !Number.isFinite(Date.parse(data.savedAt))) {
    throw new Error('Unknown report copy. Refresh Reports.');
  }
  return { token: data.token, savedAt: data.savedAt, includesText: !!data.excerpt, mapOnly: data.origin === 'map' };
}

export async function readReportShare(uid: string, place: SavedPlace) {
  // A local Firestore cache can outlive a withdrawal on another device.
  const snapshot = await getDocFromServer(reference(uid, place));
  currentOwner(uid);
  return status(snapshot.data());
}

export async function shareReport(uid: string, place: SavedPlace, report: SavedReport, excerpt: string, expectedToken: string | null) {
  const siteId = designSiteIdFromLocation(report.location);
  if (report.origin === 'prepared-example' || !Number.isFinite(Date.parse(report.savedAt))
    || designSiteIdFromLocation(place) !== siteId || excerpt.length > SHARE_TEXT_LIMIT) {
    throw new Error('Check the report and saved garden.');
  }
  return saveEvidence(uid, place, expectedToken, {
    savedAt: new Date(report.savedAt).toISOString(),
    origin: report.origin === 'generated' ? 'generated' : 'unknown',
    evidence: reportEvidence(report), excerpt: excerpt.trim(),
  });
}

export function previewMapEvidence(uid: string, place: SavedPlace) {
  currentOwner(uid);
  try {
    return mapEvidence(place, localStorage.getItem(locationDataCacheKey(place.lat, place.lon)));
  } catch {
    return null;
  }
}

export async function shareMapEvidence(uid: string, place: SavedPlace, reviewed: AssistantReportEvidence, expectedToken: string | null) {
  const evidence = previewMapEvidence(uid, place);
  if (!evidence || JSON.stringify(evidence) !== JSON.stringify(reviewed)) throw new Error('Review the updated map figures.');
  return saveEvidence(uid, place, expectedToken, {
    savedAt: new Date().toISOString(), origin: 'map', evidence, excerpt: '',
  });
}

async function saveEvidence(uid: string, place: SavedPlace, expectedToken: string | null, fields: {
  savedAt: string; origin: 'generated' | 'unknown' | 'map'; evidence: AssistantReportEvidence; excerpt: string;
}) {
  const db = currentOwner(uid);
  const ref = reference(uid, place);
  const siteId = designSiteIdFromLocation(place);
  const copy = { ...fields, siteId, placeId: place.id, token: crypto.randomUUID(), sharedAt: serverTimestamp() };
  // Explicit consent is for this version only. Never queue a grant offline or
  // silently undo a newer withdrawal/replacement from another device.
  await runTransaction(db, async tx => {
    const places = (await tx.get(doc(db, 'user_map_data', uid, 'data', 'places'))).data()?.places;
    const previous = (await tx.get(ref)).data();
    currentOwner(uid);
    if (!matchesReportPin(places, place.id, siteId) || (status(previous)?.token ?? null) !== expectedToken) {
      throw new Error('The saved garden or shared report has changed. Refresh first.');
    }
    tx.set(ref, copy);
  });
  return status(copy)!;
}

export async function withdrawReport(uid: string, place: SavedPlace, expectedToken: string) {
  const ref = reference(uid, place);
  await runTransaction(currentOwner(uid), async tx => {
    const previous = (await tx.get(ref)).data();
    currentOwner(uid);
    if (!previous) return;
    if (status(previous)?.token !== expectedToken) throw new Error('Refresh before withdrawing a newer copy.');
    tx.delete(ref);
  });
}
