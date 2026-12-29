/** App-wide constants. Also read by vite.config.ts (manifest and page title), so no imports here. */

/** Name and tagline (D16). This is the only place they are written. */
export const APP_NAME = '52 Chaser'
export const APP_DESCRIPTION = 'Start one small challenge a week. Keep the ones that suit you.'
/** People and outings are built, but wait for the second release. This shows their entrances. */
export const SECOND_RELEASE: boolean = false
/** Private sync (D14, D78). Off until the legal review is done. Turn it on together with SYNC_ENABLED in wrangler.jsonc. */
export const PRIVATE_SYNC: boolean = false
/** Ink (D51): the ground of the icon and the splash screen. */
export const BRAND_COLOR = '#1D2147'
/** App background of the light theme (D46), `--table` in the styles. */
export const THEME_COLOR = '#CFDDD6'
/** App background of the dark theme. */
export const THEME_COLOR_DARK = '#12312D'
