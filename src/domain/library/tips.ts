/** A short guide or a link in the details of a card (D65). A link opens only after a tap. */
export interface Tip {
  text: string
  steps?: string[]
  /** `ad`: a partner link. It shows the mark “Ad” and says that we may earn money. */
  link?: { label: string; url: string; ad?: true }
}

const meals: Tip = {
  text: 'Pick dishes for the week and get a shopping list in Meal Chaser. It’s our own app.',
  link: { label: 'Open Meal Chaser', url: 'https://meal.chaser.page' },
}
const blocker: Tip = {
  text: 'Your phone can block apps by itself: look for Screen Time on iPhone or Digital Wellbeing on Android. Freedom blocks apps and websites on all your devices at once.',
  link: { label: 'Open Freedom', url: 'https://freedom.to' },
}
const workouts: Tip = {
  text: 'Freeletics has workouts for home that need no equipment. Some of them are free.',
  link: { label: 'Open Freeletics', url: 'https://www.freeletics.com/en/' },
}

/**
 * By the ID of the challenge. None of these are partner links yet: one needs the address from the partner and `ad: true`.
 * Alcohol, smoking and fasting never get a link to a product.
 */
export const TIPS: Record<string, Tip> = {
  'lib:morning-stretch': {
    text: 'A gentle routine. Go round slowly for ten minutes, or once for the light version. Stop if something hurts.',
    // After the flexibility exercises of the NHS, with its hold times.
    steps: [
      'Neck turn: sit up and look over one shoulder for 5 seconds. 3 times on each side.',
      'Neck stretch: hold one shoulder down and tilt your head away for 5 seconds. 3 times on each side.',
      'Sideways bend: stand up and slide one hand down your side for 2 seconds. 3 times on each side.',
      'Calf stretch: hands on a wall, one leg straight behind you, heel on the floor. 3 times on each side.',
    ],
    link: { label: 'See the exercises at the NHS', url: 'https://www.nhs.uk/live-well/exercise/flexibility-exercises/' },
  },
  'lib:work-out': workouts,
  'lib:strength': workouts,
  'lib:cook-dinner': meals,
  'lib:cook-every-meal': meals,
  'lib:vegetables': meals,
  'lib:mediterranean': meals,
  'lib:meat': meals,
  'lib:takeaway': meals,
  'lib:social-media': blocker,
  'lib:calls-and-texts': blocker,
  'lib:one-thing': {
    text: 'Pick one chore for the day, such as the laundry, the post, the dishes or a form. Do nothing else until the timer ends.',
  },
  'lib:reflect': {
    text: 'Three questions to start with. On the last day, ask them about the whole week.',
    steps: ['What was good?', 'What was hard?', 'What would you like to do differently?'],
  },
  'lib:photo-album': {
    text: 'Take the last year or your last holiday. Sort some photos each day.',
    steps: ['Choose the year or the trip.', 'Pick the photos you like.', 'Sort them into an album.', 'Share the album with someone.'],
  },
  'lib:learn': {
    text: 'Blinkist sums up a non-fiction book in about 15 minutes, to read or to listen to.',
    link: { label: 'Open Blinkist', url: 'https://www.blinkist.com' },
  },
  'lib:journal': {
    text: 'Paper works well. If you’d rather type, Day One is a private journal for your phone.',
    link: { label: 'Open Day One', url: 'https://dayoneapp.com' },
  },
  'lib:book-outing': {
    text: 'One small step for each day. The light version leaves out steps 3 and 6.',
    steps: [
      'Pick what you’d like to do.',
      'Pick a date.',
      'Choose who to ask.',
      'Ask them.',
      'Book or reserve what you need.',
      'Look up the way there.',
      'Confirm the time and the place, and put it in your calendar.',
    ],
  },
}
