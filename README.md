# MarmoFast

Base local de gestão e orçamento para marmorarias e porcelanatarias, construída com React, Vite, Tailwind CSS e Lucide.

## Executar localmente

Requer Node.js 18 ou superior:

```bash
npm install
npm run dev
```

Para gerar e testar a versão de produção:

```bash
npm test
npm run build
npm run preview
```

## Módulos

- **Visão geral:** indicadores, propostas recentes e custo fixo por hora/minuto.
- **Orçamentos:** cliente, obra, ambientes, peças dimensionadas, perdas, acabamentos, insumos, custo direto, rateio, margem, descontos, preço final negociado, parcelas, simulação de taxa de cartão e impressão em PDF.
- **Catálogo:** materiais com custo, dimensões de chapa, perda e markup; serviços com unidade, custo e preço.
- **Estoque:** registro de chapas e retalhos com dimensões e localização. Retalhos compatíveis podem ser vinculados às peças e são baixados ao aprovar a proposta.
- **Plano de corte:** nesting determinístico em faixas guilhotinadas, kerf configurável, rotação quando o sentido do veio permite, sequência operacional com limites da área ativa e seleção do maior retalho retangular de cada chapa. Outros recortes e o kerf entram no desperdício; o aproveitamento depende das dimensões e não tem percentual mínimo garantido. O plano é uma estimativa e exige conferência do operador e da máquina.
- **Produção:** conversão de orçamento aprovado em OS e fluxo Kanban até a conclusão.
- **Configurações:** dados da empresa, custos fixos mensais, horas produtivas e frete por quilômetro.

## Persistência e cálculo

Os dados ficam no `localStorage` do navegador atual, na chave `marmofast-data-v1`. Não há servidor, sincronização entre dispositivos ou cópia automática; faça um backup manual dos dados antes de limpar o armazenamento do navegador.

O motor de cálculo agrega matéria-prima faturada com perda, serviços e insumos, rateio por horas estimadas, adicional de instalação por dificuldade, frete por km, margem alvo, descontos e taxa de cartão. Os cálculos são uma referência operacional; valide medidas e custos antes de produzir.

O botão de PDF usa a impressão do navegador (selecione “Salvar como PDF”). O compartilhamento via WhatsApp abre uma conversa com um resumo da proposta.
