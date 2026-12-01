import { useMemo, useState } from 'react'
import { CirclePlus, Gem, Hammer, Image as ImageIcon, Package, Pencil, Save, Search, Trash2, Upload, X } from 'lucide-react'
import { currency, makeId, number } from '../utils'

const tabs = [
  { id: 'stones', label: 'Chapas e pedras', icon: Gem },
  { id: 'services', label: 'Acabamentos e serviços', icon: Hammer },
  { id: 'supplies', label: 'Insumos e extras', icon: Package },
]

const emptyStone = () => ({ name: '', category: 'Granito', cost: '', width: '', height: '', loss: '15', margin: '30', supplier: '', bookmatch: false, image: '' })
const emptyService = () => ({ name: '', unit: 'ml', cost: '', image: '' })
const emptySupply = () => ({ name: '', cost: '', image: '' })
const maxImageFileSize = 20 * 1024 * 1024
const supportedImageExtensions = /\.(avif|gif|heic|heif|jpe?g|png|svg|webp)$/i

function isHeicFile(file) {
  return /image\/hei[cf]/i.test(file.type) || /\.(hei[cf])$/i.test(file.name)
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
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
  let sourceFile = file
  if (isHeicFile(file)) {
    try {
      const { default: convertHeic } = await import('heic2any')
      const converted = await convertHeic({ blob: file, toType: 'image/jpeg', quality: 0.85 })
      sourceFile = Array.isArray(converted) ? converted[0] : converted
    } catch (error) {
      console.error('Não foi possível converter a foto HEIC selecionada.', error)
      throw new Error('Não foi possível abrir esta foto HEIC. Tente exportá-la como JPG nas opções da galeria.')
    }
  }

  const dataUrl = await readFileAsDataUrl(sourceFile)
  if (sourceFile.type === 'image/svg+xml' || sourceFile.type === 'image/gif') return dataUrl

  const image = await loadImage(dataUrl)
  const maxDimension = 1400
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('O navegador não conseguiu processar esta imagem.')

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.82)
}

function ImagePreview({ src, alt, className = '' }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return <div className={`flex items-center justify-center gap-2 bg-gray-100 text-xs text-gray-400 ${className}`}><ImageIcon size={19} /> Sem foto</div>
  }
  return <img src={src} alt={alt} loading="lazy" className={className} onError={() => setFailed(true)} />
}

function ImagePicker({ label, image, onChange, onRemove, processing }) {
  return <div className="flex flex-col justify-end">
    <span className="label">{label}</span>
    <div className="mt-1 flex flex-wrap items-center gap-3">
      <label className={`relative inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl border border-gray-200 bg-gray-100 px-4 py-2.5 text-xs font-bold text-gray-700 transition hover:bg-gray-200 ${processing ? 'cursor-wait opacity-60' : 'cursor-pointer'}`}>
        <Upload size={15} /> {processing ? 'Processando foto...' : image ? 'Trocar foto' : 'Escolher foto da galeria'}
        <input
          type="file"
          accept="image/*,.heic,.heif"
          aria-label={image ? 'Trocar foto do catálogo' : 'Escolher foto do catálogo'}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-wait"
          disabled={processing}
          onChange={onChange}
        />
      </label>
      {image && <>
        <ImagePreview src={image} alt="Pré-visualização da foto selecionada" className="h-10 w-10 rounded-lg object-cover" />
        <button type="button" onClick={onRemove} className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline">
          <X size={14} /> Remover foto
        </button>
      </>}
    </div>
    <p className="mt-1 text-[11px] text-gray-500">Escolha uma foto da galeria ou dos arquivos. Fotos HEIC do iPhone são convertidas para JPG.</p>
  </div>
}

