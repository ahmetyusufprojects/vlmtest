import { useMemo, useState } from 'react'
import type { VisionModel } from '../services/openrouter'

type Props = {
  label: string
  models: VisionModel[]
  value: string
  onChange: (value: string) => void
}

const filters = ['Tümü', 'Ücretsiz', 'Ucuz', 'Qwen', 'Gemma', 'Gemini']

export function ModelSelector({ label, models, value, onChange }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('Tümü')
  const filtered = useMemo(() => models.filter((model) => {
    const text = `${model.id} ${model.name}`.toLowerCase()
    if (query && !text.includes(query.toLowerCase())) return false
    if (filter === 'Ücretsiz') return model.promptPrice === 0 && model.imagePrice === 0
    if (filter === 'Ucuz') return model.promptPrice < 0.000001 && model.imagePrice < 0.000001
    if (filter !== 'Tümü') return text.includes(filter.toLowerCase())
    return true
  }), [filter, models, query])
  const manualValue = models.some((model) => model.id === value) ? '' : value

  return (
    <div className="model-selector">
      <label className="field-label">{label}</label>
      <div className="filter-chips" aria-label="Model filtreleri">
        {filters.map((item) => (
          <button key={item} type="button" className={`chip ${filter === item ? 'chip-active' : ''}`} onClick={() => setFilter(item)}>{item}</button>
        ))}
      </div>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Model ara…" aria-label="Model ara" />
      <select value={manualValue ? '__manual__' : value} onChange={(event) => {
        if (event.target.value !== '__manual__') onChange(event.target.value)
      }}>
        {!filtered.length && <option value={value}>{value || 'Model bulunamadı'}</option>}
        {filtered.map((model) => (
          <option value={model.id} key={model.id}>{model.name} · ${(model.promptPrice * 1_000_000).toFixed(2)}/1M giriş</option>
        ))}
        <option value="__manual__">Manuel model ID…</option>
      </select>
      <input value={manualValue} onChange={(event) => onChange(event.target.value)} placeholder="ör. sağlayıcı/model-id" aria-label="Manuel model ID" />
    </div>
  )
}
