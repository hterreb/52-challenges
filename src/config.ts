/** App-wide constants. Also read by vite.config.ts (manifest and page title), so no imports here. */

/** Name and tagline (D16). This is the only place they are written. */
export const APP_NAME = '52 Chaser'
export const APP_DESCRIPTION = 'Start one small challenge a week. Keep the ones that suit you.'
/** People, outings and private sync are built, but wait for the second release. This shows their entrances. */
export const SECOND_RELEASE: boolean = false
/** Morning pink (D51): the icon and the splash screen, never inside the app. */
export const BRAND_COLOR = '#FFC3CB'
/** App background of the light theme (D46), `--table` in the styles. */
export const THEME_COLOR = '#CFDDD6'
/** App background of the dark theme. */
export const THEME_COLOR_DARK = '#12312D'