export default function Catalog({ materials, services, inventory = [], quotes = [], onMaterials, onServices }) {
  const [activeTab, setActiveTab] = useState('stones')
  const [query, setQuery] = useState('')
  
  // Estados para formulários e edição
  const [newStone, setNewStone] = useState(emptyStone())
  const [editingStoneId, setEditingStoneId] = useState(null)

  const [newService, setNewService] = useState(emptyService())
  const [editingServiceId, setEditingServiceId] = useState(null)

  const [newSupply, setNewSupply] = useState(emptySupply())
  const [editingSupplyId, setEditingSupplyId] = useState(null)

  const [error, setError] = useState('')
  const [imageProcessing, setImageProcessing] = useState(false)

  const listedServices = useMemo(() => services.filter((service) => {
    const isSupply = /insumo|cola|silicone|reforço|ferro|kit cuba/i.test(`${service.category || ''} ${service.name || ''}`)
    return activeTab === 'supplies' ? isSupply : !isSupply
  }), [services, activeTab])

  const filteredMaterials = materials.filter((material) => material.name.toLowerCase().includes(query.toLowerCase()))
  const filteredServices = listedServices.filter((service) => service.name.toLowerCase().includes(query.toLowerCase()))

  const handleImageUpload = async (event, setter) => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (!file.type.startsWith('image/') && !supportedImageExtensions.test(file.name)) {
      setError('Selecione um arquivo de imagem.')
      return
    }
    if (file.size > maxImageFileSize) {
      setError('A imagem deve ter no máximo 20 MB. Escolha uma imagem menor e tente novamente.')
      return
    }
    setImageProcessing(true)
    setError('')
    try {
      const image = await prepareImage(file)
      setter((current) => ({ ...current, image }))
      setError('')
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Não foi possível processar a imagem selecionada.')
    } finally {
      setImageProcessing(false)
    }
  }

  // --- FUNÇÕES DE CHAPAS / PEDRAS ---
  const handleSaveStone = (event) => {
    event.preventDefault()
    const width = Number(newStone.width)
    const height = Number(newStone.height)
    const cost = Number(newStone.cost)
    const loss = Number(newStone.loss)
    const margin = Number(newStone.margin)

    if (!newStone.name.trim() || !Number.isFinite(cost) || cost <= 0) {
      setError('Informe o nome da pedra e um custo por m² maior que zero.')
      return
    }
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      setError('Informe as dimensões da chapa em metros.')
      return
    }
    if (!Number.isFinite(loss) || loss < 0 || loss > 100 || !Number.isFinite(margin) || margin < 0) {
      setError('Perda deve ficar entre 0% e 100%, e o markup não pode ser negativo.')
      return
    }

    const imageUrl = newStone.image || ''

    if (editingStoneId) {
      onMaterials((current) => current.map((item) => item.id === editingStoneId ? {
        ...item,
        name: newStone.name.trim(),
        category: newStone.category,
        costPerM2: cost,
        slabWidth: width,
        slabLength: height,
        loss,
        markup: 1 + margin / 100,
        supplier: newStone.supplier.trim(),
        bookmatch: newStone.bookmatch,
        imageUrl,
      } : item))
      setEditingStoneId(null)
    } else {
      onMaterials((current) => [{
        id: makeId('mat'),
        name: newStone.name.trim(),
        category: newStone.category,
        costPerM2: cost,
        slabWidth: width,
        slabLength: height,
        loss,
        markup: 1 + margin / 100,
        supplier: newStone.supplier.trim(),
        bookmatch: newStone.bookmatch,
        stock: 0,
        color: '#b7b1a3',
        imageUrl,
      }, ...current])
    }

    setNewStone(emptyStone())
    setError('')
  }

  const startEditStone = (material) => {
    setEditingStoneId(material.id)
    setNewStone({
      name: material.name,
      category: material.category || 'Granito',
      cost: material.costPerM2 ?? '',
      width: material.slabWidth ?? '',
      height: material.slabLength ?? '',
      loss: material.loss ?? '15',
      margin: material.markup ? ((material.markup - 1) * 100).toFixed(0) : '30',
      supplier: material.supplier || '',
      bookmatch: Boolean(material.bookmatch),
      image: material.imageUrl || material.image || '',
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEditStone = () => {
    setEditingStoneId(null)
    setNewStone(emptyStone())
    setError('')
  }

  // --- FUNÇÕES DE SERVIÇOS E INSUMOS ---
  const handleSaveService = (event, isSupply = false) => {
    event.preventDefault()
    const draft = isSupply ? newSupply : newService
    const cost = Number(draft.cost)
    const editingId = isSupply ? editingSupplyId : editingServiceId

    if (!draft.name.trim() || !Number.isFinite(cost) || cost <= 0) {
      setError('Informe o nome e um custo maior que zero.')
      return
    }

    const imageUrl = draft.image || ''

    if (editingId) {
      onServices((current) => current.map((item) => item.id === editingId ? {
        ...item,
        name: draft.name.trim(),
        category: isSupply ? 'Insumo' : (item.category || 'Acabamento'),
        unit: isSupply ? 'un' : (draft.unit || 'ml'),
        cost,
        price: cost,
        imageUrl,
      } : item))
      if (isSupply) setEditingSupplyId(null)
      else setEditingServiceId(null)
    } else {
      const item = {
        id: makeId(isSupply ? 'supply' : 'srv'),
        name: draft.name.trim(),
        category: isSupply ? 'Insumo' : 'Acabamento',
        unit: isSupply ? 'un' : draft.unit,
        cost,
        price: cost,
        imageUrl,
      }
      onServices((current) => [item, ...current])
    }

    if (isSupply) setNewSupply(emptySupply())
    else setNewService(emptyService())
    setError('')
  }

  const startEditService = (service, isSupply = false) => {
    if (isSupply) {
      setEditingSupplyId(service.id)
      setNewSupply({
        name: service.name,
        cost: service.cost ?? '',
        image: service.imageUrl || service.image || '',
      })
    } else {
      setEditingServiceId(service.id)
      setNewService({
        name: service.name,
        unit: service.unit || 'ml',
        cost: service.cost ?? '',
        image: service.imageUrl || service.image || '',
      })
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEditService = (isSupply = false) => {
    if (isSupply) {
      setEditingSupplyId(null)
      setNewSupply(emptySupply())
    } else {
      setEditingServiceId(null)
      setNewService(emptyService())
    }
    setError('')
  }

  const removeMaterial = (material) => {
    const referencedByInventory = inventory.some((item) => item.materialId === material.id)
    const referencedByQuotes = quotes.some((quote) => (
      [...(quote.pieces || []), ...(quote.environments || []).flatMap((environment) => environment.pieces || [])]
        .some((piece) => piece.materialId === material.id)
    ))
    if (referencedByInventory || referencedByQuotes) {
      setError(`"${material.name}" não pode ser excluída porque está vinculada ao estoque ou a um orçamento existente.`)
      return
    }
    if (!window.confirm(`Excluir "${material.name}" do catálogo?`)) return
    onMaterials((current) => current.filter((item) => item.id !== material.id))
    setError('')
  }

  const removeService = (service) => {
    if (!window.confirm(`Excluir "${service.name}" do catálogo?`)) return
    onServices((current) => current.filter((item) => item.id !== service.id))
    setError('')
  }

  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><h2 className="font-heading text-2xl font-extrabold tracking-tight text-ink">Catálogo da marmoraria</h2><p className="mt-1 text-sm text-gray-500">Gerencie pedras, acabamentos, serviços, insumos e fotos direto do seu dispositivo.</p></div>
      <div className="relative w-full sm:w-64"><Search size={15} className="absolute left-3 top-2.5 text-gray-400" /><input className="field !py-2 !pl-9 text-xs" placeholder="Buscar no catálogo..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
    </div>

    <div className="flex gap-2 overflow-x-auto rounded-2xl border border-gray-100 bg-white p-2 shadow-soft">
      {tabs.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => { setActiveTab(id); setError('') }} className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${activeTab === id ? 'bg-ink text-white' : 'text-gray-500 hover:bg-gray-50 hover:text-ink'}`}><Icon size={15} />{label}<span className={`rounded-md px-1.5 py-0.5 text-[10px] ${activeTab === id ? 'bg-white/15' : 'bg-gray-100'}`}>{id === 'stones' ? materials.length : services.filter((service) => id === 'supplies' ? /insumo|cola|silicone|reforço|ferro|kit cuba/i.test(`${service.category || ''} ${service.name || ''}`) : !/insumo|cola|silicone|reforço|ferro|kit cuba/i.test(`${service.category || ''} ${service.name || ''}`)).length}</span></button>)}
    </div>

    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">{error}</p>}

    {/* ABA 1: CHAPAS E PEDRAS */}
    {activeTab === 'stones' && <div className="space-y-5">
      <form onSubmit={handleSaveStone} className={`card grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4 transition-colors ${editingStoneId ? 'border-amber-400 bg-amber-50/30' : ''}`}>
        <div className="sm:col-span-2 lg:col-span-4 flex justify-between items-center">
          <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">{editingStoneId ? '✏️ Editando Pedra / Chapa' : '➕ Cadastrar Nova Pedra / Chapa'}</span>
          {editingStoneId && <button type="button" onClick={cancelEditStone} className="text-xs text-red-600 font-semibold hover:underline flex items-center gap-1"><X size={13} /> Cancelar edição</button>}
        </div>
        <label className="sm:col-span-2"><span className="label">Nome da pedra / chapa</span><input className="field" placeholder="Ex.: Preto São Gabriel" required value={newStone.name} onChange={(event) => setNewStone({ ...newStone, name: event.target.value })} /></label>
        <label><span className="label">Tipo de material</span><select className="field" value={newStone.category} onChange={(event) => setNewStone({ ...newStone, category: event.target.value })}><option>Granito</option><option>Mármore</option><option>Quartzo</option><option>Porcelanato</option><option>Outro</option></select></label>
        <label><span className="label">Custo por m² (R$)</span><input className="field" type="number" min=".01" step=".01" required value={newStone.cost} onChange={(event) => setNewStone({ ...newStone, cost: event.target.value })} /></label>
        <label><span className="label">Perda média (%)</span><input className="field" type="number" min="0" max="100" step=".1" value={newStone.loss} onChange={(event) => setNewStone({ ...newStone, loss: event.target.value })} /></label>
        <label><span className="label">Largura da chapa (m)</span><input className="field" type="number" min=".01" step=".01" required value={newStone.width} onChange={(event) => setNewStone({ ...newStone, width: event.target.value })} /></label>
        <label><span className="label">Comprimento da chapa (m)</span><input className="field" type="number" min=".01" step=".01" required value={newStone.height} onChange={(event) => setNewStone({ ...newStone, height: event.target.value })} /></label>
        <label><span className="label">Markup adicional (%)</span><input className="field" type="number" min="0" step=".1" value={newStone.margin} onChange={(event) => setNewStone({ ...newStone, margin: event.target.value })} /></label>
        <label><span className="label">Fornecedor (opcional)</span><input className="field" value={newStone.supplier} onChange={(event) => setNewStone({ ...newStone, supplier: event.target.value })} /></label>
        <label className="flex items-center gap-2 self-end rounded-xl border border-gray-200 px-3 py-3 text-xs text-gray-700"><input type="checkbox" checked={newStone.bookmatch} onChange={(event) => setNewStone({ ...newStone, bookmatch: event.target.checked })} /> Respeitar sentido do veio / Bookmatch</label>
        
        <div className="sm:col-span-2"><ImagePicker label="Foto do material (opcional)" image={newStone.image} processing={imageProcessing} onChange={(event) => handleImageUpload(event, setNewStone)} onRemove={() => setNewStone((current) => ({ ...current, image: '' }))} /></div>

        <div className="flex items-end"><button type="submit" disabled={imageProcessing} className={`w-full ${editingStoneId ? 'btn-secondary !bg-amber-600 !text-white hover:!bg-amber-700' : 'btn-primary'} disabled:cursor-wait disabled:opacity-60`}>{editingStoneId ? <Save size={16} /> : <CirclePlus size={16} />} {imageProcessing ? 'Processando foto...' : editingStoneId ? 'Salvar alterações' : 'Adicionar pedra'}</button></div>
      </form>

      {filteredMaterials.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {filteredMaterials.map((material) => <article key={material.id} className={`card overflow-hidden transition-all ${editingStoneId === material.id ? 'ring-2 ring-amber-500' : ''}`}>
          <ImagePreview src={material.imageUrl || material.image} alt={material.name} className="h-40 w-full object-cover" />
          <div className="p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-heading text-base font-extrabold text-ink">{material.name}</h3><p className="mt-1 text-[11px] text-gray-500">{material.category || 'Pedra natural'}</p></div><span className="rounded-lg bg-[#eef4df] px-2 py-1 text-[10px] font-bold text-[#667d37]">{currency(material.costPerM2)} / m²</span></div>
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-gray-100 pt-3 text-[10px]"><div><p className="text-gray-400">Chapa</p><p className="mt-1 font-bold text-gray-700">{number(material.slabWidth)} × {number(material.slabLength)} m</p></div><div><p className="text-gray-400">Perda</p><p className="mt-1 font-bold text-gray-700">{number(material.loss, 1)}%</p></div><div><p className="text-gray-400">Markup</p><p className="mt-1 font-bold text-gray-700">{number((Number(material.markup || 1) - 1) * 100, 1)}%</p></div></div>
            {material.supplier && <p className="mt-2 text-[10px] text-gray-500">Fornecedor: <strong className="text-gray-700">{material.supplier}</strong></p>}
            {material.bookmatch && <p className="mt-1 text-[10px] font-bold text-amber-700">Atenção ao sentido do veio / Bookmatch</p>}
          </div>
          <div className="flex justify-end gap-2 border-t border-gray-100 bg-gray-50/70 px-4 py-2">
            <button onClick={() => startEditStone(material)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50"><Pencil size={13} /> Editar</button>
            <button onClick={() => removeMaterial(material)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"><Trash2 size={13} /> Excluir</button>
          </div>
        </article>)}
      </div> : <EmptyState query={query} label="pedras cadastradas" />}
    </div>}

    {/* ABA 2: ACABAMENTOS E SERVIÇOS */}
    {activeTab === 'services' && <div className="space-y-5">
      <form onSubmit={(e) => handleSaveService(e, false)} className={`card grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5 transition-colors ${editingServiceId ? 'border-amber-400 bg-amber-50/30' : ''}`}>
        <div className="sm:col-span-2 lg:col-span-5 flex justify-between items-center">
          <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">{editingServiceId ? '✏️ Editando Acabamento / Serviço' : '➕ Cadastrar Novo Serviço'}</span>
          {editingServiceId && <button type="button" onClick={() => cancelEditService(false)} className="text-xs text-red-600 font-semibold hover:underline flex items-center gap-1"><X size={13} /> Cancelar edição</button>}
        </div>
        <label className="sm:col-span-2"><span className="label">Acabamento / serviço</span><input className="field" placeholder="Ex.: Meia esquadria 45º" required value={newService.name} onChange={(event) => setNewService({ ...newService, name: event.target.value })} /></label>
        <label><span className="label">Unidade</span><select className="field" value={newService.unit} onChange={(event) => setNewService({ ...newService, unit: event.target.value })}><option value="ml">Metro linear (ml)</option><option value="un">Unidade (un)</option><option value="m²">Metro quadrado (m²)</option><option value="serviço">Serviço</option></select></label>
        <label><span className="label">Custo unitário (R$)</span><input className="field" type="number" min=".01" step=".01" required value={newService.cost} onChange={(event) => setNewService({ ...newService, cost: event.target.value })} /></label>
        <div className="flex items-end"><button type="submit" disabled={imageProcessing} className={`w-full ${editingServiceId ? 'btn-secondary !bg-amber-600 !text-white hover:!bg-amber-700' : 'btn-primary'} disabled:cursor-wait disabled:opacity-60`}>{editingServiceId ? <Save size={16} /> : <CirclePlus size={16} />} {imageProcessing ? 'Processando foto...' : editingServiceId ? 'Salvar' : 'Adicionar'}</button></div>
        
        <div className="sm:col-span-2 lg:col-span-3"><ImagePicker label="Foto do serviço (opcional)" image={newService.image} processing={imageProcessing} onChange={(event) => handleImageUpload(event, setNewService)} onRemove={() => setNewService((current) => ({ ...current, image: '' }))} /></div>
      </form>
      <ServiceTable services={filteredServices} editingId={editingServiceId} onEdit={(s) => startEditService(s, false)} onRemove={removeService} />
    </div>}

    {/* ABA 3: INSUMOS E EXTRAS */}
    {activeTab === 'supplies' && <div className="space-y-5">
      <form onSubmit={(e) => handleSaveService(e, true)} className={`card grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4 transition-colors ${editingSupplyId ? 'border-amber-400 bg-amber-50/30' : ''}`}>
        <div className="sm:col-span-2 lg:col-span-4 flex justify-between items-center">
          <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">{editingSupplyId ? '✏️ Editando Insumo / Extra' : '➕ Cadastrar Novo Insumo'}</span>
          {editingSupplyId && <button type="button" onClick={() => cancelEditService(true)} className="text-xs text-red-600 font-semibold hover:underline flex items-center gap-1"><X size={13} /> Cancelar edição</button>}
        </div>
        <label className="sm:col-span-2"><span className="label">Nome do insumo / extra</span><input className="field" placeholder="Ex.: Cola PU, kit cuba, barra de ferro" required value={newSupply.name} onChange={(event) => setNewSupply({ ...newSupply, name: event.target.value })} /></label>
        <label><span className="label">Custo por unidade (R$)</span><input className="field" type="number" min=".01" step=".01" required value={newSupply.cost} onChange={(event) => setNewSupply({ ...newSupply, cost: event.target.value })} /></label>
        <div className="flex items-end"><button type="submit" disabled={imageProcessing} className={`w-full ${editingSupplyId ? 'btn-secondary !bg-amber-600 !text-white hover:!bg-amber-700' : 'btn-primary'} disabled:cursor-wait disabled:opacity-60`}>{editingSupplyId ? <Save size={16} /> : <CirclePlus size={16} />} {imageProcessing ? 'Processando foto...' : editingSupplyId ? 'Salvar' : 'Adicionar'}</button></div>
        
        <div className="sm:col-span-2 lg:col-span-3"><ImagePicker label="Foto do insumo (opcional)" image={newSupply.image} processing={imageProcessing} onChange={(event) => handleImageUpload(event, setNewSupply)} onRemove={() => setNewSupply((current) => ({ ...current, image: '' }))} /></div>
      </form>
      <ServiceTable services={filteredServices} editingId={editingSupplyId} onEdit={(s) => startEditService(s, true)} onRemove={removeService} />
    </div>}
  </div>
}

function ServiceTable({ services, editingId, onEdit, onRemove }) {
  if (!services.length) return <EmptyState label="serviços ou insumos cadastrados" />
  return <div className="card overflow-hidden">
    <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left">
      <thead><tr className="bg-gray-50/70 text-[10px] uppercase tracking-wider text-gray-400"><th className="px-5 py-3 font-semibold">Item</th><th className="px-4 py-3 font-semibold">Categoria</th><th className="px-4 py-3 font-semibold">Unidade</th><th className="px-4 py-3 font-semibold">Custo</th><th className="px-4 py-3 text-right">Ações</th></tr></thead>
      <tbody className="divide-y divide-gray-100">{services.map((service) => <tr key={service.id} className={`text-xs transition-colors ${editingId === service.id ? 'bg-amber-50/70 ring-1 ring-amber-400' : ''}`}>
        <td className="px-5 py-3.5"><div className="flex items-center gap-3">{service.imageUrl && <ImagePreview src={service.imageUrl} alt="" className="h-9 w-9 rounded-lg object-cover" />}<span className="font-bold text-gray-800">{service.name}</span></div></td>
        <td className="px-4 py-3.5 text-gray-500">{service.category || 'Acabamento'}</td>
        <td className="px-4 py-3.5 text-gray-600">{service.unit}</td>
        <td className="px-4 py-3.5 font-bold text-gray-800">{currency(service.cost)}</td>
        <td className="px-4 py-3.5 text-right space-x-1">
          <button onClick={() => onEdit(service)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50"><Pencil size={13} /> Editar</button>
          <button aria-label={`Excluir ${service.name}`} onClick={() => onRemove(service)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-red-600 hover:bg-red-50"><Trash2 size={13} /> Excluir</button>
        </td>
      </tr>)}</tbody>
    </table></div>
  </div>
}

function EmptyState({ query, label }) {
  return <div className="card py-12 text-center"><div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-gray-100 text-gray-500"><Search size={18} /></div><p className="mt-3 text-sm font-bold text-gray-700">{query ? 'Nenhum resultado encontrado' : `Nenhum(a) ${label}`}</p><p className="mt-1 text-xs text-gray-400">{query ? 'Altere os termos da busca.' : 'Use o formulário acima para cadastrar o primeiro item.'}</p></div>
}