import { emergencyNumber, generalAdvice, supportFor, type SupportKind } from '../../domain/safety'
import { useNav } from '../../nav'
import { useAppState } from '../../store'
import { Sheet } from '../../ui'
import { countryName } from './country'
import { t, tr, type Text } from '../../i18n'
import './settings.css'

const KINDS: { kind: SupportKind; title: Text }[] = [
  { kind: 'alcohol', title: 'Alcohol' },
  { kind: 'smoking', title: 'Stopping smoking' },
  { kind: 'eating', title: 'Eating and fasting' },
]

const tel = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`

export function SupportSheet() {
  const { open, close } = useNav()
  const country = useAppState()?.settings.country
  const emergency = country && emergencyNumber(country)
  return (
    <Sheet title={t('Support')} onClose={close}>
      {country && (
        <>
          <p>
            {t('In an emergency, call')}{' '}
            {emergency ? <a href={tel(emergency)}>{emergency}</a> : t('your local emergency number')}.
          </p>
          <p>
            {t('Contacts for:')} <b>{countryName(country)}</b>. {t('You can change the country in Settings.')}
          </p>
          <button type="button" className="ui-button ui-button--outline" onClick={() => open('settings')}>
            {t('Change country')}
          </button>
          {KINDS.map(({ kind, title }) => {
            const contacts = supportFor(country, kind)
            return (
              <section key={kind} className="ui-stackv">
                <h3>{t(title)}</h3>
                {contacts.length === 0 && <p>{tr(generalAdvice)}</p>}
                {contacts.map((c) => (
                  <p key={c.name} className="st-contact">
                    <b>{tr(c.name)}</b>
                    {c.phone && <a href={tel(c.phone)}>{c.phone}</a>}
                    {c.url && (
                      <a href={c.url} target="_blank" rel="noopener noreferrer">
                        {t('Visit the website')}
                      </a>
                    )}
                  </p>
                ))}
              </section>
            )
          })}
          <p className="ui-quiet">{t('A doctor can help with any of these.')}</p>
        </>
      )}
    </Sheet>
  )
}
