const test = require('node:test')
const assert = require('node:assert/strict')
const { traveldocHtmlToLines, stripHtmlToText, extractFreeToImportSection, summarizeFreeToImport } = require('../server/index.js')._testUtils

test('stripHtmlToText removes tags and decodes entities', () => {
  assert.equal(stripHtmlToText('<p>Tea &amp; Coffee &mdash; 1&nbsp;kg</p>'), 'Tea & Coffee — 1 kg')
})

test('traveldocHtmlToLines keeps headings and list items as separate lines', () => {
  const html = '<h3>Prohibited</h3><ul><li>Firearms</li><li>Drugs</li></ul>'
  const lines = traveldocHtmlToLines(html)
  assert.deepEqual(lines, ['## Prohibited', '* Firearms', '* Drugs'])
})

test('extractFreeToImportSection returns null when the heading is missing', () => {
  assert.equal(extractFreeToImportSection('<h3>Prohibited</h3><p>No guns</p>'), null)
})

test('extractFreeToImportSection parses a flat (no-EU-context) country page', () => {
  const html = '<h3>Free to Import</h3><h4>Alcohol</h4><p>1L spirits</p><h3>Prohibited</h3><p>Weapons</p>'
  const result = extractFreeToImportSection(html)
  assert.deepEqual(result, { groups: [{ context: null, categories: [{ label: 'Alcohol', items: ['1L spirits'] }] }] })
})

test('extractFreeToImportSection parses an EU-style page with h4 context + h5 categories', () => {
  const html = '<h3>Free to Import</h3>' +
    '<h4>When travelling within EU</h4><h5>Alcohol</h5><p>No fixed limit</p>' +
    '<h4>When travelling from outside the EU</h4><h5>Alcohol</h5><p>1L spirits</p>' +
    '<h3>Prohibited</h3>'
  const result = extractFreeToImportSection(html)
  assert.equal(result.groups.length, 2)
  assert.equal(result.groups[0].context, 'When travelling within EU')
  assert.equal(result.groups[1].context, 'When travelling from outside the EU')
})

test('extractFreeToImportSection returns null when the section has no parseable categories', () => {
  const html = '<h3>Free to Import</h3><p>Just a paragraph with no headings</p><h3>Prohibited</h3>'
  assert.equal(extractFreeToImportSection(html), null)
})

test('extractFreeToImportSection handles h4 and h5 mixed as categories (Japan-style page)', () => {
  const html = '<h3>Free to Import</h3>' +
    '<h5>Alcohol (restricted to travellers 20 years and over)</h5><ul><li>3 bottles, at 760 mL per bottle.</li></ul>' +
    '<h5>Tobacco</h5><p><b>One</b> of the following:</p><ul><li>200 cigarettes;</li><li>50 cigars;</li></ul>' +
    '<h4 class="x">Currency</h4><ul><li>Over 1 million yen must be declared.</li></ul>' +
    '<h5>Other Goods</h5><ul><li>2 ounces of perfume.</li></ul><h3>Prohibited</h3>'
  const result = extractFreeToImportSection(html)
  assert.equal(result.groups.length, 1)
  assert.equal(result.groups[0].context, null)
  assert.deepEqual(result.groups[0].categories.map((c) => c.label), ['Alcohol (restricted to travellers 20 years and over)', 'Tobacco', 'Currency', 'Other Goods'])
  assert.deepEqual(result.groups[0].categories[1].items, ['200 cigarettes;', '50 cigars;'])
})

