export const initialSettings = {
  companyName: 'MarmoFast Marmoraria',
  cnpj: '',
  phone: '(11) 99999-0000',
  address: 'Rua das Pedras, 245 — São Paulo, SP',
  logo: '',
  productiveHours: 176,
  hoursPerM2: 2,
  freightCostPerKm: 8,
  minimumSafetyMarginPct: 15,
  difficultyMultipliers: { terreo: 0, sobrado: 0.1, guindaste: 0.25 },
  warrantyTerms: 'Garantia conforme a legislação vigente para defeitos de fabricação e instalação. Não cobre danos por mau uso, impactos, produtos abrasivos ou movimentação estrutural.',
  paymentTerms: 'Condições de pagamento conforme negociação e aprovação formal do orçamento.',
  paymentDetails: '',
  fixedCosts: [
    { id: 'rent', name: 'Aluguel', amount: 4500 },
    { id: 'payroll', name: 'Salários e encargos', amount: 12800 },
    { id: 'energy', name: 'Energia elétrica', amount: 1800 },
    { id: 'water', name: 'Água e telefone', amount: 450 },
    { id: 'maintenance', name: 'Manutenção e outros', amount: 950 },
  ],
}

export const initialMaterials = [
  { id: 'mat-1', name: 'Preto São Gabriel', category: 'Granito', costPerM2: 420, slabLength: 3.05, slabWidth: 1.85, loss: 18, markup: 1.8, stock: 8, color: '#30343b' },
  { id: 'mat-2', name: 'Branco Itaúnas', category: 'Granito', costPerM2: 510, slabLength: 3.00, slabWidth: 1.90, loss: 20, markup: 1.85, stock: 5, color: '#d9d4c8' },
  { id: 'mat-3', name: 'Verde Ubatuba', category: 'Granito', costPerM2: 390, slabLength: 3.05, slabWidth: 1.85, loss: 17, markup: 1.75, stock: 4, color: '#33443d' },
  { id: 'mat-4', name: 'Quartzo Calacatta', category: 'Quartzo', costPerM2: 1150, slabLength: 3.20, slabWidth: 1.60, loss: 15, markup: 1.9, stock: 2, color: '#eee8dc' },
]

export const initialServices = [
  { id: 'srv-1', name: 'Corte reto', unit: 'ml', price: 28, cost: 12, category: 'Corte' },
  { id: 'srv-2', name: 'Furo para torneira', unit: 'un', price: 45, cost: 18, category: 'Acabamento' },
  { id: 'srv-3', name: 'Recorte cooktop', unit: 'un', price: 180, cost: 75, category: 'Acabamento' },
  { id: 'srv-4', name: 'Meia esquadria', unit: 'ml', price: 95, cost: 42, category: 'Acabamento' },
  { id: 'srv-5', name: 'Polimento de borda', unit: 'ml', price: 32, cost: 12, category: 'Acabamento' },
  { id: 'srv-6', name: 'Instalação', unit: 'm²', price: 120, cost: 75, category: 'Instalação' },
  { id: 'srv-7', name: 'Frete', unit: 'serviço', price: 180, cost: 110, category: 'Logística' },
  { id: 'srv-8', name: 'Cola e silicone', unit: 'serviço', price: 55, cost: 32, category: 'Insumo' },
  { id: 'srv-9', name: 'Reforço de ferro', unit: 'ml', price: 48, cost: 27, category: 'Insumo' },
  { id: 'srv-10', name: 'Cola PU', unit: 'un', price: 48, cost: 26, category: 'Insumo' },
  { id: 'srv-11', name: 'Kit cuba', unit: 'kit', price: 85, cost: 42, category: 'Insumo' },
]

export const initialQuotes = [
  {
    id: 'ORC-2026-001',
    customer: { name: 'Mariana Costa', phone: '(11) 98888-2233', address: 'Vila Mariana, São Paulo', difficulty: 'Média' },
    room: 'Cozinha',
    pieces: [{ id: 'piece-sample', name: 'Bancada principal', materialId: 'mat-1', length: 2.4, width: 0.62, quantity: 1, edgeMl: 2.4, miterMl: 0, backsplashHeight: 0.12, extras: { sink: 1, cooktop: 0, install: true, freight: true } }],
    status: 'Aprovado',
    createdAt: new Date().toISOString(),
    total: 3420,
    osId: 'OS-2026-001',
  },
]

export const initialInventory = [
  { id: 'stock-1', type: 'Chapa', materialId: 'mat-1', length: 3.05, width: 1.85, quantity: 8, location: 'Rua A · Prateleira 1' },
  { id: 'stock-2', type: 'Chapa', materialId: 'mat-2', length: 3, width: 1.9, quantity: 5, location: 'Rua A · Prateleira 2' },
  { id: 'stock-3', type: 'Retalho', materialId: 'mat-1', length: 1.2, width: 0.48, quantity: 1, location: 'Retalhos · Gaveta 3' },
  { id: 'stock-4', type: 'Chapa', materialId: 'mat-3', length: 3.05, width: 1.85, quantity: 4, location: 'Rua B · Prateleira 1' },
  { id: 'stock-5', type: 'Chapa', materialId: 'mat-4', length: 3.2, width: 1.6, quantity: 2, location: 'Rua B · Prateleira 2' },
]

export const initialOrders = [
  { id: 'OS-2026-001', quoteId: 'ORC-2026-001', customer: 'Mariana Costa', room: 'Cozinha', total: 3420, stage: 'Aguardando medição', updatedAt: new Date().toISOString() },
]
