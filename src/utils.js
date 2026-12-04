export const currency = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(toNumber(value))
export const number = (value, digits = 2) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(toNumber(value))
export const makeId = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

function toNumber(value, fallback = 0) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function nonNegative(value) {
  return Math.max(0, toNumber(value))
}

export function getQuoteRemnantReservations(quote) {
  const pieces = Array.isArray(quote?.environments)
    ? quote.environments.flatMap((environment) => environment.pieces || environment.items || [])
    : quote?.pieces || []
  return pieces.reduce((counts, piece) => {
    if (piece.remnantId) {
      const id = String(piece.remnantId)
      counts[id] = (counts[id] || 0) + Math.max(1, Math.trunc(nonNegative(piece.quantity ?? 1)))
    }
    return counts
  }, {})
}

export function canReserveRemnants(inventory, requested, previous = {}) {
  return Object.entries(requested).every(([id, quantity]) => {
    const remnant = inventory.find((item) => item.type === 'Retalho' && String(item.id) === id)
    return remnant && nonNegative(remnant.quantity) + nonNegative(previous[id]) >= quantity
  })
}

export function reconcileRemnantInventory(inventory, previous = {}, next = {}) {
  return inventory.map((item) => {
    if (item.type !== 'Retalho') return item
    const id = String(item.id)
    const quantity = nonNegative(item.quantity) + nonNegative(previous[id]) - nonNegative(next[id])
    return { ...item, quantity: Math.max(0, quantity) }
  })
}

function getCatalog(materialCatalog) {
  if (Array.isArray(materialCatalog)) return { materials: materialCatalog, services: [] }
  return {
    materials: materialCatalog?.materials || materialCatalog?.materialsCatalog || [],
    services: materialCatalog?.services || materialCatalog?.serviceCatalog || [],
    inventory: materialCatalog?.inventory || [],
  }
}

function getPieceMaterial(piece, materials) {
  return materials.find((material) => material.id === piece.materialId)
    || piece.materialSnapshot
    || piece.material
    || null
}

function resolveUnitCost(item, services) {
  const service = services.find((entry) => entry.id === item.serviceId)
    || services.find((entry) => entry.name?.toLowerCase() === item.name?.toLowerCase())
  return nonNegative(item.unitCost ?? item.costPerUnit ?? item.cost ?? service?.cost)
}

