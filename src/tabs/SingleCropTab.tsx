import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Download, Play, RotateCcw } from 'lucide-react'
import { InteractiveCropCanvas } from '../components/InteractiveCropCanvas'
import { estimatedCost, parseBox, parseJsonResponse, requestVision, type VisionModel } from '../services/openrouter'
import { boxToNormalized, cropImage, intersectionOverUnion, normalizedToBox, paddedBox, stretchToSquare, type Box, type CoordinateOrder } from '../utils/geometry'

type Props = {
  image: string | null
  dimensions: { width: number; height: number } | null
  apiKey: string
  model: string
  models: VisionModel[]
  prompt: string
  onPromptChange: (value: string) => void
}

export function SingleCropTab({ image, dimensions, apiKey, model, models, prompt, onPromptChange }: Props) {
  const [rawBox, setRawBox] = useState<Box | null>(null)
  const [editedBox, setEditedBox] = useState<Box | null>(null)
  const [rawText, setRawText] = useState('')
  const [rawResponse, setRawResponse] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [order, setOrder] = useState<CoordinateOrder>('yx')
  const [paddingX, setPaddingX] = useState(() => {
    try { return Number(localStorage.getItem('vlm-lab-padding-x') ?? 0.06) } catch { return 0.06 }
  })
  const [paddingY, setPaddingY] = useState(() => {
    try { return Number(localStorage.getItem('vlm-lab-padding-y') ?? 0.06) } catch { return 0.06 }
  })
  const [paddingLocked, setPaddingLocked] = useState(true)
  const [stretch, setStretch] = useState(true)
  const [metrics, setMetrics] = useState<{ latencyMs: number; promptTokens: number; completionTokens: number; cost: number } | null>(null)

  const padded = useMemo(() => rawBox && dimensions ? paddedBox(rawBox, dimensions.width, dimensions.height, paddingX, paddingY) : null, [dimensions, paddingX, paddingY, rawBox])
  const finalBox = editedBox ?? padded
  const [cropUrl, setCropUrl] = useState<string | null>(null)
  const selectedModel = models.find((item) => item.id === model)

  useEffect(() => {
    try {
      localStorage.setItem('vlm-lab-padding-x', String(paddingX))
      localStorage.setItem('vlm-lab-padding-y', String(paddingY))
    } catch { /* Local storage can be disabled by the browser. */ }
  }, [paddingX, paddingY])

  useEffect(() => {
    if (paddingLocked) setPaddingY(paddingX)
  }, [paddingLocked, paddingX])

  useEffect(() => {
    if (!image || !dimensions || !finalBox) {
      setCropUrl(null)
      return
    }
    let active = true
    void loadImage(image).then((source) => {
      if (active) setCropUrl(cropImage(source, finalBox, dimensions.width, dimensions.height))
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Kırpım önizlemesi oluşturulamadı.')
    })
    return () => { active = false }
  }, [dimensions, finalBox, image])

  const analyze = async () => {
    if (!image || !dimensions) return
    setBusy(true)
    setError('')
    setMetrics(null)
    setRawResponse('')
    try {
      let payload = image
      if (stretch) {
        const source = await loadImage(image)
        payload = stretchToSquare(source).dataUrl
      }
      const requestPrompt = order === 'yx'
        ? prompt
        : `${prompt}\n\nReturn the box coordinate values in [xmin, ymin, xmax, ymax] order instead of [ymin, xmin, ymax, xmax].`
      const result = await requestVision(apiKey, model, payload, requestPrompt)
      const json = parseJsonResponse(result.text)
      const box = parseBox(json, dimensions.width, dimensions.height, order)
      setRawBox(box)
      setEditedBox(null)
      setRawText(JSON.stringify(json, null, 2))
      setRawResponse(result.raw)
      setMetrics({ latencyMs: result.latencyMs, promptTokens: result.promptTokens, completionTokens: result.completionTokens, cost: result.cost || estimatedCost(result.promptTokens, result.completionTokens, selectedModel) })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Analiz sırasında beklenmeyen bir hata oluştu.')
    } finally {
      setBusy(false)
    }
  }

  const swapCoordinates = () => {
    if (!rawBox || !dimensions) {
      setOrder((current) => current === 'yx' ? 'xy' : 'yx')
      return
    }
    const newOrder = order === 'yx' ? 'xy' : 'yx'
    setRawBox(normalizedToBox(boxToNormalized(rawBox, dimensions.width, dimensions.height, order), dimensions.width, dimensions.height, newOrder))
    setEditedBox(null)
    setOrder(newOrder)
  }

  if (!image || !dimensions) return <EmptyState />

  return (
    <div className="tab-content">
      <div className="section-heading">
        <div><p className="eyebrow">01 / KIRPMA LABORATUVARI</p><h1>Tekli kaba kırpma</h1><p className="muted">VLM tahminini inceleyin, güvenlik payını ayarlayın ve kutuyu dokunarak düzeltin.</p></div>
        <button className="button button-primary" type="button" onClick={analyze} disabled={busy || !model || !apiKey}><Play size={16} fill="currentColor" /> {busy ? 'Analiz ediliyor…' : 'Soruyu bul'}</button>
      </div>
      <div className="single-layout">
        <section className="panel controls-panel">
          <label className="field-label" htmlFor="prompt">Vision istemi</label>
          <textarea id="prompt" rows={6} value={prompt} onChange={(event) => onPromptChange(event.target.value)} />
          <div className="control-divider" />
          <div className="control-row"><strong>Ön işleme</strong><label className="toggle"><input type="checkbox" checked={stretch} onChange={(event) => setStretch(event.target.checked)} /><span /> Kareye esnet</label></div>
          <div className="control-row"><span>Koordinat sırası</span><button type="button" className="button button-secondary button-small" onClick={swapCoordinates}><ArrowLeftRight size={14} /> X/Y değiştir · {order === 'yx' ? 'Y-X' : 'X-Y'}</button></div>
          <div className="padding-heading"><strong>Güvenlik payı</strong><label className="toggle compact-toggle"><input type="checkbox" checked={paddingLocked} onChange={(event) => {
            setPaddingLocked(event.target.checked)
            if (event.target.checked) setPaddingY(paddingX)
          }} /><span /> Kilitli</label></div>
          <PaddingSlider label="Yatay" value={paddingX} onChange={(value) => { setEditedBox(null); setPaddingX(value); if (paddingLocked) setPaddingY(value) }} />
          <PaddingSlider label="Dikey" value={paddingY} onChange={(value) => { setEditedBox(null); setPaddingY(value) }} disabled={paddingLocked} />
          {error && <div role="alert" className="error-box">{error}</div>}
          {metrics && <div className="metrics-grid">
            <Metric label="Gecikme" value={`${metrics.latencyMs} ms`} />
            <Metric label="Token" value={`${metrics.promptTokens + metrics.completionTokens}`} />
            <Metric label="Tahmini maliyet" value={`$${metrics.cost.toFixed(6)}`} />
          </div>}
          {rawText && <details className="raw-json"><summary>Model JSON yanıtı</summary><pre>{rawText}</pre></details>}
          {rawResponse && <details className="raw-json"><summary>Ham API yanıtı</summary><pre>{rawResponse}</pre></details>}
        </section>
        <div className="visual-column">
          <section className="panel image-panel">
            <div className="panel-header"><div><strong>Kaynak görüntü</strong><span>{dimensions.width} × {dimensions.height} px</span></div><div className="legend"><span><i className="legend-dashed" />VLM</span><span><i className="legend-solid" />Son kutu</span></div></div>
            <InteractiveCropCanvas image={image} width={dimensions.width} height={dimensions.height} editable={Boolean(finalBox)} onChange={setEditedBox} boxes={[
              ...(rawBox ? [{ box: rawBox, color: '#b2a7c7', label: 'VLM', dashed: true }] : []),
              ...(finalBox ? [{ box: finalBox, color: '#7965de', label: editedBox ? 'Düzenlendi' : 'Kırpma' }] : []),
            ]} />
          </section>
          <section className="panel preview-panel">
            <div className="panel-header"><div><strong>Kırpma önizlemesi</strong><span>Padding ve düzeltmeler anında uygulanır</span></div>
              {cropUrl && <a className="button button-secondary button-small" href={cropUrl} download="soru-kirpimi.png"><Download size={14} /> PNG indir</a>}
            </div>
            {cropUrl ? <img className="crop-preview" src={cropUrl} alt="Kırpılmış soru önizlemesi" /> : <div className="preview-placeholder">Analizden sonra soru kırpımı burada görünür.</div>}
            {rawBox && finalBox && <div className="comparison-stats"><span>VLM ↔ son kutu <strong>{Math.round(Math.hypot((rawBox.xmin + rawBox.xmax - finalBox.xmin - finalBox.xmax) / 2, (rawBox.ymin + rawBox.ymax - finalBox.ymin - finalBox.ymax) / 2))} px</strong></span><span>IoU <strong>{(intersectionOverUnion(rawBox, finalBox) * 100).toFixed(1)}%</strong></span><button className="text-button" type="button" onClick={() => setEditedBox(null)}><RotateCcw size={13} /> Sıfırla</button></div>}
          </section>
        </div>
      </div>
    </div>
  )
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Görsel ön işleme için açılamadı.'))
    image.src = source
  })
}

function PaddingSlider({ label, value, onChange, disabled = false }: { label: string; value: number; onChange: (value: number) => void; disabled?: boolean }) {
  return <label className={`range-row ${disabled ? 'range-disabled' : ''}`}><span>{label}</span><input type="range" min="0" max="15" step="0.5" value={value * 100} disabled={disabled} onChange={(event) => onChange(Number(event.target.value) / 100)} /><output>{Math.round(value * 100)}%</output></label>
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="metric"><span>{label}</span><strong>{value}</strong></div>
}

function EmptyState() {
  return <div className="empty-main"><div className="empty-icon">✳</div><p className="eyebrow">GÖRSEL GEREKLİ</p><h1>Bir soruyu laboratuvara alın</h1><p>Ayarlar / Görsel çekmecesinden fotoğraf yükleyin veya sentetik bir örnek üretin.</p><span>İpucu: Ekran görüntüsünü Ctrl+V ile de yapıştırabilirsiniz.</span></div>
}
