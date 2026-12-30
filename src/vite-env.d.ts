/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEV_TOOLS?: string;
  /** '1': with "Sync automatically", which is not released yet. */
  readonly VITE_AUTO_SYNC?: string;
  readonly VITE_APP_VERSION?: string;
  /** Another place for the files of Discover than the data site (tests, trying out). */
  readonly VITE_DISCOVER_DATA_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