function getLegacyCostLines(piece, services) {
  const lines = []
  const addService = (name, quantity, unit, category = 'service') => {
    const service = services.find((entry) => entry.name?.toLowerCase() === name.toLowerCase())
    if (service && quantity > 0) lines.push({ name, quantity, unit, unitCost: nonNegative(service.cost), serviceId: service.id, category })
  }

  if (Array.isArray(piece.finishes) && piece.finishes.length) {
    lines.push(...piece.finishes.map((item) => ({ ...item, category: 'finish' })))
  } else {
    addService('Corte reto', nonNegative(piece.length), 'ml')
    addService('Meia esquadria', nonNegative(piece.miterMl), 'ml')
    addService('Polimento de borda', nonNegative(piece.edgeMl), 'ml')
  }

  if (Array.isArray(piece.cutouts) && piece.cutouts.length) {
    lines.push(...piece.cutouts.map((item) => ({ ...item, category: item.category === 'supply' ? 'supply' : 'cutout' })))
  } else {
    const extras = piece.extras || {}
    addService('Furo para torneira', nonNegative(extras.sink), 'un')
    addService('Recorte cooktop', nonNegative(extras.cooktop), 'un')
  }

  const edgeLines = Object.values(piece.edgeFinishes || {}).filter((edge) => edge?.serviceId || edge?.name)
  const miterFromEdges = edgeLines.filter((edge) => /meia esquadria|45/.test(`${edge.name || ''} ${edge.finish || ''}`.toLocaleLowerCase('pt-BR')))
    .reduce((sum, edge) => sum + nonNegative(edge.quantity ?? edge.length), 0)
  const miterQuantity = nonNegative(piece.miterMl) || miterFromEdges || (piece.finishes || [])
    .filter((item) => /meia esquadria|45/.test(item.name?.toLocaleLowerCase('pt-BR') || ''))
    .reduce((sum, item) => sum + nonNegative(item.quantity), 0)
  if (edgeLines.length) {
    edgeLines.forEach((edge) => {
      const service = services.find((entry) => entry.id === edge.serviceId)
        || services.find((entry) => entry.name?.toLocaleLowerCase('pt-BR') === edge.name?.toLocaleLowerCase('pt-BR'))
      if (service) lines.push({ ...edge, serviceId: service.id, unitCost: edge.unitCost ?? service.cost, quantity: edge.quantity ?? edge.length, category: 'finish' })
    })
  }
  const componentLengths = {
    front: nonNegative(piece.length),
    back: nonNegative(piece.length),
    left: nonNegative(piece.width),
    right: nonNegative(piece.width),
  }
  ;['skirts', 'mirrors'].forEach((group) => {
    Object.entries(piece[group] || {}).forEach(([side, component]) => {
      if (!component?.enabled || nonNegative(component.heightCm) <= 0 || !component.finishServiceId) return
      const service = services.find((entry) => String(entry.id) === String(component.finishServiceId))
        || services.find((entry) => entry.name?.toLocaleLowerCase('pt-BR') === component.finishName?.toLocaleLowerCase('pt-BR'))
      if (!service) return
      lines.push({
        name: service.name,
        serviceId: service.id,
        unitCost: component.finishUnitCost ?? service.cost,
        quantity: componentLengths[side] || 0,
        unit: service.unit || 'ml',
        category: 'finish',
      })
    })
  })
  if (Array.isArray(piece.supplies)) {
    lines.push(...piece.supplies.map((item) => ({ ...item, category: 'supply' })))
  } else {
    const extras = piece.extras || {}
    addService('Cola e silicone', 1, 'kit')
    addService('Cola PU', nonNegative(extras.gluePu) || 1, 'un')
    addService('Kit cuba', nonNegative(extras.sinkKit), 'kit')
  }

  const explicitSupplies = Array.isArray(piece.supplies) ? piece.supplies : []
  const miterName = (item) => /meia esquadria|45/.test(item.name?.toLocaleLowerCase('pt-BR') || '')
  const explicitMiterService = (piece.finishes || []).filter(miterName).reduce((sum, item) => sum + nonNegative(item.quantity), 0)
  const miterMl = miterQuantity || explicitMiterService
  const autoSupplyKeywords = /reforço|barra de ferro|tela|cola pu|mastic/
  if (!Array.isArray(piece.supplies)) services.filter((service) => autoSupplyKeywords.test(`${service.name || ''} ${service.category || ''}`.toLocaleLowerCase('pt-BR')))
    .forEach((service) => {
      const name = service.name.toLocaleLowerCase('pt-BR')
      const supplyAlreadyIncluded = explicitSupplies.some((item) => item.automaticPerMl && (item.serviceId === service.id || item.name?.toLocaleLowerCase('pt-BR') === service.name.toLocaleLowerCase('pt-BR')))
      const defaultQuantity = /reforço|barra de ferro|tela/.test(name) ? miterMl : /cola pu|mastic/.test(name) ? miterMl : 0
      if (!supplyAlreadyIncluded && defaultQuantity > 0) {
        lines.push({ name: service.name, serviceId: service.id, unitCost: nonNegative(service.cost), quantity: defaultQuantity, unit: service.unit || 'ml', category: 'supply', automaticPerMl: true })
      }
    })

  if (Array.isArray(piece.installations) && piece.installations.length) {
    lines.push(...piece.installations.map((item) => ({ ...item, category: 'installation' })))
  } else if (piece.extras?.install) {
    addService('Instalação', nonNegative(piece.length) * nonNegative(piece.width), 'm²', 'installation')
  }

  if (piece.sinkType === 'Cuba Esculpida') {
    const alreadyAdded = new Set(lines.map((line) => String(line.serviceId || line.name || '').toLocaleLowerCase('pt-BR')))
    services.filter((service) => /cuba esculpida|mão de obra.*cuba|colagem especial/.test(`${service.name || ''} ${service.category || ''}`.toLocaleLowerCase('pt-BR')))
      .forEach((service) => {
        const key = String(service.id || service.name).toLocaleLowerCase('pt-BR')
        if (!alreadyAdded.has(key)) {
          lines.push({ name: service.name, serviceId: service.id, unitCost: nonNegative(service.cost), quantity: 1, unit: service.unit || 'serviço', category: 'cutout' })
        }
      })
  }

  return lines
}

