export const DEFAULT_KERF_M = 0.003
export const MIN_REMNANT_AREA_M2 = 0.25
export const MIN_REMNANT_SIDE_M = 0.2
export const MAX_NESTING_PART_QUANTITY = 1000

function positive(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0
}

function hash(value) {
  let result = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 16777619)
  }
  return (result >>> 0).toString(36)
}

function colorFor(value) {
  const valueHash = Number.parseInt(hash(value), 36) || 0
  return `hsl(${valueHash % 360} 58% 76%)`
}

function isDisabledDirection(value) {
  if (value === false || value === 0 || value == null) return true
  const normalized = String(value).trim().toLocaleLowerCase('pt-BR')
  return !normalized || ['false', 'off', 'no', 'nao', 'não', 'none', 'nenhum', 'nenhuma', 'desligado', 'desativado'].includes(normalized)
}

function hasGrainConstraint(record = {}) {
  const bookmatch = record.bookmatch === true || ['true', '1', 'sim', 'yes'].includes(String(record.bookmatch).trim().toLocaleLowerCase('pt-BR'))
  return bookmatch || !isDisabledDirection(record.veinDirection) || !isDisabledDirection(record.grainDirection)
}

function flattenQuote(quote) {
  if (Array.isArray(quote?.environments)) {
    return quote.environments.flatMap((environment) => (environment.pieces || environment.items || []).map((piece) => ({
      ...piece,
      environmentName: environment.name || 'Ambiente',
    })))
  }
  return (quote?.pieces || []).map((piece) => ({ ...piece, environmentName: quote?.room || 'Ambiente' }))
}

function expandPart(piece, pieceIndex, component, lengthM, widthM, quantity) {
  if (lengthM <= 0 || widthM <= 0) return []
  return Array.from({ length: quantity }, (_, index) => {
    const pieceName = piece.name || piece.pieceType || `Peça ${pieceIndex + 1}`
    return {
      id: `${piece.id || pieceIndex}-${component}-${index}`,
      name: quantity > 1 ? `${pieceName} · ${component} ${index + 1}` : `${pieceName} · ${component}`,
      pieceName,
      pieceType: piece.pieceType || 'Peça',
      environmentName: piece.environmentName,
      width: lengthM,
      height: widthM,
      color: colorFor(piece.id || pieceName),
      grainLocked: Boolean(piece.grainLocked),
      grainDirection: piece.grainDirection || 'Comprimento',
      edgeFinishes: component === 'Bancada'
        ? Object.fromEntries(Object.entries(piece.edgeFinishes || {}).filter(([, finish]) => finish?.name || finish?.finish))
        : {},
    }
  })
}

function partsForMaterial(pieces, material) {
  const parts = []
  const remnantPieces = []
  const quantityOverflow = []
  pieces.forEach((piece, index) => {
    const requestedQuantity = Math.max(1, Math.trunc(positive(piece.quantity) || 1))
    const quantity = Math.min(MAX_NESTING_PART_QUANTITY, requestedQuantity)
    const length = positive(piece.length ?? piece.lengthM)
    const width = positive(piece.width ?? piece.widthM)
    if (requestedQuantity > MAX_NESTING_PART_QUANTITY) {
      quantityOverflow.push({
        name: piece.name || piece.pieceType || `Peça ${index + 1}`,
        width: length,
        height: width,
        quantity: requestedQuantity - MAX_NESTING_PART_QUANTITY,
        reason: `A quantidade excede o limite de ${MAX_NESTING_PART_QUANTITY} unidades por item no plano de corte`,
      })
    }
    const usesRemnant = Boolean(piece.remnantId)
    if (usesRemnant) {
      const remnant = piece.remnant
      remnantPieces.push({
        name: piece.name || piece.pieceType || `Peça ${index + 1}`,
        environmentName: piece.environmentName,
        remnantId: String(piece.remnantId),
        remnantName: remnant?.location || remnant?.name || `Retalho ${piece.remnantId}`,
        quantity: requestedQuantity,
      })
    }

    const lockGrain = hasGrainConstraint(material) || hasGrainConstraint(piece)
    const pieceForNesting = {
      ...piece,
      grainLocked: lockGrain,
      grainDirection: material.grainDirection || piece.grainDirection || 'Comprimento',
    }
    const main = expandPart(pieceForNesting, index, 'Bancada', length, width, quantity)
    const componentParts = []
    const sideLength = { front: length, back: length, left: width, right: width }
    const moduleGroups = [
      {
        key: 'skirts',
        legacySide: 'front',
        legacyHeight: positive(Number(piece.skirtHeightCm || 0) / 100),
        labels: { front: 'Saia frontal', left: 'Saia lateral esquerda', right: 'Saia lateral direita' },
      },
      {
        key: 'mirrors',
        legacySide: 'back',
        legacyHeight: positive(piece.backsplashHeight ?? Number(piece.backsplashHeightCm || 0) / 100),
        labels: { back: 'Espelho traseiro', left: 'Espelho lateral esquerdo', right: 'Espelho lateral direito' },
      },
    ]
    moduleGroups.forEach(({ key, legacySide, legacyHeight, labels }) => {
      const hasModules = piece[key] && typeof piece[key] === 'object'
      const modules = hasModules ? Object.entries(piece[key]).filter(([, component]) => component?.enabled) : []
      if (hasModules) {
        modules.forEach(([side, component]) => {
          const height = positive(component.heightCm) / 100
          const lengthForSide = sideLength[side]
          if (lengthForSide && height > 0) {
            componentParts.push(...expandPart(pieceForNesting, index, labels[side] || `Componente ${side}`, lengthForSide, height, quantity))
          }
        })
      } else if (legacyHeight > 0) {
        componentParts.push(...expandPart(pieceForNesting, index, labels[legacySide], sideLength[legacySide], legacyHeight, quantity))
      }
    })
    parts.push(...(usesRemnant ? [] : main), ...componentParts)
  })
  return { parts, remnantPieces, quantityOverflow }
}

function createSheet(width, height, index) {
  return { index, width, height, rows: [], placements: [], remnants: [], offcutRegions: [], kerfGaps: [], cutTree: null }
}

function orientationsFor(part, preferRotated) {
  const options = [{ width: part.width, height: part.height, rotated: false }]
  if (!part.grainLocked && Math.abs(part.width - part.height) > 1e-9) {
    options.push({ width: part.height, height: part.width, rotated: true })
  }
  return options.sort((left, right) => Number(right.rotated === preferRotated) - Number(left.rotated === preferRotated))
}

