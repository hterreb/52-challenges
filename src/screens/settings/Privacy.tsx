import { useNav } from '../../nav'
import { Notice, Sheet } from '../../ui'

export function PrivacySheet() {
  const { close } = useNav()
  return (
    <Sheet title="Privacy" onClose={close}>
      <Notice title="Draft">This text still needs a legal review.</Notice>
      <p>Everything stays on your phone unless you turn something on. There’s no account, no ads and no trackers.</p>

      <h3>On this phone</h3>
      <p>
        Your challenges, check-ins and journal entries, the names and numbers of people you add, your outings and your
        settings. The app doesn’t add a password or encryption of its own, so anyone who can open your phone can read
        them.
      </p>

      <h3>Backup files you save</h3>
      <p>
        A backup file holds all of that, apart from the settings that belong to this phone only, such as theme and
        reminders. It isn’t encrypted. Keep it somewhere only you can reach.
      </p>

      <h3>Reminders, only if you turn them on</h3>
      <p>
        The reminder server keeps your phone’s push address, the times you chose and your time zone. It never gets a
        challenge name. It sends an empty message through your browser maker’s push service, and your phone writes the
        words.
      </p>

      <h3>Usage counts, only if you agree</h3>
      <p>
        Plain daily totals, such as how often a card is swapped. No ID, no names and nothing you wrote. A card of your
        own is counted only as “own”.
      </p>

      <h3>Private sync, only if you turn it on</h3>
      <p>
        Your data is encrypted on your phone before it leaves. The server keeps only the encrypted copy, so whoever runs
        it can’t read it. A copy that isn’t used for 12 months is deleted.
      </p>

      <h3>The website itself</h3>
      <p>
        The app is served by Cloudflare. As with any website, it sees your internet address when the app loads or talks
        to it. The address is used to limit too many requests. The app keeps no log of requests.
      </p>

      <h3>Sensitive things</h3>
      <p>
        Some cards can say something about your health or beliefs, such as alcohol, smoking, fasting, sleep or prayer.
        That is why they stay on your phone. Your answer to a safety check is never saved. If a check puts a card away,
        only the fact that it’s hidden is kept.
      </p>

      <h3>Removing your data</h3>
      <p>
        “Erase everything” in Settings removes the data from this phone and stops reminders to it. It doesn’t remove
        backup files you saved, or a copy kept by private sync.
      </p>
    </Sheet>
  )
}
