const names = new Intl.DisplayNames('en-GB', { type: 'region' })

export const countryName = (country: string) =>
  country === 'other' || !/^[A-Z]{2}$/.test(country) ? 'Another country' : (names.of(country) ?? country)