function packingOrders(parts) {
  const comparisons = [
    (part) => [-part.width * part.height, -Math.max(part.width, part.height), -part.height, -part.width],
    (part) => [-Math.max(part.width, part.height), -Math.min(part.width, part.height), -part.width, -part.height],
    (part) => [-part.height, -part.width, -part.width * part.height],
    (part) => [-part.width, -part.height, -part.width * part.height],
  ]
  const compareTuple = (left, right) => {
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      if (left[index] !== right[index]) return left[index] - right[index]
    }
    return 0
  }
  return comparisons.flatMap((comparison) => [false, true].map((preferRotated) => ({
    preferRotated,
    parts: [...parts].sort((left, right) => compareTuple(comparison(left), comparison(right)) || String(left.id).localeCompare(String(right.id))),
  })))
}

function addOffcut(regions, width, height, x, y, regionWidth, regionHeight, source) {
  if (regionWidth <= 1e-9 || regionHeight <= 1e-9) return
  regions.push({
    x,
    y,
    width: regionWidth,
    height: regionHeight,
    area: regionWidth * regionHeight,
    source,
  })
}

function createCut(axis, node, position, kerf, stage, reference, result, offcut) {
  const isHorizontal = axis === 'Y'
  return {
    axis,
    position,
    stage,
    reference,
    result,
    offcut,
    direction: axis === 'Y'
      ? 'Transversal · corte passante'
      : 'Longitudinal · corte passante',
    activeAxis: axis,
    activeStart: isHorizontal ? node.y : node.x,
    activeEnd: isHorizontal ? node.y + node.height : node.x + node.width,
    start: isHorizontal ? node.x : node.y,
    end: isHorizontal ? node.x + node.width : node.y + node.height,
    kerfGap: isHorizontal
      ? { axis, x: node.x, y: position - kerf / 2, width: node.width, height: kerf }
      : { axis, x: position - kerf / 2, y: node.y, width: kerf, height: node.height },
  }
}

function findLeaves(node, leaves = []) {
  if (!node.children?.length) {
    if (!node.placement) leaves.push(node)
    return leaves
  }
  node.children.forEach((child) => findLeaves(child, leaves))
  return leaves
}

function summarizeCutTree(node, cuts = [], offcuts = []) {
  if (!node.children?.length) {
    if (!node.placement) addOffcut(offcuts, 0, 0, node.x, node.y, node.width, node.height, 'guilhotina')
    return { cuts, offcuts }
  }
  if (node.cut) cuts.push(node.cut)
  node.children.forEach((child) => summarizeCutTree(child, cuts, offcuts))
  return { cuts, offcuts }
}

function finalizeSheetGeometry(sheet, kerf) {
  const cutRows = new Map()
  sheet.placements.forEach((piece) => {
    const key = piece.y.toFixed(9)
    const row = cutRows.get(key) || { y: piece.y, height: 0 }
    row.height = Math.max(row.height, piece.y + piece.height - row.y)
    cutRows.set(key, row)
  })
  const normalizeXCutRows = (node) => {
    if (node.cut?.axis === 'X') {
      const cut = node.cut
      const matchingRow = [...cutRows.values()].find((row) =>
        cut.start >= row.y - 1e-9 && cut.start <= row.y + row.height + 1e-9,
      )
      if (matchingRow) {
        cut.start = matchingRow.y
        cut.end = matchingRow.y + matchingRow.height
        cut.kerfGap.y = cut.start
        cut.kerfGap.height = cut.end - cut.start
      }
    }
    node.children?.forEach(normalizeXCutRows)
  }
  normalizeXCutRows(sheet.cutTree)
  const { cuts, offcuts } = summarizeCutTree(sheet.cutTree)
  const usableOffcuts = offcuts.filter((region) => region.width >= MIN_REMNANT_SIDE_M
    && region.height >= MIN_REMNANT_SIDE_M
    && region.area >= MIN_REMNANT_AREA_M2)
    .sort((left, right) => right.area - left.area
      || Math.min(right.width, right.height) - Math.min(left.width, left.height)
      || right.width - left.width
      || left.y - right.y
      || left.x - right.x)
  const largestRemnant = usableOffcuts[0]
  sheet.remnants = largestRemnant ? [{ ...largestRemnant, source: undefined }] : []
  sheet.offcutRegions = offcuts
  sheet.fragmentedOffcuts = largestRemnant
    ? offcuts.filter((region) => region !== largestRemnant)
    : offcuts
  sheet.kerfGaps = cuts.map((cut) => cut.kerfGap).filter((gap) => gap.width > 0 && gap.height > 0)
  sheet.kerfArea = Math.min(
    sheet.kerfGaps.reduce((sum, gap) => sum + gap.width * gap.height, 0),
    Math.max(0, sheet.width * sheet.height - sheet.placements.reduce((sum, piece) => sum + piece.width * piece.height, 0)),
  )
  const rows = new Map()
  sheet.placements.forEach((piece) => {
    const key = piece.y.toFixed(9)
    const row = rows.get(key) || { x: 0, y: piece.y, height: 0, placements: [] }
    row.x = Math.max(row.x, piece.x + piece.width + kerf)
    row.height = Math.max(row.height, piece.height)
    row.placements.push(piece)
    rows.set(key, row)
  })
  sheet.rows = [...rows.values()].sort((left, right) => left.y - right.y)
  return sheet
}

function createRegion(x, y, width, height, depth = 0) {
  return { x, y, width, height, depth, children: null, placement: null, cut: null }
}

function splitDimensions(region, option, kerf, splitOrder) {
  const gapX = Math.max(0, region.width - option.width)
  const gapY = Math.max(0, region.height - option.height)
  const canSplit = (gap) => gap <= 1e-9 || gap >= kerf - 1e-9
  if (!canSplit(gapX) || !canSplit(gapY)) return null
  const rightWidth = gapX > 1e-9 ? Math.max(0, gapX - kerf) : 0
  const bottomHeight = gapY > 1e-9 ? Math.max(0, gapY - kerf) : 0
  const rightArea = splitOrder === 'horizontal'
    ? rightWidth * option.height
    : rightWidth * region.height
  const bottomArea = splitOrder === 'horizontal'
    ? region.width * bottomHeight
    : option.width * bottomHeight
  return {
    gapX,
    gapY,
    rightWidth,
    bottomHeight,
    residualAreas: [rightArea, bottomArea].filter((area) => area > 1e-9),
    largestResidualArea: Math.max(rightArea, bottomArea),
    residualArea: rightArea + bottomArea,
  }
}

