import { useEffect, useMemo, useState } from 'react'
import { Bell, ChevronDown, Menu, Search, X } from 'lucide-react'
import { initialInventory, initialMaterials, initialOrders, initialQuotes, initialServices, initialSettings } from './data'
import { canReserveRemnants, getFixedCostRates, getQuoteRemnantReservations, makeId, reconcileRemnantInventory } from './utils'
import { adjustMaterialStockForSlabs, canReserveSlabs, getQuoteSlabReservations, reconcileSlabInventory } from './utils/nesting'
import Dashboard from './components/Dashboard'
import Settings from './components/Settings'
import Catalog from './components/Catalog'
import QuoteBuilder from './components/QuoteBuilder'
import Inventory from './components/Inventory'
import Production from './components/Production'
import Nesting from './components/Nesting'
import Sidebar from './components/Sidebar'
import AuthSimple from './components/AuthSimple'
import { hasSupabaseConfig, isSupabaseConfigured, supabase } from './supabase'

const storageKey = 'marmofast-data-v1'
const accountTable = 'marmofast_user_data'

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function asArray(value, fallback, label) {
  if (Array.isArray(value)) return value.filter((item) => item && typeof item === 'object' && !Array.isArray(item))
  if (value !== undefined) console.warn(`Dados salvos inválidos em "${label}"; os valores padrão serão usados.`)
  return fallback
}

function nonNegativeNumber(value, fallback = 0) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback
}

function normalizeReservations(value) {
  return Object.fromEntries(Object.entries(asRecord(value))
    .map(([id, quantity]) => [String(id), Math.trunc(nonNegativeNumber(quantity))])
    .filter(([, quantity]) => quantity > 0))
}

function normalizePiece(piece) {
  const normalizeLines = (lines) => Array.isArray(lines) ? lines
    .filter((line) => line && typeof line === 'object' && !Array.isArray(line))
    .map((line) => ({
      ...line,
      id: String(line.id ?? `line-${Math.random().toString(36).slice(2, 9)}`),
      quantity: nonNegativeNumber(line.quantity ?? line.qty),
      unitCost: nonNegativeNumber(line.unitCost ?? line.costPerUnit ?? line.cost),
    })) : []
  const record = asRecord(piece)
  const skirtHeightCm = Math.max(nonNegativeNumber(record.skirtHeightCm), nonNegativeNumber(record.skirtHeight) * 100)
  const backsplashHeightCm = Math.max(nonNegativeNumber(record.backsplashHeightCm), nonNegativeNumber(record.backsplashHeight) * 100)
  return {
    ...record,
    id: String(record.id ?? `piece-${Math.random().toString(36).slice(2, 9)}`),
    materialId: record.materialId != null ? String(record.materialId) : record.slabId != null ? String(record.slabId) : '',
    remnantId: record.remnantId != null && record.remnantId !== '' ? String(record.remnantId) : '',
    length: nonNegativeNumber(record.length ?? record.lengthM),
    width: nonNegativeNumber(record.width ?? record.widthM),
    quantity: Math.max(1, Math.trunc(nonNegativeNumber(record.quantity, 1)) || 1),
    skirtHeightCm,
    backsplashHeightCm,
    backsplashHeight: backsplashHeightCm / 100,
    finishes: normalizeLines(record.finishes),
    cutouts: normalizeLines(record.cutouts),
    supplies: normalizeLines(record.supplies),
    installations: normalizeLines(record.installations),
  }
}

function normalizeQuote(quote, index) {
  const record = asRecord(quote)
  const customer = asRecord(record.customer)
  const environments = Array.isArray(record.environments) && record.environments.length
    ? record.environments.map((environment, environmentIndex) => {
      const room = asRecord(environment)
      const pieces = Array.isArray(room.pieces) ? room.pieces : Array.isArray(room.items) ? room.items : []
      return {
        ...room,
        id: String(room.id ?? `room-${index}-${environmentIndex}`),
        name: room.name || 'Ambiente',
        pieces: pieces.filter((piece) => piece && typeof piece === 'object').map(normalizePiece),
      }
    })
    : [{
      id: `room-${index}`,
      name: record.room || 'Ambiente',
      pieces: (Array.isArray(record.pieces) ? record.pieces : []).filter((piece) => piece && typeof piece === 'object').map(normalizePiece),
    }]
  return {
    ...record,
    id: String(record.id ?? `quote-${index}`),
    customer: {
      ...customer,
      name: customer.name || record.clientName || '',
      phone: customer.phone || record.clientPhone || '',
      address: customer.address || record.clientAddress || '',
    },
    environments,
    pieces: environments.flatMap((environment) => environment.pieces),
    status: record.status || 'Aguardando',
  }
}

