const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

// Parse independently of the exporter, including embedded quotes and newlines.
function parseCsv(csv) {
  const rows = []; let row = [], value = '', quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (ch === '"') {
      if (quoted && csv[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (ch === ',' || ch === '\r' || ch === '\n')) {
      row.push(value); value = '';
      if (ch !== ',') {
        rows.push(row); row = [];
        if (ch === '\r' && csv[i + 1] === '\n') i++;
      }
    } else value += ch;
  }
  assert.equal(quoted, false, 'CSV must close quoted fields');
  if (value || row.length) rows.push([...row, value]);
  return rows;
}

module.exports = async function testRecordExport({ user, otherUser, client, deniedClient, tool, ok, db }) {
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw Error('Use isolated Firebase emulators. Never seed live financial records.');
  const { recordSummaryCsv } = require('./lib/functions/src/connector/record-summary-csv.js');
  const malicious = ['=1+1', ' +1', '\t-1', '\r@SUM(1)', '\uFEFF=1', 'a,"b"\r\nc'];
  const escaped = parseCsv(recordSummaryCsv(malicious.map(metric=>({section:'check',metric,unit:'records',value:1,currency:'',coverage:'comma, quote " and\nnewline'})), 'from', 'through'));
  assert.deepEqual(escaped.slice(1).map(row=>row[1]), malicious.map((text,index)=>index < 5 ? "'"+text : text));
  ok(escaped.slice(1).every(row=>row.length===8 && row[7]==='comma, quote " and\nnewline'), 'CSV quoting preserves commas, quotes and line breaks while neutralising spreadsheet formulas');

  const from = '2004-01-01T00:00:00+02:00', through = '2004-01-31T23:59:59+02:00';
  const period = { from, through }, prefix = 'record-export-' + randomUUID();
  const privateText = 'PRIVATE CUSTOMER AND NOTES ' + prefix;
  const refs = [];
  async function seed(collection, suffix, row) {
    const ref = db.collection(collection).doc(prefix + '-' + suffix); refs.push(ref);
    await ref.set({profile_id:user.id, customer:privateText, notes:privateText, ...row});
    return ref;
  }
  const records = csv => {
    const [head, ...rows] = parseCsv(csv);
    return rows.map(row=>Object.fromEntries(head.map((key,index)=>[key,row[index]])));
  };
  const find = (rows, section, metric, unit) => rows.find(row=>row.section===section && row.metric===metric && (!unit || row.unit===unit));
  try {
    const atStart = await seed('production_logs','kg-a',{logged_at:from,quantity:0.1,unit:'kg',kg:0.1});
    await seed('production_logs','kg-b',{logged_at:through,quantity:0.2,unit:'kg',kg:0.2});
    await seed('production_logs','bunches',{logged_at:'2004-01-10T12:00:00+02:00',quantity:3,unit:'bunches',kg:null});
    await seed('production_logs','outside',{logged_at:'2004-02-01T00:00:00+02:00',quantity:9,unit:'kg',kg:9});
    await seed('production_logs','other-owner',{profile_id:otherUser.id,logged_at:from,quantity:900,unit:'kg',kg:900});
    const sale = await seed('sales_logs','cash',{sold_at:from,amount:12.34,currency:'ZAR'});
    await seed('sales_logs','invoice',{sold_at:from,amount:800,currency:'USD',invoice_id:'private-invoice'});
    await seed('sales_logs','source-sale',{sold_at:from,amount:700,currency:'ZAR',invoice_source_sale:true});
    await seed('sales_logs','other-sale',{profile_id:otherUser.id,sold_at:from,amount:900,currency:'ZAR'});
    const expense = await seed('expense_logs','seed',{spent_at:from,amount:2.5,currency:'ZAR',category:'seed'});
    await seed('expense_logs','equipment',{spent_at:through,amount:3,currency:'ZAR',category:'equipment'});
    await seed('expense_logs','other-expense',{profile_id:otherUser.id,spent_at:from,amount:900,currency:'ZAR',category:'seed'});
    const before = await Promise.all(refs.map(async ref=>(await ref.get()).data()));

    const result = await tool(client,'export_record_summary',period);
    const rows = records(result.csv);
    ok(result.mimeType==='text/csv;charset=utf-8' && result.filename==='imbewu-record-summary.csv', 'summary CSV is a private returned artifact');
    ok(rows.every(row=>row.from_inclusive===from && row.through_inclusive===through), 'each exported row retains the inclusive timestamp period and offset');
    ok(find(rows,'harvest','quantity','kg').value==='0.3' && find(rows,'harvest','quantity','bunches').value==='3' && find(rows,'harvest','entries').value==='3', 'export retains distinct harvest units and exact decimal sums, includes period endpoints and excludes other owners');
    ok(find(rows,'sales','standalone_amount').value==='1234' && find(rows,'sales','standalone_amount').currency==='ZAR' && find(rows,'sales','standalone_amount').unit==='cents' && find(rows,'sales','excluded_invoice_entries').value==='2', 'export excludes invoice-linked and source-sale rows including foreign-currency invoices');
    ok(find(rows,'spending','total_amount').value==='550' && find(rows,'spending','seed').value==='250', 'export gives authorised spending totals and category aggregates only');
    ok(!JSON.stringify(result).includes(privateText) && !JSON.stringify(result).includes('private-invoice') && /unsynced.*excluded/i.test(result.coverage) && /not total income or profit/i.test(result.coverage), 'export exposes no customer/notes/invoice identifiers and states incomplete ledger coverage');
    const harvest = await tool(client,'get_harvest_summary',period);
    const sales = await tool(client,'get_sales_summary',period);
    const spending = await tool(client,'get_spending_summary',period);
    assert.deepEqual(harvest.totals.map(t=>[t.unit,String(t.quantity)]),rows.filter(r=>r.section==='harvest' && r.metric==='quantity').map(r=>[r.unit,r.value]));
    assert.equal(find(rows,'sales','standalone_amount').value,String(sales.standaloneCents));
    assert.equal(find(rows,'spending','total_amount').value,String(spending.totalCents));
    await tool(deniedClient,'export_record_summary',period,true);
    await tool(client,'export_record_summary',{from:through,through:from},true);
    await tool(client,'export_record_summary',{from:'not-a-date',through},true);
    const empty = records((await tool(client,'export_record_summary',{from:'2003-01-01T00:00:00Z',through:'2003-01-31T00:00:00Z'})).csv);
    ok(find(empty,'harvest','entries').value==='0' && find(empty,'sales','standalone_amount').value==='0' && find(empty,'spending','total_amount').value==='0' && !empty.some(row=>row.metric==='quantity'), 'an empty confirmed period exports explicit zero counts without inventing harvest units');
    assert.deepEqual(await Promise.all(refs.map(async ref=>(await ref.get()).data())),before);
    ok(true,'CSV consultation does not mutate any source records');

    await atStart.update({quantity:-1,kg:-1});
    await tool(client,'export_record_summary',period,true);
    await atStart.update({quantity:0.1,kg:0.1});
    await sale.update({currency:'USD'});
    await tool(client,'export_record_summary',period,true);
    await sale.update({currency:'ZAR'});
    await expense.update({amount:1.234});
    await tool(client,'export_record_summary',period,true);
  } finally {
    for (const ref of refs) await ref.delete();
  }
};