function comparePlacementCandidates(left, right, strategy) {
  const areaWaste = (item) => item.region.width * item.region.height - item.option.width * item.option.height
  const shortSideWaste = (item) => Math.min(item.dimensions.gapX, item.dimensions.gapY)
  const longSideWaste = (item) => Math.max(item.dimensions.gapX, item.dimensions.gapY)
  const comparisons = strategy === 0
    ? [() => areaWaste(left) - areaWaste(right), () => right.dimensions.largestResidualArea - left.dimensions.largestResidualArea]
    : strategy === 1
      ? [() => shortSideWaste(left) - shortSideWaste(right), () => areaWaste(left) - areaWaste(right)]
      : strategy === 2
        ? [() => longSideWaste(left) - longSideWaste(right), () => areaWaste(left) - areaWaste(right)]
        : [() => right.dimensions.largestResidualArea - left.dimensions.largestResidualArea, () => areaWaste(left) - areaWaste(right)]
  for (const compare of comparisons) {
    const difference = compare()
    if (Math.abs(difference) > 1e-9) return difference
  }
  return left.region.y - right.region.y
    || left.region.x - right.region.x
    || Number(left.option.rotated) - Number(right.option.rotated)
    || (left.splitOrder === 'horizontal' ? -1 : 1)
}

function planPlacement(parts, width, height, kerf, sheetIndex, order, rotationPreference, strategy) {
  const root = createRegion(0, 0, width, height)
  const placements = []
  const remainingParts = []

  order.forEach((part) => {
    const candidates = []
    findLeaves(root).forEach((region) => {
      orientationsFor(part, rotationPreference).forEach((option) => {
        if (option.width > region.width + 1e-9 || option.height > region.height + 1e-9) return
        for (const splitOrder of ['horizontal', 'vertical']) {
          const dimensions = splitDimensions(region, option, kerf, splitOrder)
          if (dimensions) candidates.push({ region, option, splitOrder, dimensions })
        }
      })
    })
    candidates.sort((left, right) => comparePlacementCandidates(left, right, strategy))
    const selected = candidates[0]
    if (!selected) {
      remainingParts.push(part)
      return
    }

    const { region, option, splitOrder, dimensions } = selected
    const placement = {
      ...part,
      x: region.x,
      y: region.y,
      width: option.width,
      height: option.height,
      rotated: option.rotated,
      sheetIndex,
    }
    placements.push(placement)
    const reference = part.name || part.id
    const pieceResult = `${Math.round(option.width * 1000)} × ${Math.round(option.height * 1000)} mm · ${reference}`
    const makeBottomRegion = (parent) => createRegion(
      region.x,
      region.y + option.height + kerf,
      parent.width,
      dimensions.bottomHeight,
      parent.depth + 1,
    )
    const makeRightRegion = (parent) => createRegion(
      parent.x + option.width + kerf,
      parent.y,
      dimensions.rightWidth,
      parent.height,
      parent.depth + 1,
    )
    const canSplitX = dimensions.gapX > 1e-9
    const canSplitY = dimensions.gapY > 1e-9
    const cutY = (node, stage) => {
      const position = node.y + option.height + kerf / 2
      const remainder = dimensions.bottomHeight
      return createCut(
        'Y', node, position, kerf, stage, reference,
        `${Math.round(node.width * 1000)} × ${Math.round(option.height * 1000)} mm · faixa de trabalho`,
        remainder > 0
          ? `Sobra inferior em X${Math.round(node.x * 1000)}/Y${Math.round((node.y + option.height + kerf) * 1000)}: ${Math.round(node.width * 1000)} × ${Math.round(remainder * 1000)} mm`
          : 'Sem sobra inferior',
      )
    }
    const cutX = (node, stage, activeHeight) => {
      const position = node.x + option.width + kerf / 2
      const remainder = dimensions.rightWidth
      return createCut(
        'X', node, position, kerf, stage, reference,
        `${Math.round(option.width * 1000)} × ${Math.round(activeHeight * 1000)} mm · faixa destacada`,
        remainder > 0
          ? `Sobra lateral em X${Math.round((node.x + option.width + kerf) * 1000)}/Y${Math.round(node.y * 1000)}: ${Math.round(remainder * 1000)} × ${Math.round(activeHeight * 1000)} mm`
          : 'Sem sobra lateral',
      )
    }

    if (splitOrder === 'horizontal') {
      let upper = region
      if (canSplitY) {
        region.cut = cutY(region, region.depth + 1)
        const bottom = makeBottomRegion(region)
        upper = createRegion(region.x, region.y, region.width, option.height, region.depth + 1)
        region.children = [upper, bottom]
      }
      if (canSplitX) {
        upper.cut = cutX(upper, upper.depth + 1, option.height)
        upper.children = [
          createRegion(upper.x, upper.y, option.width, option.height, upper.depth + 1),
          makeRightRegion(upper),
        ]
        upper.children[0].placement = placement
      } else {
        upper.placement = placement
      }
    } else {
      let left = region
      if (canSplitX) {
        region.cut = cutX(region, region.depth + 1, region.height)
        const right = makeRightRegion(region)
        left = createRegion(region.x, region.y, option.width, region.height, region.depth + 1)
        region.children = [left, right]
      }
      if (canSplitY) {
        left.cut = cutY(left, left.depth + 1)
        left.children = [
          createRegion(left.x, left.y, option.width, option.height, left.depth + 1),
          makeBottomRegion(left),
        ]
        left.children[0].placement = placement
      } else {
        left.placement = placement
      }
    }
  })

  if (!placements.length) return { sheet: null, remainingParts }
  const sheet = createSheet(width, height, sheetIndex)
  sheet.placements = placements
  sheet.cutTree = root
  finalizeSheetGeometry(sheet, kerf)
  return { sheet, remainingParts }
}

function packSingleSheet(parts, width, height, kerf, sheetDetails = {}) {
  const candidates = packingOrders(parts).flatMap(({ parts: order, preferRotated }, orderIndex) => {
    const result = planPlacement(
      parts,
      width,
      height,
      kerf,
      sheetDetails.index ?? 0,
      order,
      preferRotated,
      orderIndex % 4,
    )
    return [result]
  })
  candidates.sort((left, right) => {
    const leftArea = left.sheet?.placements.reduce((sum, piece) => sum + piece.width * piece.height, 0) || 0
    const rightArea = right.sheet?.placements.reduce((sum, piece) => sum + piece.width * piece.height, 0) || 0
    if (Math.abs(rightArea - leftArea) > 1e-9) return rightArea - leftArea
    const leftRemnant = left.sheet?.remnants[0]?.area || 0
    const rightRemnant = right.sheet?.remnants[0]?.area || 0
    if (Math.abs(rightRemnant - leftRemnant) > 1e-9) return rightRemnant - leftRemnant
    const leftFragments = left.sheet?.fragmentedOffcuts.length || 0
    const rightFragments = right.sheet?.fragmentedOffcuts.length || 0
    if (leftFragments !== rightFragments) return leftFragments - rightFragments
    return (left.sheet?.placements.length || 0) - (right.sheet?.placements.length || 0)
  })
  const best = candidates[0] || { sheet: null, remainingParts: parts }
  if (best.sheet) Object.assign(best.sheet, sheetDetails, { kerf })
  return best
}

