const { definePlugin } = require('trek-plugin-sdk')

function safeStringify(value) {
  const seen = new WeakSet()
  return JSON.stringify(value, (key, val) => {
    if (typeof val === 'function') return undefined
    if (typeof val === 'object' && val !== null) {
      if (seen.has(val)) return '[Circular]'; seen.add(val)
    }
    return val
  }, 2)
}
function safeJson(status, obj) {
  let body
  try { body = safeStringify(obj) } catch (e) { body = JSON.stringify({ error: e?.message }) }
  return { status, headers: { 'content-type': 'application/json' }, body }
}
async function tryAttempt(fn) {
  try { return await fn() } catch (e) { return { error: e?.message || String(e) } }
}
async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...options, signal: controller.signal })
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`Request timed out after ${timeoutMs}ms`)
    throw e
  } finally { clearTimeout(timer) }
}

// ── simple in-memory cache ────────────────────────────────────────────────────
// Per-process only: cleared on every restart/redeploy and not shared across
// instances if this service is ever scaled horizontally. Fine for a single
// instance fronting a handful of concurrent trip pages; revisit with a shared
// store (redis, ctx.meta, etc) if that changes.
const cache = new Map()
// Many keys come from user input (place titles, geocode queries), so cap the
// size; Map keeps insertion order, so the first key is the oldest write.
const CACHE_MAX_ENTRIES = 2000
function cacheSet(key, value) {
  cache.delete(key)
  cache.set(key, { at: Date.now(), value })
  if (cache.size > CACHE_MAX_ENTRIES) cache.delete(cache.keys().next().value)
}
// In-flight requests for the same key are coalesced so a burst of page loads
// (e.g. several travelers opening the same trip at once) triggers one upstream
// fetch instead of one per request.
const inFlight = new Map()
function cached(key, ttlMs, fn) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value)
  if (inFlight.has(key)) return inFlight.get(key)
  const promise = fn()
    .then((value) => { cacheSet(key, value); inFlight.delete(key); return value })
    .catch((err) => { inFlight.delete(key); throw err })
  inFlight.set(key, promise)
  return promise
}
// Same as `cached`, but on a refresh failure (rate limit, upstream outage)
// serves the last-known-good value instead of throwing, if one exists — for
// slow-changing reference datasets (visa rules, airline lists) it's much
// better to show slightly stale data than to break the whole feature because
// one refresh got a transient 429/5xx.
function cachedWithStaleFallback(key, ttlMs, fn) {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value)
  if (inFlight.has(key)) return inFlight.get(key)
  const promise = fn()
    .then((value) => { cacheSet(key, value); inFlight.delete(key); return value })
    .catch((err) => {
      inFlight.delete(key)
      if (hit) { console.warn(`[cachedWithStaleFallback] refresh failed for "${key}", serving stale data:`, err?.message || err); return hit.value }
      throw err
    })
  inFlight.set(key, promise)
  return promise
}
// Retries a fetch on 429/502/503/504, honoring Retry-After when present and
// otherwise backing off exponentially. Network-level failures (timeout, DNS,
// connection refused) are NOT retried here — each attempt already burns the
// full timeoutMs, so retrying those multiplies a slow/unreachable host into
// a request that reliably blows through any reverse-proxy gateway timeout.
// A prompt HTTP error response is cheap to retry; a hung connection isn't.
async function fetchWithRetry(url, options, timeoutMs, maxRetries = 2) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetchWithTimeout(url, options, timeoutMs)
    const retryableStatus = [429, 502, 503, 504].includes(res.status)
    if (retryableStatus && attempt < maxRetries) {
      const retryAfterSec = parseInt(res.headers.get('retry-after') || '', 10)
      const delay = Number.isFinite(retryAfterSec) ? retryAfterSec * 1000 : 1000 * Math.pow(2, attempt)
      await new Promise((r) => setTimeout(r, delay))
      continue
    }
    return res
  }
}

// visalist.io is Cloudflare-protected and blocks both server-side fetches
// and cross-origin iframe fetches from an opaque-origin sandbox.
// Using a passport-index CSV from raw.githubusercontent.com instead — no
// auth, no CORS issues. Live source is imorte/passport-index-data; the older
// ilyankou/passport-index-dataset (MIT, Jan 2025 data) is kept as a fallback reference.
//Visas up to 2025
const PASSPORT_INDEX_URL_LEGACY = 'https://raw.githubusercontent.com/ilyankou/passport-index-dataset/master/passport-index-tidy-iso2.csv'
//Visas from 2026 onwards
const PASSPORT_INDEX_URL = 'https://raw.githubusercontent.com/imorte/passport-index-data/refs/heads/main/passport-index-tidy-iso2.csv'


const PASSPORT_CACHE_TTL = 24 * 60 * 60 * 1000

async function getPassportData() {
  return cachedWithStaleFallback('passport-index-dataset', PASSPORT_CACHE_TTL, async () => {
    const res = await fetchWithRetry(PASSPORT_INDEX_URL, {
      headers: { 'Accept': 'text/plain' },
    }, 20000)
    if (!res.ok) throw new Error(`passport-index-dataset returned ${res.status}`)
    const text = await res.text()
    const lines = text.split('\n').filter(Boolean)
    // Build a lookup: { 'DK': { 'JP': '90', 'CN': '30', ... }, ... }
    const data = {}
    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(',')
      if (parts.length < 3) continue
      const passport = parts[0].trim().toUpperCase()
      const dest = parts[1].trim().toUpperCase()
      const req = parts.slice(2).join(',').trim()
      if (!data[passport]) data[passport] = {}
      data[passport][dest] = req
    }
    return data
  })
}

// ── Emergency telephone numbers — fills gaps in the client's curated list ──
// Unauthenticated GitHub Gist raw file, no CORS/WAF issues.
const EMERGENCY_NUMBERS_URL = 'https://gist.githubusercontent.com/immujahidkhan/58c2e7402ad1df43ac4e03d025d7fed5/raw/9cf238b0fd71e7184970678b0b82e0252336ddd0/List-Of-Emergency-Telephone-Numbers'

const EMERGENCY_CACHE_TTL = 24 * 60 * 60 * 1000

function joinNumbers(all) {
  if (!Array.isArray(all)) return null
  const vals = all.filter(Boolean)
  return vals.length ? vals.join(' / ') : null
}

async function getEmergencyData() {
  return cachedWithStaleFallback('emergency-numbers-gist', EMERGENCY_CACHE_TTL, async () => {
    const res = await fetchWithRetry(EMERGENCY_NUMBERS_URL, { headers: { Accept: 'application/json' } }, 20000)
    if (!res.ok) throw new Error(`Emergency numbers gist returned ${res.status}`)
    const list = await res.json()
    const byCountry = {}
    for (const entry of list) {
      const code = entry?.Country?.ISOCode?.toUpperCase()
      if (!code) continue
      byCountry[code] = {
        name: entry.Country.Name,
        police: joinNumbers(entry.Police?.All),
        fire: joinNumbers(entry.Fire?.All),
        ambulance: joinNumbers(entry.Ambulance?.All),
        dispatch: joinNumbers(entry.Dispatch?.All),
        member112: !!entry.Member_112,
        localOnly: !!entry.LocalOnly,
        notes: entry.Notes || null,
      }
    }
    return byCountry
  })
}

// Curated numbers win over the live dataset: checked against it on
// 2026-11-27, the live list swaps fire/ambulance for several countries (NO,
// TH, ID, VN, NP, PL) and still has Mexico's retired 066. The live data fills
// countries the curated list lacks and adds the 112 flag and its notes.
function mergeEmergency(curated, live) {
  if (!curated && !live) return null
  const source = curated && live ? 'curated+live' : curated ? 'curated' : 'live'
  return {
    name: curated?.name || live?.name || null,
    police: curated?.police || live?.police || null,
    fire: curated?.fire || live?.fire || null,
    ambulance: curated?.ambulance || live?.ambulance || null,
    // A single dispatch number only helps where we have no curated numbers.
    dispatch: curated ? null : live?.dispatch || null,
    member112: !!live?.member112,
    note: curated?.note || null,
    embassyHint: curated?.embassy_hint || null,
    liveNotes: live?.notes || null,
    source,
  }
}

function interpretRequirement(req) {
  if (!req) return { category: 'Unknown', label: 'Unknown', days: null }
  const r = req.toLowerCase().trim()
  if (r === 'visa required') return { category: 'Visa Required', label: 'Visa Required', days: null }
  if (r === 'visa on arrival') return { category: 'Visa on Arrival', label: 'Visa on Arrival', days: null }
  if (r === 'e-visa') return { category: 'E-Visa', label: 'E-Visa', days: null }
  if (r === 'eta') return { category: 'ETA', label: 'Electronic Travel Auth (ETA)', days: null }
  if (r === 'visa free') return { category: 'Visa Free', label: 'Visa Free', days: null }
  if (r === 'no admission') return { category: 'No Admission', label: 'No Admission', days: null }
  const days = parseInt(r)
  if (!isNaN(days)) return { category: 'Visa Free', label: `Visa Free`, days }
  return { category: 'Other', label: req, days: null }
}

