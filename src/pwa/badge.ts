/** The 1 on the app icon while today is open. Does nothing where badges are not supported. */
export async function setIconBadge(open: boolean): Promise<void> {
  try {
    await (open ? navigator.setAppBadge?.(1) : navigator.clearAppBadge?.())
  } catch {
    // Not allowed here (no permission, or not installed). The badge is only an extra.
  }
}

/** For “Erase everything”: takes away the badge and any reminder that is still on show. */
export async function clearShownReminders(): Promise<void> {
  await setIconBadge(false)
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    for (const notification of (await registration?.getNotifications()) ?? []) notification.close()
  } catch {
    // They can still be swiped away.
  }
}
