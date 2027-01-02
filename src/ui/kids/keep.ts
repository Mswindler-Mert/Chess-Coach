/**
 * Browsers may delete what a site has stored when the disk is full or the site was not opened for
 * long. Asked to, they keep it; some say no, or cannot be asked on a plain http address.
 */
export async function keepStorage(): Promise<boolean> {
  try {
    const { storage } = navigator
    return (await storage.persisted()) || (await storage.persist())
  } catch {
    return false
  }
}
