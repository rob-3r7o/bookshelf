// The shape of /licences.json, written at build time by scripts/licences.ts and read by the
// third-party licences screen.
export interface LicencePackage {
  name: string;
  version: string;
  /** SPDX expression, as the package declares it. */
  licence: string;
  /** Licence files, as indexes into `texts`; at least one. */
  texts: number[];
  /** NOTICE files, likewise. */
  notices: number[];
}

export interface LicenceData {
  packages: LicencePackage[];
  /** Each distinct file once: packages whose files are identical share it. */
  texts: string[];
}
