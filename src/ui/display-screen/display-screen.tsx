// Port of lib/ui/display_screen/display_screen.dart and lib/ui/display_screen/widgets/display_type_chip.dart
// (the chips are a radio group here): how the lists look. Every change applies at
// once and is stored (DisplayCubit). The options that only matter for some displays are shown
// only for them, as in Dart: book format for both list displays, sort attributes and tags for
// the full list only (the compact cards ignore them), title over cover for the detailed grid,
// grid size for both grids.
import {
  Box,
  FormControlLabel,
  Radio,
  RadioGroup,
  Slider,
  Stack,
  Switch,
  Typography,
} from '@mui/material';
import { DisplayType } from '../../core/constants/enums/display-type';
import { t, type StringKey } from '../../core/i18n/en';
import { useAppStores, useDisplay } from '../app-shell/app-stores';
import { ScreenAppBar } from '../app-shell/screen-app-bar';

const TYPES: [DisplayType, StringKey][] = [
  [DisplayType.list, 'list'],
  [DisplayType.compactList, 'compact_list'],
  [DisplayType.grid, 'grid'],
  [DisplayType.detailedGrid, 'detailed_grid'],
];

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <FormControlLabel
      control={<Switch checked={checked} onChange={(e) => onChange(e.target.checked)} />}
      label={label}
    />
  );
}

export function DisplayScreen() {
  const { display } = useAppStores();
  const s = useDisplay((state) => state);
  const isFullList = s.type === DisplayType.list;
  const isAnyList = isFullList || s.type === DisplayType.compactList;
  const isGrid = s.type === DisplayType.grid || s.type === DisplayType.detailedGrid;

  return (
    <>
      <ScreenAppBar title={t('display')} back="always" />
      <Box sx={{ p: 3, maxWidth: 560 }} data-testid="route-display">
        <Stack spacing={1}>
          <RadioGroup
            row
            aria-label={t('display')}
            value={String(s.type)}
            onChange={(e) => s.setDisplayType(Number(e.target.value) as DisplayType)}
            sx={{ gap: 1 }}
          >
            {TYPES.map(([type, label]) => (
              <FormControlLabel
                key={type}
                value={String(type)}
                control={<Radio />}
                label={t(label)}
              />
            ))}
          </RadioGroup>

          <Toggle
            label={t('show_number_of_books')}
            checked={s.showNumberOfBooks}
            onChange={(v) => s.setShowNumberOfBooks(v)}
          />
          {isAnyList ? (
            <Toggle
              label={t('show_book_format')}
              checked={s.bookFormatOnList}
              onChange={(v) => s.setShowBookFormatOnList(v)}
            />
          ) : null}
          {isFullList ? (
            <>
              <Toggle
                label={t('show_sort_attributes')}
                checked={s.sortAttributesOnList}
                onChange={(v) => s.setShowSortAttributesOnList(v)}
              />
              <Toggle
                label={t('display_tags')}
                checked={s.tagsOnList}
                onChange={(v) => s.setShowTagsOnList(v)}
              />
            </>
          ) : null}
          {s.type === DisplayType.detailedGrid ? (
            <Toggle
              label={t('show_title_over_cover')}
              checked={s.showTitleOverCover}
              onChange={(v) => s.setShowTitleOverCover(v)}
            />
          ) : null}
          {isGrid ? (
            <Box sx={{ pt: 1 }}>
              <Typography id="grid-size-label" sx={{ fontSize: '0.875rem', fontWeight: 'bold' }}>
                {t('grid_size')} <span data-testid="grid-size-value">({s.gridSize})</span>
              </Typography>
              <Slider
                aria-labelledby="grid-size-label"
                value={s.gridSize}
                min={2}
                max={4}
                step={1}
                marks
                valueLabelDisplay="auto"
                onChange={(_, value) => {
                  if (typeof value === 'number' && value !== display.getState().gridSize)
                    display.getState().setGridSize(value);
                }}
              />
            </Box>
          ) : null}
        </Stack>
      </Box>
    </>
  );
}
