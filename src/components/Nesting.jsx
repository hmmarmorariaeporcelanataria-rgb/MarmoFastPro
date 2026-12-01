import { useMemo, useState } from 'react'
import { AlertCircle, Boxes, Check, ChevronDown, Plus, Scissors, Sparkles, Trash2 } from 'lucide-react'
import { getQuoteRemnantReservations, number } from '../utils'
import NestingViewer from './NestingViewer'

function quoteEnvironments(quote) {
  if (Array.isArray(quote?.environments)) return quote.environments
  return [{ id: 'default-room', name: quote?.room || 'Ambiente', pieces: quote?.pieces || [] }]
}

function pieceFitsRemnant(piece, remnant, material) {
  const length = Number(piece.length ?? piece.lengthM) || 0
  const width = Number(piece.width ?? piece.widthM) || 0
  const backsplash = Number(piece.backsplashHeight) || Number(piece.backsplashHeightCm) / 100 || 0
  const skirt = Number(piece.skirtHeightCm) / 100 || 0
  const pieces = [
    [length, width],
    ...(backsplash > 0 ? [[length, backsplash]] : []),
    ...(skirt > 0 ? [[length, skirt]] : []),
  ]
  const canRotate = !(material?.bookmatch || material?.veinDirection || material?.grainDirection)
  const fits = ([partLength, partWidth]) => (
    (partLength <= remnant.length && partWidth <= remnant.width)
    || (canRotate && partWidth <= remnant.length && partLength <= remnant.width)
  )
  const requiredArea = pieces.reduce((sum, [partLength, partWidth]) => sum + partLength * partWidth, 0)
  return pieces.every(fits) && requiredArea <= remnant.length * remnant.width
}

function getPieceRows(quote, materials, inventory, order) {
  const ownReservations = order?.remnantReservations || getQuoteRemnantReservations(quote)
  return quoteEnvironments(quote).flatMap((environment) => (environment.pieces || environment.items || []).map((piece) => {
    const material = materials.find((item) => String(item.id) === String(piece.materialId ?? piece.slabId))
    const compatibleRemnants = inventory
      .filter((item) => item.type === 'Retalho' && String(item.materialId) === String(piece.materialId ?? piece.slabId))
      .filter((item) => {
        const available = Number(item.quantity || 0) + Number(ownReservations[String(item.id)] || 0)
        return available > 0 && pieceFitsRemnant(piece, item, material)
      })
      .sort((left, right) => left.length * left.width - right.length * right.width)
    return {
      environment,
      piece,
      material,
      compatibleRemnants,
      name: piece.name || piece.pieceType || 'Peça sem nome',
      key: `${environment.id || environment.name}:${piece.id || piece.name}`,
    }
  }))
}

function updateQuotePiece(quote, row, remnantId) {
  const environments = quoteEnvironments(quote).map((environment) => {
    if (environment !== row.environment && String(environment.id) !== String(row.environment.id)) return environment
    const pieces = (environment.pieces || environment.items || []).map((piece) => (
      piece === row.piece || String(piece.id) === String(row.piece.id)
        ? { ...piece, remnantId }
        : piece
    ))
    return { ...environment, pieces }
  })
  return {
    ...quote,
    environments,
    pieces: environments.flatMap((environment) => environment.pieces || environment.items || []),
  }
}

