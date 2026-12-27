/**
 * Support contacts and emergency numbers by country (D11).
 * Every entry was read on the page in `source` on `checkedOn`. Never add a number from memory.
 * If a page cannot be opened and read, leave the entry out. A clinician still has to review this list.
 */

export type SupportKind = 'alcohol' | 'smoking' | 'eating'

export interface SupportContact {
  name: string
  phone?: string
  /** https only. */
  url?: string
  /** The page the entry was read on. */
  source: string
  checkedOn: string
}

export const countries = ['GB', 'IE', 'US', 'CA', 'AU', 'NZ', 'DE', 'AT', 'CH', 'other'] as const
export type Country = (typeof countries)[number]
type Listed = Exclude<Country, 'other'>

/** Shown when a country has no entry, and for all other countries. */
export const generalAdvice = 'Talk to a doctor. In an emergency, call your local emergency number.'

const checkedOn = '2026-12-27'

const call = (name: string, phone: string, source: string): SupportContact => ({ name, phone, source, checkedOn })
/** A page to visit. It is its own source. */
const page = (name: string, url: string): SupportContact => ({ name, url, source: url, checkedOn })

const beat = 'https://www.beateatingdisorders.org.uk/get-information-and-support/get-help-for-myself/support-now/'
const canada = 'https://www.canada.ca/en/health-canada/services/substance-use/get-help-with-substance-use.html'

const contacts: Record<Listed, Partial<Record<SupportKind, SupportContact[]>>> = {
  GB: {
    alcohol: [call('Drinkline', '0300 123 1110', 'https://www.nhs.uk/live-well/alcohol-advice/alcohol-support/')],
    smoking: [
      page(
        'NHS Local Stop Smoking Services (England)',
        'https://www.nhs.uk/better-health/quit-smoking/ready-to-quit-smoking/find-your-local-stop-smoking-service/',
      ),
    ],
    eating: [
      call('Beat helpline, England', '0808 801 0677', beat),
      call('Beat helpline, Scotland', '0808 801 0432', beat),
      call('Beat helpline, Wales', '0808 801 0433', beat),
      call('Beat helpline, Northern Ireland', '0808 801 0434', beat),
    ],
  },
  IE: {
    // HSE pages refuse automated reading, so their numbers are not listed, and there is no stop-smoking entry yet.
    alcohol: [page('Drinkaware support services', 'https://drinkaware.ie/support-services/')],
    eating: [
      call('Bodywhys helpline', '01 210 7906', 'https://www.bodywhys.ie/recovery-support-treatment/support-services-2/helpline/'),
    ],
  },
  US: {
    alcohol: [
      call('SAMHSA National Helpline', '1-800-662-4357', 'https://rethinkingdrinking.niaaa.nih.gov/helpful-links-and-resources'),
    ],
    smoking: [
      call('Your state quitline', '1-800-784-8669', 'https://smokefree.gov/tools-tips/get-extra-help/speak-to-an-expert'),
    ],
    eating: [call('National Alliance for Eating Disorders', '1-866-662-1235', 'https://www.allianceforeatingdisorders.com/')],
  },
  CA: {
    alcohol: [page('Help with substance use, by province', canada)],
    smoking: [call('Provincial and territorial quit smoking services', '1-866-366-3667', canada)],
    eating: [call('NEDIC helpline', '1-866-633-4220', 'https://nedic.ca/contact/')],
  },
  AU: {
    alcohol: [
      call(
        'National Alcohol and Other Drug Hotline',
        '1800 250 015',
        'https://adf.org.au/talking-about-drugs/seeking-help/help-support/',
      ),
    ],
    smoking: [call('Quitline', '13 7848', 'https://www.quit.org.au/en')],
    eating: [call('Butterfly National Helpline', '1800 334 673', 'https://butterfly.org.au/get-support/helpline/')],
  },
  NZ: {
    alcohol: [
      call('Alcohol Drug Helpline', '0800 787 797', 'https://www.police.govt.nz/advice/drugs-and-alcohol/drugs-and-alcohol-getting-help'),
    ],
    smoking: [
      call(
        'Quitline',
        '0800 778 778',
        'https://www.healthnz.govt.nz/health-topics/keeping-healthy/smoking-and-vaping/quitting-smoking',
      ),
    ],
    eating: [
      page(
        'Health New Zealand: eating disorders',
        'https://www.healthnz.govt.nz/health-topics/conditions-treatments/mental-health-conditions/eating-disorders',
      ),
    ],
  },
  DE: {
    alcohol: [
      call('BIÖG addiction prevention line (in German)', '0221 892031', 'https://www.kenn-dein-limit.de/alkoholberatung/'),
    ],
    smoking: [
      call('BIÖG stop-smoking line (in German)', '0800 8 31 31 31', 'https://www.rauchfrei-info.de/unterstuetzung/telefonberatung/'),
    ],
    eating: [call('BIÖG eating disorders line (in German)', '0221 892031', 'https://essstoerungen.bioeg.de/')],
  },
  AT: {
    alcohol: [call('Anton Proksch Institut, addiction clinic in Vienna (in German)', '+43 1 880 10', 'https://www.api.or.at/')],
    smoking: [call('Rauchfrei Telefon (in German)', '0800 810 013', 'https://rauchfrei.at/')],
    eating: [
      call(
        'Hotline für Essstörungen (in German)',
        '0800 20 11 20',
        'https://www.wig.or.at/selbsthilfe-beratung/hotline-fuer-essstoerungen',
      ),
    ],
  },
  CH: {
    alcohol: [page('SafeZone.ch online addiction advice', 'https://www.safezone.ch/de/')],
    smoking: [call('Stop-smoking line', '0848 000 181', 'https://www.krebsliga.ch/beratung-unterstuetzung/stopsmoking/')],
    eating: [call('AES, eating disorders advice in Zurich (in German)', '043 488 63 73', 'https://www.aes.ch/kontakt/')],
  },
}

export const emergencyNumbers: Record<Listed, { number: string; source: string; checkedOn: string }> = {
  GB: { number: '999', source: 'https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-call-999/', checkedOn },
  IE: { number: '112', source: 'https://112.ie/when-to-call-112/', checkedOn },
  US: { number: '911', source: 'https://medlineplus.gov/ency/article/001927.htm', checkedOn },
  CA: { number: '911', source: canada, checkedOn },
  AU: { number: '000', source: 'https://www.healthdirect.gov.au/healthy-living/alcohol-and-drugs/alcohol', checkedOn },
  NZ: { number: '111', source: 'https://www.police.govt.nz/contact-us', checkedOn },
  DE: { number: '112', source: 'https://gesund.bund.de/notfallnummern', checkedOn },
  AT: { number: '144', source: 'https://www.gesundheit.gv.at/service/notruf.html', checkedOn },
  CH: { number: '144', source: 'https://www.ch.ch/de/sicherheit-und-recht/gefahren-und-notfalle/', checkedOn },
}

const isListed = (country: string): country is Listed => Object.hasOwn(contacts, country)

/** An empty list means: show `generalAdvice`. */
export function supportFor(country: string, kind: SupportKind): SupportContact[] {
  return isListed(country) ? (contacts[country][kind] ?? []) : []
}

/** Undefined for other countries: say “your local emergency number”. */
export function emergencyNumber(country: string): string | undefined {
  return isListed(country) ? emergencyNumbers[country].number : undefined
}
