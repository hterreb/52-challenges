import { describe, expect, it } from 'vitest'
import { installState } from './install'

const webkit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'
const iPhone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) ${webkit}`
const mac = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${webkit}`

const agents = {
  iPhoneSafari: `${iPhone} Version/18.1 Mobile/15E148 Safari/604.1`,
  iPadDesktopSafari: `${mac} Version/18.1 Safari/605.1.15`,
  iPhoneChrome: `${iPhone} CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1`,
  iPhoneFirefox: `${iPhone} FxiOS/133.0 Mobile/15E148 Safari/605.1.15`,
  iPhoneEdge: `${iPhone} Version/18.0 EdgiOS/131.2903.68 Mobile/15E148 Safari/604.1`,
  iPhoneGoogleApp: `${iPhone} GSA/350.0.700 Mobile/15E148 Safari/604.1`,
  iPhoneDuckDuckGo: `${iPhone} Version/18.0 Mobile/15E148 Safari/604.1 DuckDuckGo/7`,
  iPhoneInstagram: `${iPhone} Mobile/15E148 Instagram 360.0.0.0`,
  androidChrome:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  desktopFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
}

const state = (userAgent: string, maxTouchPoints = 5, standalone = false, canPrompt = false) =>
  installState({ userAgent, maxTouchPoints, standalone, canPrompt })

describe('installState', () => {
  it('knows Safari on iPhone and on an iPad with a desktop user agent', () => {
    expect(state(agents.iPhoneSafari)).toBe('iosSafari')
    expect(state(agents.iPadDesktopSafari)).toBe('iosSafari')
  })

  it('does not take a Mac for an iPad', () => {
    expect(state(agents.iPadDesktopSafari, 0)).toBe('unsupported')
  })

  it.each(['iPhoneChrome', 'iPhoneFirefox', 'iPhoneEdge', 'iPhoneGoogleApp', 'iPhoneDuckDuckGo', 'iPhoneInstagram'] as const)(
    'gives no Safari steps to %s',
    (name) => expect(state(agents[name])).toBe('iosOther'),
  )

  it('offers the browser dialog where there is one', () => {
    expect(state(agents.androidChrome, 5, false, true)).toBe('canPrompt')
    expect(state(agents.androidChrome)).toBe('unsupported')
    expect(state(agents.desktopFirefox, 0)).toBe('unsupported')
  })

  it('knows the installed app', () => {
    expect(state(agents.iPhoneSafari, 5, true)).toBe('installed')
    expect(state(agents.androidChrome, 5, true, true)).toBe('installed')
  })
})
