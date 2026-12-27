import { useState } from 'react'
import { useNav } from '../../nav'
import { deleteFromServer, disableSync, enableSync, syncNow, type EnableResult } from '../../net/sync'
import { useDevice } from '../../store'
import type { SyncProblem } from '../../domain/types'
import { Button, CheckRow, Field, Sheet } from '../../ui'

const PROBLEMS: Record<SyncProblem, string> = {
  off: 'The server has sync switched off. Everything stays safe on this phone.',
  unreachable: 'The server can’t be reached. Your changes are saved on this phone and sent later.',
  stale: 'The server sent an older copy than before, so it was not used.',
  deleted: 'The copy on the server was deleted. Turn sync off, then on again to make a new one.',
  unreadable: 'The copy on the server could not be read, so it was not used.',
  tooLarge: 'There is too much to sync. Save a backup file instead.',
}

const ENABLE: Record<NonNullable<EnableResult>, string> = {
  ...PROBLEMS,
  badCode: 'That code has a mistake in it. Please check each group.',
  notFound: 'Nothing is stored under that code. Check it on your other phone.',
}

export function SyncSheet() {
  const { close, open, toast } = useNav()
  const sync = useDevice()?.sync
  const [agreed, setAgreed] = useState(false)
  const [typed, setTyped] = useState('')
  const [show, setShow] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string>()

  const attempt = async (job: () => Promise<string | void>) => {
    setMessage(undefined)
    setBusy(true)
    try {
      setMessage((await job()) || undefined)
    } catch {
      setMessage('That did not work. Please try again.')
    }
    setBusy(false)
  }
  const turnOn = (code?: string) =>
    attempt(async () => {
      const problem = await enableSync(code)
      // Some problems leave sync on, and then the sheet shows them itself.
      if (!problem) toast('Sync is on.')
      else return ENABLE[problem]
    })

  const privacy = (
    <Button variant="quiet" onClick={() => open('privacy')}>
      Read the privacy text
    </Button>
  )
  const error = message && <p role="alert">{message}</p>

  return (
    <Sheet title="Private sync" onClose={close}>
      {!sync ? (
        <div className="ui-stackv">
          <p>Keep your phones in step. Everything is locked on this phone before it is sent, so nobody running the service can read it.</p>
          <p className="ui-quiet">You get a long code instead of an account. If you lose it, nobody can get it back.</p>
          <CheckRow
            label="I agree to a locked copy of my data on the server"
            hint="It includes my challenges, journal and friends’ names, and can reveal my religious faith and my health."
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          {privacy}
          <Button disabled={!agreed || busy} onClick={() => void turnOn()}>
            Turn on sync
          </Button>
          <Field
            label="Code from your other phone"
            hint="Only if sync is already on there."
            value={typed}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setTyped(e.target.value)}
          />
          <Button variant="outline" disabled={!agreed || busy || !typed.trim()} onClick={() => void turnOn(typed)}>
            Use this code
          </Button>
          {error}
        </div>
      ) : (
        <div className="ui-stackv">
          <p>
            Sync is on.{' '}
            {sync.lastSyncAt
              ? `Last synced ${new Date(sync.lastSyncAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.`
              : 'Nothing has been sent yet.'}
          </p>
          {sync.problem ? <p className="cn-error">{PROBLEMS[sync.problem]}</p> : sync.pending && <p>Saved on this phone, waiting to be sent.</p>}
          {show ? (
            <>
              <p className="cn-code" aria-label="Your code">
                {sync.code.split('-').map((group, i) => (
                  <span key={i}>{group}</span>
                ))}
              </p>
              <p className="ui-quiet">Type it on your other phone. Anyone with this code can read your data, so keep it to yourself.</p>
              <Button
                variant="outline"
                onClick={() => void attempt(() => navigator.clipboard.writeText(sync.code).then(() => toast('Code copied.')))}
              >
                Copy code
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => setShow(true)}>
              Show my code
            </Button>
          )}
          <Button disabled={busy || sync.problem === 'deleted'} onClick={() => void attempt(async () => void (await syncNow()))}>
            Sync now
          </Button>
          {confirm ? (
            <>
              <p>This deletes the copy on the server and turns sync off. What is on your phones stays.</p>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void attempt(async () => {
                    if (!(await deleteFromServer())) return 'The server can’t be reached, so nothing was deleted. Please try again.'
                    setConfirm(false)
                    setAgreed(false)
                    toast('Deleted from the server.')
                  })
                }
              >
                Yes, delete it
              </Button>
              <Button variant="quiet" onClick={() => setConfirm(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  void attempt(async () => {
                    await disableSync()
                    setAgreed(false)
                    setShow(false)
                  })
                }
              >
                Turn off sync
              </Button>
              <p className="ui-quiet">
                Turning it off removes the code from this phone. The copy on the server stays until it has not been used for 12 months. To
                remove it now, delete it first.
              </p>
              <Button variant="quiet" onClick={() => setConfirm(true)}>
                Delete from the server
              </Button>
            </>
          )}
          {privacy}
          {error}
        </div>
      )}
    </Sheet>
  )
}
