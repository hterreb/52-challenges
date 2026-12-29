import type { SafetyKind } from '../types'
import type { SupportKind } from './support'

export interface SafetyCheck {
  title: string
  intro: string
  /** Symptoms or conditions. Empty when nothing is asked. */
  items: string[]
  /** Shown under the list. */
  footnote?: string
  /** Missing when nothing is asked. Both buttons look the same. */
  answers?: { none: string; some: string }
  /** Shown after the `some` answer. */
  advice?: {
    title: string
    body: string
    emergency?: { title: string; body: string }
    after?: string
  }
  /** True if the `some` answer means the challenge can’t start. */
  blocks: boolean
  limits: string[]
  /** Shown again during the first days of the week. */
  reminder?: string
  /** Which local support to show with `supportFor`. */
  support?: SupportKind
  sources: { label: string; url: string }[]
}

const answers = { none: 'None of these. I know the risk', some: 'Yes, or I’m not sure' }
const putAway = 'We’ve put this card away. You can bring it back in Settings after you’ve had advice.'

export const safetyChecks: Record<SafetyKind, SafetyCheck> = {
  alcohol: {
    title: 'Going without alcohol',
    intro: 'When you stop or cut down, do you get any of these?',
    items: [
      'Shaking, sweating or a racing heartbeat',
      'Feeling or being sick',
      'Anxiety or trouble sleeping',
      'Confusion, or seeing or hearing things that aren’t there',
      'Seizures',
    ],
    footnote: 'Stopping suddenly can be dangerous if your body depends on alcohol. Your answer isn’t saved.',
    answers,
    advice: {
      title: 'Talk to a doctor first',
      body: 'These can be signs that your body depends on alcohol. Please get medical help before you stop or cut down.',
      emergency: {
        title: 'Get emergency help now if',
        body: 'you or someone else is confused, shaking badly, seeing things, or has a seizure.',
      },
      after: putAway,
    },
    blocks: true,
    limits: [],
    reminder:
      'Shaking, sweating, a racing heartbeat or seeing things can be signs of withdrawal. If you notice them, get medical help. Get emergency help if you are confused, shaking badly, seeing things or having a seizure.',
    support: 'alcohol',
    sources: [
      { label: 'NHS: alcohol use disorder', url: 'https://www.nhs.uk/conditions/alcohol-use-disorder/' },
      {
        label: 'Alcohol Change UK: withdrawal warning',
        url: 'https://alcoholchange.org.uk/get-involved/campaigns/dry-january/about-dry-january/dry-january-policies?token=156',
      },
    ],
  },
  smoking: {
    title: 'Smoke-free and vape-free',
    intro: 'A stop-smoking service can help you quit. It’s worth getting in touch before you start.',
    items: [],
    blocks: false,
    limits: [
      'Patches, gum and other stop-smoking medicines are fine. Your week still counts.',
      'The goal is 28 smoke-free days in a row, so a boon can’t cover a day.',
      'A pause is fine. Paused weeks don’t break the row.',
    ],
    support: 'smoking',
    sources: [{ label: 'NHS: Stoptober', url: 'https://www.nhs.uk/smokefree/stoptober' }],
  },
  fasting: {
    title: 'Overnight fast',
    intro: 'Do any of these apply to you?',
    items: [
      'You are under 18',
      'You are pregnant or breastfeeding',
      'You have diabetes',
      'You take medicine for blood pressure, or medicine that needs food',
      'You are underweight',
      'You have had an eating disorder',
    ],
    footnote: 'Fasting isn’t safe for everyone. Your answer isn’t saved.',
    answers,
    advice: {
      title: 'This one isn’t for you',
      body: 'Please don’t fast. A doctor can tell you what is safe for you.',
      after: putAway,
    },
    blocks: true,
    limits: [
      '16 hours is the most, and 12 in the light version. There is no longer setting.',
      'Stop and eat if you feel dizzy, faint or unwell.',
    ],
    support: 'eating',
    sources: [
      {
        label: 'Johns Hopkins Medicine: intermittent fasting',
        url: 'https://www.hopkinsmedicine.org/health/expert-qa/intermittent-fasting-what-is-it-and-how-does-it-work',
      },
      {
        label: 'Banner Health: intermittent fasting',
        url: 'https://www.bannerhealth.com/healthcareblog/teach-me/intermittent-fasting',
      },
    ],
  },
  workout: {
    title: 'Before you work out',
    intro: 'Do any of these apply to you?',
    items: ['You haven’t exercised for some time', 'You have a medical condition'],
    footnote: 'Too much too soon can cause an injury. Your answer isn’t saved.',
    answers,
    advice: {
      title: 'Speak to a doctor first',
      body: 'It’s a good idea to talk to a doctor before you start. You can still take this card.',
    },
    blocks: false,
    limits: ['Four days a week is the goal. Extra sessions earn nothing.'],
    sources: [
      {
        label: 'NHS: physical activity guidelines',
        url: 'https://www.nhs.uk/livewell/fitness/pages/physical-activity-guidelines-for-adults.aspx',
      },
    ],
  },
}
