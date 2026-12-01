import { useMemo, useState } from 'react'
import { Boxes, CircleAlert, FileDown, Ruler, Scissors, Sparkles } from 'lucide-react'
import { number } from '../utils'
import { buildNestingPlans, buildNestingSheetSvgMarkup, buildNestingSvgMarkup, DEFAULT_KERF_M, getManualCutSequence, getNestingCutStops } from '../utils/nesting'

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
})[character])

function LayoutSheet({ sheet }) {
  const dimension = (value) => Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
  const rows = getNestingCutStops(sheet)
  const manualCuts = getManualCutSequence(sheet)
  const edgeFinishes = (piece) => Object.entries(piece?.edgeFinishes || {})
    .map(([edge, finish]) => `${edge}: ${finish.name || finish.finish || 'Corte padrão / aparente'}`)
  const kerfMm = Math.round(Number(sheet.kerf || 0) * 1000)

  return <article className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/80 px-4 py-3">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[.14em] text-gray-400">{sheet.sourceType === 'inventory' ? 'Chapa selecionada no estoque' : 'Chapa estimada · não reservada'}</p>
        <h5 className="mt-0.5 text-sm font-extrabold text-ink">Chapa {String(sheet.index + 1).padStart(2, '0')}</h5>
        {sheet.sourceType === 'inventory' && <p className="mt-0.5 text-[10px] text-gray-500">{sheet.stockLotName || `Lote ${sheet.stockItemId}`} · unidade {sheet.stockUnitIndex}{sheet.stockLocation ? ` · ${sheet.stockLocation}` : ''}</p>}
      </div>
      <div className="flex flex-wrap gap-2 text-[10px] font-semibold">
        <span className="rounded-lg bg-white px-2.5 py-1.5 text-gray-700 ring-1 ring-gray-200">{dimension(sheet.width)} × {dimension(sheet.height)} m</span>
        <span className="rounded-lg bg-white px-2.5 py-1.5 text-gray-500 ring-1 ring-gray-200">{sheet.placements.length} peças · {sheet.remnants.length} retalho principal</span>
        <span className="rounded-lg bg-red-50 px-2.5 py-1.5 text-red-700 ring-1 ring-red-100">Kerf: {kerfMm} mm</span>
      </div>
    </header>
    <div className="p-3 sm:p-4">
      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-[#f7f8f6] p-2 sm:p-4">
        <div className="mx-auto min-w-[760px] max-w-5xl" dangerouslySetInnerHTML={{ __html: buildNestingSheetSvgMarkup(sheet) }} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-gray-100 pb-3 text-[10px] text-gray-500">
        <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-sm border border-gray-600 bg-[#b9c9a0]" /> Peça a cortar</span>
        <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-sm border border-blue-600 bg-blue-100" /> Maior retalho cadastrado</span>
        <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-sm border border-amber-600 bg-amber-100" /> Outros recortes / desperdício</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 border-t-2 border-dashed border-red-600" /> Faixa / trajetória de kerf</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 bg-orange-700" /> Frente acabada</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 bg-violet-700" /> Lado esquerdo</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 bg-cyan-700" /> Lado direito</span>
        <span className="inline-flex items-center gap-2"><span className="h-0.5 w-4 bg-pink-700" /> Fundo</span>
      </div>
      <div className="mt-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h6 className="text-[13px] font-extrabold uppercase tracking-wide text-gray-600">Cortes retos em sequência</h6>
          <span className="text-xs text-gray-400">Percurso completo pela faixa ou retângulo ativo</span>
        </div>
        {manualCuts.length
          ? <div className="overflow-x-auto rounded-xl border border-gray-100">
            <table className="w-full min-w-[780px] text-left text-[13px]">
              <thead className="bg-[#f3f5ef] text-[11px] uppercase tracking-wide text-gray-500">
                <tr><th className="px-3 py-2">Ordem</th><th className="px-3 py-2">Direção / etapa</th><th className="px-3 py-2">Parada acumulada</th><th className="px-3 py-2">Percurso passante</th><th className="px-3 py-2">Peça / faixa resultante</th><th className="px-3 py-2">Sobra após o corte</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {manualCuts.map((cut) => <tr key={cut.sequence} className="text-gray-700">
                  <td className="px-3 py-2 font-extrabold text-[#536b2d]">Corte {String(cut.sequence).padStart(2, '0')}</td>
                  <td className="px-3 py-2">Etapa {cut.stage}<p className="mt-1">{cut.direction}</p></td>
                  <td className="px-3 py-2 font-extrabold tabular-nums">Eixo {cut.axis}: {cut.positionMm} mm<p className="mt-1 text-[10px] font-normal text-gray-400">Área ativa · eixo {cut.activeAxis}: {cut.activeStartMm} → {cut.activeEndMm} mm</p></td>
                  <td className="px-3 py-2 tabular-nums">{cut.axis === 'X' ? `Y ${cut.startMm} → ${cut.endMm} mm` : `X ${cut.startMm} → ${cut.endMm} mm`}</td>
                  <td className="px-3 py-2">{cut.result}<p className="mt-1 text-[10px] text-gray-400">{cut.reference}</p></td>
                  <td className="px-3 py-2">{cut.offcut}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
          : <p className="rounded-lg bg-gray-50 px-3 py-2 text-[10px] text-gray-500">Não há cortes intermediários calculados; valide as medidas físicas antes de liberar.</p>}
      </div>
      <div className="mt-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h6 className="text-[13px] font-extrabold uppercase tracking-wide text-gray-600">Peças e cotas acumuladas</h6>
          <span className="text-xs text-gray-400">Coordenadas X/Y desde a origem · milímetros</span>
        </div>
        <div className="overflow-x-auto rounded-xl border border-gray-100">
          <table className="w-full min-w-[1050px] text-left text-xs">
            <thead className="bg-gray-50 text-[11px] uppercase tracking-wide text-gray-400">
              <tr><th className="px-3 py-2">Seq.</th><th className="px-3 py-2">Ref.</th><th className="px-3 py-2">Peça / acabamento de aresta</th><th className="px-3 py-2">Cotas finais</th><th className="px-3 py-2">Parada eixo X · início → fim</th><th className="px-3 py-2">Parada eixo Y · início → fim</th></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map((row) => <tr key={row.id} className={row.type === 'remnant' ? 'bg-blue-50/50 text-blue-900' : 'text-gray-700'}>
                <td className="px-3 py-2 font-bold text-gray-400">{String(row.sequence).padStart(2, '0')}</td>
                <td className="px-3 py-2 font-extrabold">{row.id}</td>
                <td className="px-3 py-2">
                  <p className="font-semibold">{row.name}{row.piece?.rotated && <span className="ml-1 text-[9px] font-normal text-amber-700">· girada</span>}</p>
                  {row.piece?.pieceType && <p className="mt-0.5 text-[11px] text-gray-400">{row.piece.pieceType}</p>}
                  {row.piece?.grainLocked && <p className="mt-0.5 text-[11px] font-bold text-emerald-800">Veio: {row.piece.grainDirection || 'comprimento'} →</p>}
                  {edgeFinishes(row.piece).map((edge) => <p key={`${row.id}-${edge}`} className="mt-0.5 text-[11px] font-semibold text-orange-800">{edge}</p>)}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <p className="font-extrabold tabular-nums">{row.widthMm} × {row.heightMm} mm</p>
                  <p className="mt-0.5 text-[11px] text-gray-400">{dimension(row.width)} × {dimension(row.height)} m</p>
                </td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                  <p><b>{row.xStartMm}</b> → <b>{row.xEndMm} mm</b></p>
                  <p className="mt-0.5 text-[11px] text-gray-400">trecho ΔX: {row.xAdvanceMm} mm</p>
                  {row.xGapToNextMm > 0 && <p className="mt-0.5 text-[11px] text-red-600">kerf até próximo: {row.xGapToNextMm} mm</p>}
                </td>
                <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                  <p><b>{row.yStartMm}</b> → <b>{row.yEndMm} mm</b></p>
                  <p className="mt-0.5 text-[11px] text-gray-400">trecho ΔY: {row.yAdvanceMm} mm</p>
                  {row.yGapToNextMm > 0 && <p className="mt-0.5 text-[11px] text-red-600">folga até próxima faixa: {row.yGapToNextMm} mm</p>}
                </td>
              </tr>)}
              {!rows.length && <tr><td className="px-3 py-4 text-center text-gray-400" colSpan="6">Nenhuma peça alocada nesta chapa.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-gray-500">As paradas são cotas acumuladas a partir de X0/Y0; ΔX/ΔY indica a dimensão do trecho da peça ou sobra. As folgas exibidas são as distâncias geométricas até o próximo elemento e não substituem a compensação do disco. A sequência é uma referência visual, não uma trajetória de corte certificada; confirme medidas, kerf e capacidade da serra antes de cortar.</p>
      </div>
    </div>
  </article>
}

function MaterialPlan({ plan, quoteId, approved, generatedPlanIds, generatedSlabUnits, onRegisterRemnants }) {
  const pendingRemnants = plan.generatedRemnants.filter((remnant) => (
    !generatedSlabUnits.has(`${remnant.sourceStockId}:${remnant.sourceStockUnit}`)
  ))
  const alreadyRegistered = generatedPlanIds.has(`${quoteId}:${plan.id}`)
    || (plan.generatedRemnants.length > 0 && pendingRemnants.length === 0)
  const canRegister = approved && !alreadyRegistered && pendingRemnants.length > 0 && plan.selectedSheets > 0

  return <article className="rounded-2xl border border-gray-200 bg-gray-50/70 p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[.14em] text-gray-400">Grupo de material</p>
        <h4 className="mt-0.5 font-heading text-base font-extrabold text-ink">{plan.materialName}</h4>
        <p className="mt-1 text-[11px] text-gray-500">Dimensões individuais informadas no estoque em cada chapa <span className="mx-1 text-gray-300">·</span> Disco / kerf {number(plan.kerf * 1000, 1)} mm <span className="mx-1 text-gray-300">·</span> Faixa de kerf estimada {number(plan.kerfArea, 4)} m²</p>
      </div>
      <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${plan.selectedSheets >= plan.requiredSheets ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
        {plan.requiredSheets} necessária(s) · {plan.selectedSheets} selecionada(s) · {plan.availableSheets} disponível(is)
      </span>
    </div>
    {plan.requiredSheets > plan.selectedSheets && <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-[11px] text-amber-800"><CircleAlert size={14} className="mt-0.5 shrink-0" /> Há {plan.requiredSheets - plan.selectedSheets} chapa(s) sem alocação física para esta ordem. O trecho indicado como estimativa não está reservado no estoque.</p>}
    {plan.remnantPieces.length > 0 && <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50 p-3">
      <p className="text-[11px] font-bold text-blue-900">Peças vinculadas a retalhos selecionados</p>
      <ul className="mt-1 space-y-1 text-[11px] text-blue-800">{plan.remnantPieces.map((piece, index) => <li key={`${piece.remnantId}-${index}`}>{piece.environmentName}: {piece.name} · {piece.quantity} un · {piece.remnantName} (retalho {piece.remnantId})</li>)}</ul>
    </div>}
    {plan.oversizedParts.length > 0 && <p className="mt-3 rounded-lg bg-red-50 p-3 text-[11px] font-semibold text-red-700">Não posicionado: {plan.oversizedParts.map((piece) => piece.reason || `${piece.name} (${number(piece.width)} × ${number(piece.height)} m)`).join('; ')}</p>}
    {plan.sheets.length > 0
      ? <div className="mt-4 space-y-4">{plan.sheets.map((sheet) => <LayoutSheet key={sheet.index} sheet={sheet} />)}</div>
      : <p className="mt-4 rounded-lg bg-white p-3 text-xs text-gray-500">Não há peças para corte em chapa inteira deste material. Confira os retalhos selecionados nas peças.</p>}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 pt-3">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-600">
        <span>Área útil: <strong>{number(plan.usefulPct)}%</strong></span>
        <span>Maior retalho: <strong>{number(plan.remnantPct)}%</strong></span>
        <span>Desperdício + recortes / kerf: <strong>{number(plan.wastePct)}%</strong></span>
        <span>{number(plan.reusableArea)} m² no maior bloco</span>
        {plan.fragmentedOffcutArea > 0 && <span>{number(plan.fragmentedOffcutArea, 3)} m² em outros recortes</span>}
      </div>
      {plan.generatedRemnants.length > 0 && <button type="button" disabled={!canRegister} onClick={() => onRegisterRemnants(plan)} className="btn-secondary !py-2 text-[11px] disabled:cursor-not-allowed disabled:opacity-50">
        <Sparkles size={14} /> {alreadyRegistered ? 'Sobras já cadastradas' : !approved ? 'Disponível após aprovar a OS' : plan.selectedSheets === 0 ? 'Nenhuma chapa física alocada' : `Cadastrar ${pendingRemnants.length} sobra(s) no estoque`}
      </button>}
    </div>
    {!approved && plan.generatedRemnants.length > 0 && <p className="mt-2 text-[10px] text-gray-500">As sobras só podem ser lançadas no estoque após a aprovação da OS.</p>}
    {alreadyRegistered && <p className="mt-2 text-[10px] text-emerald-700">Este plano já foi lançado no estoque. Uma mesma sobra não será cadastrada duas vezes.</p>}
  </article>
}

export default function NestingViewer({ quote, materials, inventory, reservedSlabs = null, processedSlabUnits = [], kerfMm: controlledKerfMm, onKerfMmChange, onRegisterRemnants }) {
  const [localKerfMm, setLocalKerfMm] = useState(DEFAULT_KERF_M * 1000)
  const kerfMm = controlledKerfMm ?? localKerfMm
  const updateKerfMm = onKerfMmChange || setLocalKerfMm
  const plans = useMemo(() => buildNestingPlans(quote, materials, inventory, Number(kerfMm) / 1000, reservedSlabs), [quote, materials, inventory, kerfMm, reservedSlabs])
  const generatedPlanIds = useMemo(() => new Set(
    inventory
      .filter((item) => item.generatedPlanId)
      .map((item) => `${item.generatedForQuote}:${item.generatedPlanId}`),
  ), [inventory])
  const generatedSlabUnits = useMemo(() => new Set([
    ...processedSlabUnits,
    ...inventory
      .filter((item) => String(item.generatedForQuote) === String(quote.id) && item.sourceStockId != null && item.sourceStockUnit != null)
      .map((item) => `${item.sourceStockId}:${item.sourceStockUnit}`),
  ]), [processedSlabUnits, inventory, quote.id])
  const requiredSheets = plans.reduce((sum, plan) => sum + plan.requiredSheets, 0)
  const availableSheets = plans.reduce((sum, plan) => sum + plan.availableSheets, 0)
  const totalSheetArea = plans.reduce((sum, plan) => sum + plan.totalSheetArea, 0)
  const usefulArea = plans.reduce((sum, plan) => sum + plan.usedArea, 0)
  const reusableArea = plans.reduce((sum, plan) => sum + plan.reusableArea, 0)
  const wasteArea = plans.reduce((sum, plan) => sum + plan.wasteArea, 0)
  const usefulPct = totalSheetArea ? usefulArea / totalSheetArea * 100 : 0
  const remnantPct = totalSheetArea ? reusableArea / totalSheetArea * 100 : 0
  const wastePct = totalSheetArea ? wasteArea / totalSheetArea * 100 : 0
  const exportPlanPdf = () => {
    const customerName = quote.customer?.name || quote.clientName || 'Cliente'
    const report = plans.map((plan) => `<section class="material-plan"><div class="plan-heading"><div><p>PLANO GUILHOTINADO · ${escapeHtml(plan.materialName)}</p><h2>${escapeHtml(plan.materialName)}</h2></div><strong>${plan.requiredSheets} chapa(s)</strong></div><div class="metrics"><span>Chapas necessárias <b>${plan.requiredSheets}</b></span><span>Aproveitamento útil <b>${number(plan.usefulPct)}%</b></span><span>Maior retalho <b>${number(plan.remnantPct)}% · ${number(plan.reusableArea)} m²</b></span><span>Desperdício / kerf <b>${number(plan.wastePct)}% · ${number(plan.wasteArea)} m²</b></span><span>Kerf configurado <b>${number(plan.kerf * 1000, 1)} mm</b></span></div>${buildNestingSvgMarkup(plan)}${plan.fragmentedOffcutArea > 0 ? `<p class="small">Outros recortes: ${number(plan.fragmentedOffcutArea, 3)} m² contabilizados como desperdício; apenas o maior bloco é cadastrado como retalho.</p>` : ''}${plan.oversizedParts.length ? `<p class="warning">Peças não posicionadas: ${escapeHtml(plan.oversizedParts.map((piece) => piece.reason || piece.name).join('; '))}</p>` : ''}</section>`).join('')
    const title = `PLANO DE CORTE ${String(customerName).toLocaleUpperCase('pt-BR')} - ${quote.id}`
    const documentMarkup = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>
      @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap');
      *{box-sizing:border-box}body{font:12px/1.45 'DM Sans',Arial,sans-serif;color:#1a202c;margin:18px auto;padding:0 20px;max-width:1400px}
      header{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;border-bottom:3px solid #78933b;padding:0 0 12px;margin-bottom:16px}
      header h1{font:700 18px/1.25 'Manrope','DM Sans',Arial,sans-serif;margin:2px 0}header p{font-size:10px;color:#5b6359;margin:0}
      .toolbar{display:flex;justify-content:flex-end;margin-bottom:12px}.print-button{border:0;border-radius:6px;background:#1a202c;color:#fff;padding:9px 14px;font:600 13px 'DM Sans',Arial,sans-serif;cursor:pointer}
      .material-plan{margin:18px 0 28px}.plan-heading{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #dfe5d6;padding-bottom:7px}
      .plan-heading p{font-size:11px;font-weight:700;letter-spacing:1px;color:#78933b;margin:0}.plan-heading h2{font:700 14px 'Manrope','DM Sans',Arial,sans-serif;margin:3px 0}
      .plan-heading>strong{font-size:12px;padding:7px 10px;border:1px solid #d5dec4;border-radius:6px}
      .metrics{display:grid;grid-template-columns:repeat(5,1fr);gap:7px;margin:10px 0}.metrics span{padding:7px;border:1px solid #e1e6d9;border-radius:6px;font-size:11px;color:#596158}.metrics b{display:block;color:#1a202c;font-size:12px;margin-top:3px}
      .nesting-sheet{margin:16px 0 20px;padding:10px;border:1px solid #e2e5df;border-radius:6px;break-inside:auto;page-break-inside:auto}
      .nesting-sheet h3{margin:0 0 4px;font:700 13px 'DM Sans',Arial,sans-serif}.nesting-sheet svg{display:block;width:100%;height:auto;max-height:none;background:#f7f8f6}
      .manual-cut-title{font:700 12px 'DM Sans',Arial,sans-serif;margin:12px 0 5px}
      .manual-cut-list,.nesting-cut-list{width:100%;border-collapse:collapse;table-layout:auto;margin:5px 0 12px;font-size:10px}
      .manual-cut-list th,.manual-cut-list td,.nesting-cut-list th,.nesting-cut-list td{border:1px solid #dfe2dc;padding:4px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
      .manual-cut-list th,.nesting-cut-list th{background:#f1f3ed;font-weight:700}.nesting-cut-list tr{break-inside:avoid;page-break-inside:avoid}
      .nesting-cut-list small,.small{color:#626b62}.small{font-size:11px}.warning{color:#9a3412;font-weight:700}
      @page{size:A4 landscape;margin:8mm}
      @media print{body{width:auto;max-width:none;margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.toolbar{display:none}.material-plan{break-inside:auto;page-break-inside:auto}.nesting-sheet{width:100%;min-width:0;overflow:visible;break-inside:auto;page-break-inside:auto}.nesting-sheet svg{display:block;width:100%!important;max-width:100%!important;min-width:0!important;height:auto;max-height:150mm;break-inside:avoid;page-break-inside:avoid}.manual-cut-list,.nesting-cut-list{width:100%;min-width:0;table-layout:fixed;font-size:8px}.manual-cut-list th,.manual-cut-list td,.nesting-cut-list th,.nesting-cut-list td{padding:3px;overflow-wrap:anywhere;word-break:normal}}
      @media screen and (max-width:700px){body{margin:10px;padding:0 8px}header{align-items:flex-start;flex-direction:column}.metrics{grid-template-columns:repeat(2,1fr)}.nesting-sheet{overflow-x:auto;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y}.nesting-sheet svg{min-width:760px}.manual-cut-list,.nesting-cut-list{min-width:850px}}
      </style></head><body><div class="toolbar"><button class="print-button" type="button" onclick="window.print()">Imprimir / Salvar como PDF</button></div><header><div><p>ORDEM DE SERVIÇO · ${escapeHtml(quote.id)}</p><h1>Plano guilhotinado para oficina</h1></div><p>Cliente: ${escapeHtml(customerName)}<br/>Emitido em ${new Intl.DateTimeFormat('pt-BR').format(new Date())}</p></header>${report}<p class="small"><b>Conferência obrigatória:</b> sequência determinística com cortes de ponta a ponta da faixa ou área retangular ativa. As alturas diferentes podem exigir cortes de ajuste adicionais. Confirme medidas reais, veio, kerf, esquadro, defeitos, fixação, folgas e capacidade da máquina. Este relatório não é certificação de máquina nem substitui a conferência do operador.</p></body></html>`
    const printable = window.open('about:blank', '_blank')
    if (!printable) {
      window.alert('Permita pop-ups para exportar o plano de corte em PDF.')
      return
    }
    printable.document.open()
    printable.document.write(documentMarkup)
    printable.document.close()
    const printReport = () => {
      if (printable.closed) return
      if (!printable.document.querySelector('.nesting-plans')) {
        window.alert('Não foi possível montar o relatório de corte. Feche a janela e tente novamente.')
        printable.close()
        return
      }
      printable.focus()
      printable.print()
    }
    window.setTimeout(() => {
      const fontsReady = printable.document.fonts?.ready
      if (fontsReady) {
        Promise.race([
          fontsReady,
          new Promise((resolve) => window.setTimeout(resolve, 1200)),
        ]).then(printReport, printReport)
        return
      }
      printReport()
    }, 250)
  }

  if (!plans.length) return <p className="text-xs text-gray-500">Adicione peças com material e medidas para montar um plano de corte.</p>

  return <section className="mt-4 space-y-4 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <div className="flex items-center gap-2"><Scissors size={17} className="text-[#799a36]" /><h3 className="font-heading text-sm font-extrabold text-ink">Plano de corte e nesting</h3></div>
        <p className="mt-1 text-[11px] text-gray-500">Diagrama guilhotinado com rotações testadas quando o veio permite, percurso dos cortes e indicação do maior retalho retangular.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-[11px] font-semibold text-gray-600"><span>Kerf do disco</span><input aria-label="Kerf em milímetros" className="field !w-20 !py-1.5 !text-center tabular-nums" type="number" min="0" max="20" step=".1" value={kerfMm} onChange={(event) => updateKerfMm(event.target.value)} /><span>mm</span></label><button type="button" className="btn-primary !py-2 text-[11px]" onClick={exportPlanPdf}><FileDown size={14} /> Exportar relatório PDF</button></div>
    </div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <Metric icon={Boxes} label="Chapas necessárias" value={`${requiredSheets}`} />
      <Metric icon={Ruler} label="Aproveitamento útil" value={`${number(usefulPct)}%`} />
      <Metric icon={Sparkles} label="Maior retalho" value={`${number(remnantPct)}% · ${number(reusableArea)} m²`} />
      <Metric icon={CircleAlert} label="Desperdício + recortes / kerf" value={`${number(wastePct)}% · ${number(wasteArea)} m²`} />
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-100 bg-gray-50/70 px-3 py-2.5 text-[10px] text-gray-600">
      <span><strong className="text-ink">{plans.length}</strong> grupo(s) de material <span className="mx-1 text-gray-300">·</span> <strong className="text-ink">{plans.reduce((sum, plan) => sum + plan.sheets.reduce((count, sheet) => count + sheet.placements.length, 0), 0)}</strong> corte(s) planejado(s)</span>
      <span>Estoque disponível: <strong className="text-ink">{availableSheets}</strong> chapa(s) <span className="mx-1 text-gray-300">·</span> Alocadas ao plano: <strong className="text-ink">{plans.reduce((sum, plan) => sum + plan.selectedSheets, 0)}</strong> <span className="mx-1 text-gray-300">/</span> Necessárias: <strong className={plans.reduce((sum, plan) => sum + plan.selectedSheets, 0) >= requiredSheets ? 'text-emerald-700' : 'text-amber-700'}>{requiredSheets}</strong></span>
    </div>
    <p className="rounded-xl border border-gray-100 bg-white px-3 py-2 text-[10px] leading-relaxed text-gray-500">Para compartilhar com a oficina: exporte o relatório, escolha <b>Salvar como PDF</b> na impressão e envie o arquivo para o celular ou tablet do operador.</p>
    <div className="space-y-3">{plans.map((plan) => <MaterialPlan key={plan.id} plan={plan} quoteId={quote.id} approved={quote.status === 'Aprovado'} generatedPlanIds={generatedPlanIds} generatedSlabUnits={generatedSlabUnits} onRegisterRemnants={onRegisterRemnants} />)}</div>
    <p className="rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2.5 text-[10px] leading-relaxed text-amber-900"><strong>Conferência de oficina:</strong> o motor prioriza o maior retalho retangular único; outros recortes não registrados entram como desperdício. O plano é uma estimativa retangular e considera kerf e veio quando configurado. Geometrias em L, recortes, cubas esculpidas, esquadro, defeitos, fixação e segurança da máquina devem ser conferidos pelo operador antes do corte. Não execute a sequência sem validar o percurso na chapa física.</p>
  </section>
}

function Metric({ icon: Icon, label, value }) {
  return <div className="flex items-center gap-2 rounded-xl bg-gray-50 p-3">
    <Icon size={15} className="shrink-0 text-gray-500" />
    <div><p className="text-[10px] text-gray-500">{label}</p><p className="text-xs font-extrabold text-ink">{value}</p></div>
  </div>
}
