export type Point = { x: number; y: number }
export type Box = { xmin: number; ymin: number; xmax: number; ymax: number }
export type CoordinateOrder = 'yx' | 'xy'

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function normalizedToBox(values: number[], width: number, height: number, order: CoordinateOrder = 'yx'): Box {
  if (values.length !== 4 || values.some((value) => !Number.isFinite(value))) {
    throw new Error('Dört geçerli koordinat bekleniyor.')
  }
  const [a, b, c, d] = values.map((value) => clamp(value, 0, 1000))
  const box = order === 'yx'
    ? { xmin: b * width / 1000, ymin: a * height / 1000, xmax: d * width / 1000, ymax: c * height / 1000 }
    : { xmin: a * width / 1000, ymin: b * height / 1000, xmax: c * width / 1000, ymax: d * height / 1000 }
  return normalizeBox(box, width, height)
}

export function boxToNormalized(box: Box, width: number, height: number, order: CoordinateOrder = 'yx'): number[] {
  const x1 = clamp(box.xmin / width * 1000, 0, 1000)
  const y1 = clamp(box.ymin / height * 1000, 0, 1000)
  const x2 = clamp(box.xmax / width * 1000, 0, 1000)
  const y2 = clamp(box.ymax / height * 1000, 0, 1000)
  return order === 'yx' ? [y1, x1, y2, x2] : [x1, y1, x2, y2]
}

export function normalizeBox(box: Box, width: number, height: number): Box {
  const xmin = clamp(Math.min(box.xmin, box.xmax), 0, width)
  const xmax = clamp(Math.max(box.xmin, box.xmax), 0, width)
  const ymin = clamp(Math.min(box.ymin, box.ymax), 0, height)
  const ymax = clamp(Math.max(box.ymin, box.ymax), 0, height)
  return { xmin, ymin, xmax, ymax }
}

export function stretchToSquare(image: HTMLImageElement, size = 1024): { dataUrl: string; width: number; height: number } {
  const canvas = document.createElement('canvas')
  const side = Math.max(32, Math.ceil(size / 32) * 32)
  canvas.width = side
  canvas.height = side
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Kanvas bağlamı oluşturulamadı.')
  context.drawImage(image, 0, 0, side, side)
  return { dataUrl: canvas.toDataURL('image/jpeg', 0.92), width: side, height: side }
}

export function paddedBox(box: Box, width: number, height: number, paddingX: number, paddingY = paddingX): Box {
  return normalizeBox({
    xmin: box.xmin - (box.xmax - box.xmin) * paddingX,
    ymin: box.ymin + (box.ymax - box.ymin) * -paddingY,
    xmax: box.xmax + (box.xmax - box.xmin) * paddingX,
    ymax: box.ymax + (box.ymax - box.ymin) * paddingY,
  }, width, height)
}

export function unionBoxes(boxes: Box[], width: number, height: number): Box {
  if (!boxes.length) throw new Error('Birleştirilecek kutu bulunamadı.')
  return normalizeBox({
    xmin: Math.min(...boxes.map((box) => box.xmin)),
    ymin: Math.min(...boxes.map((box) => box.ymin)),
    xmax: Math.max(...boxes.map((box) => box.xmax)),
    ymax: Math.max(...boxes.map((box) => box.ymax)),
  }, width, height)
}

export function intersectionOverUnion(first: Box, second: Box): number {
  const width = Math.max(0, Math.min(first.xmax, second.xmax) - Math.max(first.xmin, second.xmin))
  const height = Math.max(0, Math.min(first.ymax, second.ymax) - Math.max(first.ymin, second.ymin))
  const intersection = width * height
  const areaA = Math.max(0, first.xmax - first.xmin) * Math.max(0, first.ymax - first.ymin)
  const areaB = Math.max(0, second.xmax - second.xmin) * Math.max(0, second.ymax - second.ymin)
  return areaA + areaB - intersection > 0 ? intersection / (areaA + areaB - intersection) : 0
}

export function cropImage(source: CanvasImageSource, box: Box, width: number, height: number, maxLongEdge = 0): string {
  const bounded = normalizeBox(box, width, height)
  const cropWidth = Math.max(1, Math.round(bounded.xmax - bounded.xmin))
  const cropHeight = Math.max(1, Math.round(bounded.ymax - bounded.ymin))
  const scale = maxLongEdge > 0 ? maxLongEdge / Math.max(cropWidth, cropHeight) : 1
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(cropWidth * scale))
  canvas.height = Math.max(1, Math.round(cropHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Kırpma kanvası oluşturulamadı.')
  context.drawImage(source, bounded.xmin, bounded.ymin, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export function solveLinearSystem(matrix: number[][], vector: number[]): number[] {
  const size = vector.length
  const augmented = matrix.map((row, index) => [...row, vector[index]])
  for (let column = 0; column < size; column += 1) {
    let pivot = column
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row
    }
    if (Math.abs(augmented[pivot][column]) < 1e-10) throw new Error('Perspektif noktaları çözülemeyecek kadar yakın.')
    ;[augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]]
    const divisor = augmented[column][column]
    for (let index = column; index <= size; index += 1) augmented[column][index] /= divisor
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue
      const factor = augmented[row][column]
      for (let index = column; index <= size; index += 1) augmented[row][index] -= factor * augmented[column][index]
    }
  }
  return augmented.map((row) => row[size])
}