function normalizeSavedData(value) {
  const saved = asRecord(value)
  const settings = { ...initialSettings, ...asRecord(saved.settings) }
  settings.fixedCosts = asArray(settings.fixedCosts, initialSettings.fixedCosts, 'settings.fixedCosts')
  settings.difficultyMultipliers = {
    ...initialSettings.difficultyMultipliers,
    ...asRecord(settings.difficultyMultipliers),
  }
  const materials = asArray(saved.materials, asArray(saved.slabs, initialMaterials, 'slabs'), 'materials').map((item, index) => ({
    ...item,
    id: String(item.id ?? `material-${index}`),
    name: String(item.name || 'Material sem nome'),
    costPerM2: nonNegativeNumber(item.costPerM2 ?? item.cost),
    slabWidth: nonNegativeNumber(item.slabWidth ?? item.width),
    slabLength: nonNegativeNumber(item.slabLength ?? item.height),
    loss: Math.min(100, item.loss == null ? 15 : nonNegativeNumber(item.loss, 15)),
    markup: Math.max(1, nonNegativeNumber(item.markup ?? (item.margin != null ? 1 + Number(item.margin) / 100 : 1), 1)),
    imageUrl: item.imageUrl || item.image || '',
  }))
  const savedServices = asArray(saved.services, initialServices, 'services')
  const services = savedServices.map((item, index) => ({
      ...item,
      id: String(item.id ?? `service-${index}`),
      name: String(item.name || 'Serviço sem nome'),
      unit: item.unit || 'un',
      cost: nonNegativeNumber(item.cost ?? item.price),
      price: nonNegativeNumber(item.price ?? item.cost),
      category: item.category || 'Acabamento',
    }))
  const extras = asArray(saved.extras, [], 'extras')
    .filter((extra) => !services.some((service) => String(service.id) === String(extra.id) || service.name?.toLocaleLowerCase('pt-BR') === extra.name?.toLocaleLowerCase('pt-BR')))
    .map((item, index) => ({
    ...item,
    id: String(item.id ?? `extra-${index}`),
    unit: item.unit || 'un',
    cost: nonNegativeNumber(item.cost ?? item.price),
    category: item.category || 'Insumo',
  }))
  const inventory = asArray(saved.inventory, initialInventory, 'inventory').map((item, index) => ({
    ...item,
    id: String(item.id ?? `stock-${index}`),
    materialId: item.materialId != null ? String(item.materialId) : '',
    length: nonNegativeNumber(item.length),
    width: nonNegativeNumber(item.width),
    quantity: Math.trunc(nonNegativeNumber(item.quantity)),
  }))
  const quotes = asArray(saved.quotes, initialQuotes, 'quotes').map(normalizeQuote)
  const orders = asArray(saved.orders, initialOrders, 'orders').map((item, index) => ({
    ...item,
    id: String(item.id ?? `order-${index}`),
    quoteId: item.quoteId != null ? String(item.quoteId) : '',
    stage: item.stage || 'Aguardando medição',
    remnantReservations: item.remnantReservations == null ? undefined : normalizeReservations(item.remnantReservations),
    slabReservations: normalizeReservations(item.slabReservations),
    generatedSlabUnits: Array.isArray(item.generatedSlabUnits) ? item.generatedSlabUnits.map(String) : [],
  }))
  return {
    settings,
    materials,
    services: [...services, ...extras],
    quotes,
    inventory,
    orders,
  }
}

function orderReservations(order, quote) {
  return order ? (order.remnantReservations || (quote ? getQuoteRemnantReservations(quote) : {})) : {}
}

function getReservedRemnants(orders, quotes) {
  return orders.reduce((reserved, order) => {
    if (order.stage === 'Concluída') return reserved
    const quote = quotes.find((item) => item.id === order.quoteId)
    Object.entries(orderReservations(order, quote)).forEach(([id, quantity]) => {
      reserved[id] = (reserved[id] || 0) + Number(quantity || 0)
    })
    return reserved
  }, {})
}

function getReservedSlabs(orders) {
  return orders.reduce((reserved, order) => {
    if (order.stage === 'Concluída') return reserved
    Object.entries(order.slabReservations || {}).forEach(([id, quantity]) => {
      reserved[id] = (reserved[id] || 0) + Number(quantity || 0)
    })
    return reserved
  }, {})
}

function inventoryWithSlabReservationsReturned(inventory, reservations = {}) {
  return inventory.map((item) => item.type === 'Chapa'
    ? { ...item, quantity: Number(item.quantity || 0) + Number(reservations[String(item.id)] || 0) }
    : item)
}

