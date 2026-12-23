import { normalizedToBox, type Box, type CoordinateOrder } from '../utils/geometry'

export type VisionModel = {
  id: string
  name: string
  promptPrice: number
  completionPrice: number
  imagePrice: number
  fallback?: boolean
}

export type VisionResult = {
  text: string
  raw: string
  latencyMs: number
  promptTokens: number
  completionTokens: number
  cost: number
}

export const DEFAULT_PROMPT = 'Locate the main complete exam question in this image, including its question number, text, figures/diagrams, and all multiple-choice options (A-E). Strictly exclude partial neighboring questions, page headers, answer keys at the bottom, wooden desk/background, and large handwritten solution blocks outside the printed question area. Return ONLY a valid JSON object using 0-1000 normalized coordinates in [ymin, xmin, ymax, xmax] format: {"box_2d": [ymin, xmin, ymax, xmax]}'

const FALLBACK_MODELS: VisionModel[] = [
  ['qwen/qwen2.5-vl-3b-instruct', 'Qwen2.5 VL 3B', 0.06, 0.09],
  ['qwen/qwen2.5-vl-7b-instruct', 'Qwen2.5 VL 7B', 0.20, 0.20],
  ['qwen/qwen2.5-vl-32b-instruct', 'Qwen2.5 VL 32B', 0.50, 0.50],
  ['qwen/qwen2.5-vl-72b-instruct', 'Qwen2.5 VL 72B', 0.80, 0.80],
  ['qwen/qwen3-vl-8b-instruct', 'Qwen3 VL 8B', 0.08, 0.50],
  ['qwen/qwen3-vl-30b-a3b-instruct', 'Qwen3 VL 30B A3B', 0.15, 0.60],
  ['qwen/qwen3-vl-235b-a22b-instruct', 'Qwen3 VL 235B A22B', 0.20, 0.88],
  ['google/gemma-3-4b-it:free', 'Gemma 3 4B · Ücretsiz', 0, 0],
  ['qwen/qwen2.5-vl-7b-instruct:free', 'Qwen2.5 VL 7B · Ücretsiz', 0, 0],
  ['meta-llama/llama-3.2-11b-vision-instruct:free', 'Llama 3.2 11B Vision · Ücretsiz', 0, 0],
  ['google/gemma-3-4b-it', 'Gemma 3 4B', 0.02, 0.04],
  ['google/gemma-3-12b-it', 'Gemma 3 12B', 0.05, 0.10],
  ['google/gemma-3-27b-it', 'Gemma 3 27B', 0.10, 0.20],
  ['google/gemma-3n-e4b-it', 'Gemma 3n E4B', 0.02, 0.04],
  ['google/gemma-4-26b-a4b-it', 'Gemma 4 26B A4B', 0.10, 0.30],
  ['google/gemini-2.0-flash-lite-001', 'Gemini 2.0 Flash Lite', 0.075, 0.30],
  ['google/gemini-2.5-flash-lite', 'Gemini 2.5 Flash Lite', 0.10, 0.40],
  ['mistralai/pixtral-12b', 'Pixtral 12B', 0.10, 0.10],
  ['mistralai/mistral-small-3.1-24b-instruct', 'Mistral Small 3.1 24B', 0.10, 0.30],
  ['meta-llama/llama-3.2-11b-vision-instruct', 'Llama 3.2 11B Vision', 0.049, 0.049],
  ['meta-llama/llama-3.2-90b-vision-instruct', 'Llama 3.2 90B Vision', 0.35, 0.40],
  ['nvidia/nemotron-nano-12b-v2-vl', 'Nemotron Nano 12B VL', 0.20, 0.60],
  ['openai/gpt-4o-mini', 'GPT-4o mini', 0.15, 0.60],
].map(([id, name, promptPrice, completionPrice]) => ({
  id: String(id),
  name: String(name),
  promptPrice: Number(promptPrice),
  completionPrice: Number(completionPrice),
  imagePrice: 0,
  fallback: true,
}))

function modelPrice(model: VisionModel): number {
  return model.promptPrice + model.imagePrice
}

let modelRequest: Promise<VisionModel[]> | null = null

