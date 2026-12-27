import { useState } from 'react'
import { useNav } from '../../nav'
import { setUsageConsent } from '../../net/usage'
import { useDevice } from '../../store'
import { Button, Sheet } from '../../ui'

/** Everything that is counted. Change it together with countUsage. */
const COUNTED = [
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
    setUsageConsent(on).catch(() => setMessage('That could not be saved. Please try again.'))
  }

  return (
    <Sheet title="Usage counts" onClose={close}>
      {device && (
        <div className="ui-stackv">
          <p>
            {device.usageConsent ? 'You are sharing counts. Thank you.' : 'Counts are off. You can share them to help make the app better.'}
          </p>
          <p>This is the whole list:</p>
          <ul className="cn-list">
            {COUNTED.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="ui-quiet">
            Only numbers are sent, in batches: no name, no text and nothing that says who you are. If you stop, counts not yet sent are
            thrown away.
          </p>
          {message && <p role="alert">{message}</p>}
          {device.usageConsent ? (
            <Button variant="outline" onClick={() => set(false)}>
              Stop sharing
            </Button>
          ) : (
            <Button onClick={() => set(true)}>Share these counts</Button>
          )}
          <Button variant="quiet" onClick={() => open('privacy')}>
            Read the privacy text
          </Button>
        </div>
      )}
    </Sheet>
  )
}
