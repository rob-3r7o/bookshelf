// How wide a picture has to be to count as the cover of a suggestion. No Dart counterpart.

/**
 * Open Library answers a cover it does not have with a picture of one pixel, and some editions have
 * one that says "No image available", 60 x 40. The narrowest real one of 450 had 73.
 */
export const LEAST_COVER_WIDTH = 70;
