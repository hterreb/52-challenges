import { useEffect, useRef, useState, type ReactNode, type SubmitEvent } from 'react'
import { addDays, localDate } from '../../domain/engine/dates'
import type { AppState, BackupLock, Instant } from '../../domain/types'
import { useNav } from '../../nav'
import {
  createBackup, loadDevice, newLock, now, readBackup, restoreBackup, saveDevice, useDevice, useNow,
  type BackupContents, type BackupProblem,
} from '../../store'
import { useInstall } from '../../pwa'
import { Button, Field, Notice } from '../../ui'
import { MoveToApp } from '../setup/Install'
import { locale, t, tn, type Text } from '../../i18n'
import './settings.css'

const REFUSALS: Record<BackupProblem, Text> = {
  tooLarge: 'That file is too big to be a backup.',
  unreadable: 'That file couldn’t be read. Choose a backup file saved by this app.',
  notABackup: 'That file isn’t a backup from this app.',
  preview: 'This file comes from the preview of the app, which stored its data in another way. It can’t be loaded.',
  newerFormat: 'That backup was made by a newer version of the app. Update the app, then load it again.',
  damaged: 'Parts of that file are damaged, so nothing was loaded. Try another backup.',
  locked: 'That file is locked with a password.',
  wrongPassword: 'That password doesn’t open this file.',
}
const UNCHANGED: Text = 'What’s on your phone hasn’t changed.'
const unchanged = (reason: Text) => `${t(reason)} ${t(UNCHANGED)}`

const SHORTEST_PASSWORD = 10

const day = (at: Instant) =>
  new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(at)