// ── Henley Passport Index — second opinion on visa requirements ─────────────
// Unauthenticated, no CORS/WAF issues (unlike visalist.io). Keyed by the
// traveller's passport (same convention as PASSPORT_INDEX_URL above), one
// request per passport returns every destination bucketed by category.
const HENLEY_CATEGORY_LABELS = {
  visa_free_access: 'Visa Free',
  visa_online: 'E-Visa',
  visa_on_arrival: 'Visa on Arrival',
  visa_required: 'Visa Required',
  electronic_travel_authorisation: 'Electronic Travel Authorisation (ETA)',
}

async function getHenleyVisaData(passport) {
  const url = `https://api.henleypassportindex.com/api/v3/visa-single/${passport}`
  const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } }, 15000)
  if (!res.ok) throw new Error(`Henley Passport Index returned ${res.status}`)
  const json = await res.json()
  const byDest = {}
  for (const [key, label] of Object.entries(HENLEY_CATEGORY_LABELS)) {
    for (const entry of (json[key] || [])) {
      if (entry && entry.code) byDest[entry.code.toUpperCase()] = { category: label, name: entry.name }
    }
  }
  return { country: json.country || null, byDest }
}

// ── Nager.Date public holidays ────────────────────────────────────────────────
async function fetchHolidays(countryCode, year) {
  const url = `https://date.nager.at/api/v4/Holidays/${countryCode}/${year}`
  const res = await fetchWithTimeout(url, {
    headers: { 'Accept': 'application/json' },
  }, 10000)
  if (res.status === 404) return [] // country not supported — not an error
  if (!res.ok) throw new Error(`Nager.Date returned ${res.status}`)
  return await res.json()
}

// ── Open-Meteo weather forecast ───────────────────────────────────────────────
function addDays(isoDate, n) {
  const d = new Date(isoDate + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
function shiftYears(isoDate, n) {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(y + n, m - 1, d)).toISOString().slice(0, 10)
}

// Picks the Open-Meteo endpoint and date range for a trip:
// - 'archive': trip already started — recorded weather up to today
// - 'forecast': trip starts within the 16-day forecast window
// - 'lastYear': trip is further out — the same dates one year earlier from the
//   archive, as a 'typical weather' guide (capped at 31 days)
function weatherWindow(startDate, endDate, today) {
  // 16 forecast days counting today, so the last one is today + 15.
  const maxForecastDate = addDays(today, 15)
  const start = startDate || today
  if (start < today) {
    const end = endDate || today
    return { mode: 'archive', start, end: end < today ? end : today }
  }
  if (start <= maxForecastDate) {
    const end = endDate || maxForecastDate
    return { mode: 'forecast', start, end: end <= maxForecastDate ? end : maxForecastDate }
  }
  let end = endDate && endDate >= start ? endDate : addDays(start, 15)
  if (end > addDays(start, 30)) end = addDays(start, 30)
  return { mode: 'lastYear', start, end, queryStart: shiftYears(start, -1), queryEnd: shiftYears(end, -1) }
}

async function fetchWeather(lat, lon, win, timezone) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code',
    timezone: timezone || 'auto',
    wind_speed_unit: 'ms',
    start_date: win.queryStart || win.start,
    end_date: win.queryEnd || win.end,
  })
  const baseUrl = win.mode === 'forecast'
    ? 'https://api.open-meteo.com/v1/forecast'
    : 'https://archive-api.open-meteo.com/v1/archive'
  const res = await fetchWithTimeout(
    `${baseUrl}?${params.toString()}`,
    { headers: { 'Accept': 'application/json' } },
    10000
  )
  if (!res.ok) {
    // Open-Meteo errors are JSON like {"error":true,"reason":"..."}; show just the reason.
    const body = await res.text().catch(() => '')
    let reason = ''
    try { reason = JSON.parse(body).reason || '' } catch (_e) { reason = body.slice(0, 200) }
    throw new Error(`Weather service error (${res.status})${reason ? ': ' + reason : ''}`)
  }
  return await res.json()
}

// WMO weather code → human readable
function wmoDescription(code) {
  if (code === 0) return 'Clear sky'
  if (code <= 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code <= 49) return 'Fog'
  if (code <= 59) return 'Drizzle'
  if (code <= 69) return 'Rain'
  if (code <= 79) return 'Snow'
  if (code <= 82) return 'Rain showers'
  if (code <= 86) return 'Snow showers'
  if (code <= 99) return 'Thunderstorm'
  return 'Unknown'
}

// ── Nominatim throttling ──────────────────────────────────────────────────────
// Nominatim's usage policy caps unauthenticated callers at 1 request/second.
// Trip-context detection can fire several geocode/reverse-geocode calls back
// to back (one per leg/destination), so without serializing them a burst
// trips a 429 — this queue spaces every outbound Nominatim call at least
// NOMINATIM_MIN_INTERVAL_MS apart, and retries once on a 429 response.
const NOMINATIM_MIN_INTERVAL_MS = 1100
let nominatimQueue = Promise.resolve()
function throttleNominatim(fn) {
  const run = nominatimQueue.then(async () => {
    try { return await fn() }
    finally { await new Promise((r) => setTimeout(r, NOMINATIM_MIN_INTERVAL_MS)) }
  })
  nominatimQueue = run.catch(() => {})
  return run
}
async function fetchNominatim(url) {
  const attempt = () => fetchWithTimeout(
    url,
    { headers: { 'User-Agent': 'TREK-trip-research-plugin/1.2.2 (self-hosted, personal use)' } },
    10000
  )
  return throttleNominatim(async () => {
    let res = await attempt()
    if (res.status === 429) {
      const retryAfterSec = parseInt(res.headers.get('retry-after') || '', 10)
      await new Promise((r) => setTimeout(r, Number.isFinite(retryAfterSec) ? retryAfterSec * 1000 : 2000))
      res = await attempt()
    }
    return res
  })
}

// ── Nominatim geocode ─────────────────────────────────────────────────────────
// Cached here (not just at call sites) so every caller — trip-context's
// per-leg/per-place lookups included — shares one cache and skips both the
// network round-trip and the throttle delay on a repeat lookup within a
// single request or across requests.
async function geocodeCity(city, countryCode) {
  const key = `geo:${city.toLowerCase()}:${(countryCode || '').toLowerCase()}`
  return cached(key, 7 * 24 * 60 * 60 * 1000, async () => {
    const params = new URLSearchParams({ q: city, format: 'json', limit: '1' })
    if (countryCode) params.set('countrycodes', countryCode.toLowerCase())
    const res = await fetchNominatim(`https://nominatim.openstreetmap.org/search?${params.toString()}`)
    if (!res.ok) throw new Error(`Nominatim returned ${res.status}`)
    const results = await res.json()
    if (!results.length) return null
    return { lat: parseFloat(results[0].lat), lon: parseFloat(results[0].lon) }
  })
}

