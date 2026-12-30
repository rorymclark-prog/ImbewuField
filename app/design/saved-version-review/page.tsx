import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import SavedVersionReview from './review';

// Only a preview can serve the synthetic visual fixture. It never authenticates
// a garden, reads client storage or changes the real Studio access path.
export const dynamic = 'force-dynamic';
export default function Page() {
  if (process.env.VERCEL_ENV !== 'preview') notFound();
  return <Suspense fallback={<p>Preparing synthetic review…</p>}><SavedVersionReview/></Suspense>;
}
