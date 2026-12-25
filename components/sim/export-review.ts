import { jsPDF } from 'jspdf';
import { SIM_VIEW_DEFAULTS, type SimPlan, type SimScene, type SimView } from '@/lib/sim/types';
import type { Schedule } from './SimView3D';
import { rand } from './SimShared';
import { createSimEngine } from './engine';

/** Generate on device from the current plan, without moving the on-screen camera. */
export async function exportReview(scene: SimScene, plan: SimPlan, schedule: Schedule, dayOfYear: number, buildEnd: number) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3', compress: true });
  doc.setProperties({ title: `${scene.name} - design simulation review`, subject: 'Illustrative site simulation and work estimates' });
  const ink = '#24352a', green = '#385b45', muted = '#4c5c53', edge = '#cedad1';
  const heading = (title: string, sub: string) => {
    doc.setFillColor(ink); doc.rect(0, 0, 420, 35, 'F');
    doc.setTextColor('#ffffff'); doc.setFont('helvetica', 'bold'); doc.setFontSize(23); doc.text(title, 16, 16);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text(sub, 16, 27);
    doc.setTextColor(ink);
  };
  const text = (value: string, x: number, y: number, w: number, size = 11) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(size);
    const lines: string[] = doc.splitTextToSize(value, w); doc.text(lines, x, y); return y + lines.length * size * .45;
  };
  const title = (value: string, x: number, y: number, size = 15) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(size); doc.setTextColor(green); doc.text(value, x, y); doc.setTextColor(ink);
  };
  const foot = (page: number) => {
    doc.setDrawColor(edge); doc.line(16, 277, 404, 277); doc.setTextColor(muted);
    text('ImbewuField  |  Private demo review  |  Illustrative design, not a survey. Confirm levels and costs on site.', 16, 284, 365, 10);
    doc.text(`${page} / 2`, 404, 284, { align: 'right' });
  };
  const host = document.createElement('div');
  Object.assign(host.style, { position: 'fixed', left: '-1200px', top: '0', width: '960px', height: '500px', pointerEvents: 'none' });
  host.setAttribute('aria-hidden', 'true'); document.body.appendChild(host);
  let engine: ReturnType<typeof createSimEngine> | undefined;
  try {
    engine = createSimEngine(host, scene, { schedule, reducedMotion: true });
    const shot = (month: number, camera: SimView['camera'] = 'overview') => {
      engine!.setView({ ...SIM_VIEW_DEFAULTS, mode: 'stages', month, camera, dayOfYear, hour: 12, windId: null, focus: [] });
      // About 270 dpi at printed size; JPEG keeps the five rendered views portable.
      return engine!.snapshot({ format: 'image/jpeg', maxPixels: 2000, quality: .88 });
    };
    heading(scene.name, 'How the design develops  /  Comparable season and midday light in all four views');
    for (const [i, [label, month]] of ([['Today', 0], ['Year 1', 12], ['Year 5', 60], ['Full-grown illustration · Year 30', 360]] as const).entries()) {
      const x = i % 2 ? 214 : 16, y = i < 2 ? 46 : 160;
      title(label, x, y);
      doc.addImage(shot(month), 'JPEG', x, y + 5, 190, 190 * 500 / 960);
    }
    foot(1);
    doc.addPage();
    heading('Work and money', `${scene.name}  /  Estimated work, set-up cost and cumulative crop value`);
    const cost = plan.months.reduce((sum, row) => sum + row.spend, 0);
    const days = plan.stages.reduce((sum, row) => sum + row.labourDays, 0);
    const last = plan.months.at(-1);
    title('Build schedule', 16, 51);
    text(`Set-up cost: ${rand(cost)}   |   Work: ${days.toFixed(1)} person-days`, 16, 60, 186, 13);
    const columns = [18, 105, 144, 176];
    const rows = [['Stage', 'Start month', 'Person-days', 'Cost (R)'], ...plan.stages.filter(s => s.id !== 'today').map(s => [s.title, String(s.startMonth), s.labourDays.toFixed(1), rand(s.materialCost + s.labourCost)])];
    rows.forEach((row, i) => {
      const y = 67 + i * 8;
      doc.setFillColor(i === 0 ? '#dce7de' : i % 2 ? '#f3f7f3' : '#ffffff'); doc.rect(16, y, 187, 8, 'F');
      doc.setFont('helvetica', i === 0 ? 'bold' : 'normal'); doc.setFontSize(10); row.forEach((s, j) => doc.text(s, columns[j], y + 5.4));
    });
    const moneyY = 76 + rows.length * 8;
    title('Cumulative balance by year', 16, moneyY);
    text('Estimate: crop value includes food eaten at home, not just cash sales.', 16, moneyY + 8, 184, 10);
    for (const [label, x] of [['Year', 18], ['Low estimate', 93], ['High estimate', 146]] as const) title(label, x, moneyY + 17, 10);
    for (const [i, row] of plan.months.filter(m => m.month % 12 === 0).entries()) {
      const y = moneyY + 23 + i * 6.1;
      text(`Year ${row.month / 12}`, 18, y, 42, 10);
      text(rand(row.balanceLow), 93, y, 45, 10);
      text(rand(row.balanceHigh), 146, y, 45, 10);
    }
    title('Design after the work is built', 215, 51);
    doc.addImage(shot(buildEnd, 'plan'), 'JPEG', 215, 56, 189, 189 * 500 / 960);
    title('Read before committing funds', 215, 166);
    let y = 175;
    if (last) y = text(`At year ${last.month / 12}: ${rand(last.balanceLow)} to ${rand(last.balanceHigh)}. These are model estimates, not promised income.`, 215, y, 187, 11) + 3;
    for (const prefix of ['Work starts', 'A day of work', 'Material prices', 'Left out:']) {
      const note = plan.assumptions.find(f => f.text.startsWith(prefix));
      if (note) y = text(note.text, 215, y, 187, 11) + 2.5;
    }
    foot(2);
  } finally {
    engine?.dispose(); host.remove();
  }
  doc.save(`${scene.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/-$/, '')}-A3-review.pdf`);
}
