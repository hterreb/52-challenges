import { useState } from 'react'
import { useNav } from '../../nav'
import { setUsageConsent } from '../../net/usage'
import { useDevice } from '../../store'
import { Button, Sheet } from '../../ui'
import { t, type Text } from '../../i18n'

/** Everything that is counted. Change it together with countUsage. */
const COUNTED: Text[] = [
  'That your first week was reviewed, and whether it was a good week',
  'That a second week started',
  'That a challenge first became steady, and was first kept',
  'Missed days, with and without a boon, and whether you checked in the next day',
  'Which challenges from our list you hid or swapped. Ones you wrote count only as “own”. Cards with a safety check about alcohol or fasting are never counted',
]

export function UsageSheet() {
  const { close, open } = useNav()
  const device = useDevice()
  const [message, setMessage] = useState<string>()
  const set = (on: boolean) => {
    setMessage(undefined)
    setUsageConsent(on).catch(() => setMessage(t('That could not be saved. Please try again.')))
  }

  return (
    <Sheet title={t('Usage counts')} onClose={close}>
      {device && (
        <div className="ui-stackv">
          <p>
            {device.usageConsent ? t('You are sharing counts. Thank you.') : t('Counts are off. You can share them to help make the app better.')}
          </p>
          <p>{t('This is the whole list:')}</p>
          <ul className="cn-list">
            {COUNTED.map((line) => (
              <li key={line}>{t(line)}</li>
            ))}
          </ul>
          <p className="ui-quiet">
            {t('Only numbers are sent, in batches: no name, no text and nothing that says who you are. If you stop, counts not yet sent are thrown away.')}
          </p>
          {message && <p role="alert">{message}</p>}
          {device.usageConsent ? (
            <Button variant="outline" onClick={() => set(false)}>
              {t('Stop sharing')}
            </Button>
          ) : (
            <Button onClick={() => set(true)}>{t('Share these counts')}</Button>
          )}
          <Button variant="quiet" onClick={() => open('privacy')}>
            {t('Read the privacy text')}
          </Button>
        </div>
      )}
    </Sheet>
  )
}