// ── Nominatim reverse geocode lat/lon → country code ─────────────────────────
// Rounded to ~1km precision for the cache key — country borders don't need
// more precision than that, and it lets nearby places within the same trip
// (or across trips) share a cache entry instead of each triggering a call.
async function reverseGeocodeCountry(lat, lon) {
  const key = `rgeo:${lat.toFixed(2)}:${lon.toFixed(2)}`
  return cached(key, 30 * 24 * 60 * 60 * 1000, async () => {
    const params = new URLSearchParams({ lat: String(lat), lon: String(lon), format: 'json', zoom: '3' })
    const res = await fetchNominatim(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`)
    if (!res.ok) return null
    const data = await res.json()
    return data?.address?.country_code?.toUpperCase() || null
  })
}

// ── IATA airport code → ISO2 country code ────────────────────────────────────
// Full list (~7,900 airports with IATA codes) from mwgg/Airports, fetched once
// and cached for a week. IATA_TO_COUNTRY below covers the major hubs, so those
// resolve instantly and still work if the download fails.
const AIRPORTS_URL = 'https://raw.githubusercontent.com/mwgg/Airports/master/airports.json'

async function getAirportCountries() {
  return cachedWithStaleFallback('airports-iata', 7 * 24 * 60 * 60 * 1000, async () => {
    const res = await fetchWithRetry(AIRPORTS_URL, { headers: { Accept: 'application/json' } }, 30000)
    if (!res.ok) throw new Error(`airports dataset returned ${res.status}`)
    const json = await res.json()
    const byIata = {}
    for (const a of Object.values(json)) {
      if (a && a.iata && a.country) byIata[String(a.iata).toUpperCase()] = { country: String(a.country).toUpperCase(), city: a.city || null }
    }
    return byIata
  })
}

// { country, city } for an IATA code. Hubs in IATA_TO_COUNTRY never wait for
// the download: they use the dataset only if it is already cached (for the
// city), so a cold start or a failed fetch still resolves them instantly.
async function airportInfo(iata) {
  const code = String(iata).trim().toUpperCase()
  const hubCountry = IATA_TO_COUNTRY[code]
  let fromDataset = cache.get('airports-iata')?.value?.[code] || null
  if (!hubCountry && !fromDataset) {
    try { fromDataset = (await getAirportCountries())[code] || null } catch (_e) {}
  }
  const country = hubCountry || fromDataset?.country || null
  return country ? { country, city: fromDataset?.city || null } : null
}

const IATA_TO_COUNTRY = {
  // Europe
  'CPH':'DK','AAL':'DK','BLL':'DK',
  'ARN':'SE','GOT':'SE','MMX':'SE',
  'OSL':'NO','BGO':'NO','TRD':'NO',
  'HEL':'FI','TMP':'FI',
  'OTP':'RO','CLJ':'RO',
  'LHR':'GB','LGW':'GB','STN':'GB','MAN':'GB','BHX':'GB','EDI':'GB',
  'CDG':'FR','ORY':'FR','LYS':'FR','NCE':'FR','MRS':'FR',
  'FRA':'DE','MUC':'DE','BER':'DE','DUS':'DE','HAM':'DE','STR':'DE',
  'AMS':'NL','EIN':'NL',
  'BRU':'BE','CRL':'BE',
  'MAD':'ES','BCN':'ES','AGP':'ES','PMI':'ES','ALC':'ES','VLC':'ES',
  'FCO':'IT','MXP':'IT','LIN':'IT','VCE':'IT','NAP':'IT','BLQ':'IT',
  'ZRH':'CH','GVA':'CH','BSL':'CH',
  'VIE':'AT','GRZ':'AT','INN':'AT',
  'PRG':'CZ','BRQ':'CZ',
  'WAW':'PL','KRK':'PL','WRO':'PL','GDN':'PL',
  'BUD':'HU','DEB':'HU',
  'ATH':'GR','SKG':'GR','HER':'GR','RHO':'GR','CFU':'GR',
  'IST':'TR','SAW':'TR','ADB':'TR','ESB':'TR','AYT':'TR',
  'SVO':'RU','DME':'RU','VKO':'RU','LED':'RU',
  'KBP':'UA','LWO':'UA','ODS':'UA',
  'TLL':'EE','RIX':'LV','VNO':'LT',
  'LIS':'PT','OPO':'PT','FAO':'PT',
  'DUB':'IE','ORK':'IE',
  'BEG':'RS','TGD':'ME','SKP':'MK','TIA':'AL','SOF':'BG',
  // Asia
  'PEK':'CN','PKX':'CN','PVG':'CN','SHA':'CN','CAN':'CN','SZX':'CN',
  'CTU':'CN','CKG':'CN','WUH':'CN','XIY':'CN','HGH':'CN','NKG':'CN',
  'HND':'JP','NRT':'JP','KIX':'JP','NGO':'JP','CTS':'JP','FUK':'JP',
  'ICN':'KR','GMP':'KR','PUS':'KR',
  'BKK':'TH','DMK':'TH','HKT':'TH','CNX':'TH','USM':'TH',
  'SGN':'VN','HAN':'VN','DAD':'VN','CXR':'VN',
  'SIN':'SG',
  'KUL':'MY','PEN':'MY','BKI':'MY',
  'CGK':'ID','DPS':'ID','SUB':'ID','UPG':'ID',
  'MNL':'PH','CEB':'PH',
  'DEL':'IN','BOM':'IN','MAA':'IN','BLR':'IN','CCU':'IN','HYD':'IN',
  'DAC':'BD','CGP':'BD',
  'KTM':'NP',
  'CMB':'LK',
  'DXB':'AE','AUH':'AE','SHJ':'AE',
  'DOH':'QA',
  'BAH':'BH',
  'MCT':'OM',
  'KWI':'KW',
  'AMM':'JO','AQJ':'JO',
  'BEY':'LB',
  'TLV':'IL',
  'THR':'IR','IKA':'IR',
  'GYD':'AZ','TBS':'GE','EVN':'AM',
  'ALA':'KZ','NQZ':'KZ',
  'TAS':'UZ','SKD':'UZ',
  'ULN':'MN',
  'RGN':'MM',
  'PNH':'KH','REP':'KH',
  'VTE':'LA',
  'TPE':'TW','KHH':'TW',
  'HKG':'HK',
  'MFM':'MO',
  // Americas
  'JFK':'US','EWR':'US','LGA':'US','BOS':'US','ORD':'US','MDW':'US',
  'ATL':'US','MIA':'US','FLL':'US','MCO':'US','TPA':'US',
  'LAX':'US','SFO':'US','SJC':'US','SEA':'US','PDX':'US',
  'DFW':'US','IAH':'US','HOU':'US','DEN':'US','PHX':'US',
  'DTW':'US','MSP':'US','CLT':'US','IAD':'US','BWI':'US','DCA':'US',
  'YYZ':'CA','YVR':'CA','YUL':'CA','YYC':'CA','YEG':'CA','YOW':'CA',
  'MEX':'MX','CUN':'MX','GDL':'MX','MTY':'MX',
  'GRU':'BR','GIG':'BR','BSB':'BR','SSA':'BR','FOR':'BR','REC':'BR',
  'EZE':'AR','AEP':'AR','COR':'AR',
  'SCL':'CL','PMC':'CL',
  'BOG':'CO','MDE':'CO','CTG':'CO',
  'LIM':'PE','CUZ':'PE',
  'UIO':'EC','GYE':'EC',
  'MVD':'UY',
  'ASU':'PY',
  'LPB':'BO',
  'PTY':'PA',
  'SJO':'CR',
  'GUA':'GT',
  'SAL':'SV',
  'TGU':'HN',
  'MGA':'NI',
  'HAV':'CU',
  'SDQ':'DO','PUJ':'DO',
  'SJU':'PR',
  // Africa
  'CAI':'EG','HRG':'EG','SSH':'EG','LXR':'EG',
  'CMN':'MA','RAK':'MA','AGA':'MA','FEZ':'MA',
  'TUN':'TN','MIR':'TN','DJE':'TN',
  'ALG':'DZ','ORN':'DZ',
  'TIP':'LY',
  'ADD':'ET','DIR':'DJ',
  'NBO':'KE','MBA':'KE',
  'DAR':'TZ','ZNZ':'TZ','JRO':'TZ',
  'EBB':'UG',
  'KGL':'RW',
  'LOS':'NG','ABV':'NG','KAN':'NG','PHC':'NG',
  'ACC':'GH',
  'ABJ':'CI',
  'DKR':'SN',
  'CMR':'CM',
  'JNB':'ZA','CPT':'ZA','DUR':'ZA',
  'LAD':'AO',
  'MPM':'MZ',
  'HRE':'ZW',
  'LUN':'ZM',
  'MRU':'MU',
  // Oceania
  'SYD':'AU','MEL':'AU','BNE':'AU','PER':'AU','ADL':'AU','CNS':'AU',
  'AKL':'NZ','CHC':'NZ','WLG':'NZ',
  'NAN':'FJ',
  'PPT':'PF',
}

// ── GDACS live disaster alerts ────────────────────────────────────────────────
// The RSS feed, not the JSON API: geteventlist/EVENTS4APP regularly takes 25 s+
// or hangs, which outlasts TREK's route deadline, while the static feed answers
// in ~2 s and carries the same current events.
const GDACS_URL = 'https://www.gdacs.org/xml/rss.xml'
const GDACS_TYPE_LABELS = { EQ: 'Earthquake', FL: 'Flood', TC: 'Tropical Cyclone', WF: 'Wildfire', DR: 'Drought', VO: 'Volcanic Activity', TS: 'Tsunami' }

function xmlTag(item, tag) {
  const m = item.match(new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + tag + '>'))
  if (!m) return ''
  return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim()
}

// Feed XML → events with the ISO2 codes they affect. gdacs:iso3 names only the
// main country (and is sometimes empty), so the comma-separated gdacs:country
// list is resolved too ("Sudan, South Sudan", "South Of Sumbawa, Indonesia").
function parseGdacsRss(xml) {
  const iso3To2 = {}
  for (const [iso2, iso3] of Object.entries(ISO2_TO_ISO3)) iso3To2[iso3] = iso2
  return (xml.match(/<item>[\s\S]*?<\/item>/g) || []).map((item) => {
    if (xmlTag(item, 'gdacs:iscurrent') === 'false') return null
    const countries = new Set()
    const main = iso3To2[xmlTag(item, 'gdacs:iso3').toUpperCase()]
    if (main) countries.add(main)
    const countryText = xmlTag(item, 'gdacs:country')
    for (const part of countryText.split(',')) {
      const cc = countryCodeFromName(part)
      if (cc) countries.add(cc)
    }
    const type = xmlTag(item, 'gdacs:eventtype')
    const severity = xmlTag(item, 'gdacs:severity')
    const from = new Date(xmlTag(item, 'gdacs:fromdate'))
    const place = xmlTag(item, 'gdacs:eventname') || countryText
    return {
      type,
      typeLabel: GDACS_TYPE_LABELS[type] || type,
      name: (place || 'Unnamed event') + (severity ? ' — ' + severity : ''),
      alertLevel: xmlTag(item, 'gdacs:alertlevel') || 'Green',
      date: isNaN(from) ? null : from.toISOString(),
      reportUrl: xmlTag(item, 'link') || null,
      countries: [...countries],
    }
  }).filter(Boolean)
}

async function fetchGdacsEvents() {
  const res = await fetchWithTimeout(GDACS_URL, { headers: { 'Accept': 'application/rss+xml, application/xml' } }, 15000)
  if (!res.ok) throw new Error(`GDACS returned ${res.status}`)
  return parseGdacsRss(await res.text())
}

function hazardsForCountry(events, countryCode) {
  return events
    .filter((e) => e.countries.includes(countryCode))
    .map(({ countries, ...e }) => e)
    .sort((x, y) => (x.date || '') < (y.date || '') ? 1 : -1)
}

// ── Wikivoyage etiquette/tipping (live, wikitext stripped to plain prose) ────
const WIKIVOYAGE_API = 'https://en.wikivoyage.org/w/api.php'

async function wikivoyageApi(params) {
  const qs = new URLSearchParams({ format: 'json', ...params })
  const res = await fetchWithTimeout(`${WIKIVOYAGE_API}?${qs.toString()}`, { headers: { 'Accept': 'application/json' } }, 15000)
  if (!res.ok) throw new Error(`Wikivoyage returned ${res.status}`)
  return await res.json()
}

async function findWikivoyageSections(title, headingNames) {
  const data = await wikivoyageApi({ action: 'parse', page: title, prop: 'sections' })
  if (data.error) return null
  const sections = data.parse?.sections || []
  const found = {}
  for (const name of headingNames) {
    const match = sections.find((s) => (s.line || '').toLowerCase() === name.toLowerCase())
    if (match) found[name] = match.index
  }
  return found
}

async function fetchWikivoyageSectionWikitext(title, index) {
  const data = await wikivoyageApi({ action: 'parse', page: title, prop: 'wikitext', section: index })
  if (data.error) return ''
  return data.parse?.wikitext?.['*'] || ''
}

// Removes {{...}} templates, tracking brace depth since they can nest
// (e.g. an infobox template containing another template as a parameter).
function stripTemplates(text) {
  let out = ''
  let depth = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '{' && text[i + 1] === '{') { depth++; i++; continue }
    if (text[i] === '}' && text[i + 1] === '}' && depth > 0) { depth--; i++; continue }
    if (depth === 0) out += text[i]
  }
  return out
}

function stripWikitext(wikitext) {
  if (!wikitext) return ''
  let text = wikitext
  text = text.replace(/<ref[^>]*\/>/gi, '')
  text = text.replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
  text = stripTemplates(text)
  text = text.replace(/\[\[(File|Image):[^\]]*\]\]/gi, '')
  text = text.replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, (_m, _pipe, display) => display)
  text = text.replace(/\[https?:\/\/[^\s\]]+\s+([^\]]*)\]/g, '$1')
  text = text.replace(/\[https?:\/\/[^\]]*\]/g, '')
  text = text.replace(/'''''/g, '').replace(/'''/g, '').replace(/''/g, '')
  text = text.replace(/<[^>]+>/g, '')
  text = text.replace(/^=+.*=+$/gm, '')
  text = text.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;/g, '\'').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–')
  return text
}

function wikitextToProse(wikitext, opts) {
  const { maxParagraphs = 2, maxBullets = 8, maxParaLen = 500 } = opts || {}
  const lines = stripWikitext(wikitext).split('\n').map((l) => l.trim())
  const bullets = []
  const paragraphs = []
  for (const line of lines) {
    if (!line) continue
    if (line.startsWith('*')) {
      const item = line.replace(/^\*+\s*/, '').trim()
      if (item && bullets.length < maxBullets) bullets.push(item)
      continue
    }
    if (paragraphs.length >= maxParagraphs) continue
    let text = line
    if (text.length > maxParaLen) {
      const cut = text.slice(0, maxParaLen)
      const lastStop = cut.lastIndexOf('. ')
      text = (lastStop > 200 ? cut.slice(0, lastStop + 1) : cut) + '…'
    }
    paragraphs.push(text)
  }
  return { paragraphs, bullets }
}

// "Get in" section wikitext includes its subsections (Transit without a visa,
// Residence Card, Customs, etc) — cut at the first "===" subheading so we only
// keep the visa-relevant intro prose.
function cutBeforeSubsection(wikitext) {
  const match = wikitext.match(/\n===/)
  return match ? wikitext.slice(0, match.index) : wikitext
}

async function getVisaNotes(title) {
  const indices = await findWikivoyageSections(title, ['Get in'])
  if (!indices || indices['Get in'] == null) return { available: false }
  const wikitext = await fetchWikivoyageSectionWikitext(title, indices['Get in'])
  const intro = cutBeforeSubsection(wikitext)
  const { paragraphs, bullets } = wikitextToProse(intro, { maxParagraphs: 3, maxBullets: 8 })
  if (!paragraphs.length && !bullets.length) return { available: false }
  return {
    available: true,
    paragraphs,
    bullets,
    sourceUrl: `https://en.wikivoyage.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}#Get_in`,
  }
}

async function getEtiquette(title) {
  const indices = await findWikivoyageSections(title, ['Respect', 'Tipping'])
  if (!indices || !indices.Respect) return { available: false }
  const respectWikitext = await fetchWikivoyageSectionWikitext(title, indices.Respect)
  const respect = wikitextToProse(respectWikitext, { maxParagraphs: 3, maxBullets: 10 })
  let tipping = null
  if (indices.Tipping) {
    const tippingWikitext = await fetchWikivoyageSectionWikitext(title, indices.Tipping)
    tipping = wikitextToProse(tippingWikitext, { maxParagraphs: 2, maxBullets: 4 })
  }
  return {
    available: true,
    respect,
    tipping,
    sourceUrl: `https://en.wikivoyage.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}#Respect`,
  }
}

// ── traveldoc.aero InfoPages — health & customs advisories, per destination ─
// Unauthenticated and CORS-friendly (unlike the checkpassenger endpoint the
// same provider exposes for airline partners — that one 400s without a
// partner API key/session, so we don't use it). Keyed by ICAO3/alpha-3, so
// alpha-2 country codes are converted via iso3.js first.
const { ISO2_TO_ISO3 } = require('./iso3.js')
const TRAVELDOC_BASE = 'https://infopages.traveldoc.aero'

async function fetchTraveldocSection(kind, iso3) {
  const url = `${TRAVELDOC_BASE}/${kind}/${iso3}/Plain?language=en`
  const res = await fetchWithTimeout(url, { headers: { Accept: 'text/html' } }, 15000)
  if (!res.ok) throw new Error(`traveldoc.aero returned ${res.status}`)
  const html = await res.text()
  // Unknown country codes render an "An unexpected error occurred." shell
  // page instead of a 404. Some valid pages (e.g. Spain's Customs page) skip
  // the <h1> title entirely, so that can't be used as the validity signal.
  if (/An unexpected error occurred/i.test(html)) return null
  return html
}

// Headings/list items carry the structure here (Required Vaccinations,
// Prohibited, etc), so keep line breaks instead of collapsing to prose.
function traveldocHtmlToLines(html) {
  let text = html
  text = text.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
  text = text.replace(/<li[^>]*>/gi, '\n* ')
  text = text.replace(/<h([1-4])[^>]*>/gi, '\n\n## ')
  text = text.replace(/<\/(h1|h2|h3|h4|p|div|ul|ol)>/gi, '\n')
  text = text.replace(/<br\s*\/?>/gi, '\n')
  text = text.replace(/<a[^>]*>([\s\S]*?)<\/a>/gi, '$1')
  text = text.replace(/<[^>]+>/g, '')
  text = text.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;/g, '\'').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–')
  return text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

function stripHtmlToText(html) {
  return html.replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;/g, '\'').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–')
    .replace(/\s+/g, ' ').trim()
}

// List items under a heading, or its paragraphs when there is no list.
function headingBodyItems(body) {
  const items = []
  const liRe = /<li[^>]*>([\s\S]*?)<\/li>/gi
  let m
  while ((m = liRe.exec(body))) { const t = stripHtmlToText(m[1]); if (t) items.push(t) }
  if (!items.length) {
    const pRe = /<p[^>]*>([\s\S]*?)<\/p>/gi
    while ((m = pRe.exec(body))) { const t = stripHtmlToText(m[1]); if (t) items.push(t) }
  }
  return items
}

// The Customs page has a "Free to Import" h3 section (the duty-free
// allowances). Pages mix h4 and h5 freely: most use them for categories
// (Alcohol, Tobacco, Currency, ...), and some (EU, US) add a group heading
// such as "When travelling from outside the EU" with categories beneath it.
// A heading with no list of its own (group headings carry at most an intro
// paragraph) that is followed by a lower-level heading starts a group; every
// other heading is a category in the current group.
function extractFreeToImportSection(html) {
  const start = html.match(/<h3[^>]*>\s*Free to Import\s*<\/h3>/i)
  if (!start) {
    console.warn('[traveldoc] "Free to Import" h3 not found — page markup may have changed')
    return null
  }
  const rest = html.slice(start.index + start[0].length)
  const end = rest.match(/<h3[^>]*>/i)
  const sectionHtml = end ? rest.slice(0, end.index) : rest

  const blocks = []
  const re = /<h([45])[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[45][^>]*>|$)/gi
  let m
  while ((m = re.exec(sectionHtml))) {
    const label = stripHtmlToText(m[2])
    if (label) blocks.push({ level: Number(m[1]), label, items: headingBodyItems(m[3]), hasList: /<li[\s>]/i.test(m[3]) })
  }

  const groups = []
  let current = null
  blocks.forEach((b, i) => {
    const next = blocks[i + 1]
    if (!b.hasList && next && next.level > b.level) {
      current = { context: b.label, categories: [] }
      groups.push(current)
      return
    }
    if (!current) { current = { context: null, categories: [] }; groups.push(current) }
    current.categories.push({ label: b.label, items: b.items })
  })
  const nonEmpty = groups.filter((g) => g.categories.length)
  if (!nonEmpty.length) console.warn('[traveldoc] Free to Import section found but no categories parsed — page markup may have changed')
  return nonEmpty.length ? { groups: nonEmpty } : null
}

// Short Alcohol / Tobacco / Goods / Cash lines from the parsed breakdown, in
// the same shape as the curated DUTY_FREE entries. Uses the group meant for
// visitors when the page splits by traveller type. Each value is the first
// two rules, capped at 90 characters; the full text stays in the breakdown.
function summarizeFreeToImport(freeToImport) {
  const groups = freeToImport?.groups || []
  const group = groups.find((g) => /non-resident|visitor|outside/i.test(g.context || '')) || groups[0]
  if (!group) return null
  const fields = { alcohol: /^alcohol/i, tobacco: /^tobacco/i, goods: /^other goods/i, cash: /^(currency|cash)/i }
  const summary = {}
  for (const [key, re] of Object.entries(fields)) {
    const cat = group.categories.find((c) => re.test(c.label))
    if (!cat || !cat.items.length) continue
    // List items end in joiners like "200 cigarettes; and" or "50 cigars; or".
    const parts = cat.items.map((t) => t.replace(/[\s;,.]*\b(or|and)?[\s;,.]*$/i, '').trim()).filter(Boolean)
    let text = parts.slice(0, 2).join('; ')
    if (text.length > 90) text = text.slice(0, 89).replace(/\s+\S*$/, '') + '…'
    summary[key] = text
  }
  return Object.keys(summary).length ? { ...summary, context: group.context } : null
}

async function getTraveldocAdvisory(kind, countryCode) {
  const iso3 = ISO2_TO_ISO3[countryCode]
  if (!iso3) return { available: false, message: `No ISO3 mapping for "${countryCode}"` }
  const html = await fetchTraveldocSection(kind, iso3)
  if (!html) return { available: false, message: `No ${kind.toLowerCase()} advisory found for "${countryCode}"` }
  const result = {
    available: true,
    lines: traveldocHtmlToLines(html),
    sourceUrl: `${TRAVELDOC_BASE}/${kind}/${iso3}?language=en`,
  }
  if (kind === 'Customs') {
    const freeToImport = extractFreeToImportSection(html)
    if (freeToImport) {
      result.freeToImport = freeToImport
      result.summary = summarizeFreeToImport(freeToImport)
    }
  }
  return result
}

// ── Electricity/plug override (manual IEC data — see data/electric-plugs.js) ─
const { ELECTRIC_PLUGS, PLUG_TYPE_LETTERS, PLUG_TYPES_LETTERS_PICS } = require('./electric-plugs.js')
// Curated reference data the client shows; served as one bundle by GET /reference-data.
const { COUNTRIES } = require('./countries.js')
const { DUTY_FREE } = require('./duty-free.js')
const { AIRLINE_BAGGAGE } = require('./airline-baggage.js')
const { EMERGENCY } = require('./emergency.js')

// ── Country name → ISO2, offline ─────────────────────────────────────────────
// Lets /trip-context resolve "…, Japan" style location strings without a
// throttled Nominatim call. Names come from countries.js and the IEC labels in
// electric-plugs.js, plus common short forms neither uses.
function normalizeCountryName(name) {
  return String(name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
}
const COUNTRY_NAME_TO_ISO2 = {}
for (const [code, entry] of Object.entries(ELECTRIC_PLUGS)) {
  if (entry.label) COUNTRY_NAME_TO_ISO2[normalizeCountryName(entry.label)] = code
}
for (const [code, name] of Object.entries(COUNTRIES)) {
  COUNTRY_NAME_TO_ISO2[normalizeCountryName(name)] = code
}
Object.assign(COUNTRY_NAME_TO_ISO2, {
  'usa': 'US', 'united states of america': 'US', 'us': 'US',
  'uk': 'GB', 'great britain': 'GB', 'england': 'GB', 'scotland': 'GB', 'wales': 'GB', 'northern ireland': 'GB',
  'south korea': 'KR', 'korea': 'KR', 'north korea': 'KP', 'taiwan': 'TW', 'iran': 'IR', 'laos': 'LA',
  'czechia': 'CZ', 'syria': 'SY', 'tanzania': 'TZ', 'moldova': 'MD', 'uae': 'AE', 'turkiye': 'TR',
  'north macedonia': 'MK', 'ivory coast': 'CI', 'the netherlands': 'NL', 'holland': 'NL',
  'vatican city': 'VA', 'russian federation': 'RU', 'viet nam': 'VN',
})
function countryCodeFromName(name) {
  return COUNTRY_NAME_TO_ISO2[normalizeCountryName(name)] || null
}

function overridePower(countryCode, fallbackPower) {
  const iec = ELECTRIC_PLUGS[countryCode]
  if (!iec) return fallbackPower
  const plugTypeCodes = (iec.plugs || []).filter((p) => PLUG_TYPE_LETTERS[p])
  const plugTypes = plugTypeCodes.map((p) => PLUG_TYPE_LETTERS[p])
  const plugTypePictures = plugTypes.map((letter) => {
    const pic = PLUG_TYPES_LETTERS_PICS[letter]
    return { letter, label: (pic && pic.label) || `Type ${letter}` }
  })
  const plugType = plugTypes.join(' / ')
  return {
    voltage: (iec.voltages || []).join('/') + 'V',
    frequency: (iec.frequencies || []).join('/') + ' Hz',
    plugType: plugType ? 'Type ' + plugType : (fallbackPower && fallbackPower.plugType) || '—',
    plugTypeCodes,
    plugTypes,
    plugTypePictures,
    note: (fallbackPower && fallbackPower.note) || '',
  }
}

// ── OpenFlights airlines dataset ─────────────────────────────────────────────
// Format: id,name,alias,iata,icao,callsign,country,active
// Fetched once and cached in memory — ~100KB, parses in <10ms.
const OPENFLIGHTS_URL = 'https://raw.githubusercontent.com/jpatokal/openflights/master/data/airlines.dat'

// IATA codes shown in the airline picker before the user types anything.
const POPULAR_AIRLINES = ['SK','W6','FR','U2','DY','LH','KL','AF','BA','EK','QR','TK','CA','NH','JL','SQ','QF','CX','UA','AA','DL']

async function getAirlinesList() {
  return cachedWithStaleFallback('openflights-airlines', 24 * 60 * 60 * 1000, async () => {
    const res = await fetchWithRetry(OPENFLIGHTS_URL, { headers: { 'Accept': 'text/plain' } }, 15000)
    if (!res.ok) throw new Error(`OpenFlights returned ${res.status}`)
    const text = await res.text()
    const airlines = []
    const seen = new Set()
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      const parts = line.split(',')
      if (parts.length < 8) continue
      const name     = parts[1].replace(/^"|"$/g, '').trim()
      const alias    = parts[2].replace(/^"|"$/g, '').trim()
      const iata     = parts[3].replace(/^"|"$/g, '').trim()
      const icao     = parts[4].replace(/^"|"$/g, '').trim()
      const callsign = parts[5].replace(/^"|"$/g, '').trim()
      const country  = parts[6].replace(/^"|"$/g, '').trim()
      const active   = parts[7].replace(/^"|"$/g, '').trim()
      if (active !== 'Y') continue
      if (!iata || iata === '\\N' || iata === '-') continue
      if (!name || name === '\\N') continue
      if (seen.has(iata)) continue
      seen.add(iata)
      // Searchable string includes alias + callsign so "SAS" finds "Scandinavian Airlines System"
      const searchable = [name, alias, callsign, iata, icao]
        .filter((s) => s && s !== '\\N' && s.length > 1)
        .join(' ').toLowerCase()
      airlines.push({
        name,
        alias: alias !== '\\N' ? alias : null,
        iata,
        callsign: callsign !== '\\N' ? callsign : null,
        country,
        searchable
      })
    }
    airlines.sort((a, b) => a.name.localeCompare(b.name))
    return airlines
  })
}

// ── per-trip list settings ───────────────────────────────────────────────────
// A GET/POST route pair for a JSON array stored in ctx.meta under metaKey.
// `field` names the property in the request body and the response; `clean`
// sanitizes the posted array before it is saved.
function tripListRoutes(path, metaKey, field, clean) {
  return [
    {
      method: 'GET',
      path,
      auth: true,
      async handler(req, ctx) {
        const tripId = Number(req.query.tripId)
        if (!tripId) return safeJson(200, { error: 'tripId required' })
        const result = await tryAttempt(async () => {
          const row = await ctx.meta.get('trip', tripId, metaKey)
          const value = row ? JSON.parse(typeof row === 'string' ? row : row.value) : []
          return { [field]: Array.isArray(value) ? value : [] }
        })
        return safeJson(200, result)
      },
    },
    {
      method: 'POST',
      path,
      auth: true,
      async handler(req, ctx) {
        const tripId = Number(req.body?.tripId)
        const list = Array.isArray(req.body?.[field]) ? req.body[field] : []
        if (!tripId) return safeJson(200, { error: 'tripId required' })
        const result = await tryAttempt(async () => {
          const value = clean(list)
          await ctx.meta.set('trip', tripId, metaKey, JSON.stringify(value))
          return { [field]: value }
        })
        return safeJson(200, result)
      },
    },
  ]
}
function cleanCountryCodes(list) {
  return [...new Set(list.map((c) => String(c).toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)))]
}

