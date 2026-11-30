/** UI counterpart to WordCloudLimits and migration V86. */
export const WORD_CLOUD_MIN_RESPONSES = 1;
export const WORD_CLOUD_MAX_RESPONSES = 10;
export const WORD_CLOUD_RESPONSE_COUNTS = Array.from(
  { length: WORD_CLOUD_MAX_RESPONSES - WORD_CLOUD_MIN_RESPONSES + 1 },
  (_, index) => WORD_CLOUD_MIN_RESPONSES + index,
);

export function validWordCloudResponseCount(value: number) {
  return Number.isInteger(value)
    && value >= WORD_CLOUD_MIN_RESPONSES
    && value <= WORD_CLOUD_MAX_RESPONSES;
}