export function calculatePieceArea(lengthM, widthM, quantity, lossFactorPct = 0, backsplashHeightM = 0, skirtHeightM = 0, components = null) {
  const length = nonNegative(lengthM)
  const width = nonNegative(widthM)
  const count = nonNegative(quantity)
  const hasModularComponents = components && (components.skirts || components.mirrors)
  const componentArea = hasModularComponents
    ? ['skirts', 'mirrors'].reduce((sum, group) => sum + Object.entries(components[group] || {}).reduce((subtotal, [side, component]) => {
      if (!component?.enabled) return subtotal
      const sideLength = side === 'front' || side === 'back' ? length : width
      return subtotal + sideLength * nonNegative(component.heightCm) / 100
    }, 0), 0)
    : length * (nonNegative(backsplashHeightM) + nonNegative(skirtHeightM))
  const areaUtil = length * width * count
  const materialArea = (length * width + componentArea) * count
  const areaFaturada = materialArea * (1 + nonNegative(lossFactorPct) / 100)
  return {
    areaUtil,
    areaFaturada,
    materialArea,
    usefulArea: areaUtil,
    billedArea: areaFaturada,
    usefulAreaM2: areaUtil,
    billedAreaM2: areaFaturada,
  }
}

export function calculatePieceCost(piece, materialCatalog) {
  const { materials, services, inventory } = getCatalog(materialCatalog)
  const material = getPieceMaterial(piece, materials)
  const backsplashHeight = Math.max(nonNegative(piece.backsplashHeight), nonNegative(piece.backsplashHeightCm) / 100)
  const skirtHeight = Math.max(nonNegative(piece.skirtHeight), nonNegative(piece.skirtHeightCm) / 100)
  const area = calculatePieceArea(
    piece.length,
    piece.width,
    piece.quantity,
    material?.loss ?? material?.lossFactorPct ?? piece.lossFactorPct,
    backsplashHeight,
    skirtHeight,
    piece,
  )
  const remnant = piece.remnantId == null ? null : inventory.find((item) => String(item.id) === String(piece.remnantId) && item.type === 'Retalho')
  const materialUnitCost = nonNegative(material?.costPerM2 ?? material?.costPerM2BRL ?? piece.materialCostPerM2)
  const remnantUnitCost = nonNegative(remnant?.costPerM2 ?? remnant?.unitCost ?? materialUnitCost)
  const rawMaterialArea = area.materialArea
  const materialCost = remnant
    ? nonNegative(remnant.cost) * nonNegative(piece.quantity) || rawMaterialArea * remnantUnitCost
    : area.areaFaturada * materialUnitCost
  const lines = getLegacyCostLines(piece, [...services, ...(piece.serviceCatalog || [])])

  const categories = {
    finishingCost: 0,
    cutoutCost: 0,
    suppliesCost: 0,
    installationCost: 0,
    otherServiceCost: 0,
  }
  lines.forEach((line) => {
    const cost = nonNegative(line.quantity) * nonNegative(piece.quantity) * resolveUnitCost(line, [...services, ...(piece.serviceCatalog || [])])
    if (line.category === 'cutout') categories.cutoutCost += cost
    else if (line.category === 'supply') categories.suppliesCost += cost
    else if (line.category === 'installation') categories.installationCost += cost
    else if (line.category === 'finish') categories.finishingCost += cost
    else categories.otherServiceCost += cost
  })

  const serviceCost = categories.finishingCost + categories.cutoutCost + categories.suppliesCost
    + categories.installationCost + categories.otherServiceCost
  const directCost = materialCost + serviceCost
  return {
    areaUtil: area.areaUtil,
    areaFaturada: area.areaFaturada,
    materialCost,
    remnantCost: remnant ? materialCost : 0,
    finishingCost: categories.finishingCost,
    cutoutCost: categories.cutoutCost,
    suppliesCost: categories.suppliesCost,
    installationCost: categories.installationCost,
    otherServiceCost: categories.otherServiceCost,
    serviceCost,
    directCost,
    totalCost: directCost,
  }
}

