import { t, countLabel } from '../i18n'
import { paperSizes, supportedNup, type Layout, type Settings } from './layout'

export const orderLabels: Record<Settings['order'], string> = {
  horizontal: 'Rows · left to right',
  'horizontal-reverse': 'Rows · right to left',
  vertical: 'Columns · top to bottom',
  'vertical-reverse': 'Columns · top to bottom, right first',
}
export const duplexLabels: Record<Settings['duplex'], string> = {
  simplex: 'One-sided', long: 'Two-sided · long edge', short: 'Two-sided · short edge',
}
export const scaleLabels = { fit: 'Fit to printable area', actual: 'Actual size' }

export type PrintSnapshot = Readonly<Pick<Settings,
  'paper' | 'orientation' | 'duplex' | 'nup' | 'order' | 'copies' | 'color' | 'scale'
> & {
  source: string
  pages: readonly number[]
  sidesPerCopy: number
  sheetsPerCopy: number
}>

export function printSnapshot(source: string, settings: Settings, layout: Layout): PrintSnapshot {
  const { paper, orientation, duplex, nup, copies, color, scale } = settings
  return {
    source, paper, orientation, duplex, nup, order: nup === 1 ? 'horizontal' : settings.order,
    copies, color, scale, pages: [...layout.pages],
    sidesPerCopy: layout.printedSides, sheetsPerCopy: layout.sheetsPerCopy,
  }
}

export function sameOutput(a: PrintSnapshot, b: PrintSnapshot) {
  return a.paper === b.paper && a.orientation === b.orientation && a.duplex === b.duplex &&
    a.nup === b.nup && a.order === b.order && a.copies === b.copies && a.color === b.color &&
    a.scale === b.scale && a.pages.length === b.pages.length &&
    a.pages.every((page, index) => page === b.pages[index])
}

export function isPrintSnapshot(value: unknown): value is PrintSnapshot {
  if (!value || typeof value !== 'object') return false
  const s = value as PrintSnapshot
  return typeof s.source === 'string' && /^(?:sha256:[a-f0-9]{64}|local:[a-f0-9]{16}:\d+)$/.test(s.source) &&
    typeof s.paper === 'string' && Object.hasOwn(paperSizes, s.paper) &&
    ['portrait', 'landscape'].includes(s.orientation) && typeof s.duplex === 'string' &&
    Object.hasOwn(duplexLabels, s.duplex) && supportedNup.includes(s.nup) &&
    typeof s.order === 'string' && Object.hasOwn(orderLabels, s.order) &&
    ['color', 'grayscale'].includes(s.color) && ['fit', 'actual'].includes(s.scale) &&
    Number.isInteger(s.copies) && s.copies >= 1 && s.copies <= 99 &&
    Array.isArray(s.pages) && s.pages.length > 0 &&
    s.pages.every((page, i) => Number.isInteger(page) && page > (s.pages[i - 1] ?? 0) && page <= 50) &&
    s.sidesPerCopy === Math.ceil(s.pages.length / s.nup) &&
    s.sheetsPerCopy === Math.ceil(s.sidesPerCopy / (s.duplex === 'simplex' ? 1 : 2))
}

export function settingRows(s: PrintSnapshot, pageText = s.pages.join(', ')) {
  return [
    [t('Paper'), t(s.paper === 'Letter' ? 'US Letter' : s.paper)],
    [t('Orientation'), t(s.orientation === 'portrait' ? 'Portrait' : 'Landscape')],
    [t('Color'), t(s.color === 'color' ? 'Color' : 'Black & white')],
    [t('Print sides'), t(duplexLabels[s.duplex])],
    [t('Pages per printed side'), String(s.nup)],
    [t('Page order'), t(s.nup === 1 ? 'Single page' : orderLabels[s.order])],
    [t('Source pages'), pageText],
    [t('Scaling'), t(scaleLabels[s.scale])],
    [t('Copies'), String(s.copies)],
  ]
}

export function outputPerCopy(layout: Pick<Layout, 'sheetsPerCopy' | 'printedSides'>) {
  return t('{sheets} and {sides} per copy', {
    sheets: countLabel(layout.sheetsPerCopy, 'sheet'),
    sides: countLabel(layout.printedSides, 'printed side'),
  })
}
