/**
 * Shows everything the API sends (wind to 0.1 mph, rain and snow to 0.001 in/hr). Rounding further
 * could print a Low value as the Moderate limit. A missing forecast must not look like zero.
 */
const formatAmount = (value: number | null, digits: number) => {
  if (value === null) return 'n/a'
  const text = value.toFixed(digits)
  return Number(text) === 0 ? '0' : text
}

export const formatWind = (mph: number | null) => formatAmount(mph, 1)
export const formatPrecipitation = (inPerHour: number | null) => formatAmount(inPerHour, 3)
