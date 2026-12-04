import test from 'node:test'
import assert from 'node:assert/strict'
import {
  calculatePieceArea,
  calculateQuoteTotals,
  canReserveRemnants,
  reconcileRemnantInventory,
} from '../src/utils.js'
import { buildNestingPlans, getManualCutSequence } from '../src/utils/nesting.js'

test('piece area includes all enabled skirt and mirror sides plus loss', () => {
  const area = calculatePieceArea(2.4, 0.6, 2, 20, 0, 0, {
    skirts: {
      front: { enabled: true, heightCm: 10 },
      right: { enabled: true, heightCm: 10 },
    },
    mirrors: {
      back: { enabled: true, heightCm: 15 },
    },
  })

  assert.ok(Math.abs(area.areaUtil - 2.88) < 1e-9)
  assert.ok(Math.abs(area.materialArea - 4.2) < 1e-9)
  assert.ok(Math.abs(area.areaFaturada - 5.04) < 1e-9)
})

test('quote totals preserve automatic price and apply fixed discount', () => {
  const quote = {
    targetMarginPct: 25,
    partnerCommissionPct: 10,
    discountType: 'fixed',
    discountValue: 20,
    environments: [{ pieces: [{ length: 1, width: 1, quantity: 1, materialCostPerM2: 100 }] }],
  }
  const totals = calculateQuoteTotals(quote, { productiveHours: 1, fixedCosts: [] })

  assert.equal(totals.hasManualPriceOverride, false)
  assert.equal(totals.suggestedPrice, 100 / 0.75 / 0.9)
  assert.equal(totals.discountAmount, 20)
  assert.equal(totals.finalPrice, totals.calculatedFinalPrice)
})

test('manual price recalculates commission, card net and below-cost warning', () => {
  const quote = {
    targetMarginPct: 25,
    partnerCommissionPct: 10,
    discountType: 'percent',
    discountValue: 10,
    manualPriceOverride: 90,
    cardFeePct: 5,
    installments: 6,
    environments: [{ pieces: [{ length: 1, width: 1, quantity: 1, materialCostPerM2: 100 }] }],
  }
  const totals = calculateQuoteTotals(quote, { productiveHours: 1, fixedCosts: [] })

  assert.equal(totals.finalPrice, 90)
  assert.equal(totals.partnerCommission, 9)
  assert.equal(totals.cardNetAmount, 85.5)
  assert.equal(totals.isUnderCost, true)
  assert.equal(totals.manualPriceAdjustment, 90 - totals.calculatedFinalPrice)
})

test('safe price floor includes commission and card fee in the minimum margin', () => {
  const totals = calculateQuoteTotals({
    targetMarginPct: 25,
    partnerCommissionPct: 10,
    cardFeePct: 5,
    installments: 6,
    environments: [{ pieces: [{ length: 1, width: 1, quantity: 1, materialCostPerM2: 100 }] }],
  }, {
    productiveHours: 1,
    fixedCosts: [],
    minimumSafetyMarginPct: 15,
  })

  assert.equal(totals.canReachMinimumMargin, true)
  assert.equal(Math.round(totals.suggestedPrice * 100) / 100, 160)
  assert.equal(Math.round(totals.minHealthyPrice * 100) / 100, 139.86)
  assert.equal(Math.round(totals.maxHealthyDiscountAmount * 100) / 100, 20.14)
  assert.equal(Math.round(totals.netProfit * 100) / 100, Math.round((totals.netAfterCommission - totals.operatingCost - totals.cardFeeAmount) * 100) / 100)
  assert.equal(totals.isBelowMinimumMargin, false)
})

test('one installment is treated as cash and does not apply the card fee', () => {
  const totals = calculateQuoteTotals({
    installments: 1,
    cardFeePct: 5,
    environments: [{ pieces: [{ length: 1, width: 1, quantity: 1, materialCostPerM2: 100 }] }],
  }, { productiveHours: 1, fixedCosts: [] })

  assert.equal(totals.cardFeePct, 0)
  assert.equal(totals.cardFeeAmount, 0)
  assert.equal(totals.cardNetAmount, totals.finalPrice)
})

