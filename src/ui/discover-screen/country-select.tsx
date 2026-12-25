// The country of the charts, remembered on the device. No Dart counterpart.
import { MenuItem, TextField } from '@mui/material';
import { useMemo } from 'react';
import { td } from '../../core/i18n/discover';
import { CHART_COUNTRIES, type ChartCountry } from '../../model/discover/countries';
import { useAppStores } from '../app-shell/app-stores';
import { useLanguage } from '../language-context';
import { countryName } from './suggestion-text';
import { useDiscover } from './use-discover';

function useCountries(language: string): { country: ChartCountry; name: string }[] {
  return useMemo(() => {
    const { compare } = new Intl.Collator(language);
    return CHART_COUNTRIES.map((country) => ({
      country,
      name: countryName(country, language),
    })).sort((a, b) => compare(a.name, b.name));
  }, [language]);
}

export function CountrySelect() {
  const country = useDiscover((s) => s.country);
  const { discoverPrefs } = useAppStores();
  const countries = useCountries(useLanguage((s) => s.active));
  return (
    <TextField
      select
      fullWidth
      size="small"
      label={td('bookshelf_discover_country')}
      value={country}
      onChange={(event) => discoverPrefs.getState().setCountry(event.target.value)}
      data-testid="chart-country"
    >
      {countries.map((each) => (
        <MenuItem key={each.country} value={each.country}>
          {each.name}
        </MenuItem>
      ))}
    </TextField>
  );
}
