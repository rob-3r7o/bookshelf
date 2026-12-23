// Port of lib/ui/year_summary_screen/widgets/year_summary_image.dart and
// lib/ui/year_summary_screen/widgets/widgets.dart (exports).
import { Box } from '@mui/material';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '../../../core/i18n/en';
import { isRtl } from '../../../core/i18n/languages';
import type { YearSummarySelection, SummaryOptions } from '../../../logic/statistics/year-summary';
import type { YearlyChallenge } from '../../../model/yearly-challenge';
import { summaryTileLayout, SUMMARY_LAYOUT as layout } from '../summary-layout';
import {
  posterHeader,
  posterMeasure,
  tileTitleLines,
  type PosterBlock,
  type PosterLanguage,
} from '../summary-text';
import type { SummaryImages } from '../use-summary-covers';

/**
 * The poster is laid out at 360x640, as the PNG is drawn and its lines are measured, and scaled to
 * the preview's width (Dart's `FittedBox`): text laid out at another size would be another width.
 */
function useScale() {
  const frame = useRef<HTMLElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const fit = () => setScale(parseFloat(getComputedStyle(element).width) / layout.width || 1);
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { frame, scale };
}

// The lines are already broken (summary-text.ts): the browser must keep them as they are.
function HeaderBlock({ block, trophy }: { block: PosterBlock; trophy: string }) {
  const [before, after] = block.lines.join('\n').split('🏆');
  return (
    <div
      style={{
        whiteSpace: 'pre',
        fontSize: block.size,
        fontWeight: block.bold ? 700 : 400,
        marginBottom: block.id === 'year' ? layout.yearGap : 0,
      }}
    >
      {before}
      {after !== undefined && (
        <>
          <span role="img" aria-label={trophy}>
            🏆
          </span>
          {after}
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
  language,
}: {
  year: number;
  selection: YearSummarySelection;
  options: SummaryOptions;
  goal: YearlyChallenge | null;
  images: SummaryImages;
  language: PosterLanguage;
}) {
  const grid = summaryTileLayout(selection.tiles.length);
  const dark = options.theme === 'dark';
  const { finishedBooks, finishedPages } = selection.period.metrics;
  const { frame, scale } = useScale();
  const measure = useMemo(() => posterMeasure(language.tag), [language.tag]);
  const header = posterHeader(
    {
      year,
      finishedBooks,
      finishedPages,
      booksTarget: options.booksGoal ? (goal?.books ?? null) : null,
      pagesTarget: options.pagesGoal ? (goal?.pages ?? null) : null,
    },
    language,
    measure,
  );
  return (
    <Box
      component="figure"
      ref={frame}
      aria-label={t('bookshelf_summary_preview')}
      data-testid="summary-poster"
      sx={{
        m: '0 auto',
        position: 'relative',
        width: `min(100%, ${layout.width}px, ${(100 * layout.width) / layout.height}dvh)`,
        aspectRatio: `${layout.width}/${layout.height}`,
        borderRadius: 2,
        boxShadow: 3,
        overflow: 'hidden',
      }}
      // Not in `sx`: the poster's colours and gradient never follow the app's theme or direction.
      style={{
        color: dark ? '#fff' : '#171717',
        background: dark
          ? 'linear-gradient(145deg,#173b59,#121526)'
          : 'linear-gradient(145deg,#fff,#e6e9ef)',
      }}
    >
      <div
        lang={language.tag}
        dir={isRtl(language.tag) ? 'rtl' : 'ltr'}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: layout.width,
          height: layout.height,
          transform: `scale(${scale})`,
          transformOrigin: '0 0',
          padding: layout.margin,
          boxSizing: 'border-box',
          display: 'grid',
          gridTemplateRows: `${layout.header}px minmax(0,1fr) ${layout.footer}px`,
          gridTemplateColumns: 'minmax(0,1fr)',
          lineHeight: layout.lineHeight,
          fontFamily: layout.font,
          letterSpacing: 'normal',
          textAlign: 'start',
          fontSize: layout.metricSize,
        }}
      >
        <div>
          {header.map((block) => (
            <HeaderBlock
              key={block.id}
              block={block}
              trophy={language.texts.t('bookshelf_goal_attained')}
            />
          ))}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.max(grid.columns, 1)}, ${grid.width}px)`,
            gridAutoRows: grid.height,
            gap: layout.gap,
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
                  borderRadius: layout.tileRadius,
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
                  // Its lines may break inside words and end in "…": the name is the whole title.
                  <span
                    role="img"
                    aria-label={item.title}
                    style={{
                      whiteSpace: 'pre',
                      fontSize: layout.tileSize,
                      textAlign: 'center',
                    }}
                  >
                    {tileTitleLines(item.title, grid.width, language.tag, measure).join('\n')}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <div
          style={{
            textAlign: 'end',
            alignSelf: 'end',
            fontWeight: 700,
            fontSize: layout.footerSize,
          }}
        >
          {language.texts.t('bookshelf_summary_brand')}
        </div>
      </div>
    </Box>
  );
}
