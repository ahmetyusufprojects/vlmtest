import { useEffect, useState } from 'react'
import { Play, X } from 'lucide-react'
import { InteractiveCropCanvas, type OverlayBox } from '../components/InteractiveCropCanvas'
import { ModelSelector } from '../components/ModelSelector'
import { estimatedCost, parseBox, parseJsonResponse, requestVision, type VisionModel } from '../services/openrouter'
import { intersectionOverUnion, stretchToSquare, type Box, type CoordinateOrder } from '../utils/geometry'

type Props = { image: string | null; dimensions: { width: number; height: number } | null; apiKey: string; models: VisionModel[]; defaultModel: string; prompt: string }
type Slot = { model: string; stretch: boolean; order: CoordinateOrder; visible: boolean }
type Result = { box: Box; latencyMs: number; cost: number; model: string; error?: string; crop: string }
const colors = ['#715ce3', '#f08c46', '#20a786', '#dc5d84']

function storedSlots(defaultModel: string): Slot[] {
  try {
    const saved = localStorage.getItem('vlm-lab-arena-slots')
    if (saved) {
      const slots: unknown = JSON.parse(saved)
      if (Array.isArray(slots) && slots.length >= 2 && slots.length <= 4
        && slots.every((slot): slot is Slot => Boolean(slot && typeof slot === 'object'
          && typeof slot.model === 'string'
          && typeof slot.stretch === 'boolean'
          && (slot.order === 'yx' || slot.order === 'xy')
          && typeof slot.visible === 'boolean'))
        && new Set(slots.map((slot) => slot.model.trim())).size === slots.length) return slots
    }
  } catch { /* Invalid persisted slot settings are ignored. */ }
  const defaults: Slot[] = [
    { model: defaultModel, stretch: true, order: 'yx', visible: true },
    { model: 'qwen/qwen3-vl-8b-instruct', stretch: false, order: 'yx', visible: true },
  ]
  return defaults
}

