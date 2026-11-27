// ── Emergency numbers (curated) ──────────────────────────────────────────────
// police / fire / ambulance numbers for common destinations, keyed by ISO2
// code, plus optional embassy_hint and note (shown under the numbers).
//
// GET /emergency-numbers merges this with a live open dataset (see
// mergeEmergency in index.js). These numbers win where both exist; the live
// data covers every other country and adds whether 112 works. Checked against
// that dataset on 2026-11-27: it swaps fire/ambulance for several countries,
// so prefer correcting entries here over trusting it.
//
// No per-entry source or review date was recorded for the original entries.
// Moved out of client/index.html on 2026-11-27. Changes since: DK and SE
// police changed from 114 (the non-emergency police line) to 112.

const EMERGENCY = {
  "DK": {
    "name": "Denmark",
    "police": "112",
    "fire": "112",
    "ambulance": "112",
    "note": "114 is the non-emergency police line.",
    "embassy_hint": "Find DK embassies at um.dk"
  },
  "SE": {
    "name": "Sweden",
    "police": "112",
    "fire": "112",
    "ambulance": "112",
    "note": "114 14 is the non-emergency police line."
  },
  "NO": {
    "name": "Norway",
    "police": "112",
    "fire": "110",
    "ambulance": "113"
  },
  "FI": {
    "name": "Finland",
    "police": "112",
    "fire": "112",
    "ambulance": "112"
  },
  "DE": {
    "name": "Germany",
    "police": "110",
    "fire": "112",
    "ambulance": "112"
  },
  "FR": {
    "name": "France",
    "police": "17",
    "fire": "18",
    "ambulance": "15"
  },
  "GB": {
    "name": "United Kingdom",
    "police": "999",
    "fire": "999",
    "ambulance": "999"
  },
  "IT": {
    "name": "Italy",
    "police": "113",
    "fire": "115",
    "ambulance": "118"
  },
  "ES": {
    "name": "Spain",
    "police": "091",
    "fire": "080",
    "ambulance": "061"
  },
  "NL": {
    "name": "Netherlands",
    "police": "112",
    "fire": "112",
    "ambulance": "112"
  },
  "PT": {
    "name": "Portugal",
    "police": "112",
    "fire": "112",
    "ambulance": "112"
  },
  "CH": {
    "name": "Switzerland",
    "police": "117",
    "fire": "118",
    "ambulance": "144"
  },
  "AT": {
    "name": "Austria",
    "police": "133",
    "fire": "122",
    "ambulance": "144"
  },
  "BE": {
    "name": "Belgium",
    "police": "101",
    "fire": "100",
    "ambulance": "100"
  },
  "PL": {
    "name": "Poland",
    "police": "112",
    "fire": "998",
    "ambulance": "999"
  },
  "CZ": {
    "name": "Czechia",
    "police": "158",
    "fire": "150",
    "ambulance": "155"
  },
  "HU": {
    "name": "Hungary",
    "police": "107",
    "fire": "105",
    "ambulance": "104"
  },
  "RO": {
    "name": "Romania",
    "police": "112",
    "fire": "112",
    "ambulance": "112"
  },
  "GR": {
    "name": "Greece",
    "police": "100",
    "fire": "199",
    "ambulance": "166"
  },
  "HR": {
    "name": "Croatia",
    "police": "192",
    "fire": "193",
    "ambulance": "194"
  },
  "US": {
    "name": "United States",
    "police": "911",
    "fire": "911",
    "ambulance": "911"
  },
  "CA": {
    "name": "Canada",
    "police": "911",
    "fire": "911",
    "ambulance": "911"
  },
  "MX": {
    "name": "Mexico",
    "police": "911",
    "fire": "911",
    "ambulance": "911"
  },
  "BR": {
    "name": "Brazil",
    "police": "190",
    "fire": "193",
    "ambulance": "192"
  },
  "AR": {
    "name": "Argentina",
    "police": "101",
    "fire": "100",
    "ambulance": "107"
  },
  "JP": {
    "name": "Japan",
    "police": "110",
    "fire": "119",
    "ambulance": "119",
    "embassy_hint": "Your country's embassy in Tokyo: search 'embassy Tokyo [country]'"
  },
  "CN": {
    "name": "China",
    "police": "110",
    "fire": "119",
    "ambulance": "120",
    "embassy_hint": "Emergency hotline for foreigners: 12348"
  },
  "KR": {
    "name": "South Korea",
    "police": "112",
    "fire": "119",
    "ambulance": "119",
    "embassy_hint": "Tourist helpline: 1330 (24h, English)"
  },
  "TH": {
    "name": "Thailand",
    "police": "191",
    "fire": "199",
    "ambulance": "1669",
    "embassy_hint": "Tourist police: 1155"
  },
  "SG": {
    "name": "Singapore",
    "police": "999",
    "fire": "995",
    "ambulance": "995"
  },
  "MY": {
    "name": "Malaysia",
    "police": "999",
    "fire": "994",
    "ambulance": "999"
  },
  "ID": {
    "name": "Indonesia",
    "police": "110",
    "fire": "113",
    "ambulance": "118"
  },
  "VN": {
    "name": "Vietnam",
    "police": "113",
    "fire": "114",
    "ambulance": "115"
  },
  "PH": {
    "name": "Philippines",
    "police": "911",
    "fire": "911",
    "ambulance": "911"
  },
  "IN": {
    "name": "India",
    "police": "100",
    "fire": "101",
    "ambulance": "102"
  },
  "NP": {
    "name": "Nepal",
    "police": "100",
    "fire": "101",
    "ambulance": "102"
  },
  "AU": {
    "name": "Australia",
    "police": "000",
    "fire": "000",
    "ambulance": "000"
  },
  "NZ": {
    "name": "New Zealand",
    "police": "111",
    "fire": "111",
    "ambulance": "111"
  },
  "AE": {
    "name": "UAE",
    "police": "999",
    "fire": "997",
    "ambulance": "998"
  },
  "TR": {
    "name": "Turkey",
    "police": "155",
    "fire": "110",
    "ambulance": "112"
  },
  "EG": {
    "name": "Egypt",
    "police": "122",
    "fire": "180",
    "ambulance": "123"
  },
  "ZA": {
    "name": "South Africa",
    "police": "10111",
    "fire": "10177",
    "ambulance": "10177"
  },
  "KE": {
    "name": "Kenya",
    "police": "999",
    "fire": "999",
    "ambulance": "999"
  },
  "MA": {
    "name": "Morocco",
    "police": "19",
    "fire": "15",
    "ambulance": "15"
  },
  "MN": {
    "name": "Mongolia",
    "police": "102",
    "fire": "101",
    "ambulance": "103"
  }
}

module.exports = { EMERGENCY }
