// ── Duty-free allowances (curated) ───────────────────────────────────────────
// Short, hand-written summaries for the Duty-Free tab, keyed by ISO2 code.
// Every country also gets the live traveldoc.aero "Free to Import" breakdown
// (GET /travel-customs), and countries not listed here get their quick-read
// lines summarised from it (summarizeFreeToImport in index.js). An entry here
// overrides that summary, so add one only to correct or clarify it.
//
// Fields (all strings): name (display name, with "(EU)" where EU rules
// apply), alcohol, tobacco, goods (value limit), cash (declaration
// threshold), note.
//
// No per-entry source or review date was recorded when this was written.
// Rules change, so check the destination's customs authority when updating,
// and keep "note" for exceptions. Served by GET /reference-data; moved out of
// client/index.html on 2026-11-27 with values unchanged.

const DUTY_FREE = {
  "SE": {
    "name": "Sweden (EU)",
    "alcohol": "1L spirits + 4L wine + 16L beer",
    "tobacco": "200 cigarettes or 250g tobacco",
    "goods": "€430 air/sea · €300 land",
    "cash": "Declare €10,000+",
    "note": "Arriving from within EU: no fixed limits for personal use."
  },
  "DK": {
    "name": "Denmark (EU)",
    "alcohol": "1L spirits + 4L wine + 16L beer",
    "tobacco": "200 cigarettes or 250g tobacco",
    "goods": "€430 air/sea · €300 land",
    "cash": "Declare €10,000+",
    "note": "Arriving from within EU: no fixed limits for personal use."
  },
  "DE": {
    "name": "Germany (EU)",
    "alcohol": "1L spirits + 4L wine + 16L beer",
    "tobacco": "200 cigarettes or 250g tobacco",
    "goods": "€430 air/sea · €300 land",
    "cash": "Declare €10,000+",
    "note": "EU arrivals: no fixed limits for personal use."
  },
  "FR": {
    "name": "France (EU)",
    "alcohol": "1L spirits + 4L wine + 16L beer",
    "tobacco": "200 cigarettes or 250g tobacco",
    "goods": "€430 air/sea · €300 land",
    "cash": "Declare €10,000+",
    "note": "EU arrivals: no fixed limits for personal use."
  },
  "GB": {
    "name": "United Kingdom",
    "alcohol": "18L wine + 42L beer + 4L spirits",
    "tobacco": "200 cigarettes or 250g tobacco",
    "goods": "£390",
    "cash": "Declare £10,000+",
    "note": ""
  },
  "NO": {
    "name": "Norway",
    "alcohol": "1L spirits + 1.5L wine + 2L beer",
    "tobacco": "200 cigarettes or 250g tobacco",
    "goods": "NOK 6,000",
    "cash": "Declare NOK 25,000+",
    "note": "Not in EU — full allowance always applies."
  },
  "CH": {
    "name": "Switzerland",
    "alcohol": "1L >18% + 2L ≤18%",
    "tobacco": "250g total",
    "goods": "CHF 300",
    "cash": "No fixed limit",
    "note": "Not in EU."
  },
  "US": {
    "name": "United States",
    "alcohol": "1L (age 21+ only)",
    "tobacco": "200 cigarettes or 100 cigars",
    "goods": "$800 personal exemption",
    "cash": "Declare $10,000+",
    "note": "Cuban cigars restricted."
  },
  "CA": {
    "name": "Canada",
    "alcohol": "1.5L wine or 1.14L spirits or 8.5L beer",
    "tobacco": "200 cigarettes",
    "goods": "CAD 200–800 (depends on absence duration)",
    "cash": "Declare CAD 10,000+",
    "note": ""
  },
  "JP": {
    "name": "Japan",
    "alcohol": "3 bottles (760ml each)",
    "tobacco": "200 cigarettes",
    "goods": "¥200,000",
    "cash": "Declare ¥1,000,000+",
    "note": ""
  },
  "CN": {
    "name": "China",
    "alcohol": "1.5L",
    "tobacco": "400 cigarettes",
    "goods": "RMB 5,000",
    "cash": "Declare $5,000+ USD or RMB 20,000+",
    "note": ""
  },
  "KR": {
    "name": "South Korea",
    "alcohol": "1L",
    "tobacco": "200 cigarettes",
    "goods": "$800",
    "cash": "Declare $10,000+",
    "note": ""
  },
  "TH": {
    "name": "Thailand",
    "alcohol": "1L",
    "tobacco": "200 cigarettes",
    "goods": "THB 20,000",
    "cash": "Declare $20,000+ equivalent",
    "note": ""
  },
  "SG": {
    "name": "Singapore",
    "alcohol": "1L spirits + 1L wine + 1L beer (48h+ stay)",
    "tobacco": "None — all tobacco is dutiable",
    "goods": "SGD 500 (48h+) · SGD 100 (<48h)",
    "cash": "Declare SGD 20,000+",
    "note": "⚠ Zero tobacco allowance trips people up!"
  },
  "AU": {
    "name": "Australia",
    "alcohol": "2.25L",
    "tobacco": "25 cigarettes or 25g tobacco",
    "goods": "AUD 900",
    "cash": "Declare AUD 10,000+",
    "note": ""
  },
  "NZ": {
    "name": "New Zealand",
    "alcohol": "~4.5L combined",
    "tobacco": "50 cigarettes or 50g tobacco",
    "goods": "NZD 700",
    "cash": "Declare NZD 10,000+",
    "note": ""
  },
  "AE": {
    "name": "United Arab Emirates",
    "alcohol": "4L (non-Muslim visitors only)",
    "tobacco": "400 cigarettes",
    "goods": "AED 3,000",
    "cash": "Declare large amounts",
    "note": "Alcohol rules vary by emirate."
  },
  "IN": {
    "name": "India",
    "alcohol": "2L",
    "tobacco": "100 cigarettes or 125g tobacco",
    "goods": "₹50,000",
    "cash": "Declare $5,000 cash / $10,000 total",
    "note": ""
  },
  "MX": {
    "name": "Mexico",
    "alcohol": "3L",
    "tobacco": "200 cigarettes",
    "goods": "$500 air · $300 land",
    "cash": "Declare $10,000+",
    "note": ""
  },
  "RO": {
    "name": "Romania (EU)",
    "alcohol": "1L spirits + 4L wine + 16L beer",
    "tobacco": "200 cigarettes or 250g tobacco",
    "goods": "€430 air/sea · €300 land",
    "cash": "Declare €10,000+",
    "note": "EU arrivals: no fixed limits for personal use."
  }
}

module.exports = { DUTY_FREE }
