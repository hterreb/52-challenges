import { useState } from 'react'
import { useNav } from '../../nav'
import { deleteFromServer, disableSync, enableSync, syncNow, type EnableResult } from '../../net/sync'
import { useDevice } from '../../store'
import type { SyncProblem } from '../../domain/types'
import { Button, CheckRow, Field, Sheet } from '../../ui'
import { locale, t, type Text } from '../../i18n'

const PROBLEMS: Record<SyncProblem, Text> = {
  off: 'The server has sync switched off. Everything stays safe on this phone.',
  unreachable: 'The server can’t be reached. Your changes are saved on this phone and sent later.',
  stale: 'The server sent an older copy than before, so it was not used.',
  deleted: 'The copy on the server was deleted. Turn sync off, then on again to make a new one.',
  unreadable: 'The copy on the server could not be read, so it was not used.',
  tooLarge: 'There is too much to sync. Save a backup file instead.',
  full: 'The server has no room for a new copy right now. Everything stays safe on this phone.',
}

const ENABLE: Record<NonNullable<EnableResult>, Text> = {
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
  const [busy, setBusy] = useState<'on' | 'code' | 'now' | 'delete' | 'other'>()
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
  const waiting = (step: typeof busy) => busy === step && t('One moment …')
  const turnOn = (code?: string) =>
    attempt(code === undefined ? 'on' : 'code', async () => {
      const problem = await enableSync(code)
      // Some problems leave sync on, and then the sheet shows them itself.
      if (!problem) toast(t('Sync is on.'))
      else return t(ENABLE[problem])
    })

  const privacy = (
    <Button variant="quiet" onClick={() => open('privacy')}>
      {t('Read the privacy text')}
    </Button>
  )
  const error = message && <p role="alert">{message}</p>

  return (
    <Sheet title={t('Private sync')} onClose={close}>
      {!sync ? (
        <div className="ui-stackv">
          <p>{t('Keep your phones in step. Everything is locked on this phone before it is sent, so nobody running the service can read it.')}</p>
          <p className="ui-quiet">{t('You get a long code instead of an account. If you lose it, nobody can get it back.')}</p>
          <CheckRow
            label={t('I agree to a locked copy of my data on the server')}
            hint={t('It includes my challenges, my journal, and the names and phone numbers of my people, and can reveal my religious faith and my health.')}
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          {privacy}
          <Button disabled={!agreed || !!busy} busy={waiting('on')} onClick={() => void turnOn()}>
            {t('Turn on sync')}
          </Button>
          <Field
            label={t('Code from your other phone')}
            hint={t('Only if sync is already on there.')}
            value={typed}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setTyped(e.target.value)}
          />
          <Button variant="outline" disabled={!agreed || !!busy || !typed.trim()} busy={waiting('code')} onClick={() => void turnOn(typed)}>
            {t('Use this code')}
          </Button>
          {error}
        </div>
      ) : (
        <div className="ui-stackv">
          <p>
            {t('Sync is on.')}{' '}
            {sync.lastSyncAt
              ? t('Last synced {date}.', { date: new Date(sync.lastSyncAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) })
              : t('Nothing has been sent yet.')}
          </p>
          {sync.problem ? <p className="cn-error">{t(PROBLEMS[sync.problem])}</p> : sync.pending && <p>{t('Saved on this phone, waiting to be sent.')}</p>}
          {show ? (
            <>
              <p className="cn-code" aria-label={t('Your code')}>
                {sync.code.split('-').map((group, i) => (
                  <span key={i}>{group}</span>
                ))}
              </p>
              <p className="ui-quiet">{t('Type it on your other phone. Anyone with this code can read your data, so keep it to yourself.')}</p>
              <Button
                variant="outline"
                onClick={() => void attempt('other', () => navigator.clipboard.writeText(sync.code).then(() => toast(t('Code copied.'))))}
              >
                {t('Copy code')}
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => setShow(true)}>
              {t('Show my code')}
            </Button>
          )}
          <Button disabled={!!busy || sync.problem === 'deleted'} busy={waiting('now')} onClick={() => void attempt('now', async () => void (await syncNow()))}>
            {t('Sync now')}
          </Button>
          {confirm ? (
            <>
              <p>{t('This deletes the copy on the server and turns sync off. What is on your phones stays.')}</p>
              <Button
                variant="outline"
                disabled={!!busy}
                busy={waiting('delete')}
                onClick={() =>
                  void attempt('delete', async () => {
                    if (!(await deleteFromServer())) return t('The server can’t be reached, so nothing was deleted. Please try again.')
                    setConfirm(false)
                    setAgreed(false)
                    toast(t('Deleted from the server.'))
                  })
                }
              >
                {t('Yes, delete it')}
              </Button>
              <Button variant="quiet" onClick={() => setConfirm(false)}>
                {t('Keep it')}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  void attempt('other', async () => {
                    await disableSync()
                    setAgreed(false)
                    setShow(false)
                  })
                }
              >
                {t('Turn off sync')}
              </Button>
              <p className="ui-quiet">
                {t('Turning it off removes the code from this phone. The copy on the server stays until it has not been used for 12 months. To remove it now, delete it first.')}
              </p>
              <Button variant="quiet" onClick={() => setConfirm(true)}>
                {t('Delete from the server')}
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
