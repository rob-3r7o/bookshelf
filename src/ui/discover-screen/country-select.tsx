// The country of the charts, remembered on the device. No Dart counterpart.
import { MenuItem, TextField } from '@mui/material';
import { useMemo } from 'react';
import { td } from '../../core/i18n/discover';
import { CHART_COUNTRIES, WORLD, type ChartRegion } from '../../model/discover/countries';
import { useAppStores } from '../app-shell/app-stores';
import { useLanguage } from '../language-context';
import { countryName } from './suggestion-text';
import { useDiscover } from './use-discover';

function useCountries(language: string): { country: ChartRegion; name: string }[] {
  return useMemo(() => {
    const { compare } = new Intl.Collator(language);
    const countries = CHART_COUNTRIES.map((country) => ({
      country,
      name: countryName(country, language),
    })).sort((a, b) => compare(a.name, b.name));
    return [{ country: WORLD, name: countryName(WORLD, language) }, ...countries];
  }, [language]);
}

const labelSx = {
  position: 'static',
  transform: 'none',
  maxWidth: '100%',
  whiteSpace: 'normal',
  fontSize: '0.875rem',
  fontWeight: 'bold',
  mb: 1,
} as const;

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
      // The name of the field stands above it and not in its border, where large text would cut it;
      // a long country goes on in a second line.
      slotProps={{
        inputLabel: { shrink: true, sx: labelSx },
        input: { notched: false },
        select: {
          sx: {
            '& .MuiSelect-select.MuiInputBase-input': {
              whiteSpace: 'normal',
              overflowWrap: 'anywhere',
            },
          },
        },
      }}
    >
      {countries.map((each) => (
        <MenuItem key={each.country} value={each.country} divider={each.country === WORLD}>
          {each.name}
        </MenuItem>
      ))}
    </TextField>
  );
}
