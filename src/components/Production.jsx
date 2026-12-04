import { useMemo } from 'react'
import { ArrowRight, Clock3, Gem, MapPin, MoveRight, Phone } from 'lucide-react'
import { currency } from '../utils'

const stages = ['Aguardando medição', 'Corte na serra', 'Acabamento', 'Instalação', 'Concluída']

export default function Production({ orders, quotes, onOrders }) {
  const grouped = useMemo(() => stages.map((stage) => ({ stage, items: orders.filter((order) => order.stage === stage) })), [orders])
  const advance = (order) => {
    const next = stages[stages.indexOf(order.stage) + 1]
    if (!next) return
    onOrders((current) => current.map((item) => item.id === order.id ? { ...item, stage: next, updatedAt: new Date().toISOString() } : item))
  }
  const completed = orders.filter((order) => order.stage === 'Concluída').length

  return <div className="space-y-6">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="font-heading text-2xl font-extrabold tracking-tight text-ink">Ordens de serviço</h2><p className="mt-1 text-sm text-gray-500">Da medição à instalação: visão completa do fluxo de produção.</p></div><div className="flex gap-2"><div className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs"><span className="text-gray-500">Em andamento </span><b className="text-ink">{orders.length - completed}</b></div><div className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs"><span className="text-gray-500">Concluídas </span><b className="text-emerald-700">{completed}</b></div></div></div>
    <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-5">
      {grouped.map(({ stage, items }, index) => <section key={stage} className="rounded-2xl border border-gray-200 bg-[#f0f1ee] p-3.5">
        <div className="mb-3 flex items-center justify-between px-1"><div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${index === 0 ? 'bg-amber-400' : index === 1 ? 'bg-blue-500' : index === 2 ? 'bg-violet-500' : 'bg-emerald-500'}`} /><h3 className="text-xs font-extrabold text-gray-700">{stage}</h3></div><span className="rounded-md bg-white px-2 py-1 text-[10px] font-bold text-gray-500">{items.length}</span></div>
        <div className="min-h-36 space-y-3">
          {items.map((order) => {
            const quote = quotes.find((item) => item.id === order.quoteId)
            return <article key={order.id} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between"><span className="rounded-md bg-gray-100 px-2 py-1 text-[9px] font-bold text-gray-500">{order.id}</span>{index < stages.length - 1 && <button aria-label="Avançar etapa" title="Avançar etapa" onClick={() => advance(order)} className="rounded-lg p-1.5 text-gray-400 hover:bg-[#eef4df] hover:text-[#6f8935]"><ArrowRight size={15} /></button>}</div>
              <p className="mt-2 text-[10px] text-gray-500">Orçamento vinculado: <b className="text-gray-700">{order.quoteId || 'não informado'}</b></p>
              <p className="mt-1 text-[10px] text-gray-500">Reservas registradas: <b className="text-gray-700">{Object.values(order.slabReservations || {}).reduce((sum, quantity) => sum + Number(quantity || 0), 0)} chapa(s)</b> · <b className="text-gray-700">{Object.values(order.remnantReservations || {}).reduce((sum, quantity) => sum + Number(quantity || 0), 0)} retalho(s)</b></p>
              <h4 className="mt-3 text-sm font-extrabold text-ink">{order.customer}</h4>
              <p className="mt-1 flex items-center gap-1 text-[11px] text-gray-500"><Gem size={12} /> {order.room} · {quote?.pieces?.length || 0} peça(s)</p>
              {quote?.customer?.address && <p className="mt-2 flex items-start gap-1 text-[10px] leading-relaxed text-gray-400"><MapPin size={12} className="mt-0.5 shrink-0" />{quote.customer.address}</p>}
              <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3"><span className="text-xs font-extrabold text-ink">{currency(order.total)}</span><span className="flex items-center gap-1 text-[9px] text-gray-400"><Clock3 size={11} />{new Date(order.updatedAt).toLocaleDateString('pt-BR')}</span></div>
              {quote?.customer?.phone && <a className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gray-50 py-2 text-[10px] font-bold text-gray-600 hover:bg-gray-100" href={`https://wa.me/${quote.customer.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer"><Phone size={12} /> Falar com cliente</a>}
            </article>
          })}
          {!items.length && <div className="grid min-h-32 place-items-center rounded-xl border border-dashed border-gray-300 text-center text-[11px] text-gray-400">Nenhuma OS nesta etapa</div>}
        </div>
      </section>)}
    </div>
    <div className="flex items-center gap-2 text-[11px] text-gray-400"><MoveRight size={14} /> Use a seta de cada OS para avançar no fluxo de produção.</div>
  </div>
}
