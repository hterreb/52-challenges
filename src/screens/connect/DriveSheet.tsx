/** “Google Drive backup” (D87): off until the person agrees to a copy in the cloud and signs in at Google. */
import { useEffect, useState } from 'react'
import type { DriveProblem } from '../../domain/types'
import { useNav } from '../../nav'
import { driveSignIn, fetchFromDrive, saveToDrive, signInResult, turnOffDrive, type SignInProblem } from '../../net/drive'
import { useAppState, useDevice } from '../../store'
import { Button, CheckRow, Notice, Sheet, Waiting } from '../../ui'
import { ChoosePassword, LoadBackup } from '../settings/Backup'
import { locale, t, type Text } from '../../i18n'

const PROBLEMS: Record<Exclude<DriveProblem, 'other'>, Text> = {
  ended: 'Google no longer gives this app access, so nothing new is saved. Connect again to carry on.',
  unreachable: 'Google Drive can’t be reached. Everything stays safe on this phone, and the app tries again by itself.',
  full: 'Your Google Drive has no space left, so nothing new is saved. Make some room, then tap “Save now”.',
}
const SIGN_IN: Record<SignInProblem, Text> = {
  cancelled: 'Google Drive isn’t connected. You can try again at any time.',
  refused: 'The sign-in at Google didn’t work. Please try again.',
  strange: 'The sign-in didn’t come back to this app. Please try again here.',
}

const moment = (at: number) => new Date(at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })

/** Google’s page can take seconds to open. This ends only if the person comes back to this same page, or if nothing opens. */
const openGoogle = async () => {
  location.assign(await driveSignIn())
  await new Promise((done) => {
    addEventListener('pageshow', done, { once: true })
    setTimeout(done, 20_000)
  })
}

async function source() {
  const got = await fetchFromDrive()
  if (typeof got === 'object') return got
  return t(got === 'nothing' || got === 'other' ? 'There’s no backup in this Google Drive yet.' : PROBLEMS[got])
}

export function DriveSheet() {
  const { close, open, toast } = useNav()
  const device = useDevice()
  const state = useAppState()
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState<'signIn' | 'google' | 'save' | 'off'>()
  const [choosing, setChoosing] = useState(false)
  const [message, setMessage] = useState<string>()

  const attempt = async (step: typeof busy, job: () => Promise<string | void>) => {
    setMessage(undefined)
    setBusy(step)
    try {
      setMessage((await job()) || undefined)
    } catch {
      setMessage(t('That did not work. Please try again.'))
    }
    setBusy(undefined)
  }
  useEffect(() => {
    const ended = signInResult()
    if (ended) void attempt('signIn', async () => ended.then((problem) => problem && t(SIGN_IN[problem])))
  }, [])

  const { drive, backupLock } = device ?? {}
  const startOn = state?.settings.startOn
  const connect = () => void attempt('google', openGoogle)
  const save = (how: 'asked' | 'replace') => void attempt('save', () => saveToDrive(how))
  const opening = busy === 'google' && t('Opening Google …')
  const saving = busy === 'save' && t('Saving …')

  const off = () => (
    <>
      <p>{t('The app keeps one backup in your own Google Drive and renews it while you use the app. On a new phone, you load it from there.')}</p>
      <Notice title={t('This stores everything in the cloud')}>
        <p>
          {t('All your information goes to Google’s servers: your challenges, your journal, and the names and phone numbers of your people. It can reveal your religious faith and your health.')}
        </p>
        <p>{t('The app locks the file with your backup password first, so Google can’t read it. If you forget the password, nobody can open it.')}</p>
      </Notice>
      <CheckRow label={t('I agree to store all my information in my Google Drive')} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
      <Button disabled={!agreed || !!busy} busy={opening} onClick={connect}>
        {t('Connect Google Drive')}
      </Button>
      <p className="ui-quiet">{t('You sign in at Google and then come back here. The app sees only the file it makes, nothing else in your Drive.')}</p>
    </>
  )

  const other = () => (
    <Notice
      title={t('There’s already a backup in your Drive')}
      actions={
        <Button variant="outline" disabled={!!busy} busy={saving} onClick={() => (backupLock ? save('replace') : setChoosing(true))}>
          {t('Replace it with what’s on this phone')}
        </Button>
      }
    >
      <p>{t('It’s from {date} and wasn’t saved by this phone. Until you choose, nothing is saved there.', { date: moment(drive!.otherAt!) })}</p>
    </Notice>
  )

  const on = () => {
    const { problem, lastSavedAt } = drive!
    // Before set-up there is nothing to save, only something to load.
    if (!startOn) {
      if (problem === 'other') return <p>{t('There’s a backup from {date} in your Drive.', { date: moment(drive!.otherAt!) })}</p>
      return <p>{problem ? t(PROBLEMS[problem]) : t('There’s no backup in this Google Drive yet.')}</p>
    }
    if (choosing && !backupLock) return <ChoosePassword onCancel={() => setChoosing(false)} onLock={() => save('replace')} />
    if (problem === 'other') return other()
    if (!backupLock) return <ChoosePassword onCancel={close} onLock={() => save('asked')} />
    return (
      <>
        <p>
          {t('Google Drive backup is on.')} {lastSavedAt ? t('Last saved {date}.', { date: moment(lastSavedAt) }) : t('Nothing has been saved yet.')}
        </p>
        {problem && <p className="cn-error">{t(PROBLEMS[problem])}</p>}
        {problem === 'ended' ? (
          <Button disabled={!!busy} busy={opening} onClick={connect}>
            {t('Connect again')}
          </Button>
        ) : (
          <Button disabled={!!busy} busy={saving} onClick={() => save('asked')}>
            {t('Save now')}
          </Button>
        )}
      </>
    )
  }

  if (busy === 'signIn') {
    return (
      <Sheet title={t('Google Drive backup')} onClose={close}>
        <p className="cn-waiting" role="status">
          <Waiting>{drive?.permission ? t('Looking for your backup …') : t('Connecting to Google Drive …')}</Waiting>
        </p>
      </Sheet>
    )
  }
  return (
    <Sheet title={t('Google Drive backup')} onClose={close}>
      <div className="ui-stackv">
        {device && state && (drive?.permission ? on() : off())}
        {drive?.permission && (
          <>
            {(drive.file || drive.problem === 'other') && <LoadBackup source={source} />}
            <Button
              variant="outline"
              disabled={!!busy}
              busy={busy === 'off' && t('One moment …')}
              onClick={() =>
                void attempt('off', async () => {
                  await turnOffDrive()
                  setAgreed(false)
                  toast(t('Google Drive backup is off.'))
                })
              }
            >
              {t('Turn off')}
            </Button>
            <p className="ui-quiet">
              {t('The file stays in your Drive until you delete it there. To take back the permission as well, remove this app in your Google Account, under the connections to other apps.')}
            </p>
          </>
        )}
        <Button variant="quiet" onClick={() => open('privacy')}>
          {t('Read the privacy text')}
        </Button>
        {message && <p role="alert">{message}</p>}
      </div>
    </Sheet>
  )
}
