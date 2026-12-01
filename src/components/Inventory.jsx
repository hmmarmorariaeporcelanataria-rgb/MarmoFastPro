import { useMemo, useState } from 'react'
import { Boxes, CirclePlus, Gem, Search, Trash2, X } from 'lucide-react'
import { number, makeId } from '../utils'

export default function Inventory({ inventory, materials, reservedRemnants = {}, reservedSlabs = {}, onInventory, onMaterials }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('Todos')
  const [modal, setModal] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState({ type: 'Chapa', materialId: materials[0]?.id || '', length: 3.05, width: 1.85, quantity: 1, location: '' })
  const filtered = useMemo(() => inventory.filter((item) => {
    const material = materials.find((entry) => entry.id === item.materialId)
    return (filter === 'Todos' || item.type === filter) && (material?.name || '').toLowerCase().includes(query.toLowerCase())
  }), [inventory, materials, filter, query])
  const slabCount = inventory.filter((item) => item.type === 'Chapa').reduce((sum, item) => sum + Number(item.quantity), 0)
  const remnantCount = inventory.filter((item) => item.type === 'Retalho').reduce((sum, item) => sum + Number(item.quantity), 0)
  const save = (event) => {
    event.preventDefault()
    const length = Number(draft.length)
    const width = Number(draft.width)
    const quantity = Number(draft.quantity)
    if (!materials.some((material) => String(material.id) === String(draft.materialId))) {
      setError('Selecione um material válido antes de registrar o estoque.')
      return
    }
    if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(width) || width <= 0) {
      setError('Comprimento e largura devem ser números maiores que zero.')
      return
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      setError('A quantidade deve ser um número inteiro maior que zero.')
      return
    }
    const item = { ...draft, id: makeId('stock'), materialId: String(draft.materialId), length, width, quantity }
    onInventory((current) => [item, ...current])
    if (item.type === 'Chapa') onMaterials((current) => current.map((material) => material.id === item.materialId ? { ...material, stock: Number(material.stock || 0) + item.quantity } : material))
    setError('')
    setModal(false)
  }
  const remove = (item) => {
    const reserved = Number((item.type === 'Retalho' ? reservedRemnants : reservedSlabs)[String(item.id)] || 0)
    if (reserved > 0) {
      setError(`Este ${item.type === 'Retalho' ? 'retalho' : 'lote de chapas'} está reservado por uma ordem de serviço ativa e não pode ser removido.`)
      return
    }
    onInventory((current) => current.filter((entry) => entry.id !== item.id))
    if (item.type === 'Chapa') onMaterials((current) => current.map((material) => material.id === item.materialId ? { ...material, stock: Math.max(0, Number(material.stock || 0) - Number(item.quantity)) } : material))
    setError('')
  }

  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><h2 className="font-heading text-2xl font-extrabold tracking-tight text-ink">Estoque de materiais</h2><p className="mt-1 text-sm text-gray-500">Controle chapas inteiras e aproveite sobras com medidas precisas.</p></div><button className="btn-primary self-start" onClick={() => { setDraft({ type: 'Chapa', materialId: materials[0]?.id || '', length: 3.05, width: 1.85, quantity: 1, location: '' }); setModal(true) }}><CirclePlus size={17} /> Registrar item</button></div>
    <div className="grid gap-4 sm:grid-cols-3">
      <div className="card flex items-center gap-4 p-5"><div className="rounded-xl bg-[#eef4df] p-3 text-[#799a36]"><Gem size={20} /></div><div><p className="text-xs text-gray-500">Chapas disponíveis</p><p className="mt-1 font-heading text-xl font-extrabold text-ink">{slabCount} <span className="text-xs font-medium text-gray-400">unidades</span></p></div></div>
      <div className="card flex items-center gap-4 p-5"><div className="rounded-xl bg-blue-50 p-3 text-blue-600"><Boxes size={20} /></div><div><p className="text-xs text-gray-500">Retalhos reaproveitáveis</p><p className="mt-1 font-heading text-xl font-extrabold text-ink">{remnantCount} <span className="text-xs font-medium text-gray-400">peças</span></p></div></div>
      <div className="card flex items-center gap-4 p-5"><div className="rounded-xl bg-gray-100 p-3 text-gray-600"><Gem size={20} /></div><div><p className="text-xs text-gray-500">Área disponível registrada</p><p className="mt-1 font-heading text-xl font-extrabold text-ink">{number(inventory.reduce((sum, item) => sum + item.length * item.width * item.quantity, 0))} <span className="text-xs font-medium text-gray-400">m²</span></p></div></div>
    </div>
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">{error}</p>}
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 p-4 md:px-6"><div className="flex rounded-xl bg-gray-100 p-1">{['Todos', 'Chapa', 'Retalho'].map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-lg px-4 py-2 text-xs font-bold ${filter === value ? 'bg-white text-ink shadow-sm' : 'text-gray-500'}`}>{value}</button>)}</div><div className="relative w-full sm:w-64"><Search size={15} className="absolute left-3 top-2.5 text-gray-400" /><input className="field !py-2 !pl-9 text-xs" placeholder="Buscar material..." value={query} onChange={(e) => setQuery(e.target.value)} /></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left"><thead><tr className="bg-gray-50/70 text-[10px] uppercase tracking-wider text-gray-400"><th className="px-6 py-3 font-semibold">Material</th><th className="px-4 py-3 font-semibold">Tipo</th><th className="px-4 py-3 font-semibold">Dimensões (m)</th><th className="px-4 py-3 font-semibold">Área</th><th className="px-4 py-3 font-semibold">Quantidade</th><th className="px-4 py-3 font-semibold">Localização / origem</th><th className="px-4 py-3" /></tr></thead><tbody className="divide-y divide-gray-100">{filtered.map((item) => { const material = materials.find((entry) => entry.id === item.materialId); const reserved = Number((item.type === 'Retalho' ? reservedRemnants : reservedSlabs)[String(item.id)] || 0); return <tr key={item.id} className="text-xs"><td className="px-6 py-4 font-bold text-gray-800">{material?.name || 'Material removido'}</td><td className="px-4 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${item.type === 'Retalho' ? 'bg-blue-50 text-blue-700' : 'bg-gray-100 text-gray-700'}`}>{item.type}</span>{reserved > 0 && <span className="ml-2 text-[10px] font-semibold text-amber-700">{reserved} reservado(s)</span>}</td><td className="px-4 py-4 text-gray-600">{number(item.length)} × {number(item.width)}</td><td className="px-4 py-4 text-gray-600">{number(item.length * item.width)} m²</td><td className="px-4 py-4 font-bold text-gray-700">{item.quantity}</td><td className="px-4 py-4 text-gray-500">{item.location || '—'}{item.generatedForQuote && <p className="mt-1 text-[10px] text-blue-700">Gerado no plano · {item.generatedForQuote}</p>}</td><td className="px-4 py-4"><button aria-label="Remover do estoque" title={reserved > 0 ? `${item.type} reservado(s) por uma OS ativa` : 'Remover do estoque'} disabled={reserved > 0} onClick={() => remove(item)} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"><Trash2 size={15} /></button></td></tr> })}</tbody></table>
      {!filtered.length && <div className="py-12 text-center text-sm text-gray-400">Nenhum item encontrado no estoque.</div>}</div>
    </section>
    {modal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(false) }}><form onSubmit={save} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
      <div className="mb-5 flex items-center justify-between"><div><h3 className="font-heading text-lg font-extrabold text-ink">Registrar estoque</h3><p className="mt-1 text-xs text-gray-500">Cadastre uma chapa ou retalho com medidas exatas.</p></div><button type="button" aria-label="Fechar" onClick={() => setModal(false)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X size={18} /></button></div>
      <div className="space-y-3"><label><span className="label">Tipo de item</span><select className="field" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}><option>Chapa</option><option>Retalho</option></select></label><label><span className="label">Material</span><select className="field" required value={draft.materialId} onChange={(e) => setDraft({ ...draft, materialId: e.target.value })}>{materials.map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}</select></label><div className="grid grid-cols-2 gap-3"><label><span className="label">Comprimento (m)</span><input className="field" type="number" min=".01" step=".01" required value={draft.length} onChange={(e) => setDraft({ ...draft, length: e.target.value })} /></label><label><span className="label">Largura (m)</span><input className="field" type="number" min=".01" step=".01" required value={draft.width} onChange={(e) => setDraft({ ...draft, width: e.target.value })} /></label></div><div className="grid grid-cols-2 gap-3"><label><span className="label">Quantidade</span><input className="field" type="number" min="1" step="1" required value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: e.target.value })} /></label><label><span className="label">Localização</span><input className="field" placeholder="Ex.: Prateleira 2" value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} /></label></div></div>
      <div className="mt-6 flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(false)}>Cancelar</button><button type="submit" className="btn-primary">Salvar item</button></div>
    </form></div>}
  </div>
}
