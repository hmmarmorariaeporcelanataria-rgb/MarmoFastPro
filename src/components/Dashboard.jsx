import { ArrowDownRight, ArrowRight, ArrowUpRight, CirclePlus, ClipboardCheck, Clock3, Copy, Gem, MoveUpRight, Trash2, Wallet } from 'lucide-react'
import { currency, number } from '../utils'

function StatCard({ title, value, note, icon: Icon, trend, accent = false }) {
  return <div className="card p-5 md:p-6">
    <div className="flex items-start justify-between"><div><p className="text-xs font-semibold text-gray-500">{title}</p><p className="mt-2 font-heading text-[25px] font-extrabold tracking-tight text-ink">{value}</p></div><div className={`rounded-xl p-2.5 ${accent ? 'bg-[#eef4df] text-[#799a36]' : 'bg-gray-100 text-gray-600'}`}><Icon size={19} /></div></div>
    <div className="mt-4 flex items-center gap-1.5 text-[11px]"><span className={`flex items-center gap-0.5 font-bold ${trend === 'down' ? 'text-orange-600' : 'text-emerald-700'}`}>{trend === 'down' ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />}{note}</span><span className="text-gray-400">vs. mês passado</span></div>
  </div>
}

export default function Dashboard({ data, rates, setPage, onNewQuote, onDuplicateQuote, onDeleteQuote }) {
  const pending = data.quotes.filter((quote) => !['Aprovado', 'Cancelado'].includes(quote.status))
  const approved = data.quotes.filter((quote) => quote.status === 'Aprovado')
  const approvedTotal = approved.reduce((sum, quote) => sum + Number(quote.total || 0), 0)
  const activeOrders = data.orders.length
  const recent = [...data.quotes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 4)
  const fixedMonthly = rates.monthly

  return <div className="space-y-7">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><p className="mb-2 text-xs font-semibold uppercase tracking-[.15em] text-[#809450]">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h2 className="font-heading text-2xl font-extrabold tracking-tight text-ink md:text-[28px]">Bom trabalho, equipe 👋</h2><p className="mt-1 text-sm text-gray-500">Aqui está o resumo da sua operação hoje.</p></div>
      <button className="btn-primary self-start sm:self-auto" onClick={onNewQuote}><CirclePlus size={17} /> Novo orçamento</button>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard title="Orçamentos em aberto" value={pending.length.toString().padStart(2, '0')} note="+2" icon={ClipboardCheck} accent />
      <StatCard title="Vendas aprovadas" value={currency(approvedTotal)} note="+12,8%" icon={Wallet} />
      <StatCard title="OS em produção" value={String(activeOrders).padStart(2, '0')} note="+1" icon={Gem} accent />
      <StatCard title="Custo fixo mensal" value={currency(fixedMonthly)} note="em dia" icon={Clock3} trend="down" />
    </div>
    <div className="grid gap-5 xl:grid-cols-[1.55fr_1fr]">
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-5 md:px-6"><div><h3 className="font-heading text-[15px] font-extrabold text-ink">Orçamentos recentes</h3><p className="mt-1 text-xs text-gray-500">Acompanhe suas últimas propostas</p></div><button onClick={() => setPage('quotes')} className="inline-flex items-center gap-1 text-xs font-bold text-gray-600 hover:text-ink">Ver todos <ArrowRight size={14} /></button></div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left"><thead><tr className="bg-gray-50/70 text-[10px] uppercase tracking-wider text-gray-400"><th className="px-6 py-3 font-semibold">Cliente</th><th className="px-4 py-3 font-semibold">Orçamento</th><th className="px-4 py-3 font-semibold">Ambiente</th><th className="px-4 py-3 font-semibold">Valor</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-4 py-3 text-right font-semibold">Ações</th></tr></thead><tbody className="divide-y divide-gray-100">
            {recent.length ? recent.map((quote) => <tr key={quote.id} className="text-xs"><td className="px-6 py-4 font-bold text-gray-800">{quote.customer?.name || 'Cliente'}<p className="mt-1 text-[10px] font-normal text-gray-400">{quote.customer?.phone}</p></td><td className="px-4 py-4 text-gray-500">{quote.id}</td><td className="px-4 py-4 text-gray-600">{quote.room || quote.environments?.[0]?.name || 'Ambiente'}</td><td className="px-4 py-4 font-bold text-gray-800">{currency(quote.finalPrice ?? quote.total)}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${quote.status === 'Aprovado' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{quote.status || 'Aguardando'}</span></td><td className="px-4 py-3"><div className="flex justify-end gap-1"><button type="button" title={`Duplicar orçamento ${quote.id}`} aria-label={`Duplicar orçamento ${quote.id}`} onClick={() => { onDuplicateQuote?.(quote); setPage('quotes') }} className="grid h-8 w-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-ink"><Copy size={15} /></button><button type="button" title={`Excluir orçamento ${quote.id}`} aria-label={`Excluir orçamento ${quote.id}`} onClick={() => onDeleteQuote?.(quote)} className="grid h-8 w-8 place-items-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button></div></td></tr>) : <tr><td className="px-6 py-8 text-center text-xs text-gray-400" colSpan="6">Seus orçamentos aparecerão aqui.</td></tr>}
          </tbody></table>
        </div>
      </section>
      <section className="card p-5 md:p-6">
        <div className="flex items-start justify-between"><div><h3 className="font-heading text-[15px] font-extrabold text-ink">Saúde financeira</h3><p className="mt-1 text-xs text-gray-500">Indicadores para uma venda segura</p></div><div className="rounded-xl bg-[#eef4df] p-2.5 text-[#799a36]"><Wallet size={19} /></div></div>
        <div className="mt-6 rounded-xl bg-[#f6f8f1] p-4"><div className="flex items-center justify-between text-xs"><span className="font-semibold text-gray-600">Custo fixo por hora produtiva</span><span className="font-extrabold text-ink">{currency(rates.hourly)}</span></div><div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#e5e9dd]"><div className="h-full w-[62%] rounded-full bg-lime-500" /></div><p className="mt-2 text-[10px] text-gray-400">{currency(fixedMonthly)} mensais · {data.settings.productiveHours} h produtivas</p></div>
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3 text-xs"><span className="text-gray-500">Custo fixo por minuto</span><span className="font-bold text-gray-800">{currency(rates.minute)}</span></div>
          <div className="flex items-center justify-between border-b border-gray-100 pb-3 text-xs"><span className="text-gray-500">Rateio estimado por m²</span><span className="font-bold text-gray-800">{currency(rates.perM2)}</span></div>
          <div className="flex items-center justify-between text-xs"><span className="text-gray-500">Aproveitamento de materiais</span><span className="flex items-center gap-1 font-bold text-emerald-700"><MoveUpRight size={13} /> {number(100 - (data.materials.reduce((sum, item) => sum + Number(item.loss), 0) / Math.max(data.materials.length, 1)))}%</span></div>
        </div>
        <button onClick={() => setPage('settings')} className="btn-secondary mt-5 w-full !py-2.5 text-xs">Revisar custos <ArrowRight size={14} /></button>
      </section>
    </div>
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <section className="relative overflow-hidden rounded-2xl bg-ink p-6 text-white md:p-7">
        <div className="relative z-10 max-w-md"><span className="rounded-full bg-lime-400/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-lime-400">Dica MarmoFast</span><h3 className="mt-4 font-heading text-xl font-extrabold">Orçamento preciso começa no detalhe.</h3><p className="mt-2 text-xs leading-relaxed text-gray-400">Inclua perdas, acabamentos e instalação para proteger sua margem em cada projeto.</p><button onClick={onNewQuote} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-lime-400 px-4 py-2.5 text-xs font-bold text-ink hover:bg-lime-300">Criar orçamento <ArrowRight size={14} /></button></div>
        <Gem className="absolute -bottom-8 -right-4 h-48 w-48 rotate-[-18deg] text-white/[.04]" strokeWidth={1} />
      </section>
      <section className="card flex items-center justify-between gap-4 p-6 md:p-7"><div><p className="text-xs font-semibold text-gray-500">Catálogo disponível</p><h3 className="mt-2 font-heading text-2xl font-extrabold text-ink">{data.materials.length} <span className="text-base font-semibold text-gray-400">materiais</span></h3><p className="mt-2 text-xs text-gray-500">{data.services.length} serviços e acabamentos cadastrados</p><button onClick={() => setPage('catalog')} className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-gray-700 hover:text-ink">Gerenciar catálogo <ArrowRight size={14} /></button></div><div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-[#f2f4ed] text-[#869a58]"><Gem size={29} /></div></section>
    </div>
  </div>
}
