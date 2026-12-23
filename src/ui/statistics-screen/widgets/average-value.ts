import { t } from '../../../core/i18n/en';
import type { SampleAverage } from '../../../model/book-yearly-stat';
import { ReadingTime } from '../../../model/reading-time';

export function averageValue(average: SampleAverage, kind: 'rating' | 'pages' | 'time'): string {
  if (average.value === null) return '0';
  if (kind === 'time') return ReadingTime.fromMilliSeconds(average.value).format() || '0';
  if (kind === 'pages') return `${average.value} ${t('pages_lowercase')}`;
  return average.value.toFixed(1);
}