/** Share sheet where files can be shared, otherwise a download. False if the person closed the share sheet. */
async function handOver(blob: Blob, filename: string): Promise<boolean> {
  // Chrome and its relatives share only endings they know, and say so only after the tap. So there the file ends in .txt (D84).
  const shared = 'userAgentData' in navigator ? `${filename}.txt` : filename
  const file = new File([blob], shared, { type: blob.type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (error) {
      if ((error as Error).name === 'AbortError') return false
      // Some browsers refuse to share this kind of file. Download it instead.
    }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  return true
}

/** Makes the lock for the backup files. Asked twice, because nobody can reset it. */
export function ChoosePassword({ onLock, onCancel }: { onLock: (lock: BackupLock) => void; onCancel: () => void }) {
  const [first, setFirst] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string>()

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (first.length < SHORTEST_PASSWORD) return setProblem(t('Use at least {n} characters.', { n: SHORTEST_PASSWORD }))
    if (first !== again) return setProblem(t('The two passwords aren’t the same.'))
    setProblem(undefined)
    setBusy(true)
    try {
      const lock = await newLock(first)
      // A full phone cannot keep it, but must still be able to hand out the file.
      await saveDevice({ backupLock: lock }).catch(() => {})
      onLock(lock)
    } catch {
      setProblem(t('That did not work. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <form className="ui-stackv" noValidate onSubmit={(e) => void submit(e)}>
      <b>{t('Choose a password for your backups')}</b>
      <p>{t('It locks the file, so only you can open it. Nobody can reset it, not even us. Keep it in your password manager, or write it down.')}</p>
      <Field
        label={t('Password')}
        hint={t('At least {n} characters. Three or four words are easy to remember.', { n: SHORTEST_PASSWORD })}
        type="password"
        autoComplete="new-password"
        value={first}
        onChange={(e) => setFirst(e.target.value)}
      />
      <Field label={t('The same password again')} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      {problem && <p role="alert">{problem}</p>}
      <Button type="submit" busy={busy && t('One moment …')}>
        {t('Use this password')}
      </Button>
      <Button variant="quiet" onClick={onCancel}>
        {t('Cancel')}
      </Button>
    </form>
  )
}

/**
 * “Save a backup”. The first time it asks for a password. Saving takes a second tap then, because the share sheet opens only
 * right after one. `canChange` offers another password.
 */
export function SaveBackup({ variant, canChange }: { variant?: 'outline'; canChange?: boolean }) {
  const [asking, setAsking] = useState(false)
  // Newer than the one on the phone, or the only one if the phone cannot save.
  const [chosen, setChosen] = useState<BackupLock>()
  const [message, setMessage] = useState<string>()

  async function save() {
    setMessage(undefined)
    try {
      const device = await loadDevice()
      const lock = chosen ?? device.backupLock
      if (!lock) return setAsking(true)
      const { blob, filename } = await createBackup(lock)
      if (!(await handOver(blob, filename))) return
      // A full phone cannot note it, but must still be able to hand out the file.
      await saveDevice({ lastBackupAt: now().getTime() }).catch(() => {})
      setMessage(t('Your backup file is ready. Keep it somewhere safe.'))
    } catch {
      setMessage(t('The backup file couldn’t be made. Please try again.'))
    }
  }

  if (asking) {
    return (
      <ChoosePassword
        onCancel={() => setAsking(false)}
        onLock={(lock) => {
          setChosen(lock)
          setAsking(false)
          setMessage(t('Your password is set. Now save your backup.'))
        }}
      />
    )
  }
  return (
    <>
      <Button variant={variant} onClick={() => void save()}>
        {t('Save a backup')}
      </Button>
      <p className="ui-quiet">{t('The file is locked with your backup password. If you forget it, nobody can open the file.')}</p>
      <p role="status">{message}</p>
      {canChange && (
        <Button
          variant="quiet"
          onClick={() => {
            setMessage(undefined)
            setAsking(true)
          }}
        >
          {t('Change the backup password')}
        </Button>
      )}
    </>
  )
}

function summary(data: AppState) {
  const count = (list: { deleted?: true }[], one: Text, many: Text) => tn(list.filter((r) => !r.deleted).length, one, many)
  return [
    // The rows name every week with something in it. `weeks` holds only those that were looked back on.
    count([...new Map(data.runWeeks.filter((r) => !r.deleted).map((r) => [r.weekId, r])).values()], '1 week', '{n} weeks'),
    count(data.runs.filter((r) => r.state !== 'finished'), '1 card on the go or kept', '{n} cards on the go or kept'),
    count(data.checkIns, '1 check-in', '{n} check-ins'),
    count(data.own, '1 card of your own', '{n} cards of your own'),
    // Not everyone uses these, so they show only where the file holds some.
    ...[count(data.people, '1 person', '{n} people'), count(data.outings, '1 outing', '{n} outings')].filter((line) => !line.startsWith('0 ')),
  ]
}

type Pending = { file: Blob; contents: Extract<BackupContents, { ok: true }> }

/** Whether the phone keeps the data when space runs low (D45). `undefined` while asking. */
function useProtected(installed: boolean) {
  const [kept, setKept] = useState<boolean>()
  useEffect(() => {
    const ask = async () => {
      const storage = navigator.storage
      if (await storage?.persisted?.()) return true
      // Browsers are readiest to agree once the app is installed. In a tab, one may ask the person.
      return installed && (await storage?.persist?.()) === true
    }
    ask().then(setKept, () => setKept(false))
  }, [installed])
  return kept
}

/**
 * Load a file: check it, show what is in it, and replace only after a second tap. The person picks the file, unless `source`
 * brings it. A text from `source` says why there is none. `loaded` runs once the file is on the phone.
 */
export function LoadBackup({ source }: { source?: () => Promise<{ file: Blob; loaded: () => Promise<void> } | string> }) {
  const { goTo, toast } = useNav()
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Pending>()
  const [locked, setLocked] = useState<Blob>()
  const loaded = useRef<() => Promise<void>>(undefined)
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<string>()
  const [busy, setBusy] = useState<'file' | 'password' | 'replace'>()

  const during = async (step: typeof busy, job: Promise<void>) => {
    setBusy(step)
    await job
    setBusy(undefined)
  }

  async function choose(file: Blob, typed?: string) {
    setProblem(undefined)
    setPending(undefined)
    try {
      const contents = await readBackup(file, typed)
      const closed = !contents.ok && (contents.reason === 'locked' || contents.reason === 'wrongPassword')
      setLocked(closed ? file : undefined)
      if (!closed) setPassword('')
      if (contents.ok) setPending({ file, contents })
      else if (contents.reason !== 'locked') setProblem(unchanged(REFUSALS[contents.reason]))
    } catch {
      setProblem(unchanged(REFUSALS.unreadable))
    }
  }

  async function fetchFile() {
    setProblem(undefined)
    try {
      const got = await source!()
      if (typeof got === 'string') return setProblem(got)
      loaded.current = got.loaded
      await choose(got.file)
    } catch {
      setProblem(t('That did not work. Please try again.'))
    }
  }

  async function replace() {
    try {
      const result = await restoreBackup(pending!.file, pending!.contents.lock)
      if (!result.ok) {
        setProblem(unchanged(REFUSALS[result.reason]))
        setPending(undefined)
        return
      }
      await loaded.current?.()
      goTo('today')
      toast(t('Your backup is loaded.'))
    } catch {
      setProblem(unchanged('The backup couldn’t be saved on this phone.'))
    }
  }

  const made = pending?.contents.createdAt && Date.parse(pending.contents.createdAt)
  return (
    <>
      <Button
        variant="outline"
        busy={busy === 'file' && t('Loading …')}
        onClick={() => (source ? void during('file', fetchFile()) : input.current!.click())}
      >
        {source ? t('Load from Google Drive') : t('Load a backup')}
      </Button>
      <input
        ref={input}
        className="ui-sr"
        type="file"
        aria-label={t('Backup file')}
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void during('file', choose(file))
        }}
      />
      {locked && (
        <form
          className="ui-stackv"
          onSubmit={(e) => {
            e.preventDefault()
            void during('password', choose(locked, password))
          }}
        >
          <b>{t('This file is locked')}</b>
          <Field
            label={t('Its password')}
            hint={t('The one you chose when you saved it.')}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button type="submit" variant="outline" disabled={!password} busy={busy === 'password' && t('Opening …')}>
            {t('Open the file')}
          </Button>
        </form>
      )}
      {pending && (
        <Notice
          title={t('Replace what’s on this phone?')}
          actions={[
            <Button key="yes" variant="outline" busy={busy === 'replace' && t('Loading …')} onClick={() => void during('replace', replace())}>
              {t('Replace with this backup')}
            </Button>,
            <Button key="no" variant="outline" disabled={busy === 'replace'} onClick={() => setPending(undefined)}>
              {t('Keep what I have')}
            </Button>,
          ]}
        >
          <p>{made ? t('This backup was made on {date}. It holds:', { date: day(made) }) : t('This backup holds:')}</p>
          <ul>
            {summary(pending.contents.data).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>{t('Everything on this phone now is replaced by it.')}</p>
        </Notice>
      )}
      {problem && <p role="alert">{problem}</p>}
    </>
  )
}

/** `drive`: the way to the backup in Google Drive, where it is offered. */
export function Backup({ startOn, drive, children }: { startOn?: string; drive?: ReactNode; children: ReactNode }) {
  const device = useDevice()
  const at = useNow()
  const { state: install } = useInstall()
  const kept = useProtected(install === 'installed')
  const last = device?.lastBackupAt
  // 30 days since the last file, or since the first week if there is none.
  const since = last ? localDate(new Date(last)) : startOn
  const old = since !== undefined && addDays(since, 30) < localDate(at)

  return (
    <>
      <section className="ui-stackv" aria-labelledby="st-backup">
        <h2 id="st-backup">{t('Backup')}</h2>
        <p>{t('A backup file brings everything to a new phone. You can keep it in Google Drive, iCloud or anywhere you like.')}</p>
        <p>{last ? t('Last backup: {date}.', { date: day(last) }) : t('No backup yet.')}</p>
        {drive}
        {old && <p className="ui-quiet">{t('It’s been more than 30 days. A new one only takes a moment.')}</p>}
        <SaveBackup canChange={!!device?.backupLock} />
        <LoadBackup />
        {kept !== undefined && (
          <p>{kept ? t('This phone protects the app’s data.') : t('This phone may clear the app’s data if it runs out of space.')}</p>
        )}
        {children}
      </section>
      {(install === 'iosSafari' || install === 'iosOther') && <MoveToApp safari={install === 'iosSafari'} />}
    </>
  )
}
