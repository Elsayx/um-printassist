import type { SourceDocument } from '../files/documents'
import { contentSize, marginMm, type Layout, type Settings } from './layout'

export function outputWarnings(doc: SourceDocument, layout: Layout, settings: Settings) {
  if (layout.error) return []
  const pages = layout.pages.map(page => doc.pages[page - 1])
  const boxes = pages.map(page => contentSize(page, layout, settings.scale))
  const first = pages[0]
  const warnings: string[] = []
  if (pages.some(page => Math.abs(page.widthMm - first.widthMm) > 0.25 ||
    Math.abs(page.heightMm - first.heightMm) > 0.25)) {
    warnings.push('Selected pages have different source sizes.')
  }
  if (doc.kind === 'pdf' && pages.some(page =>
    Math.abs(page.widthMm - layout.sheetWidthMm) > 0.5 ||
    Math.abs(page.heightMm - layout.sheetHeightMm) > 0.5)) {
    warnings.push('Some source dimensions differ from the chosen paper size or orientation.')
  }
  if (boxes.some(box => box.crops))
    warnings.push('Some content extends beyond its printable area at actual size and will be cropped in this layout.')
  if (settings.color === 'grayscale')
    warnings.push('Grayscale is approximate. Toner and printer settings can change the result.')
  if (doc.pixelSize && boxes[0]) {
    const { width, height } = doc.pixelSize
    warnings.push(`Image: ${width} × ${height} px. Physical size assumes 96 pixels per inch; actual print quality may vary.`)
    const widthMm = (layout.sheetWidthMm - 2 * marginMm) * boxes[0].widthPercent / (layout.cols * 100)
    const ppi = Math.round(25.4 * doc.pixelSize.width / widthMm)
    warnings.push('Estimated image resolution at this size: ' + ppi + ' pixels per inch.')
    if (ppi < 150) warnings.push('Fine detail may look soft at this size.')
  }
  return warnings
}
