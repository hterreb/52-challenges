/** The last step of set-up (D23): the weeks are filled as far as the cards go (D93), so one tap keeps them. */
import { useEffect, useState } from 'react'
import { useNav } from '../../nav'
import { Button, Sheet, SuitIcon } from '../../ui'
import { SUITS } from '../cards/text'
import { EmptyWeeks } from '../choose/EmptyWeeks'
import { Rows } from '../choose/rows'
import { longDate, shortDate } from '../choose/text'
import { usePlan } from '../choose/usePlan'
import { t, tr } from '../../i18n'

/** The plan is ready at once. This is only for the moment, so it is short, and nobody who asked for less motion gets it (D74). */
const GENERATING_MS = 1500
const lessMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

export function PlanSheet({ fresh = false }: { fresh?: boolean }) {
  const { close, open } = useNav()
  const [generating, setGenerating] = useState(() => fresh && !lessMotion())
  useEffect(() => {
    const timer = setTimeout(() => setGenerating(false), GENERATING_MS)
    return () => clearTimeout(timer)
  }, [])
  const plan = usePlan()
  // Set up on a Monday, the first card runs already and leads the list.
  const running =
    plan && !plan.year.coming.some((w) => w.week === plan.thisMonday) ? plan.today.cards.find((c) => c.canSwap) : undefined
  const cards = plan
    ? [
        ...(running ? [{ week: plan.thisMonday, challenge: running.challenge }] : []),
        ...plan.year.coming,
      ]
    : []

  if (generating) {
    return (
      <Sheet title={t('Plan your year')} onClose={close}>
        <div className="su-generating">
          <div className="su-deck" aria-hidden="true">
            {SUITS.map((suit) => (
              <span key={suit}>
                <SuitIcon suit={suit} />
              </span>
            ))}
          </div>
          <p role="status">{t('Generating your {n} challenges …', { n: cards.length || 52 })}</p>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet title={t('Plan your year')} onClose={close}>
      {plan?.year.emptyWeeks ? (
        <EmptyWeeks view={plan.year} />
      ) : (
        <p>{t('Every week to the end of {year} has a card. Keep them, or tap any week to change it.', { year: plan?.year.year ?? t('the year') })}</p>
      )}
      <Rows
        rows={cards.map(({ week, challenge }, i) => ({
          id: week,
          card: challenge,
          title: tr(challenge.title),
          sub: t('Week {week} · {date}', { week: plan!.weekNo(week), date: i === 0 ? longDate(week) : shortDate(week) }),
          onClick: () => open('week', week),
        }))}
      />
      <div className="ui-grow" />
      <div className="ch-foot">
        <p className="ui-quiet">{t('You can change everything later.')}</p>
        <Button onClick={close}>{t('Use this plan')}</Button>
        <Button variant="quiet" onClick={() => open('own')}>
          {t('Write your own card')}
        </Button>
      </div>
    </Sheet>
  )
}
