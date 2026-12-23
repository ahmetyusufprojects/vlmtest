import { useMemo, useState } from 'react'
import JSZip from 'jszip'
import { Download, Files, Layers2, Play, Upload } from 'lucide-react'
import { InteractiveCropCanvas } from '../components/InteractiveCropCanvas'
import { parseBox, parseJsonResponse, requestVision } from '../services/openrouter'
import { cropImage, paddedBox, type Box } from '../utils/geometry'

type Props = { apiKey: string; model: string; prompt: string }
type QueueItem = { name: string; image: string; width: number; height: number; box?: Box; crop?: string; error?: string }
type PairItem = { dirtyName: string; cleanName: string; dirty: string; clean: string; width: number; height: number; box?: Box; input?: string; target?: string; error?: string }
type Mode = 'queue' | 'lora'

export function BatchLoraTab({ apiKey, model, prompt }: Props) {
  const [mode, setMode] = useState<Mode>('queue')
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [pairs, setPairs] = useState<PairItem[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [delay, setDelay] = useState(1100)
  const [padding, setPadding] = useState(0.06)
  const [labelTemplate, setLabelTemplate] = useState('Sınav sorusunun temiz baskı alanı')
  const [split, setSplit] = useState(50)

  const readyPairs = useMemo(() => pairs.filter((pair) => pair.input && pair.target), [pairs])

  const loadQueueFiles = async (files: FileList | null) => {
    if (!files) return
    try {
      const loaded = await Promise.all(Array.from(files).map(async (file) => {
        const image = await readFile(file)
        const dimensions = await imageDimensions(image)
        return { name: file.name, image, ...dimensions }
      }))
      setQueue((current) => [...current, ...loaded])
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Dosyalar okunamadı.') }
  }

  const loadPairFiles = async (kind: 'dirty' | 'clean', files: FileList | null) => {
    if (!files) return
    try {
      const loaded = await Promise.all(Array.from(files).map(async (file) => {
        const image = await readFile(file)
        return { name: file.name, image, ...(await imageDimensions(image)) }
      }))
      setPairs((current) => Array.from({ length: Math.max(current.length, loaded.length) }, (_, index) => {
        const paired = current[index]
        const item = loaded[index]
        if (!item) return paired
        if (kind === 'dirty') {
          if (paired?.clean && (paired.width !== item.width || paired.height !== item.height)) {
            return { ...paired, dirtyName: item.name, dirty: item.image, error: 'Eş görsellerin çözünürlükleri eşleşmiyor.' }
          }
          return {
            dirtyName: item.name, cleanName: paired?.cleanName ?? '', dirty: item.image, clean: paired?.clean ?? '',
            width: item.width, height: item.height, box: undefined, input: undefined, target: undefined, error: undefined,
          }
        }
        if (paired?.dirty && (paired.width !== item.width || paired.height !== item.height)) {
          return { ...paired, cleanName: item.name, clean: item.image, error: 'Eş görsellerin çözünürlükleri eşleşmiyor.' }
        }
        return {
          dirtyName: paired?.dirtyName ?? '', cleanName: item.name, dirty: paired?.dirty ?? '', clean: item.image,
          width: paired?.width ?? item.width, height: paired?.height ?? item.height,
          box: undefined, input: undefined, target: undefined, error: undefined,
        }
      }))
      setError('')
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Eş görseller okunamadı.') }
  }

  const processQueue = async () => {
    setBusy(true)
    setError('')
    for (let index = 0; index < queue.length; index += 1) {
      const item = queue[index]
      try {
        const response = await requestVision(apiKey, model, item.image, prompt)
        const box = parseBox(parseJsonResponse(response.text), item.width, item.height)
        const source = await loadImage(item.image)
        const crop = cropImage(source, box, item.width, item.height)
        setQueue((current) => current.map((entry, position) => position === index ? { ...entry, box, crop, error: undefined } : entry))
      } catch (reason) {
        setQueue((current) => current.map((entry, position) => position === index ? { ...entry, error: reason instanceof Error ? reason.message : 'İstek başarısız.' } : entry))
      }

      if (index < queue.length - 1) await sleep(delay)
    }
    setBusy(false)
  }

  const updateQueueBox = async (index: number, box: Box) => {
    const item = queue[index]
    if (!item) return
    try {
      const source = await loadImage(item.image)
      const crop = cropImage(source, box, item.width, item.height)
      setQueue((current) => current.map((entry, position) => position === index ? { ...entry, box, crop } : entry))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Düzenlenmiş kırpım oluşturulamadı.')
    }
  }

  const processPairs = async () => {
    setBusy(true)
    setError('')
    for (let index = 0; index < pairs.length; index += 1) {
      const pair = pairs[index]
      if (pair.error || !pair.dirty || !pair.clean) {
        if (!pair.error) setPairs((current) => current.map((entry, position) => position === index ? { ...entry, error: 'Her çiftte kirli ve temiz görsel yüklenmelidir.' } : entry))
        continue
      }
      try {
        const response = await requestVision(apiKey, model, pair.dirty, prompt)
        const box = paddedBox(parseBox(parseJsonResponse(response.text), pair.width, pair.height), pair.width, pair.height, padding, padding)
        const dirtyImage = await loadImage(pair.dirty)
        const cleanImage = await loadImage(pair.clean)
        const input = cropImage(dirtyImage, box, pair.width, pair.height, 1024)
        const target = cropImage(cleanImage, box, pair.width, pair.height, 1024)
        setPairs((current) => current.map((entry, position) => position === index ? { ...entry, box, input, target, error: undefined } : entry))
      } catch (reason) {
        setPairs((current) => current.map((entry, position) => position === index ? { ...entry, error: reason instanceof Error ? reason.message : 'Çift işlenemedi.' } : entry))
      }
      if (index < pairs.length - 1) await sleep(delay)
    }
    setBusy(false)
  }

  const downloadZip = async () => {
    const zip = new JSZip()
    readyPairs.forEach((pair, index) => {
      const prefix = String(index + 1).padStart(3, '0')
      zip.file(`${prefix}_input.png`, dataUrlToBlob(pair.input!).then((blob) => blob))
      zip.file(`${prefix}_target.png`, dataUrlToBlob(pair.target!).then((blob) => blob))
      zip.file(`${prefix}.txt`, labelTemplate)
    })
    try {
      const blob = await zip.generateAsync({ type: 'blob' })
      downloadBlob(blob, 'lora-egitim-ciftleri.zip')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'ZIP dosyası oluşturulamadı.')
    }
  }

  const exportManifest = () => {
    const manifest = queue.filter((item) => item.box).map((item) => ({
      source: item.name,
      crop: `${item.name.replace(/\.[^.]+$/, '')}_crop.png`,
      image: { width: item.width, height: item.height },
      box: item.box,
      coordinates: 'pixel x/y, exclusive right/bottom',
    }))
    downloadBlob(new Blob([JSON.stringify({ version: 1, items: manifest }, null, 2)], { type: 'application/json' }), 'manifest.json')
  }

  return (
    <div className="tab-content">
      <div className="section-heading"><div><p className="eyebrow">04 / TOPLU TEST VE VERİ SETİ</p><h1>Toplu kırpma & LoRA</h1><p className="muted">Seri test kuyruğunu yönetin veya sıfır kaymalı kirli/temiz eşleri hazırlayın.</p></div></div>
      <div className="mode-tabs"><button type="button" className={mode === 'queue' ? 'mode-active' : ''} onClick={() => setMode('queue')}><Files size={16} /> Mod A · Toplu kırpma</button><button type="button" className={mode === 'lora' ? 'mode-active' : ''} onClick={() => setMode('lora')}><Layers2 size={16} /> Mod B · Sıfır kaymalı çiftler</button></div>
      {error && <div role="alert" className="error-box">{error}</div>}
      {mode === 'queue' ? <section className="panel batch-panel">
        <div className="panel-header"><div><strong>Toplu kırpma kuyruğu</strong><span>Görseller seçili Vision modeliyle sıralı ve gecikmeli işlenir.</span></div><div className="toolbar-actions"><label className="delay-control">İstek aralığı <input type="number" min="0" max="30000" step="100" value={delay} onChange={(event) => setDelay(Number(event.target.value))} /> ms</label><label className="button button-secondary button-small"><Upload size={15} /> Görsel ekle<input className="visually-hidden" type="file" accept="image/*" multiple onChange={(event) => void loadQueueFiles(event.target.files)} /></label><button className="button button-primary button-small" disabled={busy || !queue.length || !apiKey} type="button" onClick={processQueue}><Play size={14} />{busy ? 'İşleniyor…' : 'Kuyruğu çalıştır'}</button>{queue.some((item) => item.box) && <button className="button button-secondary button-small" type="button" onClick={exportManifest}><Download size={14} /> Manifest</button>}</div></div>
        {!queue.length ? <div className="upload-zone queue-drop"><Files /><strong>Birden fazla sınav görseli seçin</strong><span>Sonuçları inceleyip kırpımları tek tek indirebilirsiniz.</span><label className="button button-secondary button-small">Dosya seç<input className="visually-hidden" type="file" accept="image/*" multiple onChange={(event) => void loadQueueFiles(event.target.files)} /></label></div> : <div className="queue-list">{queue.map((item, index) => <div className="queue-item" key={`${item.name}-${index}`}><div className="queue-edit"><InteractiveCropCanvas image={item.image} width={item.width} height={item.height} boxes={item.box ? [{ box: item.box, color: '#7965de', label: 'Kırpım' }] : []} editable={Boolean(item.box)} onChange={(box) => void updateQueueBox(index, box)} /></div><div className="queue-meta"><strong>{item.name}</strong><span>{item.width} × {item.height}</span>{item.error && <p className="error-text">{item.error}</p>}{item.crop && <a className="button button-secondary button-small" href={item.crop} download={`${item.name.replace(/\.[^.]+$/, '')}_crop.png`}><Download size={14} /> Kırpımı indir</a>}</div>{item.box && <div className="queue-box"><code>{Math.round(item.box.xmin)}, {Math.round(item.box.ymin)} → {Math.round(item.box.xmax)}, {Math.round(item.box.ymax)}</code><button className="text-button" type="button" onClick={() => setQueue((current) => current.filter((_, position) => position !== index))}>Kaldır</button></div>}</div>)}</div>}
      </section> : <div className="lora-layout">
        <section className="panel lora-controls">
          <div className="panel-header"><div><strong>Görsel çiftleri</strong><span>Her kirli fotoğraf yalnızca kendisine eşlenen temiz sürümle aynı ölçüde olmalıdır.</span></div></div>
          <div className="pair-upload">
            <label className="upload-mini dirty-upload"><span>01</span><strong>ham_kirli</strong><small>Karalanmış fotoğraflar</small><input type="file" accept="image/*" multiple onChange={(event) => void loadPairFiles('dirty', event.target.files)} /></label>
            <label className="upload-mini clean-upload"><span>02</span><strong>ham_temiz</strong><small>Temiz orijinal fotoğraflar</small><input type="file" accept="image/*" multiple onChange={(event) => void loadPairFiles('clean', event.target.files)} /></label>
          </div>
          <label className="field-label" htmlFor="label-template">LoRA eğitim etiketi</label><textarea id="label-template" rows={3} value={labelTemplate} onChange={(event) => setLabelTemplate(event.target.value)} />
          <label className="range-row"><span>İstek aralığı</span><input type="range" min="0" max="5000" step="100" value={delay} onChange={(event) => setDelay(Number(event.target.value))} /><output>{delay} ms</output></label>
          <label className="range-row"><span>Padding</span><input type="range" min="0" max="15" step="0.5" value={padding * 100} onChange={(event) => setPadding(Number(event.target.value) / 100)} /><output>{Math.round(padding * 100)}%</output></label>
          <button type="button" className="button button-primary full-button" disabled={busy || !pairs.length || !apiKey} onClick={processPairs}><Play size={15} fill="currentColor" />{busy ? 'Eşler işleniyor…' : 'Kirli fotoğrafları analiz et'}</button>
          <p className="field-help">VLM yalnızca <strong>ham_kirli</strong> görselini görür. Aynı piksel kutusu, padding ve 1024 px hedef boyutu temiz/karalanmış eşe uygulanır.</p>
        </section>
        <div className="pair-results">
          {!pairs.length ? <div className="panel preview-placeholder">Başlamak için eşleşen kirli ve temiz görselleri yükleyin.</div> : pairs.map((pair, index) => <section className="panel pair-card" key={index}>
            <div className="panel-header"><div><strong>Çift {String(index + 1).padStart(3, '0')}</strong><span>{pair.dirtyName || 'Kirli görsel bekleniyor'} ↔ {pair.cleanName || 'Temiz görsel bekleniyor'}</span></div><span className={pair.box ? 'status-ready' : ''}>{pair.box ? 'Hazır' : pair.error ?? 'Bekliyor'}</span></div>
            {pair.input && pair.target && <><div className="split-comparison" style={{ backgroundImage: `url(${pair.target})` }}><img src={pair.input} alt="Kirli giriş" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} /><input aria-label="Önce ve sonra karşılaştırma" type="range" min="0" max="100" value={split} onChange={(event) => setSplit(Number(event.target.value))} /><span className="split-label split-left">ham_kirli</span><span className="split-label split-right">ham_temiz</span></div><div className="pair-downloads"><a href={pair.input} download={`${String(index + 1).padStart(3, '0')}_input.png`}>{String(index + 1).padStart(3, '0')}_input.png</a><a href={pair.target} download={`${String(index + 1).padStart(3, '0')}_target.png`}>{String(index + 1).padStart(3, '0')}_target.png</a></div></>}
            {pair.error && <p className="error-text">{pair.error}</p>}
            {pair.box && <details className="pair-coordinates"><summary>Paylaşılan kırpım koordinatları</summary><code>{JSON.stringify(pair.box)}</code></details>}
          </section>)}
          {readyPairs.length > 0 && <button className="button button-primary zip-button" type="button" onClick={() => void downloadZip()}><Download size={15} />{readyPairs.length > 1 ? `${readyPairs.length} çifti ZIP olarak indir` : 'Eğitim dosyalarını ZIP olarak indir'}</button>}
        </div>
      </div>}
    </div>
  )
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error(`${file.name} okunamadı.`))
    reader.onerror = () => reject(new Error(`${file.name} dosyası okunamadı.`))
    reader.readAsDataURL(file)
  })
}

function imageDimensions(source: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => reject(new Error('Görsel boyutları okunamadı.'))
    image.src = source
  })
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Görsel açılamadı.'))
    image.src = source
  })
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const response = await fetch(dataUrl)
  return response.blob()
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}
