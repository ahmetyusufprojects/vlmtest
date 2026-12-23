import { useState } from 'react'
import { Check, Crosshair, Play, RotateCw, ScanSearch } from 'lucide-react'
import { InteractiveCropCanvas } from '../components/InteractiveCropCanvas'
import { parseBox, parseJsonResponse, requestVision } from '../services/openrouter'
import { cropImage, findDeskewAngle, paddedBox, renderPerspective, rotateImage, unionBoxes, type Box, type Point } from '../utils/geometry'

type Props = { image: string | null; dimensions: { width: number; height: number } | null; apiKey: string; model: string; prompt: string }
type Workflow = 'union' | 'zoom' | 'deskew' | 'perspective'
const names: Record<Workflow, string> = { union: 'WF-1 · Bölge birleştirme', zoom: 'WF-2 · Yakınlaştır ve iyileştir', deskew: 'WF-3 · Eğim düzeltme', perspective: 'WF-4 · Perspektif düzeltme' }

export function WorkflowTab({ image, dimensions, apiKey, model, prompt }: Props) {
  const [active, setActive] = useState<Workflow>('union')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [unified, setUnified] = useState<Box | null>(null)
  const [zoomBoxes, setZoomBoxes] = useState<Box[]>([])
  const [zoomCrops, setZoomCrops] = useState<string[]>([])
  const [deskewAngle, setDeskewAngle] = useState(0)
  const [deskewSource, setDeskewSource] = useState<string | null>(null)
  const [deskewPreview, setDeskewPreview] = useState<string | null>(null)
  const [points, setPoints] = useState<Point[] | null>(null)
  const [perspectivePreview, setPerspectivePreview] = useState<string | null>(null)

  const run = async () => {
    if (!image || !dimensions) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (active === 'union') {
        const response = await requestVision(apiKey, model, image, `${prompt}\n\nReturn the printed question content as three separate bounding boxes: question_text, diagram, and options. Use JSON: {"question_text":{"box_2d":[ymin,xmin,ymax,xmax]},"diagram":{"box_2d":[ymin,xmin,ymax,xmax]},"options":{"box_2d":[ymin,xmin,ymax,xmax]}}. Omit a region only if it is absent.`)
        const json = parseJsonResponse(response.text)
        const boxes = ['question_text', 'diagram', 'options'].flatMap((key) => {
          const region = json[key]
          if (!region || typeof region !== 'object') return []
          try { return [parseBox(region as Record<string, unknown>, dimensions.width, dimensions.height)] } catch { return [] }
        })
        if (!boxes.length) throw new Error('Model soru, şekil veya şık bölgesi için geçerli kutu döndürmedi.')
        setUnified(unionBoxes(boxes, dimensions.width, dimensions.height))
        setMessage(`${boxes.length} anlamsal bölge tek kutuda birleştirildi · ${response.latencyMs} ms`)
      } else if (active === 'zoom') {
        const firstResponse = await requestVision(apiKey, model, image, `${prompt}\n\nLocate broadly and include 12% safety margin. Return JSON {"box_2d":[ymin,xmin,ymax,xmax]}.`)
        const first = parseBox(parseJsonResponse(firstResponse.text), dimensions.width, dimensions.height)
        const broad = paddedBox(first, dimensions.width, dimensions.height, 0.12)
        const source = await loadImage(image)
        const firstCrop = cropImage(source, broad, dimensions.width, dimensions.height)
        const cropElement = await loadImage(firstCrop)
        const secondResponse = await requestVision(apiKey, model, firstCrop, 'Refine this crop to the tightest complete exam-question bounds, including number, figure and every answer option. Return JSON {"box_2d":[ymin,xmin,ymax,xmax]} normalized 0-1000.')
        const local = parseBox(parseJsonResponse(secondResponse.text), cropElement.naturalWidth, cropElement.naturalHeight)
        const precise = {
          xmin: broad.xmin + local.xmin,
          ymin: broad.ymin + local.ymin,
          xmax: broad.xmin + local.xmax,
          ymax: broad.ymin + local.ymax,
        }
        setZoomBoxes([broad, precise])
        setZoomCrops([firstCrop, cropImage(source, precise, dimensions.width, dimensions.height)])
        setMessage(`İki geçiş tamamlandı · ${firstResponse.latencyMs + secondResponse.latencyMs} ms`)
      } else if (active === 'deskew') {
        const source = await loadImage(image)
        const crop = unified ?? { xmin: 0, ymin: 0, xmax: dimensions.width, ymax: dimensions.height }
        const cropped = await loadImage(cropImage(source, crop, dimensions.width, dimensions.height, 900))
        const canvas = document.createElement('canvas')
        canvas.width = cropped.naturalWidth
        canvas.height = cropped.naturalHeight
        const context = canvas.getContext('2d', { willReadFrequently: true })
        if (!context) throw new Error('Eğim analizi kanvası oluşturulamadı.')
        context.drawImage(cropped, 0, 0)
        const angle = findDeskewAngle(context.getImageData(0, 0, canvas.width, canvas.height))
        setDeskewSource(cropImage(source, crop, dimensions.width, dimensions.height, 1400))
        setDeskewAngle(angle)
        setDeskewPreview(await rotateFromUrl(cropImage(source, crop, dimensions.width, dimensions.height, 1400), angle))
        setMessage(`Projection profile en yüksek varyansı ${angle.toFixed(1)}° açıda buldu.`)
      } else {
        const source = await loadImage(image)
        const initial = points ?? [
          { x: dimensions.width * 0.08, y: dimensions.height * 0.06 },
          { x: dimensions.width * 0.92, y: dimensions.height * 0.06 },
          { x: dimensions.width * 0.92, y: dimensions.height * 0.94 },
          { x: dimensions.width * 0.08, y: dimensions.height * 0.94 },
        ]
        setPoints(initial)
        const outputWidth = Math.round((distance(initial[0], initial[1]) + distance(initial[3], initial[2])) / 2)
        const outputHeight = Math.round((distance(initial[0], initial[3]) + distance(initial[1], initial[2])) / 2)
        setPerspectivePreview(renderPerspective(source, initial, Math.max(1, outputWidth), Math.max(1, outputHeight)))
        setMessage('4×4 nokta eşleşmesiyle 8×8 homografi çözüldü ve ters haritalama uygulandı.')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'İş akışı çalıştırılamadı.')
    } finally {
      setBusy(false)
    }
  }

  const updateAngle = async (value: number) => {
    setDeskewAngle(value)
    if (deskewSource) setDeskewPreview(await rotateFromUrl(deskewSource, value))
  }

  if (!image || !dimensions) return <div className="empty-panel">İş akışlarını çalıştırmak için önce bir görsel yükleyin.</div>
  const perspectiveBox = { xmin: 0, ymin: 0, xmax: dimensions.width, ymax: dimensions.height }
  return (
    <div className="tab-content">
      <div className="section-heading"><div><p className="eyebrow">03 / ALTERNATİF İŞ AKIŞLARI</p><h1>WF test laboratuvarı</h1><p className="muted">Dört farklı kırpma ve düzeltme yaklaşımını deneyin.</p></div></div>
      <div className="workflow-tabs">{(Object.keys(names) as Workflow[]).map((key) => <button key={key} type="button" className={`workflow-tab ${active === key ? 'workflow-active' : ''}`} onClick={() => setActive(key)}>{names[key]}</button>)}</div>
      <div className="workflow-layout">
        <section className="panel workflow-info">
          <div className="workflow-icon">{active === 'union' ? <ScanSearch /> : active === 'zoom' ? <Crosshair /> : active === 'deskew' ? <RotateCw /> : <Check />}</div>
          <p className="eyebrow">{names[active]}</p>
          <h2>{workflowTitle(active)}</h2>
          <p>{workflowDescription(active)}</p>
          <button className="button button-primary" type="button" onClick={run} disabled={busy || !apiKey}><Play size={15} fill="currentColor" />{busy ? 'İşleniyor…' : 'İş akışını çalıştır'}</button>
          {error && <div className="error-box" role="alert">{error}</div>}
          {message && <div className="success-message">{message}</div>}
          {active === 'deskew' && <label className="range-row angle-range"><span>Manuel açı</span><input type="range" min="-15" max="15" step="0.1" value={deskewAngle} onChange={(event) => void updateAngle(Number(event.target.value))} /><output>{deskewAngle.toFixed(1)}°</output></label>}
        </section>
        <section className="panel workflow-visual">
          <div className="panel-header"><div><strong>{active === 'perspective' ? 'Köşe noktalarını ayarlayın' : 'İş akışı önizlemesi'}</strong><span>{active === 'perspective' ? 'Dört köşeyi sürükleyin; dokunmatik desteklidir.' : 'Sonuç burada görüntülenir.'}</span></div></div>
          {active === 'union' && <InteractiveCropCanvas image={image} width={dimensions.width} height={dimensions.height} boxes={unified ? [{ box: unified, color: '#7965de', label: 'Birleşik bölge' }] : []} />}
          {active === 'zoom' && <div className="zoom-compare">{zoomBoxes.length ? zoomCrops.map((crop, index) => <div key={index}><span>{index === 0 ? 'İlk geçiş · geniş' : 'İkinci geçiş · hassas'}</span><img src={crop} alt="İş akışı kırpımı" /></div>) : <div className="preview-placeholder">İki geçişin kırpımları yan yana görünür.</div>}</div>}
          {active === 'deskew' && (deskewPreview ? <div className="deskew-preview"><img src={deskewSource ?? ''} alt="Düzeltilmemiş kırpım" /><span>→</span><img src={deskewPreview} alt="Eğimi düzeltilmiş kırpım" /></div> : <div className="preview-placeholder">Satır projeksiyonu taranarak açı hesaplanır.</div>)}
          {active === 'perspective' && <div className="perspective-workspace"><InteractiveCropCanvas image={image} width={dimensions.width} height={dimensions.height} boxes={points ? [{ box: perspectiveBox, color: '#b2a7c7', dashed: true }] : []} perspectivePoints={points ?? [
            { x: dimensions.width * 0.08, y: dimensions.height * 0.06 }, { x: dimensions.width * 0.92, y: dimensions.height * 0.06 },
            { x: dimensions.width * 0.92, y: dimensions.height * 0.94 }, { x: dimensions.width * 0.08, y: dimensions.height * 0.94 },
          ]} onPerspectiveChange={setPoints} />{perspectivePreview && <img className="perspective-result" src={perspectivePreview} alt="Perspektif düzeltilmiş görüntü" />}</div>}
        </section>
      </div>
    </div>
  )
}

