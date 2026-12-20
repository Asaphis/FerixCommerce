/**
 * Money is formatted for the market this deployment is configured for.
 *
 * This used to be a literal `$` and `en-US`, which meant every price in the
 * product was hardcoded to dollars no matter what currency the catalogue was
 * priced in - the one place where a wrong assumption shows on every screen.
 * The currency and locale come from configuration; USD/en-US is the default, not
 * the assumption.
 */
const CURRENCY = (
  process.env.NEXT_PUBLIC_FERIXAS_CURRENCY ??
  process.env.FERIXAS_CURRENCY ??
  "USD"
).toUpperCase();

const LOCALE =
  process.env.NEXT_PUBLIC_FERIXAS_LOCALE ?? process.env.FERIXAS_LOCALE ?? "en-US";

const withCents = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: CURRENCY,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const withoutCents = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: CURRENCY,
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export const currency = CURRENCY;
export const locale = LOCALE;

export const money = (value: number, opts: { cents?: boolean } = {}) => {
  const cents = opts.cents ?? value % 1 !== 0;
  return (cents ? withCents : withoutCents).format(Number.isFinite(value) ? value : 0);
};

export const compact = (value: number) =>
  new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 }).format(value);

export const dateShort = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export const dateLong = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export const relative = (iso: string) => {
  const days = Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months <= 1 ? "last month" : `${months} months ago`;
};

export const titleCase = (value: string) =>
  value
    .split(/[-_\s]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
