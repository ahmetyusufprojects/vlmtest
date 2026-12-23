import { useCallback, useEffect, useState } from 'react'
import { Activity, CircleHelp } from 'lucide-react'
import { SettingsDrawer } from './components/SettingsDrawer'
import { TopBar } from './components/TopBar'
import { ArenaTab } from './tabs/ArenaTab'
import { BatchLoraTab } from './tabs/BatchLoraTab'
import { SingleCropTab } from './tabs/SingleCropTab'
import { WorkflowTab } from './tabs/WorkflowTab'
import { DEFAULT_PROMPT, FALLBACK_VISION_MODELS, fetchVisionModels, type VisionModel } from './services/openrouter'
import { createSampleQuestion } from './utils/sampleGenerator'
import './App.css'

type TabId = 'single' | 'arena' | 'workflows' | 'batch'
const tabs: Array<{ id: TabId; label: string }> = [
  { id: 'single', label: 'Tekli kaba kırpma' },
  { id: 'arena', label: 'A/B/C/D kıyaslama' },
  { id: 'workflows', label: 'WF testleri' },
  { id: 'batch', label: 'Toplu test & LoRA' },
]

function stored(key: string, fallback: string): string {
  try { return localStorage.getItem(key) ?? fallback } catch { return fallback }
}

function persist(key: string, value: string): void {
  try { localStorage.setItem(key, value) } catch { /* Storage can be disabled or full. */ }
}

function App() {
  const [apiKey, setApiKey] = useState(() => stored('vlm-lab-api-key', ''))
  const [model, setModel] = useState(() => stored('vlm-lab-model', 'google/gemini-2.5-flash-lite'))
  const [prompt, setPrompt] = useState(() => stored('vlm-lab-prompt', DEFAULT_PROMPT))
  const [models, setModels] = useState<VisionModel[]>(FALLBACK_VISION_MODELS)
  const [modelStatus, setModelStatus] = useState<'loading' | 'live' | 'fallback'>('loading')
  const [image, setImage] = useState<string | null>(null)
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<TabId>('single')

  useEffect(() => {
    let active = true
    fetchVisionModels().then((liveModels) => {
      if (!active) return
      setModels(liveModels)
      setModelStatus('live')
      if (!liveModels.some((item) => item.id === model) && !stored('vlm-lab-model', '')) setModel(liveModels[0].id)
    }).catch(() => {
      if (active) setModelStatus('fallback')
    })
    return () => { active = false }
  }, [])

  useEffect(() => { persist('vlm-lab-api-key', apiKey) }, [apiKey])
  useEffect(() => { persist('vlm-lab-model', model) }, [model])
  useEffect(() => { persist('vlm-lab-prompt', prompt) }, [prompt])

  const loadImage = useCallback((dataUrl: string) => {
    const loaded = new Image()
    loaded.onload = () => {
      setImage(dataUrl)
      setDimensions({ width: loaded.naturalWidth, height: loaded.naturalHeight })
      setActiveTab('single')
      setSettingsOpen(false)
    }
    loaded.onerror = () => window.alert('Görsel açılamadı. Lütfen başka bir dosya deneyin.')
    loaded.src = dataUrl
  }, [])

  const makeSample = useCallback(() => loadImage(createSampleQuestion()), [loadImage])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const item = Array.from(event.clipboardData?.items ?? []).find((entry) => entry.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (!file) return
      event.preventDefault()
      const reader = new FileReader()
      reader.onload = () => { if (typeof reader.result === 'string') loadImage(reader.result) }
      reader.onerror = () => window.alert('Panodaki görsel okunamadı.')
      reader.readAsDataURL(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [loadImage])

  return (
    <div className="app-shell">
      <TopBar modelCount={models.length} onToggleSettings={() => setSettingsOpen((open) => !open)} imageLoaded={Boolean(image)} />
      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        apiKey={apiKey}
        onApiKeyChange={setApiKey}
        onSaveApiKey={() => setSettingsOpen(false)}
        model={model}
        onModelChange={setModel}
        models={models}
        onImage={loadImage}
        onSample={makeSample}
        hasImage={Boolean(image)}
      />
      <main>
        <div className="workspace-meta">
          <div className="model-status"><Activity size={14} className={modelStatus === 'loading' ? 'status-pulse' : ''} /><span>{modelStatus === 'loading' ? 'Yerleşik Vision modelleri hazır · canlı liste yükleniyor' : modelStatus === 'live' ? 'OpenRouter Vision model listesi güncel' : 'Çevrimdışı yedek model listesi'}</span></div>
          <span className="workspace-hint"><CircleHelp size={13} /> Ön işlem yerel · VLM görselleri OpenRouter’a gönderir</span>
        </div>
        <nav className="tab-strip" aria-label="Laboratuvar sekmeleri">
          {tabs.map((tab, index) => <button key={tab.id} type="button" className={`tab-button ${activeTab === tab.id ? 'tab-active' : ''}`} onClick={() => setActiveTab(tab.id)}><span className="tab-number">0{index + 1}</span>{tab.label}</button>)}
        </nav>
        {activeTab === 'single' && <SingleCropTab image={image} dimensions={dimensions} apiKey={apiKey} model={model} models={models} prompt={prompt} onPromptChange={setPrompt} />}
        {activeTab === 'arena' && <ArenaTab image={image} dimensions={dimensions} apiKey={apiKey} models={models} defaultModel={model} prompt={prompt} />}
        {activeTab === 'workflows' && <WorkflowTab image={image} dimensions={dimensions} apiKey={apiKey} model={model} prompt={prompt} />}
        {activeTab === 'batch' && <BatchLoraTab apiKey={apiKey} model={model} prompt={prompt} />}
      </main>
      <footer className="app-footer"><span>VLM Soru Laboratuvarı <i>·</i> İstemci taraflı test aracı</span><span>{dimensions ? `${dimensions.width} × ${dimensions.height} px` : 'Görsel yüklenmedi'}</span></footer>
    </div>
  )
}

export default App
