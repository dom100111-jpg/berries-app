export type CurrencyRateRow = {
  id?: string;
  base_currency?: string | null;
  quote_currency?: string | null;
  from_currency?: string | null;
  to_currency?: string | null;
  rate?: number | string | null;
  updated_at?: string | null;
};

export function cleanCurrency(value?: string | null) {
  return String(value || "USD").trim().toUpperCase();
}

export function cleanAmount(value?: number | string | null) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

export function getCurrencySymbol(currency?: string | null) {
  const code = cleanCurrency(currency);

  const symbols: Record<string, string> = {
    AED: "د.إ",
    AUD: "A$",
    BRL: "R$",
    BWP: "P",
    CAD: "C$",
    CHF: "CHF",
    CNY: "¥",
    DKK: "kr",
    EUR: "€",
    GBP: "£",
    GHS: "GH₵",
    HKD: "HK$",
    IDR: "Rp",
    INR: "₹",
    JPY: "¥",
    KES: "KSh",
    KRW: "₩",
    LSL: "L",
    MWK: "MK",
    MXN: "MX$",
    MYR: "RM",
    MZN: "MT",
    NAD: "N$",
    NGN: "₦",
    NOK: "kr",
    NZD: "NZ$",
    PHP: "₱",
    QAR: "ر.ق",
    RWF: "RF",
    SAR: "﷼",
    SEK: "kr",
    SGD: "S$",
    SZL: "E",
    THB: "฿",
    TWD: "NT$",
    TZS: "TSh",
    UGX: "USh",
    USD: "$",
    VND: "₫",
    ZAR: "R",
    ZMW: "ZK",
  };

  return symbols[code] || `${code} `;
}

export function formatCurrency(
  amount?: number | string | null,
  currency?: string | null
) {
  const safeAmount = cleanAmount(amount);
  const safeCurrency = cleanCurrency(currency);

  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safeAmount);
  } catch {
    return `${getCurrencySymbol(safeCurrency)} ${safeAmount.toFixed(2)}`;
  }
}

function getRateFrom(row: CurrencyRateRow) {
  return cleanCurrency(row.from_currency || row.base_currency);
}

function getRateTo(row: CurrencyRateRow) {
  return cleanCurrency(row.to_currency || row.quote_currency);
}

export function findRate(
  rates: CurrencyRateRow[],
  fromCurrency?: string | null,
  toCurrency?: string | null
) {
  const from = cleanCurrency(fromCurrency);
  const to = cleanCurrency(toCurrency);

  if (from === to) return 1;

  const direct = rates.find(
    (rate) => getRateFrom(rate) === from && getRateTo(rate) === to
  );

  if (direct) {
    const value = cleanAmount(direct.rate);
    return value > 0 ? value : 0;
  }

  const reverse = rates.find(
    (rate) => getRateFrom(rate) === to && getRateTo(rate) === from
  );

  if (reverse) {
    const value = cleanAmount(reverse.rate);
    return value > 0 ? 1 / value : 0;
  }

  const fromToUsd = rates.find(
    (rate) => getRateFrom(rate) === from && getRateTo(rate) === "USD"
  );

  const usdToTo = rates.find(
    (rate) => getRateFrom(rate) === "USD" && getRateTo(rate) === to
  );

  if (fromToUsd && usdToTo) {
    const first = cleanAmount(fromToUsd.rate);
    const second = cleanAmount(usdToTo.rate);
    if (first > 0 && second > 0) return first * second;
  }

  const usdToFrom = rates.find(
    (rate) => getRateFrom(rate) === "USD" && getRateTo(rate) === from
  );

  const toToUsd = rates.find(
    (rate) => getRateFrom(rate) === to && getRateTo(rate) === "USD"
  );

  if (usdToFrom && toToUsd) {
    const first = cleanAmount(usdToFrom.rate);
    const second = cleanAmount(toToUsd.rate);
    if (first > 0 && second > 0) return (1 / first) * (1 / second);
  }

  return 0;
}

export function convertCurrency({
  amount,
  fromCurrency,
  toCurrency,
  rates,
}: {
  amount?: number | string | null;
  fromCurrency?: string | null;
  toCurrency?: string | null;
  rates: CurrencyRateRow[];
}) {
  const safeAmount = cleanAmount(amount);
  const from = cleanCurrency(fromCurrency);
  const to = cleanCurrency(toCurrency);

  if (from === to) return safeAmount;

  const rate = findRate(rates, from, to);

  if (!rate || rate <= 0) {
    return safeAmount;
  }

  return safeAmount * rate;
}

export function formatConvertedCurrency({
  amount,
  fromCurrency,
  toCurrency,
  rates,
}: {
  amount?: number | string | null;
  fromCurrency?: string | null;
  toCurrency?: string | null;
  rates: CurrencyRateRow[];
}) {
  const converted = convertCurrency({
    amount,
    fromCurrency,
    toCurrency,
    rates,
  });

  return formatCurrency(converted, toCurrency);
}