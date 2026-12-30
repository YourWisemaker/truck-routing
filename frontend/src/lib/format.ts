/** A missing forecast must not look like zero. */
export const formatAmount = (value: number | null, digits: number) =>
  value === null ? 'n/a' : value.toFixed(digits)
