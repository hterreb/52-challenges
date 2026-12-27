/** The 1 on the app icon while today is open. Does nothing where badges are not supported. */
export async function setIconBadge(open: boolean): Promise<void> {
  try {
    await (open ? navigator.setAppBadge?.(1) : navigator.clearAppBadge?.())
  } catch {
    // Not allowed here (no permission, or not installed). The badge is only an extra.
  }
}
