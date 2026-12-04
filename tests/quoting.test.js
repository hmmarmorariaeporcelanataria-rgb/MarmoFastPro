import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  currency,
  number,
  makeId,
  getQuoteRemnantReservations,
  canReserveRemnants,
  reconcileRemnantInventory,
  calculatePieceArea,
  calculatePieceCost,
  calculateQuoteTotals,
  getFixedCostRates,
  calculatePiece,
  calculateQuote,
} from '../src/utils.js'

const sampleMaterials = [
  { id: 'mat-1', name: 'Preto São Gabriel', costPerM2: 420, loss: 18, markup: 1.8 },
  { id: 'mat-3', name: 'Verde Ubatuba', costPerM2: 390, loss: 17, markup: 1.75 },
]

const sampleServices = [
  { id: 'srv-1', name: 'Corte reto', unit: 'ml', price: 28, cost: 12, category: 'Corte' },
  { id: 'srv-2', name: 'Furo para torneira', unit: 'un', price: 45, cost: 18, category: 'Acabamento' },
  { id: 'srv-4', name: 'Meia esquadria', unit: 'ml', price: 95, cost: 42, category: 'Acabamento' },
  { id: 'srv-5', name: 'Polimento de borda', unit: 'ml', price: 32, cost: 12, category: 'Acabamento' },
  { id: 'srv-6', name: 'Instalação', unit: 'm²', price: 120, cost: 75, category: 'Instalação' },
  { id: 'srv-9', name: 'Reforço de ferro', unit: 'ml', price: 48, cost: 27, category: 'Insumo' },
  { id: 'srv-10', name: 'Cola PU', unit: 'un', price: 48, cost: 26, category: 'Insumo' },
]

describe('Formatação e utilitários básicos', () => {
  it('formata moeda BRL e números em pt-BR com fallback seguro para valores inválidos', () => {
    assert.ok(currency(1250.5).includes('1.250,50'))
    assert.equal(number(3.14159, 2), '3,14')
    assert.equal(number(Number.NaN, 2), '0,00')
    assert.ok(makeId('piece').startsWith('piece-'))
  })

  it('calcula taxas de custo fixo por hora, minuto e m²', () => {
    const rates = getFixedCostRates({
      productiveHours: 176,
      hoursPerM2: 2,
      fixedCosts: [{ amount: 8800 }, { amount: 8800 }],
    })
    assert.equal(rates.monthly, 17600)
    assert.equal(rates.hourly, 100)
    assert.equal(Number(rates.minute.toFixed(4)), 1.6667)
    assert.equal(rates.perM2, 200)
  })
})

describe('Reservas e reconciliação de retalhos', () => {
  it('agrega reservas de retalhos por ambientes e peças', () => {
    const quote = {
      environments: [
        { pieces: [{ remnantId: 'ret-1', quantity: 1 }, { remnantId: 'ret-1', quantity: 2 }] },
        { pieces: [{ remnantId: 'ret-2', quantity: 1 }, { remnantId: '' }] },
      ],
    }
    assert.deepEqual(getQuoteRemnantReservations(quote), { 'ret-1': 3, 'ret-2': 1 })
  })

  it('valida disponibilidade considerando reservas anteriores e devolve saldo na reconciliação', () => {
    const inventory = [
      { id: 'ret-1', type: 'Retalho', quantity: 1 },
      { id: 'chapa-1', type: 'Chapa', quantity: 5 },
    ]
    assert.equal(canReserveRemnants(inventory, { 'ret-1': 3 }, { 'ret-1': 2 }), true)
    assert.equal(canReserveRemnants(inventory, { 'ret-1': 4 }, { 'ret-1': 2 }), false)

    const reconciled = reconcileRemnantInventory(inventory, { 'ret-1': 2 }, { 'ret-1': 1 })
    const ret1 = reconciled.find((i) => i.id === 'ret-1')
    assert.equal(ret1.quantity, 2)
    assert.equal(reconciled.find((i) => i.id === 'chapa-1').quantity, 5)
  })
})

