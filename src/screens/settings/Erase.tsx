import { useState } from 'react'
import { eraseWithReminders } from '../../net/reminders'
import { clearShownReminders } from '../../pwa'
import { Button, Notice } from '../../ui'

export const ENTRY_LEFT = 'Erased. We couldn’t reach the reminder server: your entry there is deleted by itself.'

/** Asks twice. `removed`: the entry on the reminder server is gone too. */
export function Erase({ onErased }: { onErased: (removed: boolean) => void }) {
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [problem, setProblem] = useState<string>()

  async function erase() {
    try {
      const removed = await eraseWithReminders()
      // A reminder or badge still on show would name what was just erased.
      await clearShownReminders()
      onErased(removed)
    } catch {
      setProblem('Nothing was erased. Please try again.')
    }
  }

  const keep = (
    <Button key="no" variant="outline" onClick={() => setStep(0)}>
      Keep my data
    </Button>
  )
  return (
    <>
      {step === 0 && (
        <Button variant="quiet" onClick={() => setStep(1)}>
          Erase everything
        </Button>
      )}
      {step === 1 && (
        <Notice
          title="Erase everything on this phone?"
          actions={[
            <Button key="yes" variant="outline" onClick={() => setStep(2)}>
              Continue
            </Button>,
            keep,
          ]}
        >
          Your cards, check-ins, journal and settings all go. Save a backup first if you might want them again.
        </Notice>
      )}
      {step === 2 && (
        <Notice
          title="This can’t be undone"
          actions={[
            <Button key="yes" variant="outline" onClick={() => void erase()}>
              Erase for good
            </Button>,
            keep,
          ]}
        >
          Backup files you saved are not touched.
        </Notice>
      )}
      {problem && <p role="alert">{problem}</p>}
    </>
  )
}
