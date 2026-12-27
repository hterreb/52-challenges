import { countries, type Country } from './support'

const america = (cities: string) => cities.split(' ').map((city) => `America/${city}`)

const zones: Record<string, Country> = Object.fromEntries(
  (
    [
      ['GB', ['Europe/London', 'Europe/Belfast', 'Europe/Guernsey', 'Europe/Jersey', 'Europe/Isle_of_Man']],
      ['IE', ['Europe/Dublin']],
      [
        'US',
        [
          ...america(
            'New_York Detroit Chicago Menominee Denver Boise Phoenix Los_Angeles Anchorage Juneau Sitka Metlakatla Yakutat Nome Adak Indianapolis Louisville Fort_Wayne',
          ),
          'Pacific/Honolulu',
        ],
      ],
      [
        'CA',
        america(
          'St_Johns Halifax Glace_Bay Moncton Goose_Bay Blanc-Sablon Toronto Montreal Nipigon Thunder_Bay Iqaluit Pangnirtung Atikokan Winnipeg Rainy_River Resolute Rankin_Inlet Regina Swift_Current Edmonton Cambridge_Bay Yellowknife Inuvik Creston Dawson_Creek Fort_Nelson Whitehorse Dawson Vancouver',
        ),
      ],
      ['NZ', ['Pacific/Auckland', 'Pacific/Chatham']],
      ['DE', ['Europe/Berlin', 'Europe/Busingen']],
      ['AT', ['Europe/Vienna']],
      ['CH', ['Europe/Zurich']],
    ] as [Country, string[]][]
  ).flatMap(([country, list]) => list.map((zone) => [zone, country])),
)

const prefixes: [string, Country][] = [
  ['America/Indiana/', 'US'],
  ['America/Kentucky/', 'US'],
  ['America/North_Dakota/', 'US'],
  ['US/', 'US'],
  ['Canada/', 'CA'],
  ['Australia/', 'AU'],
]

/**
 * The time zone says where the phone is, which matters most for an emergency number.
 * The language region is used only when the time zone names no place.
 */
export function guessCountry(locales: readonly string[], timeZone: string): string {
  if (timeZone.includes('/') && !timeZone.startsWith('Etc/')) {
    return zones[timeZone] ?? prefixes.find(([prefix]) => timeZone.startsWith(prefix))?.[1] ?? 'other'
  }
  for (const locale of locales) {
    const region = /[-_]([A-Za-z]{2})\b/.exec(locale)?.[1].toUpperCase()
    if (region) return countries.find((c) => c === region) ?? 'other'
  }
  return 'other'
}
