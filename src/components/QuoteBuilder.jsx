import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  CirclePlus,
  Copy,
  CreditCard,
  FileDown,
  Layers3,
  MessageCircle,
  Pencil,
  Plus,
  Ruler,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import { calculatePieceArea, calculatePieceCost, calculateQuoteTotals, currency, getQuoteRemnantReservations, makeId, number } from '../utils'
import NestingViewer from './NestingViewer'
import { buildNestingPlans, buildNestingSvgMarkup, DEFAULT_KERF_M, MAX_NESTING_PART_QUANTITY } from '../utils/nesting'

const difficultyOptions = [
  { value: 'terreo', label: 'Térreo' },
  { value: 'sobrado', label: 'Sobrado' },
  { value: 'guindaste', label: 'Guindaste / andar alto' },
]
const pieceTypes = ['Bancada Reta', 'Bancada em L', 'Ilha / Península', 'Pia Esculpida', 'Nicho de Banheiro', 'Soleira / Peitoril', 'Filete de Box / Pingadeira', 'Degrau de Escada', 'Painel / Revestimento']
const sinkTypes = [
  { value: 'Embutir', label: 'Embutir' },
  { value: 'Sobrepor', label: 'Sobrepor' },
  { value: 'Alinhada (Flush)', label: 'Flush (alinhada)' },
  { value: 'Cuba Esculpida', label: 'Esculpida (rampa / fundo falso)' },
]
const edgeNames = ['Frente', 'Lado esquerdo', 'Lado direito', 'Fundo']
const componentSides = {
  skirts: [
    { key: 'front', label: 'Saia frontal', dimension: 'length' },
    { key: 'left', label: 'Saia lateral esquerda', dimension: 'width' },
    { key: 'right', label: 'Saia lateral direita', dimension: 'width' },
  ],
  mirrors: [
    { key: 'back', label: 'Espelho traseiro', dimension: 'length' },
    { key: 'left', label: 'Espelho lateral esquerdo', dimension: 'width' },
    { key: 'right', label: 'Espelho lateral direito', dimension: 'width' },
  ],
}
const freshComponent = () => ({ enabled: false, heightCm: 0, finishServiceId: '', finishName: '', finishUnitCost: 0 })
const cutoutOptions = [
  ['Furo de torneira', /furo.*torneira|torneira/],
  ['Corte Cooktop', /cooktop/],
  ['Rasgo para fita LED', /rasgo.*led|fita.*led/],
  ['Calha úmida (drainer escavado)', /calha.*úmida|drainer/],
  ['Furo para lixeira de embutir', /lixeira/],
  ['Escorredor rebaixado / escavado', /escorredor.*(rebaixado|escavado)/],
  ['Suporte mão francesa / estrutura de ferro', /mão francesa|mao francesa|estrutura.*ferro|suporte.*ferro/],
]

const freshPiece = (services = []) => ({
  id: makeId('piece'),
  name: '',
  pieceType: 'Bancada Reta',
  materialId: '',
  remnantId: '',
  length: 0,
  width: 0,
  quantity: 1,
  backsplashHeight: 0,
  skirtHeightCm: 0,
  backsplashHeightCm: 0,
  skirts: Object.fromEntries(componentSides.skirts.map(({ key }) => [key, freshComponent()])),
  mirrors: Object.fromEntries(componentSides.mirrors.map(({ key }) => [key, freshComponent()])),
  sinkType: '',
  carvedSink: { rampLengthCm: 0, rampWidthCm: 0, bottomLengthCm: 0, bottomWidthCm: 0, sideLipCm: 0 },
  edgeFinishes: {},
  technicalNotes: '',
  finishes: [],
  cutouts: [],
  supplies: services
    .filter((service) => ['cola e silicone', 'cola pu'].includes(service.name?.toLocaleLowerCase('pt-BR')))
    .map((service) => serviceLine(service, 'supply')),
  installations: [],
  extras: {},
})

const freshQuote = (settings = {}) => ({
  customer: { name: '', phone: '', address: '', difficulty: 'terreo' },
  distanceKm: 0,
  siteNotes: '',
  freightCostPerKm: settings.freightCostPerKm ?? settings.logistics?.freightCostPerKm ?? 0,
  validityDays: 15,
  deliveryDays: 20,
  targetMarginPct: 25,
  partnerCommissionPct: 0,
  discountType: 'percent',
  discountValue: 0,
  manualPriceOverride: null,
  additionalFeeType: 'fixed',
  additionalFeeValue: 0,
  installments: 12,
  cardFeePct: 0,
  environments: [{ id: makeId('room'), name: 'Cozinha', pieces: [], discountType: 'fixed', discountValue: 0, additionalFeeType: 'fixed', additionalFeeValue: 0 }],
  status: 'Aguardando',
})

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character])

function getCardSimulation(finalPrice, cardFeePct, installments) {
  const paymentCount = Math.min(12, Math.max(1, Math.trunc(Number(installments) || 1)))
  const feePct = Math.min(100, Math.max(0, Number(cardFeePct) || 0))
  if (paymentCount === 1) {
    return { paymentCount, feePct, installmentAmount: Number(finalPrice) || 0, canCalculate: true }
  }
  if (feePct >= 100) {
    return { paymentCount, feePct, installmentAmount: 0, canCalculate: false }
  }
  const cardTotal = (Number(finalPrice) || 0) / (1 - feePct / 100)
  return { paymentCount, feePct, installmentAmount: cardTotal / paymentCount, canCalculate: true }
}

function serviceLine(service, category) {
  return {
    id: makeId('line'),
    serviceId: service.id,
    name: service.name,
    unit: service.unit || 'un',
    quantity: 1,
    unitCost: Number(service.cost) || 0,
    category,
  }
}

function customLine(group) {
  const category = group === 'finishes' ? 'finish' : group === 'cutouts' ? 'cutout' : group === 'installations' ? 'installation' : 'supply'
  return { id: makeId('line'), name: 'Novo item', unit: 'un', quantity: 1, unitCost: 0, category }
}

function serviceGroup(service) {
  const identity = `${service.name || ''} ${service.category || ''}`.toLocaleLowerCase('pt-BR')
  if (/instalação/.test(identity)) return 'installation'
  if (/insumo|cola|silicone|reforço|ferro|kit cuba/.test(identity)) return 'supplies'
  if (/furo|recorte|cuba|cooktop|torneira|led|calha|drainer|lixeira/.test(identity)) return 'cutouts'
  return 'finishes'
}

function normalizePiece(piece, services) {
  const record = piece && typeof piece === 'object' && !Array.isArray(piece) ? piece : {}
  const normalizeLines = (lines) => Array.isArray(lines) ? lines
    .filter((line) => line && typeof line === 'object' && !Array.isArray(line))
    .map((line) => ({
      ...line,
      id: String(line.id || makeId('line')),
      quantity: Number.isFinite(Number(line.quantity ?? line.qty)) ? Math.max(0, Number(line.quantity ?? line.qty)) : 0,
      unitCost: Number.isFinite(Number(line.unitCost ?? line.costPerUnit ?? line.cost)) ? Math.max(0, Number(line.unitCost ?? line.costPerUnit ?? line.cost)) : 0,
    })) : []
  const normalized = {
    ...freshPiece(),
    ...record,
    id: record.id || makeId('piece'),
    pieceType: record.pieceType || 'Bancada Reta',
    skirtHeightCm: record.skirtHeightCm ?? Number(record.skirtHeight || 0) * 100,
    backsplashHeightCm: record.backsplashHeightCm ?? Number(record.backsplashHeight || 0) * 100,
    backsplashHeight: Number(record.backsplashHeight ?? Number(record.backsplashHeightCm || 0) / 100),
    skirts: Object.fromEntries(componentSides.skirts.map(({ key }) => {
      const source = record.skirts?.[key]
      const legacyHeight = key === 'front' ? Number(record.skirtHeightCm ?? Number(record.skirtHeight || 0) * 100) : 0
      return [key, { ...freshComponent(), ...(source && typeof source === 'object' ? source : {}), ...(!source && legacyHeight > 0 ? { enabled: true, heightCm: legacyHeight } : {}) }]
    })),
    mirrors: Object.fromEntries(componentSides.mirrors.map(({ key }) => {
      const source = record.mirrors?.[key]
      const legacyHeight = key === 'back' ? Number(record.backsplashHeightCm ?? Number(record.backsplashHeight || 0) * 100) : 0
      return [key, { ...freshComponent(), ...(source && typeof source === 'object' ? source : {}), ...(!source && legacyHeight > 0 ? { enabled: true, heightCm: legacyHeight } : {}) }]
    })),
    carvedSink: { rampLengthCm: 0, rampWidthCm: 0, bottomLengthCm: 0, bottomWidthCm: 0, sideLipCm: 0, ...(record.carvedSink || {}) },
    edgeFinishes: record.edgeFinishes && typeof record.edgeFinishes === 'object' && !Array.isArray(record.edgeFinishes) ? record.edgeFinishes : {},
    technicalNotes: record.technicalNotes || '',
    extras: { ...(record.extras || {}) },
  }
  if (Array.isArray(record.finishes) || Array.isArray(record.cutouts) || Array.isArray(record.supplies) || Array.isArray(record.installations)) {
    normalized.finishes = normalizeLines(record.finishes)
    normalized.cutouts = normalizeLines(record.cutouts)
    normalized.supplies = normalizeLines(record.supplies)
    normalized.installations = normalizeLines(record.installations)
    return normalized
  }

  const serviceByName = (name) => services.find((service) => service.name?.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))
  const lineFor = (name, quantity, category) => {
    const service = serviceByName(name)
    if (!service || !quantity) return null
    return { ...serviceLine(service, category), quantity }
  }
  normalized.finishes = [
    lineFor('Meia esquadria', record.miterMl, 'finish'),
    lineFor('Polimento de borda', record.edgeMl, 'finish'),
  ].filter(Boolean)
  normalized.installations = [
    record.extras?.install ? lineFor('Instalação', Number(record.length) * Number(record.width), 'installation') : null,
  ].filter(Boolean)
  normalized.cutouts = [
    lineFor('Furo para torneira', record.extras?.sink, 'cutout'),
    lineFor('Recorte cooktop', record.extras?.cooktop, 'cutout'),
  ].filter(Boolean)
  normalized.supplies = [
    lineFor('Cola e silicone', record.quantity ? 1 : 0, 'supply'),
    lineFor('Cola PU', record.quantity ? 1 : 0, 'supply'),
    lineFor('Kit cuba', record.extras?.sinkKit, 'supply'),
    lineFor('Reforço de ferro', record.miterMl, 'supply'),
  ].filter(Boolean)
  return normalized
}

function normalizeQuote(quote, services) {
  const environments = Array.isArray(quote.environments) && quote.environments.length
    ? quote.environments.map((environment) => ({
      id: environment.id || makeId('room'),
      name: environment.name || 'Ambiente',
      pieces: (environment.pieces || []).map((piece) => normalizePiece(piece, services)),
    }))
    : [{
      id: makeId('room'),
      name: quote.room || 'Cozinha',
      pieces: (quote.pieces || []).map((piece) => normalizePiece(piece, services)),
    }]
  return {
    ...freshQuote(),
    ...quote,
    customer: { ...freshQuote().customer, ...(quote.customer || {}) },
    environments,
    distanceKm: quote.distanceKm ?? quote.customer?.distanceKm ?? 0,
    freightCostPerKm: quote.freightCostPerKm ?? 0,
    targetMarginPct: quote.targetMarginPct ?? quote.marginPct ?? 25,
    discountType: quote.discountType || 'percent',
    discountValue: quote.discountValue ?? quote.discount ?? 0,
    partnerCommissionPct: quote.partnerCommissionPct ?? 0,
    installments: Number.isInteger(Number(quote.installments))
      && Number(quote.installments) >= 1
      && Number(quote.installments) <= 12
      ? Number(quote.installments)
      : 12,
    cardFeePct: quote.cardFeePct ?? quote.cardFeePercent ?? 0,
  }
}

function flattenEnvironments(environments) {
  return environments.flatMap((environment) => (environment.pieces || []).map((piece) => ({
    ...piece,
    environmentName: environment.name,
  })))
}

