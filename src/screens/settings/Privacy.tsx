import { PRIVATE_SYNC } from '../../config'
import { useNav } from '../../nav'
import { canUseDrive } from '../../net/drive'
import { REMINDER_EXPIRY_MONTHS, SYNC_EXPIRY_MONTHS } from '../../net/contract'
import { LONGEST_HOLIDAY } from '../../net/reminders'
import { Notice, Sheet } from '../../ui'
import { t } from '../../i18n'

/** What private sync does (D78). Shown only where sync is offered. */
export function SyncPrivacy() {
  return (
    <>
      <h3>{t('Private sync, only if you agree')}</h3>
      <p>
        {t('Your phone locks a copy of your data with a code that only you have, and sends the locked copy to our server. We can’t open it. It holds your challenges, check-ins, journal, people with their phone numbers, outings, pauses and settings, so it can say something about your health or beliefs. The settings that belong to this phone only are not in it.')}
      </p>
      <p>{t('The server stores these things:')}</p>
      <ul>
        <li>{t('the locked copy')}</li>
        <li>{t('a random-looking number for it, and a fingerprint of the key that lets your phones change it')}</li>
        <li>{t('a version number, and when the copy was last used')}</li>
      </ul>
      <p>
        {t('You can stop at any time. “Delete from the server” removes the copy at once. A copy that no phone has used for {months} months is deleted by itself. The database keeps a restore history, so a deleted copy stays in it, still locked, for up to 30 days more.', { months: SYNC_EXPIRY_MONTHS })}
      </p>
    </>
  )
}

/** What the backup to Google Drive does (D87). Shown only where it is offered. */
function DrivePrivacy() {
  return (
    <>
      <h3>{t('Backup to Google Drive, only if you turn it on')}</h3>
      <p>
        {t('Your phone locks a copy of your data with your backup password and sends it straight to your own Google Drive. It holds all your information: your challenges, check-ins, journal, people with their phone numbers, outings, pauses and settings, so it can say something about your health or beliefs. Google stores the file but can’t open it. Google does see your account, your internet address, and the size and time of each backup, and its own privacy policy applies.')}
      </p>
      <p>
        {t('The app can see only the file it makes, nothing else in your Drive. Google’s permission for that is kept on this phone. Our server helps with the sign-in, because Google asks for a secret that must not be in the app. While you use the app, the permission passes through our server about once an hour. The server doesn’t store it, and never gets the file or your Google name.')}
      </p>
      <p>
        {t('Turning the backup off removes the permission from this phone. The file stays in your Drive until you delete it there, also after “Erase everything”, and Google may keep older versions for a time. You can take back the permission in your Google Account.')}
      </p>
    </>
  )
}

export function PrivacySheet() {
  const { close } = useNav()
  return (
    <Sheet title={t('Privacy')} onClose={close}>
      <Notice title={t('Draft')}>{t('This text still needs a legal review.')}</Notice>
      <p>{t('Everything stays on your phone unless you turn something on. There’s no account and there are no trackers. A link in a tip opens only when you tap it. One marked “Ad” may earn us money.')}</p>

      <h3>{t('On this phone')}</h3>
      <p>
        {t('Your challenges, check-ins, journal entries, the people and phone numbers you add, your outings, your pauses and your settings. The app doesn’t add a password or encryption of its own, so anyone who can open your phone can read them.')}
      </p>

      <h3>{t('Backup files you save')}</h3>
      <p>
        {t('A backup file holds all of that, apart from the settings that belong to this phone only, such as theme and reminders. It is encrypted with your backup password. The app keeps a key made from the password on this phone, so that you don’t have to type it each time, but not the password. Files from before 29 December 2026 aren’t encrypted.')}
      </p>

      <h3>{t('Reminders, only if you turn them on')}</h3>
      <p>{t('The reminder server stores these things, and nothing you wrote:')}</p>
      <ul>
        <li>{t('your phone’s push address')}</li>
        <li>{t('up to four reminder times')}</li>
        <li>{t('your time zone')}</li>
        <li>{t('a “quiet until” date and time, when there is one')}</li>
        <li>{t('when it will next send, and when the app last reached it')}</li>
        <li>{t('on how many days in a row the push service refused a reminder, and the last of those days')}</li>
        <li>{t('a random number for the entry, and a fingerprint of the key that lets your phone change it')}</li>
      </ul>
      <p>
        {t('“Quiet until” is set when your day is done, during a pause and before your first card starts. The server gets the date and time, never the reason. Without a connection the change is sent later, so a reminder can still arrive.')}
      </p>
      <p>
        {t('During a health pause with no end, or with an end more than {days} days away, the server holds no entry at all, and the app makes a new one when you open it after that.', { days: LONGEST_HOLIDAY })}
      </p>
      <p>
        {t('A reminder is an empty message through your browser maker’s push service, and your phone writes the words. The server never gets a challenge name.')}
      </p>
      <p>
        {t('Turning reminders off or “Erase everything” deletes the entry. It is also deleted when the push service says your phone is gone or refuses reminders for three days in a row, and after {months} months without hearing from the app. The database keeps a restore history, so a deleted entry stays in it for up to 30 days more.', { months: REMINDER_EXPIRY_MONTHS })}
      </p>

      {PRIVATE_SYNC && <SyncPrivacy />}

      {canUseDrive() && <DrivePrivacy />}

      <h3>{t('Usage counts, only if you agree')}</h3>
      <p>
        {t('Plain daily totals, such as how often a card is swapped. The server stores the day, the name of the count and the number. No ID, no names and nothing you wrote. A card of your own is counted only as “own”. A card with a safety check about alcohol or fasting is never counted as hidden or swapped. The totals are kept, because nothing in them points to you.')}
      </p>

      <h3>{t('Error reports')}</h3>
      <p>
        {t('Our server reports its own faults to Sentry, in the EU. The app does so only if you turn on “Send error reports”, and through our server, so your phone never contacts Sentry.')}
      </p>
      <p>
        {t('A report holds the kind of error, the place in the code, the app version and the browser. It never holds the error message, an address with an ID, a card, a text, a name or an IP address.')}
      </p>

      <h3>{t('The website itself')}</h3>
      <p>
        {t('The app is served by Cloudflare. As with any website, it sees your internet address when the app loads or talks to it. The address is used to limit too many requests. The app keeps no log of requests.')}
      </p>

      <h3>{t('Sensitive things')}</h3>
      <p>
        {t('Some cards can say something about your health or beliefs, such as alcohol, smoking, fasting, sleep or prayer. That is why they stay on your phone. Your answers in a safety check are never saved. If a check puts a card away, only the fact that it’s hidden is kept. If a card can go ahead, the app keeps the fact that the check is done, also in a backup file.')}
      </p>

      <h3>{t('Removing your data')}</h3>
      <p>
        {t('“Erase everything” in Settings removes the data from this phone, the reminder entry on the server and the permission to send to this phone. Without a connection it still erases the phone, and the server entry is deleted by itself: usually at the next reminder, and after {months} months at the latest. It doesn’t remove backup files you saved.', { months: REMINDER_EXPIRY_MONTHS })}
      </p>
    </Sheet>
  )
}
