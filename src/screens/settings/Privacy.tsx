import { useNav } from '../../nav'
import { REMINDER_EXPIRY_MONTHS } from '../../net/contract'
import { LONGEST_HOLIDAY } from '../../net/reminders'
import { Notice, Sheet } from '../../ui'

export function PrivacySheet() {
  const { close } = useNav()
  return (
    <Sheet title="Privacy" onClose={close}>
      <Notice title="Draft">This text still needs a legal review.</Notice>
      <p>Everything stays on your phone unless you turn something on. There’s no account and there are no trackers. A link in a tip opens only when you tap it. One marked “Ad” may earn us money.</p>

      <h3>On this phone</h3>
      <p>
        Your challenges, check-ins, journal entries, any names you write down, your pauses and your settings. The app
        doesn’t add a password or encryption of its own, so anyone who can open your phone can read them.
      </p>

      <h3>Backup files you save</h3>
      <p>
        A backup file holds all of that, apart from the settings that belong to this phone only, such as theme and
        reminders. It isn’t encrypted. Keep it somewhere only you can reach.
      </p>

      <h3>Reminders, only if you turn them on</h3>
      <p>The reminder server stores these things, and nothing you wrote:</p>
      <ul>
        <li>your phone’s push address</li>
        <li>up to four reminder times</li>
        <li>your time zone</li>
        <li>a “quiet until” date and time, when there is one</li>
        <li>when it will next send, and when the app last reached it</li>
        <li>on how many days in a row the push service refused a reminder, and the last of those days</li>
        <li>a random number for the entry, and a fingerprint of the key that lets your phone change it</li>
      </ul>
      <p>
        “Quiet until” is set when your day is done, during a pause and before your first card starts.
        The server gets the date and time, never the reason. Without a connection the change is sent later, so a reminder can
        still arrive.
      </p>
      <p>
        During a health pause with no end, or with an end more than {LONGEST_HOLIDAY} days away, the server holds no
        entry at all, and the app makes a new one when you open it after that.
      </p>
      <p>
        A reminder is an empty message through your browser maker’s push service, and your phone writes the words. The
        server never gets a challenge name.
      </p>
      <p>
        Turning reminders off or “Erase everything” deletes the entry. It is also deleted when the push service says
        your phone is gone or refuses reminders for three days in a row, and after {REMINDER_EXPIRY_MONTHS} months
        without hearing from the app. The database keeps a restore history, so a deleted entry stays in it for up to 30
        days more.
      </p>

      <h3>Usage counts, only if you agree</h3>
      <p>
        Plain daily totals, such as how often a card is swapped. The server stores the day, the name of the count and
        the number. No ID, no names and nothing you wrote. A card of your own is counted only as “own”. A card with a
        safety check about alcohol or fasting is never counted as hidden or swapped. The totals are kept, because
        nothing in them points to you.
      </p>

      <h3>Error reports</h3>
      <p>
        Our server reports its own faults to Sentry, in the EU. The app does so only if you turn on “Send error reports”,
        and through our server, so your phone never contacts Sentry.
      </p>
      <p>
        A report holds the kind of error, the place in the code, the app version and the browser. It never holds the error
        message, an address with an ID, a card, a text, a name or an IP address.
      </p>

      <h3>The website itself</h3>
      <p>
        The app is served by Cloudflare. As with any website, it sees your internet address when the app loads or talks
        to it. The address is used to limit too many requests. The app keeps no log of requests.
      </p>

      <h3>Sensitive things</h3>
      <p>
        Some cards can say something about your health or beliefs, such as alcohol, smoking, fasting, sleep or prayer.
        That is why they stay on your phone. Your answers in a safety check are never saved. If a check puts a card
        away, only the fact that it’s hidden is kept. If a card can go ahead, the app keeps the fact that the check is
        done, also in a backup file.
      </p>

      <h3>Removing your data</h3>
      <p>
        “Erase everything” in Settings removes the data from this phone, the reminder entry on the server and the
        permission to send to this phone. Without a connection it still erases the phone, and the server entry is
        deleted by itself: usually at the next reminder, and after {REMINDER_EXPIRY_MONTHS} months at the latest. It
        doesn’t remove backup files you saved.
      </p>
    </Sheet>
  )
}