export function ArenaTab({ image, dimensions, apiKey, models, defaultModel, prompt }: Props) {
  const [slots, setSlots] = useState<Slot[]>(() => storedSlots(defaultModel))
  const [results, setResults] = useState<Array<Result | null>>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    try { localStorage.setItem('vlm-lab-arena-slots', JSON.stringify(slots)) } catch { /* Storage can be disabled or full. */ }
  }, [slots])

  const runArena = async () => {
    if (!image || !dimensions) return
    if (new Set(slots.map((slot) => slot.model.trim())).size !== slots.length) {
      setError('Arena yuvalarında birbirinden farklı model ID’leri seçin.')
      return
    }
    setError('')
    setBusy(true)
    const settled = await Promise.allSettled(slots.map(async (slot) => {
      let payload = image
      if (slot.stretch) {
        const source = await loadImage(image)
        payload = stretchToSquare(source).dataUrl
      }
      const requestPrompt = slot.order === 'yx'
        ? prompt
        : `${prompt}\n\nReturn the box coordinate values in [xmin, ymin, xmax, ymax] order instead of [ymin, xmin, ymax, xmax].`
      const response = await requestVision(apiKey, slot.model, payload, requestPrompt)
      const box = parseBox(parseJsonResponse(response.text), dimensions.width, dimensions.height, slot.order)
      return {
        box,
        latencyMs: response.latencyMs,
        cost: response.cost || estimatedCost(response.promptTokens, response.completionTokens, models.find((item) => item.id === slot.model)),
        model: slot.model,
        crop: await cropToUrl(image, box),
      }
    }))
    setResults(settled.map((result, index) => result.status === 'fulfilled'
      ? result.value
      : { box: { xmin: 0, ymin: 0, xmax: 0, ymax: 0 }, latencyMs: 0, cost: 0, model: slots[index].model, crop: '', error: result.reason instanceof Error ? result.reason.message : 'İstek başarısız.' }))
    setBusy(false)
  }

  const updateSlot = (index: number, patch: Partial<Slot>) => setSlots((current) => current.map((slot, position) => position === index ? { ...slot, ...patch } : slot))
  const addSlot = () => setSlots((current) => current.length < 4 ? [...current, { model: defaultModel, stretch: false, order: 'yx', visible: true }] : current)
  const overlays: OverlayBox[] = results.flatMap((result, index) => result && !result.error ? [{ box: result.box, color: colors[index], label: `Model ${String.fromCharCode(65 + index)}`, visible: slots[index]?.visible }] : [])

  if (!image || !dimensions) return <div className="empty-panel">Önce Ayarlar / Görsel bölümünden bir sınav görseli yükleyin.</div>
  return (
    <div className="tab-content">
      <div className="section-heading">
        <div><p className="eyebrow">02 / PARALEL KIYASLAMA</p><h1>A/B/C/D arenası</h1><p className="muted">Aynı görsel ve istemi farklı Vision modellerinde eşzamanlı çalıştırın.</p></div>
        <button className="button button-primary" type="button" disabled={busy || !apiKey} onClick={runArena}><Play size={16} fill="currentColor" />{busy ? 'Modeller çalışıyor…' : `${slots.length} modeli karşılaştır`}</button>
      </div>
      {error && <div role="alert" className="error-box">{error}</div>}
      <div className="arena-layout">
        <div className="arena-slots">
          {slots.map((slot, index) => (
            <section className="panel slot-panel" key={index}>
              <div className="panel-header"><strong style={{ color: colors[index] }}>Model {String.fromCharCode(65 + index)}</strong><div className="slot-title-actions"><label className="toggle"><input type="checkbox" checked={slot.visible} onChange={(event) => updateSlot(index, { visible: event.target.checked })} /><span /> Kutuyu göster</label>{index > 1 && <button className="icon-button slot-remove" type="button" aria-label="Model yuvasını kaldır" onClick={() => { setSlots((current) => current.filter((_, position) => position !== index)); setResults([]) }}><X size={14} /></button>}</div></div>
              <ModelSelector label="Model" models={models} value={slot.model} onChange={(model) => updateSlot(index, { model })} />
              <div className="slot-options">
                <label className="toggle"><input type="checkbox" checked={slot.stretch} onChange={(event) => updateSlot(index, { stretch: event.target.checked })} /><span /> Kareye esnet</label>
                <select aria-label="Koordinat sırası" value={slot.order} onChange={(event) => updateSlot(index, { order: event.target.value as CoordinateOrder })}><option value="yx">Y-X sırası</option><option value="xy">X-Y sırası</option></select>
              </div>
            </section>
          ))}
          {slots.length < 4 && <button className="add-slot" type="button" onClick={addSlot}>+ Model yuvası ekle</button>}
        </div>
        <section className="panel arena-canvas-panel">
          <div className="panel-header"><div><strong>Üst üste kutu karşılaştırması</strong><span>Renkli göstergeye dokunarak kutuları açıp kapatın.</span></div></div>
          <InteractiveCropCanvas image={image} width={dimensions.width} height={dimensions.height} boxes={overlays} />
        </section>
      </div>
      {results.length > 0 && <div className="arena-results">
        <div className="results-heading"><h2>Model sonuçları</h2><p>Ikili IoU — ortak alan / birleşik alan</p></div>
        <div className="result-cards">{results.map((result, index) => result && <section className="panel result-card" key={index}>
          <div className="panel-header"><strong style={{ color: colors[index] }}>{result.model}</strong><span>{result.error ? 'Hata' : `${result.latencyMs} ms · $${result.cost.toFixed(6)}`}</span></div>
          {result.error ? <p className="error-text">{result.error}</p> : <img src={result.crop} alt={`${result.model} kırpımı`} />}
        </section>)}</div>
        <section className="panel table-panel"><strong>İkili IoU matrisi (%)</strong><div className="table-scroll"><table><thead><tr><th>Model</th>{results.map((_, index) => <th key={index}>Model {String.fromCharCode(65 + index)}</th>)}</tr></thead><tbody>{results.map((row, i) => <tr key={i}><th>Model {String.fromCharCode(65 + i)}</th>{results.map((column, j) => <td key={j}>{row && column && !row.error && !column.error ? `${(intersectionOverUnion(row.box, column.box) * 100).toFixed(1)}%` : '—'}</td>)}</tr>)}</tbody></table></div></section>
      </div>}
    </div>
  )
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Görsel açılamadı.'))
    image.src = source
  })
}

async function cropToUrl(source: string, box: Box): Promise<string> {
  const image = await loadImage(source)
  const canvas = document.createElement('canvas')
  const width = Math.max(1, Math.round(box.xmax - box.xmin))
  const height = Math.max(1, Math.round(box.ymax - box.ymin))
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Model kırpım kanvası oluşturulamadı.')
  context.drawImage(image, box.xmin, box.ymin, width, height, 0, 0, width, height)
  return canvas.toDataURL('image/png')
}
