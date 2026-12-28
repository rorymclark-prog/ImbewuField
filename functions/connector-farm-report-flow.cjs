const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function farmReportFlow({ user, otherUser, client, deniedClient, tool, ok, db }) {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw Error('Use isolated Firebase emulators. Never seed live financial records.');
  const period = { from: '2008-01-31T23:30:00+02:00', through: '2008-02-01T00:30:00+02:00' };
  const start = period.from, end = period.through, midnight = '2008-02-01T00:15:00+02:00';
  const earlier = '2008-01-31T23:29:59+02:00';
  const later = '2008-02-01T00:30:01+02:00';
  const tag = `farm-report-${randomUUID()}`;
  const secret = 'PRIVATE FARMER DATA ' + tag;
  const refs = [];
  async function seed(collection, suffix, row) {
    const ref = db.collection(collection).doc(`${tag}-${suffix}`);
    refs.push(ref);
    await ref.set({ profile_id: user.id, site_name: secret, customer: secret, notes: secret, ...row });
    return ref;
  }
  const copy = options => tool(client, 'prepare_farm_records_report', { ...period, ...options });
  const ledgerData = csv => {
    // The report fixture's labels contain no quotes or breaks; reserve the
    // separate record-export test for adversarial CSV escaping with raw cells.
    const [columns, ...rows] = csv.trimEnd().split('\r\n').map(line => line.slice(1, -1).split('","'));
    assert.deepEqual(columns.slice(0, 6), ['Period group', 'Month', 'Ledger', 'Metric', 'Value', 'Unit']);
    assert.ok(rows.every(row => row.length === columns.length));
    return rows.map(row => Object.fromEntries(columns.map((key, index) => [key, row[index]])));
  };
  const value = (rows, when, metric, unit) => rows.find(row => row.Month === when && row.Metric === metric && (!unit || row.Unit === unit))?.Value;
  try {
    const harvestStart = await seed('production_logs', 'first-kg', { logged_at: start, quantity: 0.1, unit: 'kg', kg: 0.1 });
    await seed('production_logs', 'second-kg', { logged_at: midnight, quantity: 0.2, unit: 'kg', kg: 0.2 });
    await seed('production_logs', 'last-bunches', { logged_at: end, quantity: 3, unit: 'bunches', kg: null });
    await seed('production_logs', 'before', { logged_at: earlier, quantity: 777, unit: 'kg', kg: 777 });
    await seed('production_logs', 'after', { logged_at: later, quantity: 888, unit: 'kg', kg: 888 });
    await seed('production_logs', 'foreign-harvest', { profile_id: otherUser.id, logged_at: start, quantity: 999, unit: 'kg', kg: 999 });
    const sale = await seed('sales_logs', 'standalone', { sold_at: start, amount: 12.34, currency: 'ZAR' });
    await seed('sales_logs', 'linked-invoice', { sold_at: start, amount: 433.21, currency: 'USD', invoice_id: 'PRIVATE INVOICE ID' });
    await seed('sales_logs', 'invoice-source-entry', { sold_at: midnight, amount: 654.32, currency: 'ZAR', invoice_source_sale: true });
    await seed('sales_logs', 'last-sale', { sold_at: end, amount: 2, currency: 'ZAR' });
    await seed('sales_logs', 'foreign-sale', { profile_id: otherUser.id, sold_at: start, amount: 999, currency: 'ZAR' });
    const cost = await seed('expense_logs', 'seed', { spent_at: start, amount: 2.50, currency: 'ZAR', category: 'seed' });
    await seed('expense_logs', 'equipment', { spent_at: end, amount: 3, currency: 'ZAR', category: 'equipment' });
    await seed('expense_logs', 'bad-category', { spent_at: midnight, amount: 0.50, currency: 'ZAR', category: `<script>${secret}</script>` });
    await seed('expense_logs', 'foreign-expense', { profile_id: otherUser.id, spent_at: end, amount: 999, currency: 'ZAR', category: 'seed' });
    const originals = await Promise.all(refs.map(async ref => (await ref.get()).data()));

    assert.equal((await tool(client, 'get_shared_finance')).status, 'unavailable');
    await tool(deniedClient,'get_shared_finance',{},true);
    const html = await copy({ timeZone: 'Africa/Johannesburg' });
    ok(html.filename === 'imbewu-farm-records.html' && html.mimeType === 'text/html;charset=utf-8' && html.status === 'draft', 'report is a returned private HTML draft');
    if (process.env.CONNECTOR_PREVIEW_DIR) {
      require('node:fs').writeFileSync(require('node:path').join(process.env.CONNECTOR_PREVIEW_DIR,'farm.html'),html.html);
    }
    assert.match(html.html, /<h1>Farm records report<\/h1>/);
    assert.match(html.html, /@media print/);
    assert.match(html.html, /Selected period totals/);
    assert.match(html.html, /Recorded harvest/);
    assert.match(html.html, /Africa\/Johannesburg/);
    assert.match(html.html, /<time>2008-01-31T23:30:00\+02:00<\/time>/);
    assert.match(html.html, /<time>2008-02-01T00:30:00\+02:00<\/time>/);
    assert.match(html.html, /0[.,]3 kg/);
    assert.match(html.html, /3 bunches/);
    assert.match(html.html, /R\s14\.34/);
    assert.match(html.html, /R\s6\.00/);
    assert.match(html.html, /local invoice books, are excluded/);
    assert.doesNotMatch(html.html, /PRIVATE FARMER DATA|PRIVATE INVOICE ID|<script|433\.21|654\.32|999/);

    const csv = await copy({ format: 'csv', timeZone: 'Africa/Johannesburg' });
    ok(csv.filename === 'imbewu-farm-records.csv' && csv.mimeType === 'text/csv;charset=utf-8', 'CSV is the corresponding private report');
    const rows = ledgerData(csv.csv);
    assert.ok(rows.every(row => row['From inclusive'] === start && row['Through inclusive'] === end && row['Reporting time zone'] === 'Africa/Johannesburg'));
    assert.equal(value(rows, '', 'Harvest quantity', 'kg'), '0.3');
    assert.equal(value(rows, '', 'Harvest quantity', 'bunches'), '3');
    assert.equal(value(rows, '', 'Standalone sales amount', 'ZAR cents'), '1434');
    assert.equal(value(rows, '', 'Invoice-linked rows excluded', 'records'), '2');
    assert.equal(value(rows, '', 'Total recorded spending', 'ZAR cents'), '600');
    assert.deepEqual([...new Set(rows.map(row => row.Month).filter(Boolean))], ['2008-01', '2008-02'], 'Exports keep local months in chronological order across a UTC boundary');
    assert.equal(value(rows, '2008-01', 'Harvest quantity', 'kg'), '0.1');
    assert.equal(value(rows, '2008-02', 'Harvest quantity', 'kg'), '0.2');
    assert.equal(value(rows, '2008-02', 'Harvest quantity', 'bunches'), '3');
    assert.equal(value(rows, '2008-02', 'Category: equipment', 'ZAR cents'), '300');
    assert.equal(value(rows, '2008-02', 'Category: uncategorised', 'ZAR cents'), '50');
    assert.equal(value(rows, '2008-01', 'Invoice-linked rows excluded'), '1');
    assert.equal(value(rows, '2008-02', 'Invoice-linked rows excluded'), '1');
    assert.doesNotMatch(csv.csv, /PRIVATE FARMER DATA|PRIVATE INVOICE ID|43321|65432|999|net_cash_flow/);

    const harvest = await tool(client, 'get_harvest_summary', period);
    const sales = await tool(client, 'get_sales_summary', period);
    const spending = await tool(client, 'get_spending_summary', period);
    assert.deepEqual(harvest.totals.map(row => [row.unit, String(row.quantity)]), rows.filter(row => row.Month === '' && row.Metric === 'Harvest quantity').map(row => [row.Unit, row.Value]));
    assert.equal(value(rows, '', 'Standalone sales amount'), String(sales.standaloneCents));
    assert.equal(value(rows, '', 'Total recorded spending'), String(spending.totalCents));
    const utc = ledgerData((await copy({ format: 'csv' })).csv);
    assert.ok(utc.every(row => row.Month !== '2008-02'));
    assert.equal(value(utc, '2008-01', 'Harvest quantity', 'kg'), '0.3');
    assert.equal(value(utc, '2008-01', 'Harvest quantity', 'bunches'), '3');
    const empty = await copy({ from: '2006-01-01T00:00:00Z', through: '2006-01-31T00:00:00Z' });
    assert.match(empty.html, /No synced activity in the selected period/);
    assert.doesNotMatch(empty.html, /0 kg|0 bunches|R\s*0\.00/);
    const invoiceOnly = ledgerData((await copy({ format: 'csv', from: midnight, through: midnight })).csv);
    assert.equal(value(invoiceOnly, '', 'Standalone sales amount'), '', 'No standalone entries must not look like observed zero');
    assert.equal(value(invoiceOnly, '', 'Invoice-linked rows excluded'), '1');
    const noCosts = ledgerData((await copy({ format:'csv', from:earlier, through:earlier })).csv);
    assert.equal(value(noCosts, '', 'Total recorded spending'), '');
    assert.deepEqual(await Promise.all(refs.map(async ref => (await ref.get()).data())), originals);
    await tool(deniedClient, 'prepare_farm_records_report', period, true);
    await tool(client, 'prepare_farm_records_report', { from: end, through: start }, true);
    await tool(client, 'prepare_farm_records_report', { ...period, timeZone: 'invented/example' }, true);
    await harvestStart.update({ quantity: -1, kg: -1 });
    await tool(client, 'prepare_farm_records_report', period, true);
    await harvestStart.update({ quantity: 0.1, kg: 0.1 });
    await sale.update({ currency: 'USD' });
    await tool(client, 'prepare_farm_records_report', period, true);
    await sale.update({ currency: 'ZAR' });
    await cost.update({ amount: 1.234 });
    await tool(client, 'prepare_farm_records_report', period, true);
  } finally {
    for (const ref of refs) await ref.delete();
  }
};