export default function Nesting({ orders, quotes, materials, inventory, onSaveQuote, onRegisterRemnants, setPage }) {
  const eligibleQuotes = useMemo(() => quotes
    .filter((quote) => quote.status === 'Aprovado')
    .map((quote) => ({
      quote,
      order: orders.find((item) => String(item.quoteId) === String(quote.id)),
    }))
    .filter(({ order }) => !order || order.stage !== 'Concluída'), [quotes, orders])
  const [selectedQuoteId, setSelectedQuoteId] = useState('')
  const [prioritizeRemnants, setPrioritizeRemnants] = useState(null)
  const [message, setMessage] = useState('')
  const [manualMode, setManualMode] = useState(false)
  const [manualPieces, setManualPieces] = useState([])
  const [manualDraft, setManualDraft] = useState({
    name: '',
    materialId: materials[0]?.id || '',
    length: '',
    width: '',
    quantity: 1,
  })
  const [manualError, setManualError] = useState('')
  const selected = eligibleQuotes.find(({ quote }) => String(quote.id) === String(selectedQuoteId)) || eligibleQuotes[0]
  const selectedQuote = selected?.quote
  const planInventory = useMemo(() => inventory.map((item) => item.type === 'Chapa'
    ? {
      ...item,
      quantity: Number(item.quantity || 0) + Number(selected?.order?.slabReservations?.[String(item.id)] || 0),
    }
    : item), [inventory, selected?.order])
  const reservedSlabs = selected?.order?.slabReservations
  const rows = useMemo(() => selectedQuote
    ? getPieceRows(selectedQuote, materials, inventory, selected.order)
    : [], [selectedQuote, selected?.order, materials, inventory])
  const suggestedRows = rows.filter((row) => row.compatibleRemnants.length > 0 && !row.piece.remnantId)
  const linkedRows = rows.filter((row) => row.piece.remnantId)

  const savePieceOrigin = (row, remnantId) => {
    const updatedQuote = updateQuotePiece(selectedQuote, row, remnantId)
    const saved = onSaveQuote(updatedQuote)
    if (saved) {
      setMessage(remnantId ? `Retalho vinculado à peça "${row.name}".` : `A peça "${row.name}" voltará a usar chapa inteira.`)
    }
  }

  const addManualPiece = (event) => {
    event.preventDefault()
    const length = Number(manualDraft.length)
    const width = Number(manualDraft.width)
    const quantity = Number(manualDraft.quantity)
    if (!manualDraft.name.trim() || !materials.some((item) => String(item.id) === String(manualDraft.materialId))) {
      setManualError('Informe a descrição da peça e selecione um material.')
      return
    }
    if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(width) || width <= 0) {
      setManualError('Comprimento e largura devem ser maiores que zero.')
      return
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
      setManualError('A quantidade deve ser um número inteiro entre 1 e 1000.')
      return
    }
    setManualPieces((current) => [...current, {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: manualDraft.name.trim(),
      pieceType: 'Peça avulsa',
      materialId: manualDraft.materialId,
      length,
      width,
      quantity,
      edgeFinishes: {},
    }])
    setManualDraft((current) => ({ ...current, name: '', length: '', width: '', quantity: 1 }))
    setManualError('')
  }
  const manualQuote = {
    id: 'PLANO-AVULSO',
    status: 'Manual',
    customer: { name: 'Peças avulsas', phone: '', address: '' },
    environments: [{ id: 'manual-room', name: 'Peças avulsas', pieces: manualPieces }],
  }

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-2"><Scissors size={20} className="text-[#799a36]" /><h2 className="font-heading text-2xl font-extrabold tracking-tight text-ink">Plano de corte</h2></div>
        <p className="mt-1 text-sm text-gray-500">Prepare o nesting das OS aprovadas e confira o aproveitamento antes de liberar o corte.</p>
      </div>
      <label className="w-full max-w-xl">
        <span className="label">Obra / ordem de serviço</span>
        <div className="relative">
          <select className="field appearance-none pr-10" value={selectedQuote?.id || ''} onChange={(event) => { setSelectedQuoteId(event.target.value); setPrioritizeRemnants(null); setMessage('') }}>
            {eligibleQuotes.map(({ quote, order }) => <option key={quote.id} value={quote.id}>{order?.id || quote.osId || quote.id} · {quote.customer?.name || 'Cliente'} · {quote.environments?.[0]?.name || quote.room || 'Obra'}</option>)}
          </select>
          <ChevronDown size={16} className="pointer-events-none absolute right-3 top-3 text-gray-400" />
        </div>
      </label>
    </div>

    <div className="flex flex-wrap gap-2">
      <button type="button" className={`rounded-xl px-4 py-2.5 text-xs font-bold ${!manualMode ? 'bg-ink text-white' : 'border border-gray-200 bg-white text-gray-600'}`} onClick={() => setManualMode(false)}>OS aprovada</button>
      <button type="button" className={`rounded-xl px-4 py-2.5 text-xs font-bold ${manualMode ? 'bg-ink text-white' : 'border border-gray-200 bg-white text-gray-600'}`} onClick={() => setManualMode(true)}>Peças manuais / avulsas</button>
    </div>

    {manualMode ? <section className="space-y-5">
      <section className="card space-y-4 p-4 sm:p-5">
        <div><h3 className="font-heading text-base font-extrabold text-ink">Adicionar peça avulsa ao plano</h3><p className="mt-1 text-xs text-gray-500">Peças temporárias para simular chapas, aproveitamento e sequência de corte sem vincular a um orçamento.</p></div>
        <form onSubmit={addManualPiece} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label className="sm:col-span-2"><span className="label">Nome da peça</span><input className="field" value={manualDraft.name} onChange={(event) => setManualDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Ex.: Bancada da lavanderia" /></label>
          <label className="sm:col-span-2"><span className="label">Material</span><select className="field" value={manualDraft.materialId} onChange={(event) => setManualDraft((current) => ({ ...current, materialId: event.target.value }))}><option value="">Selecione</option>{materials.map((material) => <option key={material.id} value={material.id}>{material.name}</option>)}</select></label>
          <label><span className="label">Comprimento (m)</span><input className="field" type="number" min=".001" step=".001" value={manualDraft.length} onChange={(event) => setManualDraft((current) => ({ ...current, length: event.target.value }))} /></label>
          <label><span className="label">Largura (m)</span><input className="field" type="number" min=".001" step=".001" value={manualDraft.width} onChange={(event) => setManualDraft((current) => ({ ...current, width: event.target.value }))} /></label>
          <label><span className="label">Quantidade</span><input className="field" type="number" min="1" max="1000" step="1" value={manualDraft.quantity} onChange={(event) => setManualDraft((current) => ({ ...current, quantity: event.target.value }))} /></label>
          <div className="flex items-end"><button className="btn-primary w-full justify-center !py-2.5 text-xs"><Plus size={15} /> Adicionar ao plano</button></div>
        </form>
        {manualError && <p role="alert" className="text-xs font-semibold text-red-700">{manualError}</p>}
        {manualPieces.length > 0 && <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="bg-gray-50 text-[10px] uppercase tracking-wide text-gray-400"><tr><th className="px-3 py-2">Peça</th><th className="px-3 py-2">Material</th><th className="px-3 py-2">Medidas</th><th className="px-3 py-2">Qtd.</th><th className="px-3 py-2"></th></tr></thead>
            <tbody className="divide-y divide-gray-100">{manualPieces.map((piece) => <tr key={piece.id}>
              <td className="px-3 py-2 font-semibold text-ink">{piece.name}</td>
              <td className="px-3 py-2">{materials.find((material) => String(material.id) === String(piece.materialId))?.name || 'Material removido'}</td>
              <td className="px-3 py-2 tabular-nums">{number(piece.length)} × {number(piece.width)} m</td>
              <td className="px-3 py-2">{piece.quantity}</td>
              <td className="px-3 py-2 text-right"><button type="button" aria-label={`Excluir ${piece.name}`} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" onClick={() => setManualPieces((current) => current.filter((item) => item.id !== piece.id))}><Trash2 size={15} /></button></td>
            </tr>)}</tbody>
          </table>
        </div>}
      </section>
      {manualPieces.length
        ? <NestingViewer quote={manualQuote} materials={materials} inventory={inventory} />
        : <p className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-xs text-gray-500">Adicione ao menos uma peça para gerar o plano de corte avulso.</p>}
    </section> : !selectedQuote ? <section className="card grid justify-items-center gap-3 p-10 text-center">
      <div className="rounded-2xl bg-[#eef4df] p-4 text-[#799a36]"><Boxes size={25} /></div>
      <div><h3 className="font-heading text-lg font-extrabold text-ink">Nenhuma OS aprovada pendente de corte</h3><p className="mt-1 max-w-md text-sm text-gray-500">Aprove um orçamento para carregá-lo aqui e gerar seu plano de corte.</p></div>
      <button type="button" className="btn-primary" onClick={() => setPage('quotes')}>Ir para orçamentos</button>
    </section> : <>
      <section className="card flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Projeto selecionado</p>
          <h3 className="mt-1 font-heading text-lg font-extrabold text-ink">{selected.order?.id || selectedQuote.osId || selectedQuote.id} · {selectedQuote.customer?.name || 'Cliente'}</h3>
          <p className="mt-1 text-xs text-gray-500">{rows.length} peça(s) · {new Set(rows.map((row) => row.material?.id).filter(Boolean)).size} material(is) · Etapa: {selected.order?.stage || 'Aguardando medição'}</p>
        </div>
        {selected.order && <span className="rounded-full bg-blue-50 px-3 py-1.5 text-[10px] font-bold text-blue-700">OS em produção</span>}
      </section>

      <section className="card space-y-4 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-blue-50 p-2.5 text-blue-700"><Sparkles size={17} /></div>
          <div className="flex-1">
            <h3 className="text-sm font-extrabold text-ink">Priorizar retalhos do estoque?</h3>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">Confira as sobras compatíveis antes de consumir chapas inteiras. Ao vincular um retalho, a reserva do estoque é atualizada junto com a OS.</p>
            {prioritizeRemnants === null && <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn-primary !py-2 text-xs" onClick={() => setPrioritizeRemnants(true)}>Sim, verificar retalhos</button>
              <button type="button" className="btn-secondary !py-2 text-xs" onClick={() => setPrioritizeRemnants(false)}>Continuar com chapas</button>
            </div>}
          </div>
        </div>
        {prioritizeRemnants && <div className="space-y-3">
          {suggestedRows.map((row) => <div key={row.key} className="flex flex-col gap-3 rounded-xl border border-blue-100 bg-blue-50/60 p-3 sm:flex-row sm:items-center">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-ink">{row.environment.name}: {row.name}</p>
              <p className="mt-1 text-[10px] text-gray-500">{number(row.piece.length)} × {number(row.piece.width)} m · {row.material?.name || 'Material'}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {row.compatibleRemnants.map((remnant) => {
                const available = Number(remnant.quantity || 0) + Number((selected.order?.remnantReservations || getQuoteRemnantReservations(selectedQuote))[String(remnant.id)] || 0)
                return <button type="button" key={remnant.id} onClick={() => savePieceOrigin(row, remnant.id)} className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-left text-[10px] font-semibold text-blue-900 hover:border-blue-400">
                  <span className="block">{number(remnant.length)} × {number(remnant.width)} m · {available} un.</span>
                  <span className="mt-0.5 block text-blue-600">{remnant.location || `Retalho ${remnant.id}`} · Usar</span>
                </button>
              })}
            </div>
          </div>)}
          {linkedRows.map((row) => {
            const remnant = inventory.find((item) => String(item.id) === String(row.piece.remnantId))
            return <div key={row.key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50 p-3">
              <p className="text-xs text-emerald-900"><Check size={14} className="mr-1 inline" />{row.environment.name}: {row.name} · {remnant ? `${number(remnant.length)} × ${number(remnant.width)} m` : 'retalho vinculado'} </p>
              <button type="button" className="text-[10px] font-bold text-emerald-800 underline" onClick={() => savePieceOrigin(row, '')}>Voltar para chapa</button>
            </div>
          })}
          {!suggestedRows.length && !linkedRows.length && <p className="flex items-center gap-2 rounded-lg bg-gray-50 p-3 text-xs text-gray-500"><AlertCircle size={15} />Nenhum retalho disponível com medidas compatíveis para as peças desta OS.</p>}
        </div>}
        {prioritizeRemnants === false && <p className="text-xs text-gray-500">O plano seguirá considerando chapas inteiras e os retalhos que já estejam vinculados às peças.</p>}
        {message && <p role="status" className="text-xs font-semibold text-emerald-700">{message}</p>}
      </section>

      <NestingViewer
        quote={selectedQuote}
        materials={materials}
        inventory={planInventory}
        reservedSlabs={selected.order && Object.keys(reservedSlabs || {}).length > 0 ? reservedSlabs : null}
        processedSlabUnits={selected.order?.generatedSlabUnits || []}
        onRegisterRemnants={(plan) => onRegisterRemnants(selectedQuote, plan)}
      />
    </>}
  </div>
}
