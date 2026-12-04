import { useState } from 'react'
import { Building2, CirclePlus, Clock3, Image as ImageIcon, Save, Trash2, Upload, Wallet, X } from 'lucide-react'
import { currency, getFixedCostRates } from '../utils'

const maxLogoFileSize = 20 * 1024 * 1024

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('O navegador não conseguiu ler o arquivo selecionado.'))
        return
      }
      resolve(reader.result)
    }
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'))
    reader.readAsDataURL(file)
  })
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Este formato de imagem não pode ser aberto pelo navegador.'))
    image.src = source
  })
}

async function prepareImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('Selecione um arquivo de imagem.')
  if (file.size > maxLogoFileSize) throw new Error('O arquivo deve ter no máximo 20 MB.')

  const dataUrl = await readFileAsDataUrl(file)
  const image = await loadImage(dataUrl)
  const maxDimension = 1000
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('O navegador não conseguiu processar esta imagem.')

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.8)
}

export default function Settings({ settings, onSave }) {
  const [form, setForm] = useState(settings)
  const [saved, setSaved] = useState(false)
  const [logoError, setLogoError] = useState('')
  const [logoLoading, setLogoLoading] = useState(false)
  const liveRates = getFixedCostRates(form)
  const setField = (key, value) => { setForm((current) => ({ ...current, [key]: value })); setSaved(false) }
  const updateCost = (id, key, value) => setField('fixedCosts', form.fixedCosts.map((item) => item.id === id ? { ...item, [key]: key === 'amount' ? Number(value) : value } : item))
  const updateDifficulty = (key, value) => setField('difficultyMultipliers', {
    ...(form.difficultyMultipliers || {}),
    [key]: Math.max(0, Math.min(100, Number(value) || 0)) / 100,
  })
  const addCost = () => setField('fixedCosts', [...form.fixedCosts, { id: `cost-${Date.now()}`, name: '', amount: 0 }])
  const removeCost = (id) => setField('fixedCosts', form.fixedCosts.filter((item) => item.id !== id))
  const uploadLogo = async (event) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return

    setLogoLoading(true)
    setLogoError('')
    try {
      const logo = await prepareImage(file)
      setField('logo', logo)
    } catch (error) {
      setLogoError(error instanceof Error ? error.message : 'Não foi possível processar o logotipo.')
    } finally {
      setLogoLoading(false)
    }
  }
  const removeLogo = () => {
    setField('logo', '')
    setLogoError('')
  }
  const save = (event) => {
    event.preventDefault()
    onSave(form)
    setSaved(true)
  }

  return <form onSubmit={save} className="space-y-6">
    <div className="grid gap-6 xl:grid-cols-[1.25fr_.75fr]">
      <section className="card p-5 md:p-7">
        <div className="mb-6 flex items-center gap-3"><div className="rounded-xl bg-[#eef4df] p-2.5 text-[#799a36]"><Building2 size={19} /></div><div><h2 className="font-heading text-base font-extrabold text-ink">Dados da empresa</h2><p className="mt-1 text-xs text-gray-500">Informações que aparecem nas suas propostas</p></div></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="sm:col-span-2"><span className="label">Nome da empresa</span><input className="field" value={form.companyName} onChange={(e) => setField('companyName', e.target.value)} required /></label>
          <label><span className="label">CNPJ</span><input className="field" placeholder="00.000.000/0000-00" value={form.cnpj} onChange={(e) => setField('cnpj', e.target.value)} /></label>
          <label><span className="label">Telefone / WhatsApp</span><input className="field" value={form.phone} onChange={(e) => setField('phone', e.target.value)} /></label>
          <label className="sm:col-span-2"><span className="label">Endereço</span><input className="field" value={form.address} onChange={(e) => setField('address', e.target.value)} /></label>
          <div className="sm:col-span-2">
            <span className="label">Logotipo da empresa</span>
            <div className="mt-1 flex flex-col gap-4 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:flex-row sm:items-center">
              <div className="flex h-24 w-full items-center justify-center overflow-hidden rounded-lg border border-gray-200 bg-white p-3 sm:w-48">
                {form.logo
                  ? <img src={form.logo} alt={`Logotipo de ${form.companyName || 'sua empresa'}`} className="max-h-full max-w-full object-contain" />
                  : <div className="flex items-center gap-2 text-xs text-gray-400"><ImageIcon size={18} /> Nenhum logotipo</div>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className={`btn-secondary !py-2.5 text-xs ${logoLoading ? 'pointer-events-none opacity-60' : 'cursor-pointer'}`}>
                  <Upload size={15} /> {logoLoading ? 'Processando...' : form.logo ? 'Alterar logo' : 'Buscar logo no dispositivo'}
                  <input type="file" accept="image/*" className="sr-only" disabled={logoLoading} onChange={uploadLogo} />
                </label>
                {form.logo && <button type="button" onClick={removeLogo} className="btn-secondary !py-2.5 text-xs !text-red-600"><X size={14} /> Remover logo</button>}
                <p className="w-full text-[11px] text-gray-500">Selecione uma imagem da galeria ou dos arquivos. O logotipo será redimensionado e comprimido antes de ser salvo neste dispositivo.</p>
              </div>
            </div>
            {logoError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{logoError}</p>}
          </div>
        </div>
      </section>
      <section className="rounded-2xl bg-ink p-5 text-white md:p-7">
        <div className="flex items-center gap-3"><div className="rounded-xl bg-lime-400/15 p-2.5 text-lime-400"><Clock3 size={19} /></div><div><h2 className="font-heading text-base font-extrabold">Parâmetro produtivo</h2><p className="mt-1 text-xs text-gray-400">Base do rateio de custos fixos</p></div></div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <label><span className="label !text-gray-400">Horas produtivas por mês</span><div className="relative"><input className="field !border-white/10 !bg-white/[.07] !text-white" type="number" min="1" step="1" value={form.productiveHours} onChange={(e) => setField('productiveHours', Number(e.target.value))} /><span className="absolute right-3 top-2.5 text-xs text-gray-400">h / mês</span></div></label>
          <label><span className="label !text-gray-400">Horas médias por m²</span><div className="relative"><input className="field !border-white/10 !bg-white/[.07] !text-white" type="number" min=".1" step=".1" value={form.hoursPerM2} onChange={(e) => setField('hoursPerM2', Number(e.target.value))} /><span className="absolute right-3 top-2.5 text-xs text-gray-400">h / m²</span></div></label>
          <label><span className="label !text-gray-400">Frete por quilômetro</span><div className="relative"><input className="field !border-white/10 !bg-white/[.07] !pl-9 !text-white" type="number" min="0" step=".01" value={form.freightCostPerKm ?? 0} onChange={(e) => setField('freightCostPerKm', Number(e.target.value))} /><span className="absolute left-3 top-2.5 text-xs text-gray-400">R$</span></div></label>
          <label><span className="label !text-gray-400">Margem mínima de segurança</span><div className="relative"><input className="field !border-white/10 !bg-white/[.07] !pr-8 !text-white" type="number" min="0" max="99" step=".5" value={form.minimumSafetyMarginPct ?? 15} onChange={(e) => setField('minimumSafetyMarginPct', Math.max(0, Math.min(99, Number(e.target.value) || 0)))} /><span className="absolute right-3 top-2.5 text-xs text-gray-400">%</span></div></label>
          <label><span className="label !text-gray-400">Adicional de instalação · Térreo</span><div className="relative"><input className="field !border-white/10 !bg-white/[.07] !pr-8 !text-white" type="number" min="0" max="100" step="1" value={Number(form.difficultyMultipliers?.terreo ?? 0) * 100} onChange={(e) => updateDifficulty('terreo', e.target.value)} /><span className="absolute right-3 top-2.5 text-xs text-gray-400">%</span></div></label>
          <label><span className="label !text-gray-400">Adicional de instalação · Sobrado</span><div className="relative"><input className="field !border-white/10 !bg-white/[.07] !pr-8 !text-white" type="number" min="0" max="100" step="1" value={Number(form.difficultyMultipliers?.sobrado ?? 0.1) * 100} onChange={(e) => updateDifficulty('sobrado', e.target.value)} /><span className="absolute right-3 top-2.5 text-xs text-gray-400">%</span></div></label>
          <label className="sm:col-span-2"><span className="label !text-gray-400">Adicional de instalação · Guindaste / andar alto</span><div className="relative"><input className="field !border-white/10 !bg-white/[.07] !pr-8 !text-white" type="number" min="0" max="100" step="1" value={Number(form.difficultyMultipliers?.guindaste ?? 0.25) * 100} onChange={(e) => updateDifficulty('guindaste', e.target.value)} /><span className="absolute right-3 top-2.5 text-xs text-gray-400">%</span></div></label>
        </div>
        <div className="mt-5 space-y-3 rounded-xl bg-white/[.06] p-4"><div className="flex justify-between text-xs"><span className="text-gray-400">Rateio por hora</span><strong>{currency(liveRates.hourly)}</strong></div><div className="flex justify-between text-xs"><span className="text-gray-400">Rateio por minuto</span><strong>{currency(liveRates.minute)}</strong></div><div className="flex justify-between text-xs"><span className="text-gray-400">Rateio estimado por m²</span><strong>{currency(liveRates.perM2)}</strong></div><div className="border-t border-white/10 pt-3 text-[10px] leading-relaxed text-gray-400">O rateio por m² usa as horas médias de produção configuradas acima e compõe o custo de cada orçamento.</div></div>
      </section>
    </div>
    <section className="card p-5 md:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl bg-[#f1f1ef] p-2.5 text-gray-600"><Wallet size={19} /></div><div><h2 className="font-heading text-base font-extrabold text-ink">Custos fixos mensais</h2><p className="mt-1 text-xs text-gray-500">Detalhe as despesas para calcular seu ponto de equilíbrio.</p></div></div><button type="button" onClick={addCost} className="btn-secondary !py-2 text-xs"><CirclePlus size={15} /> Adicionar custo</button></div>
      <div className="space-y-2">
        {form.fixedCosts.map((item) => <div key={item.id} className="grid grid-cols-[1fr_150px_38px] items-center gap-2 rounded-xl bg-gray-50 p-2 sm:grid-cols-[1fr_200px_40px]">
          <input className="field !border-transparent !bg-transparent !py-2.5 focus:!border-gray-200 focus:!bg-white" aria-label="Descrição do custo fixo" placeholder="Ex.: Aluguel" value={item.name} onChange={(e) => updateCost(item.id, 'name', e.target.value)} />
          <div className="relative"><span className="absolute left-3 top-2.5 text-xs text-gray-400">R$</span><input className="field !pl-9 !py-2.5 text-right" type="number" min="0" step="0.01" value={item.amount} onChange={(e) => updateCost(item.id, 'amount', e.target.value)} /></div>
          <button type="button" aria-label={`Remover ${item.name || 'custo'}`} onClick={() => removeCost(item.id)} className="grid h-9 w-9 place-items-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
        </div>)}
      </div>
      <div className="mt-4 flex justify-end border-t border-gray-100 pt-4"><div className="text-right"><p className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">Total de custos fixos / mês</p><p className="mt-1 font-heading text-xl font-extrabold text-ink">{currency(liveRates.monthly)}</p></div></div>
    </section>
    <section className="card grid gap-4 p-5 md:grid-cols-2 md:p-7">
      <div className="md:col-span-2"><h2 className="font-heading text-base font-extrabold text-ink">Termos exibidos no orçamento comercial</h2><p className="mt-1 text-xs text-gray-500">Textos incluídos no rodapé da versão comercial para impressão/PDF.</p></div>
      <label><span className="label">Garantia e responsabilidades</span><textarea className="field min-h-32 resize-y" value={form.warrantyTerms || ''} onChange={(event) => setField('warrantyTerms', event.target.value)} placeholder="Descreva garantias, exclusões e responsabilidades de medição/instalação." /></label>
      <label><span className="label">Condições de pagamento</span><textarea className="field min-h-32 resize-y" value={form.paymentTerms || ''} onChange={(event) => setField('paymentTerms', event.target.value)} placeholder="Descreva sinal, parcelamento e condições para início da produção." /></label>
      <label className="md:col-span-2"><span className="label">Chave Pix / dados para pagamento (opcional)</span><textarea className="field min-h-20 resize-y" value={form.paymentDetails || ''} onChange={(event) => setField('paymentDetails', event.target.value)} placeholder="Informe a chave Pix ou dados bancários que deseja exibir no orçamento comercial." /></label>
    </section>
    <div className="flex flex-wrap items-center justify-end gap-3"><span role="status" className="mr-auto text-xs font-medium text-emerald-700">{saved ? 'Configurações salvas com sucesso.' : ''}</span><button type="submit" className="btn-primary"><Save size={16} /> Salvar configurações</button></div>
  </form>
}
