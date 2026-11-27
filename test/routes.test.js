const test = require('node:test')
const assert = require('node:assert/strict')
const { createMockHost } = require('trek-plugin-sdk/testing')
const plugin = require('../server/index.js')
const manifest = require('../trek-plugin.json')
const { weatherWindow, countryCodeFromName } = plugin._testUtils

test('weatherWindow picks forecast inside the 16-day window', () => {
  assert.deepEqual(weatherWindow('2026-12-01', '2026-12-05', '2026-11-27'),
    { mode: 'forecast', start: '2026-12-01', end: '2026-12-05' })
  // Open-Meteo serves 16 days counting today, so the window ends at today + 15
  assert.equal(weatherWindow('2026-12-01', '2026-12-30', '2026-11-27').end, '2026-12-12')
  assert.equal(weatherWindow('2026-12-13', '2026-12-20', '2026-11-27').mode, 'lastYear')
})

test('weatherWindow uses recorded weather for a trip that already started', () => {
  assert.deepEqual(weatherWindow('2026-11-20', '2026-12-02', '2026-11-27'),
    { mode: 'archive', start: '2026-11-20', end: '2026-11-27' })
})

test('weatherWindow falls back to last year for far-off trips, capped at 31 days', () => {
  const w = weatherWindow('2027-03-01', '2027-03-05', '2026-11-27')
  assert.deepEqual(w, { mode: 'lastYear', start: '2027-03-01', end: '2027-03-05', queryStart: '2026-03-01', queryEnd: '2026-03-05' })
  assert.equal(weatherWindow('2027-03-01', '2027-06-01', '2026-11-27').end, '2027-03-31')
  assert.equal(weatherWindow('2027-03-01', null, '2026-11-27').end, '2027-03-16')
})

test('countryCodeFromName resolves IEC labels and common short forms', () => {
  assert.equal(countryCodeFromName('Japan'), 'JP')
  assert.equal(countryCodeFromName(' united states '), 'US')
  assert.equal(countryCodeFromName('USA'), 'US')
  assert.equal(countryCodeFromName('Côte d’Ivoire'), 'CI') // accents and punctuation are ignored
  assert.equal(countryCodeFromName('South Korea'), 'KR')
  assert.equal(countryCodeFromName('Atlantis'), null)
})

function driver(trips) {
  return createMockHost({ grants: manifest.permissions, actingUserId: 1, trips }).run(plugin)
}

test('trip list settings round-trip and are sanitized', async () => {
  const d = driver({ 7: { members: [1], data: { id: 7 } } })
  const saved = await d.route({ method: 'POST', path: '/settings/countries' }, { body: { tripId: 7, countries: ['jp', 'JP', 'xx1', 'dk'] } })
  assert.deepEqual(JSON.parse(saved.body), { countries: ['JP', 'DK'] })
  const read = await d.route({ method: 'GET', path: '/settings/countries' }, { query: { tripId: '7' } })
  assert.deepEqual(JSON.parse(read.body), { countries: ['JP', 'DK'] })
  const lug = await d.route({ method: 'POST', path: '/luggage/entries' }, { body: { tripId: 7, entries: [{ name: 'Ana', airline: 'SAS' }, { name: '', airline: 'x' }] } })
  assert.deepEqual(JSON.parse(lug.body), { entries: [{ name: 'Ana', airline: 'SAS' }] })
})

test('trip list settings refuse a trip the user is not a member of', async () => {
  const d = driver({ 8: { members: [2], data: { id: 8 } } })
  const res = await d.route({ method: 'POST', path: '/settings/countries' }, { body: { tripId: 8, countries: ['JP'] } })
  assert.ok(JSON.parse(res.body).error)
})

test('trip-context detects countries from airports and location strings without geocoding', async () => {
  const d = driver({
    9: {
      members: [1],
      data: { id: 9, title: 'Asia', start_date: '2027-01-01', end_date: '2027-01-10' },
      places: [],
      reservations: [
        { id: 1, type: 'flight', metadata: { arrival_airport: 'hnd' } },
        { id: 2, type: 'train', metadata: { legs: [{ to: { name: 'Busan, South Korea' } }] } },
        { id: 3, type: 'hotel', title: 'Hotel', location: '1 Main St, Bangkok, Thailand' },
      ],
    },
  })
  const res = JSON.parse((await d.route({ method: 'GET', path: '/trip-context' }, { query: { tripId: '9' } })).body)
  assert.deepEqual(res.detectedCountries.map((c) => [c.countryCode, c.source]), [['JP', 'flight'], ['KR', 'train'], ['TH', 'location']])
  assert.deepEqual(res.detectedCountries.map((c) => c.city), [null, 'Busan', 'Bangkok'])
})

test('trip-context leaves out the home country the return flight lands in', async () => {
  const d = driver({
    10: {
      members: [1],
      data: { id: 10 },
      places: [],
      reservations: [
        { id: 2, type: 'flight', reservation_time: '2027-01-10T09:00', metadata: { departure_airport: 'NRT', arrival_airport: 'CPH' } },
        { id: 1, type: 'flight', reservation_time: '2027-01-01T09:00', metadata: { departure_airport: 'CPH', arrival_airport: 'NRT' } },
      ],
    },
    11: {
      members: [1],
      data: { id: 11 },
      places: [],
      reservations: [{ id: 3, type: 'flight', metadata: { departure_airport: 'CPH', arrival_airport: 'AAL' } }],
    },
  })
  const trip = JSON.parse((await d.route({ method: 'GET', path: '/trip-context' }, { query: { tripId: '10' } })).body)
  assert.deepEqual(trip.detectedCountries.map((c) => c.countryCode), ['JP'])
  // domestic trip: home is the only country, so it is kept
  const domestic = JSON.parse((await d.route({ method: 'GET', path: '/trip-context' }, { query: { tripId: '11' } })).body)
  assert.deepEqual(domestic.detectedCountries.map((c) => c.countryCode), ['DK'])
})

test('GET /weather asks Open-Meteo for the trip dates, not today', async () => {
  const realFetch = global.fetch
  const urls = []
  global.fetch = async (url) => {
    urls.push(String(url))
    return new Response(JSON.stringify({ daily: { time: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_sum: [], weather_code: [] } }), { status: 200 })
  }
  const inDays = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
  try {
    const d = driver({})
    const res = JSON.parse((await d.route({ method: 'GET', path: '/weather' }, { query: { lat: '35.6', lon: '139.7', startDate: inDays(3), endDate: inDays(5) } })).body)
    assert.ok(!res.error, res.error)
    const q = new URL(urls[0]).searchParams
    assert.equal(q.get('start_date'), inDays(3))
    assert.equal(q.get('end_date'), inDays(5))
  } finally {
    global.fetch = realFetch
  }
})
