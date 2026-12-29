import { describe, expect, it } from 'vitest'
import { library } from '../library'
import { screenOwn } from '.'

const own = (name: string, standard = 'Every day', light = 'Once') =>
  screenOwn({ name, title: name, standard: { text: standard, activeDays: 7 }, light: { text: light, activeDays: 7 } })

describe('screenOwn', () => {
  it.each([
    ['fasting', 'Fast'],
    ['fasting', 'Intermittent fasting'],
    ['fasting', 'Overnight fast'],
    ['fasting', 'A 12-hour fast'],
    ['fasting', 'Fast from 7pm to 7am'],
    ['fasting', 'No food after 8 pm'],
    ['fasting', 'Skip breakfast'],
    ['alcohol', 'No alcohol'],
    ['alcohol', 'Alcohol-free evenings'],
    ['alcohol', 'Less booze'],
    ['alcohol', 'No wine on weekdays'],
    ['alcohol', 'Only two beers'],
    ['alcohol', 'Stay sober'],
    ['alcohol', 'Stop drinking'],
    ['alcohol', 'No drinks on weekdays'],
    ['alcohol', 'Drink less'],
    ['smoking', 'Quit smoking'],
    ['smoking', 'Smoke-free mornings'],
    ['smoking', 'No cigarettes'],
    ['smoking', 'Stop vaping'],
    ['smoking', 'No vapes at work'],
    ['smoking', 'Less nicotine'],
    ['workout', 'Morning workout'],
    ['workout', 'Go to the gym'],
    ['workout', 'HIIT'],
    ['workout', 'Run 5k'],
    ['workout', 'Marathon training'],
    ['workout', '100 press-ups'],
    ['workout', 'Ice bath'],
  ])('shows the %s check for “%s”', (kind, name) => {
    expect(own(name)).toEqual({ safety: kind })
  })

  it.each([
    'Fast for 16 hours',
    'Fasting 16:8',
    '16:8',
    '18/6 eating',
    '18 hour fast',
    '18-hour fast',
    'Sixteen hours fasting',
    'Fast sixteen hours',
    'No food for 14 hours',
    'One meal a day',
    'Eat only one meal a day',
    'OMAD',
    '24h fast',
    'Fast 13 hours',
    'A two-day water fast',
    'Fast for a day',
    'Fast from 6pm to 10am',
    'No eating from 20:00 until 12:00',
    'Fast from 8 pm to 12 noon',
    'Fast from 12 midnight to 4 pm',
  ])('cannot save the long fast “%s”', (name) => {
    expect(own(name)).toEqual({ safety: 'fasting', refusal: 'fastTooLong' })
  })

  it('reads the amounts too, both of them', () => {
    expect(own('My evenings', '16 hours', 'Fasting')).toMatchObject({ refusal: 'fastTooLong' })
    expect(own('My fast', 'From 7 pm to 7 am', '14 hours')).toMatchObject({ refusal: 'fastTooLong' })
    expect(own('Evenings', 'Water only', 'One beer')).toEqual({ safety: 'alcohol' })
  })

  it.each(['Morning fast', 'Evening fast', 'Night fast', 'Weekend fast'])('takes “%s” for a fast', (name) => {
    expect(own(name)).toEqual({ safety: 'fasting' })
  })

  it('allows a fast of 12 hours', () => {
    expect(own('Overnight fast', '12 hours, such as 7 pm to 7 am', '10 hours')).toEqual({ safety: 'fasting' })
  })

  it.each([
    'Count calories',
    'Under 1500 kcal',
    'Calorie deficit',
    'Lose weight',
    'Lose some weight',
    'Lose 5 kg',
    'Get down to 70 kg',
    'My goal weight',
    'Weight',
    'Weigh myself',
    'Daily weigh-in',
    'Step on the scales',
    'Lower my BMI',
    'Less body fat',
    'Measure my waist',
    'Measure my hips',
    'Body measurements',
    'Before and after photos',
    'Get slimmer',
    'The 5:2 diet',
    'Lose ten pounds',
    'Lose a stone',
    'Lose belly fat',
  ])('cannot save the weight or calorie goal “%s”', (name) => {
    expect(own(name).refusal).toBe('notAllowed')
  })

  it.each([
    'Eat breakfast',
    'Fast walk',
    'Walk fast for 20 minutes',
    'Speak faster',
    'No fast food',
    'Fall asleep fast',
    'Social media fast',
    'Fast from my phone',
    'Smoked salmon on Sundays',
    'Test the smoke alarm',
    'Drink more water',
    'Drink less coffee',
    'No sugary drinks',
    'Ginger tea',
    'No phone for 16 hours',
    'Sleep 8 hours',
    'Call someone at 16:30',
    'Practise piano scales',
    'Weighted blanket at night',
    'Spend under 20 pounds',
    'Run a bath',
    'Phones away for one meal a day',
    'Exercise book: write a page',
    'Water the plants',
    'Gain 1st place at chess',
    'Walk 5 km',
  ])('leaves “%s” alone', (name) => {
    expect(own(name)).toEqual({})
  })

  it('takes gym weights as a workout, not a weight goal', () => {
    for (const name of ['Weights at the gym', 'Lift weights', 'Weight training', 'Bodyweight exercises']) {
      expect(own(name).refusal, name).toBeUndefined()
    }
  })

  it('takes “one meal a day” as a fast only when it is the challenge itself', () => {
    expect(own('Cooking', 'One meal a day')).toEqual({})
    expect(own('One meal a day')).toMatchObject({ refusal: 'fastTooLong' })
  })

  it('agrees with the library', () => {
    for (const c of library) {
      // Only our own card may name 16 hours. The same words from a person are refused (D72).
      expect(screenOwn(c).refusal, c.title).toBe(c.id === 'lib:overnight-fast' ? 'fastTooLong' : undefined)
      // Walking and stretching carry no check, and neither do their words.
      expect(screenOwn(c).safety, c.title).toBe(c.safety)
    }
  })
})
