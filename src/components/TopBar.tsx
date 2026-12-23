import { Settings2, ScanLine } from 'lucide-react'

type Props = { modelCount: number; onToggleSettings: () => void; imageLoaded: boolean }

export function TopBar({ modelCount, onToggleSettings, imageLoaded }: Props) {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark"><ScanLine size={17} /></span>
        <strong>VLM Soru Laboratuvarı</strong>
        <span className="live-badge"><i /> {modelCount} model</span>
      </div>
      <button className="button button-quiet topbar-action" type="button" onClick={onToggleSettings}>
        <Settings2 size={16} /> Ayarlar / Görsel {imageLoaded && <span className="image-dot" />}
      </button>
    </header>
  )
}