test('zero, invalid and excessive discount inputs are safely bounded', () => {
  const quote = {
    targetMarginPct: 25,
    discountType: 'percent',
    discountValue: 150,
    manualPriceOverride: 'not-a-price',
    environments: [{ pieces: [{ length: 1, width: 1, quantity: 1, materialCostPerM2: 100 }] }],
  }
  const totals = calculateQuoteTotals(quote, { productiveHours: 1, fixedCosts: [] })

  assert.equal(totals.hasManualPriceOverride, false)
  assert.equal(totals.discountAmount, totals.suggestedPrice)
  assert.equal(totals.finalPrice, 0)
  assert.equal(totals.isUnderCost, true)
})

test('remnant reservation validation and reconciliation preserve available stock', () => {
  const inventory = [{ id: 'remnant-1', type: 'Retalho', quantity: 5 }]

  assert.equal(canReserveRemnants(inventory, { 'remnant-1': 3 }), true)
  assert.equal(canReserveRemnants(inventory, { 'remnant-1': 6 }), false)
  assert.deepEqual(
    reconcileRemnantInventory(inventory, { 'remnant-1': 1 }, { 'remnant-1': 3 }),
    [{ id: 'remnant-1', type: 'Retalho', quantity: 3 }],
  )
})

test('nesting plan places all requested parts within the physical slab without overlap', () => {
  const plans = buildNestingPlans(
    {
      id: 'ORC-TEST',
      environments: [{ pieces: [{ id: 'piece-1', materialId: 'material-1', length: 1, width: 0.5, quantity: 2 }] }],
    },
    [{ id: 'material-1', name: 'Granito', slabLength: 3, slabWidth: 2 }],
    [{ id: 'slab-1', type: 'Chapa', materialId: 'material-1', length: 3, width: 2, quantity: 1 }],
  )

  assert.equal(plans.length, 1)
  assert.equal(plans[0].requiredSheets, 1)
  assert.equal(plans[0].sheets[0].placements.length, 2)
  assert.deepEqual(plans[0].oversizedParts, [])

  const placements = plans[0].sheets[0].placements
  for (const placement of placements) {
    assert.ok(placement.x >= 0 && placement.y >= 0)
    assert.ok(placement.x + placement.width <= plans[0].width)
    assert.ok(placement.y + placement.height <= plans[0].height)
  }
  for (let first = 0; first < placements.length; first += 1) {
    for (let second = first + 1; second < placements.length; second += 1) {
      const a = placements[first]
      const b = placements[second]
      const overlapX = a.x < b.x + b.width && a.x + a.width > b.x
      const overlapY = a.y < b.y + b.height && a.y + a.height > b.y
      assert.equal(overlapX && overlapY, false)
      const sameRow = Math.abs(a.y - b.y) < 1e-9
      const sameStrip = Math.abs(a.x - b.x) < 1e-9
      if (sameRow) assert.ok(a.x + a.width + plans[0].sheets[0].kerf <= b.x + 1e-9 || b.x + b.width + plans[0].sheets[0].kerf <= a.x + 1e-9)
      if (sameStrip) assert.ok(a.y + a.height + plans[0].sheets[0].kerf <= b.y + 1e-9 || b.y + b.height + plans[0].sheets[0].kerf <= a.y + 1e-9)
    }
  }
})

test('nesting rotates unconstrained pieces and respects disabled grain-direction values', () => {
  const quote = {
    id: 'ORC-ROT',
    environments: [{ pieces: [{ id: 'rotatable', materialId: 'material-1', length: 0.8, width: 1.2, quantity: 1 }] }],
  }
  const materials = [{ id: 'material-1', slabLength: 2, slabWidth: 1, bookmatch: false, grainDirection: 'off' }]
  const inventory = [{ id: 'slab-1', type: 'Chapa', materialId: 'material-1', length: 2, width: 1, quantity: 1 }]
  const plan = buildNestingPlans(quote, materials, inventory)[0]

  assert.equal(plan.oversizedParts.length, 0)
  assert.equal(plan.sheets[0].placements[0].rotated, true)
  assert.equal(plan.sheets[0].placements[0].width, 1.2)
  assert.equal(plan.sheets[0].placements[0].height, 0.8)
})