function getFixedCosts(settings) {
  if (Array.isArray(settings.fixedCosts)) {
    return settings.fixedCosts.reduce((sum, item) => sum + nonNegative(item.amount ?? item.cost), 0)
  }
  return nonNegative(settings.monthlyFixedCosts ?? settings.fixedCostsMonthly)
}

function getDifficultyRate(quote, settings) {
  const value = quote.customer?.difficulty ?? quote.difficulty ?? quote.installationDifficulty ?? 'terreo'
  if (typeof value === 'number') return nonNegative(value)
  const key = String(value).toLocaleLowerCase('pt-BR')
  const canonicalKey = key.includes('guindaste') || key.includes('alto')
    ? 'guindaste'
    : key.includes('sobrado') || key.includes('média')
      ? 'sobrado'
      : 'terreo'
  const configured = settings.difficultyMultipliers?.[value]
    ?? settings.difficultyMultipliers?.[key]
    ?? settings.difficultyMultipliers?.[canonicalKey]
  if (configured !== undefined) return nonNegative(configured)
  if (key.includes('guindaste') || key.includes('alto') || key.includes('difícil')) return 0.25
  if (key.includes('sobrado') || key.includes('média')) return 0.1
  return 0
}

function flattenQuotePieces(quote) {
  if (Array.isArray(quote.environments)) {
    return quote.environments.flatMap((environment) => environment.pieces || [])
  }
  return quote.pieces || []
}

