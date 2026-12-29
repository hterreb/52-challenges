import { useState } from 'react'
import { eraseWithReminders } from '../../net/reminders'
import { CopyLeft } from '../../net/sync'
import { clearShownReminders } from '../../pwa'
import { Button, Notice } from '../../ui'
import { t, type Text } from '../../i18n'

export const ENTRY_LEFT: Text = 'Erased. We couldn’t reach the reminder server: your entry there is deleted by itself.'

/**
 * Asks twice. `removed`: the entry on the reminder server is gone too. `synced`: there is a copy on the server (D78).
 * `inDrive`: there is a backup in Google Drive (D87).
 */
export function Erase({ synced, inDrive, onErased }: { synced?: boolean; inDrive?: boolean; onErased: (removed: boolean) => void }) {
  const [step, setStep] = useState<0 | 1 | 2>(0)
  const [problem, setProblem] = useState<string>()

  async function erase() {
    try {
      const removed = await eraseWithReminders()
      // A reminder or badge still on show would name what was just erased.
      await clearShownReminders()
      onErased(removed)
    } catch (error) {
      setProblem(
        error instanceof CopyLeft
          ? t('We couldn’t reach the server to delete your locked copy, so nothing was erased. Please try again. To erase only this phone, turn off private sync first.')
          : t('Nothing was erased. Please try again.'),
      )
    }
  }

  const keep = (
    <Button key="no" variant="outline" onClick={() => setStep(0)}>
      {t('Keep my data')}
    </Button>
  )
  return (
    <>
      {step === 0 && (
        <Button variant="quiet" onClick={() => setStep(1)}>
          {t('Erase everything')}
        </Button>
      )}
      {step === 1 && (
        <Notice
          title={t('Erase everything on this phone?')}
          actions={[
            <Button key="yes" variant="outline" onClick={() => setStep(2)}>
              {t('Continue')}
            </Button>,
            keep,
          ]}
        >
          {t('Your cards, check-ins, journal and settings all go. Save a backup first if you might want them again.')}
          {synced && ' ' + t('The locked copy on the server goes too. Your other phones keep what they have, and stop syncing.')}
        </Notice>
      )}
      {step === 2 && (
        <Notice
          title={t('This can’t be undone')}
          actions={[
            <Button key="yes" variant="outline" onClick={() => void erase()}>
              {t('Erase for good')}
            </Button>,
            keep,
          ]}
        >
          {t('Backup files you saved are not touched.')}
          {inDrive && ' ' + t('The one in your Google Drive stays too. You can delete it there.')}
        </Notice>
      )}
      {problem && <p role="alert">{problem}</p>}
    </>
  )
}
