import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Camera, Check, ImagePlus, Trash2 } from 'lucide-react'
import { loadImage, renderAvatar } from '../lib/avatar'
import { useSetAvatar } from '../lib/queries/avatar'
import { errorMessage } from '../lib/supabase'
import { Avatar, Modal } from './ui'
import { Busy } from './Busy'

const VP = 240 // crop viewport, CSS px

interface View { x: number; y: number; zoom: number }

/** Pick a photo, drag/zoom to a square, save as a small WebP. Used by students (self) and trainers. */
export function AvatarEditor({ userId, name, version, open, onClose }: {
  userId: string; name: string; version: number | null | undefined; open: boolean; onClose: () => void
}) {
  const set = useSetAvatar(userId)
  const fileRef = useRef<HTMLInputElement>(null)
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null)

  useEffect(() => { if (!open) setImg(null) }, [open])

  const base = img ? Math.max(VP / img.naturalWidth, VP / img.naturalHeight) : 1
  const clamp = (v: View): View => {
    if (!img) return v
    const s = base * v.zoom
    return { zoom: v.zoom, x: Math.min(0, Math.max(VP - img.naturalWidth * s, v.x)), y: Math.min(0, Math.max(VP - img.naturalHeight * s, v.y)) }
  }

  const pick = async (f: File | undefined) => {
    if (!f) return
    try {
      const i = await loadImage(f)
      const s = Math.max(VP / i.naturalWidth, VP / i.naturalHeight)
      setImg(i)
      setView({ zoom: 1, x: (VP - i.naturalWidth * s) / 2, y: (VP - i.naturalHeight * s) / 2 })
    } catch (e) { toast.error(errorMessage(e)) }
    if (fileRef.current) fileRef.current.value = ''
  }

  const zoomTo = (z: number) => setView((v) => {
    const s = base * v.zoom, s2 = base * z
    const cx = (VP / 2 - v.x) / s, cy = (VP / 2 - v.y) / s
    return clamp({ zoom: z, x: VP / 2 - cx * s2, y: VP / 2 - cy * s2 })
  })

  const save = async () => {
    if (!img) return
    const s = base * view.zoom
    try {
      const blob = await renderAvatar(img, { sx: -view.x / s, sy: -view.y / s, size: VP / s })
      await set.mutateAsync(blob)
      toast.success('Photo updated'); onClose()
    } catch (e) { toast.error(errorMessage(e)) }
  }

  const remove = () => set.mutate(null, {
    onSuccess: () => { toast.success('Photo removed'); onClose() },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <Modal open={open} onClose={onClose} title="Profile photo">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      {img ? (
        <div className="flex flex-col items-center gap-4">
          <div
            className="relative touch-none overflow-hidden rounded-full border border-white/15 bg-ink-900 select-none"
            style={{ width: VP, height: VP, cursor: drag.current ? 'grabbing' : 'grab' }}
            onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); drag.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y } }}
            onPointerMove={(e) => { const d = drag.current; if (d) setView((v) => clamp({ ...v, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py })) }}
            onPointerUp={() => { drag.current = null }}
            onWheel={(e) => zoomTo(Math.min(4, Math.max(1, view.zoom - e.deltaY / 500)))}
            data-testid="avatar-crop"
          >
            <img src={img.src} alt="" draggable={false} className="pointer-events-none absolute max-w-none origin-top-left"
              style={{ left: view.x, top: view.y, width: img.naturalWidth * base * view.zoom, height: img.naturalHeight * base * view.zoom }} />
          </div>
          <label className="flex w-full items-center gap-3 text-sm text-ink-300">
            Zoom
            <input type="range" min={1} max={4} step={0.01} value={view.zoom} onChange={(e) => zoomTo(Number(e.target.value))} className="flex-1 accent-violet-500" aria-label="Zoom" />
          </label>
          <p className="text-xs text-ink-400">Drag to position. Saved as a small square photo.</p>
          <div className="flex w-full gap-2">
            <button className="btn-ghost flex-1" onClick={() => fileRef.current?.click()} disabled={set.isPending}><ImagePlus size={16} /> Other photo</button>
            <button className="btn-primary flex-1" onClick={save} disabled={set.isPending}><Busy busy={set.isPending} text="Uploading…" icon={<Check size={16} />}>Save photo</Busy></button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-4">
          <Avatar name={name} id={userId} v={version} size={120} />
          <p className="text-center text-sm text-ink-300">Use a clear photo of your face. JPG, PNG or WebP, up to 2 MB. Everyone in the app can see it.</p>
          <div className="flex w-full gap-2">
            <button className="btn-primary flex-1" onClick={() => fileRef.current?.click()}><Camera size={16} /> {version ? 'Change photo' : 'Choose photo'}</button>
            {!!version && <button className="btn-ghost" onClick={remove} disabled={set.isPending}><Busy busy={set.isPending} text="Removing…" icon={<Trash2 size={16} />}>Remove</Busy></button>}
          </div>
        </div>
      )}
    </Modal>
  )
}