function nextQuoteId(quotes) {
  const year = new Date().getFullYear()
  const prefix = `ORC-${year}-`
  const highestNumber = quotes.reduce((highest, quote) => {
    const match = String(quote.id).match(new RegExp(`^ORC-${year}-(\\d+)$`))
    return match ? Math.max(highest, Number(match[1])) : highest
  }, 0)
  return `${prefix}${String(highestNumber + 1).padStart(3, '0')}`
}

function duplicateQuoteData(quote, quotes) {
  const cloneLineItems = (items = []) => items.map((item) => ({ ...item, id: makeId('line') }))
  const environments = (quote.environments || [{ id: 'room', name: quote.room || 'Ambiente', pieces: quote.pieces || [] }])
    .map((environment) => ({
      ...environment,
      id: makeId('room'),
      name: `${environment.name || 'Ambiente'} (cópia)`,
      pieces: (environment.pieces || environment.items || []).map((piece) => ({
        ...piece,
        id: makeId('piece'),
        remnantId: '',
        finishes: cloneLineItems(piece.finishes),
        cutouts: cloneLineItems(piece.cutouts),
        supplies: cloneLineItems(piece.supplies),
        installations: cloneLineItems(piece.installations),
        edgeFinishes: Object.fromEntries(Object.entries(asRecord(piece.edgeFinishes)).map(([edge, finish]) => [edge, { ...finish }])),
        carvedSink: piece.carvedSink ? { ...piece.carvedSink } : piece.carvedSink,
      })),
    }))
  const pieces = environments.flatMap((environment) => environment.pieces)
  const { osId, ...quoteData } = quote
  return {
    ...quoteData,
    id: nextQuoteId(quotes),
    createdAt: new Date().toISOString(),
    status: 'Aguardando',
    environments,
    pieces,
    room: environments[0]?.name || 'Ambiente',
  }
}

function readData() {
  try {
    const saved = localStorage.getItem(storageKey)
    if (!saved) return null
    return JSON.parse(saved)
  } catch (error) {
    console.error('Não foi possível carregar os dados salvos do MarmoFast.', error)
    return null
  }
}

function useMarmoData(userId) {
  const [data, setData] = useState(() => {
    const saved = userId ? null : readData()
    return normalizeSavedData(saved)
  })
  const [loaded, setLoaded] = useState(!userId)
  const [loadError, setLoadError] = useState('')
  const [syncError, setSyncError] = useState('')
  const [syncStatus, setSyncStatus] = useState(userId ? 'saving' : 'synced')
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    if (!userId) return undefined
    let active = true
    setLoaded(false)
    setLoadError('')
    setSyncError('')

    const loadAccountData = async () => {
      try {
        const { data: row, error } = await supabase
          .from(accountTable)
          .select('data')
          .eq('user_id', userId)
          .maybeSingle()
        if (error) throw error
        if (!active) return
        setData(normalizeSavedData(row?.data ?? null))
        setLoaded(true)
      } catch (error) {
        console.error('Não foi possível carregar os dados do Supabase.', error)
        if (active) setLoadError(error.message || 'Falha ao carregar os dados da conta.')
      }
    }

    loadAccountData()
    return () => { active = false }
  }, [userId, retryCount])

  useEffect(() => {
    if (!loaded) return undefined
    if (!userId) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(data))
      } catch (error) {
        console.error('Não foi possível persistir os dados do MarmoFast no navegador.', error)
      }
      return undefined
    }

    let active = true
    const timeout = window.setTimeout(async () => {
      setSyncStatus('saving')
      setSyncError('')
      try {
        const { error } = await supabase
          .from(accountTable)
          .upsert(
            { user_id: userId, data, updated_at: new Date().toISOString() },
            { onConflict: 'user_id' },
          )
        if (error) throw error
        if (active) setSyncStatus('synced')
      } catch (error) {
        console.error('Não foi possível sincronizar os dados do MarmoFast.', error)
        if (active) {
          setSyncStatus('error')
          setSyncError(error.message || 'Falha ao sincronizar os dados.')
        }
      }
    }, 500)

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [data, userId, loaded])

  const retrySync = () => {
    if (loadError) {
      setRetryCount((current) => current + 1)
      return
    }
    setSyncStatus('saving')
    setSyncError('')
    setData((current) => ({ ...current }))
  }

  return {
    data,
    setData,
    loading: !loaded,
    loadError,
    syncError,
    syncStatus,
    retrySync,
  }
}

const pageTitles = {
  dashboard: ['Visão geral', 'Acompanhe o ritmo da sua marmoraria.'],
  quotes: ['Orçamentos', 'Monte propostas precisas, peça por peça.'],
  catalog: ['Catálogo', 'Materiais, serviços e acabamentos.'],
  inventory: ['Estoque', 'Chapas e retalhos disponíveis para produção.'],
  nesting: ['Plano de corte', 'Otimize o aproveitamento de chapas e retalhos.'],
  production: ['Produção', 'Acompanhe cada ordem de serviço.'],
  settings: ['Configurações', 'Custos, empresa e parâmetros financeiros.'],
}

