/* Files picked on the upload screen, held in memory until the reading screen sends them.
   Files can't be saved with the answers, so a reload simply forgets them. */
let files: File[] = []
let reading: { key: File[]; job: Promise<unknown> } | null = null

export const pendingPlan = {
  get: () => files,
  set: (next: File[]) => { files = next },
  /** Runs the job once per set of files, even if the screen mounts twice. */
  once<T>(job: () => Promise<T>): Promise<T> {
    if (!reading || reading.key !== files) reading = { key: files, job: job() }
    return reading.job as Promise<T>
  },
}