function packParts(parts, width, height, kerf, sheetIndex = 0) {
  let remainingParts = parts
  const sheets = []
  for (let index = 0; index < 1000 && remainingParts.length; index += 1) {
    const result = packSingleSheet(remainingParts, width, height, kerf, { index: sheetIndex + index, sourceType: 'estimated' })
    if (!result.sheet) break
    sheets.push(result.sheet)
    remainingParts = result.remainingParts
  }
  return { sheets, oversizedParts: remainingParts }
}

function availablePhysicalSlabs(inventory, materialId) {
  return inventory
    .filter((item) => item.type === 'Chapa'
      && String(item.materialId) === String(materialId)
      && positive(item.quantity) > 0
      && positive(item.length) > 0
      && positive(item.width) > 0)
    .flatMap((item) => Array.from(
      { length: Math.min(500, Math.trunc(positive(item.quantity))) },
      (_, index) => ({
        inventoryId: String(item.id),
        unitIndex: index + 1,
        width: positive(item.length),
        height: positive(item.width),
        location: item.location || '',
        lotName: item.name || '',
      }),
    ))
    .sort((left, right) => left.width * left.height - right.width * right.height
      || left.inventoryId.localeCompare(right.inventoryId)
      || left.unitIndex - right.unitIndex)
}

function packAgainstPhysicalStock(parts, stockSlabs, fallbackWidth, fallbackHeight, kerf) {
  let remainingParts = [...parts]
  const sheets = []

  stockSlabs.forEach((stockSlab) => {
    if (!remainingParts.length) return
    const result = packSingleSheet(remainingParts, stockSlab.width, stockSlab.height, kerf, {
      index: sheets.length,
      sourceType: 'inventory',
      stockItemId: stockSlab.inventoryId,
      stockUnitIndex: stockSlab.unitIndex,
      stockLocation: stockSlab.location,
      stockLotName: stockSlab.lotName,
    })
    if (!result.sheet) return
    sheets.push(result.sheet)
    remainingParts = result.remainingParts
  })

  const estimate = fallbackWidth > 0 && fallbackHeight > 0
    ? packParts(remainingParts, fallbackWidth, fallbackHeight, kerf, sheets.length)
    : { sheets: [], oversizedParts: remainingParts }

  return {
    sheets: [...sheets, ...estimate.sheets],
    oversizedParts: estimate.oversizedParts,
  }
}

export function buildNestingPlans(quote, materials = [], inventory = [], kerf = DEFAULT_KERF_M, reservedSlabs = null) {
  const pieces = flattenQuote(quote)
  const materialIds = [...new Set(pieces.map((piece) => String(piece.materialId ?? piece.slabId ?? '')).filter(Boolean))]
  return materialIds.map((materialId) => {
    const material = materials.find((item) => String(item.id) === materialId)
    const matchingPieces = pieces.filter((piece) => String(piece.materialId ?? piece.slabId ?? '') === materialId)
    const expanded = partsForMaterial(matchingPieces, material || {})
    const availableStockSlabs = availablePhysicalSlabs(inventory, materialId)
    const stockSlabs = reservedSlabs
      ? availableStockSlabs.filter((slab) => {
        const reservedQuantity = positive(reservedSlabs[slab.inventoryId])
        return slab.unitIndex <= reservedQuantity
      })
      : availableStockSlabs
    const width = positive(material?.slabLength) || positive(stockSlabs[0]?.width)
    const height = positive(material?.slabWidth) || positive(stockSlabs[0]?.height)
    const layout = packAgainstPhysicalStock(expanded.parts, stockSlabs, width, height, positive(kerf))
    const usedArea = layout.sheets.reduce((sum, sheet) => sum + sheet.placements.reduce((subtotal, part) => subtotal + part.width * part.height, 0), 0)
    const reusableArea = layout.sheets.reduce((sum, sheet) => sum + sheet.remnants.reduce((subtotal, remnant) => subtotal + remnant.area, 0), 0)
    const kerfArea = layout.sheets.reduce((sum, sheet) => sum + positive(sheet.kerfArea), 0)
    const totalSheetArea = layout.sheets.reduce((sum, sheet) => sum + sheet.width * sheet.height, 0)
    const wasteArea = Math.max(0, totalSheetArea - usedArea - reusableArea)
    const signature = JSON.stringify({
      materialId,
      kerf,
      sheets: layout.sheets.map((sheet) => [
        sheet.sourceType,
        sheet.stockItemId || '',
        sheet.stockUnitIndex || 0,
        sheet.width,
        sheet.height,
      ]),
      parts: expanded.parts.map(({ id, width: partWidth, height: partHeight }) => [id, partWidth, partHeight]),
      remnants: layout.sheets.flatMap((sheet) => sheet.remnants.map((item) => [sheet.index, item.x, item.y, item.width, item.height])),
    })

    return {
      id: `nest-${hash(signature)}`,
      materialId,
      materialName: material?.name || 'Material sem nome',
      width,
      height,
      kerf: positive(kerf),
      sheets: layout.sheets,
      oversizedParts: [...layout.oversizedParts, ...expanded.quantityOverflow],
      remnantPieces: expanded.remnantPieces,
      sheetArea: totalSheetArea,
      totalSheetArea,
      usedArea,
      reusableArea,
      fragmentedOffcutArea: layout.sheets.reduce((sum, sheet) => sum
        + Math.max(0,
          sheet.offcutRegions.reduce((subtotal, region) => subtotal + region.area, 0)
          - (sheet.remnants[0]?.area || 0)), 0),
      kerfArea,
      wasteArea,
      usefulPct: totalSheetArea ? usedArea / totalSheetArea * 100 : 0,
      remnantPct: totalSheetArea ? reusableArea / totalSheetArea * 100 : 0,
      wastePct: totalSheetArea ? wasteArea / totalSheetArea * 100 : 0,
      requiredSheets: layout.sheets.length,
      availableSheets: availableStockSlabs.length,
      selectedSheets: layout.sheets.filter((sheet) => sheet.sourceType === 'inventory').length,
      generatedRemnants: layout.sheets.filter((sheet) => sheet.sourceType === 'inventory').flatMap((sheet) => sheet.remnants.map((remnant, index) => ({
        ...remnant,
        materialId,
        length: remnant.width,
        width: remnant.height,
        sourceSlab: sheet.index + 1,
        sourceStockId: sheet.stockItemId,
        sourceStockUnit: sheet.stockUnitIndex,
        sourceIndex: index + 1,
        location: `Sobra do plano ${quote?.id || ''} · chapa ${sheet.stockUnitIndex || sheet.index + 1}${sheet.stockLocation ? ` · ${sheet.stockLocation}` : ''}`,
      }))),
    }
  })
}

