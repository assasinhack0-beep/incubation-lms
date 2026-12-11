import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ImagePlus, Trash2 } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { loadAsset, processImage, uploadAsset, type AssetSlot } from '../../../lib/certAssets'
import { errorMessage } from '../../../lib/errors'
import { Busy } from '../../../components/Busy'

/** Pick → shrink to a small PNG → upload as a new version. Saved with the card's Save button. */
export function CertAssetField({ slot, label, value, onChange }: { slot: AssetSlot; label: string; value: number | null; onChange: (v: number | null) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const img = useQuery({
    queryKey: ['cert-asset', slot, value],
    enabled: !!value,
    staleTime: Infinity,
    queryFn: async () => URL.createObjectURL(new Blob([(await loadAsset(slot, value!)) as BlobPart], { type: 'image/png' })),
  })
  const pick = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    try {
      const blob = await processImage(f, slot === 'logo' ? 'logo' : 'signature')
      const v = 1 + (Math.floor(Date.now() / 1000) % 999_998)
      await uploadAsset(slot, v, blob)
      onChange(v)
      toast.success(`${label} uploaded. Save to use it.`)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-2">
        <div className="grid h-14 w-36 place-items-center overflow-hidden rounded-lg border border-white/10 bg-[#F7F3EC]">
          {value && img.data ? <img src={img.data} alt={label} className="max-h-12 max-w-32 object-contain" /> : <span className="text-[11px] text-[#5E574D]">{slot === 'logo' ? 'Default mark' : 'No image'}</span>}
        </div>
        <button type="button" className="btn-ghost px-2.5 py-1.5 text-xs" onClick={() => input.current?.click()} disabled={busy} data-testid={`cert-upload-${slot}`}>
          <Busy busy={busy} text="Uploading…" icon={<ImagePlus size={14} />}>{value ? 'Replace' : 'Upload'}</Busy>
        </button>
        {value && <button type="button" className="btn-ghost px-2 py-1.5 text-xs" onClick={() => onChange(null)} aria-label={`Remove ${label}`}><Trash2 size={14} /></button>}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => pick(e.target.files?.[0])} data-testid={`cert-file-${slot}`} />
      </div>
    </div>
  )
}
