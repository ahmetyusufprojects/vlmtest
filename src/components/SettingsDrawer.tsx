import { useRef, useState } from 'react'
import { ImagePlus, KeyRound, WandSparkles, X } from 'lucide-react'
import type { VisionModel } from '../services/openrouter'
import { ModelSelector } from './ModelSelector'

type Props = {
  open: boolean
  onClose: () => void
  apiKey: string
  onApiKeyChange: (value: string) => void
  onSaveApiKey: () => void
  model: string
  onModelChange: (value: string) => void
  models: VisionModel[]
  onImage: (dataUrl: string) => void
  onSample: () => void
  hasImage: boolean
}

export function SettingsDrawer({ open, onClose, apiKey, onApiKeyChange, onSaveApiKey, model, onModelChange, models, onImage, onSample, hasImage }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const loadFile = (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      window.alert('Lütfen bir görsel dosyası seçin.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImage(reader.result)
        onClose()
      }
    }
    reader.onerror = () => window.alert('Görsel okunamadı.')
    reader.readAsDataURL(file)
  }

  return (
    <section className={`settings-drawer ${open ? 'drawer-open' : ''}`} aria-hidden={!open}>
      <div className="drawer-heading">
        <div><p className="eyebrow">ÇALIŞMA ALANI</p><h2>Ayarlar ve görsel</h2></div>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Ayarları kapat"><X size={18} /></button>
      </div>
      <div className="drawer-grid">
        <div className="drawer-column">
          <label className="field-label" htmlFor="api-key"><KeyRound size={14} /> OpenRouter API anahtarı</label>
          <input id="api-key" type="password" autoComplete="off" value={apiKey} onChange={(event) => onApiKeyChange(event.target.value)} placeholder="sk-or-v1-…" />
          <p className="field-help">Anahtarınız yalnızca bu tarayıcının yerel depolamasında saklanır.</p>
          <button className="button button-secondary button-small save-key" type="button" onClick={onSaveApiKey}>Anahtarı kaydet</button>
          <ModelSelector label="Varsayılan Vision modeli" models={models} value={model} onChange={onModelChange} />
        </div>
        <div className="drawer-column">
          <label className="field-label"><ImagePlus size={14} /> Sınav görseli</label>
          <button className={`upload-zone ${dragging ? 'upload-active' : ''}`} type="button" onClick={() => inputRef.current?.click()} onDragOver={(event) => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            loadFile(event.dataTransfer.files[0])
          }}>
            <ImagePlus size={22} />
            <strong>{hasImage ? 'Başka bir görsel seçin' : 'Görsel yükle veya bırak'}</strong>
            <span>JPG, PNG, WebP · Ctrl+V ile yapıştır</span>
          </button>
          <input ref={inputRef} className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={(event) => loadFile(event.target.files?.[0])} />
          <button className="button button-secondary sample-button" type="button" onClick={() => { onSample(); onClose() }}><WandSparkles size={16} /> Örnek soru üret</button>
        </div>
      </div>
    </section>
  )
}