export function getQuoteSlabReservations(quote, materials = [], inventory = []) {
  const reservations = {}
  const shortages = []
  const plans = buildNestingPlans(quote, materials, inventory)
  plans.forEach((plan) => {
    if (plan.oversizedParts.length > 0) {
      shortages.push({
        materialId: plan.materialId,
        materialName: plan.materialName,
        quantity: plan.oversizedParts.reduce((sum, piece) => sum + (piece.quantity || 1), 0),
        reason: plan.oversizedParts.map((piece) => piece.reason || `${piece.name} não cabe nas dimensões registradas da chapa`).join('; '),
      })
    }
    plan.sheets.filter((sheet) => sheet.sourceType === 'inventory').forEach((sheet) => {
      const id = String(sheet.stockItemId)
      reservations[id] = (reservations[id] || 0) + 1
    })
    const remaining = plan.requiredSheets - plan.selectedSheets
    if (remaining > 0) shortages.push({ materialId: plan.materialId, materialName: plan.materialName, quantity: remaining })
  })
  return { reservations, shortages }
}

export function canReserveSlabs(inventory, requested, previous = {}) {
  return Object.entries(requested).every(([id, quantity]) => {
    const slab = inventory.find((item) => item.type === 'Chapa' && String(item.id) === id)
    return slab && positive(slab.quantity) + positive(previous[id]) >= quantity
  })
}

export function reconcileSlabInventory(inventory, previous = {}, next = {}) {
  return inventory.map((item) => {
    if (item.type !== 'Chapa') return item
    const id = String(item.id)
    const quantity = positive(item.quantity) + positive(previous[id]) - positive(next[id])
    return { ...item, quantity: Math.max(0, quantity) }
  })
}

export function adjustMaterialStockForSlabs(materials, inventory, previous = {}, next = {}) {
  const changes = {}
  Object.entries(previous).forEach(([id, quantity]) => {
    const item = inventory.find((entry) => entry.type === 'Chapa' && String(entry.id) === id)
    if (item) changes[String(item.materialId)] = (changes[String(item.materialId)] || 0) + positive(quantity)
  })
  Object.entries(next).forEach(([id, quantity]) => {
    const item = inventory.find((entry) => entry.type === 'Chapa' && String(entry.id) === id)
    if (item) changes[String(item.materialId)] = (changes[String(item.materialId)] || 0) - positive(quantity)
  })
  return materials.map((material) => ({
    ...material,
    stock: Math.max(0, positive(material.stock) + (changes[String(material.id)] || 0)),
  }))
}

function escapeMarkup(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character])
}

function formatMillimeters(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })
}

function formatCutMillimeters(value) {
  return Math.round(Number(value || 0)).toLocaleString('pt-BR')
}

function uniqueStops(values) {
  return values
    .filter(Number.isFinite)
    .sort((left, right) => left - right)
    .reduce((stops, position) => {
      if (!stops.length || Math.abs(stops[stops.length - 1] - position) > 0.0005) stops.push(position)
      return stops
    }, [])
}

export function getNestingCutStops(sheet) {
  const elements = [
    ...sheet.placements.map((piece, index) => ({
      id: `P${String(index + 1).padStart(2, '0')}`,
      name: piece.name,
      type: 'piece',
      piece,
      x: piece.x,
      y: piece.y,
      width: piece.width,
      height: piece.height,
    })),
    ...sheet.remnants.map((remnant, index) => ({
      id: `R${String(index + 1).padStart(2, '0')}`,
      name: 'Sobra reaproveitável',
      type: 'remnant',
      remnant,
      x: remnant.x,
      y: remnant.y,
      width: remnant.width,
      height: remnant.height,
    })),
  ].sort((left, right) => left.y - right.y || left.x - right.x)
  const referenceCounts = { piece: 0, remnant: 0 }
  return elements.map((item, index) => {
    referenceCounts[item.type] += 1
    const sameRow = elements.filter((candidate) => candidate !== item && Math.abs(candidate.y - item.y) < 1e-9)
    const nextInRow = sameRow
      .filter((candidate) => candidate.x > item.x)
      .sort((left, right) => left.x - right.x)[0]
    const nextRow = elements
      .filter((candidate) => candidate.y > item.y + 1e-9)
      .sort((left, right) => left.y - right.y)[0]
    const xEnd = item.x + item.width
    const yEnd = item.y + item.height
    return {
      ...item,
      id: `${item.type === 'piece' ? 'P' : 'R'}${String(referenceCounts[item.type]).padStart(2, '0')}`,
      sequence: index + 1,
      widthMm: Math.round(item.width * 1000),
      heightMm: Math.round(item.height * 1000),
      xStartMm: Math.round(item.x * 1000),
      xEndMm: Math.round(xEnd * 1000),
      xAdvanceMm: Math.round(item.width * 1000),
      xGapToNextMm: nextInRow ? Math.max(0, Math.round((nextInRow.x - xEnd) * 1000)) : 0,
      yStartMm: Math.round(item.y * 1000),
      yEndMm: Math.round(yEnd * 1000),
      yAdvanceMm: Math.round(item.height * 1000),
      yGapToNextMm: nextRow ? Math.max(0, Math.round((nextRow.y - yEnd) * 1000)) : 0,
    }
  })
}

export function getManualCutSequence(sheet) {
  if (!sheet?.cutTree) return []
  const toMillimeters = (value) => Math.round(value * 1000 + 1e-7)
  const cuts = []
  const visit = (node) => {
    if (node.cut) {
      cuts.push({
        ...node.cut,
        sequence: cuts.length + 1,
        positionMm: toMillimeters(node.cut.position),
        startMm: toMillimeters(node.cut.start),
        endMm: toMillimeters(node.cut.end),
        activeStartMm: toMillimeters(node.cut.activeStart),
        activeEndMm: toMillimeters(node.cut.activeEnd),
      })
    }
    node.children?.forEach(visit)
  }
  visit(sheet.cutTree)
  return cuts
}

