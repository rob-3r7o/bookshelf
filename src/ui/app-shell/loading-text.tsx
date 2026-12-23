import { t, type StringKey } from '../../core/i18n/en';

/** Shown while a screen loads. A component, because the route table is made before the language is known. */
export function LoadingText({ text }: { text: StringKey }) {
  return <p role="status">{t(text)}</p>;
}