test('nesting never rotates a piece when grain or bookmatch is constrained', () => {
  const quote = {
    id: 'ORC-GRAIN',
    environments: [{ pieces: [{ id: 'locked', materialId: 'material-1', length: 0.8, width: 1.2, quantity: 1 }] }],
  }
  const materials = [{ id: 'material-1', slabLength: 2, slabWidth: 1, bookmatch: true }]
  const inventory = [{ id: 'slab-1', type: 'Chapa', materialId: 'material-1', length: 2, width: 1, quantity: 1 }]
  const plan = buildNestingPlans(quote, materials, inventory)[0]

  assert.equal(plan.sheets.length, 0)
  assert.equal(plan.oversizedParts.length, 1)
})

test('guillotine cut sequence traverses each active rectangle and gives dimensions and offcut destinations', () => {
  const plan = buildNestingPlans(
    {
      id: 'ORC-CUTS',
      environments: [{
        pieces: [
          { id: 'long', materialId: 'material-1', length: 1.3, width: 0.6, quantity: 1 },
          { id: 'short', materialId: 'material-1', length: 1.2, width: 0.3, quantity: 1 },
          { id: 'side', materialId: 'material-1', length: 0.5, width: 0.4, quantity: 1 },
        ],
      }],
    },
    [{ id: 'material-1', slabLength: 3.05, slabWidth: 1.85, bookmatch: true }],
    [{ id: 'slab-1', type: 'Chapa', materialId: 'material-1', length: 3.05, width: 1.85, quantity: 1 }],
    0.005,
  )[0]
  const sheet = plan.sheets[0]
  const cuts = getManualCutSequence(sheet)

  assert.ok(cuts.length > 0)
  assert.ok(cuts.some((cut) => cut.stage === 3), 'shorter parts must get a full-span guillotine trim cut')
  assert.deepEqual(cuts.map((cut) => cut.sequence), cuts.map((_, index) => index + 1))
  cuts.forEach((cut) => {
    assert.ok(cut.endMm > cut.startMm)
    assert.ok(cut.positionMm > 0)
    assert.ok(cut.result)
    assert.ok(cut.offcut)
    if (cut.axis === 'X') {
      assert.ok(cut.positionMm < sheet.width * 1000)
      assert.ok(cut.endMm <= sheet.height * 1000 + 1)
    } else {
      assert.ok(cut.positionMm < sheet.height * 1000)
      assert.ok(cut.endMm <= sheet.width * 1000 + 1)
    }
  })
})

test('each sheet registers only its largest eligible rectangular remnant', () => {
  const plan = buildNestingPlans(
    {
      id: 'ORC-REMNANT',
      environments: [{ pieces: [
        { id: 'first', materialId: 'material-1', length: 1.5, width: 0.8, quantity: 1 },
        { id: 'second', materialId: 'material-1', length: 1.5, width: 0.8, quantity: 1 },
        { id: 'third', materialId: 'material-1', length: 1.5, width: 0.8, quantity: 1 },
      ] }],
    },
    [{ id: 'material-1', slabLength: 2, slabWidth: 2, bookmatch: true }],
    [{ id: 'slab-1', type: 'Chapa', materialId: 'material-1', length: 2, width: 2, quantity: 1 }],
  )[0]

  plan.sheets.forEach((sheet) => {
    assert.ok(sheet.remnants.length <= 1)
    if (sheet.remnants.length) {
      const eligible = sheet.offcutRegions.filter((region) => region.width >= 0.2 && region.height >= 0.2 && region.area >= 0.25)
      assert.equal(sheet.remnants[0].area, Math.max(...eligible.map((region) => region.area)))
    }
  })
})

