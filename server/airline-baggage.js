// ── Airline baggage limits (curated) ─────────────────────────────────────────
// Keyed by the airline's display name. Fields:
//   carryOnSize      string | null   cabin bag dimensions, e.g. "55×40×23" (cm)
//   carryOnKg        number | null   cabin bag weight limit; null = none published
//   checkedSize      string          checked bag size rule, e.g. "158 linear cm"
//   checkedKg        number          checked bag weight limit
//   checkedIncluded  boolean         true if the cheapest fare includes a checked bag
//   note             string          caveats (fare/route dependence)
//   tiers            optional list of { fare, bags, kg, fee } per fare family
//   iata             optional IATA codes that map to this entry
//   aliases          optional other names reservations use for this airline
//
// The Luggage tab matches a traveler's airline by exact name, then aliases,
// then IATA code, then a whole-word fuzzy match on the name.
//
// No per-entry source or review date was recorded when this was written.
// Airlines change these often; check the airline's baggage page when
// updating. Served by GET /reference-data; moved out of client/index.html on
// 2026-11-27, with the short field names (co, ck, dc, dk, di, t, b) renamed
// and the separate IATA/alias maps folded into each entry.

const AIRLINE_BAGGAGE = {
  "SAS": {
    "carryOnSize": "55×40×23",
    "carryOnKg": 8,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Basic/Light: often no free checked bag.",
    "iata": [
      "SK"
    ],
    "aliases": [
      "Scandinavian Airlines System",
      "SAS Braathens"
    ]
  },
  "Norwegian": {
    "carryOnSize": "55×40×23",
    "carryOnKg": 10,
    "checkedSize": "158 linear cm",
    "checkedKg": 20,
    "checkedIncluded": false,
    "note": "LowFare: checked bag is a paid add-on.",
    "iata": [
      "DY"
    ]
  },
  "Finnair": {
    "carryOnSize": "55×40×23",
    "carryOnKg": 8,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Light fares: no free checked bag."
  },
  "Ryanair": {
    "carryOnSize": "40×20×25",
    "carryOnKg": 10,
    "checkedSize": "Priority = larger cabin bag",
    "checkedKg": 20,
    "checkedIncluded": false,
    "note": "Only a small under-seat bag is free by default.",
    "iata": [
      "FR"
    ]
  },
  "easyJet": {
    "carryOnSize": "45×36×20",
    "carryOnKg": null,
    "checkedSize": "Hold bag optional",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "No weight limit on cabin bag if under seat.",
    "iata": [
      "U2"
    ],
    "aliases": [
      "easyJet Airline"
    ]
  },
  "Wizz Air": {
    "carryOnSize": "40×30×20",
    "carryOnKg": 10,
    "checkedSize": "Larger bag optional",
    "checkedKg": 20,
    "checkedIncluded": false,
    "note": "Only small personal item free by default.",
    "iata": [
      "W6",
      "WZ"
    ],
    "aliases": [
      "Wizz Air Hungary",
      "Wizz Air Ukraine",
      "Wizzair"
    ]
  },
  "Lufthansa": {
    "carryOnSize": "55×40×23",
    "carryOnKg": 8,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Economy Light: no free checked bag.",
    "iata": [
      "LH"
    ]
  },
  "KLM": {
    "carryOnSize": "55×35×25",
    "carryOnKg": 12,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Light fares: no free checked bag.",
    "iata": [
      "KL"
    ]
  },
  "Air France": {
    "carryOnSize": "55×35×25",
    "carryOnKg": 12,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Light fares: no free checked bag.",
    "iata": [
      "AF"
    ]
  },
  "British Airways": {
    "carryOnSize": "56×45×25",
    "carryOnKg": 23,
    "checkedSize": "90×75×43 (approx)",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Basic fares on some routes: cabin bag only.",
    "iata": [
      "BA"
    ]
  },
  "Air China": {
    "carryOnSize": "55×40×20",
    "carryOnKg": 5,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Economy: 1 free checked bag on most routes.",
    "iata": [
      "CA"
    ],
    "aliases": [
      "AIR CHINA"
    ]
  },
  "ANA": {
    "carryOnSize": "55×40×25",
    "carryOnKg": 10,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "iata": [
      "NH"
    ],
    "aliases": [
      "All Nippon Airways"
    ]
  },
  "JAL": {
    "carryOnSize": "55×40×25",
    "carryOnKg": 10,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "iata": [
      "JL"
    ],
    "aliases": [
      "Japan Airlines"
    ]
  },
  "Singapore Airlines": {
    "carryOnSize": "55×38×20",
    "carryOnKg": 7,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "iata": [
      "SQ"
    ]
  },
  "Emirates": {
    "carryOnSize": "55×38×22",
    "carryOnKg": 7,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Special Economy: reduced checked allowance.",
    "iata": [
      "EK"
    ]
  },
  "Qatar Airways": {
    "carryOnSize": "50×37×25",
    "carryOnKg": 7,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "iata": [
      "QR"
    ]
  },
  "Turkish Airlines": {
    "carryOnSize": "55×40×23",
    "carryOnKg": 8,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "iata": [
      "TK"
    ]
  },
  "Qantas": {
    "carryOnSize": "56×36×23",
    "carryOnKg": 7,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "iata": [
      "QF"
    ]
  },
  "Cathay Pacific": {
    "carryOnSize": "56×36×23",
    "carryOnKg": 7,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "iata": [
      "CX"
    ]
  },
  "American Airlines": {
    "carryOnSize": "56×36×23",
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Basic Economy: carry-on only on some fares."
  },
  "BA CityFlyer": {
    "carryOnSize": "56×45×25",
    "carryOnKg": 23,
    "checkedSize": "90×75×43 (approx)",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Cabin bag weight counted with personal item."
  },
  "Eastern Airways": {
    "carryOnSize": "55×35×20",
    "carryOnKg": 10,
    "checkedSize": "Per-bag increments",
    "checkedKg": 15,
    "checkedIncluded": false,
    "note": "Checked bags charged in 15kg increments."
  },
  "ITA Airways": {
    "carryOnSize": "55×35×25",
    "carryOnKg": 8,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Light fares: no free checked bag."
  },
  "Jet2": {
    "carryOnSize": "56×45×25",
    "carryOnKg": 10,
    "checkedSize": "Per-bag increments",
    "checkedKg": 22,
    "checkedIncluded": false,
    "note": "Checked bag is a paid add-on."
  },
  "Loganair": {
    "carryOnSize": "Small personal item",
    "carryOnKg": 6,
    "checkedSize": "Per-bag increments",
    "checkedKg": 22,
    "checkedIncluded": true,
    "note": ""
  },
  "TUI": {
    "carryOnSize": "55×40×20",
    "carryOnKg": 10,
    "checkedSize": "Per-bag increments",
    "checkedKg": 20,
    "checkedIncluded": true,
    "note": ""
  },
  "Virgin Atlantic": {
    "carryOnSize": "56×36×23",
    "carryOnKg": 10,
    "checkedSize": "90×75×43",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Economy Light: no free checked bag."
  },
  "Aer Lingus": {
    "carryOnSize": "55×40×24",
    "carryOnKg": 10,
    "checkedSize": "158 linear cm",
    "checkedKg": 20,
    "checkedIncluded": false,
    "note": "Basic fares: checked bag is a paid add-on."
  },
  "United Airlines": {
    "carryOnSize": "55×35×23",
    "carryOnKg": 8,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Basic Economy: no free checked bag; Economy Plus and above included.",
    "tiers": [
      {
        "fare": "Basic Economy",
        "bags": 0,
        "kg": 23,
        "fee": "$35–75"
      },
      {
        "fare": "Economy Plus/Full",
        "bags": 1,
        "kg": 23,
        "fee": "Free–$30"
      },
      {
        "fare": "Business/First",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Aeroflot": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "80 in / 203 cm linear",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Fees/tiers vary by fare class.",
    "tiers": [
      {
        "fare": "Lite/Promo Lite",
        "bags": 0,
        "kg": 23,
        "fee": "$39"
      },
      {
        "fare": "Classic/Comfort",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 1,
        "kg": 32,
        "fee": "Included (2 on Flex)"
      }
    ]
  },
  "AeroMexico": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 25,
    "checkedIncluded": false,
    "note": "Allowance is route-dependent.",
    "tiers": [
      {
        "fare": "Basic/Classic",
        "bags": 1,
        "kg": 25,
        "fee": "$30–145"
      },
      {
        "fare": "Premier/Premier Light",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Air Canada": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Fees/tiers vary by fare class.",
    "tiers": [
      {
        "fare": "Basic/Standard",
        "bags": 1,
        "kg": 23,
        "fee": "$35"
      },
      {
        "fare": "Economy Flex",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Air Europa Líneas Aéreas": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Allowance varies by route.",
    "tiers": [
      {
        "fare": "Economy Lite",
        "bags": 0,
        "kg": 23,
        "fee": "Varies"
      },
      {
        "fare": "Economy/Premium Standard",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Air India": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Allowance varies by route (weight vs. piece concept).",
    "tiers": [
      {
        "fare": "Economy",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business/First",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Air New Zealand": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "tiers": [
      {
        "fare": "Seat+bag/Economy/Flexichange",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Premium Economy",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business Premier",
        "bags": 3,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Allegiant Air": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "80 in / 203 cm linear",
    "checkedKg": 22,
    "checkedIncluded": false,
    "note": "No free checked bag on any fare.",
    "tiers": [
      {
        "fare": "Main Cabin",
        "bags": 0,
        "kg": 22,
        "fee": "$15–75"
      }
    ]
  },
  "Asiana Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "tiers": [
      {
        "fare": "Economy",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Avianca": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "XS/S",
        "bags": 0,
        "kg": 23,
        "fee": "Varies"
      },
      {
        "fare": "M/L",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "XXL",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Cape Air": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "No free checked bag.",
    "tiers": [
      {
        "fare": "Main Cabin",
        "bags": 0,
        "kg": 23,
        "fee": "$30–110"
      }
    ]
  },
  "Caribbean Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Lite",
        "bags": 0,
        "kg": 23,
        "fee": "$30"
      },
      {
        "fare": "Classic/Flex",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Biz/Biz Flex",
        "bags": 3,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "China Eastern": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Allowance is route-dependent.",
    "tiers": [
      {
        "fare": "Basic Economy",
        "bags": 1,
        "kg": 23,
        "fee": "Included where offered"
      },
      {
        "fare": "Standard/Premium Economy",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business/First",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "China Southern": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Allowance is route-dependent.",
    "tiers": [
      {
        "fare": "Economy/Premium Economy",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business/First",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Copa Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Basic",
        "bags": 0,
        "kg": 23,
        "fee": "$30–40"
      },
      {
        "fare": "Promo/Classic/Full",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Delta Air Lines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Basic/Main/Comfort+",
        "bags": 0,
        "kg": 23,
        "fee": "$35–75"
      },
      {
        "fare": "Delta One/Premium Select/First",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ],
    "aliases": [
      "Delta",
      "Delta Airlines"
    ]
  },
  "EL AL": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Economy Lite",
        "bags": 0,
        "kg": 23,
        "fee": "$90 at airport"
      },
      {
        "fare": "Economy Classic/Flex",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 1,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Etihad Airways": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "81 in / 207 cm linear",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Weight concept on many routes; varies widely.",
    "tiers": [
      {
        "fare": "Economy Sale/Value",
        "bags": 2,
        "kg": 23,
        "fee": "Included (piece routes)"
      },
      {
        "fare": "Economy Choice/ChoicePlus",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Eurowings": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Basic",
        "bags": 0,
        "kg": 23,
        "fee": "From €17"
      },
      {
        "fare": "Smart",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "BIZclass",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "EVA Air": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "tiers": [
      {
        "fare": "Economy Discount",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Economy Basic/Standard/Up",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business/Premium Laurel",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Garuda Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Allowance is route-dependent.",
    "tiers": [
      {
        "fare": "Economy",
        "bags": 2,
        "kg": 23,
        "fee": "Included (US routes)"
      },
      {
        "fare": "Business/First",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Hainan Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Allowance is route-dependent.",
    "tiers": [
      {
        "fare": "Economy",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Hawaiian Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "157 cm linear",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Main Cabin",
        "bags": 0,
        "kg": 23,
        "fee": "$30–40"
      },
      {
        "fare": "First/International Fares",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      }
    ]
  },
  "Icelandair": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Economy Light",
        "bags": 0,
        "kg": 23,
        "fee": "$32–189"
      },
      {
        "fare": "Economy Standard/Flex",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Saga Premium/Flex",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "JetBlue Airways": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "Fee varies by route (domestic vs. transatlantic).",
    "tiers": [
      {
        "fare": "Blue Basic/Blue/Blue Extra",
        "bags": 0,
        "kg": 23,
        "fee": "$35–70"
      },
      {
        "fare": "Blue Plus/Mint/Mosaic",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      }
    ]
  },
  "Korean Air": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Allowance is route-dependent.",
    "tiers": [
      {
        "fare": "Economy",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Prestige",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      },
      {
        "fare": "First",
        "bags": 3,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Kuwait Airways": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "",
    "tiers": [
      {
        "fare": "Economy",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      },
      {
        "fare": "First",
        "bags": 3,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Norwegian Air": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "118 in / 300 cm linear",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "LowFare",
        "bags": 0,
        "kg": 23,
        "fee": "$16–130"
      },
      {
        "fare": "LowFare+",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Flex/Premium",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Southwest Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "2 free checked bags on every fare.",
    "tiers": [
      {
        "fare": "Main Cabin (all fares)",
        "bags": 2,
        "kg": 23,
        "fee": "Included"
      }
    ]
  },
  "Sun Country Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "No free checked bag.",
    "tiers": [
      {
        "fare": "Main Cabin",
        "bags": 0,
        "kg": 23,
        "fee": "Varies by route"
      }
    ]
  },
  "Spirit Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 18,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Value/Premium Economy",
        "bags": 0,
        "kg": 18,
        "fee": "$54–99"
      },
      {
        "fare": "First",
        "bags": 1,
        "kg": 18,
        "fee": "Included"
      }
    ]
  },
  "Swiss International Airlines": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Light",
        "bags": 0,
        "kg": 23,
        "fee": "$20–105"
      },
      {
        "fare": "Classic/Flex",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Business/First",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "TAP Air Portugal": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Discount",
        "bags": 0,
        "kg": 23,
        "fee": "$37–215"
      },
      {
        "fare": "Basic/Classic/Plus",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Executive/Top Executive",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "Thai Airways": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "No size restriction",
    "checkedKg": 23,
    "checkedIncluded": true,
    "note": "Allowance is route-dependent (weight concept).",
    "tiers": [
      {
        "fare": "Economy",
        "bags": 0,
        "kg": 23,
        "fee": "Included (weight-based)"
      },
      {
        "fare": "Royal Silk/Royal First",
        "bags": 3,
        "kg": 32,
        "fee": "Included"
      }
    ]
  },
  "VIVA Aerobus": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 25,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Zero/Light",
        "bags": 0,
        "kg": 25,
        "fee": "$28–110"
      },
      {
        "fare": "Smart",
        "bags": 1,
        "kg": 25,
        "fee": "Included"
      }
    ]
  },
  "Volaris": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "158 linear cm",
    "checkedKg": 25,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Zero/Basic",
        "bags": 0,
        "kg": 25,
        "fee": "$48–300"
      },
      {
        "fare": "Plus",
        "bags": 1,
        "kg": 25,
        "fee": "Included"
      }
    ]
  },
  "WestJet": {
    "carryOnSize": null,
    "carryOnKg": null,
    "checkedSize": "157 cm linear",
    "checkedKg": 23,
    "checkedIncluded": false,
    "note": "",
    "tiers": [
      {
        "fare": "Basic/Econo/Member Exclusive",
        "bags": 0,
        "kg": 23,
        "fee": "$35–113"
      },
      {
        "fare": "Econo Flex",
        "bags": 1,
        "kg": 23,
        "fee": "Included"
      },
      {
        "fare": "Premium/Business",
        "bags": 2,
        "kg": 32,
        "fee": "Included"
      }
    ]
  }
}

module.exports = { AIRLINE_BAGGAGE }
