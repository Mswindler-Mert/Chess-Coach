/** Drawing units as a CSS length. */
export const u = (units: number): string => `calc(${units} * var(--u))`
