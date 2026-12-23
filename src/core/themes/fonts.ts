// Port of Constants.fonts (lib/core/constants/constants.dart). `id` is the family name Openreads
// stores in ThemeBloc's `font_family`; `css` is the family name of the @fontsource package.
export interface AppFont {
  id: string;
  /** Shown to the user; font names are not translated. */
  label: string;
  css: string;
}

const font = (label: string, css = label): AppFont => ({
  id: label.replaceAll(' ', ''),
  label,
  css,
});

export const APP_FONTS: readonly AppFont[] = [
  font('Atkinson Hyperlegible'),
  font('Open Dyslexic', 'OpenDyslexic'),
  font('Nunito'),
  font('Jost'),
  font('Barlow'),
  font('Inter'),
  font('Kanit'),
  font('Lato'),
  font('Lora'),
  font('Montserrat'),
  font('Playfair Display'),
  font('Poppins'),
  font('Raleway'),
  font('Sofia Sans'),
  font('Quicksand'),
];

export const appFont = (id: string | null): AppFont | null =>
  APP_FONTS.find((f) => f.id === id) ?? null;
