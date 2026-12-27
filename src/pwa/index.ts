/** Install, offline, push and icon badge. The service worker does not import this file (it has React hooks). */
export { setIconBadge } from './badge'
export { useInstall, type InstallState } from './install'
export { currentSubscription, pushSupport, subscribePush, unsubscribePush, type PushSupport, type SubscribeResult } from './push'
export { isTodayOpen, reminderText } from './reminder'
export { registerPwa, useUpdate } from './update'
