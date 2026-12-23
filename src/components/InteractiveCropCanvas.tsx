import { useRef, type PointerEvent } from 'react'
import type { Box } from '../utils/geometry'

export type OverlayBox = { box: Box; color: string; label?: string; dashed?: boolean; visible?: boolean }

type Props = {
  image: string
  width: number
  height: number
  boxes: OverlayBox[]
  editable?: boolean
  onChange?: (box: Box) => void
  perspectivePoints?: Array<{ x: number; y: number }>
  onPerspectiveChange?: (points: Array<{ x: number; y: number }>) => void
}

export function InteractiveCropCanvas({ image, width, height, boxes, editable = false, onChange, perspectivePoints, onPerspectiveChange }: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<{ handle: string; start: { x: number; y: number }; initial: Box; pointIndex?: number } | null>(null)

  const pointFromEvent = (event: PointerEvent<SVGElement>) => {
    const bounds = svgRef.current?.getBoundingClientRect()
    if (!bounds) return { x: 0, y: 0 }
    return { x: (event.clientX - bounds.left) / bounds.width * width, y: (event.clientY - bounds.top) / bounds.height * height }
  }

  const startDrag = (event: PointerEvent<SVGElement>, handle: string, initial: Box, pointIndex?: number) => {
    event.preventDefault()
    event.stopPropagation()
    svgRef.current?.setPointerCapture(event.pointerId)
    dragRef.current = { handle, start: pointFromEvent(event), initial, pointIndex }
  }

  const moveDrag = (event: PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return
    const point = pointFromEvent(event)
    if (dragRef.current.handle === 'point' && perspectivePoints && onPerspectiveChange && dragRef.current.pointIndex !== undefined) {
      onPerspectiveChange(perspectivePoints.map((item, index) => index === dragRef.current?.pointIndex ? {
        x: Math.max(0, Math.min(width, point.x)),
        y: Math.max(0, Math.min(height, point.y)),
      } : item))
      return
    }
    if (!onChange) return
    const { initial, start, handle } = dragRef.current
    const dx = point.x - start.x
    const dy = point.y - start.y
    const next = { ...initial }
    if (handle === 'move') {
      const boxWidth = initial.xmax - initial.xmin
      const boxHeight = initial.ymax - initial.ymin
      next.xmin = Math.max(0, Math.min(width - boxWidth, initial.xmin + dx))
      next.xmax = next.xmin + boxWidth
      next.ymin = Math.max(0, Math.min(height - boxHeight, initial.ymin + dy))
      next.ymax = next.ymin + boxHeight
    } else {
      if (handle.includes('w')) next.xmin = Math.max(0, Math.min(initial.xmax - 8, initial.xmin + dx))
      if (handle.includes('e')) next.xmax = Math.min(width, Math.max(initial.xmin + 8, initial.xmax + dx))
      if (handle.includes('n')) next.ymin = Math.max(0, Math.min(initial.ymax - 8, initial.ymin + dy))
      if (handle.includes('s')) next.ymax = Math.min(height, Math.max(initial.ymin + 8, initial.ymax + dy))
    }
    onChange(next)
  }

  const editableBox = boxes.find((item) => item.visible !== false && !item.dashed)?.box
  return (
    <div className="crop-canvas" style={{ aspectRatio: `${width} / ${height}`, width: `min(100%, ${72 * width / height}vh)` }}>
      <img src={image} alt="Sınav sayfası" draggable={false} />
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" onPointerMove={moveDrag} onPointerUp={() => { dragRef.current = null }} onPointerCancel={() => { dragRef.current = null }}>
        {boxes.filter((item) => item.visible !== false).map((item, index) => (
          <g key={`${item.label}-${index}`}>
            <rect x={item.box.xmin} y={item.box.ymin} width={item.box.xmax - item.box.xmin} height={item.box.ymax - item.box.ymin} fill={`${item.color}14`} stroke={item.color} strokeWidth={Math.max(width / 500, 2)} strokeDasharray={item.dashed ? `${width / 90} ${width / 110}` : undefined} />
            {item.label && <text x={item.box.xmin + 5} y={Math.max(14, item.box.ymin - 5)} fill={item.color} fontSize={Math.max(width / 42, 12)} fontWeight="bold">{item.label}</text>}
          </g>
        ))}
        {editable && editableBox && (
          <g className="editable-handles">
            <rect x={editableBox.xmin} y={editableBox.ymin} width={editableBox.xmax - editableBox.xmin} height={editableBox.ymax - editableBox.ymin} fill="transparent" onPointerDown={(event) => startDrag(event, 'move', editableBox)} />
            {[
              ['nw', editableBox.xmin, editableBox.ymin], ['n', (editableBox.xmin + editableBox.xmax) / 2, editableBox.ymin], ['ne', editableBox.xmax, editableBox.ymin],
              ['e', editableBox.xmax, (editableBox.ymin + editableBox.ymax) / 2], ['se', editableBox.xmax, editableBox.ymax], ['s', (editableBox.xmin + editableBox.xmax) / 2, editableBox.ymax],
              ['sw', editableBox.xmin, editableBox.ymax], ['w', editableBox.xmin, (editableBox.ymin + editableBox.ymax) / 2],
            ].map(([handle, x, y]) => (
              <circle key={String(handle)} cx={Number(x)} cy={Number(y)} r={Math.max(width / 34, 24)} className="crop-handle-hit" onPointerDown={(event) => startDrag(event, String(handle), editableBox)} />
            ))}
          </g>
        )}
        {perspectivePoints?.map((point, index) => (
          <g key={index} onPointerDown={(event) => startDrag(event, 'point', editableBox ?? { xmin: 0, ymin: 0, xmax: width, ymax: height }, index)}>
            <circle cx={point.x} cy={point.y} r={Math.max(width / 34, 24)} className="perspective-handle-hit" />
            <circle cx={point.x} cy={point.y} r={Math.max(width / 80, 10)} className="perspective-handle" />
          </g>
        ))}
      </svg>
    </div>
  )
}