export function calculateQuoteTotals(quote, settings = {}) {
  const catalog = {
    materials: settings.materials || (Array.isArray(settings.materialCatalog) ? settings.materialCatalog : settings.materialCatalog?.materials) || [],
    services: settings.services || (Array.isArray(settings.serviceCatalog) ? settings.serviceCatalog : settings.serviceCatalog?.services) || [],
    inventory: settings.inventory || [],
  }
  const environments = Array.isArray(quote.environments) ? quote.environments : [{ name: quote.room, pieces: quote.pieces || [] }]
  const environmentCosts = environments.map((environment) => ({
    environment,
    pieces: environment.pieces || environment.items || [],
  })).map((entry) => ({
    ...entry,
    pieceCosts: entry.pieces.map((piece) => calculatePieceCost(piece, catalog)),
  }))
  const pieceCosts = environmentCosts.flatMap((entry) => entry.pieceCosts)
  const directCost = pieceCosts.reduce((sum, item) => sum + item.directCost, 0)
  const installationCost = pieceCosts.reduce((sum, item) => sum + item.installationCost, 0)
  const fixedCostsMonthly = getFixedCosts(settings)
  const productiveHours = Math.max(nonNegative(settings.productiveHours), 1)
  const hourlyFixedRate = fixedCostsMonthly / productiveHours
  const areaUtil = pieceCosts.reduce((sum, item) => sum + item.areaUtil, 0)
  const difficultyRate = getDifficultyRate(quote, settings)
  const estimatedHours = nonNegative(quote.executionHours ?? quote.estimatedExecutionHours)
    || areaUtil * Math.max(nonNegative(settings.hoursPerM2) || 2, 0.1) * (1 + difficultyRate)
  const fixedCost = estimatedHours * hourlyFixedRate
  const distanceKm = nonNegative(quote.distanceKm ?? quote.customer?.distanceKm)
  const freightCostPerKm = nonNegative(quote.freightCostPerKm ?? settings.freightCostPerKm ?? settings.logistics?.freightCostPerKm)
  const logisticsCost = installationCost * difficultyRate + distanceKm * freightCostPerKm
  const operatingCost = directCost + fixedCost + logisticsCost
  const targetMarginPct = Math.min(99, nonNegative(quote.targetMarginPct ?? quote.marginPct ?? settings.defaultMarginPct ?? 25))
  const partnerCommissionPct = Math.min(99, nonNegative(quote.partnerCommissionPct ?? settings.partnerCommissionPct))
  const installments = Math.min(12, Math.max(1, Math.trunc(toNumber(quote.installments, 1))))
  const cardFeePct = installments > 1 ? Math.min(100, nonNegative(quote.cardFeePct ?? quote.cardFeePercent)) : 0
  const targetPriceDenominator = (1 - partnerCommissionPct / 100) * (1 - targetMarginPct / 100) - cardFeePct / 100
  const canReachTargetMargin = targetPriceDenominator > 0
  const commissionRetention = 1 - partnerCommissionPct / 100
  const baseSuggestedPrice = cardFeePct === 0
    ? operatingCost / (1 - targetMarginPct / 100)
    : operatingCost * commissionRetention / Math.max(targetPriceDenominator, 0.0001)
  const environmentAdjustments = environmentCosts.reduce((sum, entry) => {
    const environment = entry.environment
    const environmentDirectCost = entry.pieceCosts.reduce((subtotal, item) => subtotal + item.directCost, 0)
    const share = directCost > 0 ? environmentDirectCost / directCost : 0
    const environmentBase = baseSuggestedPrice * share
    const discountType = environment.discountType === 'fixed' ? 'fixed' : 'percent'
    const discountValue = nonNegative(environment.discountValue)
    const discount = discountType === 'fixed' ? discountValue : environmentBase * Math.min(discountValue, 100) / 100
    const feeType = environment.additionalFeeType === 'percent' ? 'percent' : 'fixed'
    const feeValue = nonNegative(environment.additionalFeeValue)
    const fee = feeType === 'percent' ? environmentBase * feeValue / 100 : feeValue
    return sum + fee - discount
  }, 0)
  const additionalFeeType = quote.additionalFeeType === 'percent' ? 'percent' : 'fixed'
  const additionalFeeValue = nonNegative(quote.additionalFeeValue)
  const globalAdditionalFee = additionalFeeType === 'percent'
    ? baseSuggestedPrice * additionalFeeValue / 100
    : additionalFeeValue
  const suggestedPrice = Math.max(0, baseSuggestedPrice + environmentAdjustments + globalAdditionalFee) / commissionRetention
  const discountType = quote.discountType === 'fixed' ? 'fixed' : 'percent'
  const discountInput = nonNegative(quote.discountValue ?? quote.discount)
  const discountAmount = discountType === 'fixed'
    ? Math.min(suggestedPrice, discountInput)
    : suggestedPrice * Math.min(discountInput, 100) / 100
  const calculatedFinalPrice = Math.max(0, suggestedPrice - discountAmount)
  const hasManualPriceOverride = quote.manualPriceOverride !== null
    && quote.manualPriceOverride !== undefined
    && String(quote.manualPriceOverride).trim() !== ''
    && Number.isFinite(Number(quote.manualPriceOverride))
  const finalPrice = hasManualPriceOverride
    ? Math.max(0, Number(quote.manualPriceOverride))
    : calculatedFinalPrice
  const manualPriceAdjustment = finalPrice - calculatedFinalPrice
  const partnerCommission = finalPrice * partnerCommissionPct / 100
  const netAfterCommission = finalPrice - partnerCommission
  const cardFeeAmount = finalPrice * cardFeePct / 100
  const totalCost = operatingCost + partnerCommission
  const totalCostWithPaymentFees = totalCost + cardFeeAmount
  const netProfit = netAfterCommission - operatingCost - cardFeeAmount
  const actualMarginPct = netAfterCommission > 0
    ? (netProfit / netAfterCommission) * 100
    : (totalCost > 0 ? -100 : 0)
  const minimumMarginPct = Math.min(99, nonNegative(settings.minimumSafetyMarginPct ?? settings.minimumMarginPct ?? 15))
  const minimumPriceDenominator = (1 - partnerCommissionPct / 100) * (1 - minimumMarginPct / 100) - cardFeePct / 100
  const canReachMinimumMargin = minimumPriceDenominator > 0
  const minHealthyPrice = canReachMinimumMargin ? operatingCost / minimumPriceDenominator : null
  const maxHealthyDiscountAmount = canReachMinimumMargin
    ? Math.max(0, suggestedPrice - minHealthyPrice)
    : 0
  const maxHealthyDiscountPct = suggestedPrice > 0 ? maxHealthyDiscountAmount / suggestedPrice * 100 : 0

  return {
    pieceCosts,
    areaUtil,
    directCost,
    fixedCostsMonthly,
    productiveHours,
    hourlyFixedRate,
    estimatedHours,
    fixedCost,
    difficultyRate,
    distanceKm,
    freightCostPerKm,
    logisticsCost,
    operatingCost,
    totalCost,
    totalCostWithPaymentFees,
    partnerCommissionPct,
    partnerCommission,
    netAfterCommission,
    netProfit,
    realMarginPct: actualMarginPct,
    minimumMarginPct,
    minHealthyPrice,
    maxHealthyDiscountAmount,
    maxHealthyDiscountPct,
    canReachTargetMargin,
    canReachMinimumMargin,
    environmentAdjustments,
    globalAdditionalFee,
    baseSuggestedPrice,
    targetMarginPct,
    suggestedPrice,
    discountAmount,
    calculatedFinalPrice,
    hasManualPriceOverride,
    manualPriceAdjustment,
    finalPrice,
    actualMarginPct,
    margin: actualMarginPct / 100,
    isBelowMinimumMargin: actualMarginPct < minimumMarginPct,
    isUnderCost: finalPrice < totalCostWithPaymentFees,
    cardFeePct,
    cardFeeAmount,
    cardNetAmount: finalPrice - cardFeeAmount,
    installments,
    materialCost: pieceCosts.reduce((sum, item) => sum + item.materialCost, 0),
    finishingCost: pieceCosts.reduce((sum, item) => sum + item.finishingCost, 0),
    cutoutCost: pieceCosts.reduce((sum, item) => sum + item.cutoutCost, 0),
    suppliesCost: pieceCosts.reduce((sum, item) => sum + item.suppliesCost, 0),
  }
}

