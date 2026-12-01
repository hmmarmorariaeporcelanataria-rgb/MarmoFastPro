import { BarChart3, Boxes, ClipboardList, Gem, KanbanSquare, Scissors, Settings2, X } from 'lucide-react'

const navigation = [
  { id: 'dashboard', label: 'Visão geral', icon: BarChart3 },
  { id: 'quotes', label: 'Orçamentos', icon: ClipboardList },
  { id: 'catalog', label: 'Catálogo', icon: Gem },
  { id: 'inventory', label: 'Estoque', icon: Boxes },
  { id: 'nesting', label: 'Plano de corte', icon: Scissors },
  { id: 'production', label: 'Produção', icon: KanbanSquare },
]

export default function Sidebar({ page, setPage, closeMenu, mobileMenu, pendingQuotes }) {
  return (
    <aside className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-ink px-4 pb-5 pt-6 text-white transition-transform lg:translate-x-0 ${mobileMenu ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="mb-9 flex items-center justify-between px-2">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-lime-400 text-ink"><Gem size={21} strokeWidth={2.5} /></div>
          <div><p className="font-heading text-[17px] font-extrabold tracking-tight">marmo<span className="text-lime-400">fast</span></p><p className="mt-0.5 text-[9px] font-semibold uppercase tracking-[.19em] text-gray-400">gestão inteligente</p></div>
        </div>
        <button aria-label="Fechar menu" className="rounded-lg p-1 text-gray-400 hover:bg-white/10 lg:hidden" onClick={closeMenu}><X size={18} /></button>
      </div>
      <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.17em] text-gray-500">Menu principal</p>
      <nav className="space-y-1">
        {navigation.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setPage(id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-semibold transition ${page === id ? 'bg-white/10 text-white shadow-inner' : 'text-gray-400 hover:bg-white/[.06] hover:text-white'}`}>
            <Icon size={18} className={page === id ? 'text-lime-400' : ''} /><span className="flex-1">{label}</span>{id === 'quotes' && pendingQuotes > 0 && <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] text-gray-300">{pendingQuotes}</span>}
          </button>
        ))}
      </nav>
      <div className="mt-auto">
        <div className="mb-4 rounded-2xl border border-white/10 bg-white/[.05] p-4">
          <div className="mb-2 flex items-center justify-between"><span className="text-xs font-semibold text-white">Seu espaço</span><span className="rounded-full bg-lime-400/15 px-2 py-0.5 text-[9px] font-bold text-lime-400">LOCAL</span></div>
          <p className="mb-3 text-[11px] leading-relaxed text-gray-400">Dados salvos com segurança neste dispositivo.</p>
          <div className="h-1 rounded-full bg-white/10"><div className="h-full w-2/3 rounded-full bg-lime-400" /></div>
        </div>
        <button onClick={() => setPage('settings')} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-[13px] font-semibold transition ${page === 'settings' ? 'bg-white/10 text-white' : 'text-gray-400 hover:bg-white/[.06] hover:text-white'}`}><Settings2 size={18} /><span>Configurações</span></button>
        <div className="mt-4 border-t border-white/10 pt-4 text-[10px] text-gray-500">MarmoFast v1.0.0 · © 2026</div>
      </div>
    </aside>
  )
}
