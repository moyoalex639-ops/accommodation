export const UPLOAD_KEY_RE =
  /^listings\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/
export const DEMO_KEY_RE = /^demo\/room-[1-6]\.jpg$/

/** Turn a stored image key into a public URL. */
export function imageUrlFor(key: string | null | undefined): string | null {
  if (!key) return null
  if (DEMO_KEY_RE.test(key)) return `/demo/${key.slice('demo/'.length)}`
  if (UPLOAD_KEY_RE.test(key)) return `/api/images/${key}`
  return null
}
