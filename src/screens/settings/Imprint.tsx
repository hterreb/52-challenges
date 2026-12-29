import { currentLanguage, t } from '../../i18n'
/**
 * The Impressum, the legal notice that German law asks for (D66). In Settings, and on the first screen, before there is a menu (D90).
 * The text comes from the build, one line for each part, because this repository is public.
 */
export function Imprint() {
  const text = import.meta.env.VITE_IMPRINT?.trim()
  if (!text) return null
  return (
    <details className="st-imprint">
      <summary>{t('Legal notice (Impressum)')}</summary>
      <p>{t('Under § 5 of the German Digital Services Act (DDG)')}</p>
      <address>
        {text.split(/\s*\n\s*/).map((line) => (
          <span key={line}>{line.includes('@') ? <a href={`mailto:${line}`}>{line}</a> : line}</span>
        ))}
      </address>
      {/* “#en” stops the redirect to German there. */}
      <p>
        <a href={`https://chaser.page/${currentLanguage() === 'de' ? 'de/impressum/' : 'imprint/#en'}`} target="_blank" rel="noreferrer">
          {t('All apps by chaser studios')}
        </a>
      </p>
    </details>
  )
}
