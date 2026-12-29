// The app and authorised exports must count the same evidence, including missing observations.
export function milestoneAt(m: {
  observations: { date: string; actual: number; evidence?: string }[];
  target: number | null;
  due: string;
}, date: string) {
  const observation=m.observations.filter(o=>o.date<=date).sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
  const actual=observation?.actual ?? null;
  return { actual, percent: actual===null || m.target===null ? null : actual/m.target*100, remaining: actual===null || m.target===null ? null : Math.max(0,m.target-actual), status: m.target===null ? (actual===null ? 'Awaiting evidence' : 'Reported · no target') : actual!==null && actual>=m.target ? 'Target met' : m.due<date ? 'Overdue' : 'In progress', evidence: observation?.evidence ?? 'No observation by this date', observedOn: observation?.date ?? null };
}
export function trainingTotals(sessions: {
  date: string; presentCount: number; attendance: { id: string; present: boolean }[];
}[], asOf: string, deduplicated = true) {
  const records=sessions.filter(s=>s.date<=asOf);
  return { sessions:records.length, attendances:records.reduce((n,s)=>n+s.presentCount,0), uniqueParticipants:deduplicated ? new Set(records.flatMap(s=>s.attendance.filter(a=>a.present).map(a=>a.id))).size : null };
}