module.exports = definePlugin({
  async onLoad(ctx) {
    ctx.log.info('trip-research plugin loaded')
    // Best-effort cache warmup: fires once at process start so the first real
    // user request doesn't have to win a race against a cold cache + a
    // possibly rate-limited upstream. If this fails, requests fall back to
    // the normal on-demand fetch (with its own retry/stale-cache handling)
    // — this is purely an optimization, never awaited or required to succeed.
    getPassportData().catch((e) => ctx.log.warn(`passport data warmup failed: ${e?.message || e}`))
    getAirlinesList().catch((e) => ctx.log.warn(`airlines list warmup failed: ${e?.message || e}`))
    getAirportCountries().catch((e) => ctx.log.warn(`airports dataset warmup failed: ${e?.message || e}`))
    getEmergencyData().catch((e) => ctx.log.warn(`emergency numbers warmup failed: ${e?.message || e}`))
  },

  routes: [
    // ── trip-context: detect trip countries ──────────────────────────────────
    // Order: place coordinates (reverse-geocoded), flight arrival airport
    // (IATA → country, no geocoding), train leg destinations, then the
    // reservation location string.
    {
      method: 'GET',
      path: '/trip-context',
      auth: true,
      async handler(req, ctx) {
        const tripId = Number(req.query.tripId)
        if (!tripId) return safeJson(200, { error: 'tripId required' })
        const result = await tryAttempt(async () => {
          const trip = await ctx.trips.getById(tripId)
          const title = trip?.title || trip?.data?.title || ''
          const startDate = trip?.start_date || trip?.data?.start_date || null
          const endDate = trip?.end_date || trip?.data?.end_date || null
          const currency = trip?.currency || trip?.data?.currency || null

          const seen = new Set()
          const detectedCountries = []
          // Nominatim calls are throttled to ~1/sec (see throttleNominatim);
          // repeat lookups are cached and skip the throttle, but a trip with
          // many distinct uncached places/legs could still stall the request
          // past a reverse-proxy timeout. Cap live lookups per request so we
          // always return promptly — remaining countries just won't be
          // detected until a later request warms the cache for them.
          let liveGeoCallsLeft = 8

          // Place coordinates first (getPlaces works from TREK 3.3.0)
          try {
            const raw = await ctx.trips.getPlaces(tripId)
            const arr = Array.isArray(raw) ? raw : (raw?.data || raw?.places || [])
            // Places within ~10 km of one already checked are skipped so a city
            // full of saved places spends one lookup, not the whole budget.
            const checkedCells = new Set()
            for (const p of arr) {
              if (p.lat == null || p.lng == null) continue
              const cell = `${Number(p.lat).toFixed(1)}:${Number(p.lng).toFixed(1)}`
              if (checkedCells.has(cell)) continue
              checkedCells.add(cell)
              if (liveGeoCallsLeft <= 0) break
              liveGeoCallsLeft--
              const cc = await reverseGeocodeCountry(p.lat, p.lng)
              if (cc && !seen.has(cc)) {
                seen.add(cc)
                detectedCountries.push({ countryCode: cc, name: p.name, source: 'place' })
              }
            }
          } catch (_e) {}
          // Also extract from reservations for transit countries not in places
          const reservations = await ctx.trips.getReservations(tripId)
          const parseMeta = (r) => {
            if (!r.metadata) return null
            try { return typeof r.metadata === 'string' ? JSON.parse(r.metadata) : r.metadata } catch (_e) { return null }
          }

          // Home = departure country of the earliest flight. The return flight
          // lands there, but it is not a destination, so flights into it are
          // skipped. Sorted by reservation_time when present, else TREK's order.
          const flights = (reservations || [])
            .map((r) => ({ r, meta: parseMeta(r) }))
            .filter((x) => x.meta?.departure_airport)
            .sort((a, b) => String(a.r.reservation_time || '').localeCompare(String(b.r.reservation_time || '')))
          const homeCountry = flights.length ? (await airportInfo(flights[0].meta.departure_airport))?.country || null : null

          for (const r of (reservations || [])) {
            const meta = parseMeta(r)

            // Strategy 1: flight arrival airport IATA → country
            if (meta?.arrival_airport) {
              const info = await airportInfo(meta.arrival_airport)
              const cc = info?.country
              if (cc && cc !== homeCountry && !seen.has(cc)) {
                seen.add(cc); detectedCountries.push({ countryCode: cc, name: meta.arrival_airport, city: info.city, source: 'flight' })
              }
            }

            // Strategy 2: train/transit legs — extract destination city names
            if (meta?.legs && Array.isArray(meta.legs)) {
              for (const leg of meta.legs) {
                const dest = typeof leg.to === 'object' && leg.to ? leg.to.name : leg.to
                const localCc = typeof dest === 'string' ? countryCodeFromName(dest.split(',').pop()) : null
                if (localCc) {
                  if (!seen.has(localCc)) { seen.add(localCc); detectedCountries.push({ countryCode: localCc, name: dest, city: dest.split(',')[0].trim(), source: 'train' }) }
                } else if (dest && typeof dest === 'string' && dest.length > 2 && liveGeoCallsLeft > 0) {
                  liveGeoCallsLeft--
                  try {
                    const geo = await geocodeCity(dest, '')
                    if (geo) {
                      const cc = await reverseGeocodeCountry(geo.lat, geo.lon)
                      if (cc && !seen.has(cc)) {
                        seen.add(cc); detectedCountries.push({ countryCode: cc, name: dest, city: dest.split(',')[0].trim(), source: 'train' })
                      }
                    }
                  } catch (_e) {}
                }
              }
            }

            // Strategy 3: location string
            // The location string usually ends with ", Country": resolve that
            // offline first, and only geocode when the name isn't recognised.
            if (r.location && typeof r.location === 'string' && r.location.length > 5) {
              const parts = r.location.split(',').map((p) => p.trim()).filter(Boolean)
              const countryPart = parts[parts.length - 1]
              let cc = countryCodeFromName(countryPart)
              if (!cc && liveGeoCallsLeft > 0) {
                liveGeoCallsLeft--
                try {
                  const geo = await geocodeCity(countryPart, '')
                  if (geo) cc = await reverseGeocodeCountry(geo.lat, geo.lon)
                } catch (_e) {}
              }
              if (cc && !seen.has(cc)) {
                // "street, City, Country" → City
                const city = parts.length >= 2 ? parts[parts.length - 2] : null
                seen.add(cc); detectedCountries.push({ countryCode: cc, name: r.title || countryPart, city, source: 'location' })
              }
            }
          }
          // A domestic trip only touches the home country: keep it then.
          if (!detectedCountries.length && homeCountry) detectedCountries.push({ countryCode: homeCountry, name: null, city: null, source: 'flight' })


          return { title, startDate, endDate, currency, detectedCountries }
        })
        return safeJson(200, result)
      },
    },
    // ── visa: passport index dataset via raw.githubusercontent.com ────────────
    {
      method: 'GET',
      path: '/visa',
      auth: true,
      async handler(req, ctx) {
        const passport = (req.query.passport || '').trim().toUpperCase()
        const dest = (req.query.dest || '').trim().toUpperCase()
        const title = (req.query.title || '').trim()
        if (!passport) return safeJson(200, { error: 'passport (ISO2 code) required' })
        const result = await tryAttempt(async () => {
          const data = await getPassportData()
          const requirements = data[passport]
          if (!requirements) return { error: `Passport code "${passport}" not found. Use ISO2 codes (e.g. DK, JP, US).` }

          // Second opinion, same passport — Henley categorizes destinations
          // slightly differently (e.g. it splits out ETA from e-visa) and is
          // updated independently of the passport-index-dataset, so the two
          // occasionally disagree on borderline cases.
          // Both lookups are best-effort and run in parallel; a failure leaves the field null.
          const henleyPromise = cachedWithStaleFallback(`henley:${passport}`, 24 * 60 * 60 * 1000, () => getHenleyVisaData(passport)).catch(() => null)
          const wikivoyagePromise = dest && title
            ? cachedWithStaleFallback(`visa-notes:${title}`, 24 * 60 * 60 * 1000, () => getVisaNotes(title)).catch(() => null)
            : Promise.resolve(null)
          const [henleyData, wikivoyage] = await Promise.all([henleyPromise, wikivoyagePromise])

          if (dest) {
            const req = requirements[dest]
            if (!req) return { error: `No data for destination "${dest}"` }
            const henley = henleyData ? (henleyData.byDest[dest] || { category: 'Unknown', name: null }) : null
            return { passport, dest, ...interpretRequirement(req), wikivoyage, henley }
          }
          // Return all destinations
          return {
            passport,
            total: Object.keys(requirements).length,
            visas: Object.entries(requirements).map(([d, r]) => ({
              dest: d,
              ...interpretRequirement(r),
              henley: henleyData ? (henleyData.byDest[d] || { category: 'Unknown', name: null }) : null,
            })),
          }
        })
        return safeJson(200, result)
      },
    },

    // ── holidays: public holidays for a country + year range ─────────────────
    {
      method: 'GET',
      path: '/holidays',
      auth: true,
      async handler(req, ctx) {
        const countryCode = (req.query.countryCode || '').toUpperCase()
        const startDate = req.query.startDate // YYYY-MM-DD
        const endDate = req.query.endDate
        if (!countryCode) return safeJson(200, { error: 'countryCode required' })

        const result = await tryAttempt(async () => {
          const years = new Set()
          if (startDate) years.add(parseInt(startDate.slice(0, 4)))
          if (endDate) years.add(parseInt(endDate.slice(0, 4)))
          if (!years.size) years.add(new Date().getFullYear())

          const all = []
          for (const year of years) {
            const holidays = await cached(
              `holidays:${countryCode}:${year}`,
              24 * 60 * 60 * 1000,
              () => fetchHolidays(countryCode, year)
            )
            all.push(...holidays)
          }

          // Filter to trip date range if provided
          const filtered = (startDate || endDate)
            ? all.filter((h) => {
                if (startDate && h.date < startDate) return false
                if (endDate && h.date > endDate) return false
                return true
              })
            : all

          return {
            countryCode,
            total: filtered.length,
            holidays: filtered.map((h) => ({
              date: h.date,
              name: h.name,
              localName: h.localName,
              national: h.nationalHoliday,
              types: h.holidayTypes,
            })),
          }
        })
        return safeJson(200, result)
      },
    },

    // ── weather: forecast for a destination city or lat/lon ──────────────────
    {
      method: 'GET',
      path: '/weather',
      auth: true,
      async handler(req, ctx) {
        const city = (req.query.city || '').trim()
        const countryCode = (req.query.countryCode || '').toUpperCase()
        const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
        const startDate = isDate(req.query.startDate) ? req.query.startDate : null
        const endDate = isDate(req.query.endDate) ? req.query.endDate : null
        const latParam = req.query.lat ? parseFloat(req.query.lat) : null
        const lonParam = req.query.lon ? parseFloat(req.query.lon) : null
        if (!city && (latParam == null || lonParam == null)) return safeJson(200, { error: 'city or lat/lon required' })

        const result = await tryAttempt(async () => {
          let geo = null
          if (latParam != null && lonParam != null) {
            geo = { lat: latParam, lon: lonParam }
          } else {
            geo = await geocodeCity(city, countryCode || 'world')
          }
          if (!geo) return { error: `Could not geocode "${city}"` }

          const win = weatherWindow(startDate, endDate, new Date().toISOString().slice(0, 10))
          const weather = await fetchWeather(geo.lat, geo.lon, win, 'auto')
          const daily = weather.daily
          const days = (daily.time || []).map((date, i) => ({
            // lastYear data is relabelled onto the trip dates it stands in for
            date: win.mode === 'lastYear' ? addDays(win.start, i) : date,
            maxTemp: daily.temperature_2m_max?.[i] ?? null,
            minTemp: daily.temperature_2m_min?.[i] ?? null,
            precipitation: daily.precipitation_sum?.[i] ?? null,
            description: wmoDescription(daily.weather_code?.[i] ?? 0),
            code: daily.weather_code?.[i] ?? 0,
          }))

          return {
            city, lat: geo.lat, lon: geo.lon, days, mode: win.mode,
            note: win.mode === 'lastYear'
              ? `Your trip is more than 16 days away, so there is no forecast yet. Showing what the weather was on the same dates last year (${win.queryStart.slice(0, 4)}) as a guide.`
              : win.mode === 'archive' ? 'Showing recorded weather for these dates.' : null,
          }
        })
        return safeJson(200, result)
      },
    },

    // ── trip dates helper ─────────────────────────────────────────────────────
    {
      method: 'GET',
      path: '/trip-info',
      auth: true,
      async handler(req, ctx) {
        const tripId = Number(req.query.tripId)
        if (!tripId) return safeJson(200, { error: 'tripId required' })
        const result = await tryAttempt(async () => {
          const trip = await ctx.trips.getById(tripId)
          return {
            title: trip?.title || trip?.data?.title,
            startDate: trip?.start_date || trip?.data?.start_date || null,
            endDate: trip?.end_date || trip?.data?.end_date || null,
            currency: trip?.currency || trip?.data?.currency || null,
          }
        })
        return safeJson(200, result)
      },
    },

    // ── per-trip lists stored in ctx.meta (see tripListRoutes) ───────────────
    // duty-free and briefing: the countries each tab shows, so a multi-country
    // trip only adds each country once.
    ...tripListRoutes('/duty-free/countries', 'duty_free_countries', 'countries', cleanCountryCodes),
    ...tripListRoutes('/briefing/countries', 'briefing_countries', 'countries', cleanCountryCodes),
    // Overrides for what /trip-context and /luggage/auto-airlines auto-detect
    // (they can mis-tag a layover or miss a leg). An empty override means
    // "use the auto-detected value" — documented client-side.
    ...tripListRoutes('/settings/countries', 'countries_override', 'countries', cleanCountryCodes),
    ...tripListRoutes('/settings/airlines', 'airlines_override', 'airlines', (list) =>
      [...new Set(list.map((a) => String(a).slice(0, 80).trim()).filter(Boolean))].slice(0, 30)),
    // Luggage tab: one { name, airline } entry per traveler.
    ...tripListRoutes('/luggage/entries', 'luggage_entries', 'entries', (list) => list
      .map((e) => ({ name: String(e?.name || '').slice(0, 60).trim(), airline: String(e?.airline || '').slice(0, 60).trim() }))
      .filter((e) => e.name && e.airline)
      .slice(0, 50)),

    // ── settings: manual override for auto-detected trip dates ───────────────
    // Auto-detection (see /trip-context) only looks at reservation metadata,
    // which misses trips whose true start/end isn't reflected in any single
    // reservation (e.g. a hotel-only leg). This lets the client's config
    // panel pin exact dates instead. Empty/absent override falls back to
    // whatever the client passes as the auto-detected value.
    {
      method: 'GET',
      path: '/settings/trip-dates',
      auth: true,
      async handler(req, ctx) {
        const tripId = Number(req.query.tripId)
        if (!tripId) return safeJson(200, { error: 'tripId required' })
        const result = await tryAttempt(async () => {
          const row = await ctx.meta.get('trip', tripId, 'trip_dates_override')
          const val = row ? JSON.parse(typeof row === 'string' ? row : row.value) : null
          return { startDate: val?.startDate || null, endDate: val?.endDate || null }
        })
        return safeJson(200, result)
      },
    },
    {
      method: 'POST',
      path: '/settings/trip-dates',
      auth: true,
      async handler(req, ctx) {
        const tripId = Number(req.body?.tripId)
        if (!tripId) return safeJson(200, { error: 'tripId required' })
        const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
        const startDate = isDate(req.body?.startDate) ? req.body.startDate : null
        const endDate = isDate(req.body?.endDate) ? req.body.endDate : null
        const result = await tryAttempt(async () => {
          await ctx.meta.set('trip', tripId, 'trip_dates_override', JSON.stringify({ startDate, endDate }))
          return { startDate, endDate }
        })
        return safeJson(200, result)
      },
    },

    // ── auto-detect airlines from flight reservations (3.3.0) ────────────────
    // Returns unique airline names from the trip's flight reservations,
    // ready to populate the luggage tab without manual entry.
    {
      method: 'GET',
      path: '/luggage/auto-airlines',
      auth: true,
      async handler(req, ctx) {
        const tripId = Number(req.query.tripId)
        if (!tripId) return safeJson(200, { error: 'tripId required' })
        const result = await tryAttempt(async () => {
          const reservations = await ctx.trips.getReservations(tripId)
          const rawNames = []
          const seen = new Set()
          for (const r of (reservations || [])) {
            if (r.type !== 'flight' || !r.metadata) continue
            let meta = null
            try { meta = typeof r.metadata === 'string' ? JSON.parse(r.metadata) : r.metadata } catch (_e) {}
            if (meta?.airline) {
              const name = String(meta.airline).trim()
              if (name && !seen.has(name.toLowerCase())) {
                seen.add(name.toLowerCase())
                rawNames.push(name)
              }
            }
          }

          // Enrich: match each raw name against the OpenFlights dataset so
          // "SAS" → "Scandinavian Airlines System" (SK) and we return both
          // the canonical name AND the raw name so the client can match either
          let enriched = rawNames.map((raw) => ({ raw, canonical: raw, iata: null }))
          try {
            const allAirlines = await getAirlinesList()
            enriched = rawNames.map((raw) => {
              const q = raw.toLowerCase()
              const match = allAirlines.find((a) =>
                a.iata.toLowerCase() === q ||
                a.name.toLowerCase() === q ||
                (a.callsign && a.callsign.toLowerCase() === q) ||
                (a.alias && a.alias.toLowerCase().includes(q)) ||
                a.searchable.includes(q)
              )
              return match
                ? { raw, canonical: match.name, iata: match.iata }
                : { raw, canonical: raw, iata: null }
            })
          } catch (_e) {}

          return { airlines: enriched }
        })
        return safeJson(200, result)
      },
    },

    // ── airlines search: OpenFlights dataset (~1000 active carriers) ──────────
    // Parsed and cached server-side. Client sends a query string, returns
    // matching airlines with IATA code so the luggage tab has a real searchable
    // airline list instead of a 20-entry hardcoded dropdown.
    {
      method: 'GET',
      path: '/airlines/search',
      auth: true,
      async handler(req, ctx) {
        const query = (req.query.q || '').trim().toLowerCase()
        const detectedParam = (req.query.detected || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
        const result = await tryAttempt(async () => {
          const airlines = await getAirlinesList()

          let matches
          if (query) {
            // Use the pre-built searchable string so "SAS" finds "Scandinavian Airlines System"
            matches = airlines.filter((a) => a.searchable.includes(query)).slice(0, 50)
          } else if (detectedParam.length) {
            // No query — show detected trip airlines first, then popular carriers
            const detected = airlines.filter((a) =>
              detectedParam.some((d) => a.name.toLowerCase().includes(d) || a.iata.toLowerCase() === d || (a.callsign||'').toLowerCase() === d)
            )
            const popular = POPULAR_AIRLINES.map((code) => airlines.find((a) => a.iata === code)).filter(Boolean)
            const seenIata = new Set([...detected.map((a) => a.iata), ...popular.map((a) => a.iata)])
            matches = [...detected, ...popular, ...airlines.filter((a) => !seenIata.has(a.iata)).slice(0, 20)]
          } else {
            // Empty — show popular carriers
            matches = POPULAR_AIRLINES.map((code) => airlines.find((a) => a.iata === code)).filter(Boolean)
          }
          return { airlines: matches.slice(0, 50) }
        })
        return safeJson(200, result)
      },
    },
    // ── static destination briefing: no AI, no API — pure curated data ────────
    {
      method: 'GET',
      path: '/briefing',
      auth: true,
      async handler(req, ctx) {
        const countryCode = (req.query.country || '').toUpperCase()
        const section = (req.query.section || 'all')
        if (!countryCode) return safeJson(200, { error: 'country required' })

        const { DESTINATION_DATA } = require('./destinations.js')
        const dest = DESTINATION_DATA[countryCode] || null
        const curatedAvailable = !!dest

        // Connectivity's power/plug info can come from data/electric-plugs.js
        // even when there's no curated destinations.js entry at all — never
        // mutate dest in place, it's the shared, cached DESTINATION_DATA singleton.
        const connectivity = {
          ...(dest?.connectivity || {}),
          power: overridePower(countryCode, dest?.connectivity?.power),
        }

        if (section === 'all') {
          return safeJson(200, {
            available: true,
            curatedAvailable,
            country: countryCode,
            name: dest?.name || null,
            availableCountries: Object.keys(DESTINATION_DATA),
            ...(dest || {}),
            connectivity,
          })
        }
        if (section === 'connectivity') {
          return safeJson(200, { available: true, curatedAvailable, country: countryCode, name: dest?.name || null, section, data: connectivity })
        }
        if (!dest || !dest[section]) {
          return safeJson(200, { available: false, curatedAvailable, country: countryCode, section, message: `No curated '${section}' data for ${countryCode} yet.` })
        }
        return safeJson(200, { available: true, curatedAvailable, country: countryCode, name: dest.name, section, data: dest[section] })
      },
    },

    // ── hazards: live current disaster alerts from GDACS, per country ────────
    {
      method: 'GET',
      path: '/hazards',
      auth: true,
      async handler(req, ctx) {
        const countryCode = (req.query.country || '').toUpperCase()
        if (!countryCode) return safeJson(200, { error: 'country required' })
        const result = await tryAttempt(async () => {
          const features = await cachedWithStaleFallback('gdacs:events', 30 * 60 * 1000, fetchGdacsEvents)
          const events = hazardsForCountry(features, countryCode)
          return { country: countryCode, total: events.length, events, source: 'GDACS (gdacs.org) — live current alerts' }
        })
        return safeJson(200, result)
      },
    },

    // ── etiquette: live Respect/Tipping prose from Wikivoyage ─────────────────
    {
      method: 'GET',
      path: '/etiquette',
      auth: true,
      async handler(req, ctx) {
        const title = (req.query.title || '').trim()
        if (!title) return safeJson(200, { error: 'title required' })
        const result = await tryAttempt(async () => {
          const data = await cachedWithStaleFallback(`etiquette:${title}`, 24 * 60 * 60 * 1000, () => getEtiquette(title))
          if (!data.available) return { available: false, title, message: `No Wikivoyage "Respect" section found for "${title}".` }
          return { available: true, title, ...data }
        })
        return safeJson(200, result)
      },
    },

    // ── health/customs: live traveldoc.aero advisories per destination ───────
    {
      method: 'GET',
      path: '/travel-health',
      auth: true,
      async handler(req, ctx) {
        const countryCode = (req.query.country || '').trim().toUpperCase()
        if (!countryCode) return safeJson(200, { error: 'country (ISO2 code) required' })
        const result = await tryAttempt(async () => {
          const data = await cachedWithStaleFallback(`travelhealth:${countryCode}`, 24 * 60 * 60 * 1000, () => getTraveldocAdvisory('Health', countryCode))
          return { country: countryCode, ...data }
        })
        return safeJson(200, result)
      },
    },
    {
      method: 'GET',
      path: '/travel-customs',
      auth: true,
      async handler(req, ctx) {
        const countryCode = (req.query.country || '').trim().toUpperCase()
        if (!countryCode) return safeJson(200, { error: 'country (ISO2 code) required' })
        const result = await tryAttempt(async () => {
          const data = await cachedWithStaleFallback(`travelcustoms:${countryCode}`, 24 * 60 * 60 * 1000, () => getTraveldocAdvisory('Customs', countryCode))
          return { country: countryCode, ...data }
        })
        return safeJson(200, result)
      },
    },

    // ── emergency numbers: curated list merged with the live dataset ─────────
    {
      method: 'GET',
      path: '/emergency-numbers',
      auth: true,
      async handler(req) {
        const countryCode = (req.query.country || '').trim().toUpperCase()
        if (!countryCode) return safeJson(200, { error: 'country (ISO2 code) required' })
        const result = await tryAttempt(async () => {
          let live = null
          try { live = (await getEmergencyData())[countryCode] || null } catch (_e) { /* curated only */ }
          const merged = mergeEmergency(EMERGENCY[countryCode] || null, live)
          if (!merged) return { available: false, country: countryCode, message: `No emergency number data for "${countryCode}"` }
          return { available: true, country: countryCode, ...merged, sourceUrl: live ? EMERGENCY_NUMBERS_URL : null }
        })
        return safeJson(200, result)
      },
    },

    // ── apps: curated travel tools list ───────────────────────────────────────
    // Static reference data (server/tips.js) — no live fetch, so it's just
    // returned as-is for the client's "Apps" tab.
    {
      method: 'GET',
      path: '/tools',
      auth: true,
      async handler(req, ctx) {
        const { TOOL_CATEGORIES, COUNTRY_APPS } = require('./tips.js')
        return safeJson(200, { categories: TOOL_CATEGORIES, countryApps: COUNTRY_APPS })
      },
    },

    // ── reference data: curated tables the client renders ────────────────────
    // One bundle loaded once per page. This is the place to merge in live
    // sources later; the client only depends on the shapes documented in each
    // data file.
    {
      method: 'GET',
      path: '/reference-data',
      auth: true,
      async handler() {
        return safeJson(200, { countries: COUNTRIES, dutyFree: DUTY_FREE, airlines: AIRLINE_BAGGAGE })
      },
    },

  ],
})

// Exposed only so tests (test/parsers.test.js) can exercise the pure HTML
// parsing helpers directly, without spinning up the plugin runtime. The TREK
// loader only reads the properties definePlugin() itself defines, so this
// extra property is inert in production.
module.exports._testUtils = { traveldocHtmlToLines, stripHtmlToText, extractFreeToImportSection, summarizeFreeToImport, mergeEmergency, weatherWindow, countryCodeFromName, parseGdacsRss, hazardsForCountry }