describe('Área e custo de peça', () => {
  it('calcula área útil e área faturada com perda e componentes modulares', () => {
    const area = calculatePieceArea(2.0, 0.6, 1, 15, 0, 0, {
      skirts: { front: { enabled: true, heightCm: 6 } },
      mirrors: { back: { enabled: true, heightCm: 6 } },
    })
    assert.equal(Number(area.areaUtil.toFixed(4)), 1.2)
    assert.equal(Number(area.areaFaturada.toFixed(4)), 1.656)
  })

  it('calcula custo de peça com material do catálogo, acabamentos e insumos', () => {
    const piece = {
      id: 'p-1',
      materialId: 'mat-3',
      length: 2.0,
      width: 0.6,
      quantity: 1,
      finishes: [{ name: 'Meia esquadria', quantity: 2.0, unitCost: 42 }],
      cutouts: [{ name: 'Furo para torneira', quantity: 1, unitCost: 18, category: 'cutout' }],
      supplies: [],
      installations: [],
    }
    const cost = calculatePieceCost(piece, { materials: sampleMaterials, services: sampleServices })
    assert.equal(Number(cost.areaFaturada.toFixed(3)), 1.404)
    assert.equal(Number(cost.materialCost.toFixed(2)), 547.56)
    assert.equal(cost.finishingCost, 84)
    assert.equal(cost.cutoutCost, 18)
    assert.equal(Number(cost.directCost.toFixed(2)), 649.56)
  })

  it('trata valores negativos e zeros como zero sem quebrar cálculos', () => {
    const area = calculatePieceArea(-2, 0.6, 1, -10)
    assert.equal(area.areaUtil, 0)
    assert.equal(area.areaFaturada, 0)
  })
})

describe('Cálculo completo de orçamento (calculateQuoteTotals e calculateQuote)', () => {
  it('calcula custos diretos, rateio fixo, logística, margem, desconto e taxa de cartão', () => {
    const quote = {
      id: 'ORC-2026-099',
      customer: { difficulty: 'Média', distanceKm: 10 },
      targetMarginPct: 20,
      discountType: 'fixed',
      discountValue: 100,
      cardFeePct: 5,
      installments: 3,
      environments: [
        {
          name: 'Cozinha',
          pieces: [
            {
              id: 'p-1',
              materialId: 'mat-1',
              length: 2.0,
              width: 0.5,
              quantity: 1,
              finishes: [{ name: 'Corte reto', quantity: 2, unitCost: 12 }],
              supplies: [],
              installations: [{ name: 'Instalação', quantity: 1, unitCost: 75, category: 'installation' }],
            },
          ],
        },
      ],
    }

    const settings = {
      materials: sampleMaterials,
      services: sampleServices,
      productiveHours: 100,
      hoursPerM2: 2,
      freightCostPerKm: 5,
      fixedCosts: [{ amount: 10000 }],
    }

    const totals = calculateQuoteTotals(quote, settings)
    assert.equal(Number(totals.directCost.toFixed(2)), 594.6)
    assert.equal(Number(totals.fixedCost.toFixed(2)), 220)
    assert.equal(Number(totals.logisticsCost.toFixed(2)), 57.5)
    assert.equal(Number(totals.operatingCost.toFixed(2)), 872.1)
    assert.equal(Number(totals.calculatedFinalPrice.toFixed(3)), 1062.8)
    assert.equal(totals.isBelowMinimumMargin, true)
    assert.equal(totals.canReachMinimumMargin, true)
    assert.equal(totals.installments, 3)
  })

  it('valida calculatePiece e calculateQuote para múltiplas peças', () => {
    const quote = {
      customer: { difficulty: 'Fácil' },
      pieces: [
        { materialId: 'mat-1', length: 1, width: 1, quantity: 1, finishes: [], supplies: [], installations: [] },
        { materialId: 'mat-1', length: 1, width: 0.5, quantity: 1, finishes: [], supplies: [], installations: [] },
      ],
    }
    const pieceRes = calculatePiece(quote.pieces[0], sampleMaterials, sampleServices, 50, 'Fácil', 2)
    assert.ok(pieceRes.recommended > pieceRes.directCost)

    const quoteRes = calculateQuote(quote, sampleMaterials, sampleServices, 50, 2)
    assert.equal(quoteRes.area, 1.5)
  })
})
