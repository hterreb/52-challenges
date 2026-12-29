/** The two screens for when the app cannot carry on: the phone cannot save, or a screen crashed. */
import { Component, useState, type ReactNode } from 'react'
import { reportError } from '../../monitoring'
import { useUpdate } from '../../pwa'
import { loadDevice, useDevice, type StorageProblem } from '../../store'
import { Button, Screen } from '../../ui'
import { FILE_WARNING, saveBackup } from './Backup'
import { ENTRY_LEFT, Erase } from './Erase'
import { t } from '../../i18n'

export function StorageProblemScreen({ problem }: { problem: StorageProblem }) {
  const last = useDevice()?.lastBackupAt
  const [message, setMessage] = useState<string>()
  const full = problem === 'full'

  async function save() {
    try {
      if (await saveBackup(last)) setMessage(t('Your backup file is ready.'))
    } catch {
      setMessage(t('The backup file couldn’t be made either.'))
    }
  }

  return (
    <Screen title={t('Your phone can’t save')}>
      {full ? (
        <>
          <p>{t('There’s no room left, so your last change wasn’t saved.')}</p>
          <p>{t('Free some space on your phone, for example by removing photos or apps you don’t use. Then try again.')}</p>
          <p>{t('You can save a backup file of what’s already here.')}</p>
        </>
      ) : (
        <>
          <p>{t('This browser isn’t letting the app keep anything, so your last change wasn’t saved.')}</p>
          <p>
            {t('This often happens in a private window, or when the browser is set to block website data. Open the app in a normal window, or allow website data for it, then try again.')}
          </p>
        </>
      )}
      <Button onClick={() => location.reload()}>{t('Try again')}</Button>
      {full && (
        <Button variant="outline" onClick={() => void save()}>
          {t('Save a backup')}
        </Button>
      )}
      {full && <p className="ui-quiet">{t(FILE_WARNING)}</p>}
      <p role="status">{message}</p>
    </Screen>
  )
}

function CrashScreen() {
  // Also switches to a waiting new version, which may hold the fix.
  const { apply } = useUpdate()
  const [message, setMessage] = useState<string>()

  async function save() {
    try {
      // Read here: the screen that crashed cannot be trusted to have it.
      if (await saveBackup((await loadDevice()).lastBackupAt)) setMessage(t('Your backup file is ready.'))
    } catch {
      setMessage(t('The backup file couldn’t be made. Reload the app and try again.'))
    }
  }

  return (
    <Screen title={t('Something went wrong')}>
      <p>{t('The app hit a fault and can’t show this screen. It isn’t anything you did.')}</p>
      <p>{t('Your data is still on this phone. Reloading usually helps, and you can save a backup file first.')}</p>
      <Button onClick={apply}>{t('Reload')}</Button>
      <Button variant="outline" onClick={() => void save()}>
        {t('Save a backup')}
      </Button>
      <p className="ui-quiet">{t(FILE_WARNING)}</p>
      <p role="status">{message}</p>
      <p>{t('If it keeps happening, you can erase everything and start again.')}</p>
      <Erase onErased={(removed) => (removed ? apply() : setMessage(t(ENTRY_LEFT)))} />
    </Screen>
  )
}

/** Keeps a crash in any screen from leaving a white page. The fault is reported only with consent (D56). */
export class CrashGuard extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }
  static getDerivedStateFromError() {
    return { crashed: true }
  }
  componentDidCatch(error: unknown) {
    reportError(error)
  }
  render() {
    return this.state.crashed ? <CrashScreen /> : this.props.children
  }
}
