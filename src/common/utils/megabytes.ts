import { uiLocale } from "@common/i18n/i18n";

/**
 * A size in megabytes with one decimal, in the display language's number format ("58.6", "58,6"): the
 * way the dialogs, the model lists and the menus show sizes
 */
export function formatMegabytes(bytes: number, decimals = 1): string {
  return new Intl.NumberFormat(uiLocale(), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(bytes / 1_000_000);
}