function SetupNotice() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#f5f6f4] p-6">
      <section className="w-full max-w-xl rounded-2xl border border-amber-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-extrabold text-amber-900">Configuração do Supabase incompleta</h1>
        <p className="mt-3 text-sm text-gray-600">Defina a URL do projeto e a chave pública anon/publishable no arquivo .env e reinicie o Vite.</p>
        <p className="mt-2 text-xs text-gray-500">Nunca use a chave service_role no aplicativo. Execute também o SQL de supabase/schema.sql no editor SQL do projeto.</p>
      </section>
    </main>
  )
}

function LoadingScreen({ message }) {
  return <main className="grid min-h-screen place-items-center bg-[#f5f6f4] p-6 text-sm text-gray-600">{message}</main>
}

export default function App() {
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    if (!supabase) return undefined
    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null)
      setAuthLoading(false)
      setAuthError('')
    })

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return
        if (error) throw error
        setUser(data.session?.user || null)
        setAuthLoading(false)
      })
      .catch((error) => {
        console.error('Não foi possível restaurar a sessão do Supabase.', error)
        if (active) {
          setAuthError(error.message || 'Não foi possível verificar a sessão.')
          setAuthLoading(false)
        }
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  if (hasSupabaseConfig && !isSupabaseConfigured) return <SetupNotice />
  if (!supabase) return <MarmoFastApp />
  if (authLoading) return <LoadingScreen message="Verificando sua sessão..." />
  if (authError) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f5f6f4] p-6">
        <section className="w-full max-w-xl rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-extrabold text-red-800">Falha ao verificar a sessão</h1>
          <p role="alert" className="mt-3 text-sm text-red-700">{authError}</p>
          <button type="button" className="btn-secondary mt-5" onClick={() => window.location.reload()}>Tentar novamente</button>
        </section>
      </main>
    )
  }
  if (!user) return <AuthSimple />

  const signOut = async () => {
    const { error } = await supabase.auth.signOut()
    if (error) {
      console.error('Não foi possível encerrar a sessão do Supabase.', error)
      window.alert(`Não foi possível sair: ${error.message}`)
    }
  }

  return <MarmoFastApp key={user.id} userId={user.id} user={user} onSignOut={signOut} />
}

