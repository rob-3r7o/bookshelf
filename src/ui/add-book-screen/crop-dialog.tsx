// The cover crop editor (plans/phase-3.md decision 2; Dart `cropImage` with image_cropper: free-form
// crop, rotate, aspect presets, output at most 1024 px, JPEG quality 0.9). Lazy-loaded by
// `CoverViewEdit` (default export) so `react-image-crop` stays out of the main bundle.
// Layout: a full-screen dialog on phones, a large dialog from 600 px. The image is shown rotated
// (a canvas preview); the selection is kept in percent, so it survives the preview's size.
// Keyboard: Tab reaches the rotate buttons, the shape presets, the crop area and its eight
// handles (react-image-crop moves them with the arrow keys, Shift = 10 px, Ctrl/Cmd = 100 px); Enter
// applies, Esc cancels.
// Deviations from Dart: no rotation of the selection when a preset is active (it is centred again);
// the system Back button leaves the form instead of closing the editor (no history entry).
import CloseIcon from '@mui/icons-material/Close';
import RotateLeftIcon from '@mui/icons-material/RotateLeft';
import RotateRightIcon from '@mui/icons-material/RotateRight';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import { useEffect, useId, useRef, useState } from 'react';
import ReactCrop, { type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { t, type StringKey } from '../../core/i18n/en';
import { useLayout } from '../app-shell/use-layout';
import {
  CROP_PRESETS,
  centeredCrop,
  orientedSize,
  percentToPixels,
  presetAspect,
  rotateBy,
  rotateRect,
  type CropPreset,
  type PercentRect,
  type Rotation,
} from './crop-math';
import { decodeImage, renderCropToJpeg, renderPreviewUrl, type DecodedImage } from './crop-render';

export interface CropDialogProps {
  /** The picture to crop: the file the user chose, or the current cover's bytes. */
  source: Blob;
  /** Esc, the close button or Cancel: nothing changes. */
  onCancel: () => void;
  /** The cropped JPEG (at most 1024 px). The dialog stays open until the parent closes it. */
  onApply: (bytes: Uint8Array) => void;
  /** The picture could not be decoded or rendered. */
  onError: () => void;
}

const PRESET_LABEL: Record<CropPreset, StringKey> = {
  free: 'bookshelf_crop_free',
  '1:1': 'bookshelf_crop_ratio_1_1',
  '2:3': 'bookshelf_crop_ratio_2_3',
  '3:4': 'bookshelf_crop_ratio_3_4',
  original: 'bookshelf_crop_original',
};

const percentCrop = (rect: PercentRect): PercentCrop => ({ unit: '%', ...rect });

function ariaLabels() {
  return {
    cropArea: t('bookshelf_crop_area'),
    nwDragHandle: t('bookshelf_crop_handle_nw'),
    nDragHandle: t('bookshelf_crop_handle_n'),
    neDragHandle: t('bookshelf_crop_handle_ne'),
    eDragHandle: t('bookshelf_crop_handle_e'),
    seDragHandle: t('bookshelf_crop_handle_se'),
    sDragHandle: t('bookshelf_crop_handle_s'),
    swDragHandle: t('bookshelf_crop_handle_sw'),
    wDragHandle: t('bookshelf_crop_handle_w'),
  };
}

export default function CropDialog({ source, onCancel, onApply, onError }: CropDialogProps) {
  const layout = useLayout();
  const titleId = useId();
  const [image, setImage] = useState<DecodedImage | null>(null);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [preset, setPreset] = useState<CropPreset>('free');
  const [crop, setCrop] = useState<PercentCrop>(percentCrop(centeredCrop(undefined, 1, 1)));
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const alive = useRef(true);
  // What the next preview should do with the selection (a rotation keeps it, a new preset replaces it).
  const nextCrop = useRef<PercentRect | null>(null);
  const failed = useRef(onError);
  useEffect(() => {
    failed.current = onError;
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Decode once; the bitmap stays for the rotations and the final render.
  useEffect(() => {
    let cancelled = false;
    let decoded: DecodedImage | null = null;
    decodeImage(source).then(
      (result) => {
        if (cancelled) result.close();
        else {
          decoded = result;
          setImage(result);
        }
      },
      (error: unknown) => {
        if (cancelled) return;
        console.error('The cover could not be decoded for cropping', error);
        failed.current();
      },
    );
    return () => {
      cancelled = true;
      decoded?.close();
      setImage(null);
    };
  }, [source]);

  // The rotated preview for the crop widget.
  useEffect(() => {
    if (!image) return undefined;
    let cancelled = false;
    let url: string | null = null;
    renderPreviewUrl(image, rotation).then(
      (made) => {
        if (cancelled) {
          URL.revokeObjectURL(made);
          return;
        }
        url = made;
        setPreviewUrl(made);
        const size = orientedSize(image.width, image.height, rotation);
        setCrop(
          percentCrop(
            nextCrop.current ??
              centeredCrop(presetAspect(preset, size.width, size.height), size.width, size.height),
          ),
        );
        nextCrop.current = null;
      },
      (error: unknown) => {
        if (cancelled) return;
        console.error('The cover preview could not be drawn', error);
        failed.current();
      },
    );
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
    // `preset` is read only for the first selection of a rotation; changing it never redraws.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, rotation]);

  const size = image ? orientedSize(image.width, image.height, rotation) : null;
  const aspect = size ? presetAspect(preset, size.width, size.height) : undefined;

  function choosePreset(next: CropPreset) {
    setPreset(next);
    if (!size) return;
    const wanted = presetAspect(next, size.width, size.height);
    // Free keeps the selection as it is; any ratio centres the biggest selection of that shape.
    if (wanted !== undefined) setCrop(percentCrop(centeredCrop(wanted, size.width, size.height)));
  }

  function rotate(direction: 1 | -1) {
    if (!image || applying) return;
    // Free selections turn with the picture; ratio presets (which change shape) start again.
    nextCrop.current = preset === 'free' ? rotateRect(crop, direction) : null;
    setRotation(rotateBy(rotation, direction));
  }

  async function apply() {
    if (!image || !size || applying || previewUrl === null) return;
    setApplying(true);
    try {
      const bytes = await renderCropToJpeg(
        image,
        rotation,
        percentToPixels(crop, size.width, size.height),
      );
      if (alive.current) onApply(bytes);
    } catch (error) {
      console.error('The cover could not be cropped', error);
      if (alive.current) {
        setApplying(false);
        onError();
      }
    }
  }

  const ready = image !== null && previewUrl !== null;

  return (
    <Dialog
      open
      fullScreen={layout === 'phone'}
      fullWidth
      maxWidth="md"
      aria-labelledby={titleId}
      data-testid="crop-dialog"
      onClose={(_event, reason) => {
        // A drag that ends on the backdrop must not throw the work away.
        if (reason !== 'backdropClick' && !applying) onCancel();
      }}
      slotProps={{
        paper: {
          onKeyDown: (event: React.KeyboardEvent) => {
            const target = event.target;
            // Enter applies, unless it is meant for a button (rotate, a preset, Cancel, Apply).
            if (
              event.key === 'Enter' &&
              target instanceof HTMLElement &&
              target.closest('button, a, input, textarea, select') === null
            ) {
              event.preventDefault();
              void apply();
            }
          },
        },
      }}
    >
      <Stack direction="row" sx={{ alignItems: 'center', px: { xs: 2, sm: 3 }, pt: 1.5, pb: 0.5 }}>
        <Typography id={titleId} variant="h6" component="h2" sx={{ flex: 1 }}>
          {t('edit_cover')}
        </Typography>
        <IconButton
          aria-label={t('bookshelf_close')}
          edge="end"
          onClick={() => !applying && onCancel()}
          data-testid="crop-close"
        >
          <CloseIcon />
        </IconButton>
      </Stack>
      <DialogContent
        sx={{ px: { xs: 1.5, sm: 3 }, py: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}
      >
        <Box
          sx={{
            flex: 1,
            minHeight: 160,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
            bgcolor: 'action.hover',
            borderRadius: 2,
            // The image area never pushes the dialog wider than the screen.
            minWidth: 0,
          }}
        >
          {ready ? (
            <ReactCrop
              crop={crop}
              aspect={aspect}
              keepSelection
              minWidth={16}
              minHeight={16}
              disabled={applying}
              ariaLabels={ariaLabels()}
              onChange={(_pixels, percent) => setCrop(percent)}
              style={{
                maxHeight: layout === 'phone' ? 'calc(100dvh - 260px)' : 'min(62dvh, 620px)',
              }}
            >
              <img
                src={previewUrl}
                alt=""
                data-testid="crop-image"
                style={{ maxHeight: 'inherit', maxWidth: '100%', display: 'block' }}
              />
            </ReactCrop>
          ) : (
            <CircularProgress aria-label={t('bookshelf_crop_loading')} data-testid="crop-loading" />
          )}
        </Box>

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <IconButton
              aria-label={t('bookshelf_crop_rotate_left')}
              onClick={() => rotate(-1)}
              aria-disabled={!ready || applying}
              data-testid="crop-rotate-left"
            >
              <RotateLeftIcon />
            </IconButton>
            <IconButton
              aria-label={t('bookshelf_crop_rotate_right')}
              onClick={() => rotate(1)}
              aria-disabled={!ready || applying}
              data-testid="crop-rotate-right"
            >
              <RotateRightIcon />
            </IconButton>
          </Box>
          <Box
            role="group"
            aria-label={t('bookshelf_crop_shape')}
            sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}
          >
            {CROP_PRESETS.map((id) => (
              <Button
                key={id}
                size="small"
                variant={preset === id ? 'contained' : 'outlined'}
                aria-pressed={preset === id}
                onClick={() => !applying && choosePreset(id)}
                data-testid={`crop-preset-${id}`}
                sx={{ minWidth: 48 }}
              >
                {t(PRESET_LABEL[id])}
              </Button>
            ))}
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, pb: 2 }}>
        <Button onClick={() => !applying && onCancel()} data-testid="crop-cancel">
          {t('cancel')}
        </Button>
        <Button
          variant="contained"
          onClick={() => void apply()}
          aria-disabled={!ready || applying}
          startIcon={applying ? <CircularProgress size={16} color="inherit" /> : undefined}
          data-testid="crop-apply"
        >
          {t('bookshelf_crop_apply')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
