import { expect, it, vi } from 'vitest'
import { applyUpdate, watchRegistration } from './update'

it('switches and reloads only after a tap', () => {
  const worker = Object.assign(new EventTarget(), { state: 'installed', postMessage: vi.fn() })
  const registration = Object.assign(new EventTarget(), { waiting: worker, active: {}, installing: null })
  const reload = vi.fn()
  const activate = () => {
    worker.state = 'activated'
    worker.dispatchEvent(new Event('statechange'))
  }

  watchRegistration(registration as unknown as ServiceWorkerRegistration)
  // Another tab switching versions must not reload this one.
  activate()
  expect(worker.postMessage).not.toHaveBeenCalled()
  expect(reload).not.toHaveBeenCalled()

  applyUpdate(reload)
  expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  expect(reload).not.toHaveBeenCalled()
  activate()
  expect(reload).toHaveBeenCalledOnce()
})