test('deterministic nesting scenarios preserve sheet bounds, kerf spacing and guillotine paths', () => {
  const dimensions = [
    [2.4, 0.62], [1.1, 0.45], [0.8, 0.3], [1.7, 0.58], [0.55, 0.2],
    [1.35, 0.72], [0.9, 0.4], [2.1, 0.35], [0.65, 0.65], [1.25, 0.28],
  ]

  for (let scenario = 0; scenario < 12; scenario += 1) {
    const pieces = dimensions.slice(0, 4 + scenario % dimensions.length).map(([length, width], index) => ({
      id: `s${scenario}-p${index}`,
      materialId: 'material-1',
      length: scenario % 2 ? width : length,
      width: scenario % 2 ? length : width,
      quantity: 1 + (scenario + index) % 2,
    }))
    const kerf = scenario % 2 ? 0.005 : 0.003
    const input = {
      id: `ORC-${scenario}`,
      environments: [{ pieces }],
    }
    const materials = [{ id: 'material-1', slabLength: 3.05, slabWidth: 1.85, bookmatch: scenario % 3 === 0 }]
    const first = buildNestingPlans(input, materials, [], kerf)[0]
    const second = buildNestingPlans(input, materials, [], kerf)[0]
    assert.deepEqual(first, second, `scenario ${scenario} should be deterministic`)

    first.sheets.forEach((sheet) => {
      const sortedRows = [...sheet.rows].sort((a, b) => a.y - b.y)
      assert.equal(sheet.remnants.length <= 1, true)
      sheet.placements.forEach((piece) => {
        assert.ok(piece.x >= -1e-9 && piece.y >= -1e-9)
        assert.ok(piece.x + piece.width <= sheet.width + 1e-9)
        assert.ok(piece.y + piece.height <= sheet.height + 1e-9)
      })
      sortedRows.forEach((row, index) => {
        const rowPieces = [...row.placements].sort((a, b) => a.x - b.x)
        rowPieces.forEach((piece, pieceIndex) => {
          assert.ok(Math.abs(piece.y - row.y) < 1e-9)
          if (pieceIndex > 0) {
            const previous = rowPieces[pieceIndex - 1]
            assert.ok(previous.x + previous.width + kerf <= piece.x + 1e-9)
          }
        })
        if (index > 0) {
          const previous = sortedRows[index - 1]
          const horizontallyOverlapping = previous.placements.some((previousPiece) =>
            row.placements.some((piece) =>
              previousPiece.x < piece.x + piece.width - 1e-9
              && piece.x < previousPiece.x + previousPiece.width - 1e-9))
          if (horizontallyOverlapping) {
            const previousBottom = previous.placements
              .filter((previousPiece) => row.placements.some((piece) =>
                previousPiece.x < piece.x + piece.width - 1e-9
                && piece.x < previousPiece.x + previousPiece.width - 1e-9))
              .reduce((maximum, piece) => Math.max(maximum, piece.y + piece.height), 0)
            assert.ok(previousBottom + kerf <= row.y + 1e-9, `scenario ${scenario} has overlapping rows`)
          }
        }
      })

      const cuts = getManualCutSequence(sheet)
      cuts.forEach((cut, index) => {
        assert.equal(cut.sequence, index + 1)
        assert.ok(cut.startMm < cut.endMm)
        if (cut.axis === 'X') {
          const row = sortedRows.find((candidate) => Math.round(candidate.y * 1000) === cut.startMm
            && Math.round((candidate.y + candidate.height) * 1000) === cut.endMm)
          assert.ok(row, `vertical cut ${cut.sequence} must cross a complete active strip`)
        } else if (cut.stage === 1) {
          assert.equal(cut.startMm, 0)
          assert.equal(cut.endMm, Math.round(sheet.width * 1000))
        } else {
          assert.ok(cut.startMm >= 0)
          assert.ok(cut.endMm <= Math.round(sheet.width * 1000) + 1)
        }
      })
    })
  }
})
