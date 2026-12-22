// Port of lib/ui/year_summary_screen/widgets/year_summary_image.dart and
// lib/ui/year_summary_screen/widgets/widgets.dart (exports).
import { Box } from '@mui/material';
import { t } from '../../../core/i18n/en';
import type { YearSummarySelection, SummaryOptions } from '../../../logic/statistics/year-summary';
import type { YearlyChallenge } from '../../../model/yearly-challenge';
import { summaryTileLayout, SUMMARY_LAYOUT as layout } from '../summary-layout';
import type { SummaryImages } from '../use-summary-covers';

// Each logical unit is 1/360 of the poster's own width.
const unit = (value: number) => `${(100 * value) / layout.width}cqw`;

function Metric({
  label,
  actual,
  target,
}: {
  label: string;
  actual: number;
  target: number | null;
}) {
  return (
    <div>
      {label}: {actual}
      {target !== null && target > 0 && (
        <>
          {' '}
          / {target}
          {actual >= target && (
            <span role="img" aria-label={t('bookshelf_goal_attained')}>
              {' '}
              🏆
            </span>
          )}
        </>
      )}
    </div>
  );
}

export function YearSummaryImage({
  year,
  selection,
  options,
  goal,
  images,
}: {
  year: number;
  selection: YearSummarySelection;
  options: SummaryOptions;
  goal: YearlyChallenge | null;
  images: SummaryImages;
}) {
  const grid = summaryTileLayout(selection.tiles.length);
  const dark = options.theme === 'dark';
  const { finishedBooks, finishedPages } = selection.period.metrics;
  return (
    <Box
      component="figure"
      aria-label={t('bookshelf_summary_preview')}
      data-testid="summary-poster"
      sx={{
        m: '0 auto',
        containerType: 'inline-size',
        width: `min(100%, ${layout.width}px, ${(100 * layout.width) / layout.height}dvh)`,
        aspectRatio: `${layout.width}/${layout.height}`,
        borderRadius: 2,
        boxShadow: 3,
        overflow: 'hidden',
        color: dark ? '#fff' : '#171717',
        background: dark
          ? 'linear-gradient(145deg,#173b59,#121526)'
          : 'linear-gradient(145deg,#fff,#e6e9ef)',
      }}
    >
      <div
        style={{
          padding: unit(layout.margin),
          height: '100%',
          boxSizing: 'border-box',
          display: 'grid',
          gridTemplateRows: `${unit(layout.header)} minmax(0,1fr) ${unit(layout.footer)}`,
          lineHeight: layout.lineHeight,
          fontFamily: layout.font,
          letterSpacing: 'normal',
          fontSize: unit(layout.metricSize),
        }}
      >
        <div>
          <div style={{ fontWeight: 700, fontSize: unit(layout.titleSize) }}>
            {t('my_year_in_books')}
          </div>
          <div style={{ fontSize: unit(layout.yearSize), marginBottom: unit(8) }}>{year}</div>
          <Metric
            label={t('finished_books')}
            actual={finishedBooks}
            target={options.booksGoal ? (goal?.books ?? null) : null}
          />
          <Metric
            label={t('finished_pages')}
            actual={finishedPages}
            target={options.pagesGoal ? (goal?.pages ?? null) : null}
          />
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.max(grid.columns, 1)}, ${unit(grid.width)})`,
            gridAutoRows: unit(grid.height),
            gap: unit(layout.gap),
            placeContent: 'center',
          }}
        >
          {selection.tiles.map((item) => {
            const image = images.get(item.bookId);
            return (
              <div
                key={item.originalIndex}
                style={{
                  overflow: 'hidden',
                  borderRadius: unit(layout.tileRadius),
                  background: layout.tileBackground,
                  display: 'grid',
                  placeItems: 'center',
                  minWidth: 0,
                  minHeight: 0,
                  gridTemplate: 'minmax(0,1fr) / minmax(0,1fr)',
                }}
              >
                {image ? (
                  <img
                    src={image.src}
                    alt={item.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <span
                    style={{
                      paddingInline: unit(layout.tilePadding),
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                      fontSize: unit(layout.tileSize),
                      textAlign: 'center',
                      display: '-webkit-box',
                      WebkitLineClamp: layout.tileLines,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      maxHeight: '100%',
                    }}
                  >
                    {item.title}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div
          style={{
            textAlign: 'right',
            alignSelf: 'end',
            fontWeight: 700,
            fontSize: unit(layout.footerSize),
          }}
        >
          {t('bookshelf_summary_brand')}
        </div>
      </div>
    </Box>
  );
}
