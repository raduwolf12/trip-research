const test = require('node:test')
const assert = require('node:assert/strict')
const { createMockHost } = require('trek-plugin-sdk/testing')
const plugin = require('../server/index.js')
const manifest = require('../trek-plugin.json')
const { COUNTRIES } = require('../server/countries.js')
const { DUTY_FREE } = require('../server/duty-free.js')
const { AIRLINE_BAGGAGE } = require('../server/airline-baggage.js')
const { EMERGENCY } = require('../server/emergency.js')
const { mergeEmergency } = plugin._testUtils

const isNumOrNull = (v) => v === null || typeof v === 'number'

test('countries are keyed by ISO2 code with a name', () => {
  for (const [code, name] of Object.entries(COUNTRIES)) {
    assert.match(code, /^[A-Z]{2}$/, code)
    assert.ok(typeof name === 'string' && name.length, code)
  }
})

test('duty-free and emergency entries use known country codes and string fields', () => {
  for (const [code, e] of Object.entries(DUTY_FREE)) {
    assert.ok(COUNTRIES[code], `duty-free ${code} not in countries.js`)
    for (const k of ['name', 'alcohol', 'tobacco', 'goods', 'cash']) assert.equal(typeof e[k], 'string', `${code}.${k}`)
  }
  for (const [code, e] of Object.entries(EMERGENCY)) {
    assert.ok(COUNTRIES[code], `emergency ${code} not in countries.js`)
    for (const k of ['name', 'police', 'fire', 'ambulance']) assert.equal(typeof e[k], 'string', `${code}.${k}`)
  }
})

test('airline entries match the documented shape and IATA/alias lookups are unambiguous', () => {
  const seenIata = new Map()
  const seenAlias = new Map()
  for (const [name, a] of Object.entries(AIRLINE_BAGGAGE)) {
    assert.ok(a.carryOnSize === null || typeof a.carryOnSize === 'string', `${name}.carryOnSize`)
    assert.ok(isNumOrNull(a.carryOnKg), `${name}.carryOnKg`)
    assert.equal(typeof a.checkedSize, 'string', `${name}.checkedSize`)
    assert.equal(typeof a.checkedKg, 'number', `${name}.checkedKg`)
    assert.equal(typeof a.checkedIncluded, 'boolean', `${name}.checkedIncluded`)
    for (const t of a.tiers || []) {
      assert.equal(typeof t.fare, 'string', `${name} tier fare`)
      assert.equal(typeof t.bags, 'number', `${name} tier bags`)
      assert.ok(isNumOrNull(t.kg), `${name} tier kg`)
      assert.equal(typeof t.fee, 'string', `${name} tier fee`)
    }
    for (const code of a.iata || []) {
      assert.match(code, /^[A-Z0-9]{2}$/, `${name} iata ${code}`)
      assert.ok(!seenIata.has(code), `IATA ${code} used by ${seenIata.get(code)} and ${name}`)
      seenIata.set(code, name)
    }
    for (const alias of a.aliases || []) {
      assert.ok(!AIRLINE_BAGGAGE[alias], `alias ${alias} is also an airline key`)
      assert.ok(!seenAlias.has(alias), `alias ${alias} used twice`)
      seenAlias.set(alias, name)
    }
  }
})

test('GET /reference-data serves the curated tables the client renders', async () => {
  const d = createMockHost({ grants: manifest.permissions, actingUserId: 1 }).run(plugin)
  const body = JSON.parse((await d.route({ method: 'GET', path: '/reference-data' })).body)
  assert.deepEqual(Object.keys(body), ['countries', 'dutyFree', 'airlines'])
  assert.equal(body.countries.JP, 'Japan')
  assert.equal(body.airlines.SAS.iata[0], 'SK')
})

test('mergeEmergency keeps curated numbers and takes only extras from the live dataset', () => {
  const curated = { name: 'Norway', police: '112', fire: '110', ambulance: '113' }
  const live = { name: 'Norway', police: '112', fire: '113', ambulance: '110', dispatch: '112', member112: true, notes: null }
  const m = mergeEmergency(curated, live)
  assert.deepEqual([m.fire, m.ambulance, m.dispatch, m.member112, m.source], ['110', '113', null, true, 'curated+live'])
  const liveOnly = mergeEmergency(null, { name: 'Peru', police: '105', fire: null, ambulance: '106', dispatch: '911', member112: false })
  assert.deepEqual([liveOnly.police, liveOnly.dispatch, liveOnly.source], ['105', '911', 'live'])
  assert.equal(mergeEmergency(null, null), null)
})