function workflowTitle(active: Workflow): string {
  return {
    union: 'Birleştirilmiş anlamsal bölgeler',
    zoom: 'İki geçişte hassas kırpım',
    deskew: 'Projection profile deskew',
    perspective: '4 noktalı perspektif dönüşümü',
  }[active]
}

function workflowDescription(active: Workflow): string {
  return {
    union: 'Soru metni, diyagram ve seçenekleri ayrı kutular olarak tespit eder; bu bölgelerin birleşimi her parçayı tek kırpımda korur.',
    zoom: 'Önce %12 paylı geniş bir bölge seçer, sonra sadece bu yakın planı yeniden analiz ederek iki sonucu karşılaştırır.',
    deskew: 'Saf Canvas/ImageData üzerinde −15° ile +15° aralığında satır projeksiyon varyansını tarar; açıyı sonradan ayarlayabilirsiniz.',
    perspective: 'Dört köşe noktasından 8×8 lineer sistemi çözer ve bilinear interpolasyonla dikdörtgen bir görünüm oluşturur.',
  }[active]
}

function distance(first: Point, second: Point): number {
  return Math.hypot(first.x - second.x, first.y - second.y)
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Görsel açılamadı.'))
    image.src = source
  })
}

async function rotateFromUrl(source: string, angle: number): Promise<string> {
  const image = await loadImage(source)
  return rotateImage(image, angle)
}
