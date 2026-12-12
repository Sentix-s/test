import type { MediaItem } from '@shared/types'

export function mediaUrl(path: string): string {
  return `media://file/${encodeURIComponent(path)}`
}

/** Path the preview should decode: the proxy when enabled/required. */
export function previewPath(m: MediaItem, useProxies: boolean): string {
  if (m.proxyPath && (useProxies || m.needsProxy)) return m.proxyPath
  return m.path
}
