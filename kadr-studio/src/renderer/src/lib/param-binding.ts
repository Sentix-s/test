/** Binds an animatable clip parameter to UI controls (value, edit, keyframes). */
import { hasKeyframes, keyframeAt, param, removeKeyframeAt, setStaticParam, upsertKeyframe } from '@shared/keyframes'
import type { Clip } from '@shared/types'
import type { KeyframeCtl } from '../components/ui/kit'
import { useProject } from '../store/project'
import { useUI } from '../store/ui'

export interface ParamBinding {
  value: number
  set: (v: number) => void
  begin: () => void
  end: () => void
  kf: KeyframeCtl
}

export function bindParam(clip: Clip, path: string, time: number, label = 'Change'): ParamBinding {
  const local = Math.max(0, Math.min(clip.duration, time - clip.start))
  const st = useProject.getState()
  const value = param(clip, path, local)
  const animated = hasKeyframes(clip, path)
  const atKf = !!keyframeAt(clip, path, local)
  const kfs = clip.keyframes[path] ?? []
  return {
    value,
    begin: () => st.begin(label),
    end: () => useProject.getState().commit(),
    set: (v: number) => {
      useProject.getState().edit(label, (d) => {
        const c = d.clips[clip.id]
        if (!c) return
        if (hasKeyframes(c, path)) upsertKeyframe(c.keyframes, path, local, v)
        else setStaticParam(c, path, v)
      })
    },
    kf: {
      has: animated,
      at: atKf,
      toggle: () => {
        useProject.getState().edit(atKf ? 'Remove keyframe' : 'Add keyframe', (d) => {
          const c = d.clips[clip.id]
          if (!c) return
          if (atKf) removeKeyframeAt(c.keyframes, path, local)
          else upsertKeyframe(c.keyframes, path, local, param(c, path, local))
        })
      },
      prev: () => {
        const k = [...kfs].reverse().find((x) => x.t < local - 1e-3)
        if (k) useUI.getState().setTime(clip.start + k.t)
      },
      next: () => {
        const k = kfs.find((x) => x.t > local + 1e-3)
        if (k) useUI.getState().setTime(clip.start + k.t)
      }
    }
  }
}