export function getFixedCostRates(settings) {
  const monthly = getFixedCosts(settings)
  const hours = Math.max(nonNegative(settings.productiveHours), 1)
  const hourly = monthly / hours
  const perM2 = hourly * Math.max(nonNegative(settings.hoursPerM2) || 2, 0.1)
  return { monthly, hourly, minute: hourly / 60, perM2 }
}

export function calculatePiece(piece, materials, services, fixedPerHour, difficulty = 'Fácil', hoursPerM2 = 2) {
  const costs = calculatePieceCost(piece, { materials, services })
  const fixedCost = nonNegative(fixedPerHour) * nonNegative(hoursPerM2) * costs.areaUtil
  const material = getPieceMaterial(piece, materials)
  const markup = Math.max(1, toNumber(material?.markup, 1))
  const recommended = costs.materialCost * markup + costs.serviceCost + fixedCost
  return {
    ...costs,
    area: costs.areaUtil,
    billedArea: costs.areaFaturada,
    fixedCost,
    directCost: costs.directCost,
    recommended,
    sales: recommended,
    margin: recommended ? (recommended - costs.directCost - fixedCost) / recommended : 0,
    difficulty,
  }
}

export function calculateQuote(quote, materials, services, fixedPerHour, hoursPerM2 = 2) {
  const pieces = flattenQuotePieces(quote)
  const lines = pieces.map((piece) => calculatePiece(piece, materials, services, fixedPerHour, quote.customer?.difficulty, hoursPerM2))
  const totals = lines.reduce((result, line) => {
    Object.keys(result).forEach((key) => { result[key] += line[key] || 0 })
    return result
  }, { area: 0, billedArea: 0, directCost: 0, fixedCost: 0, recommended: 0, sales: 0, serviceCost: 0 })
  return { ...totals, margin: totals.recommended ? (totals.recommended - totals.directCost - totals.fixedCost) / totals.recommended : 0 }
}