export function buildNestingSheetSvgMarkup(sheet) {
  if (!sheet?.width || !sheet?.height) return ''

  const drawingWidth = 1000
  const drawingHeight = drawingWidth * sheet.height / sheet.width
  const offsetX = 170
  const offsetY = 160
  const viewWidth = drawingWidth + offsetX + 45
  const viewHeight = drawingHeight + offsetY + 65
  const scaledX = (value) => offsetX + value / sheet.width * drawingWidth
  const scaledY = (value) => offsetY + value / sheet.height * drawingHeight
  const scaledWidth = (value) => value / sheet.width * drawingWidth
  const scaledHeight = (value) => value / sheet.height * drawingHeight
  const cutStops = getNestingCutStops(sheet)
  const xStops = uniqueStops(cutStops.flatMap((item) => [item.x, item.x + item.width]))
  const yStops = uniqueStops(cutStops.flatMap((item) => [item.y, item.y + item.height]))
  const visibleStops = (stops, scale) => {
    let lastLabeledPixel = Number.NEGATIVE_INFINITY
    return stops.map((position, index) => {
      const pixel = position * scale
      const isLast = index === stops.length - 1
      const showLabel = index === 0 || isLast || pixel - lastLabeledPixel >= 100
      if (showLabel) lastLabeledPixel = pixel
      return { position, showLabel }
    })
  }
  const horizontalStops = visibleStops(xStops, drawingWidth / sheet.width)
  const verticalStops = visibleStops(yStops, drawingHeight / sheet.height)
  const horizontalSegments = xStops.slice(1).map((position, index) => ({
    start: xStops[index],
    end: position,
    midpoint: (xStops[index] + position) / 2,
    deltaMm: Math.round((position - xStops[index]) * 1000),
    pixelLength: (position - xStops[index]) * drawingWidth / sheet.width,
  })).filter((segment) => segment.pixelLength >= 48)
  const verticalSegments = yStops.slice(1).map((position, index) => ({
    start: yStops[index],
    end: position,
    midpoint: (yStops[index] + position) / 2,
    deltaMm: Math.round((position - yStops[index]) * 1000),
    pixelLength: (position - yStops[index]) * drawingHeight / sheet.height,
  })).filter((segment) => segment.pixelLength >= 42)
  const pieceLabels = new Map(cutStops.filter((item) => item.type === 'piece').map((item) => [item.piece.id, item.id]))
  const remnantLabels = new Map(cutStops.filter((item) => item.type === 'remnant').map((item) => [
    `${item.x}:${item.y}:${item.width}:${item.height}`,
    item.id,
  ]))
  const stopDimensions = `
    <g fill="none" stroke="#65716a" stroke-width="1">
      <path d="M${offsetX} ${offsetY - 43}H${offsetX + drawingWidth}"/>
      ${horizontalStops.map(({ position }) => `<path d="M${scaledX(position)} ${offsetY - 47}V${offsetY - 39}"/>`).join('')}
      ${horizontalSegments.map((segment) => `<path d="M${scaledX(segment.start) + 3} ${offsetY - 43}H${scaledX(segment.end) - 3}" stroke="#48564d" marker-start="url(#dimension-tick)" marker-end="url(#dimension-tick)"/>`).join('')}
      <path d="M${offsetX - 43} ${offsetY}V${offsetY + drawingHeight}"/>
      ${verticalStops.map(({ position }) => `<path d="M${offsetX - 47} ${scaledY(position)}H${offsetX - 39}"/>`).join('')}
      ${verticalSegments.map((segment) => `<path d="M${offsetX - 43} ${scaledY(segment.start) + 3}V${scaledY(segment.end) - 3}" stroke="#48564d" marker-start="url(#dimension-tick)" marker-end="url(#dimension-tick)"/>`).join('')}
    </g>
    <g fill="#47534b" font-family="DM Sans,Arial,sans-serif" font-size="12">
      ${horizontalStops.filter((stop) => stop.showLabel).map(({ position }, index, labeledStops) => {
        const anchor = index === 0 ? 'start' : index === labeledStops.length - 1 ? 'end' : 'middle'
        return `<text x="${scaledX(position)}" y="${offsetY - 28}" text-anchor="${anchor}">Σ ${formatCutMillimeters(position * 1000)}</text>`
      }).join('')}
      ${verticalStops.filter((stop) => stop.showLabel).map(({ position }) => `<text x="${offsetX - 53}" y="${scaledY(position) + 3}" text-anchor="end">Σ ${formatCutMillimeters(position * 1000)}</text>`).join('')}
      ${horizontalSegments.map((segment) => `<text x="${scaledX(segment.midpoint)}" y="${offsetY - 48}" text-anchor="middle" font-size="11">Δ ${formatCutMillimeters(segment.deltaMm)}</text>`).join('')}
      ${verticalSegments.map((segment) => `<text x="${offsetX - 48}" y="${scaledY(segment.midpoint) + 3}" text-anchor="end" font-size="11">Δ ${formatCutMillimeters(segment.deltaMm)}</text>`).join('')}
    </g>`
  const pieces = sheet.placements.map((piece, index) => {
    const x = scaledX(piece.x)
    const y = scaledY(piece.y)
    const width = scaledWidth(piece.width)
    const height = scaledHeight(piece.height)
    const label = pieceLabels.get(piece.id) || `P${String(index + 1).padStart(2, '0')}`
    const pieceName = String(piece.pieceName || piece.name || 'Peça')
    const dimensionsMm = `${formatCutMillimeters(piece.width * 1000)} × ${formatCutMillimeters(piece.height * 1000)} mm`
    const title = `${label} · ${pieceName} · ${dimensionsMm}`
    const labelFontSize = Math.max(6, Math.min(12, width / 10 + 2, height / 3 + 2))
    const showDetail = width >= 105 && height >= 36
    const maxNameLength = Math.max(3, Math.floor((width - 16) / (labelFontSize * 0.6)) - label.length - 3)
    const shortName = pieceName.length > maxNameLength ? `${pieceName.slice(0, maxNameLength - 1)}…` : pieceName
    const labelMarkup = `<g fill="#17211d" font-family="DM Sans,Arial,sans-serif" text-anchor="middle"><rect x="${x + 2}" y="${y + height / 2 - (showDetail ? 18 : 8)}" width="${Math.max(0, width - 4)}" height="${showDetail ? 36 : 16}" rx="3" fill="#ffffff" fill-opacity=".94"/><text x="${x + width / 2}" y="${y + height / 2 + 3 - (showDetail ? 10 : 0)}" font-size="${labelFontSize}" font-weight="700">${label}${showDetail ? ` · ${escapeMarkup(shortName)}` : ''}</text>${showDetail ? `<text x="${x + width / 2}" y="${y + height / 2 + 12}" font-size="${labelFontSize}" font-weight="600">${dimensionsMm}</text>` : ''}</g>`
    const verticalGrain = /largura|vertical|eixo y/i.test(piece.grainDirection || '')
    const grainMarkup = piece.grainLocked && width >= 130 && height >= 52
      ? verticalGrain
        ? `<g><path d="M${x + width - 32} ${y + height / 2 + 18}V${y + height / 2 - 18}" stroke="#285d43" stroke-width="3" marker-end="url(#grain-arrow)"/><text x="${x + width - 22}" y="${y + height / 2 + 4}" font-family="DM Sans,Arial,sans-serif" font-size="12" font-weight="700" fill="#285d43">VEIO</text></g>`
        : `<g><path d="M${x + width / 2 + 42} ${y + 22}H${x + width / 2 + 76}" stroke="#285d43" stroke-width="3" marker-end="url(#grain-arrow)"/><text x="${x + width / 2 + 35}" y="${y + 26}" text-anchor="end" font-family="DM Sans,Arial,sans-serif" font-size="12" font-weight="700" fill="#285d43">VEIO</text></g>`
      : ''
    const edgeNames = ['Frente', 'Lado esquerdo', 'Lado direito', 'Fundo']
    const edgeColors = { Frente: '#c2410c', 'Lado esquerdo': '#7c3aed', 'Lado direito': '#0891b2', Fundo: '#be185d' }
    const rotatedEdgeNames = {
      Frente: 'Lado esquerdo',
      'Lado esquerdo': 'Fundo',
      'Lado direito': 'Frente',
      Fundo: 'Lado direito',
    }
    const edgeMarkup = edgeNames.flatMap((edgeName) => {
      const finish = piece.edgeFinishes?.[edgeName]
      if (!finish) return []
      const side = piece.rotated ? rotatedEdgeNames[edgeName] : edgeName
      const line = side === 'Frente'
        ? `M${x + 3} ${y + height - 4}H${x + width - 3}`
        : side === 'Fundo'
          ? `M${x + 3} ${y + 4}H${x + width - 3}`
          : side === 'Lado esquerdo'
            ? `M${x + 4} ${y + 3}V${y + height - 3}`
            : `M${x + width - 4} ${y + 3}V${y + height - 3}`
      const finishName = finish.name || finish.finish || 'Corte padrão / aparente'
      const isMiter = /esquadria|45/i.test(finishName)
      const dash = isMiter ? ' stroke-dasharray="9 5"' : ''
      return [`<g><title>${escapeMarkup(`${edgeName}: ${finishName}${piece.rotated ? ' · aresta após giro' : ''}`)}</title><path d="${line}" fill="none" stroke="${edgeColors[edgeName]}" stroke-width="7"${dash}/></g>`]
    }).join('')
    return `<g><title>${escapeMarkup(title)}</title><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${piece.color}" stroke="#24302d" stroke-width="1.5"/>${labelMarkup}${grainMarkup}${edgeMarkup}</g>`
  }).join('')
  const remnants = sheet.remnants.map((remnant, index) => {
    const x = scaledX(remnant.x)
    const y = scaledY(remnant.y)
    const width = scaledWidth(remnant.width)
    const height = scaledHeight(remnant.height)
    const label = remnantLabels.get(`${remnant.x}:${remnant.y}:${remnant.width}:${remnant.height}`) || `R${String(index + 1).padStart(2, '0')}`
    const title = `${label} · Sobra · ${formatMillimeters(remnant.width)} × ${formatMillimeters(remnant.height)} m`
    const labelFontSize = Math.max(6, Math.min(12, width / 10 + 2, height / 3 + 2))
    const showDetail = width >= 105 && height >= 36
    const labelMarkup = `<g fill="#1e40af" font-family="DM Sans,Arial,sans-serif" text-anchor="middle"><rect x="${x + 2}" y="${y + height / 2 - (showDetail ? 18 : 8)}" width="${Math.max(0, width - 4)}" height="${showDetail ? 36 : 16}" rx="3" fill="#fff" fill-opacity=".95"/><text x="${x + width / 2}" y="${y + height / 2 + 3 - (showDetail ? 10 : 0)}" font-size="${labelFontSize}" font-weight="700">${label}${showDetail ? ' · SOBRA' : ''}</text>${showDetail ? `<text x="${x + width / 2}" y="${y + height / 2 + 12}" font-size="${labelFontSize}" font-weight="600">${formatCutMillimeters(remnant.width * 1000)} × ${formatCutMillimeters(remnant.height * 1000)} mm</text>` : ''}</g>`
    return `<g><title>${escapeMarkup(title)}</title><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#dbeafe" stroke="#2563eb" stroke-width="1.5" stroke-dasharray="7 4"/>${labelMarkup}</g>`
  }).join('')
  const discardedOffcuts = (sheet.fragmentedOffcuts || []).map((region) => {
    const x = scaledX(region.x)
    const y = scaledY(region.y)
    const width = scaledWidth(region.width)
    const height = scaledHeight(region.height)
    const title = `Recorte não cadastrado como retalho · ${formatCutMillimeters(region.width * 1000)} × ${formatCutMillimeters(region.height * 1000)} mm`
    const labelMarkup = width >= 100 && height >= 34
      ? `<text x="${x + width / 2}" y="${y + height / 2 + 4}" fill="#92400e" font-family="DM Sans,Arial,sans-serif" font-size="11" font-weight="700" text-anchor="middle">RECORTE / DESCARTE</text>`
      : ''
    return `<g><title>${escapeMarkup(title)}</title><rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#fef3c7" fill-opacity=".72" stroke="#d97706" stroke-width="1" stroke-dasharray="4 3"/>${labelMarkup}</g>`
  }).join('')
  const right = offsetX + drawingWidth
  const bottom = offsetY + drawingHeight
  const dimensions = `
    <g fill="none" stroke="#56615b" stroke-width="1">
      <path d="M${offsetX} ${offsetY - 53}V${offsetY - 96} M${right} ${offsetY - 53}V${offsetY - 96} M${offsetX} ${offsetY - 88}H${right}"/>
      <path d="M${offsetX - 50} ${offsetY}H${offsetX - 99} M${offsetX - 50} ${bottom}H${offsetX - 99} M${offsetX - 88} ${offsetY}V${bottom}"/>
    </g>
    <g stroke="#56615b" stroke-width="1.5">
      <path d="M${offsetX - 4} ${offsetY - 92}l8 8 M${right - 4} ${offsetY - 92}l8 8"/>
      <path d="M${offsetX - 92} ${offsetY - 4}l8 8 M${offsetX - 92} ${bottom - 4}l8 8"/>
    </g>
    <g fill="#34413a" font-family="DM Sans,Arial,sans-serif" font-size="13" font-weight="700">
      <text x="${offsetX + drawingWidth / 2}" y="${offsetY - 103}" text-anchor="middle">${formatCutMillimeters(sheet.width * 1000)} mm</text>
      <text x="${offsetX - 112}" y="${offsetY + drawingHeight / 2}" text-anchor="middle" transform="rotate(-90 ${offsetX - 112} ${offsetY + drawingHeight / 2})">${formatCutMillimeters(sheet.height * 1000)} mm</text>
      <text x="${offsetX}" y="${bottom + 26}" font-size="12" font-weight="400">Origem X0 / Y0 · canto superior esquerdo</text>
    </g>`

  const kerfLines = (sheet.kerfGaps || []).map((gap) => {
    const x = scaledX(gap.x)
    const y = scaledY(gap.y)
    const width = scaledWidth(gap.width)
    const height = scaledHeight(gap.height)
    const path = gap.axis === 'X'
      ? `M${x + width / 2} ${y}V${y + height}`
      : `M${x} ${y + height / 2}H${x + width}`
    return `<g><title>Faixa consumida pelo disco / kerf ${formatCutMillimeters((sheet.kerf || 0) * 1000)} mm</title><path d="${path}" fill="none" stroke="#dc2626" stroke-width="2.5" stroke-dasharray="5 4"/></g>`
  }).join('')
  const grainMarker = '<defs><marker id="grain-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#285d43"/></marker><marker id="dimension-tick" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M1,5 L5,1" fill="none" stroke="#48564d" stroke-width="1"/></marker></defs>'
  return `<svg viewBox="0 0 ${viewWidth} ${viewHeight}" role="img" aria-label="Plano cotado da chapa ${sheet.index + 1}" xmlns="http://www.w3.org/2000/svg">${grainMarker}<rect x="${offsetX}" y="${offsetY}" width="${drawingWidth}" height="${drawingHeight}" fill="#f5f5f4" stroke="#25302b" stroke-width="3"/>${dimensions}${stopDimensions}${kerfLines}${discardedOffcuts}${pieces}${remnants}</svg>`
}

