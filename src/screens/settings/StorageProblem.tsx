import { useState } from 'react'
import { useDevice, type StorageProblem } from '../../store'
import { Button, Screen } from '../../ui'
import { saveBackup } from './Backup'

export function StorageProblemScreen({ problem }: { problem: StorageProblem }) {
  const last = useDevice()?.lastBackupAt
  const [message, setMessage] = useState<string>()
  const full = problem === 'full'

  async function save() {
    try {
      if (await saveBackup(last)) setMessage('Your backup file is ready.')
    } catch {
      setMessage('The backup file couldn’t be made either.')
    }
  }

  return (
    <Screen title="Your phone can’t save">
      {full ? (
        <>
          <p>There’s no room left, so your last change wasn’t saved.</p>
          <p>Free some space on your phone, for example by removing photos or apps you don’t use. Then try again.</p>
          <p>You can save a backup file of what’s already here.</p>
        </>
      ) : (
        <>
          <p>This browser isn’t letting the app keep anything, so your last change wasn’t saved.</p>
          <p>
            This often happens in a private window, or when the browser is set to block website data. Open the app in a
            normal window, or allow website data for it, then try again.
          </p>
        </>
      )}
      <Button onClick={() => location.reload()}>Try again</Button>
      {full && (
        <Button variant="outline" onClick={() => void save()}>
          Save a backup
        </Button>
      )}
      <p role="status">{message}</p>
    </Screen>
  )
}
