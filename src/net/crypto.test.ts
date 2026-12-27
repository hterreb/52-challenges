import { describe, expect, it } from 'vitest'
import { MAX_SYNC_DATA } from './contract'
import { decrypt, deriveKeys, encrypt, formatCode, newCode, parseCode, TooLarge } from './crypto'

const data = { journal: 'Grüße, a private line' }
const keys = () => deriveKeys(newCode())

describe('sync code', () => {
  it('holds 256 random bits and reads back, however it is typed', () => {
    const code = newCode()
    expect(code).not.toBe(newCode())
    expect(formatCode(parseCode(code)!)).toBe(code)
    expect(formatCode(parseCode(code.toLowerCase().replaceAll('-', ' ').replaceAll('1', 'l').replaceAll('0', 'o'))!)).toBe(code)
    const bytes = Uint8Array.from({ length: 32 }, (_, i) => 255 - i)
    expect(parseCode(formatCode(bytes))).toEqual(bytes)
  })

  it('refuses every single wrong character and every swap of two neighbours', () => {
    const plain = newCode().replaceAll('-', '')
    for (let i = 0; i < plain.length; i++) {
      const other = plain[i] === '7' ? '8' : '7'
      expect(parseCode(plain.slice(0, i) + other + plain.slice(i + 1))).toBeUndefined()
      if (i + 1 < 52 && plain[i] !== plain[i + 1]) {
        expect(parseCode(plain.slice(0, i) + plain[i + 1] + plain[i] + plain.slice(i + 2))).toBeUndefined()
      }
    }
    expect(parseCode(plain.slice(1))).toBeUndefined()
  })
})

describe('encryption', () => {
  it('derives three different values, and the same ones from the same code', async () => {
    const code = newCode()
    const a = await deriveKeys(code)
    const b = await deriveKeys(code)
    expect([b.id, b.token]).toEqual([a.id, a.token])
    expect(a.id).toMatch(/^[\w-]{43}$/)
    expect(a.token).toMatch(/^[\w-]{43}$/)
    expect(a.token).not.toBe(a.id)
    expect(a.key.extractable).toBe(false)
  })

  it('goes round, with a fresh IV each time and nothing readable', async () => {
    const k = await keys()
    const first = await encrypt(k, 1, data)
    expect(await decrypt(k, 1, first)).toEqual(data)
    expect(await encrypt(k, 1, data)).not.toBe(first)
    expect(atob(first)).not.toContain('private')
  })

  it('refuses a wrong code, changed data, another version and another ID', async () => {
    const k = await keys()
    const sealed = await encrypt(k, 2, data)
    const bytes = atob(sealed)
    const changed = btoa(bytes.slice(0, 40) + String.fromCharCode(bytes.charCodeAt(40) ^ 1) + bytes.slice(41))
    await expect(decrypt(await keys(), 2, sealed)).rejects.toThrow()
    await expect(decrypt(k, 2, changed)).rejects.toThrow()
    await expect(decrypt(k, 3, sealed)).rejects.toThrow()
    await expect(decrypt({ ...k, id: 'x'.repeat(43) }, 2, sealed)).rejects.toThrow()
  })

  it('pads, so that small changes do not change the size, and stays within the server’s limit', async () => {
    const k = await keys()
    const small = await encrypt(k, 1, { a: 1 })
    const larger = await encrypt(k, 1, { a: 'x'.repeat(5000), b: data })
    expect(larger.length).toBe(small.length)
    const noise = (length: number) => {
      let text = ''
      while (text.length < length) text += btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(30000))))
      return text.slice(0, length)
    }
    const biggest = await encrypt(k, 1, noise(970_000))
    expect(biggest.length).toBeGreaterThan(small.length)
    expect(biggest.length).toBeLessThanOrEqual(MAX_SYNC_DATA)
    await expect(encrypt(k, 1, noise(1_100_000))).rejects.toBeInstanceOf(TooLarge)
  })
})