export function buildNestingSvgMarkup(plan) {
  if (!plan.width || !plan.height) return '<p>Cadastre as dimensões da chapa no catálogo para gerar o plano.</p>'
  if (!plan.sheets.length) return '<p>Nenhuma peça pôde ser posicionada nesta chapa.</p>'
  const sheetsMarkup = plan.sheets.map((sheet) => {
    const rows = getNestingCutStops(sheet)
    const manualCuts = getManualCutSequence(sheet)
    const cutRows = rows.map((row) => {
      const edgeMarkup = row.piece
        ? Object.entries(row.piece.edgeFinishes || {}).map(([edge, finish]) => `${escapeMarkup(edge)}: ${escapeMarkup(finish.name || finish.finish || 'Corte padrão / aparente')}`).join('<br/>')
        : 'Retalho reaproveitável'
      const orientation = row.piece?.rotated ? ' · girada' : ''
      return `<tr><td>${String(row.sequence).padStart(2, '0')}</td><td>${row.id}</td><td>${escapeMarkup(row.name)}${orientation}${row.piece?.grainLocked ? '<br/><b>Veio: respeitar direção →</b>' : ''}</td><td>${edgeMarkup}</td><td><b>${formatCutMillimeters(row.width * 1000)} × ${formatCutMillimeters(row.height * 1000)} mm</b></td><td>${formatMillimeters(row.width)} × ${formatMillimeters(row.height)} m</td><td>${row.xStartMm} → ${row.xEndMm} mm<br/><small>trecho ΔX: ${row.xAdvanceMm} mm${row.xGapToNextMm ? ` · folga: ${row.xGapToNextMm} mm` : ''}</small></td><td>${row.yStartMm} → ${row.yEndMm} mm<br/><small>trecho ΔY: ${row.yAdvanceMm} mm${row.yGapToNextMm ? ` · até próxima faixa: ${row.yGapToNextMm} mm` : ''}</small></td></tr>`
    }).join('')
    const sourceLabel = sheet.sourceType === 'inventory'
      ? `Estoque ${escapeMarkup(sheet.stockLotName || sheet.stockItemId)} · unidade ${sheet.stockUnitIndex}${sheet.stockLocation ? ` · ${escapeMarkup(sheet.stockLocation)}` : ''}`
      : 'Estimativa · chapa sem reserva no estoque'
    const manualCutRows = manualCuts.map((cut) => `<tr><td><strong>Corte ${String(cut.sequence).padStart(2, '0')}</strong></td><td>Etapa ${cut.stage}<br/>${escapeMarkup(cut.direction)}</td><td><strong>Eixo ${cut.axis}: ${cut.positionMm} mm</strong><br/><small>Área ativa · eixo ${cut.activeAxis}: ${cut.activeStartMm} → ${cut.activeEndMm} mm</small></td><td>${cut.axis === 'X' ? `Y ${cut.startMm} → ${cut.endMm} mm` : `X ${cut.startMm} → ${cut.endMm} mm`}</td><td>${escapeMarkup(cut.result)}</td><td>${escapeMarkup(cut.offcut)}</td></tr>`).join('')
    const manualSequence = manualCuts.length
      ? `<h4 class="manual-cut-title">Sequência guilhotinada · percurso completo na área ativa</h4><table class="manual-cut-list"><thead><tr><th>Ordem</th><th>Direção / etapa</th><th>Parada acumulada</th><th>Percurso passante</th><th>Peça / faixa resultante</th><th>Sobra após o corte</th></tr></thead><tbody>${manualCutRows}</tbody></table>`
      : '<p class="small">Não há cortes intermediários calculados para esta chapa; confira as dimensões físicas antes de liberar.</p>'
    return `<section class="nesting-sheet"><h3>Chapa ${sheet.index + 1} · ${formatCutMillimeters(sheet.width * 1000)} × ${formatCutMillimeters(sheet.height * 1000)} mm</h3><p class="small">${sourceLabel} · Kerf considerado: ${formatCutMillimeters((sheet.kerf || 0) * 1000)} mm</p>${buildNestingSheetSvgMarkup(sheet)}${manualSequence}<table class="nesting-cut-list"><thead><tr><th>Seq.</th><th>Ref.</th><th>Peça / sentido</th><th>Arestas acabadas</th><th>Cotas finais</th><th>Cotas</th><th>Parada X início → fim</th><th>Parada Y início → fim</th></tr></thead><tbody>${cutRows}</tbody></table></section>`
  }).join('')
  return `<div class="nesting-plans">${sheetsMarkup}</div>`
}
