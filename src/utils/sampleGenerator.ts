export function createSampleQuestion(): string {
  const canvas = document.createElement('canvas')
  canvas.width = 920
  canvas.height = 1180
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Örnek kanvas oluşturulamadı.')
  context.fillStyle = '#e9e5dd'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#fffdf8'
  context.fillRect(84, 34, 752, 1112)
  context.fillStyle = '#171a22'
  context.font = 'bold 22px Arial'
  context.fillText('TYT MATEMATİK DENEMESİ', 132, 84)
  context.font = '17px Arial'
  context.fillText('12. Aşağıdaki şekilde ABCD bir dikdörtgendir.', 132, 150)
  context.fillText('|AB| = 8 cm ve |BC| = 6 cm olduğuna göre', 132, 181)
  context.fillText('dikdörtgenin çevresi kaç santimetredir?', 132, 212)
  context.strokeStyle = '#343b4d'
  context.lineWidth = 3
  context.strokeRect(278, 270, 286, 172)
  context.beginPath()
  context.moveTo(278, 250)
  context.lineTo(564, 250)
  context.moveTo(258, 270)
  context.lineTo(258, 442)
  context.stroke()
  context.font = '17px Arial'
  context.fillText('8 cm', 396, 241)
  context.save()
  context.translate(248, 370)
  context.rotate(-Math.PI / 2)
  context.fillText('6 cm', 0, 0)
  context.restore()
  context.font = '18px Arial'
  ;['A) 14', 'B) 24', 'C) 28', 'D) 36', 'E) 48'].forEach((option, index) => {
    context.fillText(option, 150 + (index % 2) * 230, 510 + Math.floor(index / 2) * 42)
  })
  context.strokeStyle = '#d7dce4'
  context.lineWidth = 1
  for (let y = 650; y < 1100; y += 42) {
    context.beginPath()
    context.moveTo(128, y)
    context.lineTo(790, y)
    context.stroke()
  }
  context.strokeStyle = '#697386'
  context.lineWidth = 4
  context.beginPath()
  context.moveTo(212, 780)
  context.bezierCurveTo(275, 742, 325, 850, 400, 791)
  context.moveTo(220, 828)
  context.bezierCurveTo(295, 874, 359, 805, 420, 857)
  context.stroke()
  context.fillStyle = '#a9a092'
  context.fillRect(16, 0, 42, canvas.height)
  return canvas.toDataURL('image/png')
}
