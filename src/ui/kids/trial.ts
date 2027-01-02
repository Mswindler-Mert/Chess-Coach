/**
 * Looking around without playing: `?deneme` in the address of the development server opens every
 * place. Nothing is read from or written to the child's record. The published site has no such door.
 */
export const isTrial = (): boolean =>
  import.meta.env.DEV && new URLSearchParams(window.location.search).has('deneme')
