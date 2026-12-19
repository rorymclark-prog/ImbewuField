'use client';

import { useEffect, useState } from 'react';
import { BookPlus } from 'lucide-react';
import { myCourseProgress } from '@/lib/db/queries';
import { isBackendConfigured } from '@/lib/firebase/init';
import { isSampleMode } from '@/lib/sample-mode';
import { lessonsAddedSince, moduleHasAdditions } from '@/lib/course-lesson-additions';
import type { CourseProgress } from '@/lib/db/types';

// D-2 (grower course review, December 2026): a finished module stays finished when a lesson is
// added, and its saved progress is never rewritten. This chip on the module card is the only
// change the grower sees. It reads progress only for a module that has an added lesson, and shares
// one read across every card on the page.
let progressRead: Promise<CourseProgress[]> | null = null;
function sharedProgress(): Promise<CourseProgress[]> {
  if (!progressRead) {
    progressRead = myCourseProgress().catch(() => {
      progressRead = null;
      return [];
    });
  }
  return progressRead;
}

export default function NewLessonNotice({ moduleId }: { moduleId: string }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!moduleHasAdditions(moduleId) || isSampleMode() || !isBackendConfigured()) return;
    let current = true;
    sharedProgress().then(rows => {
      const row = rows.find(r => r.module === moduleId && r.done);
      if (current) setCount(row ? lessonsAddedSince(moduleId, row.updated_at).length : 0);
    });
    return () => { current = false; };
  }, [moduleId]);
  if (count === 0) return null;
  return (
    <span role="status" lang="en"
      className="inline-flex min-w-0 max-w-full items-start gap-1 whitespace-normal break-words text-xs font-sans font-semibold px-2 py-0.5 rounded-2xl"
      style={{ background: 'color-mix(in srgb, var(--gold) 12%, transparent)', color: 'var(--gold-dim)', border: '1px solid color-mix(in srgb, var(--gold) 32%, transparent)' }}>
      <BookPlus size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
      {count === 1 ? 'New lesson added' : count + ' new lessons added'}
    </span>
  );
}
