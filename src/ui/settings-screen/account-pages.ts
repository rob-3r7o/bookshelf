// The account page and the privacy page as one module: the first script then names one file to load
// for both, and for the privacy page shown without the library (app-routes.tsx, database-gate.tsx).
export { default as PrivacyAlone } from './privacy-alone';
export { SettingsAccountScreen } from './settings-account-screen';
export { SettingsPrivacyScreen } from './settings-privacy-screen';
