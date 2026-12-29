import { useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, localDate } from '../../domain/engine/dates'
import type { AppState, Instant } from '../../domain/types'
import { useNav } from '../../nav'
import {
  createBackup, readBackup, restoreBackup, saveDevice, useDevice, useNow,
  type BackupContents, type BackupProblem,
} from '../../store'
import { useInstall } from '../../pwa'
import { Button, Notice } from '../../ui'
import { MoveToApp } from '../setup/Install'
import './settings.css'

const REFUSALS: Record<BackupProblem, string> = {
  tooLarge: 'That file is too big to be a backup.',
  unreadable: 'That file couldn’t be read. Choose a backup file saved by this app.',
  notABackup: 'That file isn’t a backup from this app.',
  preview: 'This file comes from the preview of the app, which stored its data in another way. It can’t be loaded.',
  newerFormat: 'That backup was made by a newer version of the app. Update the app, then load it again.',
  damaged: 'Parts of that file are damaged, so nothing was loaded. Try another backup.',
}
const UNCHANGED = ' What’s on your phone hasn’t changed.'

export const FILE_WARNING = 'Anyone who has the file can read it, journal entries too.'

const day = (at: Instant) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(at)

/** Share sheet where files can be shared, otherwise a download. False if the person closed the share sheet. */
async function handOver(blob: Blob, filename: string): Promise<boolean> {
  const file = new File([blob], filename, { type: blob.type })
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

export async function saveBackup(lastBackupAt?: Instant): Promise<boolean> {
  const { blob, filename } = await createBackup()
  const saved = await handOver(blob, filename)
  // Nothing left the app, so the date of the last backup stays as it was.
  if (!saved) await saveDevice({ lastBackupAt }).catch(() => {})
  return saved
}

function summary(data: AppState) {
  const count = (list: { deleted?: true }[], one: string, many = `${one}s`) => {
    const n = list.filter((r) => !r.deleted).length
    return `${n} ${n === 1 ? one : many}`
  }
  return [
    // The rows name every week with something in it. `weeks` holds only those that were looked back on.
    count([...new Map(data.runWeeks.filter((r) => !r.deleted).map((r) => [r.weekId, r])).values()], 'week'),
    count(data.runs.filter((r) => r.state !== 'finished'), 'card on the go or kept', 'cards on the go or kept'),
    count(data.checkIns, 'check-in'),
    count(data.own, 'card of your own', 'cards of your own'),
    // Parts of a later release show only where the file holds some (D43).
    ...[count(data.people, 'person', 'people'), count(data.outings, 'outing')].filter((line) => !line.startsWith('0 ')),
  ]
}

type Pending = { file: File; contents: Extract<BackupContents, { ok: true }> }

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

/** Load a file: check it, show what is in it, and replace only after a second tap. */
export function LoadBackup() {
  const { goTo, toast } = useNav()
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<Pending>()
  const [problem, setProblem] = useState<string>()

  async function choose(file: File) {
    setProblem(undefined)
    setPending(undefined)
    try {
      const contents = await readBackup(file)
      if (contents.ok) setPending({ file, contents })
      else setProblem(REFUSALS[contents.reason] + UNCHANGED)
    } catch {
      setProblem(REFUSALS.unreadable + UNCHANGED)
    }
  }

  async function replace() {
    try {
      const result = await restoreBackup(pending!.file)
      if (!result.ok) {
        setProblem(REFUSALS[result.reason] + UNCHANGED)
        setPending(undefined)
        return
      }
      goTo('today')
      toast('Your backup is loaded.')
    } catch {
      setProblem('The backup couldn’t be saved on this phone.' + UNCHANGED)
    }
  }

  const made = pending?.contents.createdAt && Date.parse(pending.contents.createdAt)
  return (
    <>
      <Button variant="outline" onClick={() => input.current!.click()}>
        Load a backup
      </Button>
      <input
        ref={input}
        className="ui-sr"
        type="file"
        accept="text/plain,.txt,application/json,.json"
        aria-label="Backup file"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void choose(file)
        }}
      />
      {pending && (
        <Notice
          title="Replace what’s on this phone?"
          actions={[
            <Button key="yes" variant="outline" onClick={() => void replace()}>
              Replace with this backup
            </Button>,
            <Button key="no" variant="outline" onClick={() => setPending(undefined)}>
              Keep what I have
            </Button>,
          ]}
        >
          <p>{made ? `This backup was made on ${day(made)}. It holds:` : 'This backup holds:'}</p>
          <ul>
            {summary(pending.contents.data).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>Everything on this phone now is replaced by it.</p>
        </Notice>
      )}
      {problem && <p role="alert">{problem}</p>}
    </>
  )
}

export function Backup({ startOn, children }: { startOn?: string; children: ReactNode }) {
  const device = useDevice()
  const at = useNow()
  const [message, setMessage] = useState<string>()
  const { state: install } = useInstall()
  const kept = useProtected(install === 'installed')
  const last = device?.lastBackupAt
  // 30 days since the last file, or since the first week if there is none.
  const since = last ? localDate(new Date(last)) : startOn
  const old = since !== undefined && addDays(since, 30) < localDate(at)

  async function save() {
    setMessage(undefined)
    try {
      if (await saveBackup(last)) setMessage('Your backup file is ready. Keep it somewhere safe.')
    } catch {
      setMessage('The backup file couldn’t be made. Please try again.')
    }
  }

  return (
    <>
      <section className="ui-stackv" aria-labelledby="st-backup">
        <h3 id="st-backup">Backup</h3>
        <p>Everything stays on this phone. A backup file brings it to a new one. You can keep it in Google Drive, iCloud or anywhere you like.</p>
        <p>{last ? `Last backup: ${day(last)}.` : 'No backup yet.'}</p>
        {old && <p className="ui-quiet">It’s been more than 30 days. A new one only takes a moment.</p>}
        <Button onClick={() => void save()}>Save a backup</Button>
        <p className="ui-quiet">{FILE_WARNING}</p>
        <p role="status">{message}</p>
        <LoadBackup />
        {kept !== undefined && (
          <p>{kept ? 'This phone protects the app’s data.' : 'This phone may clear the app’s data if it runs out of space.'}</p>
        )}
        {children}
      </section>
      {(install === 'iosSafari' || install === 'iosOther') && <MoveToApp safari={install === 'iosSafari'} />}
    </>
  )
}