test('summarizeFreeToImport maps categories to the curated fields and prefers the visitors group', () => {
  const fti = { groups: [
    { context: 'US Citizens and Permanent Residents', categories: [{ label: 'Tobacco', items: ['800 cigarettes'] }] },
    { context: 'Non-Residents', categories: [
      { label: 'Tobacco', items: ['200 cigarettes; and 100 cigars.'] },
      { label: 'Alcohol (restricted to travellers 21 years and over)', items: ['1 litre of alcohol.'] },
      { label: 'Currency', items: ['Funds of US$10,000 or more must be declared.'] },
      { label: 'Other Goods', items: ['x'.repeat(120)] },
    ] },
  ] }
  const s = summarizeFreeToImport(fti)
  assert.equal(s.context, 'Non-Residents')
  assert.equal(s.tobacco, '200 cigarettes; and 100 cigars')
  assert.equal(s.alcohol, '1 litre of alcohol')
  assert.equal(s.cash, 'Funds of US$10,000 or more must be declared')
  assert.ok(s.goods.length <= 90 && s.goods.endsWith('…'))
  assert.equal(summarizeFreeToImport({ groups: [{ context: null, categories: [{ label: 'Plants', items: ['no'] }] }] }), null)
})

test('extractFreeToImportSection treats a heading with only an intro paragraph as a group (France-style page)', () => {
  const html = '<h3>Free to Import</h3>' +
    '<h4>When travelling within EU</h4><p>If entering from within the EU, ...</p>' +
    '<h5>Alcoholic</h5><ul><li>10 litres of spirits over 22%;</li></ul>' +
    '<h4>When travelling from outside the EU</h4><p>If entering the EU from outside, ...</p>' +
    '<h5>Tobacco</h5><p>One of the following:</p><ul><li>200 cigarettes; and</li><li>100 cigarillos; or</li></ul>' +
    '<h5>Alcohol</h5><ul><li>1 litre exceeding 22% alcohol volume; or</li></ul>' +
    '<h4>Other goods</h4><ul><li>Personal items worth up to €430.</li></ul><h3>Prohibited</h3>'
  const result = extractFreeToImportSection(html)
  assert.deepEqual(result.groups.map((g) => [g.context, g.categories.length]), [['When travelling within EU', 1], ['When travelling from outside the EU', 3]])
  const s = summarizeFreeToImport(result)
  assert.equal(s.context, 'When travelling from outside the EU')
  assert.equal(s.alcohol, '1 litre exceeding 22% alcohol volume')
  assert.equal(s.tobacco, '200 cigarettes; 100 cigarillos')
  assert.equal(s.goods, 'Personal items worth up to €430')
})

test('parseGdacsRss: resolves iso3 and every listed country, skips non-current items', () => {
  const { parseGdacsRss, hazardsForCountry } = require('../server/index.js')._testUtils
  const item = (body) => `<item>${body}</item>`
  const xml = '<rss><channel>' +
    item('<link>http://www.gdacs.org/report.aspx?eventtype=DR&amp;eventid=1</link><gdacs:iscurrent>true</gdacs:iscurrent>' +
      '<gdacs:fromdate>Thu, 26 Nov 2026 09:08:40 GMT</gdacs:fromdate><gdacs:eventtype>DR</gdacs:eventtype>' +
      '<gdacs:alertlevel>Orange</gdacs:alertlevel><gdacs:severity unit="" value="0">Medium impact</gdacs:severity>' +
      '<gdacs:eventname /><gdacs:iso3>SDN</gdacs:iso3><gdacs:country>Sudan, South Sudan</gdacs:country>') +
    item('<gdacs:iscurrent>false</gdacs:iscurrent><gdacs:eventtype>EQ</gdacs:eventtype><gdacs:iso3>SDN</gdacs:iso3>') +
    '</channel></rss>'
  const events = parseGdacsRss(xml)
  assert.equal(events.length, 1)
  assert.deepEqual(events[0].countries.sort(), ['SD', 'SS'])
  const [ss] = hazardsForCountry(events, 'SS')
  assert.equal(ss.typeLabel, 'Drought')
  assert.equal(ss.name, 'Sudan, South Sudan — Medium impact')
  assert.equal(ss.alertLevel, 'Orange')
  assert.equal(ss.date, '2026-11-26T09:08:40.000Z')
  assert.equal(ss.reportUrl, 'http://www.gdacs.org/report.aspx?eventtype=DR&eventid=1')
  assert.equal(ss.countries, undefined)
  assert.equal(hazardsForCountry(events, 'DK').length, 0)
})