async function fetchVisionModelsFromApi(): Promise<VisionModel[]> {
  const response = await fetch('https://openrouter.ai/api/v1/models')
  if (!response.ok) throw new Error(`Model listesi alınamadı (${response.status}).`)
  const payload = await response.json() as { data?: Array<Record<string, unknown>> }
  const liveModels = (payload.data ?? []).flatMap((raw): VisionModel[] => {
    const architecture = raw.architecture as { input_modalities?: string[]; modality?: string } | undefined
    const modalities = architecture?.input_modalities ?? []
    if (!modalities.includes('image') && !architecture?.modality?.includes('image')) return []
    const pricing = raw.pricing as { prompt?: string; completion?: string; image?: string } | undefined
    const promptPrice = Number(pricing?.prompt ?? 0)
    const completionPrice = Number(pricing?.completion ?? 0)
    const imagePrice = Number(pricing?.image ?? 0)
    if (![promptPrice, completionPrice, imagePrice].every(Number.isFinite)) return []
    return [{
      id: String(raw.id),
      name: String(raw.name ?? raw.id),
      promptPrice,
      completionPrice,
      imagePrice,
    }]
  })
  if (!liveModels.length) throw new Error('Canlı Vision model listesi boş döndü.')
  return [...liveModels].sort((a, b) => modelPrice(a) - modelPrice(b) || a.name.localeCompare(b.name))
}

export function fetchVisionModels(): Promise<VisionModel[]> {
  if (!modelRequest) {
    modelRequest = fetchVisionModelsFromApi()
    void modelRequest.catch(() => { modelRequest = null })
  }
  return modelRequest
}

export function parseJsonResponse(text: string): Record<string, unknown> {
  const withoutFence = text.replace(/```(?:json)?/gi, '').replace(/```/g, '')
  for (let start = withoutFence.indexOf('{'); start >= 0; start = withoutFence.indexOf('{', start + 1)) {
    let depth = 0
    let quoted = false
    let escaped = false
    for (let index = start; index < withoutFence.length; index += 1) {
      const character = withoutFence[index]
      if (quoted) {
        if (escaped) escaped = false
        else if (character === '\\') escaped = true
        else if (character === '"') quoted = false
        continue
      }
      if (character === '"') quoted = true
      else if (character === '{') depth += 1
      else if (character === '}') {
        depth -= 1
        if (depth === 0) {
          try {
            const parsed: unknown = JSON.parse(withoutFence.slice(start, index + 1))
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>
          } catch {
            break
          }
          break
        }
      }
    }
  }
  throw new Error('Yanıtta geçerli bir JSON nesnesi bulunamadı.')
}

export async function requestVision(
  apiKey: string,
  model: string,
  imageDataUrl: string,
  prompt: string,
): Promise<VisionResult> {
  if (!apiKey.trim()) throw new Error('Önce OpenRouter API anahtarını girin.')
  const startedAt = performance.now()
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [{
        role: 'user',
        content: [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: imageDataUrl } },
        ],
      }],
    }),
  })
  const payload = await response.json() as {
    error?: { message?: string }
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_cost?: number }
  }
  if (!response.ok) throw new Error(payload.error?.message ?? `Vision isteği başarısız (${response.status}).`)
  const content = payload.choices?.[0]?.message?.content
  const text = typeof content === 'string' ? content : content?.map((part) => part.text ?? '').join('\n')
  if (!text) throw new Error('Model yanıtında metin bulunamadı.')
  const promptTokens = Number(payload.usage?.prompt_tokens ?? 0)
  const completionTokens = Number(payload.usage?.completion_tokens ?? 0)
  const totalCost = Number(payload.usage?.total_cost ?? 0)
  return {
    text,
    raw: JSON.stringify(payload, null, 2),
    latencyMs: Math.round(performance.now() - startedAt),
    promptTokens,
    completionTokens,
    cost: Number.isFinite(totalCost) ? totalCost : 0,
  }
}

export function parseBox(value: Record<string, unknown>, width: number, height: number, order: CoordinateOrder = 'yx'): Box {
  const coordinates = value.box_2d ?? value.box ?? value.coordinates
  if (!Array.isArray(coordinates) || coordinates.length !== 4 || coordinates.some((item) => typeof item !== 'number')) {
    throw new Error('JSON içinde [ymin, xmin, ymax, xmax] biçiminde box_2d bulunamadı.')
  }
  return normalizedToBox(coordinates as number[], width, height, order)
}

export function estimatedCost(promptTokens: number, completionTokens: number, model: VisionModel | undefined): number {
  if (!model) return 0
  return promptTokens * model.promptPrice / 1_000_000 + completionTokens * model.completionPrice / 1_000_000
}

export const FALLBACK_VISION_MODELS = FALLBACK_MODELS
  .sort((a, b) => modelPrice(a) - modelPrice(b) || a.name.localeCompare(b.name))
