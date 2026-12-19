// Port of lib/ui/books_screen/widgets/this_list_is_empty.dart, plus the filtered-empty state
// Dart lacks (deviation: a list emptied by filters says so and offers to clear them).
import { Box, Button, Typography } from '@mui/material';
import { t } from '../../core/i18n/en';

export function ThisListIsEmpty() {
  return (
    <Box data-testid="list-empty" sx={{ textAlign: 'center', p: 4 }}>
      <Typography sx={{ mb: 1 }}>{t('this_list_is_empty_1')}</Typography>
      <Typography color="text.secondary">{t('this_list_is_empty_2')}</Typography>
    </Box>
  );
}

export function FilteredEmpty({ onClear }: { onClear: () => void }) {
  return (
    <Box data-testid="list-filtered-empty" sx={{ textAlign: 'center', p: 4 }}>
      <Typography sx={{ mb: 2 }}>{t('bookshelf_filtered_empty')}</Typography>
      <Button variant="outlined" onClick={onClear}>
        {t('bookshelf_clear_filters')}
      </Button>
    </Box>
  );
}