function MarmoFastApp({ userId = null, user = null, onSignOut = null }) {
  const { data, setData, loading: dataLoading, loadError, syncError, syncStatus, retrySync } = useMarmoData(userId)
  const [page, setPage] = useState('dashboard')
  const [creatingQuote, setCreatingQuote] = useState(false)
  const [mobileMenu, setMobileMenu] = useState(false)
  const rates = useMemo(() => getFixedCostRates(data.settings), [data.settings])
  const reservedRemnants = useMemo(() => getReservedRemnants(data.orders, data.quotes), [data.orders, data.quotes])
  const reservedSlabs = useMemo(() => getReservedSlabs(data.orders), [data.orders])
  const pageInfo = pageTitles[page]

  const updateData = (key, value) => setData((current) => ({ ...current, [key]: typeof value === 'function' ? value(current[key]) : value }))
  const updateInventory = (nextInventory) => {
    const activeSlabReservations = getReservedSlabs(data.orders)
    const activeRemnantReservations = getReservedRemnants(data.orders, data.quotes)
    for (const item of data.inventory) {
      const reserved = Number((item.type === 'Chapa' ? activeSlabReservations : activeRemnantReservations)[String(item.id)] || 0)
      if (!reserved) continue
      const nextItem = nextInventory.find((entry) => String(entry.id) === String(item.id))
      const orderIds = data.orders.filter((order) => {
        if (order.stage === 'Concluída') return false
        const quote = data.quotes.find((entry) => entry.id === order.quoteId)
        const reservations = item.type === 'Chapa'
          ? order.slabReservations
          : orderReservations(order, quote)
        return Number(reservations?.[String(item.id)] || 0) > 0
      })
        .map((order) => order.id)
      if (!nextItem || nextItem.type !== item.type || String(nextItem.materialId) !== String(item.materialId)
        || Number(nextItem.length) !== Number(item.length) || Number(nextItem.width) !== Number(item.width)
        || Number(nextItem.quantity) < 0) {
        window.alert(`O item está reservado (${orderIds.join(', ') || `${reserved} unidade(s)`}). Não é possível removê-lo nem alterar seu tipo, material ou dimensões até liberar a OS.`)
        return false
      }
    }
    const stockByMaterial = nextInventory.reduce((stock, item) => {
      if (item.type === 'Chapa') {
        const materialId = String(item.materialId)
        stock[materialId] = (stock[materialId] || 0) + Number(item.quantity || 0)
      }
      return stock
    }, {})
    setData((current) => ({
      ...current,
      inventory: nextInventory,
      materials: current.materials.map((material) => ({
        ...material,
        stock: stockByMaterial[String(material.id)] || 0,
      })),
    }))
    return true
  }
  const openNewQuote = () => { setPage('quotes'); setCreatingQuote(true) }
  const duplicateQuote = (quote) => {
    const duplicate = duplicateQuoteData(quote, data.quotes)
    setData((current) => ({ ...current, quotes: [duplicate, ...current.quotes] }))
    return duplicate
  }
  const deleteQuote = (quote) => {
    const order = data.orders.find((item) => item.quoteId === quote.id)
    const generatedRemnants = data.inventory.some((item) => String(item.generatedForQuote) === String(quote.id))
    if (order && (
      order.stage !== 'Aguardando medição'
      || (order.generatedSlabUnits || []).length > 0
      || generatedRemnants
    )) {
      window.alert('Este orçamento possui uma OS que já avançou na produção ou sobras registradas. Não é possível excluí-lo sem comprometer o histórico e o estoque.')
      return false
    }
    const confirmation = order
      ? `Excluir o orçamento ${quote.id} e sua OS? As reservas de chapas e retalhos serão devolvidas ao estoque.`
      : `Excluir permanentemente o orçamento ${quote.id}?`
    if (!window.confirm(confirmation)) return false
    setData((current) => {
      const currentOrder = current.orders.find((item) => item.quoteId === quote.id)
      const savedQuote = current.quotes.find((item) => item.id === quote.id)
      const remnantReservations = currentOrder ? orderReservations(currentOrder, savedQuote) : {}
      const slabReservations = currentOrder?.slabReservations || {}
      const inventoryAfterSlabs = reconcileSlabInventory(current.inventory, slabReservations, {})
      const inventoryAfterRemnants = reconcileRemnantInventory(inventoryAfterSlabs, remnantReservations, {})
      return {
        ...current,
        quotes: current.quotes.filter((item) => item.id !== quote.id),
        orders: current.orders.filter((item) => item.quoteId !== quote.id),
        materials: currentOrder
          ? adjustMaterialStockForSlabs(current.materials, current.inventory, slabReservations, {})
          : current.materials,
        inventory: inventoryAfterRemnants,
      }
    })
    return true
  }
  const saveQuote = (quote) => {
    const existingOrder = data.orders.find((order) => order.quoteId === quote.id)
    const hasGeneratedRemnants = data.inventory.some((item) => String(item.generatedForQuote) === String(quote.id))
    if (existingOrder && (
      existingOrder.stage !== 'Aguardando medição'
      || (existingOrder.generatedSlabUnits || []).length > 0
      || hasGeneratedRemnants
    )) {
      window.alert('Esta OS já avançou na produção ou possui sobras rastreadas. O orçamento não pode ser alterado para preservar o plano e o estoque.')
      return false
    }
    const previousQuote = data.quotes.find((item) => item.id === quote.id)
    const previousReservations = orderReservations(existingOrder, previousQuote)
    const nextReservations = quote.status === 'Aprovado' && existingOrder ? getQuoteRemnantReservations(quote) : {}
    const previousSlabReservations = existingOrder?.slabReservations || {}
    const slabPlan = quote.status === 'Aprovado' && existingOrder
      ? getQuoteSlabReservations(quote, data.materials, inventoryWithSlabReservationsReturned(data.inventory, previousSlabReservations))
      : { reservations: {}, shortages: [] }
    if (!canReserveRemnants(data.inventory, nextReservations, previousReservations)) {
      window.alert('O estoque não tem retalhos suficientes para salvar esta edição aprovada.')
      return false
    }
    if (slabPlan.shortages.length || !canReserveSlabs(data.inventory, slabPlan.reservations, previousSlabReservations)) {
      window.alert(`Não foi possível salvar esta edição aprovada do plano de corte${slabPlan.shortages.length ? `: ${slabPlan.shortages.map((item) => item.reason || `${item.materialName} (${item.quantity} chapa(s))`).join('; ')}` : ': confira a disponibilidade de chapas no estoque.'}`)
      return false
    }
    setData((current) => {
      const currentOrder = current.orders.find((order) => order.quoteId === quote.id)
      const currentQuote = current.quotes.find((item) => item.id === quote.id)
      const oldReservations = orderReservations(currentOrder, currentQuote)
      const newReservations = quote.status === 'Aprovado' && currentOrder ? getQuoteRemnantReservations(quote) : {}
      const oldSlabReservations = currentOrder?.slabReservations || {}
      const newSlabReservations = quote.status === 'Aprovado' && currentOrder ? slabPlan.reservations : {}
      const inventoryAfterSlabs = currentOrder && quote.status === 'Aprovado'
        ? reconcileSlabInventory(current.inventory, oldSlabReservations, newSlabReservations)
        : current.inventory
      const inventoryAfterRemnants = currentOrder && quote.status === 'Aprovado'
        ? reconcileRemnantInventory(inventoryAfterSlabs, oldReservations, newReservations)
        : inventoryAfterSlabs
      return {
        ...current,
        quotes: current.quotes.some((item) => item.id === quote.id)
          ? current.quotes.map((item) => item.id === quote.id ? quote : item)
          : [quote, ...current.quotes],
        orders: currentOrder ? current.orders.map((order) => order.id === currentOrder.id ? {
          ...order,
          customer: quote.customer.name,
          room: quote.environments?.[0]?.name || quote.room,
          total: quote.finalPrice ?? quote.total,
          remnantReservations: newReservations,
          slabReservations: newSlabReservations,
        } : order) : current.orders,
        materials: currentOrder && quote.status === 'Aprovado'
          ? adjustMaterialStockForSlabs(current.materials, current.inventory, oldSlabReservations, newSlabReservations)
          : current.materials,
        inventory: inventoryAfterRemnants,
      }
    })
    return true
  }
  const approveQuote = (quote) => {
    const existingOrder = data.orders.find((order) => order.quoteId === quote.id)
    const hasGeneratedRemnants = data.inventory.some((item) => String(item.generatedForQuote) === String(quote.id))
    if (existingOrder && (
      existingOrder.stage !== 'Aguardando medição'
      || (existingOrder.generatedSlabUnits || []).length > 0
      || hasGeneratedRemnants
    )) {
      window.alert('Esta OS já avançou na produção ou possui sobras rastreadas. Não é possível reaprová-la sem comprometer o histórico e o estoque.')
      return false
    }
    const previousQuote = data.quotes.find((item) => item.id === quote.id)
    const previousReservations = orderReservations(existingOrder, previousQuote)
    const nextReservations = getQuoteRemnantReservations(quote)
    const previousSlabReservations = existingOrder?.slabReservations || {}
    const slabPlan = getQuoteSlabReservations(quote, data.materials, inventoryWithSlabReservationsReturned(data.inventory, previousSlabReservations))
    if (!canReserveRemnants(data.inventory, nextReservations, previousReservations)) {
      window.alert('Não há retalhos suficientes disponíveis para aprovar este orçamento.')
      return false
    }
    if (slabPlan.shortages.length || !canReserveSlabs(data.inventory, slabPlan.reservations, previousSlabReservations)) {
      window.alert(`Não foi possível aprovar o plano de corte${slabPlan.shortages.length ? `: ${slabPlan.shortages.map((item) => item.reason || `${item.materialName} (${item.quantity} chapa(s))`).join('; ')}` : ': confira a disponibilidade de chapas no estoque.'}`)
      return false
    }
    setData((current) => {
      const order = current.orders.find((item) => item.quoteId === quote.id)
      const savedQuote = current.quotes.find((item) => item.id === quote.id)
      const oldReservations = orderReservations(order, savedQuote)
      const oldSlabReservations = order?.slabReservations || {}
      const requestedReservations = getQuoteRemnantReservations(quote)
      const requestedSlabReservations = slabPlan.reservations
      const osId = order?.id || quote.osId || `OS-${new Date().getFullYear()}-${String(current.orders.length + 1).padStart(3, '0')}`
      const approvedQuote = { ...quote, status: 'Aprovado', osId }
      const productionOrder = {
        ...(order || {}),
        id: osId,
        quoteId: quote.id,
        customer: quote.customer?.name || 'Cliente',
        room: quote.environments?.[0]?.name || quote.room || 'Ambiente',
        total: quote.finalPrice ?? quote.total,
        stage: order?.stage || 'Aguardando medição',
        updatedAt: new Date().toISOString(),
        remnantReservations: requestedReservations,
        slabReservations: requestedSlabReservations,
      }
      const inventoryAfterSlabs = reconcileSlabInventory(current.inventory, oldSlabReservations, requestedSlabReservations)
      return {
        ...current,
        quotes: current.quotes.map((item) => item.id === quote.id ? approvedQuote : item),
        orders: order
          ? current.orders.map((item) => item.id === order.id ? productionOrder : item)
          : [productionOrder, ...current.orders],
        materials: adjustMaterialStockForSlabs(current.materials, current.inventory, oldSlabReservations, requestedSlabReservations),
        inventory: reconcileRemnantInventory(inventoryAfterSlabs, oldReservations, requestedReservations),
      }
    })
    return true
  }
  const cancelQuote = (quote) => {
    const existingOrder = data.orders.find((item) => item.quoteId === quote.id)
    const hasGeneratedRemnants = data.inventory.some((item) => String(item.generatedForQuote) === String(quote.id))
    if (existingOrder && (
      existingOrder.stage !== 'Aguardando medição'
      || (existingOrder.generatedSlabUnits || []).length > 0
      || hasGeneratedRemnants
    )) {
      window.alert('Esta OS já avançou na produção ou possui sobras rastreadas. Não é possível cancelar sem comprometer o histórico e o estoque.')
      return false
    }
    if (!window.confirm(`Cancelar a OS do orçamento ${quote.id} e devolver os retalhos reservados ao estoque?`)) return
    setData((current) => {
      const order = current.orders.find((item) => item.quoteId === quote.id)
      const savedQuote = current.quotes.find((item) => item.id === quote.id)
      const reservations = order ? orderReservations(order, savedQuote) : {}
      const slabReservations = order?.slabReservations || {}
      return {
        ...current,
        quotes: current.quotes.map((item) => item.id === quote.id ? { ...item, status: 'Cancelado' } : item),
        orders: current.orders.filter((item) => item.quoteId !== quote.id),
        materials: adjustMaterialStockForSlabs(current.materials, current.inventory, slabReservations, {}),
        inventory: reconcileRemnantInventory(
          reconcileSlabInventory(current.inventory, slabReservations, {}),
          reservations,
          {},
        ),
      }
    })
  }
  const registerGeneratedRemnants = (quote, plan) => {
    if (quote.status !== 'Aprovado') {
      window.alert('Aprove a ordem de serviço antes de registrar as sobras do plano.')
      return false
    }
    if (!plan.generatedRemnants?.length) {
      window.alert('Este plano não tem sobras com medidas suficientes para reaproveitamento.')
      return false
    }
    setData((current) => {
      const alreadyRegisteredPlan = current.inventory.some((item) => (
        String(item.generatedForQuote) === String(quote.id)
        && item.generatedPlanId === plan.id
      ))
      const order = current.orders.find((item) => String(item.quoteId) === String(quote.id))
      const processedSlabUnits = new Set(order?.generatedSlabUnits || [])
      current.inventory
        .filter((item) => String(item.generatedForQuote) === String(quote.id) && item.sourceStockId != null && item.sourceStockUnit != null)
        .forEach((item) => processedSlabUnits.add(`${item.sourceStockId}:${item.sourceStockUnit}`))
      const generated = alreadyRegisteredPlan ? [] : plan.generatedRemnants.filter((remnant) => (
        !processedSlabUnits.has(`${remnant.sourceStockId}:${remnant.sourceStockUnit}`)
      )).map((remnant) => ({
        id: `remnant-${makeId('stock')}`,
        type: 'Retalho',
        materialId: String(remnant.materialId),
        length: Number(remnant.length),
        width: Number(remnant.width),
        quantity: 1,
        location: remnant.location,
        generatedForQuote: String(quote.id),
        generatedPlanId: plan.id,
        sourceSlab: remnant.sourceSlab,
        sourceStockId: String(remnant.sourceStockId),
        sourceStockUnit: Number(remnant.sourceStockUnit),
      }))
      const planSlabUnits = plan.sheets
        .filter((sheet) => sheet.sourceType === 'inventory')
        .map((sheet) => `${sheet.stockItemId}:${sheet.stockUnitIndex}`)
      const updatedSlabUnits = [...new Set([...processedSlabUnits, ...planSlabUnits])]
      const orderNeedsUpdate = order && updatedSlabUnits.length !== (order.generatedSlabUnits || []).length
      if (!generated.length && !orderNeedsUpdate) return current
      return {
        ...current,
        orders: orderNeedsUpdate
          ? current.orders.map((item) => item.id === order.id ? { ...item, generatedSlabUnits: updatedSlabUnits } : item)
          : current.orders,
        inventory: [...generated, ...current.inventory],
      }
    })
    return true
  }

  if (dataLoading) return <LoadingScreen message="Carregando os dados da sua conta..." />
  if (loadError) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f5f6f4] p-6">
        <section className="w-full max-w-xl rounded-2xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-extrabold text-red-800">Não foi possível carregar os dados</h1>
          <p role="alert" className="mt-3 text-sm text-red-700">{loadError}</p>
          <button type="button" className="btn-secondary mt-5" onClick={retrySync}>Tentar novamente</button>
        </section>
      </main>
    )
  }

  return (
    <div className="min-h-screen bg-[#f5f6f4]">
      {mobileMenu && <button aria-label="Fechar menu" className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMobileMenu(false)} />}
      <Sidebar page={page} setPage={(next) => { setPage(next); setCreatingQuote(false); setMobileMenu(false) }} closeMenu={() => setMobileMenu(false)} mobileMenu={mobileMenu} pendingQuotes={data.quotes.filter((quote) => !['Aprovado', 'Cancelado'].includes(quote.status)).length} />
      <div className="lg:pl-[256px]">
        <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-gray-200/80 bg-[#f8f9f7]/95 px-5 backdrop-blur md:px-8">
          <div className="flex items-center gap-3">
            <button aria-label="Abrir menu" className="rounded-lg p-2 text-gray-600 hover:bg-gray-100 lg:hidden" onClick={() => setMobileMenu(true)}><Menu size={21} /></button>
            <div>
              <h1 className="font-heading text-lg font-extrabold tracking-tight text-ink">{pageInfo[0]}</h1>
              <p className="hidden text-xs text-gray-500 sm:block">{pageInfo[1]}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            <button aria-label="Buscar" className="rounded-xl border border-gray-200 bg-white p-2.5 text-gray-500 hover:text-ink"><Search size={17} /></button>
            <button aria-label="Notificações" className="relative rounded-xl border border-gray-200 bg-white p-2.5 text-gray-500 hover:text-ink"><Bell size={17} /><span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-lime-500" /></button>
            <div className="hidden items-center gap-2 border-l border-gray-200 pl-4 sm:flex">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-[#e7edda] text-xs font-bold text-[#5e762e]">MF</div>
              <div className="hidden md:block"><p className="text-xs font-bold text-gray-800">{user?.email || 'Administrador'}</p><p className="text-[11px] text-gray-500">{user ? 'Conta sincronizada' : 'Marmoraria'}</p></div>
              <ChevronDown size={14} className="text-gray-400" />
              {onSignOut && <button type="button" className="text-xs font-semibold text-gray-500 hover:text-gray-900" onClick={onSignOut}>Sair</button>}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1500px] px-5 py-7 md:px-8 md:py-9">
          {user && (
            <div className={`mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-xs ${syncError ? 'border-red-200 bg-red-50 text-red-700' : 'border-gray-200 bg-white text-gray-600'}`}>
              <span role={syncError ? 'alert' : 'status'}>{syncError ? `Erro de sincronização: ${syncError}` : syncStatus === 'saving' ? 'Sincronizando alterações...' : 'Dados salvos na nuvem.'}</span>
              {syncError && <button type="button" className="font-bold underline" onClick={retrySync}>Tentar sincronizar novamente</button>}
            </div>
          )}
          {page === 'dashboard' && <Dashboard data={data} rates={rates} setPage={setPage} onNewQuote={openNewQuote} onDuplicateQuote={duplicateQuote} onDeleteQuote={deleteQuote} />}
          {page === 'quotes' && <QuoteBuilder
            data={data}
            rates={rates}
            quotes={data.quotes}
            creating={creatingQuote}
            setCreating={setCreatingQuote}
            onSave={saveQuote}
            onApprove={approveQuote}
            onCancel={cancelQuote}
            onRegisterRemnants={registerGeneratedRemnants}
            onDuplicate={duplicateQuote}
            onDelete={deleteQuote}
          />}
          {page === 'catalog' && <Catalog materials={data.materials} services={data.services} inventory={data.inventory} quotes={data.quotes} onMaterials={(value) => updateData('materials', value)} onServices={(value) => updateData('services', value)} />}
          {page === 'inventory' && <Inventory inventory={data.inventory} materials={data.materials} orders={data.orders} quotes={data.quotes} reservedRemnants={reservedRemnants} reservedSlabs={reservedSlabs} onInventory={(value) => updateData('inventory', value)} onMaterials={(value) => updateData('materials', value)} onChangeInventory={updateInventory} />}
          {page === 'nesting' && <Nesting orders={data.orders} quotes={data.quotes} materials={data.materials} inventory={data.inventory} onSaveQuote={saveQuote} onRegisterRemnants={registerGeneratedRemnants} setPage={setPage} />}
          {page === 'production' && <Production orders={data.orders} quotes={data.quotes} onOrders={(value) => updateData('orders', value)} />}
          {page === 'settings' && <Settings settings={data.settings} onSave={(settings) => updateData('settings', settings)} />}
        </main>
        <footer className="px-8 pb-6 text-center text-[11px] text-gray-400">
          MarmoFast · {user ? `Sincronização ${syncStatus === 'saving' ? 'em andamento' : syncStatus === 'error' ? 'com falha' : 'ativa'}` : 'Seus dados ficam salvos neste navegador'}
        </footer>
      </div>
    </div>
  )
}
