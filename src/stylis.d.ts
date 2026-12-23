// stylis has no types of its own; only its prefixer is used (src/ui/direction.ts).
declare module 'stylis' {
  import type { StylisPlugin } from '@emotion/cache';
  export const prefixer: StylisPlugin;
}