export function homographyFromPoints(source: Point[], destination: Point[]): number[] {
  if (source.length !== 4 || destination.length !== 4) throw new Error('Homografi için dört nokta gereklidir.')
  const matrix: number[][] = []
  const vector: number[] = []
  source.forEach((point, index) => {
    const { x, y } = point
    const { x: u, y: v } = destination[index]
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y])
    vector.push(u)
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y])
    vector.push(v)
  })
  return [...solveLinearSystem(matrix, vector), 1]
}

export function renderPerspective(source: HTMLImageElement, points: Point[], outputWidth: number, outputHeight: number): string {
  const destination = [
    { x: 0, y: 0 }, { x: outputWidth, y: 0 },
    { x: outputWidth, y: outputHeight }, { x: 0, y: outputHeight },
  ]
  const homography = homographyFromPoints(destination, points)
  const canvas = document.createElement('canvas')
  canvas.width = outputWidth
  canvas.height = outputHeight
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Perspektif kanvası oluşturulamadı.')
  const inputCanvas = document.createElement('canvas')
  inputCanvas.width = source.naturalWidth
  inputCanvas.height = source.naturalHeight
  const inputContext = inputCanvas.getContext('2d', { willReadFrequently: true })
  if (!inputContext) throw new Error('Görüntü verisi okunamadı.')
  inputContext.drawImage(source, 0, 0)
  const input = inputContext.getImageData(0, 0, inputCanvas.width, inputCanvas.height)
  const output = context.createImageData(outputWidth, outputHeight)
  for (let y = 0; y < outputHeight; y += 1) {
    for (let x = 0; x < outputWidth; x += 1) {
      const denominator = homography[6] * x + homography[7] * y + 1
      const sourceX = (homography[0] * x + homography[1] * y + homography[2]) / denominator
      const sourceY = (homography[3] * x + homography[4] * y + homography[5]) / denominator
      const targetIndex = (y * outputWidth + x) * 4
      if (sourceX < 0 || sourceY < 0 || sourceX >= input.width - 1 || sourceY >= input.height - 1) continue
      const x0 = Math.floor(sourceX)
      const y0 = Math.floor(sourceY)
      const dx = sourceX - x0
      const dy = sourceY - y0
      for (let channel = 0; channel < 4; channel += 1) {
        const topLeft = input.data[(y0 * input.width + x0) * 4 + channel]
        const topRight = input.data[(y0 * input.width + x0 + 1) * 4 + channel]
        const bottomLeft = input.data[((y0 + 1) * input.width + x0) * 4 + channel]
        const bottomRight = input.data[((y0 + 1) * input.width + x0 + 1) * 4 + channel]
        output.data[targetIndex + channel] = topLeft * (1 - dx) * (1 - dy) + topRight * dx * (1 - dy) + bottomLeft * (1 - dx) * dy + bottomRight * dx * dy
      }
    }
  }
  context.putImageData(output, 0, 0)
  return canvas.toDataURL('image/png')
}

function rotatedRowVariance(image: ImageData, angle: number): number {
  const radians = angle * Math.PI / 180
  const cosine = Math.cos(radians)
  const sine = Math.sin(radians)
  const centerX = image.width / 2
  const centerY = image.height / 2
  const rows = new Float64Array(image.height)
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const sourceX = Math.round((x - centerX) * cosine + (y - centerY) * sine + centerX)
      const sourceY = Math.round(-(x - centerX) * sine + (y - centerY) * cosine + centerY)
      if (sourceX < 0 || sourceY < 0 || sourceX >= image.width || sourceY >= image.height) continue
      const index = (sourceY * image.width + sourceX) * 4
      const luminance = image.data[index] * 0.299 + image.data[index + 1] * 0.587 + image.data[index + 2] * 0.114
      rows[y] += 255 - luminance
    }
  }
  const mean = rows.reduce((total, value) => total + value, 0) / rows.length
  return rows.reduce((total, value) => total + (value - mean) ** 2, 0) / rows.length
}

export function findDeskewAngle(image: ImageData, maxAngle = 15, step = 0.5): number {
  let bestAngle = 0
  let bestVariance = -Infinity
  for (let angle = -maxAngle; angle <= maxAngle + 1e-6; angle += step) {
    const variance = rotatedRowVariance(image, angle)
    if (variance > bestVariance) {
      bestVariance = variance
      bestAngle = angle
    }
  }
  return bestAngle
}

export function rotateImage(source: HTMLImageElement, angle: number): string {
  const radians = angle * Math.PI / 180
  const width = Math.ceil(Math.abs(source.naturalWidth * Math.cos(radians)) + Math.abs(source.naturalHeight * Math.sin(radians)))
  const height = Math.ceil(Math.abs(source.naturalHeight * Math.cos(radians)) + Math.abs(source.naturalWidth * Math.sin(radians)))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Döndürme kanvası oluşturulamadı.')
  context.translate(width / 2, height / 2)
  context.rotate(radians)
  context.drawImage(source, -source.naturalWidth / 2, -source.naturalHeight / 2)
  return canvas.toDataURL('image/png')
}
