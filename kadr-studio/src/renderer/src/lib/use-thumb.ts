import { useEffect, useState } from 'react'
import { requestThumb } from '../engine/thumbs'
import type { EffectInstance } from '@shared/types'

/** GPU-rendered preview thumbnail of a filter or effect (cached). */
export function useThumb(key: string, opts: { filter?: string; effect?: EffectInstance }): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => requestThumb(key, opts, setUrl), [key])
  return url || null
}

/** Poster frame of a media file (cached by the main process). */
export function usePoster(path: string | null, time: number, isImage: boolean): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!path) return
    let alive = true
    if (isImage) {
      setUrl(`media://file/${encodeURIComponent(path)}`)
      return
    }
    window.api
      .frame(path, time, 180)
      .then((f) => alive && setUrl(`media://file/${encodeURIComponent(f)}`))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [path, time, isImage])
  return url
}
