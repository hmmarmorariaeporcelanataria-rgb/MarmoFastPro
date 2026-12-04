import { useMemo, useState } from 'react'
import { Boxes, CirclePlus, Gem, Minus, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { getQuoteRemnantReservations, makeId, number } from '../utils'

const blankDraft = (materials) => ({
  type: 'Chapa',
  materialId: materials[0]?.id || '',
  length: 3.05,
  width: 1.85,
  quantity: 1,
  location: '',
  cost: '',
  observation: '',
})

export default function Inventory({
  inventory,
  materials,
  orders = [],
  quotes = [],
  reservedRemnants = {},
  reservedSlabs = {},
  onInventory,
  onMaterials,
  onChangeInventory,
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('Todos')
  const [modal, setModal] = useState(false)
  const [editingItem, setEditingItem] = useState(null)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState(() => blankDraft(materials))
  const [quantityDrafts, setQuantityDrafts] = useState({})

  const filtered = useMemo(() => inventory.filter((item) => {
    const material = materials.find((entry) => String(entry.id) === String(item.materialId))
    return (filter === 'Todos' || item.type === filter)
      && (material?.name || '').toLowerCase().includes(query.toLowerCase())
  }), [inventory, materials, filter, query])
  const slabCount = inventory.filter((item) => item.type === 'Chapa').reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  const remnantCount = inventory.filter((item) => item.type === 'Retalho').reduce((sum, item) => sum + Number(item.quantity || 0), 0)
  const availableArea = inventory.reduce((sum, item) => sum + item.length * item.width * Number(item.quantity || 0), 0)

  const reservationCount = (item) => Number((item.type === 'Retalho' ? reservedRemnants : reservedSlabs)[String(item.id)] || 0)
  const reservationOrders = (item) => orders.filter((order) => {
    if (order.stage === 'Concluída') return false
    const reservations = item.type === 'Chapa'
      ? order.slabReservations || {}
      : order.remnantReservations || getQuoteRemnantReservations(quotes.find((quote) => quote.id === order.quoteId) || {})
    return Number(reservations[String(item.id)] || 0) > 0
  })
  const getTotalQuantity = (item) => Number(item.quantity || 0) + reservationCount(item)

  const openNewItem = () => {
    setEditingItem(null)
    setDraft(blankDraft(materials))
    setError('')
    setModal(true)
  }

  const openEditItem = (item) => {
    setEditingItem(item)
    setDraft({
      ...item,
      quantity: getTotalQuantity(item),
      cost: item.cost ?? '',
      observation: item.observation ?? item.notes ?? '',
    })
    setError('')
    setModal(true)
  }

  const commitInventory = (nextInventory) => {
    if (onChangeInventory) return onChangeInventory(nextInventory)
    onInventory(nextInventory)
    const stockByMaterial = nextInventory.reduce((stock, item) => {
      if (item.type === 'Chapa') {
        const materialId = String(item.materialId)
        stock[materialId] = (stock[materialId] || 0) + Number(item.quantity || 0)
      }
      return stock
    }, {})
    onMaterials((current) => current.map((material) => ({
      ...material,
      stock: stockByMaterial[String(material.id)] || 0,
    })))
    return true
  }

  const save = (event) => {
    event.preventDefault()
    const length = Number(draft.length)
    const width = Number(draft.width)
    const totalQuantity = Number(draft.quantity)
    if (!['Chapa', 'Retalho'].includes(draft.type)) {
      setError('Selecione um tipo de estoque válido.')
      return
    }
    if (!materials.some((material) => String(material.id) === String(draft.materialId))) {
      setError('Selecione um material válido antes de registrar o estoque.')
      return
    }
    if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(width) || width <= 0) {
      setError('Comprimento e largura devem ser números maiores que zero.')
      return
    }
    if (!Number.isInteger(totalQuantity) || totalQuantity < 0) {
      setError('A quantidade física deve ser um número inteiro igual ou maior que zero.')
      return
    }

    const currentItem = editingItem && inventory.find((item) => item.id === editingItem.id)
    const currentReserved = currentItem ? reservationCount(currentItem) : 0
    const nextReserved = currentItem && draft.type === currentItem.type ? currentReserved : 0
    if (totalQuantity < nextReserved) {
      const ordersUsingItem = reservationOrders(currentItem)
      const usage = ordersUsingItem.map((order) => `${order.id} (${(currentItem.type === 'Chapa' ? order.slabReservations : order.remnantReservations)?.[String(currentItem.id)] || 0})`).join(', ')
      setError(`Quantidade total não pode ser menor que ${nextReserved} reservado(s)${usage ? ` pela(s) OS ${usage}` : ''}.`)
      return
    }
    const hasReservation = currentReserved > 0
    const changesProtectedData = currentItem && (
      draft.type !== currentItem.type
      || String(draft.materialId) !== String(currentItem.materialId)
      || length !== Number(currentItem.length)
      || width !== Number(currentItem.width)
    )
    if (hasReservation && changesProtectedData) {
      const orderNames = reservationOrders(currentItem).map((order) => order.id).join(', ')
      setError(`Material, tipo e dimensões não podem mudar enquanto o item está reservado pela(s) OS ${orderNames}. Ajuste apenas quantidade ou localização.`)
      return
    }
    if (currentItem?.generatedForQuote && draft.type !== 'Retalho') {
      setError('Não é possível alterar o tipo de uma sobra vinculada a um plano de corte; isso preserva a rastreabilidade.')
      return
    }

    const availableQuantity = totalQuantity - nextReserved
    const item = {
      ...(currentItem || {}),
      ...draft,
      id: currentItem?.id || makeId('stock'),
      materialId: String(draft.materialId),
      length,
      width,
      quantity: availableQuantity,
      location: String(draft.location || '').trim(),
      ...(draft.type === 'Retalho'
        ? { cost: draft.cost === '' ? undefined : Math.max(0, Number(draft.cost) || 0), observation: String(draft.observation || '').trim() }
        : {}),
    }
    if (currentItem) {
      if (!commitInventory(inventory.map((entry) => entry.id === currentItem.id ? item : entry))) return
    } else {
      if (!commitInventory([item, ...inventory])) return
    }
    setError('')
    setModal(false)
  }

  const setTotalQuantity = (item, value) => {
    const quantity = Number(value)
    if (!Number.isInteger(quantity) || quantity < 0) {
      setError('A quantidade deve ser um número inteiro igual ou maior que zero.')
      setQuantityDrafts((current) => ({ ...current, [item.id]: String(getTotalQuantity(item)) }))
      return false
    }
    const reserved = reservationCount(item)
    if (quantity < reserved) {
      const orderNames = reservationOrders(item).map((order) => order.id).join(', ')
      setError(`A quantidade não pode ficar abaixo das ${reserved} unidade(s) reservada(s)${orderNames ? ` pela(s) OS ${orderNames}` : ''}.`)
      setQuantityDrafts((current) => ({ ...current, [item.id]: String(getTotalQuantity(item)) }))
      return false
    }
    const availableQuantity = quantity - reserved
    const nextInventory = inventory.map((entry) => entry.id === item.id ? { ...entry, quantity: availableQuantity } : entry)
    if (!commitInventory(nextInventory)) {
      setQuantityDrafts((current) => ({ ...current, [item.id]: String(getTotalQuantity(item)) }))
      return false
    }
    setQuantityDrafts((current) => {
      const next = { ...current }
      delete next[item.id]
      return next
    })
    setError('')
    return true
  }

  const remove = (item) => {
    const reserved = reservationCount(item)
    if (reserved > 0) {
      const orderNames = reservationOrders(item).map((order) => order.id).join(', ')
      setError(`Este item tem ${reserved} unidade(s) reservada(s) pela(s) OS ${orderNames} e não pode ser removido.`)
      return
    }
    if (!commitInventory(inventory.filter((entry) => entry.id !== item.id))) return
    setError('')
  }

  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><h2 className="font-heading text-2xl font-extrabold tracking-tight text-ink">Estoque de materiais</h2><p className="mt-1 text-sm text-gray-500">Ajuste quantidades físicas sem comprometer as reservas das ordens de serviço.</p></div>
      <button className="btn-primary self-start" onClick={openNewItem}><CirclePlus size={17} /> Registrar item</button>
    </div>
    <div className="grid gap-4 sm:grid-cols-3">
      <div className="card flex items-center gap-4 p-5"><div className="rounded-xl bg-[#eef4df] p-3 text-[#799a36]"><Gem size={20} /></div><div><p className="text-xs text-gray-500">Chapas disponíveis</p><p className="mt-1 font-heading text-xl font-extrabold text-ink">{slabCount} <span className="text-xs font-medium text-gray-400">unidades</span></p></div></div>
      <div className="card flex items-center gap-4 p-5"><div className="rounded-xl bg-blue-50 p-3 text-blue-600"><Boxes size={20} /></div><div><p className="text-xs text-gray-500">Retalhos disponíveis</p><p className="mt-1 font-heading text-xl font-extrabold text-ink">{remnantCount} <span className="text-xs font-medium text-gray-400">peças</span></p></div></div>
      <div className="card flex items-center gap-4 p-5"><div className="rounded-xl bg-gray-100 p-3 text-gray-600"><Gem size={20} /></div><div><p className="text-xs text-gray-500">Área disponível registrada</p><p className="mt-1 font-heading text-xl font-extrabold text-ink">{number(availableArea)} <span className="text-xs font-medium text-gray-400">m²</span></p></div></div>
    </div>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">{error}</p>}
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4 md:px-6">
        <div className="flex rounded-xl bg-gray-100 p-1">{['Todos', 'Chapa', 'Retalho'].map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-lg px-4 py-2 text-xs font-bold ${filter === value ? 'bg-white text-ink shadow-sm' : 'text-gray-500'}`}>{value}</button>)}</div>
        <div className="relative w-full sm:w-64"><Search size={15} className="absolute left-3 top-2.5 text-gray-400" /><input className="field !py-2 !pl-9 text-xs" placeholder="Buscar material..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1050px] text-left">
          <thead><tr className="bg-gray-50/70 text-[10px] uppercase tracking-wider text-gray-400"><th className="px-6 py-3 font-semibold">Material</th><th className="px-4 py-3 font-semibold">Tipo / dimensões</th><th className="px-4 py-3 font-semibold">Físico / reservado / disponível</th><th className="px-4 py-3 font-semibold">Ajuste rápido</th><th className="px-4 py-3 font-semibold">Localização / origem</th><th className="px-4 py-3" /></tr></thead>
          <tbody className="divide-y divide-gray-100">
            {filtered.map((item) => {
              const material = materials.find((entry) => String(entry.id) === String(item.materialId))
              const reserved = reservationCount(item)
              const total = getTotalQuantity(item)
              const ordersUsingItem = reservationOrders(item)
              return <tr key={item.id} className="text-xs">
                <td className="px-6 py-4 font-bold text-gray-800">{material?.name || 'Material removido'}<p className="mt-1 font-normal text-gray-400">{number(item.length * item.width)} m² por unidade</p></td>
                <td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${item.type === 'Retalho' ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-700'}`}>{item.type}</span><p className="mt-2 text-gray-600">{number(item.length)} × {number(item.width)} m</p></td>
                <td className="px-4 py-4"><p><b>{total}</b> físico <span className="text-gray-400">/ {reserved} reservado / {item.quantity} disponível</span></p>{ordersUsingItem.length > 0 && <p className="mt-1 text-[10px] text-amber-700">OS: {ordersUsingItem.map((order) => order.id).join(', ')}</p>}</td>
                <td className="px-4 py-4"><div className="flex items-center gap-1"><button type="button" aria-label={`Diminuir quantidade física de ${material?.name || item.type}`} className="rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50 disabled:opacity-40" disabled={total <= reserved} onClick={() => setTotalQuantity(item, Number(quantityDrafts[item.id] ?? total) - 1)}><Minus size={13} /></button><input aria-label={`Quantidade física de ${material?.name || item.type}`} className="field !w-16 !py-2 text-center" type="number" min={reserved} step="1" value={quantityDrafts[item.id] ?? total} onChange={(event) => setQuantityDrafts((current) => ({ ...current, [item.id]: event.target.value }))} onBlur={(event) => setTotalQuantity(item, event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); setTotalQuantity(item, event.currentTarget.value) } }} /><button type="button" aria-label={`Aumentar quantidade física de ${material?.name || item.type}`} className="rounded-lg border border-gray-200 p-2 text-gray-600 hover:bg-gray-50" onClick={() => setTotalQuantity(item, Number(quantityDrafts[item.id] ?? total) + 1)}><Plus size={13} /></button></div></td>
                <td className="px-4 py-4 text-gray-500">{item.location || '—'}{item.generatedForQuote && <p className="mt-1 text-[10px] text-blue-700">Gerado no plano · {item.generatedForQuote}</p>}{item.observation && <p className="mt-1 text-[10px] text-gray-400">{item.observation}</p>}</td>
                <td className="px-4 py-4"><div className="flex gap-1"><button type="button" aria-label="Editar item do estoque" title="Editar item" onClick={() => openEditItem(item)} className="rounded-lg p-2 text-gray-500 hover:bg-[#eef4df] hover:text-[#6f8935]"><Pencil size={15} /></button><button type="button" aria-label="Remover do estoque" title={reserved > 0 ? `Reservado pela(s) OS ${ordersUsingItem.map((order) => order.id).join(', ')}` : 'Remover do estoque'} disabled={reserved > 0} onClick={() => remove(item)} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"><Trash2 size={15} /></button></div></td>
              </tr>
            })}
          </tbody>
        </table>
        {!filtered.length && <div className="py-12 text-center text-sm text-gray-400">Nenhum item encontrado no estoque.</div>}
      </div>
    </section>
    {modal && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(false) }}>
      <form onSubmit={save} className="my-auto w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between"><div><h3 className="font-heading text-lg font-extrabold text-ink">{editingItem ? 'Editar item do estoque' : 'Registrar estoque'}</h3><p className="mt-1 text-xs text-gray-500">Quantidade informada é o total físico, incluindo as unidades reservadas.</p></div><button type="button" aria-label="Fechar" onClick={() => setModal(false)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X size={18} /></button></div>
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">{error}</p>}
        {editingItem && <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl bg-gray-50 p-3 text-center text-[11px]"><div><span className="block text-gray-500">Físico</span><b>{getTotalQuantity(editingItem)}</b></div><div><span className="block text-gray-500">Reservado</span><b>{reservationCount(editingItem)}</b></div><div><span className="block text-gray-500">Disponível</span><b>{editingItem.quantity}</b></div></div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className="label">Tipo de item</span><select className="field" value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}><option>Chapa</option><option>Retalho</option></select></label>
          <label><span className="label">Material</span><select className="field" required value={draft.materialId} onChange={(event) => setDraft({ ...draft, materialId: event.target.value })}>{materials.map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}</select></label>
          <label><span className="label">Comprimento (m)</span><input className="field" type="number" min=".01" step=".01" required value={draft.length} onChange={(event) => setDraft({ ...draft, length: event.target.value })} /></label>
          <label><span className="label">Largura (m)</span><input className="field" type="number" min=".01" step=".01" required value={draft.width} onChange={(event) => setDraft({ ...draft, width: event.target.value })} /></label>
          <label><span className="label">Quantidade física total</span><input className="field" type="number" min={editingItem ? reservationCount(editingItem) : 0} step="1" required value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.value })} /></label>
          <label><span className="label">Localização</span><input className="field" placeholder="Ex.: Prateleira 2" value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value })} /></label>
          {draft.type === 'Retalho' && <>
            <label><span className="label">Custo total do retalho (R$)</span><input className="field" type="number" min="0" step=".01" value={draft.cost ?? ''} onChange={(event) => setDraft({ ...draft, cost: event.target.value })} /></label>
            <label className="sm:col-span-2"><span className="label">Observação</span><textarea className="field min-h-20" value={draft.observation || ''} onChange={(event) => setDraft({ ...draft, observation: event.target.value })} /></label>
          </>}
        </div>
        {editingItem?.generatedForQuote && <p className="mt-3 rounded-lg bg-blue-50 p-3 text-[11px] text-blue-800">Rastreabilidade preservada: orçamento {editingItem.generatedForQuote} · plano {editingItem.generatedPlanId || '—'} · chapa de origem {editingItem.sourceStockId || '—'} / unidade {editingItem.sourceStockUnit ?? '—'}.</p>}
        <div className="mt-6 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(false)}>Cancelar</button><button type="submit" className="btn-primary">{editingItem ? 'Salvar alterações' : 'Salvar item'}</button></div>
      </form>
    </div>}
  </div>
}
