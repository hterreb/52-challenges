import { locale, t } from '../../i18n'

export const countryName = (country: string) =>
  country === 'other' || !/^[A-Z]{2}$/.test(country) ? t('Another country') : (new Intl.DisplayNames(locale(), { type: 'region' }).of(country) ?? country)