function QuoteSummary({ quote, data, onApprove, onEdit, onCancel, onDuplicate, onDelete, onRegisterRemnants }) {
  const [printMode, setPrintMode] = useState('commercial')
  const [showCommercialValues, setShowCommercialValues] = useState(true)
  const [nestingKerfMm, setNestingKerfMm] = useState(DEFAULT_KERF_M * 1000)
  const customer = quote.customer || {
    name: quote.clientName || '',
    phone: quote.clientPhone || '',
    address: quote.clientAddress || '',
  }
  const environments = (quote.environments || [{ name: quote.room, pieces: quote.pieces || [] }]).map((environment) => ({
    ...environment,
    pieces: environment.pieces || environment.items || [],
  }))
  const normalizedQuote = { ...quote, customer, environments }
  const settings = { ...data.settings, materials: data.materials, services: data.services, inventory: data.inventory }
  const totals = calculateQuoteTotals(normalizedQuote, settings)
  const effortNeedsAttention = totals.difficultyRate > 0
    || totals.pieceCosts.some((piece) => piece.cutoutCost > 0 || piece.finishingCost > 0)
  const validityDays = Number.isFinite(Number(quote.validityDays)) && Number(quote.validityDays) >= 1
    ? Math.trunc(Number(quote.validityDays))
    : 15
  const deliveryDays = Number.isFinite(Number(quote.deliveryDays)) && Number(quote.deliveryDays) >= 1
    ? Math.trunc(Number(quote.deliveryDays))
    : null
  const deliveryLabel = deliveryDays === null ? '15 a 20 dias úteis' : `${deliveryDays} dias`
  const productionOrder = (data.orders || []).find((order) => order.quoteId === quote.id)
  const hasGeneratedRemnants = data.inventory.some((item) => String(item.generatedForQuote) === String(quote.id))
  const orderIsLocked = Boolean(productionOrder && (
    productionOrder.stage !== 'Aguardando medição'
    || (productionOrder.generatedSlabUnits || []).length > 0
    || hasGeneratedRemnants
  ))
  const ownRemnantReservations = productionOrder
    ? productionOrder.remnantReservations || getQuoteRemnantReservations(quote)
    : {}
  const nestingInventory = data.inventory.map((item) => {
    if (item.type === 'Chapa') {
      return { ...item, quantity: Number(item.quantity || 0) + Number(productionOrder?.slabReservations?.[String(item.id)] || 0) }
    }
    if (item.type === 'Retalho') {
      return { ...item, quantity: Number(item.quantity || 0) + Number(ownRemnantReservations[String(item.id)] || 0) }
    }
    return item
  })
  const nestingPlans = buildNestingPlans(
    normalizedQuote,
    data.materials,
    nestingInventory,
    nestingKerfMm / 1000,
    productionOrder && Object.keys(productionOrder.slabReservations || {}).length > 0
      ? productionOrder.slabReservations
      : null,
  )
  const allPieces = flattenEnvironments(environments).map((piece) => ({
    ...piece,
    materialId: piece.materialId ?? piece.slabId,
    length: piece.length ?? piece.lengthM,
    width: piece.width ?? piece.widthM,
    quantity: piece.quantity ?? 1,
  }))
  const text = [
    `*${data.settings.companyName} — Orçamento ${quote.id}*`,
    `Cliente: ${customer.name || 'Cliente'}`,
    `Obra: ${customer.address || 'A combinar'}`,
    ...allPieces.map((piece) => {
      const material = data.materials.find((item) => item.id === piece.materialId)
      const area = calculatePieceArea(piece.length, piece.width, piece.quantity, material?.loss ?? piece.lossFactorPct, piece.backsplashHeight, Number(piece.skirtHeightCm || 0) / 100, piece)
      return `• ${piece.environmentName}: ${piece.name || piece.description || 'Peça'} — ${material?.name || piece.slabName || 'Material'} — ${number(piece.length)} × ${number(piece.width)} m (${piece.quantity} un, ${number(area.areaFaturada)} m² faturados)`
    }),
    ...(totals.discountAmount > 0 ? [`Desconto: ${currency(totals.discountAmount)}`] : []),
    ...(totals.hasManualPriceOverride ? [`Ajuste manual de preço: ${currency(totals.manualPriceAdjustment)}`] : []),
    `Total: ${currency(totals.finalPrice)}`,
    `Validade: ${validityDays} dias · Entrega estimada: ${deliveryLabel}`,
  ].join('\n')
  const sendWhatsApp = () => {
    const phone = String(customer.phone || '').replace(/\D/g, '')
    if (!phone) {
      window.alert('Cadastre o WhatsApp do cliente antes de compartilhar o orçamento.')
      return
    }
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer')
  }
  const printQuote = () => {
    let printable = null
    try {
      const remnantUsage = allPieces.reduce((counts, piece) => {
        if (piece.remnantId) counts[piece.remnantId] = (counts[piece.remnantId] || 0) + Number(piece.quantity)
        return counts
      }, {})
      const unavailableRemnant = Object.entries(remnantUsage).some(([id, quantity]) => {
        const item = nestingInventory.find((entry) => entry.id === id && entry.type === 'Retalho')
        return !item || quantity > Number(item.quantity)
      })
      if (unavailableRemnant) {
        window.alert('Um ou mais retalhos selecionados não têm quantidade disponível para todas as peças.')
        return
      }
      printable = window.open('', '_blank')
      if (!printable) {
        window.alert('Permita pop-ups para gerar o resumo para impressão ou PDF.')
        return
      }
    const printedCatalogImages = new Set()
    const groups = environments.map((environment) => {
      const pieces = (environment.pieces || []).map((piece) => {
        const material = data.materials.find((item) => String(item.id) === String(piece.materialId))
        const area = calculatePieceArea(piece.length, piece.width, piece.quantity, material?.loss ?? piece.lossFactorPct, piece.backsplashHeight, Number(piece.skirtHeightCm || 0) / 100, piece)
        const pieceCost = calculatePieceCost(piece, settings)
        const customerPrice = totals.directCost > 0 ? totals.finalPrice * pieceCost.directCost / totals.directCost : 0
        const findCatalogService = (entry) => data.services.find((service) => (
          entry?.serviceId && String(service.id) === String(entry.serviceId)
        )) || data.services.find((service) => (
          entry?.name && String(service.name).toLocaleLowerCase('pt-BR') === String(entry.name).toLocaleLowerCase('pt-BR')
        ))
        const serviceImageReferences = [
          ...['finishes', 'cutouts', 'supplies', 'installations'].flatMap((group) => (piece[group] || []).map((line) => ({
            label: line.name,
            service: findCatalogService(line),
          }))),
          ...Object.entries(piece.edgeFinishes || {}).map(([edge, finish]) => ({
            label: `${edge}: ${finish.name || finish.finish || 'Acabamento'}`,
            service: findCatalogService({ serviceId: finish.serviceId, name: finish.name || finish.finish }),
          })),
          ...Object.entries(componentSides).flatMap(([group, components]) => components.flatMap(({ key, label }) => {
            const component = piece[group]?.[key]
            if (!component?.enabled || !component.finishServiceId && !component.finishName) return []
            const service = findCatalogService({ serviceId: component.finishServiceId, name: component.finishName })
            return [{ label: `${label}: ${component.finishName || service?.name || 'Acabamento'}`, service }]
          })),
        ].flatMap((reference) => {
          const service = reference.service
          const image = service?.imageUrl || service?.image
          if (!image) return []
          const serviceKey = service?.id != null
            ? `service:${service.id}`
            : `service-name:${String(service?.name || reference.label).toLocaleLowerCase('pt-BR')}`
          if (printedCatalogImages.has(serviceKey)) return []
          printedCatalogImages.add(serviceKey)
          return [{ ...reference, image }]
        }).filter((reference, index, references) => references.findIndex((candidate) => (
          candidate.service?.id != null
            ? candidate.service.id === reference.service?.id
            : candidate.label === reference.label
        )) === index)
        const catalogReferencesMarkup = serviceImageReferences.length
          ? `<div class="catalog-references"><strong>Referências do catálogo</strong><div class="catalog-references__items">${serviceImageReferences.map((reference) => `<div class="catalog-reference"><img src="${escapeHtml(reference.image)}" alt="${escapeHtml(reference.label)}" /><span>${escapeHtml(reference.label)}</span></div>`).join('')}</div></div>`
          : ''
        const materialImage = material?.imageUrl || material?.image || ''
        const materialImageKey = material?.id != null
          ? `material:${material.id}`
          : `material-name:${String(material?.name || piece.slabName || 'material').toLocaleLowerCase('pt-BR')}`
        const materialImageMarkup = materialImage && !printedCatalogImages.has(materialImageKey)
          ? `<img class="catalog-thumbnail" src="${escapeHtml(materialImage)}" alt="${escapeHtml(material?.name || 'Material')}" />`
          : ''
        if (materialImageMarkup) printedCatalogImages.add(materialImageKey)
        const moduleDetails = Object.entries(componentSides).flatMap(([group, components]) => components.flatMap(({ key, label, dimension }) => {
          let component = piece[group]?.[key]
          if (!component && group === 'skirts' && key === 'front' && Number(piece.skirtHeightCm) > 0) component = { enabled: true, heightCm: piece.skirtHeightCm }
          if (!component && group === 'mirrors' && key === 'back' && Number(piece.backsplashHeightCm) > 0) component = { enabled: true, heightCm: piece.backsplashHeightCm }
          if (!component?.enabled || Number(component.heightCm) <= 0) return []
          const finishName = component.finishName || data.services.find((service) => String(service.id) === String(component.finishServiceId))?.name
          const displayLabel = label.split(' ').map((word) => `${word.charAt(0).toLocaleUpperCase('pt-BR')}${word.slice(1)}`).join(' ')
          const dimensionLabel = dimension === 'length' ? 'Comprimento' : 'Profundidade'
          return [`${displayLabel}: ${number(piece[dimension])} m (${dimensionLabel}) × ${number(component.heightCm)} cm (Altura)${finishName ? ` · ${finishName}` : ''}`]
        }))
        const moduleDetailsMarkup = moduleDetails.length
          ? `<div class="component-details"><strong>Saias e espelhos</strong>${moduleDetails.map((detail) => `<span>${escapeHtml(detail)}</span>`).join('')}</div>`
          : ''
        if (printMode === 'technical') {
          const edges = Object.entries(piece.edgeFinishes || {}).map(([edge, finish]) => `<li>${escapeHtml(edge)}: ${escapeHtml(finish?.name || finish?.finish || 'Corte padrão / aparente')} · ${number(finish?.quantity ?? finish?.length)} ml</li>`).join('')
          const cuts = (piece.cutouts || []).map((line) => `<li>${escapeHtml(line.name)} · ${number(line.quantity)} ${escapeHtml(line.unit || 'un')}</li>`).join('')
          const sink = piece.sinkType === 'Cuba Esculpida' ? `<p>Rampa: ${number(piece.carvedSink?.rampLengthCm)} × ${number(piece.carvedSink?.rampWidthCm)} cm · Fundo: ${number(piece.carvedSink?.bottomLengthCm)} × ${number(piece.carvedSink?.bottomWidthCm)} cm · Abas: ${number(piece.carvedSink?.sideLipCm)} cm</p>` : ''
          return `<article class="piece"><div class="piece-reference-heading">${materialImageMarkup}<div><h3>${escapeHtml(piece.name || piece.pieceType || 'Peça')} · ${escapeHtml(piece.pieceType || '')}</h3><p>Material: ${escapeHtml(material?.name || piece.slabName || 'Não especificado')} · Quantidade: ${piece.quantity}</p></div></div>${catalogReferencesMarkup}${material?.bookmatch ? '<p class="warning">ATENÇÃO: respeitar o sentido do veio / Bookmatch.</p>' : ''}<p>Medidas do tampo: ${number(piece.length)} × ${number(piece.width)} m</p>${moduleDetailsMarkup}<p>Área útil: ${number(area.areaUtil)} m² · Área faturada: ${number(area.areaFaturada)} m²</p><p>Cuba: ${escapeHtml(piece.sinkType || 'Não especificada')}</p>${sink}<h4>Acabamentos por aresta</h4><ul>${edges || '<li>Não especificados</li>'}</ul><h4>Recortes e furos</h4><ul>${cuts || '<li>Nenhum</li>'}</ul><p>Observações técnicas: ${escapeHtml(piece.technicalNotes || '—').replace(/\\n/g, '<br/>')}</p></article>`
        }
        const materialName = material?.name || piece.slabName || 'Material não informado'
        const cutouts = (piece.cutouts || []).filter((line) => line.name).map((line) => `${line.name} (${number(line.quantity)} ${line.unit || 'un'})`)
        const edgeDetails = edgeNames.flatMap((edge) => {
          const finish = piece.edgeFinishes?.[edge]
          const finishName = finish?.name || finish?.finish
          if (!finishName || /corte padrão|sem acabamento especial/i.test(finishName)) return []
          return [`${edge}: ${finishName} (${number(finish.quantity ?? finish.length)} ml)`]
        })
        const sinkDetails = piece.sinkType === 'Cuba Esculpida'
          ? `Cuba esculpida: rampa ${number(piece.carvedSink?.rampLengthCm)} x ${number(piece.carvedSink?.rampWidthCm)} cm, fundo ${number(piece.carvedSink?.bottomLengthCm)} x ${number(piece.carvedSink?.bottomWidthCm)} cm, abas ${number(piece.carvedSink?.sideLipCm)} cm`
          : piece.sinkType ? `Cuba ${piece.sinkType}` : ''
        const itemTitle = [piece.name || 'Peça', piece.pieceType].filter(Boolean).join(' · ')
        const itemDetails = [
          `Dimensões: ${number(Number(piece.length))} x ${number(Number(piece.width))} m`,
          sinkDetails,
          cutouts.length ? `Recortes e furos: ${cutouts.join(', ')}` : '',
          edgeDetails.length ? `Acabamentos por bordo: ${edgeDetails.join('; ')}` : '',
        ].filter(Boolean)
        const columnCount = showCommercialValues ? 3 : 2
        const notesRow = piece.technicalNotes
          ? `<tr class="notes-row"><td colspan="${columnCount}"><b>Observações:</b> ${escapeHtml(piece.technicalNotes).replace(/\n/g, '<br/>')}</td></tr>`
          : ''
        return `<tr class="item-row"><td><small class="room-name">${escapeHtml(environment.name || 'Ambiente')}</small><div class="item-identity">${materialImageMarkup}<div class="item-identity__text"><strong>${escapeHtml(itemTitle)}</strong><small class="item-material">${escapeHtml(materialName)} · ${number(piece.quantity)} ${Number(piece.quantity) === 1 ? 'unidade' : 'unidades'}</small></div></div></td><td>${moduleDetailsMarkup}${catalogReferencesMarkup}${itemDetails.map((detail) => `<span>${escapeHtml(detail)}</span>`).join('')}</td>${showCommercialValues ? `<td class="item-value">${currency(customerPrice)}</td>` : ''}</tr>${notesRow}`
      }).join('')
      if (printMode === 'commercial') {
        return pieces ? `<tbody>${pieces}</tbody>` : ''
      }
      return `<section class="environment"><div class="environment-heading"><h2>${escapeHtml(environment.name || 'Ambiente')}</h2></div>${pieces || '<p class="empty-state">Sem peças cadastradas</p>'}</section>`
    }).join('')
    const itemContent = printMode === 'commercial'
      ? `<table class="items-table ${showCommercialValues ? 'has-values' : ''}"><thead><tr><th>AMBIENTE / PEÇA / MATERIAL</th><th>DIMENSÕES E DETALHES DO PROJETO</th>${showCommercialValues ? '<th class="amount-heading">VALOR TOTAL</th>' : ''}</tr></thead>${groups || `<tbody><tr><td colspan="${showCommercialValues ? 3 : 2}" class="empty-state">Nenhuma peça informada.</td></tr></tbody>`}</table>`
      : groups
    const nestingReport = printMode === 'technical' ? `<style>.nesting-cut-list,.manual-cut-list{table-layout:auto;font-size:9px}.nesting-cut-list th,.nesting-cut-list td,.manual-cut-list th,.manual-cut-list td{padding:5px;overflow-wrap:anywhere;vertical-align:top}.nesting-cut-list small,.manual-cut-list small{color:#666}.manual-cut-title{margin:14px 0 6px;font-size:12px}.manual-cut-list{width:100%;border-collapse:collapse;margin:6px 0 12px}.manual-cut-list th,.manual-cut-list td{border:1px solid #dfe2dc;text-align:left}.manual-cut-list th{background:#f1f3ed}.nesting-sheet svg{max-height:none}@media print{.nesting-sheet{width:100%;overflow:visible;break-inside:avoid;page-break-inside:avoid}.nesting-sheet svg{display:block;width:100%!important;max-width:100%;min-width:0!important;height:auto;break-inside:avoid;page-break-inside:avoid}.nesting-cut-list,.manual-cut-list{width:100%;min-width:0;table-layout:fixed}}</style>${nestingPlans.map((plan) => {
      const svg = buildNestingSvgMarkup(plan)
      const totalArea = plan.totalSheetArea
      const cutCount = plan.sheets.reduce((sum, sheet) => sum + sheet.placements.length, 0)
      return `<section class="nesting-report"><div class="nesting-report__heading"><div><p class="eyebrow">Folha de produção · ${escapeHtml(plan.materialName)}</p><h2>Plano de corte cotado</h2></div><strong>${plan.requiredSheets} chapa(s)</strong></div><div class="nesting-report__stats"><span>Área bruta total: <b>${number(totalArea, 3)} m²</b></span><span>Kerf configurado: <b>${number(nestingKerfMm, 1)} mm</b></span><span>Cortes planejados: <b>${cutCount}</b></span><span>Faixa de kerf estimada: <b>${number(plan.kerfArea, 4)} m²</b></span><span>Aproveitamento: <b>${number(plan.usefulPct)}%</b></span><span>Retalho: <b>${number(plan.remnantPct)}% · ${number(plan.reusableArea, 3)} m²</b></span><span>Perda / kerf: <b>${number(plan.wastePct)}%</b></span></div>${plan.oversizedParts.length ? `<p class="warning">Peças não posicionadas: ${escapeHtml(plan.oversizedParts.map((piece) => piece.reason || `${piece.name} (${number(piece.width)} × ${number(piece.height)} m)`).join('; '))}</p>` : ''}${svg}<p class="small">Cotas finais e coordenadas X/Y acumuladas em milímetros. A sequência apresenta cortes retos de borda a borda sugeridos para cortadeira manual; não é uma programação certificada da máquina. Confirme kerf, sentido do veio, dimensões, esquadro, defeitos da chapa e as condições físicas antes do corte.</p></section>`
    }).join('')}` : ''
    const proposalTimestamp = new Date(quote.createdAt || quote.date || Date.now())
    const proposalDate = new Intl.DateTimeFormat('pt-BR').format(
      Number.isNaN(proposalTimestamp.getTime()) ? new Date() : proposalTimestamp,
    )
    const companyLogo = data.settings.logo
      ? `<img class="company-logo" src="${escapeHtml(data.settings.logo)}" alt="Logotipo de ${escapeHtml(data.settings.companyName || 'MarmoFast')}" onerror="this.onerror=null;this.style.display='none';this.nextElementSibling.style.display='grid'" /><span class="brand-mark brand-mark--fallback" aria-label="HM">HM</span>`
      : '<span class="brand-mark" aria-label="HM">HM</span>'
    const siteNotes = String(quote.siteNotes || '').trim()
    const siteNotesMarkup = siteNotes ? `<p class="site-notes"><b>Condições e observações da obra:</b> ${escapeHtml(siteNotes).replace(/\n/g, '<br/>')}</p>` : ''
    const commercialHeader = `<header class="company-header"><div class="company-identity">${companyLogo}<div class="company-info"><h2>${escapeHtml(data.settings.companyName || 'MarmoFast')}</h2>${data.settings.cnpj ? `<p>CNPJ: ${escapeHtml(data.settings.cnpj)}</p>` : ''}${data.settings.phone ? `<p>Telefone / WhatsApp: ${escapeHtml(data.settings.phone)}</p>` : ''}${data.settings.address ? `<p>${escapeHtml(data.settings.address)}</p>` : ''}</div></div><div class="proposal-meta"><h1>PROPOSTA COMERCIAL</h1><strong>${escapeHtml(quote.id)}</strong><span>Emissão: ${escapeHtml(proposalDate)}</span></div></header><section class="customer-card"><h2>DADOS DO CLIENTE</h2><div class="customer-grid"><span class="customer-name"><b>Cliente</b>${escapeHtml(customer.name || 'Não informado')}</span><span class="customer-phone"><b>WhatsApp</b>${escapeHtml(customer.phone || 'Não informado')}</span><span class="customer-address"><b>Endereço da obra</b>${escapeHtml(customer.address || 'A combinar')}</span><span><b>Validade da proposta</b>${validityDays} dias</span><span><b>Prazo de entrega</b>${escapeHtml(deliveryLabel)}</span></div>${siteNotesMarkup}</section>`
    const header = printMode === 'commercial' ? commercialHeader : `<header class="technical-header"><h1>${escapeHtml(data.settings.companyName || 'MarmoFast')} · Folha técnica</h1><p>Orçamento ${escapeHtml(quote.id)} · Cliente: ${escapeHtml(customer.name)} · Obra: ${escapeHtml(customer.address || 'A combinar')}</p>${siteNotesMarkup}</header>`
    const footer = printMode === 'commercial'
      ? (() => {
        const card = getCardSimulation(totals.finalPrice, totals.cardFeePct, totals.installments)
        const paymentSummary = card.paymentCount === 1
          ? `<div class="payment-terms"><strong class="payment-primary">À vista ${currency(totals.finalPrice)}</strong><small class="payment-note">Condições sujeitas à aprovação e facilidade de pagamento em nossa central.</small></div>`
          : card.canCalculate
            ? `<div class="payment-terms"><strong class="payment-primary">Em até ${card.paymentCount}x de ${currency(card.installmentAmount)}</strong><span class="payment-cash">ou ${currency(totals.finalPrice)} à vista</span><small class="payment-note">Condições sujeitas à aprovação e facilidade de pagamento em nossa central.</small></div>`
            : `<div class="payment-terms"><strong class="payment-primary">Consulte as opções de parcelamento</strong><span class="payment-cash">${currency(totals.finalPrice)} à vista</span><small class="payment-note">Condições sujeitas à aprovação e facilidade de pagamento em nossa central.</small></div>`
        const warrantyDetails = String(data.settings.warrantyTerms || 'Nossa garantia de fabricação e instalação respeita a legislação vigente.').replace(/\s+/g, ' ').trim()
        const priceBreakdown = `<div class="price-breakdown"><span>Preço sugerido</span><b>${currency(totals.suggestedPrice)}</b>${totals.discountAmount > 0 ? `<span>Desconto aplicado</span><b>− ${currency(totals.discountAmount)}</b>` : ''}${totals.hasManualPriceOverride ? `<span>Ajuste manual</span><b>${totals.manualPriceAdjustment < 0 ? '−' : '+'} ${currency(Math.abs(totals.manualPriceAdjustment))}</b>` : ''}</div>`
        return `<section class="closing-grid"><article class="payment-card"><h2>INVESTIMENTO</h2>${priceBreakdown}${paymentSummary}${data.settings.paymentTerms ? `<p class="payment-extra">${escapeHtml(data.settings.paymentTerms)}</p>` : ''}${data.settings.paymentDetails ? `<p class="payment-extra payment-details"><b>Pix / dados para pagamento</b><br/>${escapeHtml(String(data.settings.paymentDetails)).replace(/\n/g, '<br/>')}</p>` : ''}</article><article class="commitment-card"><h2>COMPROMISSO HM</h2><p>Conte com a HM em cada etapa: conferimos as medidas in loco antes da fabricação e executamos o projeto conforme as especificações aprovadas. ${escapeHtml(warrantyDetails)} Para uma instalação tranquila, o acesso ao local deve estar liberado; se houver necessidade de içamento, combinamos esse serviço previamente.</p></article></section>`
      })()
      : ''
    const printTitle = printMode === 'commercial'
      ? `ORÇAMENTO ${String(customer.name || 'CLIENTE').toLocaleUpperCase('pt-BR')} - ${quote.id}`
      : `FOLHA TÉCNICA - ${quote.id}`
    const printStyles = `<style>
      *{box-sizing:border-box}body{font:13px/1.5 Arial,Helvetica,sans-serif;max-width:900px;margin:28px auto;padding:0 24px;color:#1a202c}header{border-bottom:2px solid #78933b;padding:0 0 18px}.company{display:flex;align-items:center;gap:18px}.company-logo{display:block;max-width:150px;max-height:65px;width:auto;height:auto;object-fit:contain}.company-info{flex:1}.company-info h1{font:25px Georgia,serif;letter-spacing:.2px;margin:0 0 5px;color:#1a202c}.company-info p{margin:2px 0;color:#596158;font-size:11px}.document-label{margin:16px 0 0;color:#78933b;font-size:10px;font-weight:bold;letter-spacing:1.6px;text-transform:uppercase}.customer-card{margin:18px 0 24px;padding:15px 17px;border:1px solid #e4e9dc;border-radius:10px;background:#f8faf6}.customer-card h2{font:700 13px Arial,sans-serif;margin:0 0 10px;color:#1a202c}.customer-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 18px}.customer-grid span{font-size:11px;color:#566052;overflow-wrap:anywhere}.customer-grid b{display:block;margin-bottom:1px;color:#839750;font-size:9px;letter-spacing:.6px;text-transform:uppercase}.environment{margin:18px 0 22px;break-inside:avoid}.environment-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:0 0 8px;border-bottom:1px solid #dfe5d6}.environment-heading h2{font:700 17px Georgia,serif;margin:0;color:#1a202c}.environment-heading>strong{color:#607b2e;font-size:13px;white-space:nowrap}.piece{margin:10px 0;padding:13px;border:1px solid #e7e9e3;border-radius:9px;background:#fff;break-inside:avoid;page-break-inside:avoid}.piece-heading{display:flex;align-items:center;gap:12px;min-width:0}.material-image{width:54px;height:54px;flex:0 0 54px;border-radius:6px;object-fit:cover}.piece-heading__text{flex:1;min-width:0}.piece-heading h3{margin:0;color:#1a202c;font-size:13px}.piece-heading__text p{margin:3px 0 0;color:#70776c;font-size:10px}.piece-price{text-align:right;white-space:nowrap}.piece-price span,.piece-price small{display:block;color:#777;font-size:9px}.piece-price strong{display:block;color:#607b2e;font-size:13px}.piece-details{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px 14px;margin-top:12px;padding-top:10px;border-top:1px solid #eff0ec}.piece-details span{font-size:10px;color:#4f574c;overflow-wrap:anywhere}.piece-details b,.piece-notes b{display:block;margin-bottom:2px;color:#839750;font-size:9px;letter-spacing:.5px;text-transform:uppercase}.piece-notes{margin-top:10px;padding:9px 10px;border-left:3px solid #c6d4a9;background:#f8faf6;font-size:10px}.piece-notes p{margin:2px 0 0;color:#4f574c;overflow-wrap:anywhere}.material-story{margin:10px 0 0;padding:8px 10px;border-left:3px solid #aebf82;background:#f8faf6;color:#596158;font:italic 10px/1.5 Georgia,serif}.material-story b{color:#40512b;font-style:normal}.empty-state{color:#777;font-size:11px}.terms-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:24px}.terms-card{padding:15px 17px;border:1px solid #e1e6d9;border-radius:11px;background:#f8faf6;break-inside:avoid}.terms-card h2{margin:0 0 8px;color:#1a202c;font:700 12px Arial,sans-serif}.terms-card p{margin:5px 0;color:#51594e;font-size:10px;line-height:1.6}.warranty-highlight{color:#40512b!important;font-weight:500}.payment-details{padding-top:7px;border-top:1px solid #e1e6d9}.payment-details b{color:#40512b}.total-card{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:16px 0 22px;padding:16px 18px;border-radius:11px;background:#1a202c;color:white;break-inside:avoid}.total-card>span{display:block;font-size:11px;font-weight:bold;letter-spacing:.5px;text-transform:uppercase}.payment-primary{margin-left:auto;color:#c7df8a;font:700 23px Georgia,serif;text-align:right}.payment-cash{display:block;width:100%;margin-top:2px;color:#d0d5cf;font-size:10px;text-align:right}.payment-note{display:block;width:100%;margin-top:5px;color:#d0d5cf;font-size:9px;line-height:1.45;text-align:right}.warning{color:#a16207!important;font-weight:bold}.nesting-report{margin:28px 0}.nesting-report__heading{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:2px solid #78933b;padding-bottom:8px}.nesting-report__heading h2{margin:4px 0}.nesting-report__heading>strong{border:1px solid #d5dec4;border-radius:8px;padding:8px 12px;white-space:nowrap}.eyebrow{margin:0;color:#65704e;font-size:10px;font-weight:bold;letter-spacing:1px;text-transform:uppercase}.nesting-report__stats{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:12px 0}.nesting-report__stats span{border:1px solid #e4e6e1;border-radius:6px;padding:7px;font-size:10px}.nesting-report__stats b{display:block;margin-top:3px;font-size:12px}.nesting-sheet{margin:18px 0 24px;padding-top:8px;border-top:1px solid #ddd;break-inside:avoid}.nesting-sheet h3{margin:0 0 5px;font-size:13px}.nesting-sheet svg{display:block;width:100%;height:auto;max-height:490px;background:#f5f5f4}.nesting-cut-list{width:100%;border-collapse:collapse;margin-top:8px;font-size:9px}.nesting-cut-list th,.nesting-cut-list td{border:1px solid #dfe2dc;padding:5px;text-align:left}.nesting-cut-list th{background:#f1f3ed}.small{font-size:10px;color:#666;line-height:1.5}.nesting-report .small{margin-top:8px}
      .payment-terms{margin-left:auto;text-align:right}.payment-primary{display:block;margin:0;text-align:right}.total-card--payment{align-items:flex-start}.total-card--payment>span{padding-top:5px}
      @page{size:A4 ${printMode === 'technical' ? 'landscape' : 'portrait'};margin:8mm}@media print{html,body{width:auto;max-width:none;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}header,.customer-card,.environment,.piece,.terms-card,.total-card,.installment-offer{break-inside:avoid;page-break-inside:avoid}.nesting-sheet{break-inside:avoid}.nesting-report__stats{grid-template-columns:repeat(4,1fr)}}@media screen and (max-width:600px){body{margin:16px auto;padding:0 12px}.company{align-items:flex-start;flex-direction:column;gap:8px}.customer-grid,.piece-details,.terms-grid{grid-template-columns:1fr}.piece-heading{align-items:flex-start}.piece-price strong{font-size:11px}.nesting-report__stats{grid-template-columns:repeat(2,1fr)}}
      </style><style>
      body>header{border:0;padding:0}
      .company-header{border-bottom:2px solid #78933b;padding:0 0 14px}
      .company-header .company{flex-direction:row;align-items:center;justify-content:space-between;gap:18px}
      .company-logo{max-width:150px;max-height:60px;object-fit:contain;flex:0 0 auto}
      .customer-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 16px}
      .customer-name{grid-column:span 2;font-size:15px!important;color:#1a202c!important;font-weight:700}
      .customer-address{grid-column:span 2}
      .piece-details{border:0;padding-top:0}
      .edge-details{grid-column:1/-1;font-size:10px;color:#4f574c}
      .edge-details> b{display:block;margin-bottom:4px;color:#839750;font-size:9px;letter-spacing:.5px;text-transform:uppercase}
      .edge-details ul{display:flex;flex-wrap:wrap;gap:5px 16px;list-style:none;padding:0;margin:0}
      .edge-details li{display:flex;gap:5px;align-items:baseline}
      .edge-details li b{color:#1a202c}
      .environment-heading{border:0;padding:0}
      .total-card{margin-bottom:20px}
      @media print{.company-header{break-inside:avoid;page-break-inside:avoid}.environment{break-inside:auto;page-break-inside:auto}.piece{break-inside:avoid;page-break-inside:avoid}.total-card{margin-bottom:20px}}
      @media screen and (max-width:600px){.customer-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.customer-name,.customer-address{grid-column:span 2}.company-header .company{flex-direction:row;align-items:center}.company-info h1{font-size:20px}.company-logo{max-width:110px;max-height:55px}.edge-details ul{display:block}.edge-details li{margin:4px 0}}
      </style>`
    const documentMarkup = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(printTitle)}</title><style>body{font:14px Arial,sans-serif;max-width:960px;margin:32px auto;padding:0 20px;color:#222}header{border-bottom:2px solid #78933b;padding-bottom:14px}h1{font-size:23px;margin-bottom:6px}.logo{max-width:150px;max-height:70px;object-fit:contain}.environment{margin:22px 0;page-break-inside:avoid}.piece{border:1px solid #ddd;border-radius:8px;padding:12px;margin:9px 0;page-break-inside:avoid}.piece-title,.piece-title>div{display:flex;align-items:center;justify-content:space-between;gap:12px}.piece-title>div{justify-content:flex-start}.piece-title img{width:55px;height:55px;object-fit:cover;border-radius:6px}.piece h3{margin:0 0 5px}.piece p{margin:5px 0;color:#555}.warning{color:#a16207!important;font-weight:bold}.environment-total{font-weight:bold;text-align:right}.terms{border-top:1px solid #ddd;margin-top:30px;padding-top:12px;font-size:12px}.total{font-size:22px;font-weight:bold;text-align:right;margin-top:25px}.nesting-report{margin:28px 0}.nesting-report__heading{display:flex;align-items:center;justify-content:space-between;gap:16px;border-bottom:2px solid #78933b;padding-bottom:8px}.nesting-report__heading h2{margin:4px 0}.nesting-report__heading>strong{border:1px solid #d5dec4;border-radius:8px;padding:8px 12px;white-space:nowrap}.eyebrow{margin:0;color:#65704e;font-size:10px;font-weight:bold;letter-spacing:1px;text-transform:uppercase}.nesting-report__stats{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:12px 0}.nesting-report__stats span{border:1px solid #e4e6e1;border-radius:6px;padding:7px;font-size:10px}.nesting-report__stats b{display:block;margin-top:3px;font-size:12px}.nesting-sheet{margin:18px 0 24px;padding-top:8px;border-top:1px solid #ddd;page-break-inside:avoid}.nesting-sheet h3{margin:0 0 5px;font-size:13px}.nesting-sheet svg{display:block;width:100%;height:auto;max-height:490px;background:#f5f5f4}.nesting-cut-list{width:100%;border-collapse:collapse;margin-top:8px;font-size:9px}.nesting-cut-list th,.nesting-cut-list td{border:1px solid #dfe2dc;padding:5px;text-align:left}.nesting-cut-list th{background:#f1f3ed}.small{font-size:10px;color:#666;line-height:1.5}.nesting-report .small{margin-top:8px}ul{margin:5px 0}@media print{body{max-width:none;margin:0 auto;padding:0 8mm}.nesting-sheet{break-inside:avoid}.nesting-report__stats{grid-template-columns:repeat(4,1fr)}}@media(max-width:600px){.nesting-report__stats{grid-template-columns:repeat(2,1fr)}}</style>${printStyles}<style>
      body{max-width:1100px;margin:0 auto;padding:24px;color:#111827;background:#fff}
      .company-header{display:flex;justify-content:space-between;align-items:center;gap:28px;padding:0 0 18px;border-bottom:1px solid #1e293b}
      .company-identity{display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-width:0}
      .company-logo{display:block;max-width:150px;max-height:55px;width:auto;height:auto;object-fit:contain}
      .brand-mark{display:grid;place-items:center;width:68px;height:48px;border:1px solid #1e293b;border-radius:4px;color:#1e293b;font:700 23px/1 Georgia,serif;letter-spacing:2px}
      .brand-mark--fallback{display:none}
      .company-info h2{margin:0 0 4px;color:#111827;font-size:15px;font-weight:700}
      .company-info p{margin:2px 0;color:#6b7280;font-size:10px}
      .proposal-meta{text-align:right;flex:0 0 auto}
      .proposal-meta h1{margin:0 0 7px;color:#1e293b;font-size:22px;letter-spacing:2px}
      .proposal-meta strong,.proposal-meta span{display:block;color:#4b5563;font-size:11px}
      .proposal-meta strong{color:#111827;font-size:13px}
      .customer-card{margin:18px 0 22px;padding:15px 17px;border:0;border-radius:8px;background:#f8f9fa}
      .customer-card h2{margin:0 0 12px;color:#6b7280;font-size:9px;letter-spacing:1px}
      .customer-grid{grid-template-columns:repeat(5,minmax(0,1fr));gap:10px 16px}
      .customer-grid span{color:#111827;font-size:11px}
      .customer-grid b{color:#9ca3af;font-size:8px;letter-spacing:.7px}
      .customer-name{grid-column:span 1;font-size:13px!important;font-weight:700}
      .customer-address{grid-column:span 1}
      .items-table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 24px;font-size:10px}
      .items-table thead{display:table-header-group}
      .items-table th{padding:9px 8px;background:#1e293b;color:#fff;text-align:left;font-size:8px;letter-spacing:.7px}
      .items-table th:first-child{border-radius:6px 0 0 0}
      .items-table th:last-child{border-radius:0 6px 0 0}
      .items-table:not(.has-values) th:nth-child(1){width:38%}
      .items-table:not(.has-values) th:nth-child(2){width:62%}
      .items-table.has-values th:nth-child(1){width:35%}
      .items-table.has-values th:nth-child(2){width:50%}
      .items-table.has-values th:nth-child(3){width:15%}
      .environment-row th{padding:9px 8px 6px;background:#f3f4f6;color:#1e293b;text-align:left;font-size:9px;letter-spacing:.8px}
      .item-row td,.notes-row td{padding:9px 8px;border-bottom:1px solid #e5e7eb;vertical-align:top;overflow-wrap:anywhere}
      .item-row:nth-child(even) td{background:#fcfcfd}
      .item-row td>strong{display:block;color:#111827;font-size:10px}
      .item-row td>small{display:block;margin-top:3px;color:#6b7280;font-size:9px;line-height:1.4}
      .item-row .room-name{margin:0 0 4px;color:#9ca3af;font-size:8px;letter-spacing:.5px;text-transform:uppercase}
      .item-row .item-material{color:#4b5563;font-weight:600}
      .item-identity{display:flex;flex-direction:column;align-items:flex-start;gap:7px;min-width:0}
      .item-identity__text{min-width:0}
      .item-identity__text>strong{display:block;color:#111827;font-size:10px}
      .item-identity__text>small{display:block;margin-top:3px;color:#4b5563;font-size:9px;line-height:1.4}
      .catalog-thumbnail{display:block;width:96px;height:96px;max-width:100%;flex:0 0 auto;border:1px solid #e5e7eb;border-radius:6px;object-fit:cover}
      .catalog-references{margin:0 0 7px;padding:6px 8px;border:1px solid #e5e7eb;border-radius:5px;background:#fafbf9;break-inside:avoid;page-break-inside:avoid}
      .catalog-references>strong{display:block;margin-bottom:5px;color:#6b7280;font-size:8px;letter-spacing:.4px;text-transform:uppercase}
      .catalog-references__items{display:flex;flex-wrap:wrap;gap:6px}
      .catalog-reference{display:flex;flex-direction:column;align-items:flex-start;gap:5px;width:100px;max-width:100%;min-width:0;color:#374151;font-size:8px;line-height:1.3;break-inside:avoid;page-break-inside:avoid}
      .catalog-reference img{display:block;width:82px;height:82px;max-width:100%;flex:0 0 auto;border:1px solid #e5e7eb;border-radius:5px;object-fit:cover}
      .catalog-reference span{overflow-wrap:anywhere}
      .piece-reference-heading{display:flex;align-items:center;gap:9px;margin-bottom:6px}
      .piece-reference-heading .catalog-thumbnail{width:101px;height:101px;flex-basis:auto}
      .piece-reference-heading h3,.piece-reference-heading p{margin:2px 0}
      .item-row td>span{display:block;margin:0 0 4px;color:#4b5563;line-height:1.45}
      .component-details{margin:0 0 7px;padding:7px 9px;border-left:3px solid #78933b;border-radius:0 5px 5px 0;background:#f3f6eb;break-inside:avoid;page-break-inside:avoid}
      .component-details>strong{display:block;margin-bottom:4px;color:#52672a;font-size:8px;letter-spacing:.5px;text-transform:uppercase}
      .component-details>span{display:block;margin:2px 0;color:#374151;font-size:9px;line-height:1.45;overflow-wrap:anywhere}
      .item-row .item-value{text-align:right;color:#111827;font-size:11px;font-weight:700;white-space:nowrap}
      .amount-heading{text-align:right!important}
      .notes-row td{padding:6px 8px 9px;color:#6b7280;font-size:9px}
      .empty-state{text-align:center;color:#6b7280}
      .closing-grid{display:flex;flex-direction:column;gap:12px;margin:20px 0 12px}
      .payment-card,.commitment-card{padding:16px 18px;border-radius:8px;break-inside:avoid;page-break-inside:avoid}
      .payment-card{background:#1e293b;color:#fff}
      .commitment-card{background:#f8f9fa;border:1px solid #e5e7eb}
      .payment-card h2,.commitment-card h2{margin:0 0 9px;font-size:9px;letter-spacing:1px}
      .payment-card h2{color:#cbd5e1}
      .commitment-card h2{color:#1e293b}
      .price-breakdown{display:grid;grid-template-columns:1fr auto;gap:3px 14px;margin:0 0 12px;padding:0 0 10px;border-bottom:1px solid #475569;color:#cbd5e1;font-size:9px}
      .price-breakdown b{color:#fff;text-align:right}
      .payment-terms{margin:0;text-align:left}
      .payment-primary{display:block;margin:0;color:#fff;text-align:left;font-size:25px}
      .payment-cash{margin-top:4px;color:#cbd5e1;text-align:left}
      .payment-note{margin-top:7px;color:#cbd5e1;text-align:left}
      .payment-extra,.commitment-card p{margin:9px 0 0;color:#e2e8f0;font-size:9px;line-height:1.55}
      .payment-details{padding-top:8px;border-top:1px solid #475569}
      .commitment-card p{margin:0;color:#4b5563;font-size:9px}
      @page{size:A4 ${printMode === 'technical' ? 'landscape' : 'portrait'};margin:8mm}
      @media print{html,body{width:auto;max-width:none;margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}.company-header,.customer-card,.closing-grid{break-inside:avoid;page-break-inside:avoid}.items-table{width:100%;table-layout:fixed;break-inside:auto;page-break-inside:auto}.items-table tbody{break-inside:auto;page-break-inside:auto}.item-row,.notes-row{break-inside:avoid;page-break-inside:avoid}.closing-grid{margin-bottom:8px}}
      @media screen and (max-width:700px){body{padding:14px}.company-header{gap:12px}.proposal-meta h1{font-size:16px;letter-spacing:1px}.customer-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.customer-name,.customer-address{grid-column:span 1}.items-table{font-size:9px}.items-table th,.item-row td,.notes-row td{padding:6px 4px}}
      </style></head><body>${header}${itemContent}${nestingReport}${footer}</body></html>`
      printable.document.open()
      printable.onload = () => {
        const requiredContent = printMode === 'commercial'
          ? printable.document.querySelector('.company-header') && printable.document.querySelector('.items-table') && printable.document.querySelector('.closing-grid')
          : printable.document.querySelector('.technical-header')
        if (!requiredContent) {
          window.alert('O documento de impressão foi aberto, mas o conteúdo não foi montado. Tente novamente e, se persistir, verifique os dados do orçamento.')
          printable.close()
          return
        }
        try {
          printable.focus()
          printable.print()
        } catch (error) {
          if (!printable.closed) printable.close()
          console.error('Não foi possível iniciar a impressão do orçamento.', error)
          window.alert(`O documento foi montado, mas não foi possível iniciar a impressão. ${error instanceof Error ? error.message : String(error)}`)
        }
      }
      printable.document.write(documentMarkup)
      printable.document.close()
    } catch (error) {
      if (printable && !printable.closed) printable.close()
      console.error('Não foi possível gerar o PDF do orçamento.', error)
      window.alert(`Não foi possível gerar o PDF do orçamento. ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  return <section className="card overflow-hidden">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-5">
      <div>
        <div className="flex flex-wrap items-center gap-2"><h3 className="font-heading text-base font-extrabold text-ink">{quote.id}</h3><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${quote.status === 'Aprovado' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{quote.status}</span></div>
        <p className="mt-1 text-xs text-gray-500">{customer.name || 'Cliente'} · {environments.length || 1} ambiente(s)</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary !px-3 !py-2 text-xs" onClick={() => onDuplicate?.(quote)}><Copy size={14} /> Duplicar</button>
        <button type="button" className="btn-secondary !px-3 !py-2 text-xs !text-red-600 disabled:cursor-not-allowed disabled:opacity-40" disabled={orderIsLocked} title={orderIsLocked ? 'OS avançada: exclusão bloqueada para preservar produção e estoque.' : 'Excluir orçamento'} onClick={() => onDelete?.(quote)}><Trash2 size={14} /> Excluir</button>
        <button className="btn-secondary !px-3 !py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40" disabled={orderIsLocked} title={orderIsLocked ? 'OS avançada: edição bloqueada para preservar produção e estoque.' : 'Editar orçamento'} onClick={onEdit}><Pencil size={14} /> Editar</button>
        <button className="btn-secondary !px-3 !py-2 text-xs" onClick={sendWhatsApp}><MessageCircle size={14} /> WhatsApp</button>
        <button className="btn-secondary !px-3 !py-2 text-xs" onClick={printQuote}><FileDown size={14} /> PDF</button>
        {quote.status !== 'Aprovado' && <button className="btn-primary !px-3 !py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40" disabled={orderIsLocked} title={orderIsLocked ? 'OS avançada: aprovação bloqueada para preservar produção e estoque.' : 'Aprovar orçamento'} onClick={() => onApprove(quote)}><CheckCircle2 size={14} /> Aprovar orçamento</button>}
        {quote.status === 'Aprovado' && onCancel && <button className="btn-secondary !px-3 !py-2 text-xs !text-red-600 disabled:cursor-not-allowed disabled:opacity-40" disabled={orderIsLocked} title={orderIsLocked ? 'OS avançada: cancelamento bloqueado para preservar produção e estoque.' : 'Cancelar OS'} onClick={() => onCancel(quote)}><X size={14} /> Cancelar OS</button>}
      </div>
      {productionOrder && <div className="flex flex-wrap gap-x-6 gap-y-2 border-b border-gray-100 bg-blue-50/60 px-5 py-3 text-[11px] text-blue-900">
        <span>OS vinculada: <b>{productionOrder.id}</b> · etapa: <b>{productionOrder.stage}</b></span>
        <span>Orçamento de origem: <b>{productionOrder.quoteId || quote.id}</b></span>
        <span>Reservas: <b>{Object.values(productionOrder.slabReservations || {}).reduce((sum, quantity) => sum + Number(quantity || 0), 0)} chapa(s)</b> · <b>{Object.values(productionOrder.remnantReservations || {}).reduce((sum, quantity) => sum + Number(quantity || 0), 0)} retalho(s)</b></span>
      </div>}
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 px-5 py-3">
        <span className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Impressão:</span>
        <button type="button" onClick={() => setPrintMode('commercial')} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${printMode === 'commercial' ? 'bg-ink text-white' : 'bg-gray-100 text-gray-600'}`}>Comercial</button>
        <button type="button" onClick={() => setPrintMode('technical')} className={`rounded-lg px-3 py-1.5 text-xs font-bold ${printMode === 'technical' ? 'bg-ink text-white' : 'bg-gray-100 text-gray-600'}`}>Técnico / oficina</button>
        {printMode === 'commercial' && <label className="ml-auto flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" checked={showCommercialValues} onChange={(event) => setShowCommercialValues(event.target.checked)} /> Exibir valores por peça e ambiente</label>}
      </div>
    </div>
    {printMode === 'technical' && <div className="px-5 pb-5"><NestingViewer quote={normalizedQuote} materials={data.materials} inventory={nestingInventory} reservedSlabs={productionOrder && Object.keys(productionOrder.slabReservations || {}).length > 0 ? productionOrder.slabReservations : null} processedSlabUnits={productionOrder?.generatedSlabUnits || []} kerfMm={nestingKerfMm} onKerfMmChange={setNestingKerfMm} onRegisterRemnants={(plan) => onRegisterRemnants?.(quote, plan)} /></div>}
    <div className="grid gap-3 bg-gray-50/70 p-5 sm:grid-cols-2 lg:grid-cols-4">
      <SummaryValue label="Custo direto" value={currency(totals.directCost)} />
      <SummaryValue label="Piso operacional / empate (sem cartão)" value={currency(totals.totalCost)} danger={totals.isUnderCost} />
      <SummaryValue label="Preço mínimo saudável" value={totals.canReachMinimumMargin ? currency(totals.minHealthyPrice) : 'Não viável'} />
      <SummaryValue label="Lucro líquido real" value={currency(totals.netProfit)} danger={totals.netProfit < 0} />
      <SummaryValue label={`Margem real · ${number(totals.estimatedHours, 1)} h`} value={`${number(totals.realMarginPct, 1)}%`} danger={totals.isBelowMinimumMargin} />
      <SummaryValue label="Prazo sugerido" value={`${Math.max(1, Number(quote.deliveryDays) || 20)} dias`} />
      <SummaryValue label="Total da proposta" value={currency(totals.finalPrice)} strong />
    </div>
    {(totals.isUnderCost || totals.isBelowMinimumMargin) && <p role="alert" className={`mx-5 mb-5 rounded-xl border p-3 text-xs font-semibold ${totals.isUnderCost ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>{totals.isUnderCost ? `Preço abaixo do piso de empate incluindo a taxa do pagamento (${currency(totals.totalCostWithPaymentFees)}). Corrija antes de aprovar.` : `Margem abaixo do mínimo configurado de ${number(totals.minimumMarginPct, 1)}%. Lucro líquido: ${currency(totals.netProfit)}. Desconto saudável máximo: ${currency(totals.maxHealthyDiscountAmount)}.${effortNeedsAttention ? ' A obra tem instalação difícil, acabamentos ou recortes que exigem revisão antes da aprovação.' : ''}`}</p>}
  </section>
}

function SummaryValue({ label, value, danger = false, strong = false }) {
  return <div className={`rounded-xl p-3.5 ${danger ? 'bg-red-50 text-red-700' : strong ? 'bg-ink text-white' : 'bg-white text-gray-800'}`}>
    <p className={`text-[10px] ${strong ? 'text-gray-300' : 'text-gray-500'}`}>{label}</p>
    <p className="mt-1 text-sm font-extrabold">{value}</p>
  </div>
}

function PieceEditor({ piece, materials, services, inventory, reservedRemnantCounts, onClose, onSave }) {
  const [form, setForm] = useState(() => normalizePiece(piece, services))
  const material = materials.find((item) => item.id === form.materialId)
  const area = calculatePieceArea(form.length, form.width, form.quantity, material?.loss, form.backsplashHeight, Number(form.skirtHeightCm || 0) / 100, form)
  const cost = calculatePieceCost(form, { materials, services, inventory })
  const update = (key, value) => setForm((current) => ({
    ...current,
    [key]: value,
    ...(['materialId', 'length', 'width', 'quantity'].includes(key) ? { remnantId: '' } : {}),
  }))
  const addLine = (group, serviceId) => {
    const service = services.find((item) => item.id === serviceId)
    if (!service) return
    const category = group === 'finishes' ? 'finish' : group === 'cutouts' ? 'cutout' : group === 'installations' ? 'installation' : 'supply'
    setForm((current) => ({ ...current, [group]: [...(current[group] || []), serviceLine(service, category)] }))
  }
  const updateLine = (group, id, key, value) => setForm((current) => ({
    ...current,
    [group]: current[group].map((line) => line.id === id ? { ...line, [key]: key === 'quantity' || key === 'unitCost' ? Math.max(0, Number(value) || 0) : value } : line),
  }))
  const removeLine = (group, id) => setForm((current) => ({ ...current, [group]: current[group].filter((line) => line.id !== id) }))
  const toggleCutout = (label, pattern, checked) => {
    if (checked) {
      const service = services.find((item) => pattern.test(item.name || ''))
      const category = /mão francesa|ferro/i.test(label) ? 'supply' : 'cutout'
      const line = service
        ? serviceLine(service, category)
        : { id: makeId('line'), name: label, unit: 'un', quantity: 1, unitCost: 0, category }
      setForm((current) => ({ ...current, cutouts: [...current.cutouts, line] }))
    } else {
      setForm((current) => ({ ...current, cutouts: current.cutouts.filter((line) => line.name !== label && !pattern.test(line.name || '')) }))
    }
  }
  const updateEdge = (edgeName, serviceId) => {
    const service = services.find((item) => String(item.id) === String(serviceId))
    const defaultLength = /frente|fundo/i.test(edgeName) ? Number(form.length) : Number(form.width)
    setForm((current) => ({
      ...current,
      edgeFinishes: {
        ...current.edgeFinishes,
        [edgeName]: service ? { serviceId: service.id, name: service.name, unit: service.unit || 'ml', quantity: defaultLength, unitCost: Number(service.cost) || 0 } : null,
      },
    }))
  }
  const updateCarvedSink = (key, value) => setForm((current) => ({
    ...current,
    carvedSink: { ...current.carvedSink, [key]: Number(value) || 0 },
  }))
  const updateComponent = (group, side, key, value) => setForm((current) => ({
    ...current,
    [group]: {
      ...current[group],
      [side]: { ...current[group][side], [key]: value },
    },
  }))
  const componentLength = (dimension) => Number(form[dimension]) || 0
  const finishServices = services.filter((service) => serviceGroup(service) === 'finishes')
  const compatibleRemnants = inventory.filter((item) => {
    if (item.type !== 'Retalho' || String(item.materialId) !== String(form.materialId) || Number(item.quantity) < Number(form.quantity || 1) + (reservedRemnantCounts[item.id] || 0)) return false
    const fitsOriginal = form.length <= item.length && form.width <= item.width
    const fitsRotated = !material?.bookmatch && form.width <= item.length && form.length <= item.width
    return fitsOriginal || fitsRotated
  }).sort((left, right) => left.length * left.width - right.length * right.width)
  const recommendedRemnantId = compatibleRemnants[0]?.id
  const availableSlabs = inventory.filter((item) => item.type === 'Chapa' && String(item.materialId) === String(form.materialId))
    .reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  const lineGroups = [
    { key: 'finishes', title: 'Acabamentos e serviços', services: services.filter((service) => serviceGroup(service) === 'finishes' && !service.name?.toLocaleLowerCase('pt-BR').includes('corte reto')) },
    { key: 'cutouts', title: 'Recortes e furos', services: services.filter((service) => serviceGroup(service) === 'cutouts') },
    { key: 'supplies', title: 'Insumos por peça', services: services.filter((service) => serviceGroup(service) === 'supplies') },
    { key: 'installations', title: 'Instalação', services: services.filter((service) => serviceGroup(service) === 'installation') },
  ]

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <form onSubmit={(event) => { event.preventDefault(); onSave(form) }} className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl md:p-7">
      <div className="mb-6 flex items-start justify-between gap-3">
        <div><p className="text-[10px] font-bold uppercase tracking-widest text-[#839750]">Detalhes do item</p><h2 className="mt-1 font-heading text-xl font-extrabold text-ink">{form.name || 'Nova peça'}</h2><p className="mt-1 text-xs text-gray-500">Medidas, material, acabamentos e insumos são editáveis.</p></div>
        <button type="button" aria-label="Fechar editor" onClick={onClose} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X size={19} /></button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <label className="sm:col-span-2"><span className="label">Descrição</span><input className="field" placeholder="Ex.: Bancada da pia" value={form.name} onChange={(event) => update('name', event.target.value)} /></label>
        <label className="sm:col-span-2"><span className="label">Tipologia da peça</span><select className="field" value={form.pieceType} onChange={(event) => update('pieceType', event.target.value)}>{pieceTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
        <label className="sm:col-span-2 lg:col-span-2"><span className="label">Material *</span><select className="field" required value={form.materialId} onChange={(event) => update('materialId', event.target.value)}><option value="">Selecione material</option>{materials.map((item) => <option key={item.id} value={item.id}>{item.name} · {currency(item.costPerM2)}/m²</option>)}</select></label>
        <label><span className="label">Comprimento (m) *</span><input className="field" type="number" min=".01" step=".01" required value={form.length || ''} onChange={(event) => update('length', Number(event.target.value))} /></label>
        <label><span className="label">Largura (m) *</span><input className="field" type="number" min=".01" step=".01" required value={form.width || ''} onChange={(event) => update('width', Number(event.target.value))} /></label>
        <label><span className="label">Quantidade *</span><input className="field" type="number" min="1" max={MAX_NESTING_PART_QUANTITY} step="1" required value={form.quantity} onChange={(event) => update('quantity', Number(event.target.value))} /><span className="mt-1 block text-[10px] text-gray-400">Máximo de {MAX_NESTING_PART_QUANTITY} unidades por item</span></label>
        <label><span className="label">Tipo de cuba</span><select className="field" value={form.sinkType || ''} onChange={(event) => update('sinkType', event.target.value)}><option value="">Sem cuba</option>{sinkTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label>
        {form.sinkType === 'Cuba Esculpida' && <div className="grid gap-3 rounded-xl border border-amber-200 bg-amber-50/40 p-3 sm:col-span-2 lg:col-span-6 sm:grid-cols-3">
          <label><span className="label">Rampa (comprimento cm)</span><input className="field" type="number" min="0" step=".5" value={form.carvedSink.rampLengthCm} onChange={(event) => updateCarvedSink('rampLengthCm', event.target.value)} /></label>
          <label><span className="label">Rampa (largura cm)</span><input className="field" type="number" min="0" step=".5" value={form.carvedSink.rampWidthCm} onChange={(event) => updateCarvedSink('rampWidthCm', event.target.value)} /></label>
          <label><span className="label">Fundo (comprimento cm)</span><input className="field" type="number" min="0" step=".5" value={form.carvedSink.bottomLengthCm} onChange={(event) => updateCarvedSink('bottomLengthCm', event.target.value)} /></label>
          <label><span className="label">Fundo (largura cm)</span><input className="field" type="number" min="0" step=".5" value={form.carvedSink.bottomWidthCm} onChange={(event) => updateCarvedSink('bottomWidthCm', event.target.value)} /></label>
          <label><span className="label">Abas laterais (cm)</span><input className="field" type="number" min="0" step=".5" value={form.carvedSink.sideLipCm} onChange={(event) => updateCarvedSink('sideLipCm', event.target.value)} /></label>
          <p className="self-end text-[11px] text-amber-800 sm:col-span-3">Mão de obra e colagem especial são adicionadas automaticamente quando configuradas no catálogo.</p>
        </div>}
        {Object.entries(componentSides).map(([group, components]) => {
          const isSkirt = group === 'skirts'
          return <section key={group} className="rounded-xl border border-gray-100 p-3 sm:col-span-2 lg:col-span-6">
            <h3 className="mb-2 text-xs font-extrabold text-gray-700">{isSkirt ? 'Saias / testeiras' : 'Espelhos / frontões'}</h3>
            <div className="flex flex-wrap gap-2">
              {components.map(({ key, label }) => {
                const component = form[group][key]
                return <button key={key} type="button" aria-pressed={Boolean(component.enabled)} onClick={() => updateComponent(group, key, 'enabled', !component.enabled)} className={`rounded-lg border px-3 py-2 text-xs font-bold ${component.enabled ? 'border-[#829a4a] bg-[#f3f6eb] text-[#52672a]' : 'border-gray-200 bg-white text-gray-600'}`}>
                  {component.enabled ? '−' : '+'} {label}
                </button>
              })}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {components.filter(({ key }) => form[group][key].enabled).map(({ key, label, dimension }) => {
                const component = form[group][key]
                const selectedFinish = finishServices.find((service) => String(service.id) === String(component.finishServiceId))
                return <div key={key} className="rounded-lg bg-gray-50 p-3">
                  <p className="mb-2 text-[11px] font-bold text-gray-700">{label} · {number(componentLength(dimension), 2)} ml</p>
                  <label><span className="label">Altura (cm)</span><input className="field" type="number" min="0" step=".5" value={component.heightCm || ''} onChange={(event) => updateComponent(group, key, 'heightCm', Number(event.target.value) || 0)} /></label>
                  <label className="mt-2 block"><span className="label">Acabamento da borda</span><select className="field" value={component.finishServiceId || ''} onChange={(event) => {
                    const service = finishServices.find((item) => String(item.id) === event.target.value)
                    updateComponent(group, key, 'finishServiceId', service?.id || '')
                    updateComponent(group, key, 'finishName', service?.name || '')
                    updateComponent(group, key, 'finishUnitCost', Number(service?.cost) || 0)
                  }}><option value="">Sem acabamento adicional</option>{finishServices.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
                  {selectedFinish && <p className="mt-1 text-[10px] text-gray-500">Serviço calculado por {number(componentLength(dimension), 2)} ml.</p>}
                </div>
              })}
            </div>
          </section>
        })}
        <label className="sm:col-span-2"><span className="label">Origem do material</span><select className="field" value={form.remnantId || ''} onChange={(event) => update('remnantId', event.target.value)}><option value="">Chapa inteira · {number(material?.slabLength)} × {number(material?.slabWidth)} m ({availableSlabs} disponível(is))</option>{compatibleRemnants.map((item) => <option key={item.id} value={item.id}>{String(item.id) === String(recommendedRemnantId) ? 'Sugestão · ' : ''}{number(item.length)} × {number(item.width)} m · {item.location || `Retalho ${item.id}`}</option>)}</select><p className="mt-1 text-[10px] text-gray-500">{recommendedRemnantId ? 'Retalho compatível de menor área sugerido para reduzir o consumo de chapa.' : 'Nenhum retalho disponível com medidas compatíveis; será usada chapa inteira.'}</p></label>
        <div className="rounded-xl bg-[#f6f8f1] p-3 sm:col-span-2"><p className="text-[10px] text-gray-500">Área útil / faturada</p><p className="mt-1 text-sm font-extrabold text-ink">{number(area.areaUtil)} / {number(area.areaFaturada)} m²</p><p className="mt-1 text-[10px] text-gray-400">Perda aplicada: {form.remnantId ? 'não aplicada ao retalho' : `${number(material?.loss)}%`}</p></div>
      </div>
      <section className="mt-5 rounded-xl border border-gray-100 p-4">
        <h3 className="mb-3 text-xs font-extrabold text-gray-700">Acabamentos por aresta</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{edgeNames.map((edge) => <label key={edge}><span className="label">{edge}</span><select className="field" value={form.edgeFinishes[edge]?.serviceId || ''} onChange={(event) => updateEdge(edge, event.target.value)}><option value="">Sem acabamento</option>{services.filter((service) => serviceGroup(service) === 'finishes').map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select>{form.edgeFinishes[edge]?.serviceId && <input className="field mt-2" aria-label={`Comprimento ${edge}`} type="number" min="0" step=".01" value={form.edgeFinishes[edge].quantity} onChange={(event) => setForm((current) => ({ ...current, edgeFinishes: { ...current.edgeFinishes, [edge]: { ...current.edgeFinishes[edge], quantity: Number(event.target.value) || 0 } } }))} />}</label>)}</div>
      </section>
      <section className="mt-5 rounded-xl border border-gray-100 p-4">
        <h3 className="mb-3 text-xs font-extrabold text-gray-700">Recortes e furos</h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{cutoutOptions.map(([label, pattern]) => <label key={label} className="flex items-start gap-2 text-xs text-gray-600"><input type="checkbox" checked={form.cutouts.some((line) => line.name === label || pattern.test(line.name || ''))} onChange={(event) => toggleCutout(label, pattern, event.target.checked)} />{label}</label>)}</div>
      </section>
      <label className="mt-5 block"><span className="label">Observações técnicas para serra-ponte e instalação</span><textarea className="field min-h-24 resize-y" value={form.technicalNotes} onChange={(event) => update('technicalNotes', event.target.value)} placeholder="Sentido do veio, folgas, sequência de corte, condições de acesso..." /></label>
      <div className="mt-6 space-y-4">
        {lineGroups.map(({ key, title, services: options }) => <section key={key} className="rounded-xl border border-gray-100 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-xs font-extrabold text-gray-700">{title}</h3><div className="flex flex-wrap gap-2"><select className="field !w-auto !py-2 text-xs" value="" onChange={(event) => { addLine(key, event.target.value); event.target.value = '' }}><option value="">+ Do catálogo</option>{options.map((service) => <option key={service.id} value={service.id}>{service.name} ({service.unit})</option>)}</select><button type="button" className="btn-secondary !px-3 !py-2 text-[11px]" onClick={() => setForm((current) => ({ ...current, [key]: [...(current[key] || []), customLine(key)] }))}><Plus size={13} /> Manual</button></div></div>
          <div className="space-y-2">
            {(form[key] || []).map((line) => <div key={line.id} className="grid grid-cols-[minmax(0,1fr)_90px_120px_36px] items-center gap-2">
              <div className="min-w-0"><input aria-label="Descrição do item" className="w-full border-0 bg-transparent text-xs font-semibold text-gray-700 outline-none" value={line.name} onChange={(event) => updateLine(key, line.id, 'name', event.target.value)} /><input aria-label="Unidade do item" className="w-16 border-0 bg-transparent text-[10px] text-gray-400 outline-none" value={line.unit || 'un'} onChange={(event) => updateLine(key, line.id, 'unit', event.target.value)} /></div>
              <input aria-label={`Quantidade ${line.name}`} className="field !py-2 text-right text-xs" type="number" min="0" step=".01" value={line.quantity} onChange={(event) => updateLine(key, line.id, 'quantity', event.target.value)} />
              <input aria-label={`Custo unitário ${line.name}`} className="field !py-2 text-right text-xs" type="number" min="0" step=".01" value={line.unitCost} onChange={(event) => updateLine(key, line.id, 'unitCost', event.target.value)} />
              <button type="button" aria-label={`Excluir ${line.name}`} onClick={() => removeLine(key, line.id)} className="grid h-9 w-9 place-items-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
            </div>)}
            {!form[key]?.length && <p className="py-2 text-[11px] text-gray-400">Nenhum item adicionado.</p>}
          </div>
          {!!form[key]?.length && <p className="mt-2 text-right text-[10px] text-gray-400">Custo unitário editável · quantidades multiplicadas pela quantidade de peças</p>}
        </section>)}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 px-4 py-3"><p className="text-xs text-gray-500">Custo direto estimado desta peça</p><p className="font-heading text-lg font-extrabold text-ink">{currency(cost.directCost)}</p></div>
      <div className="mt-5 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={onClose}>Cancelar</button><button type="submit" className="btn-primary"><Save size={15} /> Salvar peça</button></div>
    </form>
  </div>
}

function FinancialPanel({ quote, setQuote, totals, onSave, isEditing }) {
  const update = (key, value) => setQuote((current) => ({ ...current, [key]: value }))
  const cardSimulation = getCardSimulation(totals.finalPrice, quote.cardFeePct, quote.installments)
  const effortNeedsAttention = totals.difficultyRate > 0
    || totals.pieceCosts.some((piece) => piece.cutoutCost > 0 || piece.finishingCost > 0)
  return <section className="card overflow-hidden">
    <div className="p-5 md:p-6">
      <div className="mb-5 flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#eef4df] text-[#799a36]"><CreditCard size={19} /></div><div><h2 className="font-heading text-base font-extrabold text-ink">Fechamento financeiro · DRE ao vivo</h2><p className="mt-1 text-xs text-gray-500">Custos e condições de negociação recalculados a cada alteração.</p></div></div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryValue label="Custo direto" value={currency(totals.directCost)} />
        <SummaryValue label={`Piso operacional sem cartão · ${number(totals.estimatedHours, 1)} h`} value={currency(totals.totalCost)} danger={totals.isUnderCost} />
        <SummaryValue label="Preço mínimo saudável" value={totals.canReachMinimumMargin ? currency(totals.minHealthyPrice) : 'Não viável com as taxas'} />
        <SummaryValue label="Desconto saudável máximo" value={`${currency(totals.maxHealthyDiscountAmount)} · ${number(totals.maxHealthyDiscountPct, 1)}%`} />
        <SummaryValue label="Lucro líquido real" value={currency(totals.netProfit)} danger={totals.netProfit < 0} />
        <SummaryValue label="Taxa de cartão" value={currency(totals.cardFeeAmount)} />
        <SummaryValue label="Horas estimadas" value={`${number(totals.estimatedHours, 1)} h`} />
        <SummaryValue label="Prazo sugerido" value={`${Math.max(1, Number(quote.deliveryDays) || 20)} dias`} />
      </div>
      <div className="mt-4">
        <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wide text-gray-600">Desconto do pedido e preço negociado</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label><span className="label">Margem desejada (%)</span><input className="field" type="number" min="0" max="99" step=".5" value={quote.targetMarginPct} onChange={(event) => update('targetMarginPct', Number(event.target.value))} /></label>
        <label><span className="label">Comissão parceiro/arquiteto (%)</span><input className="field" type="number" min="0" max="99" step=".1" value={quote.partnerCommissionPct || 0} onChange={(event) => update('partnerCommissionPct', Number(event.target.value))} /></label>
        <label><span className="label">Tipo de taxa global</span><select className="field" value={quote.additionalFeeType || 'fixed'} onChange={(event) => update('additionalFeeType', event.target.value)}><option value="fixed">Valor fixo (R$)</option><option value="percent">Percentual (%)</option></select></label>
        <label><span className="label">{quote.additionalFeeType === 'percent' ? 'Taxa global (%)' : 'Taxa global (R$)'}</span><input className="field" type="number" min="0" step=".01" value={quote.additionalFeeValue || 0} onChange={(event) => update('additionalFeeValue', Number(event.target.value))} /></label>
        <label><span className="label">Tipo de desconto</span><select className="field" value={quote.discountType} onChange={(event) => update('discountType', event.target.value)}><option value="percent">Percentual (%)</option><option value="fixed">Valor fixo (R$)</option></select></label>
        <label><span className="label">{quote.discountType === 'fixed' ? 'Desconto do pedido (R$)' : 'Desconto do pedido (%)'}</span><input className="field" type="number" min="0" max={quote.discountType === 'percent' ? 100 : undefined} step=".01" value={quote.discountValue} onChange={(event) => update('discountValue', Number(event.target.value))} /></label>
        </div>
        <details className="mt-3 rounded-xl border border-gray-200 p-3">
          <summary className="cursor-pointer text-xs font-bold text-gray-600">Preço manual avançado</summary>
          <label className="mt-3 block"><span className="label">Preço final negociado (R$)</span><input className="field !font-extrabold" type="number" min="0" step=".01" placeholder={currency(totals.calculatedFinalPrice)} value={quote.manualPriceOverride ?? ''} onChange={(event) => update('manualPriceOverride', event.target.value === '' ? null : Math.max(0, Number(event.target.value) || 0))} /><span className="mt-1 block text-[10px] text-gray-500">Opcional. Informe o total final arredondado; deixe vazio para usar o cálculo automático.</span></label>
        </details>
      </div>
      <div className="mt-4 grid gap-3 rounded-xl bg-gray-50 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2 lg:col-span-1"><p className="text-[10px] text-gray-500">Preço sugerido DRE</p><p className="mt-1 font-heading text-lg font-extrabold text-ink">{totals.canReachTargetMargin ? currency(totals.suggestedPrice) : 'Rever comissão e taxa'}</p></div>
        <div><p className="text-[10px] text-gray-500">Desconto aplicado</p><p className="mt-1 text-sm font-bold text-gray-800">{currency(totals.discountAmount)}</p></div>
        <div><p className="text-[10px] text-gray-500">Ajuste manual</p><p className="mt-1 text-sm font-bold text-gray-800">{totals.hasManualPriceOverride ? `${totals.manualPriceAdjustment < 0 ? '−' : '+'} ${currency(Math.abs(totals.manualPriceAdjustment))}` : 'Não aplicado'}</p></div>
        <div><p className="text-[10px] text-gray-500">Comissão estimada</p><p className="mt-1 text-sm font-bold text-gray-800">{currency(totals.partnerCommission)}</p></div>
        <div><p className="text-[10px] text-gray-500">Margem real após desconto</p><p className={`mt-1 text-sm font-extrabold ${totals.isUnderCost ? 'text-red-700' : 'text-emerald-700'}`}>{number(totals.actualMarginPct, 1)}%</p></div>
        <div><p className="text-[10px] text-gray-500">Custo fixo / hora</p><p className="mt-1 text-sm font-bold text-gray-800">{currency(totals.hourlyFixedRate)}</p></div>
      </div>
      {totals.hasManualPriceOverride && <p className="mt-2 text-[10px] text-gray-500">A margem, comissão, total da OS, parcelas, WhatsApp e PDF são recalculados com o preço final negociado.</p>}
      <div className="mt-4 rounded-xl border border-gray-200 p-4">
        <div className="mb-3 flex items-center gap-2"><CreditCard size={15} className="text-gray-500" /><h3 className="text-xs font-extrabold text-gray-700">Simulador de cartão</h3></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="label">Parcelas</span><select className="field" value={quote.installments} onChange={(event) => update('installments', Number(event.target.value))}>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}x</option>)}</select></label>
          <label><span className="label">Taxa da maquininha (%)</span><input className="field" type="number" min="0" max="100" step=".01" value={quote.cardFeePct} onChange={(event) => update('cardFeePct', Number(event.target.value))} /><span className="mt-1 block text-[10px] text-gray-500">Aplicada ao cálculo quando parcelado; 1x é considerado à vista.</span></label>
          <div className="rounded-xl bg-[#f6f8f1] px-3.5 py-2.5 sm:col-span-1">
            {cardSimulation.paymentCount === 1
              ? <><p className="text-[10px] font-semibold text-gray-500">Pagamento à vista</p><p className="mt-1 text-lg font-extrabold text-ink">{currency(totals.finalPrice)}</p></>
              : cardSimulation.canCalculate
                ? <><p className="text-[10px] font-semibold text-gray-500">Valor por parcela</p><p className="mt-1 text-lg font-extrabold text-ink">Em até {cardSimulation.paymentCount}x de {currency(cardSimulation.installmentAmount)}</p><p className="mt-1 text-[10px] text-gray-500">ou {currency(totals.finalPrice)} à vista</p></>
                : <><p className="text-[10px] font-semibold text-gray-500">Pagamento parcelado</p><p className="mt-1 text-sm font-extrabold text-ink">Consulte as condições da operadora</p><p className="mt-1 text-[10px] text-gray-500">{currency(totals.finalPrice)} à vista</p></>}
          </div>
        </div>
      </div>
      {totals.isUnderCost && <div role="alert" className="mt-4 flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"><CircleAlert size={20} className="mt-0.5 shrink-0" /><div><p className="text-sm font-extrabold">Atenção: orçamento abaixo do piso de empate</p><p className="mt-1 text-xs">O preço final ({currency(totals.finalPrice)}) não cobre custo operacional, comissão e taxa do cartão ({currency(totals.totalCostWithPaymentFees)} considerando o meio de pagamento). Não aprove sem corrigir preço ou condições.</p></div></div>}
      {!totals.isUnderCost && totals.isBelowMinimumMargin && <div role="alert" className="mt-4 flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900"><CircleAlert size={20} className="mt-0.5 shrink-0" /><div><p className="text-sm font-extrabold">Margem abaixo da segurança configurada ({number(totals.minimumMarginPct, 1)}%)</p><p className="mt-1 text-xs">Lucro líquido real: {currency(totals.netProfit)} · margem: {number(totals.actualMarginPct, 1)}%.{effortNeedsAttention ? ' Esta obra tem instalação difícil, acabamentos ou recortes que exigem atenção extra antes da aprovação.' : ''} Desconto saudável máximo estimado: {currency(totals.maxHealthyDiscountAmount)} ({number(totals.maxHealthyDiscountPct, 1)}%).</p></div></div>}
      {!totals.canReachMinimumMargin && <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-800">Com a comissão e a taxa de cartão atuais, não é possível atingir a margem mínima configurada. Revise as condições de pagamento.</p>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-gray-50/70 px-5 py-4 md:px-6"><p className="text-[10px] text-gray-500">Valide medidas e custos antes de enviar ao cliente.</p><div className="flex gap-2"><button type="button" className="btn-primary" onClick={onSave}><CheckCircle2 size={16} /> {isEditing ? 'Salvar alterações' : 'Salvar orçamento'} <ArrowRight size={15} /></button></div></div>
  </section>
}

export default function QuoteBuilder({ data: sourceData = {}, quotes: sourceQuotes = [], creating, setCreating, onSave, onApprove, onCancel, onDuplicate, onDelete, onRegisterRemnants }) {
  const data = {
    settings: sourceData.settings || {},
    materials: Array.isArray(sourceData.materials) ? sourceData.materials : [],
    services: Array.isArray(sourceData.services) ? sourceData.services : [],
    inventory: Array.isArray(sourceData.inventory) ? sourceData.inventory : [],
    orders: Array.isArray(sourceData.orders) ? sourceData.orders : [],
  }
  const quotes = Array.isArray(sourceQuotes) ? sourceQuotes.filter((quote) => quote && typeof quote === 'object') : []
  const [draft, setDraft] = useState(() => freshQuote(data.settings))
  const [activeEnvironmentId, setActiveEnvironmentId] = useState(draft.environments[0].id)
  const [editingPieceId, setEditingPieceId] = useState(null)
  const [newEditingPieceId, setNewEditingPieceId] = useState(null)
  const [selectedQuote, setSelectedQuote] = useState(null)
  const [error, setError] = useState('')
  const settings = useMemo(() => ({ ...data.settings, materials: data.materials, services: data.services, inventory: data.inventory }), [data.settings, data.materials, data.services, data.inventory])
  const totals = useMemo(() => calculateQuoteTotals(draft, settings), [draft, settings])
  const activeEnvironment = draft.environments.find((environment) => environment.id === activeEnvironmentId) || draft.environments[0]
  const activePiece = activeEnvironment?.pieces.find((piece) => piece.id === editingPieceId)
  const allPieces = flattenEnvironments(draft.environments)
  const reservedRemnantCounts = allPieces.reduce((counts, piece) => {
    if (piece.id !== editingPieceId && piece.remnantId) counts[piece.remnantId] = (counts[piece.remnantId] || 0) + Number(piece.quantity || 1)
    return counts
  }, {})
  const selectedOrder = data.orders.find((order) => order.quoteId === selectedQuote?.id)
  const ownReservations = selectedOrder
    ? selectedOrder.remnantReservations || getQuoteRemnantReservations(selectedQuote)
    : {}
  const ownSlabReservations = selectedOrder?.slabReservations || {}
  const editorInventory = data.inventory.map((item) => {
    if (item.type === 'Retalho') return { ...item, quantity: Number(item.quantity || 0) + Number(ownReservations[String(item.id)] || 0) }
    if (item.type === 'Chapa') return { ...item, quantity: Number(item.quantity || 0) + Number(ownSlabReservations[String(item.id)] || 0) }
    return item
  })

  const updateDraft = (key, value) => setDraft((current) => ({ ...current, [key]: value }))
  const updateCustomer = (key, value) => setDraft((current) => ({ ...current, customer: { ...current.customer, [key]: value } }))
  const updateEnvironment = (environmentId, key, value) => setDraft((current) => ({
    ...current,
    environments: current.environments.map((environment) => environment.id === environmentId ? { ...environment, [key]: value } : environment),
  }))
  const startNewQuote = () => {
    const next = freshQuote(data.settings)
    setDraft(next)
    setActiveEnvironmentId(next.environments[0].id)
    setSelectedQuote(null)
    setEditingPieceId(null)
    setNewEditingPieceId(null)
    setError('')
    setCreating(true)
  }
  const startEditQuote = (quote) => {
    const next = normalizeQuote(quote, data.services)
    next.freightCostPerKm = quote.freightCostPerKm ?? data.settings.freightCostPerKm ?? 0
    setDraft(next)
    setActiveEnvironmentId(next.environments[0]?.id)
    setSelectedQuote(quote)
    setEditingPieceId(null)
    setNewEditingPieceId(null)
    setError('')
    setCreating(true)
  }
  const addEnvironment = () => {
    const name = window.prompt('Nome do novo ambiente:')
    if (!name?.trim()) return
    const environment = { id: makeId('room'), name: name.trim(), pieces: [] }
    setDraft((current) => ({ ...current, environments: [...current.environments, environment] }))
    setActiveEnvironmentId(environment.id)
  }
  const renameEnvironment = (environment) => {
    const name = window.prompt('Renomear ambiente:', environment.name)
    if (!name?.trim()) return
    setDraft((current) => ({ ...current, environments: current.environments.map((item) => item.id === environment.id ? { ...item, name: name.trim() } : item) }))
  }
  const duplicateEnvironment = (environment) => {
    const duplicate = {
      ...environment,
      id: makeId('room'),
      name: `${environment.name} (cópia)`,
      pieces: environment.pieces.map((piece) => ({
        ...piece,
        id: makeId('piece'),
        finishes: (piece.finishes || []).map((line) => ({ ...line, id: makeId('line') })),
        cutouts: (piece.cutouts || []).map((line) => ({ ...line, id: makeId('line') })),
        supplies: (piece.supplies || []).map((line) => ({ ...line, id: makeId('line') })),
        installations: (piece.installations || []).map((line) => ({ ...line, id: makeId('line') })),
      })),
    }
    setDraft((current) => ({ ...current, environments: [...current.environments, duplicate] }))
    setActiveEnvironmentId(duplicate.id)
  }
  const deleteEnvironment = (environment) => {
    if (draft.environments.length < 2) {
      setError('O orçamento precisa ter pelo menos um ambiente.')
      return
    }
    if (!window.confirm(`Excluir o ambiente "${environment.name}" e todas as peças dele?`)) return
    const remaining = draft.environments.filter((item) => item.id !== environment.id)
    setDraft((current) => ({ ...current, environments: remaining }))
    if (activeEnvironmentId === environment.id) setActiveEnvironmentId(remaining[0].id)
  }
  const addPiece = () => {
    const piece = freshPiece(data.services)
    setDraft((current) => ({
      ...current,
      environments: current.environments.map((environment) => environment.id === activeEnvironmentId ? { ...environment, pieces: [...environment.pieces, piece] } : environment),
    }))
    setEditingPieceId(piece.id)
    setNewEditingPieceId(piece.id)
  }
  const addPresetPiece = (kind) => {
    const kitchen = kind === 'kitchen'
    const piece = {
      ...freshPiece(data.services),
      name: kitchen ? 'Bancada de cozinha' : 'Lavatório de banheiro',
      pieceType: kitchen ? 'Bancada Reta' : 'Bancada Reta',
      materialId: data.materials[0]?.id || '',
      length: kitchen ? 2.4 : 0.9,
      width: kitchen ? 0.62 : 0.5,
      quantity: 1,
      sinkType: kitchen ? 'Embutir' : 'Sobrepor',
      technicalNotes: kitchen
        ? 'Confirmar modelo e posição da cuba/cooktop na medição; conferir reforço e acesso para descarga.'
        : 'Confirmar eixo da válvula, modelo da cuba, fixação e acesso para instalação.',
      ...(kitchen ? {
        skirts: { ...freshPiece().skirts, front: { enabled: true, heightCm: 6, finishServiceId: '', finishName: '', finishUnitCost: 0 } },
        mirrors: { ...freshPiece().mirrors, back: { enabled: true, heightCm: 10, finishServiceId: '', finishName: '', finishUnitCost: 0 } },
      } : {}),
    }
    const getService = (pattern) => data.services.find((service) => pattern.test(`${service.name || ''} ${service.category || ''}`.toLocaleLowerCase('pt-BR')))
    const finish = getService(/polimento.*borda|acabamento.*borda/)
    if (finish) piece.finishes = [{ ...serviceLine(finish, 'finish'), quantity: kitchen ? 3.64 : 1.9 }]
    const faucet = getService(/furo.*torneira/)
    const cooktop = kitchen ? getService(/recorte.*cooktop/) : null
    const basinCutout = getService(/recorte.*cuba|cuba.*recorte|furo.*válvula|furo.*valvula/)
    piece.cutouts = [
      basinCutout ? { ...serviceLine(basinCutout, 'cutout'), quantity: 1 } : {
        ...customLine('cutouts'),
        name: kitchen ? 'Recorte para cuba (confirmar modelo)' : 'Furo para válvula da cuba',
        quantity: 1,
      },
      faucet && { ...serviceLine(faucet, 'cutout'), quantity: 1 },
      cooktop && { ...serviceLine(cooktop, 'cutout'), quantity: 1 },
    ].filter(Boolean)
    const installation = getService(/instalação/)
    if (installation) piece.installations = [{ ...serviceLine(installation, 'installation'), quantity: piece.length * piece.width }]
    if (kitchen) {
      const reinforcement = getService(/reforço.*ferro|barra.*ferro/)
      if (reinforcement) piece.supplies = [...piece.supplies, { ...serviceLine(reinforcement, 'supply'), quantity: piece.length }]
    }
    const targetEnvironmentName = kitchen ? 'Cozinha' : 'Banheiro / Lavatório'
    setDraft((current) => ({
      ...current,
      environments: current.environments.map((environment) => environment.id === activeEnvironmentId
        ? {
          ...environment,
          name: environment.pieces.length === 0 ? targetEnvironmentName : environment.name,
          pieces: [...environment.pieces, piece],
        }
        : environment),
    }))
    setEditingPieceId(piece.id)
    setNewEditingPieceId(piece.id)
    setError('')
  }
  const savePiece = (piece) => {
    setDraft((current) => ({
      ...current,
      environments: current.environments.map((environment) => environment.id === activeEnvironmentId
        ? { ...environment, pieces: environment.pieces.map((item) => item.id === piece.id ? piece : item) }
        : environment),
    }))
    setEditingPieceId(null)
    setNewEditingPieceId(null)
  }
  const duplicatePiece = (piece) => {
    const copy = {
      ...piece,
      id: makeId('piece'),
      name: piece.name ? `${piece.name} (cópia)` : '',
      finishes: (piece.finishes || []).map((line) => ({ ...line, id: makeId('line') })),
      cutouts: (piece.cutouts || []).map((line) => ({ ...line, id: makeId('line') })),
      supplies: (piece.supplies || []).map((line) => ({ ...line, id: makeId('line') })),
      installations: (piece.installations || []).map((line) => ({ ...line, id: makeId('line') })),
    }
    setDraft((current) => ({
      ...current,
      environments: current.environments.map((environment) => environment.id === activeEnvironmentId ? { ...environment, pieces: [...environment.pieces, copy] } : environment),
    }))
  }
  const deletePiece = (piece) => {
    setDraft((current) => ({
      ...current,
      environments: current.environments.map((environment) => environment.id === activeEnvironmentId ? { ...environment, pieces: environment.pieces.filter((item) => item.id !== piece.id) } : environment),
    }))
  }
  const closePieceEditor = () => {
    if (newEditingPieceId === editingPieceId) {
      setDraft((current) => ({
        ...current,
        environments: current.environments.map((environment) => environment.id === activeEnvironmentId
          ? { ...environment, pieces: environment.pieces.filter((piece) => piece.id !== newEditingPieceId) }
          : environment),
      }))
      setNewEditingPieceId(null)
    }
    setEditingPieceId(null)
  }

  const saveQuote = () => {
    if (!draft.customer.name.trim()) {
      setError('Informe o nome do cliente.')
      return
    }
    if (!allPieces.length) {
      setError('Adicione ao menos uma peça ao orçamento.')
      return
    }
    const invalidPiece = allPieces.find((piece) => {
      const length = Number(piece.length)
      const width = Number(piece.width)
      const quantity = Number(piece.quantity)
      return !piece.materialId
        || !Number.isFinite(length) || length <= 0
        || !Number.isFinite(width) || width <= 0
        || !Number.isInteger(quantity) || quantity <= 0
    })
    if (invalidPiece) {
      setError(`Revise as medidas e o material da peça "${invalidPiece.name || 'sem descrição'}".`)
      return
    }
    const oversizedPiece = allPieces.find((piece) => Number(piece.quantity) > MAX_NESTING_PART_QUANTITY)
    if (oversizedPiece) {
      setError(`A peça "${oversizedPiece.name || 'sem descrição'}" excede o limite de ${MAX_NESTING_PART_QUANTITY} unidades por item no plano de corte.`)
      return
    }
    if (Number(draft.validityDays) < 1 || Number(draft.deliveryDays) < 1) {
      setError('Validade da proposta e prazo de entrega devem ser de pelo menos 1 dia.')
      return
    }
    const finalQuote = {
      ...draft,
      id: selectedQuote?.id || `ORC-${new Date().getFullYear()}-${String(quotes.length + 1).padStart(3, '0')}`,
      createdAt: selectedQuote?.createdAt || new Date().toISOString(),
      room: draft.environments[0]?.name || 'Ambiente',
      environments: draft.environments,
      pieces: allPieces,
      total: totals.finalPrice,
      finalPrice: totals.finalPrice,
      financials: totals,
      status: selectedQuote?.status || 'Aguardando',
    }
    const saved = onSave(finalQuote)
    if (saved === false) return
    setSelectedQuote(finalQuote)
    setError('')
    setCreating(false)
  }

  const editSavedQuote = () => {
    if (!selectedQuote) return
    startEditQuote(selectedQuote)
  }
  const duplicateSavedQuote = (quote) => {
    const duplicate = onDuplicate?.(quote)
    if (duplicate) startEditQuote(duplicate)
  }
  const deleteSavedQuote = (quote) => {
    const deleted = onDelete?.(quote)
    if (deleted) {
      if (selectedQuote?.id === quote.id) setSelectedQuote(null)
      setCreating(false)
    }
  }

  if (creating) return <div className="space-y-6">
    <button onClick={() => { setCreating(false); setError('') }} className="inline-flex items-center gap-2 text-xs font-bold text-gray-500 hover:text-ink"><ArrowLeft size={15} /> Voltar aos orçamentos</button>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-[10px] font-bold uppercase tracking-widest text-[#839750]">{selectedQuote ? `Editando ${selectedQuote.id}` : 'Nova proposta'}</p><h2 className="mt-1 font-heading text-2xl font-extrabold tracking-tight text-ink">Orçamento peça a peça</h2><p className="mt-1 text-sm text-gray-500">Organize ambientes, itens e condições comerciais.</p></div>
    </div>
    <section className="card p-5 md:p-6">
      <div className="mb-5 flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#eef4df] text-[#799a36]"><Layers3 size={19} /></div><div><h3 className="font-heading text-base font-extrabold text-ink">Dados comerciais e da obra</h3><p className="mt-1 text-xs text-gray-500">Informações de contato, logística e prazos da proposta.</p></div></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label><span className="label">Nome do cliente *</span><input className="field" required value={draft.customer.name} onChange={(event) => updateCustomer('name', event.target.value)} /></label>
        <label><span className="label">WhatsApp</span><input className="field" type="tel" placeholder="(11) 99999-9999" value={draft.customer.phone} onChange={(event) => updateCustomer('phone', event.target.value)} /></label>
        <label className="sm:col-span-2"><span className="label">Endereço da obra</span><input className="field" value={draft.customer.address} onChange={(event) => updateCustomer('address', event.target.value)} /></label>
        <div className="sm:col-span-2 lg:col-span-4 border-t border-gray-100 pt-3"><p className="text-xs font-extrabold text-gray-700">Montagem na obra</p><p className="mt-1 text-[11px] text-gray-500">A dificuldade altera o custo de instalação e as horas estimadas; distância compõe o frete.</p></div>
        <label><span className="label">Dificuldade de instalação</span><select className="field" value={draft.customer.difficulty} onChange={(event) => updateCustomer('difficulty', event.target.value)}>{difficultyOptions.map((option) => { const rate = Number(data.settings.difficultyMultipliers?.[option.value] ?? ({ terreo: 0, sobrado: 0.1, guindaste: 0.25 }[option.value])) * 100; return <option key={option.value} value={option.value}>{option.label} — {rate ? `+${number(rate, 0)}% instalação` : 'sem adicional'}</option> })}</select></label>
        <label><span className="label">Distância para frete (km)</span><input className="field" type="number" min="0" step=".1" value={draft.distanceKm} onChange={(event) => updateDraft('distanceKm', Number(event.target.value))} /></label>
        <label><span className="label">Frete por km</span><input className="field" type="number" min="0" step=".01" value={draft.freightCostPerKm} onChange={(event) => updateDraft('freightCostPerKm', Number(event.target.value))} /></label>
        <label><span className="label">Horas de execução (opcional)</span><input className="field" type="number" min=".1" step=".1" placeholder="Estimativa automática por m²" value={draft.executionHours ?? ''} onChange={(event) => updateDraft('executionHours', Number(event.target.value) > 0 ? Number(event.target.value) : undefined)} /></label>
        <label className="sm:col-span-2 lg:col-span-4"><span className="label">Observações de medição e acesso à obra</span><textarea className="field min-h-20" value={draft.siteNotes || ''} onChange={(event) => updateDraft('siteNotes', event.target.value)} placeholder="Medidas a confirmar, elevador, escadas, acesso para descarga, pontos de água/energia..." /></label>
        <label><span className="label">Validade da proposta (dias)</span><div className="relative"><CalendarDays size={15} className="absolute left-3 top-3 text-gray-400" /><input className="field !pl-9" type="number" min="1" step="1" value={draft.validityDays} onChange={(event) => updateDraft('validityDays', Number(event.target.value))} /></div></label>
        <label><span className="label">Prazo de entrega (dias)</span><div className="relative"><CalendarDays size={15} className="absolute left-3 top-3 text-gray-400" /><input className="field !pl-9" type="number" min="1" step="1" value={draft.deliveryDays} onChange={(event) => updateDraft('deliveryDays', Number(event.target.value))} /></div></label>
      </div>
    </section>
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><div className="flex items-center gap-2"><Ruler size={17} className="text-[#82994d]" /><h2 className="font-heading text-base font-extrabold text-ink">Ambientes e peças</h2></div><p className="mt-1 text-xs text-gray-500">Adicione cômodos e organize cada item do projeto.</p></div><button type="button" className="btn-secondary !py-2 text-xs" onClick={addEnvironment}><CirclePlus size={15} /> Novo ambiente</button></div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {draft.environments.map((environment) => <button key={environment.id} onClick={() => setActiveEnvironmentId(environment.id)} className={`shrink-0 rounded-xl border px-4 py-2.5 text-xs font-bold ${environment.id === activeEnvironmentId ? 'border-ink bg-ink text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'}`}>{environment.name}<span className={`ml-2 rounded-md px-1.5 py-0.5 text-[10px] ${environment.id === activeEnvironmentId ? 'bg-white/15 text-white' : 'bg-gray-100 text-gray-500'}`}>{environment.pieces.length}</span></button>)}
      </div>
      {activeEnvironment && <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4 md:px-5">
          <div className="flex items-center gap-2"><h3 className="font-heading text-sm font-extrabold text-ink">{activeEnvironment.name}</h3><button type="button" title="Renomear ambiente" aria-label="Renomear ambiente" onClick={() => renameEnvironment(activeEnvironment)} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-ink"><Pencil size={14} /></button></div>
          <div className="flex flex-wrap gap-2"><button type="button" className="btn-secondary !px-3 !py-2 text-[11px]" onClick={() => duplicateEnvironment(activeEnvironment)}><Copy size={14} /> Duplicar ambiente</button><button type="button" className="btn-secondary !px-3 !py-2 text-[11px] !text-red-600" onClick={() => deleteEnvironment(activeEnvironment)}><Trash2 size={14} /> Excluir ambiente</button><button type="button" className="btn-secondary !px-3 !py-2 text-[11px]" onClick={() => addPresetPiece('kitchen')}>Preset cozinha</button><button type="button" className="btn-secondary !px-3 !py-2 text-[11px]" onClick={() => addPresetPiece('bathroom')}>Preset banheiro</button><button type="button" className="btn-primary !px-3 !py-2 text-[11px]" onClick={addPiece}><Plus size={15} /> Adicionar peça</button></div>
        </div>
        <details className="border-b border-gray-100 bg-gray-50/60 px-4 py-3">
          <summary className="cursor-pointer text-[11px] font-bold text-gray-500">Ajustes avançados deste ambiente</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label><span className="label">Desconto do ambiente</span><div className="flex gap-2"><select className="field !w-24" value={activeEnvironment.discountType || 'fixed'} onChange={(event) => updateEnvironment(activeEnvironment.id, 'discountType', event.target.value)}><option value="fixed">R$</option><option value="percent">%</option></select><input className="field" type="number" min="0" step=".01" value={activeEnvironment.discountValue || 0} onChange={(event) => updateEnvironment(activeEnvironment.id, 'discountValue', Number(event.target.value))} /></div></label>
            <label><span className="label">Taxa adicional do ambiente</span><div className="flex gap-2"><select className="field !w-24" value={activeEnvironment.additionalFeeType || 'fixed'} onChange={(event) => updateEnvironment(activeEnvironment.id, 'additionalFeeType', event.target.value)}><option value="fixed">R$</option><option value="percent">%</option></select><input className="field" type="number" min="0" step=".01" value={activeEnvironment.additionalFeeValue || 0} onChange={(event) => updateEnvironment(activeEnvironment.id, 'additionalFeeValue', Number(event.target.value))} /></div></label>
          </div>
        </details>
        {activeEnvironment.pieces.length ? <div className="divide-y divide-gray-100">
          {activeEnvironment.pieces.map((piece, index) => {
            const material = data.materials.find((item) => item.id === piece.materialId)
            const area = calculatePieceArea(piece.length, piece.width, piece.quantity, material?.loss, piece.backsplashHeight, Number(piece.skirtHeightCm || 0) / 100, piece)
            const cost = calculatePieceCost(piece, { materials: data.materials, services: data.services, inventory: data.inventory })
            return <article key={piece.id} className="flex flex-col gap-3 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-5">
              <div className="flex min-w-0 items-center gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gray-100 text-[11px] font-extrabold text-gray-600">{String(index + 1).padStart(2, '0')}</span><div className="min-w-0"><p className="truncate text-sm font-bold text-ink">{piece.name || 'Peça sem descrição'}</p><p className="mt-1 text-[11px] text-gray-500">{material?.name || 'Material pendente'} · {number(piece.length)} × {number(piece.width)} m · {piece.quantity} un · {number(area.areaFaturada)} m² faturados</p></div></div>
              <div className="flex flex-wrap items-center justify-between gap-3 md:justify-end"><p className="text-xs font-bold text-gray-700">Custo direto {currency(cost.directCost)}</p><div className="flex gap-1"><button type="button" title="Editar peça" aria-label="Editar peça" onClick={() => setEditingPieceId(piece.id)} className="grid h-9 w-9 place-items-center rounded-lg text-gray-500 hover:bg-[#eef4df] hover:text-[#6f8935]"><Pencil size={15} /></button><button type="button" title="Duplicar peça" aria-label="Duplicar peça" onClick={() => duplicatePiece(piece)} className="grid h-9 w-9 place-items-center rounded-lg text-gray-500 hover:bg-gray-100"><Copy size={15} /></button><button type="button" title="Excluir peça" aria-label="Excluir peça" onClick={() => deletePiece(piece)} className="grid h-9 w-9 place-items-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button></div></div>
            </article>
          })}
        </div> : <div className="grid min-h-40 place-items-center px-5 text-center"><div><div className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-gray-100 text-gray-500"><Ruler size={18} /></div><p className="mt-3 text-sm font-bold text-gray-700">Ambiente sem peças</p><p className="mt-1 text-xs text-gray-400">Adicione uma peça para iniciar o orçamento deste cômodo.</p><button type="button" className="btn-secondary mt-4 !py-2 text-xs" onClick={addPiece}><Plus size={14} /> Adicionar peça</button></div></div>}
      </section>}
    </section>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">{error}</p>}
    <FinancialPanel quote={draft} setQuote={setDraft} totals={totals} isEditing={Boolean(selectedQuote)} onSave={saveQuote} />
    {activePiece && <PieceEditor piece={activePiece} materials={data.materials} services={data.services} inventory={editorInventory} reservedRemnantCounts={reservedRemnantCounts} onClose={closePieceEditor} onSave={savePiece} />}
  </div>

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="font-heading text-2xl font-extrabold tracking-tight text-ink">Propostas comerciais</h2><p className="mt-1 text-sm text-gray-500">Crie propostas com DRE, negociação e ambientes independentes.</p></div><button className="btn-primary" onClick={startNewQuote}><CirclePlus size={17} /> Novo orçamento</button></div>
    {selectedQuote && <QuoteSummary quote={quotes.find((item) => item.id === selectedQuote.id) || selectedQuote} data={data} onEdit={editSavedQuote} onApprove={onApprove} onCancel={onCancel} onDuplicate={duplicateSavedQuote} onDelete={deleteSavedQuote} onRegisterRemnants={onRegisterRemnants} />}
    {!quotes.length && <div className="card py-14 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-gray-100 text-gray-500"><Copy size={20} /></div><h3 className="mt-4 font-heading font-extrabold text-ink">Nenhum orçamento por aqui</h3><p className="mt-1 text-xs text-gray-500">Crie a primeira proposta peça a peça.</p><button onClick={startNewQuote} className="btn-primary mt-5"><CirclePlus size={16} /> Criar orçamento</button></div>}
    <div className="space-y-3">{quotes.map((quote) => <article key={quote.id} className={`card flex flex-wrap items-center justify-between gap-4 p-4 transition hover:border-gray-300 ${selectedQuote?.id === quote.id ? 'border-[#a6c45b] ring-2 ring-[#e8efd8]' : ''}`}>
      <button type="button" onClick={() => setSelectedQuote(quote)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gray-100 text-gray-600"><Ruler size={18} /></span>
        <span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><span className="text-sm font-bold text-ink">{quote.customer?.name || 'Cliente'}</span><span className="text-[10px] text-gray-400">{quote.id}</span></span><span className="mt-1 block text-[11px] text-gray-500">{quote.environments?.length ? `${quote.environments.length} ambiente(s)` : quote.room || 'Ambiente'} · {(quote.environments?.reduce((sum, environment) => sum + (environment.pieces?.length || 0), 0) || quote.pieces?.length || 0)} peça(s) · {quote.createdAt ? new Date(quote.createdAt).toLocaleDateString('pt-BR') : ''}</span></span>
      </button>
      <div className="flex items-center gap-3"><div className="text-right"><p className="text-sm font-extrabold text-ink">{currency(quote.finalPrice ?? quote.total)}</p><p className="mt-1 text-[10px] text-gray-400">{quote.osId || quote.status || 'Aguardando'}</p></div>
        <div className="flex gap-1"><button type="button" title={`Duplicar orçamento ${quote.id}`} aria-label={`Duplicar orçamento ${quote.id}`} onClick={() => duplicateSavedQuote(quote)} className="grid h-9 w-9 place-items-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-ink"><Copy size={16} /></button><button type="button" title={`Excluir orçamento ${quote.id}`} aria-label={`Excluir orçamento ${quote.id}`} onClick={() => deleteSavedQuote(quote)} className="grid h-9 w-9 place-items-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={16} /></button></div>
        <ArrowRight size={16} className="text-gray-400" />
      </div>
    </article>)}</div>
  </div>
}
