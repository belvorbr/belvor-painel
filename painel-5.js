/* ---------- Projeção (aba própria) ----------
   Mesmo formato da aba fProjecao da planilha "Bëlvor - Financeiro": premissas e saídas mês a mês,
   e o painel calcula vendas, receita, resultado e saldo de caixa. Os números ficam na tabela
   projecao do Supabase (coluna dados). No site, quem tem perfil financeiro ou admin edita e salva;
   no claude.ai a aba só mostra. */
(() => {
  const lerProj = ({ answer }) => {
    let linhas = answer;
    if (!Array.isArray(answer)) {
      const t = typeof answer === 'string' ? answer : (answer && answer.result);
      const m = typeof t === 'string' && t.match(/<untrusted-data-[\w-]*>\s*(\[[\s\S]*\])\s*<\/untrusted-data-/);
      if (!m) throw new Error(typeof t === 'string' ? t.slice(0, 400) : 'Resposta inesperada do Supabase');
      linhas = JSON.parse(m[1]);
    }
    return linhas.map((r) => ({ ...r, dados: typeof r.dados === 'string' ? JSON.parse(r.dados) : r.dados }));
  };
  dash.loader('estoque', { description: 'Lê os itens de embalagem com saldo calculado, consumo e dados de recompra.', fn: ({ answer }) => {
    let linhas = answer;
    if (!Array.isArray(answer)) {
      const t = typeof answer === 'string' ? answer : (answer && answer.result);
      const m = typeof t === 'string' && t.match(/<untrusted-data-[\w-]*>\s*(\[[\s\S]*\])\s*<\/untrusted-data-/);
      if (!m) throw new Error(typeof t === 'string' ? t.slice(0, 400) : 'Resposta inesperada do Supabase');
      linhas = JSON.parse(m[1]);
    }
    const arr = (x) => (Array.isArray(x) ? x.map(Number) : String(x || '').replace(/[{}]/g, '').split(',').filter(Boolean).map(Number));
    return linhas.map((r) => ({ ...r, pagamento_dias: arr(r.pagamento_dias), pagamento_pesos: r.pagamento_pesos == null ? null : arr(r.pagamento_pesos) }));
  } });
  dash.loader('projecao', { description: 'Lê a projeção salva no Supabase (JSON com meses, premissas e saídas).', fn: lerProj });
  dash.loader('projecao_real', { description: 'Lê o realizado por mês (unidades, receita e gasto no Meta) e converte para número.', fn: ({ answer }) => {
  dash.loader('projecao_aportes', { description: 'Lê os aportes e empréstimos de sócios recebidos (contas a receber do Bling).', fn: ({ answer }) => bvLinhas(answer) });
    let linhas = answer;
    if (!Array.isArray(answer)) {
      const t = typeof answer === 'string' ? answer : (answer && answer.result);
      const m = typeof t === 'string' && t.match(/<untrusted-data-[\w-]*>\s*(\[[\s\S]*\])\s*<\/untrusted-data-/);
      if (!m) throw new Error(typeof t === 'string' ? t.slice(0, 400) : 'Resposta inesperada do Supabase');
      linhas = JSON.parse(m[1]);
    }
    return linhas.map((r) => { const o = { mes: r.mes }; for (const k of Object.keys(r)) if (k !== 'mes') o[k] = Number(r[k] || 0); return o; });
  } });
  /* linha projetada → coluna do realizado, sinal e explicação */
  const REAL = {
    un_total: ['un_total', 1, 'Unidades vendidas nos pedidos do Bling no mês (site, vendas orgânicas e PDV), sem bonificações.'],
    un_ecom: ['un_ecom', 1, 'Unidades vendidas fora do PDV: Shopify e vendas orgânicas.'],
    un_pdv: ['un_pdv', 1, 'Unidades vendidas nos pedidos da loja PDV.'],
    rec_ecom: ['rec_ecom', 1, 'Pedidos do Shopify e de vendas orgânicas no mês, valor cheio (com frete cobrado e antes de cupom, comissão e gateway).'],
    rec_pdv: ['rec_pdv', 1, 'Pedidos da loja PDV pela data do pedido (a linha projetada é pelo mês em que o dinheiro entra).'],
    's:anuncios': ['anuncios', -1, 'Gasto real no Meta Ads no mês, pela API do Meta.'],
  };

  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const rotMes = (m) => MES[+m.slice(5, 7) - 1] + '/' + m.slice(2, 4);
  const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
  const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmt = {
    brl: (v) => (Math.abs(v) < 0.005 ? '–' : nf0.format(v)),
    un: (v) => (Math.abs(v) < 0.005 ? '–' : nf0.format(v)),
    dec: (v) => (Math.abs(v) < 0.005 ? '–' : nf1.format(v)),
    pct: (v) => (Math.abs(v) < 0.00005 ? '–' : nf1.format(v * 100) + '%'),
    x: (v) => (Math.abs(v) < 0.005 ? '–' : nf1.format(v) + '×'),
    dec2: (v) => (Math.abs(v) < 0.005 ? '–' : nf2.format(v)),
  };
  const num = (s) => {
    if (typeof s === 'number') return s;
    let t = String(s || '').replace(/[R$\s×x%]/g, '');
    if (!t) return 0;
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); // 75.000 = setenta e cinco mil
    const n = Number(t);
    return isFinite(n) ? n : NaN;
  };

  /* premissas fixas (aba Parâmetros da planilha) */
  const PARAM = [
    ['saldo_inicial', 'Saldo inicial (caixa no 1º mês)', 'brl', 'Dinheiro em caixa no começo do primeiro mês da projeção.'],
    ['preco_ecom', 'Preço cheio e-commerce (R$/un)', 'dec2', 'Preço de tabela de cada unidade no site, sem nenhum desconto: caixa mista de 12 a R$ 219,90 = R$ 18,33 por unidade. Unidades = receita a preço cheio ÷ este preço. Todos os descontos (cupons e campanhas) saem na primeira dedução.'],
    ['preco_pdv', 'Preço PDV (R$/un)', 'dec2', 'Preço por unidade para o ponto de venda.'],
    ['pdv_15d', 'PDV recebe em 15 dias (%)', 'pct', 'Parte da venda ao PDV que entra no próprio mês.'],
    ['pdv_30d', 'PDV recebe em 30 dias (%)', 'pct', 'Parte da venda ao PDV que entra no mês seguinte.'],
    ['cupom_alcance', 'Vendas com cupom de influenciador (%)', 'pct', 'Quanto da receita e-commerce usa cupom. Na planilha: 85%, porque nem todos compram com cupom.'],
    ['cupom_pct', 'Custo do cupom (% da venda com cupom)', 'pct', 'Desconto do cupom mais a perda do canal. Na planilha: 8% (cupom de 5% e 3% de perda de canal).'],
    ['comissao', 'Comissão (% da receita e-commerce após cupom)', 'pct', 'Comissão dos influenciadores sobre a receita e-commerce já sem o cupom.'],
    ['cupom_desc_infl', 'Desconto médio dos cupons de influência (%)', 'pct', 'Desconto médio que o comprador ganha nos cupons de influência: creators da Inbazz (5%) e cupons pessoais (LARABC 10%, MATHEUS15 15%, CAROL10 10% etc.). Em nov, R$ 494 de desconto sobre R$ 4.815 vendidos: 9,3% do preço cheio.'],
    ['cupom_interno_mes', 'Cupons internos (R$ por mês)', 'brl', 'Desconto dos cupons que não são de influência: diretoria (40%), fundadores, leve 2 ou 3 caixas. Realizado: R$ 182 em out, R$ 829 em nov e R$ 220 até 11/12. Premissa: R$ 500 por mês.'],
    ['comissao_infl', 'Comissão dos creators (% da venda com cupom)', 'pct', 'Comissão paga ao creator na Inbazz sobre a venda com o cupom dele. Começou em 10% e desde 19/11 está em 5%. Aplicada sobre toda a meta, cupons pessoais inclusos, por segurança.'],
    ['estoque_seguranca', 'Estoque de segurança (% da saída do mês seguinte)', 'pct', 'Reserva de produto acabado que sobra no fim de cada mês, a partir de jan/27, além da saída do mês seguinte. 30% da saída do mês seguinte, cerca de 9 dias de venda. A conta estatística pura (1,65 de fator para 95% de chance de não faltar × 39% de variação mensal das saídas de out a dez × reposição em 1 mês) daria 64%, mas os lotes mínimos de 4.800 já deixam em média ~2.400 unidades a mais por produção, que funcionam como reserva extra. Definido com o Victor em 14/12.'],
    ['gateway', 'Taxa do gateway (% da receita e-commerce após cupom)', 'pct', 'Taxa média do meio de pagamento sobre a receita e-commerce já sem o cupom.'],
    ['displays_por_caixa', 'Displays por caixa master', 'dec', 'Quantos displays vêm em cada caixa master enviada aos PDVs.'],
    ['un_por_display', 'Unidades por display', 'dec', 'Unidades de brownie e cookie em cada display.'],
    ['pdv_por_caixa', 'PDVs por caixa master', 'dec', 'Quantos pontos de venda cada caixa master atende. Na planilha: 1 PDV a cada 2 caixas (0,5).'],
    ['custo_pdv_caixa', 'Custo PDV por caixa master (R$)', 'dec2', 'Custo de levar cada caixa master ao PDV (frete, material).'],
    ['custo_pdv_pct', 'Custo PDV (% da receita PDV)', 'pct', 'Custo variável sobre a receita PDV recebida no mês.'],
    ['custo_unidade', 'Custo de produção por unidade (R$)', 'dec2', 'Quanto custa produzir cada unidade (fábrica, insumos e embalagem; média dos formatos do CPV). A linha de produção compra o que foi vendido mais o que foi bonificado no mês.'],
    ['preco_redes', 'Preço para grandes redes (R$/un)', 'dec2', 'Faixa de 10 ou mais masters da política comercial B2B: R$ 8,70 por unidade. É o preço líquido: para a rede que pedir o desconto da CBS, a tabela é R$ 9,72 com 10,5% de desconto, que dá os mesmos R$ 8,70 (decisão de 18/12: ficar no Simples e entrar no híbrido quando fizer sentido).'],
    ['preco_dist', 'Preço para distribuidor (R$/un)', 'dec2', 'Condição de distribuidor da política comercial: R$ 7,90 por unidade, a partir de 10 masters.'],
    ['comissao_rep', 'Comissão dos representantes (%)', 'pct', 'Comissão sobre as vendas a lojas e redes feitas pelos representantes. Referência de mercado em alimentos: 5% a 10%.'],
    ['trade_pdv_novo', 'Trade: kit por PDV novo (R$)', 'dec2', 'Material de ponto de venda para cada PDV que entra: wobbler, adesivo de vitrine e tag de preço.'],
    ['trade_pdv_ativo', 'Trade: verba por PDV ativo (R$/mês)', 'dec2', 'Reposição de material e ações de degustação com promotora, rateadas por PDV ativo.'],
    ['prazo_ecom_dias','Prazo de recebimento do e-commerce (dias)', 'dec', 'Vendas do site (Vindi) entram no caixa 7 dias depois da venda.'],
    ['prazo_pdv_dias', 'Prazo do PDV "à vista" (dias)', 'dec', 'Prazo das vendas ao PDV que não são a 30 dias.'],
    ['antecedencia_producao', 'Compra da produção antecipada (meses)', 'dec', 'Quantos meses antes da venda a produção é paga. 1 = o que se vende em março é comprado em fevereiro (pedido à fábrica com 15 dias para agendar e insumos 20 a 25 dias antes da produção).'],
    ['cpv_ecom','CPV da caixa de e-commerce (R$/un)', 'dec2', 'Custo por unidade enviada em caixa de e-commerce (fábrica + caixa de envio), da aba CPV. Usado nos envios a influenciadores.'],
    ['cpv_pdv', 'CPV do PDV (R$/un)', 'dec2', 'Custo por unidade em display (fábrica + display + caixa master), da aba CPV. Usado em eventos, amostras e parcerias.'],
    ['frete_curitiba_un', 'Frete Barueri → Curitiba (R$/un)', 'dec2', 'Frete da Cadência (Barueri) até Curitiba por unidade: R$ 746,97 em 3 remessas (Luziana out, Reunidas nov e dez) ÷ 3.216 unidades = R$ 0,23.'],
    ['frete_envio_infl', 'Frete por envio a influenciador (R$/caixa)', 'dec2', 'Frete de cada caixa enviada da Cadência ao creator (Mandaê). Frete e taxa variável da Cadência ÷ pedidos enviados, em janela de 3 meses (out a dez): R$ 13,78 por envio. O fee fixo da Cadência já está na linha própria.'],
    ['infl_venda_por_un', 'Venda com cupom por unidade enviada a influenciador (R$)', 'dec2', 'Não é custo: é o retorno. Quanto cada unidade enviada a creators volta em vendas com cupom. O plano de dez/26 usa R$ 8,33 (R$ 3.000 com 360 unidades). O realizado até agora foi cerca de R$ 2,30 (900 unidades em out e nov e R$ 2.029 em cupons). Ajuste conforme o histórico crescer.'],
    ['frete_pct','Frete de envio ao cliente (% do faturamento)', 'pct', 'Frete da Mandaê (envio ao cliente), como % do faturamento. Em out e nov ficou perto de 7% (R$ 545 e R$ 4.044 pagos). A Cadência tem linha própria.'],
    ['cadencia_fixo_mes', 'Cadência: parte fixa por mês (R$)', 'brl', 'Fechamento de outubro da Cadência: endereço fiscal e integração R$ 250 + 2 pallets extras R$ 240 (5 usados, 3 no plano) + seguro de 0,3% do estoque (R$ 38) ≈ R$ 530. Despesas avulsas (como o LalaMove de R$ 115 em outubro) ficam de fora.'],
    ['cadencia_pedido', 'Cadência: custo por pedido enviado (R$)', 'dec2', 'Preço por pacote do plano Moderado (condição especial dos 3 primeiros meses): R$ 6,80 por pedido, com etiqueta, saco canguru e fita. Acima de 250 envios por mês, o plano Forte cobra R$ 6,72. Outubro: 147 pedidos × R$ 6,80 = R$ 999,60.'],
    ['ticket_ecom', 'Ticket médio do e-commerce (R$/pedido)', 'dec2', 'Valor médio de cada pedido enviado pela Mandaê, já com desconto: R$ 219 em out, R$ 245 em nov e R$ 253 em dez. Pedidos do mês = vendas do site depois do cupom ÷ ticket médio.'],
    ['reserva_pct', 'Reserva de emergência (% do lucro)', 'pct', 'Parte do lucro por competência do mês que vai para a reserva, a partir de abr/27. Em mês sem lucro, não se reserva nada: guardar dinheiro enquanto a operação ainda pede aporte só aumentaria o aporte necessário.'],
    ['meta_faturamento', 'Meta de faturamento acumulado (R$)', 'brl', 'Quanto a projeção quer faturar somando os meses desde o primeiro até o mês da meta (na nova, set/27: o primeiro ano). Aparece no resumo do topo e na barra abaixo do gráfico.'],
  ];
  /* premissas mês a mês */
  const ENT = {
    caixas_m: ['N Caixas M', 'dec', 'Caixas master enviadas aos PDVs no mês. É daqui que saem displays, unidades PDV e número de PDVs.'],
    roas: ['ROAS dos anúncios', 'x', 'Quanto cada R$ 1 de anúncio vende. Na projeção nova é o ROAS da loja inteira: todas as vendas da Shopify ÷ investido no Meta, como no card Performance das Metas (com cupom de influência dentro). Não é o ROAS que o Meta atribui aos anúncios, que foi 2,9× em out e 2,2× em nov. Out e nov mostram o realizado (5,4× e 3,0×). Unidades do site = anúncios × ROAS ÷ preço e-commerce.'],
    pdv_receita: ['Meta de receita PDV (R$)', 'brl', 'Quanto o canal PDV precisa faturar no mês (lojas + grandes redes + distribuidor). As unidades saem dessa meta dividida pelo preço de cada tipo de cliente.'],
    redes_pct: ['Grandes redes (% da receita PDV)', 'pct', 'Parte da receita PDV que vem de grandes redes, com preço de volume e prazo maior.'],
    dist_pct: ['Distribuidor (% da receita PDV)', 'pct', 'Parte da receita PDV vendida a distribuidores, em teste a partir de julho.'],
    rep_pct: ['Vendido por representantes (% de lojas e redes)', 'pct', 'Parte das vendas a lojas e redes feita por representantes comerciais, que ganham comissão. Entrada em abril.'],
    pdv_30d_pct: ['PDV vendido a 30 dias (%)', 'pct', 'Parte das vendas ao PDV com pagamento em 30 dias; o resto é a 7 dias. Hoje a maioria é a 7 dias; com a escala a partir de março, a maioria passa a 30.'],
    simples_hibrido: ['Simples híbrido ligado (1 = sim, 0 = não)', 'un', 'Decisão de 18/12: a Bëlvor fica no Simples e passa ao Simples híbrido quando as grandes contas exigirem o crédito cheio da CBS. Com 1 no mês, a CBS e o IBS saem do DAS e são pagos por fora: o DAS perde a parte de PIS e Cofins e entra a CBS das vendas a consumidor e lojas, menos o crédito das compras de produção. A opção é feita em março e vale a partir de julho.'],
    redes_60_pct: ['Grandes redes pagas em 60 dias (%)', 'pct', 'Parte da receita de grandes redes e pedidos grandes (10 ou mais caixas master) paga em 60 dias. O resto paga em 30, menos a parte em 90 dias.'],
    redes_90_pct: ['Grandes redes pagas em 90 dias (%)', 'pct', 'Parte da receita de grandes redes e pedidos muito grandes paga em 90 dias.'],
    infl_retorno: ['Venda com cupom por unidade enviada (R$)', 'dec2', 'Qualidade das ativações: quanto cada unidade enviada a influenciadores volta em vendas com cupom. Não é custo. Quanto maior, menos produto é preciso enviar para bater a meta. Medido por creator da Inbazz (vendas com o cupom dele ÷ unidades que ele recebeu): creators que receberam em out: R$ 1,47 por unidade (228 un, R$ 334); em nov: R$ 8,79 (204 un, R$ 1.793, 5 de 9 vendendo); média: R$ 4,66. O plano começa em R$ 7,14 em jan/27 (meta de R$ 3.000 com 420 unidades, número do Victor) e sobe até R$ 11,34 em out/27, com a conversão melhorando. Regra: nenhum mês envia menos que o anterior; as unidades sobem de leve (420 em jan, 425 em fev, 430 em mar e +10 por mês até 500 em out) e a meta cresce mais rápido que os envios.'],
    meta_infl: ['Meta MKT influência (R$)', 'brl', 'Vendas com cupom de influência no mês: creators da Inbazz e cupons pessoais (LARABC, MATHEUS15, CAROL10, HUNGRIA, SOSO, LUFO). Já estão dentro das vendas Shopify; aqui servem para calcular quantos produtos enviar. Nos meses realizados, o que foi vendido com cupom.'],
    bonif_eventos: ['Eventos e degustação (un)', 'un', 'Unidades para degustação em eventos e envios a Curitiba, já sem o que volta para venda. Jan/27: 60 e, a partir de fev, 100 por mês (números do Victor). Nos meses realizados, o usado em Curitiba.'],
    bonif_amostras: ['Amostras para PDV (un)', 'un', 'Amostras para prospectar novos PDVs no mês anterior à entrada: 1 de cada sabor por ponto visitado, cerca de 2 pontos visitados por PDV novo (8 unidades por PDV novo). Jan/27: 48 (número do Victor). Sobe com a entrada de PDVs, no mesmo ritmo de antes: +12 por mês até abr (84) e +8 por mês até 132 em out.'],
    bonif_outros: ['Parcerias e outros (un)', 'un', 'Brindes, parcerias e degustação dos sócios. Jan/27: 18 (número do Victor), +8 por mês.'],
    bonif_audiovisual: ['Sessões audiovisuais (un)', 'un', '30 produtos para cada sessão da Polaris (fotos e vídeo). Só nos meses com sessão: dez, jan, mar, abr, jun, jul, set e out.'],
    un_infl_tiktok: ['Influenciadores · TikTok (un)', 'un', 'Parte das unidades para influenciadores que vai para creators do TikTok, canal irmão do Instagram aberto em ago/27 (Victor, 18/12). O Instagram fica com o resto.'],
    org_receita: ['Venda orgânica (R$)', 'brl', 'Meta de receita de venda orgânica no mês (loja "Vendas orgânicas" do Bling: venda direta, WhatsApp, indicação), em reais. Soma na receita e-commerce.'],
    caixas_org: ['Caixas orgânicas no site (12 un)', 'dec', 'Caixas de 12 vendidas no site sem anúncio no mês (orgânico, indicação, influência).'],
    desconto_ecom: ['Desconto médio no site (%)', 'pct', 'Desconto sobre o preço cheio no mês. Na planilha, novembro (Black Friday) tem 10%.'],
    desc_campanha: ['Campanhas de desconto no site (%)', 'pct', 'Desconto da campanha do mês sobre o preço cheio (ex.: 20% em março). Vale só para a parte das vendas da linha abaixo. A receita continua bruta e o desconto sai na primeira dedução.'],
    desc_campanha_alcance: ['Vendas do site que compram com a campanha (%)', 'pct', 'Amostra da receita do site (fora os cupons de influência) que compra com o desconto da campanha do mês. Referência do Bling: em out/26, 20% da receita do site teve algum desconto; em nov/26 (Black Friday), 75%.'],
    aportes: ['Aportes sócios', 'brl', 'Dinheiro que os sócios colocam no mês (aportes e empréstimos). Até o mês atual vem do Bling: contas a receber nas categorias Aporte de Capital e Empréstimo de sócios, pela data do recebimento. Nos meses seguintes, o planejado.'],
    aliquota_das: ['Alíquota do DAS (%)', 'pct', 'Alíquota do Simples Nacional usada no mês (aba Parâmetros da planilha: 4,5% até novembro e 7,8% depois).'],
    reserva: ['Reserva de emergência', 'brl', 'Valor separado do caixa no mês para a reserva. Sai do saldo final. Com a premissa de % do lucro, é calculada: a partir de abr/27, só em mês com lucro por competência.'],
    un_bonif: ['Unidades bonificadas', 'un', 'Unidades enviadas sem venda no mês (influenciadores, eventos, amostras, degustação). Entram na compra de produção.'],
  };
  const SINAL = { reserva: -1 };
  /* Simples Nacional, Anexo II: [teto da faixa, alíquota nominal, parcela a deduzir] */
  const ANEXO2 = [[180000, 0.045, 0], [360000, 0.078, 5940], [720000, 0.10, 13860], [1800000, 0.112, 22500], [3600000, 0.147, 85500], [4800000, 0.30, 720000]];
  const aliqEfetiva = (rbt12) => {
    if (!(rbt12 > 0)) return ANEXO2[0][1];
    const [, nom, ded] = ANEXO2.find(([teto]) => rbt12 <= teto) || ANEXO2[ANEXO2.length - 1];
    return Math.max(0, (rbt12 * nom - ded) / rbt12);
  };
  const mesesEntre = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  const mesAnt = (m, n) => { const t = +m.slice(0, 4) * 12 + (+m.slice(5, 7) - 1) - n; return Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0'); };

  const v = (o, m) => Number((o && o[m]) || 0);
  const ehReal = (d, m) => (d.realizados || []).includes(m);

  /* ---------- prazos dos fornecedores da produção ----------
     Custo por unidade dividido por fornecedor (aba CPV, média dos lotes 1 e 2). Cada parte é paga
     em parcelas, em dias contados da produção (fábrica) ou da compra dos insumos, que acontece
     antes da produção. A produção é no meio do mês (dia 15). O que sobra do custo por unidade é
     embalagem: sai do estoque e é paga na recompra (linha própria), não a cada lote. */
  const FORNECEDORES = {
    dias_insumos_antes: 22,
    partes: [
      ['fabrica', 'Industrialização (Favo de Mel)', 2.20, 'producao', [30, 60]],
      ['recheio', 'Recheios e coberturas (Happy Frost)', 2.10, 'compra', [28, 30, 45]],
      ['caseinato', 'Caseinato de cálcio (Doremus)', 0.47, 'compra', [15]],
      ['outros', 'Outros insumos e frete dos insumos', 0.21, 'compra', [0]],
    ],
  };
  const fornDe = (P) => ({ ...FORNECEDORES, ...(P.fornecedores || {}) });
  // perda de produção: sempre 5% sobre insumos e embalagens, salvo premissa própria
  const perdaDe = (P) => (P && P.perda_producao !== undefined ? Number(P.perda_producao) : 0.05);
  const usaFornecedores = (d) => !!(d.entradas && d.entradas.pdv_receita) && d.param.prazos_fornecedor !== 0;
  const hojeSP = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  let ESTOQUE = null; // itens de embalagem com saldo de hoje (dataset estoque)
  // projeção nova: linha própria para a recompra de embalagens (nos meses realizados ela está dentro da produção)
  const preparar = (dd) => {
    if (dd && dd.saidas && usaFornecedores(dd) && !dd.saidas.some((s) => s.calc === 'embalagens')) {
      const i = dd.saidas.findIndex((s) => s.calc === 'producao');
      dd.saidas.splice(i + 1, 0, { id: 'embalagens', calc: 'embalagens', nome: 'Recompra de embalagens (estoque)', valores: Object.fromEntries((dd.realizados || []).map((m) => [m, 0])) });
    }
    return dd;
  };
  const nEst = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
  // produto acabado: contagem de hoje e produções programadas (datasets estoque_produto e producao_plano);
  // contas do Bling por linha da projeção (para as parcelas de produção que já existem)
  const PRODUTO = { estoque: null, plano: null };
  let CONTAS = null;
  let APORTES = null; // aportes e empréstimos de sócios recebidos (contas a receber do Bling)
  // lê os datasets de produção; devolve true se algo mudou
  const lerProducao = () => {
    const ok = (n) => { const s = dash.data(n); return s.status === 'ok' ? s.data : null; };
    const a = ok('estoque_produto'), b = ok('producao_plano'), c = ok('projecao_saidas_contas'), ap = ok('projecao_aportes');
    const mudou = a !== PRODUTO.estoque || b !== PRODUTO.plano || c !== CONTAS || ap !== APORTES;
    PRODUTO.estoque = a; PRODUTO.plano = b; CONTAS = c; APORTES = ap;
    return mudou;
  };
  // produção mês a mês pelo estoque de produto: o mês programado usa o que foi programado; nos outros,
  // produz o que falta para o estoque do fim do mês cobrir o mês seguinte (venda + bonificação)
  const LOTE_MIN = 4800; // lote mínimo da Favo de Mel: 4.800 unidades, 1.200 de cada sabor
  function planoProducao(d, r0) {
    if (!PRODUTO.estoque || !PRODUTO.estoque.length || !r0) return null;
    const M = d.meses, c = M.indexOf(hojeSP().slice(0, 7)); if (c < 0) return null;
    const est0 = PRODUTO.estoque.reduce((a, x) => a + (Number(x.quantidade) || 0), 0);
    const dataCont = PRODUTO.estoque.map((x) => String(x.contado_em).slice(0, 10)).sort().pop();
    const fr = dataCont.slice(0, 7) === M[c] ? Math.max(0, 1 - (+dataCont.slice(8, 10) - 1) / 30) : 1;
    const dem = (i) => Number((r0.un_prod || {})[M[Math.min(M.length - 1, i)]] || 0);
    const fixo = {}, lotes = {}, brownie = {};
    for (const p of PRODUTO.plano || []) {
      const m = String(p.data).slice(0, 7), dt = String(p.data).slice(0, 10);
      fixo[m] = (fixo[m] || 0) + (Number(p.unidades) || 0);
      if (p.codigo === 'BMG-UN' || p.codigo === 'BSC-UN') brownie[m] = (brownie[m] || 0) + (Number(p.unidades) || 0);
      ((lotes[dt] = lotes[dt] || {})[p.codigo] = Number(p.unidades) || 0);
    }
    // estoque de segurança: fração da saída do mês seguinte que fica de reserva no fim do mês (a partir de "desde")
    const SSf = Number(d.param.estoque_seguranca) || 0, SSd = d.param.estoque_seguranca_desde || '';
    const un = {}, est = {}, sug = {}, demanda = {}, seg = {}; let S = est0;
    for (let i = c; i < M.length; i++) {
      const di = dem(i) * (i === c ? fr : 1);
      let q;
      if (fixo[M[i]] !== undefined) q = fixo[M[i]];
      // a Favo de Mel produz em lotes de 4.800 unidades (1.200 por sabor): a sugestão arredonda para cima no múltiplo do lote
      const ss = SSf > 0 && M[i] >= SSd ? Math.ceil(dem(i + 1) * SSf) : 0; seg[M[i]] = ss;
      if (fixo[M[i]] !== undefined) { /* programada */ }
      else { const falta = Math.max(0, Math.ceil(dem(i + 1) + ss - (S - di))); q = falta > 0 ? Math.ceil(falta / LOTE_MIN) * LOTE_MIN : 0; sug[M[i]] = true; }
      un[M[i]] = q; demanda[M[i]] = di; S = S + q - di; est[M[i]] = S;
    }
    // dias até o estoque de hoje acabar, no ritmo do mês atual
    const porDia = dem(c) / 30, diasCobre = porDia > 0 ? est0 / porDia : null;
    return { un, est, sug, demanda, seg, lotes, brownie, inicio: M[c], c, est0, dataCont, diasCobre, porDia };
  }
  // pagamentos da produção por mês: para cada mês de venda, a produção é feita "antec" meses antes
  function pagamentosProducao(d, r0, antec, semEmbalagem, plano) {
    const P = d.param, M = d.meses, F = fornDe(P), cu = Number(P.custo_unidade) || 1, out = {}, det = {};
    Object.defineProperty(out, '__det', { value: det });
    const add = (i, x, rot) => { if (i >= 0 && i < M.length) { out[M[i]] = (out[M[i]] || 0) + x; (det[M[i]] = det[M[i]] || []).push([rot, x, 'brl']); } };
    const somaPartes = F.partes.reduce((a, p) => a + p[2], 0);
    const mesIdx = (i) => (i >= 0 ? M[i] : mesAnt(M[0], -i));
    // com o plano de produção: as produções anteriores já estão no Bling (parcelas pagas e em aberto a partir do mês atual)
    if (plano && CONTAS) {
      for (const ct of CONTAS) {
        if (ct.linha !== 'producao' || String(ct.mes) < plano.inicio) continue;
        add(M.indexOf(String(ct.mes)), -Number(ct.valor), `Bling: ${ct.contato || ''} · ${ct.historico || ''} · ${ct.em_aberto ? 'vence' : 'pago em'} ${String(ct.data).slice(8, 10)}/${String(ct.data).slice(5, 7)}`);
      }
    }
    for (let p = plano ? plano.c : -antec; p < M.length; p++) {
      const s = Math.min(M.length - 1, p + antec); if (s < 0) continue;
      let custo = (r0.prod_bruta || {})[M[s]] || 0, un = (r0.un_prod || {})[M[s]] || 0;
      if (plano) { const q = plano.un[M[p]] || 0; custo = un > 0 ? (custo / un) * q : -q * cu; un = q; }
      if (!custo) continue;
      const lote = plano ? `${plano.sug[M[p]] ? 'produção sugerida' : 'produção programada'} de ${rotMes(M[p])} (${nf0.format(un)} un)` : `produção de ${rotMes(mesIdx(p))} (${nf0.format(un)} un para ${rotMes(M[s])})`;
      for (const [, nome, valor, ref, dias] of F.partes) {
        const dia0 = 15 - (ref === 'compra' ? F.dias_insumos_antes : 0);
        // insumos comprados com a perda de produção (a fábrica cobra pela unidade produzida)
        const fp = ref === 'compra' ? 1 + perdaDe(P) : 1;
        dias.forEach((dd, j) => add(p + Math.floor((dia0 + dd) / 30), (custo * (valor / cu) * fp) / dias.length,
          `${nome} · ${lote} · R$ ${nf2.format(valor)}/un${fp > 1 ? ' + ' + nf0.format((fp - 1) * 100) + '% de perda' : ''} · parcela ${j + 1}/${dias.length} em ${dd ? dd + ' dias' : 'à vista'} da ${ref === 'producao' ? 'produção' : 'compra'}`));
      }
      if (!semEmbalagem) add(p, custo * Math.max(0, 1 - somaPartes / cu), `Embalagens · ${lote} · R$ ${nf2.format(Math.max(0, cu - somaPartes))}/un`);
    }
    return out;
  }
  // estoque de embalagens mês a mês, a partir do saldo de hoje, e quando pedir de novo
  function planoEmbalagens(d, r0, antec, prodPlan) {
    if (!ESTOQUE || !ESTOQUE.length || !r0) return null;
    const M = d.meses, hoje = hojeSP(), mesHoje = hoje.slice(0, 7);
    let c = M.indexOf(mesHoje); if (c < 0) c = mesHoje < M[0] ? 0 : M.length;
    const g = (k, i) => Number(((r0[k] || {})[M[Math.min(M.length - 1, Math.max(0, i))]]) || 0);
    const usoBase = (base, i) => {
      if (base === 'producao') return prodPlan ? Number(prodPlan.un[M[i]] || 0) : g('un_prod', i + antec);
      // brownies: pelo lote programado de cada sabor; nos outros meses, metade da produção (4 sabores em partes iguais)
      if (base === 'brownie') return prodPlan ? (prodPlan.brownie[M[i]] ?? Number(prodPlan.un[M[i]] || 0) / 2) : g('un_prod', i + antec) / 2;
      const disp = (g('un_pdv', i) + g('un_curitiba', i)) / 12;
      if (base === 'display') return disp;
      if (base === 'master') return disp / 4;
      if (base === 'caixa_ecom') return (g('un_ecom', i) + g('un_infl_cx', i)) / 12;
      return 0;
    };
    const linhas = {}, pag = {}, resumo = [], pagDet = {};
    const put = (k, i, x) => { (linhas[k] = linhas[k] || {})[M[i]] = x; };
    const fracHoje = Math.max(0, 1 - (+hoje.slice(8, 10) - 1) / 30);
    for (const it of ESTOQUE) {
      if (nEst(it.saldo) === null) continue;
      const usoB = (i) => usoBase(it.base, i) * (Number(it.consumo) || 1);
      // produção programada não é fracionada pelo dia de hoje (o lote inteiro ainda vai acontecer)
      const inteiro = (it.base === 'producao' || it.base === 'brownie') && prodPlan;
      const uso = (i) => (inteiro && i === c ? usoB(i) / fracHoje : usoB(i));
      const L = Math.max(1, Math.ceil((Number(it.prazo_entrega_dias) || 30) / 30));
      const lote = Number(it.lote_compra) || Number(it.comprado) || 0, custoUn = Number(it.custo_un) || 0;
      const chega = {}; let saldo = nEst(it.saldo), acaba = null, pedidos = [], semCompra = saldo, acabaSem = null;
      for (let i = c; i < M.length; i++) {
        // projeta sem pedido novo até a chegada de um pedido feito agora (+1 mês de segurança)
        let proj = saldo;
        for (let j = i; j <= i + L && j < M.length + L; j++) proj += (chega[j] || 0) - uso(j) * (j === c ? fracHoje : 1);
        if (proj < uso(i + L + 1) && lote > 0) {
          const qtd = Math.max(lote, Math.ceil(uso(i + L + 1) - proj));
          chega[i + L] = (chega[i + L] || 0) + qtd; put('cmp:' + it.id, i, qtd);
          pedidos.push({ mes: M[i], chega: M[Math.min(M.length - 1, i + L)], qtd, valor: qtd * custoUn, atrasado: i === c && saldo - uso(i) * fracHoje < 0 });
          const parc = it.pagamento_dias && it.pagamento_dias.length ? it.pagamento_dias : [0];
          parc.forEach((dd, j) => {
            const k = i + Math.floor((15 + Number(dd)) / 30), val = -(qtd * custoUn) * (it.pagamento_pesos && it.pagamento_pesos.length === parc.length ? it.pagamento_pesos[j] : 1 / parc.length);
            if (k < M.length) { pag[M[k]] = (pag[M[k]] || 0) + val;
              (pagDet[M[k]] = pagDet[M[k]] || []).push([`${it.nome} · pedido de ${rotMes(M[i])}: ${nf0.format(qtd)} un × R$ ${(custoUn < 1 ? custoUn.toLocaleString('pt-BR', { maximumFractionDigits: 4 }) : nf2.format(custoUn))} · parcela ${j + 1}/${parc.length} ${Number(dd) ? 'em ' + dd + ' dias' : 'à vista'}`, val, 'brl']); }
          });
        }
        saldo += (chega[i] || 0) - uso(i) * (i === c ? fracHoje : 1);
        if (saldo < 0 && acaba === null) acaba = M[i];
        semCompra -= uso(i) * (i === c ? fracHoje : 1);
        if (semCompra < 0 && acabaSem === null) acabaSem = M[i];
        put('est:' + it.id, i, saldo);
      }
      resumo.push({ id: it.id, pedidos, acaba, acabaSem, usoProx: uso(c + 1) });
    }
    return { linhas, pag, pagDet, resumo, inicio: M[c] };
  }
  function calcular(d, prodBase) {
    // aportes: do começo até o mês atual, o que entrou de fato no Bling (Aporte de Capital e Empréstimo de sócios);
    // nos meses seguintes, o planejado
    if (APORTES && d.entradas && d.entradas.aportes) {
      // grava no próprio objeto para a tabela mostrar o mesmo número (e salvar o realizado junto)
      const mesHoje = hojeSP().slice(0, 7), ap = d.entradas.aportes;
      for (const m of d.meses) if (m <= mesHoje) ap[m] = Math.round((APORTES.filter((x) => x.mes === m).reduce((s, x) => s + (Number(x.valor) || 0), 0)) * 100) / 100;
    }
    const P = d.param, E = d.entradas, M = d.meses, R = d.real || {};
    // compra da produção antecipada: o custo de produzir o que se vende no mês seguinte cai no mês atual
    const antec = Math.max(0, Math.round(Number(P.antecedencia_producao) || 0));
    // rodada base (sem antecipação): unidades e custo de produção de cada mês de venda
    const interno = !!(prodBase && prodBase.__interno);
    const forn = !interno && usaFornecedores(d);
    let r0 = null;
    if (!interno && (antec || forn)) { r0 = calcular({ ...d, param: { ...P, antecedencia_producao: 0 } }, { __interno: true }); if (!prodBase) prodBase = r0['prod_bruta'] || {}; }
    // prazos de cada fornecedor e recompra de embalagens pelo estoque
    const prodPlan = forn ? planoProducao(d, r0) : null;
    const emb = forn ? planoEmbalagens(d, r0, antec, prodPlan) : null;
    const pagProd = forn ? pagamentosProducao(d, r0, antec, !!emb, prodPlan) : null;
    const r = {}; const put = (k, m, x) => { (r[k] = r[k] || {})[m] = x; };
    if (emb) for (const [k, o] of Object.entries(emb.linhas)) r[k] = o;
    // memória de cálculo de cada célula: fórmula em texto + parcelas com número (aberta ao clicar no valor)
    const det = {}; Object.defineProperty(r, '__det', { value: det });
    Object.defineProperty(r, '__prod', { value: prodPlan });
    const D = interno ? () => {} : (k, m, f, p, extra) => { (det[k] = det[k] || {})[m] = { f, p: p || [], ...(extra || {}) }; };
    // prazo de recebimento: parte das vendas do mês só entra no caixa no mês seguinte
    const usaPrazo = P.prazo_ecom_dias !== undefined;
    const fracProx = (dias) => Math.min(1, Math.max(0, (Number(dias) || 0) / 30));
    let ecomAnt = Number((P.fat_antes || {})[mesAnt(M[0], 1)] || 0), pdv7Ant = 0, pdv30Ant = 0, pdv60Ant = 0, pdv60Ant2 = 0, pdv90Ant = 0, pdv90Ant2 = 0, pdv90Ant3 = 0, aReceber = 0, nPdvAnt = null;
    // valor real do mês (meses realizados), senão o calculado
    const ou = (m, k, x) => (ehReal(d, m) && R[m] && R[m][k] !== undefined ? Number(R[m][k]) : x);
    const anunc = d.saidas.find((s) => s.id === 'anuncios');
    const fatHist = { ...(P.fat_antes || {}) };
    // aporte que paga as produções: a partir do mês "desde", o investidor paga o que sai de produção e embalagens
    // em cada mês (fábrica, insumos, embalagens) até somar o valor combinado
    const APR = P.aporte_producao && P.aporte_producao.valor && P.aporte_producao.modo === 'producao' ? P.aporte_producao : null;
    let aporteResta = APR ? Number(APR.valor) : 0;
    let saldo = Number(P.saldo_inicial || 0), unPdvAnt = 0, fatAcum = 0;
    for (const m of M) {
      // PDV pela meta de receita (R$) dividida em lojas, grandes redes e distribuidor, cada um com seu preço
      // (política comercial: lojas R$ 9,90; redes pela faixa de 10+ masters; distribuidor R$ 7,90)
      const porCanalPdv = !!E.pdv_receita;
      const pdvMeta = porCanalPdv ? ou(m, 'rec_pdv', v(E.pdv_receita, m)) : 0;
      const shRedes = porCanalPdv ? Math.min(1, v(E.redes_pct, m)) : 0, shDist = porCanalPdv ? Math.min(1 - shRedes, v(E.dist_pct, m)) : 0;
      const recLojas = pdvMeta * (1 - shRedes - shDist), recRedes = pdvMeta * shRedes, recDist = pdvMeta * shDist;
      const unPdvCanais = recLojas / (P.preco_pdv || 1) + recRedes / (P.preco_redes || P.preco_pdv || 1) + recDist / (P.preco_dist || P.preco_pdv || 1);
      const cx = porCanalPdv ? unPdvCanais / ((P.displays_por_caixa || 4) * (P.un_por_display || 12)) : v(E.caixas_m, m);
      const displays = cx * P.displays_por_caixa;
      const unPdv = ou(m, 'un_pdv', displays * P.un_por_display);
      // PDVs ativos: lojas e redes (o distribuidor revende para pontos que não são nossos)
      const nPdv = porCanalPdv ? ((recLojas / (P.preco_pdv || 1) + recRedes / (P.preco_redes || P.preco_pdv || 1)) / 48) * P.pdv_por_caixa : cx * P.pdv_por_caixa;
      if (porCanalPdv) Object.entries({ rec_lojas: recLojas, rec_redes: recRedes, rec_dist: recDist,
        comissao_rep: -(recLojas + recRedes) * Math.min(1, v(E.rep_pct, m)) * (P.comissao_rep || 0) }).forEach(([k, x]) => put(k, m, x));
      // venda orgânica: em R$ (org_receita) ou, na planilha antiga, em caixas de 12
      const doAnuncio = -(anunc ? v(anunc.valores, m) : 0) * v(E.roas, m);
      // vendas do site no mês (o que os clientes pagam): anúncios × ROAS + venda orgânica
      const vendaPaga = E.org_receita ? doAnuncio + v(E.org_receita, m) : doAnuncio + v(E.caixas_org, m) * 12 * P.preco_ecom;
      // receita sempre bruta (preço cheio de tabela, sem nenhum desconto); todos os descontos saem na linha de cupons e descontos,
      // a primeira dedução. Cupom de influência (creators da Inbazz e cupons pessoais) pela meta de vendas com cupom: o comprador
      // ganha o desconto e o creator a comissão. Mais os cupons internos e as campanhas do mês.
      const pelaMeta = !!E.meta_infl && P.cupom_desc_infl !== undefined;
      const metaCupom = pelaMeta ? v(E.meta_infl, m) : 0, dI = Number(P.cupom_desc_infl || 0);
      const descInfl = pelaMeta && dI < 1 ? metaCupom * dI / (1 - dI) : 0;
      const descInterno = pelaMeta ? Number(P.cupom_interno_mes || 0) : 0;
      // campanhas: % de desconto do mês só sobre a parte das vendas (fora os cupons de influência) que compra na campanha
      const pctCamp = Math.min(0.9, Math.max(0, v(E.desc_campanha, m))), alcCamp = E.desc_campanha_alcance ? Math.min(1, Math.max(0, v(E.desc_campanha_alcance, m))) : 1;
      const baseCamp = Math.max(0, vendaPaga - metaCupom), apCamp = pctCamp * alcCamp;
      const descCamp = apCamp < 1 ? baseCamp * apCamp / (1 - apCamp) : 0;
      // unidades = receita a preço cheio ÷ preço cheio
      const unEcom = ou(m, 'un_ecom', (vendaPaga + descInfl + descInterno + descCamp) / P.preco_ecom);
      const vendaSite = unEcom * P.preco_ecom;
      const recEcom = ou(m, 'rec_ecom', vendaSite);
      const cupom = ou(m, 'cupom', pelaMeta ? -descInfl - descInterno - descCamp : -(recEcom * (P.cupom_alcance || 0)) * (P.cupom_pct || 0) - descCamp);
      {
        const real = ehReal(d, m) && R[m] && R[m].cupom !== undefined, tot = -descInfl - descInterno - descCamp;
        // quebra do cupom: no realizado, na proporção do projetado (sem projeção, tudo em influência)
        const k = real && Math.abs(tot) > 0.5 ? cupom / tot : 1;
        put('cupom_infl', m, real && Math.abs(tot) <= 0.5 ? cupom : -descInfl * k); put('cupom_int', m, -descInterno * k); put('cupom_camp', m, -descCamp * k);
        // memória de cálculo de cada tipo de cupom
        const prop = real ? [['Cupons do mês (realizado, pedidos do Bling)', cupom, 'brl'], ['Cupons projetados para o mês (todos os tipos)', tot, 'brl']] : [];
        const txtReal = real ? ' Mês realizado: o total de cupons é o dos pedidos; a divisão entre os tipos segue a proporção do projetado.' : '';
        D('cupom_infl', m, 'Desconto dos cupons de influência (creators da Inbazz e cupons pessoais). A meta de vendas com cupom já vem com o desconto: desconto = meta × desconto médio ÷ (1 − desconto).' + txtReal, [
          ['Meta de vendas com cupom', metaCupom, 'brl'], ['× desconto médio dos cupons', dI, 'pct'], ['÷ (1 − desconto médio)', 1 - dI, 'pct'], ['= desconto projetado', -descInfl, 'brl'],
          ...prop, ...(real && Math.abs(tot) > 0.5 ? [['× parte de influência no projetado', descInfl / -tot, 'pct']] : [])]);
        D('cupom_int', m, 'Cupons internos e de fundadores: valor fixo por mês (premissa).' + txtReal, [['Cupons internos por mês (premissa)', -descInterno, 'brl'], ...prop, ...(real && Math.abs(tot) > 0.5 ? [['× parte dos internos no projetado', descInterno / -tot, 'pct']] : [])]);
        D('cupom_camp', m, 'Campanhas de desconto do mês: só a parte das vendas que compra na campanha ganha o desconto. As vendas já vêm com desconto, então o desconto sobre o preço cheio = vendas da campanha × % ÷ (1 − %).' + txtReal, [
          ['Vendas do site sem os cupons de influência', baseCamp, 'brl'], ['× parte das vendas que compra na campanha', alcCamp, 'pct'], ['× desconto da campanha', pctCamp, 'pct'], ['÷ (1 − parte × desconto)', 1 - apCamp, 'pct'], ['= desconto projetado', -descCamp, 'brl'], ...prop, ...(real && Math.abs(tot) > 0.5 ? [['× parte das campanhas no projetado', descCamp / -tot, 'pct']] : [])]);
      }
      const comissao = ou(m, 'comissao', pelaMeta ? -metaCupom * (P.comissao_infl || 0) : -(recEcom + cupom) * (P.comissao || 0));
      const gateway = ou(m, 'gateway', -(recEcom + cupom) * (P.gateway || 0));
      const recPdv = porCanalPdv ? pdvMeta : ou(m, 'rec_pdv', unPdv * P.preco_pdv * P.pdv_15d + unPdvAnt * P.preco_pdv * (P.pdv_30d || 0));
      const fat = recEcom + recPdv;
      const bruta = recEcom + cupom + comissao + gateway + recPdv;
      // bonificações: unidades digitadas (planilha antiga) ou montadas por destino
      // (influência pela meta de venda com cupom ÷ venda por unidade enviada + eventos + amostras + outras)
      const porDestino = !!E.meta_infl;
      // retorno por unidade enviada: mês a mês (infl_retorno) ou o mesmo para todos os meses (premissa)
      const retorno = E.infl_retorno && E.infl_retorno[m] !== undefined ? v(E.infl_retorno, m) : P.infl_venda_por_un;
      const manual = E.un_infl_plano && E.un_infl_plano[m] !== undefined && E.un_infl_plano[m] !== null;
      const unInfl = porDestino ? ou(m, 'un_infl', manual ? v(E.un_infl_plano, m) : retorno > 0 ? v(E.meta_infl, m) / retorno : 0) : 0;
      const unBonif = porDestino ? unInfl + v(E.bonif_eventos, m) + v(E.bonif_amostras, m) + v(E.bonif_outros, m) + v(E.bonif_audiovisual, m) : v(E.un_bonif, m);
      // custo das bonificações por destino: CPV do formato + frete
      // (influenciador: caixa de e-commerce, enviada da Cadência em Barueri direto ao creator;
      //  eventos, amostras e parcerias: CPV do PDV + frete Barueri → Curitiba por unidade)
      const unCuritiba = porDestino ? unBonif - unInfl : 0;
      const cpvInfl = -unInfl * (P.cpv_ecom || P.custo_unidade || 0), envioInfl = -(unInfl / 12) * (P.frete_envio_infl || 0);
      const cpvCuritiba = -unCuritiba * (P.cpv_pdv || P.custo_unidade || 0), freteCuritiba = -unCuritiba * (P.frete_curitiba_un || 0);
      if (porDestino) Object.entries({ un_infl: unInfl, cx_infl: unInfl / 12, un_bonif_tot: unBonif, por_sabor: unBonif / 4,
        custo_infl: cpvInfl + envioInfl, custo_curitiba: cpvCuritiba + freteCuritiba, custo_bonif: cpvInfl + envioInfl + cpvCuritiba + freteCuritiba })
        .forEach(([k, x]) => put(k, m, x));
      const prodMes = -(unEcom + unPdv) * (P.custo_unidade || 0) + (porDestino ? cpvInfl + cpvCuritiba : -unBonif * (P.custo_unidade || 0));
      put('prod_bruta', m, prodMes);
      Object.entries({ un_prod: unEcom + unPdv + unBonif, un_curitiba: unCuritiba, un_infl_cx: unInfl }).forEach(([k, x]) => put(k, m, x));
      const iM = M.indexOf(m), alvo = M[Math.min(M.length - 1, iM + antec)];
      const auto = {
        pdv: -(cx * (P.custo_pdv_caixa || 0)) - recPdv * (P.custo_pdv_pct || 0),
        producao: pagProd ? pagProd[m] || 0 : antec && prodBase && prodBase[alvo] !== undefined ? prodBase[alvo] : prodMes,
        embalagens: emb ? emb.pag[m] || 0 : 0,
        frete: -fat * (P.frete_pct || 0),
        // Cadência (fulfillment): parte fixa + preço por pedido enviado (pedidos = vendas do site depois do cupom ÷ ticket médio)
        cadencia: -(Number(P.cadencia_fixo_mes || 0) + Math.max(0, recEcom + cupom) / (Number(P.ticket_ecom) || 235) * Number(P.cadencia_pedido || 0)),
        // com a linha própria de envio a influenciadores, o frete das bonificações fica só com Barueri → Curitiba
        frete_bonif: d.saidas.some((s) => s.calc === 'envio_infl') ? freteCuritiba : envioInfl + freteCuritiba,
        envio_infl: envioInfl,
        // representantes: comissão sobre as vendas de lojas e redes que passam por eles
        comissao_rep: porCanalPdv ? r.comissao_rep[m] : 0,
        // trade marketing: kit de material para cada PDV novo + verba mensal por PDV ativo (degustação, reposição de material)
        trade: -(Math.max(0, nPdv - (nPdvAnt ?? nPdv)) * (P.trade_pdv_novo || 0) + nPdv * (P.trade_pdv_ativo || 0)),
      };
      let saidas = 0, saidasComp = 0;
      for (const s of d.saidas) {
        const tipo = s.calc === true ? 'pdv' : s.calc;
        const realS = ehReal(d, m) && s.valores && s.valores[m] !== undefined;
        let x = tipo && !realS ? auto[tipo] || 0 : v(s.valores, m);
        // Meta Ads: até R$ 5 mil do mês vão no cartão da InfinitPay e são pagos no dia 10 do mês seguinte;
        // o resto do investimento sai no próprio mês. A meta de investimento (que puxa as vendas) não muda.
        let adsDet = null;
        if (s.id === 'anuncios' && !realS && usaFornecedores(d)) {
          const cart = P.ads_cartao !== undefined ? Number(P.ads_cartao) : 5000, iA = M.indexOf(m), mP = iA > 0 ? M[iA - 1] : null;
          const gasto = -v(s.valores, m), noCartao = Math.min(cart, gasto);
          const cartaoAnt = !mP ? 0 : ehReal(d, mP) ? cart : Math.min(cart, -v(s.valores, mP));
          x = -(gasto - noCartao) - cartaoAnt;
          adsDet = [['Investimento planejado no mês', -gasto, 'brl'], ['− parte no cartão InfinitPay (paga no dia 10 do mês seguinte)', noCartao, 'brl'],
            [`Fatura do cartão de ${mP ? rotMes(mP) : '—'} paga no dia 10`, -cartaoAnt, 'brl']];
        }
        put('s:' + s.id, m, x); saidas += x;
        const k = 's:' + s.id;
        // competência: Meta Ads pelo investimento do mês (não pela fatura do cartão); saídas com valor por competência
        // digitado (ex.: adicional de IA da Polaris de dez, pago em jan) usam esse valor; as demais, o mesmo do caixa
        const compDig = !realS && s.comp && s.comp[m] !== undefined ? Number(s.comp[m]) : null;
        const xc = adsDet ? adsDet[0][1] : compDig !== null ? compDig : x;
        put('c:' + s.id, m, xc); saidasComp += xc;
        if (adsDet) D('c:' + s.id, m, 'Competência: o investimento do mês no Meta, mesmo que parte seja paga pelo cartão no mês seguinte.', [['Investimento planejado no mês', xc, 'brl'], ['Saída de caixa do mês (para comparar)', x, 'brl']]);
        else if (compDig !== null) D('c:' + s.id, m, (d.notas && d.notas['c:' + s.id]) || 'Competência: o valor que se refere a este mês, mesmo que seja pago em outro.', [['Valor do mês (competência)', xc, 'brl'], ['Saída de caixa do mês (para comparar)', x, 'brl']]);
        if (realS) D(k, m, 'Realizado: contas a pagar do Bling pagas no mês (data de pagamento; em aberto, pelo vencimento), somadas pela categoria.', [], { contas: s.id });
        else if (adsDet) D(k, m, 'Saída de caixa do Meta Ads: o que passa de R$ 5 mil sai no mês; os R$ 5 mil do cartão InfinitPay saem no dia 10 do mês seguinte.', adsDet);
        else if (!tipo) D(k, m, 'Valor digitado na projeção para o mês.' + (d.notas && d.notas[k] ? ' ' + d.notas[k] : ''), [['Valor digitado (saída de caixa do mês)', x, 'brl']]);
        else if (tipo === 'producao' && pagProd) D(k, m, 'Soma das parcelas que vencem no mês, de cada fornecedor e de cada produção (a produção é feita ' + antec + ' mês antes da venda).', (pagProd.__det[m] || []));
        else if (tipo === 'producao') D(k, m, antec ? 'Custo de produção do que vai ser vendido e bonificado no mês seguinte.' : 'Custo de produção do que é vendido e bonificado no mês.', [['Custo de produção (unidades × custo por unidade)', x, 'brl']]);
        else if (tipo === 'embalagens') D(k, m, emb ? 'Parcelas das recompras de embalagem que vencem no mês (aba Estoque).' : 'Sem dados de estoque: embalagem dentro da produção.', emb ? (emb.pagDet[m] || []) : []);
        else if (tipo === 'frete') D(k, m, '− faturamento × frete de envio ao cliente (%).', [['Faturamento', fat, 'brl'], ['× frete (%)', P.frete_pct || 0, 'pct']]);
        else if (tipo === 'cadencia') {
          const ped = Math.max(0, recEcom + cupom) / (Number(P.ticket_ecom) || 235);
          D(k, m, '− (parte fixa + pedidos enviados × preço por pedido). Base: fechamento de outubro da Cadência (R$ 1.642,92 com 147 pedidos).', [
            ['Parte fixa (endereço fiscal, pallets extras, seguro)', -Number(P.cadencia_fixo_mes || 0), 'brl'],
            ['Vendas do site depois do cupom', Math.max(0, recEcom + cupom), 'brl'], ['÷ ticket médio', Number(P.ticket_ecom) || 235, 'dec2'], ['= pedidos enviados', ped, 'dec'],
            ['× preço por pedido', Number(P.cadencia_pedido || 0), 'dec2'], ['= parte variável', -ped * Number(P.cadencia_pedido || 0), 'brl']]);
        }
        else if (tipo === 'frete_bonif') D(k, m, '− unidades de eventos, amostras e parcerias × frete por unidade.', [['Unidades para Curitiba', unCuritiba, 'un'], ['× frete por unidade', P.frete_curitiba_un || 0, 'dec2']]);
        else if (tipo === 'envio_infl') D(k, m, '− envios a influenciadores (caixas de 12) × frete por envio.', [['Unidades para influenciadores', unInfl, 'un'], ['÷ 12 = envios', unInfl / 12, 'dec'], ['× frete por envio', P.frete_envio_infl || 0, 'dec2']]);
        else if (tipo === 'comissao_rep') D(k, m, '− (receita de lojas + redes) × % vendido por representantes × comissão.', [['Lojas + redes', recLojas + recRedes, 'brl'], ['× vendido por representantes', Math.min(1, v(E.rep_pct, m)), 'pct'], ['× comissão', P.comissao_rep || 0, 'pct']]);
        else if (tipo === 'trade') D(k, m, '− PDVs novos × kit + PDVs ativos × verba mensal.', [['PDVs novos no mês', Math.max(0, nPdv - (nPdvAnt ?? nPdv)), 'dec'], ['× kit por PDV novo', P.trade_pdv_novo || 0, 'dec2'], ['PDVs ativos', nPdv, 'dec'], ['× verba por PDV ativo', P.trade_pdv_ativo || 0, 'dec2']]);
        else D(k, m, INFO_CALC[tipo] || '', [['Valor calculado', x, 'brl']]);
        // mesma conta na competência quando o valor é igual ao do caixa
        if (!adsDet && compDig === null && det[k] && det[k][m]) (det['c:' + s.id] = det['c:' + s.id] || {})[m] = det[k][m];
      }
      // investimento total em marketing (memória: o dinheiro já está nas saídas e, o produto, na produção)
      if (porDestino) {
        const s = (id) => -((r['s:' + id] || {})[m] || 0);
        // TikTok: parte dos envios a influenciadores que vai para creators do TikTok (canal irmão do Instagram, a partir de ago/27)
        const unTik = Math.min(unInfl, Math.max(0, v(E.un_infl_tiktok, m))), shTik = unInfl > 0 ? unTik / unInfl : 0;
        const mk = { mkt_audiovisual: s('conteudo'), mkt_designer: s('designer'), mkt_ads: ehReal(d, m) ? s('anuncios') : -(anunc ? v(anunc.valores, m) : 0),
          mkt_infl: -(cpvInfl + envioInfl) * (1 - shTik), mkt_tiktok: -(cpvInfl + envioInfl) * shTik, mkt_amostras: -cpvCuritiba + (d.saidas.some((o) => o.id === 'frete_bonif') ? s('frete_bonif') : -freteCuritiba), mkt_eventos: s('eventos'), mkt_trade: s('trade'), mkt_inbazz: s('inbazz') };
        mk.mkt_total = Object.values(mk).reduce((a, x) => a + x, 0);
        mk.mkt_pct = fat > 0.5 ? mk.mkt_total / fat : null;
        Object.entries(mk).forEach(([k, x]) => put(k, m, x));
        // memória de cálculo de cada item da verba (aba Marketing)
        const copia = (k, id, txt) => { const o = (det['s:' + id] || {})[m]; D(k, m, o ? txt + ' ' + o.f : txt, o ? o.p.map(([a, b, c]) => [a, !c || c === 'brl' ? -b : b, c]) : [[txt, mk[k], 'brl']], o && o.contas ? { contas: o.contas } : null); };
        copia('mkt_audiovisual', 'conteudo', 'Mesma saída da linha Conteúdo e audiovisual da Projeção.');
        copia('mkt_designer', 'designer', 'Mesma saída da linha Designer (Gabriel Gaos) da Projeção.');
        copia('mkt_eventos', 'eventos', 'Mesma saída da linha Eventos e PR (staff, taxas e estrutura) da Projeção.');
        copia('mkt_trade', 'trade', 'Mesma saída da linha Trade marketing da Projeção.');
        copia('mkt_inbazz', 'inbazz', 'Mesma saída da linha Inbazz da Projeção (plataforma de marketing de influência).');
        if (ehReal(d, m)) copia('mkt_ads', 'anuncios', 'Gasto no Meta do mês.');
        else D('mkt_ads', m, 'Verba de ads digitada na projeção (o investimento do mês, não a saída de caixa do cartão).', [['Verba de ads (Meta)', mk.mkt_ads, 'brl'], ['× ROAS do mês', v(E.roas, m), 'x'], ['= vendas esperadas na Shopify', mk.mkt_ads * v(E.roas, m), 'brl']]);
        D('mkt_infl', m, 'Produto: unidades para influenciadores × CPV da caixa de e-commerce. Frete: envios (1 caixa de 12 por creator) × frete por envio. Unidades = meta de vendas com cupom ÷ venda por unidade enviada.', [
          ['Meta de vendas com cupom', metaCupom, 'brl'], ['÷ venda com cupom por unidade enviada', v(E.infl_retorno, m) || P.infl_venda_por_un || 0, 'dec2'],
          ['= unidades para influenciadores', unInfl, 'un'], ['× CPV da caixa de e-commerce', P.cpv_ecom || P.custo_unidade || 0, 'dec2'], ['= produto', -cpvInfl, 'brl'],
          ['Envios (unidades ÷ 12)', unInfl / 12, 'dec'], ['× frete por envio', P.frete_envio_infl || 0, 'dec2'], ['= frete', -envioInfl, 'brl'], ['− parte dos creators do TikTok', -(cpvInfl + envioInfl) * shTik, 'brl'], ['= Instagram', mk.mkt_infl, 'brl']]);
        D('mkt_tiktok', m, 'Envios a creators do TikTok (canal irmão do Instagram, aberto em ago/27): produto pelo CPV da caixa de e-commerce + frete por envio. É um canal de margem apertada e muito envio.', [
          ['Unidades para creators do TikTok', unTik, 'un'], ['× CPV da caixa de e-commerce', P.cpv_ecom || P.custo_unidade || 0, 'dec2'], ['= produto', unTik * (P.cpv_ecom || P.custo_unidade || 0), 'brl'],
          ['Envios (unidades ÷ 12)', unTik / 12, 'dec'], ['× frete por envio', P.frete_envio_infl || 0, 'dec2'], ['= frete', (unTik / 12) * (P.frete_envio_infl || 0), 'brl']]);
        D('mkt_amostras', m, 'Produto: unidades de eventos, amostras e parcerias × CPV do PDV. Frete: linha Frete Cadência → Curitiba da Projeção.', [
          ['Unidades de eventos, amostras e parcerias', unCuritiba, 'un'], ['× CPV do PDV', P.cpv_pdv || P.custo_unidade || 0, 'dec2'], ['= produto', -cpvCuritiba, 'brl'],
          ['+ frete Cadência → Curitiba', mk.mkt_amostras + cpvCuritiba, 'brl']]);
        D('mkt_total', m, 'Soma dos itens da verba de marketing do mês.', [['Audiovisual (Polaris)', mk.mkt_audiovisual, 'brl'], ['Designer', mk.mkt_designer, 'brl'], ['Verba de ads (Meta)', mk.mkt_ads, 'brl'],
          ['Influenciadores · Instagram', mk.mkt_infl, 'brl'], ['Influenciadores · TikTok', mk.mkt_tiktok, 'brl'], ['Produtos de amostra', mk.mkt_amostras, 'brl'], ['Eventos e PR', mk.mkt_eventos, 'brl'], ['Trade marketing', mk.mkt_trade, 'brl'], ['Inbazz (plataforma de influência)', mk.mkt_inbazz, 'brl']]);
        D('mkt_pct', m, 'Verba total de marketing ÷ faturamento do mês.', [['Verba total de marketing', mk.mkt_total, 'brl'], ['÷ faturamento', fat, 'brl']]);
      }
      // caixa: com prazos, troca o faturamento do mês pelo que de fato entra no mês
      let recebido = fat;
      if (usaPrazo) {
        const f7 = fracProx(P.prazo_ecom_dias), p30 = Math.min(1, Math.max(0, v(E.pdv_30d_pct, m)));
        // lojas: parte a 7 dias e parte a 30; distribuidor: 30 dias; grandes redes e pedidos grandes (10+ masters):
        // parte em 30, parte em 60 e parte em 90 dias (redes_60_pct e redes_90_pct; sem elas, metade em 30 e metade em 60)
        const baseLojas = porCanalPdv ? recLojas : recPdv;
        const cl = (x) => Math.min(1, Math.max(0, x));
        const r60 = E.redes_60_pct ? cl(v(E.redes_60_pct, m)) : 0.5, r90 = E.redes_90_pct ? cl(Math.min(1 - r60, v(E.redes_90_pct, m))) : 0, r30 = 1 - r60 - r90;
        const pdv7 = baseLojas * (1 - p30), pdv30 = baseLojas * p30 + (porCanalPdv ? recDist + recRedes * r30 : 0), pdv60 = porCanalPdv ? recRedes * r60 : 0, pdv90 = porCanalPdv ? recRedes * r90 : 0;
        const fp = fracProx(P.prazo_pdv_dias ?? P.prazo_ecom_dias);
        recebido = recEcom * (1 - f7) + ecomAnt * f7 + pdv7 * (1 - fp) + pdv7Ant * fp + pdv30Ant + pdv60Ant2 + pdv90Ant3;
        aReceber = recEcom * f7 + pdv7 * fp + pdv30 + pdv60 + pdv60Ant + pdv90 + pdv90Ant + pdv90Ant2;
        D('recebido', m, 'O que entra no caixa no mês, pelos prazos de cada canal.', [
          [`E-commerce do mês (${nf0.format((1 - f7) * 100)}% entra no mês; prazo de ${P.prazo_ecom_dias} dias)`, recEcom * (1 - f7), 'brl'],
          [`E-commerce do mês anterior (${nf0.format(f7 * 100)}% que ficou para este mês)`, ecomAnt * f7, 'brl'],
          [`PDV a 7 dias do mês (${nf0.format((1 - p30) * 100)}% das lojas)`, pdv7 * (1 - fp), 'brl'],
          ['PDV a 7 dias do mês anterior (o que ficou para este mês)', pdv7Ant * fp, 'brl'],
          ['PDV a 30 dias vendido no mês anterior (lojas a prazo, distribuidor e redes a 30 dias)', pdv30Ant, 'brl'],
          ['Grandes redes a 60 dias, vendidas 2 meses antes', pdv60Ant2, 'brl'], ['Grandes redes a 90 dias, vendidas 3 meses antes', pdv90Ant3, 'brl']]);
        D('a_receber', m, 'Vendas já feitas que ainda vão entrar no caixa nos próximos meses.', [
          ['E-commerce do mês ainda no prazo', recEcom * f7, 'brl'], ['PDV a 7 dias ainda no prazo', pdv7 * fp, 'brl'],
          ['PDV a 30 dias do mês', pdv30, 'brl'], ['Redes a 60 dias do mês', pdv60, 'brl'], ['Redes a 60 dias do mês anterior', pdv60Ant, 'brl'],
          ['Redes a 90 dias do mês', pdv90, 'brl'], ['Redes a 90 dias dos 2 meses anteriores', pdv90Ant + pdv90Ant2, 'brl']]);
        ecomAnt = recEcom; pdv7Ant = pdv7; pdv30Ant = pdv30; pdv60Ant2 = pdv60Ant; pdv60Ant = pdv60; pdv90Ant3 = pdv90Ant2; pdv90Ant2 = pdv90Ant; pdv90Ant = pdv90;
        put('recebido', m, recebido); put('a_receber', m, aReceber);
      }
      // aportes combinados com os sócios fora do investidor (param aportes_socios: [{ mes, valor, quem }])
      const apSoc = m > hojeSP().slice(0, 7) ? (P.aportes_socios || []).filter((a) => a.mes === m) : [];
      const apSocV = apSoc.reduce((s, a) => s + (Number(a.valor) || 0), 0);
      if (APR && m >= APR.desde && E.aportes) {
        const cpvPago = -(((r['s:producao'] || {})[m] || 0) + ((r['s:embalagens'] || {})[m] || 0));
        const ap = Math.max(0, Math.min(aporteResta, cpvPago)); aporteResta -= ap;
        E.aportes[m] = Math.round((ap + apSocV) * 100) / 100;
        D('e:aportes', m, 'O investidor paga as produções do mês (fábrica, insumos e embalagens que vencem no mês) até completar ' + BV.brl0(Number(APR.valor)) + (apSoc.length ? ', mais os aportes combinados com os sócios.' : '.'),
          [['Produção e embalagens pagas no mês', cpvPago, 'brl'], ['Aporte que ainda faltava no começo do mês', aporteResta + ap, 'brl'], ['= aporte do investidor no mês', ap, 'brl'], ['Resta do aporte depois do mês', aporteResta, 'brl'],
            ...apSoc.map((a) => ['+ aporte de ' + (a.quem || 'sócio'), Number(a.valor) || 0, 'brl']), ['= total de aportes do mês', E.aportes[m], 'brl']]);
      } else if (apSoc.length && E.aportes) {
        E.aportes[m] = Math.round(apSocV * 100) / 100;
        D('e:aportes', m, 'Aportes combinados com os sócios para o mês.', apSoc.map((a) => ['Aporte de ' + (a.quem || 'sócio'), Number(a.valor) || 0, 'brl']));
      }
      put('cx_aportes', m, v(E.aportes, m));
      D('cx_aportes', m, 'Dinheiro que o investidor e os sócios colocam no mês. Não é receita: fica fora do resultado e entra só na variação do caixa.',
        ((det['e:aportes'] || {})[m] || {}).p || [['Aportes do mês', v(E.aportes, m), 'brl']]);
      // DRE de caixa: receita = o que entrou das vendas no mês, já sem os cupons e sem a taxa da Vindi (retida no repasse)
      put('cx_receita', m, recebido + cupom + gateway);
      D('cx_receita', m, 'Visão de caixa: o dinheiro das vendas que entra no mês (e-commerce em 7 dias, PDV a 7, 30 e 60 dias), já sem os cupons e sem a taxa da Vindi, que fica retida no repasse.', [
        ...(((det.recebido || {})[m] || {}).p || [['Vendas do mês (preço cheio)', recebido, 'brl']]), ['= recebido das vendas (preço cheio)', recebido, 'brl'], ['− cupons de desconto', cupom, 'brl'], ['− taxas da Vindi retidas', gateway, 'brl']]);
      const resultado = bruta - fat + recebido + v(E.aportes, m) + saidas;
      // DAS: alíquota digitada (planilha antiga) ou efetiva do Simples pela receita dos últimos 12 meses
      // receita bruta do Simples (LC 123, art. 3º, § 1º): vendas sem os descontos incondicionais (cupons e campanhas no pedido)
      const baseDas = Math.max(0, fat + cupom);
      let aliq = v(E.aliquota_das, m);
      if (P.das_auto) {
        const inicio = P.inicio_atividade || M[0], n = Math.min(12, mesesEntre(inicio, m));
        const ant = Array.from({ length: n }, (_, i) => mesAnt(m, i + 1)).map((x) => fatHist[x] || 0);
        const rbt12 = n === 0 ? baseDas * 12 : n < 12 ? (ant.reduce((s, x) => s + x, 0) / n) * 12 : ant.reduce((s, x) => s + x, 0);
        aliq = aliqEfetiva(rbt12);
        put('aliq_auto', m, aliq);
      }
      let das = ou(m, 'das', -aliq * (P.das_auto ? baseDas : bruta));
      // Simples híbrido (entrada simples_hibrido = 1 no mês): CBS e IBS por fora do DAS. O DAS perde a parte de PIS e Cofins e a Bëlvor paga a CBS
      // das vendas a consumidor e lojas (preço final mantido), menos o crédito das compras de produção. Às redes e ao distribuidor a CBS vai
      // destacada na nota e paga pelo cliente, que toma o crédito: não muda o resultado.
      const hib = !ehReal(d, m) && v(E.simples_hibrido, m) >= 0.5;
      let hibMemo = null;
      if (hib) {
        const T = { cbs: 0.105, das_cbs: 0.14, cred_share: 0.9, ...(P.trib || {}) }, kc = T.cbs / (1 + T.cbs);
        const lojasM = r.rec_lojas && r.rec_lojas[m] !== undefined ? r.rec_lojas[m] : recPdv, baseCbs = Math.max(0, recEcom + cupom + lojasM);
        const compras = -(((r['s:producao'] || {})[m]) || 0), deb = kc * baseCbs, cred = kc * T.cred_share * compras, dasRed = das * (1 - T.das_cbs), cbsF = -(deb - cred);
        hibMemo = [['DAS pela alíquota efetiva', das, 'brl'], ['× (1 − parte de PIS e Cofins do DAS)', 1 - T.das_cbs, 'pct'], ['= DAS do híbrido', dasRed, 'brl'],
          ['Vendas a consumidor e lojas (preço final mantido)', baseCbs, 'brl'], ['× CBS + IBS embutidos (10,5% ÷ 1,105)', kc, 'pct'], ['= CBS das vendas', -deb, 'brl'],
          ['Compras de produção do mês', compras, 'brl'], ['× parte com crédito cheio', T.cred_share, 'pct'], ['+ crédito de CBS', cred, 'brl'], ['= CBS por fora', cbsF, 'brl'], ['= DAS + CBS por fora', dasRed + cbsF, 'brl']];
        put('cbs_fora', m, cbsF); D('cbs_fora', m, 'Simples híbrido: CBS das vendas a consumidor e lojas menos o crédito das compras de produção. Às redes, a CBS vai na nota e o cliente paga.', hibMemo.slice(3, 10));
        das = dasRed + cbsF;
      }
      const liquido = resultado + das;
      // resultado por competência: troca a compra de produção (antecipada ou real do mês) pelo CPV do que foi vendido e
      // bonificado no mês, e o recebido pelo faturado; sem aportes. Mostra se a operação dá lucro, sem o efeito do caixa.
      // fora do lucro: compras de produção e embalagem (trocadas pelo CPV) e devolução de empréstimo (não é custo)
      const prodCaixa = ((r['s:producao'] || {})[m] || 0) + ((r['s:embalagens'] || {})[m] || 0) + ((r['s:emprestimo'] || {})[m] || 0);
      // na projeção nova o CPV leva a perda de produção sobre insumos e embalagens (a industrialização é por unidade produzida)
      const fabUnP = (fornDe(P).partes.find((p) => p[0] === 'fabrica') || [0, 0, 0])[2];
      const fatorPerda = usaFornecedores(d) ? 1 + perdaDe(P) * Math.max(0, 1 - fabUnP / (Number(P.custo_unidade) || 1)) : 1;
      const cpvComp = prodMes * fatorPerda;
      put('cpv_comp', m, -cpvComp); put('cpv_un', m, unEcom + unPdv + unBonif);
      // mês realizado: o lucro por competência é o resultado da DRE do Financeiro (lançamentos do Bling pela competência)
      const finM = ehReal(d, m) && FIN ? FIN[m] : null;
      const resComp = finM ? finRes(finM) : bruta + (saidasComp - prodCaixa + cpvComp) + das;
      put('res_comp', m, resComp); put('res_comp_pct', m, fat > 0.5 ? resComp / fat : null);
      put('efeito_caixa', m, liquido - v(E.aportes, m) - resComp);
      // reserva de emergência pela premissa: % do lucro por competência, a partir de "desde", só em mês com lucro
      if (P.reserva_pct !== undefined && !ehReal(d, m)) {
        E.reserva = E.reserva || {};
        const desde = P.reserva_desde || '2027-04';
        E.reserva[m] = m >= desde ? -Math.round(Math.max(0, resComp) * Number(P.reserva_pct || 0) * 100) / 100 : 0;
        D('e:reserva', m, m < desde ? 'Sem reserva antes de ' + rotMes(desde) + ': a operação ainda não dá lucro e é sustentada por aporte.'
          : resComp > 0 ? 'Lucro por competência do mês × % de reserva.' : 'Mês sem lucro por competência: nada vai para a reserva.',
          [['Lucro por competência', resComp, 'brl'], ['× reserva (% do lucro)', Number(P.reserva_pct || 0), 'pct'], ['= reserva', E.reserva[m], 'brl']]);
      }
      // DRE da projeção: CPV dividido entre produto vendido e produto bonificado (marketing)
      {
        const unV = unEcom + unPdv, unT = unV + unBonif, cpvV = unT > 0 ? cpvComp * (porDestino ? (cpvComp - (cpvInfl + cpvCuritiba) * fatorPerda) / cpvComp : unV / unT) : 0;
        put('dre_cpv_venda', m, cpvV); put('dre_cpv_bonif', m, cpvComp - cpvV); put('dre_base_das', m, baseDas);
        // bonificações por canal (DRE): produto ao custo + frete de cada canal; na visão de caixa, só os fretes pagos
        {
          const g = (k) => ((r[k] || {})[m]) || 0, cpvE = Number(P.cpv_ecom || P.custo_unidade || 0);
          const unTk = Math.min(unInfl, Math.max(0, v(E.un_infl_tiktok, m))), shTk = unInfl > 0 ? unTk / unInfl : 0;
          const bon = cpvComp - cpvV, pI = porDestino && Math.abs(cpvInfl + cpvCuritiba) > 0.005 ? cpvInfl / (cpvInfl + cpvCuritiba) : 0;
          for (const [suf, pre, prod] of [['', 'c:', 1], ['_cx', 's:', 0]]) {
            const env = g(pre + 'envio_infl'), fc = g(pre + 'frete_bonif'), bI = prod ? bon * pI : 0, bA = prod ? bon - bI : 0;
            const vis = prod ? 'Competência.' : 'Visão de caixa: só o frete pago no mês; o produto já saiu nas compras de produção.';
            put('dre_bonif_insta' + suf, m, (bI + env) * (1 - shTk)); put('dre_bonif_tiktok' + suf, m, (bI + env) * shTk); put('dre_bonif_amostras' + suf, m, bA + fc);
            D('dre_bonif_insta' + suf, m, 'Envios a creators do Instagram: produto ao custo (com a perda de produção) + frete dos envios, na parte que não é do TikTok. ' + vis, [
              ['Unidades a influenciadores', unInfl, 'un'], ['× parte do Instagram', 1 - shTk, 'pct'], ...(prod ? [['Produto dos influenciadores (ao custo)', bI, 'brl']] : []), ['Frete dos envios a influenciadores', env, 'brl'], ['= Instagram', (bI + env) * (1 - shTk), 'brl']]);
            D('dre_bonif_tiktok' + suf, m, 'Envios a creators do TikTok (canal irmão do Instagram, aberto em ago/27): produto ao custo + frete. ' + vis, [
              ['Unidades para creators do TikTok', unTk, 'un'], ['÷ unidades a influenciadores', unInfl, 'un'], ['= parte do TikTok', shTk, 'pct'], ...(prod ? [['Produto dos influenciadores (ao custo)', bI, 'brl']] : []), ['Frete dos envios a influenciadores', env, 'brl'], ['= TikTok', (bI + env) * shTk, 'brl']]);
            D('dre_bonif_amostras' + suf, m, 'Eventos, amostras e parcerias: produto em display ao custo (com a perda) + frete Cadência → Curitiba. ' + vis, [
              ['Unidades de eventos, amostras e parcerias', unCuritiba, 'un'], ...(prod ? [['Produto (ao custo)', bA, 'brl']] : []), ['Frete Cadência → Curitiba', fc, 'brl'], ['= amostras e eventos', bA + fc, 'brl']]);
          }
        }
        // memória de cálculo: quantas unidades, a que custo, e a perda de produção
        const cu = Number(P.custo_unidade || 0), ehR = ehReal(d, m) && R[m];
        const perdaP = fatorPerda > 1 ? [[`× perda de produção (${nf0.format(perdaDe(P) * 100)}% sobre insumos e embalagens, que são ${nf0.format((1 - fabUnP / (cu || 1)) * 100)}% do custo)`, fatorPerda, 'x']] : [];
        const origemV = ehR && R[m].un_ecom !== undefined ? ' Mês realizado: unidades dos pedidos do Bling.' : ' Unidades da projeção (e-commerce pela verba de anúncios × ROAS + venda orgânica; PDV pela meta de receita ÷ preço de cada cliente).';
        if (porDestino) {
          D('dre_cpv_venda', m, 'Unidades vendidas no mês × custo de produção por unidade (fábrica, insumos e embalagem), com a perda de produção. O produto bonificado fica nas bonificações.' + origemV, [
            ['Unidades vendidas no e-commerce', unEcom, 'un'], ['+ unidades vendidas no PDV', unPdv, 'un'], ['= unidades vendidas', unV, 'un'],
            ['× custo de produção por unidade (R$)', cu, 'dec2'], ['= custo sem a perda', -unV * cu, 'brl'], ...perdaP]);
          const cpvE = Number(P.cpv_ecom || P.custo_unidade || 0), cpvP = Number(P.cpv_pdv || P.custo_unidade || 0);
          const infl = ehR && R[m].un_infl !== undefined ? [['Unidades enviadas a influenciadores (realizado, Bling)', unInfl, 'un']]
            : manual ? [['Unidades para influenciadores (digitadas no plano do mês)', unInfl, 'un']]
              : [['Meta de vendas com cupom de influência', metaCupom, 'brl'], ['÷ venda com cupom esperada por unidade enviada (R$)', retorno || 0, 'dec2'], ['= unidades para influenciadores', unInfl, 'un']];
          D('dre_cpv_bonif', m, 'Quantos produtos vão ser bonificados e quanto custam. Influenciadores recebem caixa de e-commerce (12 unidades por creator) e são contados pelo CPV da caixa; eventos, amostras e parcerias vão em display, pelo CPV do PDV. O frete desses envios está nas linhas de frete das bonificações, logo abaixo.', [
            ...infl, ['= envios (caixas de 12, 1 por creator)', unInfl / 12, 'dec'], ['× CPV da caixa de e-commerce (R$/un)', cpvE, 'dec2'], ['= produto para influenciadores', cpvInfl, 'brl'],
            ['Unidades para eventos', v(E.bonif_eventos, m), 'un'], ['+ amostras', v(E.bonif_amostras, m), 'un'], ['+ parcerias e outras', v(E.bonif_outros, m), 'un'], ['+ produtos para sessões audiovisuais', v(E.bonif_audiovisual, m), 'un'],
            ['= unidades de eventos, amostras e parcerias', unCuritiba, 'un'], ['× CPV do PDV (R$/un)', cpvP, 'dec2'], ['= produto de eventos e amostras', cpvCuritiba, 'brl'],
            ['Total de unidades bonificadas', unInfl + unCuritiba, 'un'], ['Custo sem a perda', cpvInfl + cpvCuritiba, 'brl'], ...perdaP]);
        } else {
          D('dre_cpv_venda', m, 'Parte do CPV do mês que é de unidades vendidas.', [['Unidades vendidas', unV, 'un'], ['Unidades bonificadas', unBonif, 'un'], ['CPV do mês', cpvComp, 'brl'], ['× unidades vendidas ÷ total', unT > 0 ? unV / unT : 0, 'pct']]);
          D('dre_cpv_bonif', m, 'Parte do CPV do mês que é de unidades bonificadas.', [['Unidades bonificadas', unBonif, 'un'], ['Unidades vendidas', unV, 'un'], ['CPV do mês', cpvComp, 'brl'], ['× unidades bonificadas ÷ total', unT > 0 ? unBonif / unT : 0, 'pct']]);
        }
        D('cpv_comp', m, 'CPV do mês: unidades vendidas e bonificadas × custo de cada formato, com a perda de produção.', [
          ['Unidades vendidas', unV, 'un'], ['CPV dos vendidos', -cpvV, 'brl'], ['Unidades bonificadas', unBonif, 'un'], ['CPV dos bonificados', -(cpvComp - cpvV), 'brl']]);
      }
      if (!interno) {
        const rl = (k) => ehReal(d, m) && R[m] && R[m][k] !== undefined;
        const REALTXT = 'Realizado: número do mês fechado, vindo dos pedidos do Bling.';
        D('un_ecom', m, rl('un_ecom') ? REALTXT + ' Unidades vendidas fora do PDV (Shopify e vendas orgânicas).'
          : 'Receita bruta e-commerce (vendas do site + todos os descontos, a preço cheio) ÷ preço cheio.',
          rl('un_ecom') ? [['Unidades', unEcom, 'un']] : [['Anúncios do mês', -(anunc ? v(anunc.valores, m) : 0), 'brl'], ['× ROAS', v(E.roas, m), 'x'], ['= vendas Shopify', doAnuncio, 'brl'],
            ...(E.org_receita ? [['+ venda orgânica', v(E.org_receita, m), 'brl']] : [['+ caixas orgânicas × 12', v(E.caixas_org, m) * 12, 'un']]), ['+ cupons e descontos (volta ao preço cheio)', descInfl + descInterno + descCamp, 'brl'], ['÷ preço cheio', P.preco_ecom, 'dec2']]);
        D('un_pdv', m, rl('un_pdv') ? REALTXT + ' Unidades dos pedidos da loja PDV.' : 'Receita de cada tipo de cliente ÷ o preço dele.',
          rl('un_pdv') ? [['Unidades', unPdv, 'un']] : porCanalPdv ? [['Lojas ÷ R$ ' + nf2.format(P.preco_pdv), recLojas / (P.preco_pdv || 1), 'un'], ['Grandes redes ÷ R$ ' + nf2.format(P.preco_redes || P.preco_pdv), recRedes / (P.preco_redes || P.preco_pdv || 1), 'un'], ['Distribuidor ÷ R$ ' + nf2.format(P.preco_dist || P.preco_pdv), recDist / (P.preco_dist || P.preco_pdv || 1), 'un']]
            : [['Caixas master', cx, 'dec'], ['× displays por caixa', P.displays_por_caixa, 'dec'], ['× unidades por display', P.un_por_display, 'dec']]);
        D('un_total', m, 'Unidades do site + unidades PDV.', [['E-commerce', unEcom, 'un'], ['PDV', unPdv, 'un']]);
        if (porCanalPdv) {
          D('rec_lojas', m, 'Meta de receita PDV × (1 − % redes − % distribuidor).', [['Receita PDV do mês', pdvMeta, 'brl'], ['− grandes redes', -recRedes, 'brl'], ['− distribuidor', -recDist, 'brl']]);
          D('rec_redes', m, 'Meta de receita PDV × % grandes redes.', [['Receita PDV do mês', pdvMeta, 'brl'], ['× grandes redes', shRedes, 'pct']]);
          D('rec_dist', m, 'Meta de receita PDV × % distribuidor.', [['Receita PDV do mês', pdvMeta, 'brl'], ['× distribuidor', shDist, 'pct']]);
          D('caixas_m_calc', m, 'Unidades PDV ÷ 48 (4 displays de 12).', [['Unidades PDV pelos preços', unPdvCanais, 'un'], ['÷ 48', 48, 'dec']]);
        }
        D('n_pdv', m, 'Unidades de lojas e redes ÷ 48 × PDVs por caixa master.', [['Caixas master de lojas e redes', porCanalPdv ? (recLojas / (P.preco_pdv || 1) + recRedes / (P.preco_redes || P.preco_pdv || 1)) / 48 : cx, 'dec'], ['× PDVs por caixa', P.pdv_por_caixa, 'dec']]);
        D('preco_medio_pdv', m, 'Receita PDV ÷ unidades PDV.', [['Receita PDV', recPdv, 'brl'], ['÷ unidades PDV', unPdv, 'un']]);
        if (E.org_receita) D('rec_shop', m, 'Receita e-commerce − venda orgânica.', [['Receita e-commerce', recEcom, 'brl'], ['− venda orgânica', -v(E.org_receita, m), 'brl']]);
        D('rec_ecom', m, rl('rec_ecom') ? REALTXT + ' Pedidos do Shopify e de vendas orgânicas, valor cheio: total dos pedidos no Bling + descontos de cupom (que saem na linha do cupom).' : 'Vendas do site (o que os clientes pagam) + todos os descontos = receita a preço cheio de tabela. Os descontos saem logo abaixo, na primeira dedução.',
          rl('rec_ecom') ? [['Receita realizada', recEcom, 'brl']] : [['Vendas do site (anúncios × ROAS + orgânica)', vendaPaga, 'brl'], ['+ cupons de influência', descInfl, 'brl'], ['+ cupons internos', descInterno, 'brl'], ['+ descontos de campanha', descCamp, 'brl'], ['= receita a preço cheio', recEcom, 'brl'], ['÷ preço cheio', P.preco_ecom, 'dec2'], ['= unidades', unEcom, 'un']]);
        if (pelaMeta && !rl('cupom')) D('cupom', m, '− cupons do mês. Influência: meta de vendas com cupom × desconto médio ÷ (1 − desconto); a meta é o valor já com desconto e o desconto é sobre o preço cheio. Internos: valor fixo por mês. Campanhas: % do mês sobre a parte das vendas que compra com desconto.',
          [['Meta de vendas com cupom (creators e cupons pessoais)', metaCupom, 'brl'], ['Desconto médio dos cupons de influência', dI, 'pct'], ['= desconto de influência', -descInfl, 'brl'], ['Cupons internos', -descInterno, 'brl'], ['Descontos de campanha', -descCamp, 'brl']]);
        else D('cupom', m, rl('cupom') ? REALTXT + ' Soma dos descontos dos pedidos com cupom no mês (creators, cupons pessoais, internos e de campanha), cada um pelo % do cupom cadastrado. A receita e-commerce do mês está com esses descontos somados de volta.' :'− receita e-commerce × vendas com cupom × custo do cupom.', rl('cupom') ? [['Cupom realizado', cupom, 'brl']] : [['Receita e-commerce', recEcom, 'brl'], ['× vendas com cupom', P.cupom_alcance || 0, 'pct'], ['× custo do cupom', P.cupom_pct || 0, 'pct']]);
        if (pelaMeta && !rl('comissao')) D('comissao', m, '− meta de vendas com cupom × comissão dos creators na Inbazz.', [['Meta de vendas com cupom (Inbazz)', metaCupom, 'brl'], ['× comissão', P.comissao_infl || 0, 'pct']]);
        else D('comissao', m, rl('comissao') ? REALTXT + ' Comissões de influenciadores pagas no mês.' : '− (receita e-commerce + cupom) × comissão.', rl('comissao') ? [['Comissão realizada', comissao, 'brl']] : [['Receita e-commerce + cupom', recEcom + cupom, 'brl'], ['× comissão', P.comissao || 0, 'pct']]);
        D('gateway', m, rl('gateway') ? REALTXT + ' Taxas da Vindi no mês.' : '− (receita e-commerce + cupom) × taxa do gateway.', rl('gateway') ? [['Taxas realizadas', gateway, 'brl']] : [['Receita e-commerce + cupom', recEcom + cupom, 'brl'], ['× taxa do gateway', P.gateway || 0, 'pct']]);
        D('rec_pdv', m, rl('rec_pdv') ? REALTXT + ' Pedidos da loja PDV.' : porCanalPdv ? 'Meta de receita PDV do mês (premissa).' : 'Unidades PDV × preço.', porCanalPdv ? [['Lojas', recLojas, 'brl'], ['Grandes redes', recRedes, 'brl'], ['Distribuidor', recDist, 'brl']] : [['Receita PDV', recPdv, 'brl']]);
        D('fat', m, 'Receita e-commerce + receita PDV (pedidos do mês, antes de taxas).', [['E-commerce', recEcom, 'brl'], ['PDV', recPdv, 'brl']]);
        D('rec_liq', m, 'Receita bruta total − cupons e descontos.', [['Receita bruta total', fat, 'brl'], ['(−) cupons e descontos', cupom, 'brl']]);
        D('fat_acum', m, 'Faturamento acumulado até o mês anterior + faturamento do mês.', [['Até o mês anterior', fatAcum, 'brl'], ['+ mês', fat, 'brl']]);
        D('bruta', m, 'Receita líquida − comissão − taxa do gateway.', [['Receita líquida', fat + cupom, 'brl'], ['(−) comissão', comissao, 'brl'], ['(−) taxa do gateway', gateway, 'brl']]);
        D('saidas', m, 'Soma de todas as saídas do mês.', d.saidas.map((s) => [s.nome, (r['s:' + s.id] || {})[m] || 0, 'brl']).filter((x) => Math.abs(x[1]) > 0.004));
        D('resultado', m, usaPrazo ? 'Recebido no mês − cupom, comissão e gateway + aportes + saídas.' : 'Receita bruta + aportes + saídas.',
          usaPrazo ? [['Recebido no mês', recebido, 'brl'], ['Cupom, comissão e gateway', bruta - fat, 'brl'], ['Aportes', v(E.aportes, m), 'brl'], ['Total saídas', saidas, 'brl']]
            : [['Receita bruta', bruta, 'brl'], ['Aportes', v(E.aportes, m), 'brl'], ['Total saídas', saidas, 'brl']]);
        if (P.das_auto) {
          const inicio = P.inicio_atividade || M[0], n = Math.min(12, mesesEntre(inicio, m));
          const ant = Array.from({ length: n }, (_, i) => mesAnt(m, i + 1)).map((x) => fatHist[x] || 0), soma = ant.reduce((s, x) => s + x, 0);
          const rbt12 = n === 0 ? baseDas * 12 : n < 12 ? (soma / n) * 12 : soma;
          D('aliq_auto', m, (n === 0 ? 'Primeiro mês de atividade: RBT12 = receita do próprio mês × 12' : n < 12 ? 'Menos de 12 meses de atividade (empresa aberta em ' + rotMes(inicio) + '): RBT12 = média da receita dos meses anteriores desde a abertura, inclusive os meses sem venda, × 12' : 'RBT12 = receita bruta dos 12 meses anteriores') + ' (Resolução CGSN 140/2018, art. 22). Alíquota efetiva do Simples (Anexo II) = (RBT12 × alíquota nominal − parcela a deduzir) ÷ RBT12. Receita = vendas sem os descontos de cupom.', [
            [n === 0 ? 'Receita do mês' : n < 12 ? `Receita dos ${n} meses desde a abertura` : 'Receita dos 12 meses anteriores', n === 0 ? baseDas : soma, 'brl'],
            ...(n === 0 ? [['× 12 = RBT12', rbt12, 'brl']] : n < 12 ? [[`÷ ${n} × 12 = RBT12`, rbt12, 'brl']] : [['= RBT12', rbt12, 'brl']]), ['Alíquota efetiva', aliq, 'pct']]);
        }
        D('das', m, rl('das') ? REALTXT + ' DAS do mês (lançado no Bling ou estimado pelo painel).' : '− alíquota efetiva × receita do mês (faturamento − cupons e descontos, que são descontos incondicionais e não entram na receita bruta do Simples).', rl('das') ? [['DAS', das, 'brl']] : [...(P.das_auto ? [['Faturamento', fat, 'brl'], ['− cupons e descontos', cupom, 'brl']] : []), [P.das_auto ? '= receita do Simples' : 'Receita bruta', P.das_auto ? baseDas : bruta, 'brl'], ['× alíquota', aliq, 'pct']]);
        if (hibMemo) D('das', m, 'Simples híbrido ligado no mês: DAS sem a parte de PIS e Cofins + CBS e IBS pagos por fora.', hibMemo);
        D('liquido', m, 'Resultado do mês + DAS.', [['Resultado do mês', resultado, 'brl'], ['DAS', das, 'brl']]);
        if (finM) D('res_comp', m, 'Mês realizado: resultado da DRE do Financeiro (competência), linha a linha. É o mesmo número do lucro líquido da DRE da projeção.', FIN_ORDEM.filter((c) => Math.abs(finM[c] || 0) > 0.004).map((c) => [FIN_NOME[c] || c, finM[c], 'brl']));
        else D('res_comp', m, 'Lucro sem efeito de caixa: receita bruta − CPV do que foi vendido e bonificado − demais saídas − DAS. Fora: compras de produção e embalagem (trocadas pelo CPV), devolução de empréstimo e aportes.', [
          ['Receita líquida após comissão e taxas', bruta, 'brl'], ['CPV do mês (unidades vendidas e bonificadas × custo)', prodMes, 'brl'],
          ...(fatorPerda > 1 ? [[`Perda de produção (${nf0.format(perdaDe(P) * 100)}% sobre insumos e embalagens)`, cpvComp - prodMes, 'brl']] : []),
          ['Demais saídas (por competência: Meta Ads pelo investimento do mês)', saidasComp - prodCaixa, 'brl'], ['DAS', das, 'brl']]);
        D('res_comp_pct', m, 'Lucro por competência ÷ faturamento.', [['Lucro por competência', resComp, 'brl'], ['÷ faturamento', fat, 'brl']]);
        D('efeito_caixa', m, 'Resultado de caixa sem aportes − lucro por competência.', [['Resultado líquido de caixa', liquido, 'brl'], ['− aportes', -v(E.aportes, m), 'brl'], ['− lucro por competência', -resComp, 'brl']]);
        D('saldo_ini', m, M.indexOf(m) ? 'Saldo final do mês anterior.' : 'Saldo inicial das premissas (caixa no começo do primeiro mês).', [['Saldo inicial', saldo, 'brl']]);
        D('saldo_fim', m, 'Saldo inicial + resultado líquido + reserva.', [['Saldo inicial', saldo, 'brl'], ['Resultado líquido', liquido, 'brl'], ['Reserva', v(E.reserva, m), 'brl']]);
      }
      fatHist[m] = baseDas; fatAcum += fat;
      put('saldo_ini', m, saldo);
      saldo = saldo + liquido + v(E.reserva, m);
      nPdvAnt = nPdv;
      Object.entries({ un_total: unEcom + unPdv, un_ecom: unEcom, un_pdv: unPdv, displays, n_pdv: nPdv, caixas_m_calc: cx, preco_medio_pdv: unPdv > 0 ? recPdv / unPdv : null,
        rec_ecom: recEcom, rec_shop: E.org_receita ? recEcom - v(E.org_receita, m) : null, cupom, comissao, gateway, rec_pdv: recPdv, fat, fat_acum: fatAcum, rec_liq: fat + cupom, bruta, saidas, resultado, das, liquido, saldo_fim: saldo })
        .forEach(([k, x]) => put(k, m, x));
      unPdvAnt = unPdv;
    }
    // crescimento mês a mês de cada canal
    M.forEach((m, i) => {
      if (!i) return;
      const g = (k) => { const a = r[k][M[i - 1]], b = r[k][m]; return a > 0.5 ? b / a - 1 : null; };
      put('cresc_ecom', m, g('rec_ecom')); put('cresc_pdv', m, g('rec_pdv')); put('cresc_fat', m, g('fat'));
      for (const [k, b, nome] of [['cresc_ecom', 'rec_ecom', 'Receita e-commerce'], ['cresc_pdv', 'rec_pdv', 'Receita PDV'], ['cresc_fat', 'fat', 'Faturamento']])
        D(k, m, nome + ' do mês ÷ do mês anterior − 1.', [[nome + ' de ' + rotMes(M[i - 1]), r[b][M[i - 1]], 'brl'], [nome + ' de ' + rotMes(m), r[b][m], 'brl']]);
    });
    return r;
  }
  const INFO_CALC = {
    pdv: '− N caixas master × custo PDV por caixa − receita PDV × custo PDV (%).',
    producao: '− unidades vendidas × custo de produção por unidade − unidades bonificadas pelo CPV do formato (caixa de e-commerce para influenciadores, PDV para eventos e amostras). Com compra antecipada, o valor do mês é o que vai ser vendido e bonificado no mês seguinte. Nos meses realizados, as compras de produção lançadas no Bling. Na projeção nova, cada parte é paga no prazo do fornecedor: fábrica (R$ 2,20/un) em 30 e 60 dias da produção; recheios e coberturas (R$ 2,10/un) em 28, 30 e 45 dias da compra; caseinato (R$ 0,47/un) em 15 dias; outros insumos à vista. Os insumos são comprados 22 dias antes da produção. A embalagem sai do estoque e entra na linha de recompra de embalagens. Com o estoque de produto (aba Estoque): o mês com produção programada usa o que foi programado, os outros produzem o que falta para cobrir o mês seguinte, e as parcelas de produções anteriores vêm das contas do Bling.',
    frete: '− faturamento × frete de envio ao cliente (%). Nos meses realizados, o frete da Mandaê lançado no Bling.',
    cadencia: '− (parte fixa de R$ 530 + pedidos enviados × R$ 6,80). Pedidos = vendas do site depois do cupom ÷ ticket médio. Base: fechamento de outubro da Cadência, R$ 1.642,92 com 147 pedidos (R$ 999,60 de pacotes, R$ 250 de endereço fiscal, R$ 240 de pallets extras, R$ 38 de seguro e R$ 115 de LalaMove).',
    frete_bonif: '− unidades de eventos, amostras e parcerias × frete Barueri → Curitiba por unidade. Nos meses realizados, as contas de frete Cadência → Curitiba lançadas no Bling.',
    comissao_rep: '− (receita de lojas + redes) × % vendido por representantes × comissão dos representantes.',
    trade: '− PDVs novos no mês × kit de material + PDVs ativos × verba mensal por PDV (reposição e promotora). Sem produto: o da degustação está nas bonificações. Os PDVs saem da meta de receita do PDV, por isso podem ter vírgula.',
    embalagens: '− recompra de embalagens quando o estoque projetado não cobre o prazo de entrega + 1 mês: lote de recompra × custo por unidade da última compra, pago nas parcelas de cada fornecedor (aba Estoque). Nos meses realizados, as embalagens estão dentro da linha de produção.',
    envio_infl: '− número de influenciadores do mês (caixas enviadas, 1 por creator) × frete médio por envio. Varia com o total enviado. Em out e nov esse frete está dentro da linha de frete e logística.',
  };

  /* linhas da tabela, na ordem da planilha */
  const LINHAS = (d) => [
    { sec: 'Saldo inicial', cor: 'var(--bv-proj-neutro)' },
    { k: 'saldo_ini', nome: 'Saldo inicial do mês', f: 'brl', tot: 'nenhum', info: 'Saldo final do mês anterior. No primeiro mês, o saldo inicial das premissas.' },
    { sec: '1. Vendas e receita', cor: 'var(--bv-pdv)' },
    { k: 'un_total', nome: 'Unidades vendidas', f: 'un', info: 'Unidades do site + unidades PDV.' },
    { k: 'un_ecom', nome: 'Un e-commerce', f: 'un', sub: 1, info: d.entradas.org_receita ? '(Anúncios × ROAS + venda orgânica em R$) ÷ preço médio e-commerce.' : 'Anúncios × ROAS ÷ preço e-commerce (vendas que os anúncios trazem) + caixas orgânicas × 12.' },
    { k: 'un_pdv', nome: 'Un PDV', f: 'un', sub: 1, info: 'N caixas master × displays por caixa × unidades por display (4 × 12 = 48 por caixa). Nos meses realizados, as unidades dos pedidos da loja PDV.' },
    { e: 'caixas_m', sub: 1 },
    ...(d.entradas.pdv_receita ? [
      { e: 'pdv_receita', sub: 1 },
      { e: 'redes_pct', sub: 1, tot: 'nenhum' },
      { e: 'dist_pct', sub: 1, tot: 'nenhum' },
      { k: 'rec_lojas', nome: 'PDV · lojas (R$)', f: 'brl', sub: 1, info: 'Meta de receita PDV − grandes redes − distribuidor. Vendidas a R$ 9,90 por unidade (faixa de 1 a 3 masters).' },
      { k: 'rec_redes', nome: 'PDV · grandes redes (R$)', f: 'brl', sub: 1, info: 'Meta de receita PDV × % de grandes redes. Preço da faixa de 10 ou mais masters; recebe em 30, 60 ou 90 dias, pelas linhas de prazo das redes.' },
      { k: 'rec_dist', nome: 'PDV · distribuidor (R$)', f: 'brl', sub: 1, info: 'Meta de receita PDV × % de distribuidor. Preço de distribuidor (a partir de 10 masters); recebe em 30 dias.' },
      { k: 'preco_medio_pdv', nome: 'Preço médio PDV (R$/un)', f: 'dec2', sub: 1, tot: 'nenhum', info: 'Receita PDV ÷ unidades PDV: cai conforme entram redes e distribuidor, que compram mais barato. Com o mesmo faturamento, sai mais produto, e a margem é menor.' },
      { k: 'caixas_m_calc', nome: 'N Caixas M', f: 'dec', sub: 1, info: 'Unidades PDV ÷ 48.' },
      { e: 'rep_pct', sub: 1, tot: 'nenhum' },
    ] : []),
    { k: 'n_pdv', nome: 'N PDV', f: 'dec', sub: 1, tot: 'nenhum', info: 'N caixas master × PDVs por caixa (na planilha, 1 PDV a cada 2 caixas).' },
    { e: 'roas', sub: 1, tot: 'nenhum' },
    { e: 'caixas_org', sub: 1 },
    { e: 'org_receita', sub: 1 },
    ...(d.entradas.org_receita ? [{ k: 'rec_shop', nome: 'Vendas Shopify (anúncios × ROAS)', f: 'brl', sub: 1, info: 'Anúncios no Meta × ROAS: tudo o que a loja Shopify vende, com cupom de influência dentro. Nos meses realizados, os pedidos da loja Shopify.' }] : []),
    { e: 'desconto_ecom', sub: 1, tot: 'nenhum' },
    { k: 'rec_ecom', nome: 'Receita bruta e-commerce', f: 'brl', nota: 'receita_ecom', info: 'Un e-commerce × preço e-commerce × (1 − desconto do mês).' },
    d.param.pdv_30d ? { k: 'rec_pdv', nome: 'Receita PDV recebida no mês', f: 'brl', info: 'Un PDV do mês × preço PDV × % em 15 dias + un PDV do mês anterior × preço PDV × % em 30 dias.' }
      : { k: 'rec_pdv', nome: 'Receita bruta PDV', f: 'brl', info: 'Un PDV × preço PDV, no mês do pedido. Nos meses realizados, os pedidos da loja PDV do Bling.' },
    { k: 'fat', nome: 'Receita bruta total (faturamento)', f: 'brl', forte: 1, info: 'Receita bruta e-commerce + receita bruta PDV, a preço cheio, antes dos cupons, da comissão e do gateway. É o número que conta para a meta de faturamento e para o Simples.' },
    { k: 'fat_acum', nome: 'Faturamento acumulado', f: 'brl', sub: 1, tot: 'fim', info: 'Soma do faturamento desde o primeiro mês da projeção.' },
    { k: 'cresc_ecom', nome: 'Crescimento e-commerce', f: 'pct', sub: 1, tot: 'nenhum', info: 'Receita e-commerce do mês ÷ receita e-commerce do mês anterior − 1.' },
    { k: 'cresc_pdv', nome: 'Crescimento PDV', f: 'pct', sub: 1, tot: 'nenhum', info: 'Receita PDV do mês ÷ receita PDV do mês anterior − 1.' },
    { k: 'cresc_fat', nome: 'Crescimento do faturamento', f: 'pct', sub: 1, tot: 'nenhum', info: 'Faturamento do mês ÷ faturamento do mês anterior − 1.' },
    { e: 'pdv_30d_pct', sub: 1, tot: 'nenhum' },
    { e: 'redes_60_pct', sub: 1, tot: 'nenhum' },
    { e: 'redes_90_pct', sub: 1, tot: 'nenhum' },
    { k: 'cupom', nome: '(−) Cupons e descontos', f: 'brl', nota: 'cupom', info: d.param.cupom_desc_infl !== undefined ? 'Todos os cupons do mês: influência (creators da Inbazz e cupons pessoais), internos e de campanha. A receita e-commerce acima é bruta, sem cupom; aqui os cupons são descontados. Realizado: desconto de cada pedido com cupom pelo % do cupom cadastrado. Futuro: meta de vendas com cupom × desconto médio, mais os internos por mês.' : '− receita e-commerce × vendas com cupom (%) × custo do cupom (%).' },
    { k: 'rec_liq', nome: 'Receita líquida', f: 'brl', forte: 1, info: 'Receita bruta total − cupons e descontos (descontos incondicionais dados no pedido). É a base do DAS no Simples.' },
    { k: 'comissao', nome: 'Comissão', f: 'brl', info: d.param.comissao_infl !== undefined ? 'Comissão dos creators na Inbazz. Futuro: meta de vendas com cupom × comissão. Meses realizados: comissões apuradas na Inbazz.' : '− (receita e-commerce + cupom) × comissão (%).' },
    { k: 'gateway', nome: 'Taxa gateway', f: 'brl', info: '− (receita e-commerce + cupom) × taxa do gateway (%).' },
    { k: 'bruta', nome: 'Receita líquida após comissão e taxas', f: 'brl', forte: 1, info: 'Receita líquida − comissão dos influenciadores − taxa do gateway: o que sobra das vendas para pagar custos e despesas.' },
    { sec: '2. Aportes', cor: 'var(--bv-org)' },
    { e: 'aportes', nota: 'aportes' },
    { sec: '3. Saídas: fornecedores e custos fixos', saidas: 1, cor: 'var(--bv-proj-saida)' },
    { e: 'un_bonif', sub: 1 },
    ...d.saidas.map((s) => ({ s, k: 's:' + s.id, nome: s.nome, f: 'brl', nota: 's:' + s.id,
      info: (s.calc ? INFO_CALC[s.calc === true ? 'pdv' : s.calc]
        : s.id === 'emprestimo' ? 'Devolução dos empréstimos do Enricco (R$ 10.000 em 16/09, R$ 2.126 em 29/09 e R$ 5.000 em 02/10, total R$ 17.126), devolvidos em R$ 10.000 no dia 20/12 e R$ 7.126 no dia 07/01. Sai do caixa, mas não entra no lucro por competência: não é custo da operação. Os empréstimos entraram na linha de aportes.'
        : s.id === 'anuncios' ? 'Saída de caixa do Meta Ads. O investimento do mês puxa as vendas do site (investimento × ROAS ÷ preço); até R$ 5 mil vão no cartão da InfinitPay e são pagos no dia 10 do mês seguinte, o resto sai no próprio mês. Na edição, digite o investimento do mês. Nos meses realizados, o que foi pago ao Facebook no mês (recargas e fatura do cartão), que não é igual ao gasto do Meta no mês: parte do gasto de outubro foi paga em novembro.' : 'Valor digitado mês a mês.')
        + (d.realizados && d.realizados.length && s.calc !== 'embalagens' ? ' Meses realizados: exatamente o que saiu do caixa no mês, pelas contas a pagar do Bling (data de pagamento; conta em aberto, pelo vencimento), somadas pela categoria da conta.' : '') })),
    { k: 'saidas', nome: 'Total saídas', f: 'brl', forte: 1, info: 'Soma de todas as saídas acima.' },
    { sec: '4. Resultado e saldo de caixa', cor: 'var(--bv-perf)' },
    ...(d.param.prazo_ecom_dias !== undefined ? [
      { k: 'recebido', nome: 'Recebido no mês (com prazos)', f: 'brl', info: 'O que entra no caixa no mês: vendas do site e do PDV a 7 dias entram 77% no mês e 23% no mês seguinte (7 de 30 dias); vendas ao PDV a 30 dias entram inteiras no mês seguinte.' },
      { k: 'a_receber', nome: 'A receber no fim do mês', f: 'brl', sub: 1, tot: 'fim', info: 'Vendas já feitas que ainda vão entrar no caixa no mês seguinte por causa do prazo de pagamento.' },
    ] : []),
    { k: 'resultado', nome: 'Resultado do mês', f: 'brl', forte: 1, info: d.param.prazo_ecom_dias !== undefined ? 'Recebido no mês − comissão e taxas + aportes + total saídas (resultado de caixa).' : 'Total receita bruta + aportes + total saídas.' },
    { sec: '5. Impostos (DAS Simples Nacional)', cor: 'var(--bv-infl)' },
    d.param.das_auto ? { k: 'aliq_auto', nome: 'Alíquota efetiva do DAS', f: 'pct', tot: 'nenhum', info: 'Alíquota efetiva do Simples Nacional (Anexo II) pela receita bruta acumulada (RBT12). Com menos de 12 meses de atividade, RBT12 = média mensal da receita desde a abertura (abr/26), contando os meses sem venda, × 12; a partir do 13º mês, a soma dos 12 meses anteriores (Resolução CGSN 140/2018, art. 22). Não é a média dos últimos 3 meses. Sobe sozinha conforme o faturamento cresce.' } : { e: 'aliquota_das', tot: 'nenhum' },
    { e: 'simples_hibrido', tot: 'nenhum' },
    { k: 'das', nome: 'DAS Simples Nacional', f: 'brl', info: 'Nos meses com o Simples híbrido ligado, inclui a CBS paga por fora. ' + (d.param.das_auto ? '− alíquota efetiva × receita do mês (faturamento − cupons e descontos, que não entram na receita bruta do Simples). Nos meses realizados, o DAS do painel (real ou estimado).' : '− alíquota do mês × total receita bruta.') },
    ...(Object.values((d.entradas || {}).simples_hibrido || {}).some((x) => Number(x) >= 0.5) ? [{ k: 'cbs_fora', nome: 'dos quais CBS por fora (Simples híbrido)', f: 'brl', sub: 1, info: 'CBS e IBS das vendas a consumidor e lojas, menos o crédito das compras de produção. Às redes e ao distribuidor a CBS vai destacada na nota e quem paga é o cliente.' }] : []),
    { k: 'liquido', nome: 'Resultado líquido (após impostos)', f: 'brl', forte: 1, info: 'Resultado do mês + DAS.' },
    ...(d.param.prazo_ecom_dias !== undefined ? [
      { k: 'res_comp', nome: 'Lucro por competência (DRE)', f: 'brl', forte: 1, info: 'Resultado da operação no mês, sem efeito de caixa: faturamento − comissão e taxas − CPV do que foi vendido e bonificado no mês − demais saídas − DAS. Sem aportes. Se este número é positivo e o resultado de caixa é negativo, o que falta é capital de giro.' },
      { k: 'res_comp_pct', nome: 'Margem líquida', f: 'pct', sub: 1, tot: 'nenhum', info: 'Lucro por competência ÷ faturamento.' },
      { k: 'efeito_caixa', nome: 'Efeito de caixa (produção antes, PDV a prazo)', f: 'brl', sub: 1, info: 'Diferença entre o resultado de caixa (sem aportes) e o lucro por competência: produção paga um mês antes da venda e vendas ao PDV recebidas em 30 a 60 dias. Cresce quando as vendas crescem rápido.' },
    ] : []),
    { e: 'reserva' },
    { k: 'saldo_fim', nome: 'Saldo final de caixa', f: 'brl', forte: 2, tot: 'fim', info: 'Saldo inicial + resultado líquido + reserva de emergência.' },
  ];

  /* ---------- camadas (drill down) da tabela de caixa ----------
     Cada linha pode ter um pai: fica escondida até o pai ser aberto (▸). Grupos (g:) somam as linhas filhas. */
  const idDe = (L) => L.g || (L.e ? 'e:' + L.e : L.k);
  const PAI = {
    un_ecom: 'rec_ecom', 'e:roas': 'rec_ecom', 'e:caixas_org': 'rec_ecom', 'e:org_receita': 'rec_ecom', rec_shop: 'rec_ecom', 'e:desconto_ecom': 'rec_ecom', cresc_ecom: 'rec_ecom',
    comissao: 'g:com', gateway: 'g:com', cupom_infl: 'cupom', cupom_int: 'cupom', cupom_camp: 'cupom', 'e:desc_campanha': 'cupom', 'e:desc_campanha_alcance': 'cupom',
    rec_lojas: 'rec_pdv', rec_redes: 'rec_pdv', rec_dist: 'rec_pdv', 'g:pdv_ind': 'rec_pdv',
    un_pdv: 'g:pdv_ind', 'e:caixas_m': 'g:pdv_ind', 'e:pdv_receita': 'g:pdv_ind', 'e:redes_pct': 'g:pdv_ind', 'e:dist_pct': 'g:pdv_ind', preco_medio_pdv: 'g:pdv_ind',
    caixas_m_calc: 'g:pdv_ind', 'e:rep_pct': 'g:pdv_ind', n_pdv: 'g:pdv_ind', 'e:pdv_30d_pct': 'g:pdv_ind', 'e:redes_60_pct': 'g:pdv_ind', 'e:redes_90_pct': 'g:pdv_ind', cresc_pdv: 'g:pdv_ind',
    un_total: 'fat', fat_acum: 'fat', cresc_fat: 'fat',
    a_receber: 'recebido', aliq_auto: 'das', res_comp_pct: 'res_comp', efeito_caixa: 'res_comp', 'e:un_bonif': 'g:s_prod',
  };
  // saídas por grupo (linhas novas, sem grupo, vão para "Outras saídas")
  const GRUPOS_SAIDA = [
    ['g:s_prod', 'Produção e embalagens', ['producao', 'embalagens', 'pdv'], 'Compras de produção (fábrica e insumos, pelas parcelas de cada fornecedor) e recompras de embalagem.'],
    ['g:s_log', 'Frete e logística', ['frete', 'cadencia_fixo', 'cadencia'], 'Frete de envio ao cliente (Mandaê) e o fulfillment da Cadência.'],
    ['g:s_mkt', 'Marketing', ['anuncios', 'designer', 'conteudo', 'eventos', 'trade', 'inbazz', 'envio_infl', 'frete_bonif'], 'Anúncios, designer, conteúdo, eventos, trade marketing, Inbazz (plataforma de influência) e fretes das bonificações. O produto bonificado está na produção.'],
    ['g:s_com', 'Comercial', ['comissao_rep'], 'Comissão dos representantes.'],
    ['g:s_adm', 'Administrativo e pessoal', ['softwares', 'contabilidade', 'juridico', 'pessoal', 'prolabore', 'deslocamento'], 'Softwares, contabilidade, jurídico, salários, pró-labore dos sócios e deslocamento.'],
    ['g:s_fin', 'Empréstimos de sócios', ['emprestimo'], 'Devolução de empréstimos de sócios: sai do caixa, mas não é custo.'],
    ['g:s_out', 'Outras saídas', [], 'Linhas de saída criadas na projeção que não estão em nenhum grupo.'],
  ];
  let abertos = new Set();
  try { abertos = new Set(JSON.parse(localStorage.getItem('bv_proj_abertos') || '[]')); } catch (e) { /* sem armazenamento */ }
  const salvarAbertos = () => { try { localStorage.setItem('bv_proj_abertos', JSON.stringify([...abertos])); } catch (e) { /* sem armazenamento */ } };
  // monta a lista em árvore: cada pai seguido dos filhos; devolve as linhas com nível (nv), id e se têm filhos
  function arvore(d) {
    const base = LINHAS(d).filter((L) => !(L.e && !d.entradas[L.e]));
    const out = [];
    const extras = {
      cupom: [
        { k: 'cupom_infl', nome: 'Cupons de influência', f: 'brl', info: 'Desconto dos cupons de creators (Inbazz) e cupons pessoais: meta de vendas com cupom × desconto médio ÷ (1 − desconto). Nos meses realizados, a parte do cupom real na proporção do projetado.' },
        { k: 'cupom_int', nome: 'Cupons internos', f: 'brl', info: 'Cupons da diretoria, fundadores e leve 2 ou 3 (premissa de valor por mês).' },
        { k: 'cupom_camp', nome: 'Campanhas de desconto', f: 'brl', info: 'Vendas do site × % de campanha digitado no mês (linha abaixo). Em aberto até as campanhas serem planejadas.' },
        { e: 'desc_campanha', tot: 'nenhum' },
        { e: 'desc_campanha_alcance', tot: 'nenhum' },
      ],
    };
    // linhas de saída e grupo de cada uma
    const grupoDe = (s) => (s.grupo && GRUPOS_SAIDA.some((g) => g[0] === s.grupo) ? s.grupo : (GRUPOS_SAIDA.find((g) => g[2].includes(s.id)) || ['g:s_out'])[0]);
    const lin = [];
    for (const L of base) {
      if (L.k === 'comissao') { lin.push({ g: 'g:com', nome: '(−) Comissão e taxa do site', f: 'brl', info: 'Comissão dos influenciadores (Inbazz) e taxa do gateway (Vindi) sobre as vendas do site. São despesas de venda, não deduções da receita.' }); }
      lin.push(L);
      if (L.k === 'rec_dist') lin.push({ g: 'g:pdv_ind', nome: 'Indicadores e premissas do PDV', f: null, info: 'Unidades, caixas master, número de PDVs, preço médio e as premissas mês a mês do canal PDV.' });
      if (extras[L.k]) for (const x of extras[L.k]) if (!x.e || d.entradas[x.e]) lin.push(x);
      if (L.sec && L.saidas) for (const [g, nome, , info] of GRUPOS_SAIDA) if (d.saidas.some((s) => grupoDe(s) === g)) lin.push({ g, nome, f: 'brl', info });
    }
    const pai = (L) => (L.s ? grupoDe(L.s) : PAI[idDe(L)]) || null;
    const filhos = {};
    for (const L of lin) { const p = pai(L); if (p) (filhos[p] = filhos[p] || []).push(L); }
    const ids = new Set(lin.map(idDe));
    const pôr = (L, nv) => {
      const id = idDe(L), fs = (filhos[id] || []);
      out.push({ ...L, id, nv, temFilhos: fs.length > 0 });
      for (const f of fs) pôr(f, nv + 1);
    };
    for (const L of lin) { const p = pai(L); if (!p || !ids.has(p)) pôr(L, 0); }
    // grupos sem valor (cabeçalhos) somam nada; grupos de saída somam as filhas
    for (const L of out) if (L.g && L.f) L.soma = (filhos[L.id] || []).map(idDe);
    arvore.ultimo = out;
    return out;
  }
  // botão de abrir e fechar a camada de baixo
  const tg = (L, aberto) => (L.temFilhos ? `<button type="button" class="bv-proj-tg" data-tg="${esc(L.id)}" aria-expanded="${aberto(L.id)}" aria-label="${aberto(L.id) ? 'Fechar' : 'Abrir'} o detalhe de ${esc(L.nome || (L.e && ENT[L.e] ? ENT[L.e][0] : ''))}">${aberto(L.id) ? '▾' : '▸'}</button>` : (L.nv ? '<span class="bv-proj-tg-vazio"></span>' : ''));

  let base = null, d = null, sujo = false, editando = false, msg = '', salvando = false, real = null, realVisto = null, lista = [];
  // DRE do Financeiro (dataset dre: competência) por mês e linha; e os lançamentos de cada linha (dre_detalhe).
  // Nos meses realizados, a DRE da projeção e o lucro por competência usam estes números.
  let FIN = null, FIN_DET = null, finVisto = null, finDetVisto = null;
  const FIN_ORDEM = ['receita_bruta', 'cupons', 'das', 'deducoes', 'cmv', 'variaveis', 'taxas_pagamento', 'marketing', 'bonificacoes', 'comerciais', 'administrativas', 'pessoal', 'sem_categoria', 'financeiro', 'impostos_lucro'];
  const FIN_NOME = { receita_bruta: 'Receita bruta (pedidos)', cupons: '(−) Cupons de desconto', das: '(−) Simples Nacional (DAS)', deducoes: '(−) Devoluções e descontos', cmv: '(−) CPV', variaveis: '(−) Despesas variáveis de venda',
    taxas_pagamento: '(−) Taxas da Vindi', marketing: '(−) Marketing', bonificacoes: '(−) Marketing: bonificações enviadas', comerciais: '(−) Comerciais e logística fixa', administrativas: '(−) Administrativas',
    pessoal: '(−) Pessoal e pró-labore', sem_categoria: '(−) Sem categoria', financeiro: '(±) Resultado financeiro', impostos_lucro: '(−) IR e CSLL' };
  const finRes = (F) => FIN_ORDEM.reduce((s, c) => s + (Number(F[c]) || 0), 0);
  // DRE de caixa do Financeiro (dre_caixa) e os lançamentos dela (dre_caixa_detalhe), com os códigos da DRE
  let FINCX = null, FINCX_DET = null, cxVisto = null, cxDetVisto = null;
  const CX_COD = { receita_caixa: 'receita_bruta', compras_producao: 'cmv' };
  const lerFin = () => {
    const s1 = dash.data('dre'), s2 = dash.data('dre_detalhe'), s3 = dash.data('dre_caixa'), s4 = dash.data('dre_caixa_detalhe');
    const a = s1.status === 'ok' ? s1.data : null, b = s2.status === 'ok' ? s2.data : null;
    const c = s3.status === 'ok' ? s3.data : null, e = s4.status === 'ok' ? s4.data : null;
    if (a === finVisto && b === finDetVisto && c === cxVisto && e === cxDetVisto) return false;
    cxVisto = c; cxDetVisto = e;
    FINCX = c ? c.reduce((o, r) => { const k = CX_COD[r.linha] || r.linha; (o[r.mes] = o[r.mes] || {})[k] = (o[r.mes][k] || 0) + (Number(r.valor) || 0); return o; }, {}) : null;
    FINCX_DET = e ? e.reduce((o, r) => { const k = r.mes + '|' + r.linha; (o[k] = o[k] || []).push(r); return o; }, {}) : null;
    finVisto = a; finDetVisto = b;
    FIN = a ? a.reduce((o, r) => { (o[r.mes] = o[r.mes] || {})[r.linha] = (o[r.mes][r.linha] || 0) + (Number(r.valor) || 0); return o; }, {}) : null;
    FIN_DET = b ? b.reduce((o, r) => { const k = r.mes + '|' + r.linha; (o[k] = o[k] || []).push(r); return o; }, {}) : null;
    return true;
  };
  let atualId = null, cheio = null, aporteModo = 'competencia';
  // visão da DRE da projeção: competência (padrão) ou caixa
  let dreVis = 'competencia';
  try { dreVis = localStorage.getItem('bv_proj_dre_vis') === 'caixa' ? 'caixa' : 'competencia'; } catch (e) { /* sem armazenamento */ }
  // tela cheia: cada bloco da aba tem o seu botão (cheio = qual bloco está aberto)
  const clsCheio = (id) => (cheio === id ? ' bv-proj-cheia' : '');
  const btCheio = (id) => `<button type="button" class="dash-button bv-proj-expandir" data-acao="expandir" data-alvo="${id}" aria-pressed="${cheio === id}">${cheio === id ? '✕ Fechar tela cheia' : '⤢ Expandir visualização'}</button>`;
  // Esc fecha a tela cheia
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && cheio) { cheio = null; document.body.classList.remove('bv-proj-travado'); redesenhar(); }
  });
  try { atualId = localStorage.getItem('bv_projecao') || null; } catch (e) { /* sem armazenamento */ }
  const podeEditar = () => !!(window.bvSupabase && window.bvEu && (window.bvEu.papeis || []).some((p) => p === 'admin' || p === 'financeiro'));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const info = (txt, nome) => `<button type="button" class="bv-info" aria-label="O que é ${esc(nome)}">ⓘ<span class="bv-info-pop" role="tooltip">${esc(txt)}</span></button>`;
  const anos = () => [...new Set(d.meses.map((m) => m.slice(0, 4)))];

  function celula(val, f, editavel, attrs, mreal) {
    if (editavel) {
      const shown = f === 'pct' ? nf2.format(val * 100).replace(/,00$/, '') : Math.abs(val) < 0.005 ? '' : String(Math.round(val * 100) / 100).replace('.', ',');
      return `<td class="bv-num bv-proj-ed"><input class="bv-proj-in" inputmode="decimal" ${attrs} value="${shown}" aria-label="valor"></td>`;
    }
    const t = fmt[f] ? fmt[f](val) : nf0.format(val);
    return `<td class="bv-num${val < -0.004 ? ' bv-proj-neg' : ''}${mreal ? ' bv-proj-mreal' : ''}">${t}</td>`;
  }

  function tabela() {
    const res = calcular(d), M = d.meses, A = anos(), ed = editando;
    let h = '<thead><tr><th class="bv-proj-item">Item</th>' + M.map((m) => `<th class="bv-num${ehReal(d, m) ? ' bv-proj-mreal' : ''}">${rotMes(m)}${ehReal(d, m) ? '<small>realizado</small>' : ''}</th>`).join('')
      + A.map((a) => `<th class="bv-num bv-proj-tot">Total ${a}</th>`).join('') + (ed ? '<th></th>' : '') + '</tr></thead><tbody>';
    const ncol = M.length + A.length + 1 + (ed ? 1 : 0);
    let cor = 'var(--bv-proj-neutro)', corte = Infinity;
    const aberto = (id) => ed || abertos.has(id);
    for (const L of arvore(d)) {
      if (L.nv > corte) continue;
      corte = Infinity;
      if (L.temFilhos && !aberto(L.id)) corte = L.nv;
      if (L.g) {
        // grupo: soma das linhas filhas (ou só cabeçalho, quando as filhas não se somam)
        const vals = {}, partes = (L.soma || []).filter((c) => !c.startsWith('e:') && res[c]);
        for (const m of M) vals[m] = partes.reduce((s, c) => s + Number(res[c][m] || 0), 0);
        const nomeDe = (c) => { const x = arvore.ultimo && arvore.ultimo.find((o) => o.id === c); return x ? (x.nome || (x.e && ENT[x.e] ? ENT[x.e][0] : c)) : c; };
        h += `<tr class="bv-proj-l bv-proj-grupo" style="--g:${cor}"><th scope="row" class="bv-proj-item" style="padding-left:${8 + L.nv * 16}px">${tg(L, aberto)}${esc(L.nome)} ${info(L.info, L.nome)}</th>`;
        for (const m of M) {
          if (!L.f) { h += '<td></td>'; continue; }
          const x = vals[m], calc = { t: L.nome, s: rotMes(m), v: x, fmt: 'brl', f: 'Soma das linhas deste grupo.', p: partes.filter((c) => Math.abs(Number(res[c][m] || 0)) > 0.004).flatMap((c) => { const o = ((res.__det || {})[c] || {})[m]; return [[nomeDe(c), Number(res[c][m] || 0), 'brl'], ...(o ? o.p.filter((q) => q[1] !== null && Math.abs(q[1]) > 0.004).map(([r, v0, f0]) => [r, v0, f0 || 'brl', 1]) : [])]; }) };
          h += `<td class="bv-num${x < -0.004 ? ' bv-proj-neg' : ''}${ehReal(d, m) ? ' bv-proj-mreal' : ''}" data-calc="${esc(JSON.stringify(calc))}">${fmt[L.f](x)}</td>`;
        }
        for (const a of A) {
          if (!L.f) { h += '<td class="bv-num bv-proj-tot"></td>'; continue; }
          const t = M.filter((m) => m.startsWith(a)).reduce((s, m) => s + vals[m], 0);
          h += `<td class="bv-num bv-proj-tot${t < -0.004 ? ' bv-proj-neg' : ''}">${fmt[L.f](t)}</td>`;
        }
        h += (ed ? '<td></td>' : '') + '</tr>';
        continue;
      }
      if (L.sec) {
        cor = L.cor || cor;
        h += `<tr class="bv-proj-sec" style="--g:${cor}"><th colspan="${ncol}" scope="colgroup"><span class="bv-proj-sec-rot">${esc(L.sec)}</span></th></tr>`;
        continue;
      }
      if (L.k === 'saidas' && ed) h += `<tr><td colspan="${ncol}" class="bv-proj-addrow"><button type="button" class="dash-button" data-add-saida>+ Linha de saída</button></td></tr>`;
      let nome, f, vals, editavel = false, attrs = () => '', infoTxt = L.info;
      if (L.e) {
        [nome, f, infoTxt] = ENT[L.e]; vals = d.entradas[L.e] || {}; editavel = ed;
        attrs = (m) => `data-e="${L.e}" data-m="${m}"`;
      } else if (L.s && !L.s.calc) {
        // anúncios: na edição digita-se o investimento do mês; fora dela aparece a saída de caixa (com o cartão)
        nome = L.nome; f = 'brl'; vals = (ed && L.s.id === 'anuncios' ? L.s.valores : res[L.k]) || {}; editavel = ed;
        attrs = (m) => `data-s="${esc(L.s.id)}" data-m="${m}"`;
      } else if (L.k === 'fat') {
        // faturamento do mês editável: ao mudar, vendas, anúncios e produção se ajustam na mesma proporção
        nome = L.nome; f = L.f; vals = res.fat || {}; editavel = ed;
        attrs = (m) => `data-fat="1" data-m="${m}"`;
        infoTxt = L.info + ' Ao editar, caixas master (PDV), caixas orgânicas e anúncios do mês mudam na mesma proporção; unidades e produção acompanham.';
      } else { nome = L.nome; f = L.f; vals = res[L.k] || {}; }
      const cls = ['bv-proj-l', L.forte ? 'bv-proj-forte' + L.forte : '', L.sub ? 'bv-proj-sub' : '', L.e ? 'bv-proj-premissa' : ''].join(' ');
      const nota = L.nota && d.notas && d.notas[L.nota] ? `<span class="bv-proj-nota">${esc(d.notas[L.nota])}</span>` : '';
      const rot = ed && L.s && !L.s.calc
        ? `<input class="bv-proj-nome" data-nome="${esc(L.s.id)}" value="${esc(nome)}" aria-label="Nome da linha">`
        : `${tg(L, aberto)}${esc(nome)} ${info(infoTxt, nome)}${nota}`;
      const chave = ['fat', 'resultado', 'liquido', 'saldo_fim'].includes(L.k);
      h += `<tr class="${cls}${chave ? ' bv-proj-chave' : ''}" style="--g:${cor}"><th scope="row" class="bv-proj-item" style="padding-left:${8 + L.nv * 16}px">${rot}</th>`;
      const chaveDet = L.e ? 'e:' + L.e : L.k;
      for (const m of M) {
        let c = celula(Number(vals[m] || 0), f, editavel && !ehReal(d, m), attrs(m), ehReal(d, m));
        if (!c.includes('bv-proj-ed')) c = c.replace('<td class="bv-num', `<td data-det="${esc(chaveDet)}|${m}" tabindex="0" title="Clique para ver a conta" class="bv-num bv-proj-clic`);
        if (chave && L.k !== 'fat' && Number(vals[m] || 0) > 0.004) c = c.replace('class="bv-num', 'class="bv-num bv-proj-pos');
        h += c;
      }
      for (const a of A) {
        const ms = M.filter((m) => m.startsWith(a));
        let t = null;
        if (L.tot === 'fim') t = Number(vals[ms[ms.length - 1]] || 0);
        else if (L.tot !== 'nenhum') t = ms.reduce((s, m) => s + Number(vals[m] || 0), 0);
        h += t === null ? '<td class="bv-num bv-proj-tot">·</td>' : `<td class="bv-num bv-proj-tot${t < -0.004 ? ' bv-proj-neg' : ''}">${fmt[f] ? fmt[f](t) : nf0.format(t)}</td>`;
      }
      if (ed) h += L.s && !L.s.calc && L.s.id !== 'anuncios' ? `<td><button type="button" class="bv-proj-x" data-del="${esc(L.s.id)}" aria-label="Apagar a linha ${esc(nome)}">×</button></td>` : '<td></td>';
      h += '</tr>';
      const R = REAL[L.k];
      if (R && real && M.some((m) => real[m] && !ehReal(d, m))) {
        const rv = (m) => (real[m] && !ehReal(d, m) ? real[m][R[0]] * R[1] : null);
        h += `<tr class="bv-proj-real" style="--g:${cor}"><th scope="row" class="bv-proj-item"><span class="bv-proj-chip">realizado</span> ${info(R[2], 'realizado de ' + nome)}</th>`;
        for (const m of M) {
          const x = rv(m);
          if (x === null) { h += '<td>·</td>'; continue; }
          if (m === new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7)) { h += `<td title="Mês em andamento: realizado até hoje">${fmt[f](x)}<span class="bv-proj-dif">até hoje</span></td>`; continue; }
          const p = Number(vals[m] || 0), dif = Math.abs(p) > 0.5 ? x / p - 1 : null;
          h += `<td title="${dif === null ? '' : 'vs. projetado: ' + (dif >= 0 ? '+' : '') + nf0.format(dif * 100) + '%'}">${fmt[f](x)}${dif === null ? '' : `<span class="bv-proj-dif ${(dif >= 0) === (R[1] > 0) ? 'bv-pos' : 'bv-neg'}">${dif >= 0 ? '+' : ''}${nf0.format(dif * 100)}%</span>`}</td>`;
        }
        for (const a of A) {
          const ms = M.filter((m) => m.startsWith(a) && real[m]);
          h += ms.length ? `<td class="bv-proj-tot">${fmt[f](ms.reduce((s, m) => s + rv(m), 0))}</td>` : '<td class="bv-proj-tot">·</td>';
        }
        h += (ed ? '<td></td>' : '') + '</tr>';
      }
    }
    return h + '</tbody>';
  }

  /* ---------- projeção em formato de DRE (competência), com camadas ----------
     Exatamente as linhas da DRE do Financeiro (base.js, dre_tabela), na mesma ordem e com os mesmos nomes.
     Vendas pelo mês do pedido, CPV do que foi vendido, despesas do mês. Fora: compras de produção e embalagem
     (viram CPV), aportes e empréstimos de sócios. */
  function dreLinhas(res, vis) {
    // vis 'caixa': as mesmas linhas, cada valor no mês em que o dinheiro entra ou sai (saídas s:); competência usa c:
    const cx = vis === 'caixa', pre = cx ? 's:' : 'c:';
    const tem = (id) => d.saidas.some((s) => s.id === id);
    const nomeS = (id) => (d.saidas.find((s) => s.id === id) || {}).nome || id;
    const GR = {
      variaveis: ['comissao_rep', 'frete', 'cadencia', 'pdv'],
      marketing: ['anuncios', 'designer', 'conteudo', 'eventos', 'trade', 'inbazz'],
      bonificacoes: ['envio_infl', 'frete_bonif'],
      comerciais: ['cadencia_fixo', 'deslocamento'],
      administrativas: ['softwares', 'contabilidade', 'juridico'],
      pessoal: ['pessoal', 'prolabore'],
    };
    const conhecidas = new Set(['producao', 'embalagens', 'emprestimo', ...Object.values(GR).flat()]);
    const folhaS = (id, pai) => (tem(id) ? [{ id: 'dre:s:' + id, k: pre + id, nome: nomeS(id), pai }] : []);
    const grupo = (g) => GR[g].flatMap((id) => folhaS(id, 'dre:' + g));
    const ate = (c) => ORDEM.slice(0, ORDEM.indexOf(c)).map((x) => 'dre:' + x);
    const ORDEM = ['receita_bruta', 'cupons', 'das', 'deducoes', 'cmv', 'variaveis', 'taxas_pagamento', 'marketing', 'bonificacoes', 'comerciais', 'administrativas', 'pessoal', 'sem_categoria', 'financeiro', 'impostos_lucro'];
    const L = [
      ...(cx ? [
        { id: 'dre:receita_bruta', k: 'cx_receita', nome: 'Receita bruta · no caixa: vendas recebidas', tipo: 'linha', info: 'Visão de caixa: o dinheiro das vendas no mês em que entra (e-commerce em 7 dias; PDV a 7, 30 e 60 dias), já sem os cupons e sem a taxa da Vindi, que fica retida no repasse.' },
        { id: 'dre:cx_rec', k: 'recebido', nome: 'Recebido das vendas (preço cheio)', pai: 'dre:receita_bruta' },
        { id: 'dre:cx_cup', k: 'cupom', nome: '− cupons (descontados do que entra)', pai: 'dre:receita_bruta' },
        { id: 'dre:cx_tax', k: 'gateway', nome: '− taxas da Vindi (retidas no repasse)', pai: 'dre:receita_bruta' },
        { id: 'dre:cupons', nome: '(−) Cupons de desconto', tipo: 'linha', zero: 1, info: 'Visão de caixa: fica em zero, porque o que entra no caixa já vem com o cupom descontado (está dentro da receita recebida).' },
      ] : [
        { id: 'dre:receita_bruta', k: 'fat', nome: 'Receita bruta (pedidos)', tipo: 'linha', info: 'Vendas do mês pelo pedido, a preço cheio (antes dos cupons): e-commerce + PDV.' },
        { id: 'dre:ecom', k: 'rec_ecom', nome: 'E-commerce (site e venda orgânica)', pai: 'dre:receita_bruta' },
        { id: 'dre:pdv', k: 'rec_pdv', nome: 'PDV', pai: 'dre:receita_bruta' },
        ...(res.rec_lojas ? [{ id: 'dre:lojas', k: 'rec_lojas', nome: 'Lojas', pai: 'dre:pdv' }, { id: 'dre:redes', k: 'rec_redes', nome: 'Grandes redes', pai: 'dre:pdv' }, { id: 'dre:dist', k: 'rec_dist', nome: 'Distribuidor', pai: 'dre:pdv' }] : []),
        { id: 'dre:cupons', k: 'cupom', nome: '(−) Cupons de desconto', tipo: 'linha', info: 'Descontos dos cupons nos pedidos: influência, internos e campanhas.' },
        { id: 'dre:c1', k: 'cupom_infl', nome: 'Cupons de influência', pai: 'dre:cupons' }, { id: 'dre:c2', k: 'cupom_int', nome: 'Cupons internos', pai: 'dre:cupons' }, { id: 'dre:c3', k: 'cupom_camp', nome: 'Campanhas de desconto', pai: 'dre:cupons' },
      ]),
      { id: 'dre:das', k: 'das', nome: '(−) Simples Nacional (DAS)', tipo: 'linha', info: 'Alíquota efetiva do Simples × receita do mês sem os cupons.' + (cx ? ' Na projeção, o DAS fica no mês da venda nas duas visões (o pagamento real é no dia 20 do mês seguinte).' : '') },
      { id: 'dre:aliq', k: 'aliq_auto', nome: 'Alíquota efetiva', pai: 'dre:das', f: 'pct', semTot: 1 },
      { id: 'dre:deducoes', nome: '(−) Devoluções e descontos', tipo: 'linha', zero: 1, info: 'Devoluções de vendas. Não são projetadas: ficam em zero.' },
      { id: 'dre:receita_liquida', nome: 'Receita líquida', tipo: 'sub', soma: ate('cmv') },
      ...(cx ? [
        { id: 'dre:cmv', nome: '(−) CPV · no caixa: compras de produção e embalagens pagas', tipo: 'linha', grupo: 1, info: 'Visão de caixa: no lugar do CPV entram as parcelas de produção (fábrica e insumos) e de embalagens que vencem no mês, inclusive o produto que será bonificado.' },
        ...folhaS('producao', 'dre:cmv'), ...folhaS('embalagens', 'dre:cmv'),
      ] : [
        { id: 'dre:cmv', k: 'dre_cpv_venda', nome: '(−) CPV (unidades vendidas × custo por unidade)', tipo: 'linha', info: 'Unidades vendidas no mês × custo por unidade (fábrica, insumos e embalagens), com a perda de produção. O produto bonificado fica em bonificações.' },
      ]),
      { id: 'dre:lucro_bruto', nome: 'Lucro bruto', tipo: 'sub', soma: ate('variaveis') },
      { id: 'dre:variaveis', nome: '(−) Despesas variáveis de venda', tipo: 'linha', grupo: 1, info: 'Comissões, frete de envio ao cliente, Cadência por pedido e custos do PDV.' },
      { id: 'dre:com', k: 'comissao', nome: 'Comissão de influenciadores', pai: 'dre:variaveis' }, ...grupo('variaveis'),
      cx ? { id: 'dre:taxas_pagamento', nome: '(−) Taxas da Vindi (retidas no repasse)', tipo: 'linha', zero: 1, info: 'Visão de caixa: fica em zero, porque a Vindi retém a taxa no repasse; ela já está descontada da receita recebida.' }
        : { id: 'dre:taxas_pagamento', k: 'gateway', nome: '(−) Taxas da Vindi (retidas no repasse)', tipo: 'linha', info: 'Taxa do gateway sobre as vendas do site. É despesa variável de venda (como a taxa de cartão), não dedução da receita: por isso fica depois do lucro bruto e antes da margem de contribuição.' },
      { id: 'dre:margem_contribuicao', nome: 'Margem de contribuição', tipo: 'sub', soma: ate('marketing') },
      { id: 'dre:marketing', nome: '(−) Marketing (Meta Ads, conteúdo, influência…)', tipo: 'linha', grupo: 1, info: 'Anúncios, designer, conteúdo, eventos, trade e a Inbazz (plataforma de marketing de influência).' }, ...grupo('marketing'),
      { id: 'dre:bonificacoes', nome: '(−) Marketing: bonificações por canal', tipo: 'linha', grupo: 1, info: cx ? 'Visão de caixa: só os fretes dos envios, quando são pagos, por canal (Instagram, TikTok, eventos e amostras). O produto bonificado já saiu do caixa nas compras de produção (linha do CPV).' : 'Produto bonificado ao custo por unidade mais o frete, aberto por canal: influenciadores do Instagram, do TikTok e eventos, amostras e parcerias.' },
      { id: 'dre:bon_ig', k: 'dre_bonif_insta' + (cx ? '_cx' : ''), nome: 'Influenciadores · Instagram', pai: 'dre:bonificacoes' },
      { id: 'dre:bon_tk', k: 'dre_bonif_tiktok' + (cx ? '_cx' : ''), nome: 'Influenciadores · TikTok', pai: 'dre:bonificacoes' },
      { id: 'dre:bon_am', k: 'dre_bonif_amostras' + (cx ? '_cx' : ''), nome: 'Eventos, amostras e parcerias', pai: 'dre:bonificacoes' },
      { id: 'dre:comerciais', nome: '(−) Comerciais e logística fixa', tipo: 'linha', grupo: 1, info: 'Parte fixa da Cadência e deslocamento.' }, ...grupo('comerciais'),
      { id: 'dre:administrativas', nome: '(−) Administrativas', tipo: 'linha', grupo: 1, info: 'Softwares, contabilidade e jurídico.' }, ...grupo('administrativas'),
      { id: 'dre:pessoal', nome: '(−) Pessoal e pró-labore', tipo: 'linha', grupo: 1, info: 'Salários, encargos e pró-labore.' }, ...grupo('pessoal'),
      { id: 'dre:sem_categoria', nome: '(−) Sem categoria', tipo: 'linha', grupo: 1, info: 'Linhas de saída criadas na projeção que não estão em nenhum grupo da DRE.' },
      ...d.saidas.filter((s) => !conhecidas.has(s.id)).flatMap((s) => folhaS(s.id, 'dre:sem_categoria')),
      { id: 'dre:resultado_operacional', nome: 'Resultado operacional', tipo: 'sub', soma: ate('financeiro'), info: 'É o mesmo número da linha "Lucro por competência" da tabela de caixa. Nos meses realizados, as linhas vêm da DRE do Financeiro (competência), com os mesmos valores.' },
      { id: 'dre:financeiro', nome: '(±) Resultado financeiro', tipo: 'linha', zero: 1, info: 'Juros, tarifas e rendimentos. Não são projetados: ficam em zero.' },
      { id: 'dre:impostos_lucro', nome: '(−) IR e CSLL (no Simples, já inclusos no DAS)', tipo: 'linha', zero: 1, info: 'No Simples Nacional, IRPJ e CSLL já estão dentro do DAS.' },
      { id: 'dre:lucro_liquido', nome: 'Lucro líquido', tipo: 'tot', soma: ORDEM.map((x) => 'dre:' + x) },
      { id: 'dre:margem_liquida', nome: 'Margem líquida', tipo: 'pct', info: 'Lucro líquido ÷ receita bruta do mês.' },
      ...(cx ? [
        { id: 'dre:fora_entradas', k: 'cx_aportes', memo: 'fora_entradas', nome: 'Fora do resultado: aportes do investidor e dos sócios', tipo: 'memo', info: 'Dinheiro que entra sem ser venda: aportes de capital e empréstimos de sócios. Não é receita, por isso fica fora do lucro, mas entra no caixa.' },
        { id: 'dre:fora_saidas', k: tem('emprestimo') ? 's:emprestimo' : null, zero: !tem('emprestimo'), memo: 'fora_saidas', nome: 'Fora do resultado: devolução de empréstimos', tipo: 'memo', info: 'Dinheiro que sai sem ser despesa: devolução de empréstimos aos sócios. Fica fora do lucro, mas sai do caixa.' },
        { id: 'dre:variacao_caixa', nome: 'Variação do caixa no mês', tipo: 'memo', soma: ['dre:lucro_liquido', 'dre:fora_entradas', 'dre:fora_saidas'], info: 'Lucro líquido de caixa + aportes − devoluções de empréstimo. É o quanto o saldo de caixa sobe ou desce no mês (o mesmo "Resultado líquido" da tabela de caixa).' },
      ] : []),
    ];
    // valores mês a mês
    const M = d.meses, por = Object.fromEntries(L.map((x) => [x.id, x]));
    for (const x of L) x.filhos = L.filter((y) => y.pai === x.id);
    const FX = cx ? FINCX : FIN;
    const val = (x, m) => {
      // mês realizado: cada linha da DRE vem da DRE do Financeiro (competência ou caixa); o detalhe da projeção não se aplica
      const F = ehReal(d, m) && FX ? FX[m] : null;
      if (F && x.pai) return null;
      if (F && x.tipo === 'linha') return Number(F[x.id.slice(4)] || 0);
      if (F && x.memo) return Number(F[x.memo] || 0);
      if (x.zero) return 0;
      if (x.k) return Number((res[x.k] || {})[m] || 0);
      if (x.grupo) return x.filhos.reduce((s, y) => s + val(y, m), 0);
      if (x.soma) return x.soma.reduce((s, c) => s + val(por[c], m), 0);
      if (x.tipo === 'pct') { const rb = val(por['dre:receita_bruta'], m); return rb > 0.5 ? val(por['dre:lucro_liquido'], m) / rb : null; }
      return 0;
    };
    for (const x of L) { x.vals = {}; for (const m of M) x.vals[m] = val(x, m); }
    return L;
  }

  function dreTabela() {
    const cx = dreVis === 'caixa', FX = cx ? FINCX : FIN;
    const res = calcular(d), M = d.meses, L = dreLinhas(res, dreVis), por = Object.fromEntries(L.map((x) => [x.id, x]));
    // total de um ano cheio: os 12 primeiros meses da projeção (ou todos, se forem menos de 12)
    const P12 = M.slice(0, 12), rotP12 = `${rotMes(P12[0])} a ${rotMes(P12[P12.length - 1])}`;
    const nivel = (x) => (x.pai ? 1 + nivel(por[x.pai] || {}) : 0);
    const aberto = (id) => abertos.has(id);
    let h = '<thead><tr><th class="bv-proj-item">Linha</th>' + M.map((m) => `<th class="bv-num${ehReal(d, m) ? ' bv-proj-mreal' : ''}">${rotMes(m)}${ehReal(d, m) ? '<small>realizado</small>' : ''}</th>`).join('')
      + `<th class="bv-num bv-proj-tot" title="Soma de ${P12.length} meses: ${rotP12}">Total</th></tr></thead><tbody>`;
    const visivel = (x) => !x.pai || (aberto(x.pai) && visivel(por[x.pai] || {}));
    // subtotais com a porcentagem sobre a receita bruta (o total vendido), como a margem líquida
    const basePct = () => 'dre:receita_bruta';
    const pctSub = (x, v, base) => {
      if ((x.tipo !== 'sub' && x.tipo !== 'tot') || v === null || !(base > 0.5)) return null;
      const p = v / base, rot = 'receita bruta';
      return { h: `<small class="bv-proj-pct" title="% da ${rot}">${fmt.pct(p)}</small>`, p: [['÷ ' + rot, base, 'brl'], ['= % da ' + rot, p, 'pct']] };
    };
    for (const x of L) {
      if (!visivel(x)) continue;
      const nv = nivel(x), f = x.f || (x.tipo === 'pct' ? 'pct' : 'brl'), temF = L.some((y) => y.pai === x.id);
      const cls = ['bv-proj-l', x.tipo === 'sub' ? 'bv-proj-forte1' : '', x.tipo === 'tot' ? 'bv-proj-forte2 bv-proj-chave' : '', x.tipo === 'memo' ? 'bv-proj-memo' + (x.id === 'dre:fora_entradas' ? ' bv-proj-memo-ini' : '') : '', nv ? 'bv-proj-sub' : ''].join(' ');
      const bt = temF ? `<button type="button" class="bv-proj-tg" data-tg="${x.id}" aria-expanded="${aberto(x.id)}" aria-label="${aberto(x.id) ? 'Fechar' : 'Abrir'} o detalhe de ${esc(x.nome)}">${aberto(x.id) ? '▾' : '▸'}</button>` : nv ? '<span class="bv-proj-tg-vazio"></span>' : '';
      h += `<tr class="${cls}" style="--g:var(--bv-proj-neutro)"><th scope="row" class="bv-proj-item" style="padding-left:${8 + nv * 16}px">${bt}${esc(x.nome)}${x.info ? ' ' + info(x.info, x.nome) : ''}</th>`;
      for (const m of M) {
        const v0 = x.vals[m], t = v0 === null ? '–' : fmt[f](v0);
        const mr = ehReal(d, m) ? ' bv-proj-mreal' : '', neg = v0 < -0.004 ? ' bv-proj-neg' : '', pos = x.tipo === 'tot' && v0 > 0.004 ? ' bv-proj-pos' : '';
        if (ehReal(d, m) && FX && FX[m] && (x.pai || x.tipo === 'linha' || x.memo)) {
          // realizado: o detalhe fica na linha do grupo, com os lançamentos da DRE do Financeiro
          if (x.pai) { h += `<td class="bv-num${mr}" title="Mês realizado: o detalhe está na linha de cima, com os lançamentos do Bling">·</td>`; continue; }
          const cod = x.memo || x.id.slice(4), lanc = ((cx ? FINCX_DET : FIN_DET) || {})[m + '|' + cod] || [];
          const ORIG = cx
            ? { receita_bruta: 'Vendas que entraram no caixa no mês: pedidos pagos na hora (Shopify, PDV à vista) pela data do pedido e vendas a prazo pela data do recebimento. A lista pedido a pedido está no Financeiro, visão Caixa (clique no valor).', cupons: 'Fica em zero: o cupom já vem descontado do que entra.', taxas_pagamento: 'Fica em zero: a Vindi retém a taxa no repasse.', cmv: 'Compras de produção e embalagens pagas no mês:' }
            : { receita_bruta: 'Pedidos do Bling no mês (sem bonificações), a preço cheio, antes dos cupons.', cmv: 'Unidades vendidas no mês × custo real de cada produto (fichas técnicas e compras).', taxas_pagamento: 'Taxas da Vindi retidas nos repasses do mês.', cupons: 'Descontos de cupom nos pedidos do mês.', das: 'DAS do mês (lançado no Bling ou estimado pelo painel).' };
          const p = lanc.slice(0, 40).map((r) => [[String(r.data || '').slice(8, 10) + '/' + String(r.data || '').slice(5, 7), r.contraparte, r.descricao].filter(Boolean).join(' · '), Number(r.valor) || 0, 'brl']);
          if (lanc.length > 40) p.push([`+ ${lanc.length - 40} lançamentos menores`, lanc.slice(40).reduce((s, r) => s + (Number(r.valor) || 0), 0), 'brl']);
          const calc = { t: x.nome, s: rotMes(m) + ' · realizado' + (cx ? ' · caixa' : ''), v: v0, fmt: f, f: (cx ? 'Mês realizado: mesmo valor da DRE de caixa do Financeiro (cada conta na data em que foi paga ou recebida). ' : 'Mês realizado: mesmo valor da DRE do Financeiro (competência: cada conta no mês a que se refere; Meta Ads pelo gasto real). ') + (ORIG[cod] || (lanc.length ? 'Lançamentos do Bling que formam a linha:' : '')), p: p.length ? p : [[x.nome, v0, f]] };
          h += `<td class="bv-num${neg}${mr}" data-calc="${esc(JSON.stringify(calc))}">${v0 === null ? '–' : fmt[f](v0)}</td>`;
          continue;
        }
        if (x.k && ((res.__det || {})[x.k] || {})[m]) { h += `<td data-det="${esc(x.k)}|${m}" tabindex="0" title="Clique para ver a conta" class="bv-num bv-proj-clic${neg}${pos}${mr}">${t}</td>`; continue; }
        // grupo: cada linha com a conta dela logo abaixo (unidades, preço, frete), para ver de onde vem cada valor
        const detDe = (y) => (y.k && ((res.__det || {})[y.k] || {})[m]) || null;
        const partes = x.grupo ? x.filhos.flatMap((y) => { const o = detDe(y); return Math.abs(y.vals[m] || 0) < 0.005 ? [] : [[y.nome, y.vals[m], 'brl'], ...(o ? o.p.map(([r, v0, f0]) => [r, v0, f0 || 'brl', 1]) : [])]; }) : x.soma ? x.soma.map((c) => [por[c] ? por[c].nome : c, por[c] ? por[c].vals[m] : 0, 'brl'])
          : x.tipo === 'pct' ? [['Lucro líquido', por['dre:lucro_liquido'].vals[m], 'brl'], ['÷ receita bruta', por['dre:receita_bruta'].vals[m], 'brl']] : [[x.nome, v0, f]];
        const calc = { t: x.nome, s: rotMes(m), v: v0, fmt: f, f: x.grupo ? 'Soma das linhas deste grupo. Abaixo de cada linha, a conta dela (quantidades, preços e fretes).' : x.soma ? 'Soma das linhas da DRE acima (custos já negativos).' : x.tipo === 'pct' ? 'Lucro líquido ÷ receita bruta.' : (x.info || ''), p: partes.filter((p) => p[1] !== null && Math.abs(p[1]) > 0.004) };
        const pc = pctSub(x, v0, por[basePct(x)].vals[m]); if (pc) calc.p.push(...pc.p);
        h += `<td class="bv-num${neg}${pos}${mr}" data-calc="${esc(JSON.stringify(calc))}">${t}${pc ? pc.h : ''}</td>`;
      }
      {
        let t, calc;
        if (x.tipo === 'pct') {
          const rb = P12.reduce((s, m) => s + por['dre:receita_bruta'].vals[m], 0), ro = P12.reduce((s, m) => s + por['dre:lucro_liquido'].vals[m], 0); t = rb > 0.5 ? ro / rb : null;
          calc = { t: x.nome, s: 'Total ' + rotP12, v: t, fmt: 'pct', f: 'Lucro líquido dos ' + P12.length + ' meses ÷ receita bruta dos ' + P12.length + ' meses.', p: [['Lucro líquido', ro, 'brl'], ['÷ receita bruta', rb, 'brl']] };
        } else if (!x.semTot) {
          t = P12.reduce((s, m) => s + (x.vals[m] || 0), 0);
          calc = { t: x.nome, s: 'Total ' + rotP12, v: t, fmt: f, f: 'Soma dos ' + P12.length + ' meses (um ano cheio, de ' + rotP12 + '). Clique em cada mês para ver a conta do mês.' + (x.pai && FX && P12.some((m) => ehReal(d, m) && FX[m]) ? ' Os meses realizados ficam de fora deste detalhe: neles, só a linha do grupo, que vem da DRE do Financeiro.' : ''), p: P12.map((m) => [rotMes(m) + (ehReal(d, m) ? ' (realizado)' : ''), x.vals[m] || 0, f]).filter((p) => Math.abs(p[1]) > 0.004) };
        } else t = null;
        const pcT = t === null || x.tipo === 'pct' ? null : pctSub(x, t, P12.reduce((s, m) => s + (por[basePct(x)].vals[m] || 0), 0)); if (pcT) calc.p.push(...pcT.p);
        h += t === null ? '<td class="bv-num bv-proj-tot">·</td>' : `<td class="bv-num bv-proj-tot${t < -0.004 ? ' bv-proj-neg' : ''}" data-calc="${esc(JSON.stringify(calc))}">${fmt[f](t)}${pcT ? pcT.h : ''}</td>`;
      }
      h += '</tr>';
    }
    return h + '</tbody>';
  }

  function premissas() {
    const ed = editando;
    return PARAM.filter(([k]) => d.param[k] !== undefined).map(([k, nome, f, txt]) => {
      const val = Number(d.param[k] || 0);
      const shown = f === 'pct' ? nf2.format(val * 100).replace(/,00$/, '') + (ed ? '' : '%') : f === 'brl' ? (ed ? String(val).replace('.', ',') : 'R$ ' + nf2.format(val)) : String(val).replace('.', ',');
      return `<div class="bv-proj-p"><dt>${esc(nome)} ${info(txt, nome)}</dt><dd>${ed ? `<input class="bv-proj-in" inputmode="decimal" data-p="${k}" data-f="${f}" value="${esc(shown)}" aria-label="${esc(nome)}">` : esc(shown)}</dd></div>`;
    }).join('');
  }

  function resumo() {
    const res = calcular(d), M = d.meses, ult = M[M.length - 1];
    const minSaldo = M.reduce((a, m) => (res.saldo_fim[m] < a.v ? { v: res.saldo_fim[m], m } : a), { v: Infinity, m: null });
    const primeiroPositivo = M.find((m) => res.liquido[m] > 0.005 && v(d.entradas.aportes, m) === 0);
    const kpi = (rot, val, txt) => `<div class="bv-kpi"><span class="bv-kpi-label">${rot} ${info(txt, rot)}</span><span class="bv-kpi-val">${val}</span></div>`;
    return kpi('Saldo final em ' + rotMes(ult), BV.brl0(res.saldo_fim[ult]), 'Saldo de caixa no último mês da projeção.')
      + kpi('Menor saldo', minSaldo.m ? BV.brl0(minSaldo.v) + ' <small>' + rotMes(minSaldo.m) + '</small>' : '—', 'O mês em que o caixa fica mais apertado.')
      + (d.param.meta_faturamento
        ? kpi('Faturamento até ' + rotMes(mesMeta()), BV.brl0(res.fat_acum[mesMeta()]) + ' <small>' + nf0.format((res.fat_acum[mesMeta()] / d.param.meta_faturamento) * 100) + '% da meta de ' + BV.curto(d.param.meta_faturamento) + '</small>', 'Soma do faturamento (pedidos de e-commerce e PDV) desde o primeiro mês da projeção até o mês da meta, realizados e projetados, contra a meta de faturamento acumulado das premissas.')
        : kpi('Receita bruta total', BV.brl0(M.reduce((s, m) => s + res.fat[m], 0)), 'Soma da receita bruta (faturamento) de todos os meses da projeção.'))
      + kpi('1º mês com lucro sem aporte', primeiroPositivo ? rotMes(primeiroPositivo) : '—', 'Primeiro mês com resultado líquido positivo e sem aporte de sócios.');
  }

  // mês em que a meta de faturamento acumulado fecha (param meta_ate); sem ele, o último mês
  const mesMeta = () => (d.param.meta_ate && d.meses.includes(d.param.meta_ate) ? d.param.meta_ate : d.meses[d.meses.length - 1]);
  function metaBarra() {
    const meta = Number(d.param.meta_faturamento || 0); if (!meta) return '';
    const res = calcular(d), ate = mesMeta(), M = d.meses.filter((m) => m <= ate);
    const feito = M.filter((m) => ehReal(d, m)).reduce((s, m) => s + res.fat[m], 0);
    const total = M.reduce((s, m) => s + res.fat[m], 0);
    const pf = Math.min(100, (feito / meta) * 100), pt = Math.min(100, (total / meta) * 100);
    return `<div class="bv-proj-meta"><div class="bv-proj-meta-cab"><span>Meta de faturamento até ${rotMes(ate)}: <b>${BV.brl0(meta)}</b></span><span>realizado <b>${BV.brl0(feito)}</b> · projetado até ${rotMes(ate)} <b>${BV.brl0(total)}</b> (${nf0.format((total / meta) * 100)}%)</span></div>
      <div class="bv-proj-meta-trk" role="img" aria-label="Realizado ${nf0.format(pf)}% e projetado ${nf0.format(pt)}% da meta"><div class="bv-proj-meta-proj" style="width:${pt}%"></div><div class="bv-proj-meta-feito" style="width:${pf}%"></div></div></div>`;
  }

  function graficoCresc(box) {
    if (!box || !window.d3) return;
    const d3 = window.d3, res = calcular(d), M = d.meses;
    const W = Math.max(320, box.clientWidth || 600), H = cheio === 'graf' ? 330 : 230, mg = { t: 26, r: 14, b: 26, l: 44 };
    const x = d3.scalePoint().domain(M).range([mg.l, W - mg.r]).padding(0.4);
    const max = d3.max(M, (m) => Math.max(res.rec_ecom[m] || 0, res.rec_pdv[m] || 0)) || 1;
    const y = d3.scaleLinear().domain([0, max * 1.18]).nice().range([H - mg.b, mg.t]);
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('class', 'bv-proj-svg').attr('role', 'img').attr('aria-label', 'Receita do e-commerce e do PDV por mês, com o crescimento mês a mês');
    svg.append('g').attr('class', 'bv-proj-eixo').attr('transform', `translate(${mg.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - mg.l - mg.r)).tickFormat((t) => (t === 0 ? '0' : nf0.format(t / 1000) + ' mil'))).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'bv-proj-eixo').attr('transform', `translate(0,${H - mg.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(rotMes)).call((g) => g.select('.domain').remove());
    for (const [k, gk, cor, dy] of [['rec_ecom', 'cresc_ecom', 'var(--bv-perf)', -9], ['rec_pdv', 'cresc_pdv', 'var(--bv-pdv)', 16]]) {
      const pts = M.map((m) => ({ m, v: res[k][m] || 0, g: (res[gk] || {})[m] }));
      svg.append('path').datum(pts).attr('fill', 'none').attr('stroke', cor).attr('stroke-width', 2.5).attr('d', d3.line().x((p) => x(p.m)).y((p) => y(p.v)));
      for (const p of pts) {
        svg.append('circle').attr('cx', x(p.m)).attr('cy', y(p.v)).attr('r', 3.2).attr('fill', cor).attr('opacity', ehReal(d, p.m) ? 1 : 0.75)
          .append('title').text(`${rotMes(p.m)}: ${BV.brl0(p.v)}${p.g == null ? '' : ` (${p.g >= 0 ? '+' : ''}${nf0.format(p.g * 100)}%)`}`);
        if (p.g != null) svg.append('text').attr('class', 'bv-proj-rot bv-proj-pct').attr('x', x(p.m)).attr('y', y(p.v) + dy).attr('text-anchor', 'middle').attr('fill', p.g >= 0 ? '#4fb377' : '#d0504a')
          .text(`${p.g >= 0 ? '+' : ''}${nf0.format(p.g * 100)}%`);
      }
    }
    box.replaceChildren(svg.node());
  }

  function grafico(box) {
    if (!box || !window.d3) return;
    const d3 = window.d3, res = calcular(d), M = d.meses;
    const W = Math.max(320, box.clientWidth || 600), H = cheio === 'graf' ? 330 : 230, mg = { t: 22, r: 8, b: 26, l: 44 };
    const dados = M.map((m) => ({ m, e: Math.max(0, res.rec_ecom[m]), p: Math.max(0, res.rec_pdv[m]), s: res.saldo_fim[m], real: ehReal(d, m) }));
    const x = d3.scaleBand().domain(M).range([mg.l, W - mg.r]).padding(0.28);
    const max = d3.max(dados, (o) => Math.max(o.e + o.p, o.s)) || 1, min = Math.min(0, d3.min(dados, (o) => o.s));
    const y = d3.scaleLinear().domain([min, max * 1.12]).nice().range([H - mg.b, mg.t]);
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('class', 'bv-proj-svg').attr('role', 'img')
      .attr('aria-label', 'Faturamento por mês, e-commerce e PDV, e saldo de caixa');
    svg.append('g').attr('class', 'bv-proj-eixo').attr('transform', `translate(${mg.l},0)`)
      .call(d3.axisLeft(y).ticks(5).tickSize(-(W - mg.l - mg.r)).tickFormat((v) => (v === 0 ? '0' : nf0.format(v / 1000) + ' mil')))
      .call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'bv-proj-eixo').attr('transform', `translate(0,${H - mg.b})`)
      .call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(rotMes)).call((g) => g.select('.domain').remove());
    const g = svg.append('g');
    for (const o of dados) {
      const op = o.real ? 1 : 0.5;
      g.append('rect').attr('x', x(o.m)).attr('width', x.bandwidth()).attr('y', y(o.e)).attr('height', y(0) - y(o.e)).attr('rx', 2).attr('fill', 'var(--bv-perf)').attr('opacity', op);
      g.append('rect').attr('x', x(o.m)).attr('width', x.bandwidth()).attr('y', y(o.e + o.p)).attr('height', y(o.e) - y(o.e + o.p)).attr('rx', 2).attr('fill', 'var(--bv-pdv)').attr('opacity', op);
      g.append('text').attr('class', 'bv-proj-rot').attr('x', x(o.m) + x.bandwidth() / 2).attr('y', y(o.e + o.p) - 5).attr('text-anchor', 'middle').text(nf0.format((o.e + o.p) / 1000) + 'k');
      g.append('title').text(`${rotMes(o.m)}${o.real ? ' (realizado)' : ''}: e-commerce ${BV.brl0(o.e)}, PDV ${BV.brl0(o.p)}, saldo ${BV.brl0(o.s)}`);
    }
    const linha = d3.line().x((o) => x(o.m) + x.bandwidth() / 2).y((o) => y(o.s)).curve(d3.curveMonotoneX);
    svg.append('path').datum(dados).attr('fill', 'none').attr('stroke', '#3f9a63').attr('stroke-width', 2.5).attr('d', linha);
    svg.append('g').selectAll('circle').data(dados).join('circle').attr('cx', (o) => x(o.m) + x.bandwidth() / 2).attr('cy', (o) => y(o.s)).attr('r', 3.2)
      .attr('fill', (o) => (o.s < 0 ? '#d0504a' : '#3f9a63')).append('title').text((o) => `Saldo de caixa em ${rotMes(o.m)}: ${BV.brl0(o.s)}`);
    box.replaceChildren(svg.node());
  }

  function montar(el) {
    const sit = !podeEditar() ? '<p class="bv-note">Para editar a projeção, entre no site do painel com perfil financeiro ou admin.</p>'
      : editando ? `<div class="bv-ctrls"><button type="button" class="dash-button bv-proj-salvar" data-acao="salvar"${!sujo || salvando ? ' disabled' : ''}>${salvando ? 'Salvando…' : 'Salvar'}</button><button type="button" class="dash-button" data-acao="descartar">${sujo ? 'Descartar mudanças' : 'Sair da edição'}</button><button type="button" class="dash-button" data-acao="mes">+ Mês no fim</button></div>`
        : '<div class="bv-ctrls"><button type="button" class="dash-button" data-acao="editar">Editar projeção</button></div>';
    const escolha = lista.length > 1 ? `<div class="bv-proj-escolha" role="radiogroup" aria-label="Qual projeção">${lista.map((p) =>
      `<button type="button" role="radio" aria-checked="${p.id === base.id}" class="bv-proj-opt" data-proj="${esc(p.id)}"${editando ? ' disabled' : ''}>${esc(p.nome)}</button>`).join('')}</div>` : '';
    el.innerHTML = `${escolha}
      <div class="bv-row"><div class="bv-central-tit"><h2 class="bv-h2">Projeção</h2>
        <p class="bv-note">${esc((base && base.nome) || '')}${base && base.atualizado_em ? ' · salva em ' + new Date(base.atualizado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) + (base.atualizado_por ? ' por ' + esc(base.atualizado_por) : '') : ''}</p></div>${sit}</div>
      ${msg ? `<p class="bv-proj-msg" role="status">${esc(msg)}</p>` : ''}
      <div class="bv-kpis bv-proj-kpis">${resumo()}</div>
      <div class="bv-card bv-proj-grafcard${clsCheio('graf')}">
        <div class="bv-proj-tabtopo"><span class="bv-eyebrow">Gráficos da projeção</span>${btCheio('graf')}</div>
        <div class="bv-row"><span class="bv-eyebrow">Faturamento por mês e saldo de caixa ${info('Barras: faturamento do mês (e-commerce + PDV). Cheias nos meses realizados, claras nos projetados. Linha verde: saldo final de caixa no fim de cada mês.', 'o gráfico da projeção')}</span>
          <ul class="bv-legend bv-proj-leg"><li><span class="bv-sw" style="background:var(--bv-perf)"></span>E-commerce</li><li><span class="bv-sw" style="background:var(--bv-pdv)"></span>PDV</li><li><span class="bv-sw bv-proj-sw-linha"></span>Saldo de caixa</li><li><span class="bv-sw bv-proj-sw-proj"></span>Projetado</li></ul></div>
        <div class="bv-proj-graf"></div>
        ${metaBarra()}
        <div class="bv-row" style="margin-top:12px"><span class="bv-eyebrow">Crescimento por canal, mês a mês ${info('Receita de cada canal no mês, com o crescimento em relação ao mês anterior em cima de cada ponto.', 'o crescimento por canal')}</span>
          <ul class="bv-legend bv-proj-leg"><li><span class="bv-sw" style="background:var(--bv-perf)"></span>E-commerce</li><li><span class="bv-sw" style="background:var(--bv-pdv)"></span>PDV</li></ul></div>
        <div class="bv-proj-graf2"></div>
      </div>
      <div class="bv-card bv-proj-tabcard${clsCheio('tab')}">
        <div class="bv-proj-tabtopo"><span class="bv-eyebrow">Tabela da projeção${cheio === 'tab' ? ' · ' + esc((base && base.nome) || '') : ''}</span>
          <span class="bv-proj-topo-bts"><button type="button" class="dash-button" data-acao="abrir-tudo">▸ Abrir ou fechar todas as camadas</button>
          ${btCheio('tab')}</span></div>
        <div class="bv-tw bv-proj-tw"><table class="bv-table bv-proj-tab">${tabela()}</table></div>
        <p class="bv-note"><b>Esta tabela é de caixa:</b> entradas pela data em que o dinheiro entra (PDV a prazo, e-commerce em 7 dias) e saídas pela data de pagamento (produção paga antes da venda, parcelas de fornecedor). O resultado por competência está na linha "Lucro por competência (DRE)". Valores em reais. ${editando ? 'Digite nas células claras; saídas viram negativas sozinhas. O resto é calculado.' : 'Linhas com fundo claro são premissas digitadas; as demais são calculadas a partir delas.'} As linhas "realizado" mostram o que aconteceu nos meses que já têm dados no Bling e no Meta, com a diferença em relação ao projetado. Os totais de unidades e valores somam os meses do ano; o saldo final mostra o último mês do ano.</p></div>
      <div class="bv-card bv-proj-tabcard${clsCheio('dre')}">
        <div class="bv-proj-tabtopo"><span class="bv-eyebrow">Projeção em formato de DRE (${dreVis === 'caixa' ? 'caixa' : 'competência'}) ${dreVis === 'caixa'
          ? info('As mesmas linhas da DRE de competência, com cada valor no mês em que o dinheiro entra ou sai: vendas pelo recebimento (já sem cupons e sem a taxa da Vindi), compras de produção e embalagens no lugar do CPV, Meta Ads pela fatura do cartão. Embaixo do lucro, fora do resultado, os aportes e as devoluções de empréstimo, que fecham com a variação do caixa. Nos meses realizados, os valores são os da DRE de caixa do Financeiro. Clique em ▸ para abrir cada linha e em qualquer valor para ver a conta.', 'a DRE de caixa da projeção')
          : info('As mesmas linhas da DRE do Financeiro, com a projeção: vendas pelo mês do pedido, CPV do que foi vendido, despesas do mês a que se referem (Meta Ads pelo investimento do mês, não pela fatura do cartão). Compras de produção e embalagem não entram (viram CPV quando o produto é vendido), nem aportes e empréstimos. Nos meses realizados, os valores são os da DRE do Financeiro (lançamentos do Bling pela competência e Meta Ads pelo gasto real); clique no valor para ver os lançamentos. Clique em ▸ para abrir o detalhe de cada linha e em qualquer valor para ver a conta.', 'a DRE da projeção')}</span>
          <div class="bv-proj-escolha bv-proj-dre-vis" role="radiogroup" aria-label="Visão da DRE da projeção">
            <button type="button" role="radio" class="bv-proj-opt" data-dre-vis="competencia" aria-checked="${dreVis !== 'caixa'}">Competência</button>
            <button type="button" role="radio" class="bv-proj-opt" data-dre-vis="caixa" aria-checked="${dreVis === 'caixa'}">Caixa</button></div>${btCheio('dre')}</div>
        <div class="bv-tw bv-proj-tw"><table class="bv-table bv-proj-tab bv-proj-dre">${dreTabela()}</table></div>
        <p class="bv-note">${dreVis === 'caixa'
          ? 'Visão de caixa: nos meses projetados, a "Variação do caixa no mês" é o mesmo "Resultado líquido" da tabela de caixa acima. Nos realizados, vem da DRE de caixa do Financeiro (contas pela data de pagamento). A diferença para a competência está em quando cada valor entra: produção paga antes da venda, PDV a prazo e a fatura do cartão do Meta no mês seguinte.'
          : 'O resultado operacional é o mesmo da linha "Lucro por competência" da tabela de caixa. A diferença para o caixa está na linha "Efeito de caixa": produção paga antes da venda e PDV a prazo.'}</p></div>
      ${usoAporte()}
      <div class="bv-card${clsCheio('premissas')}"><div class="bv-proj-tabtopo"><span class="bv-eyebrow">Premissas fixas (aba Parâmetros)</span>${btCheio('premissas')}</div><dl class="bv-proj-ps">${premissas()}</dl></div>`;
  }

  // aporte reservado para pagar as produções: tudo o que forma o CPV (fábrica, insumos e embalagens) sai dele, mês a mês
  function usoAporte() {
    const A = d && d.param && d.param.aporte_producao;
    if (!A || !A.valor) return '';
    const res = calcular(d), M = d.meses.filter((m) => m >= (A.desde || d.meses[0]));
    if (!M.length) return '';
    const comp = aporteModo !== 'caixa';
    const P = d.param, F = fornDe(P), cu = Number(P.custo_unidade) || 1, fp = 1 + perdaDe(P);
    const GR = [['Industrialização (Favo de Mel)', 'Fábrica'], ['Recheios e coberturas (Happy Frost)', 'Recheios e coberturas'], ['Caseinato de cálcio (Doremus)', 'Caseinato'], ['Outros insumos e frete dos insumos', 'Outros insumos'], ...(comp ? [] : [['Bling', 'Já lançado no Bling']])];
    const grupoDe = (rot) => (rot.startsWith('Bling:') ? 'Bling' : rot.split(' · ')[0]);
    // competência: o CPV do que é vendido e bonificado no mês, dividido entre fábrica, insumos e embalagens pelo custo de cada um por unidade
    const somaPartes = F.partes.reduce((a, p) => a + p[2], 0);
    const pesos = [...F.partes.map((p) => [p[1], p[2] * (p[3] === 'compra' ? fp : 1), p[2], p[3] === 'compra']), ['Embalagens', Math.max(0, cu - somaPartes) * fp, Math.max(0, cu - somaPartes), true]];
    const somaPesos = pesos.reduce((a, x) => a + x[1], 0) || 1;
    let saldo = Number(A.valor), acabou = null;
    const linhas = M.map((m) => {
      const g = {}; let emb = 0, detE = null, semGrupo = 0;
      if (comp) {
        const cpv = (res.cpv_comp || {})[m] || 0, un = (res.cpv_un || {})[m] || 0;
        for (const [nome, w, base, perde] of pesos) {
          const x = cpv * w / somaPesos;
          const p = [['Unidades vendidas e bonificadas no mês', un, 'un'], ['CPV do mês', cpv, 'brl'], [`× peso de ${nome.split(' (')[0].toLowerCase()} no custo (R$ ${nf2.format(base)}/un${perde ? ' + ' + nf0.format((fp - 1) * 100) + '% de perda' : ''} ÷ R$ ${nf2.format(somaPesos)}/un)`, w / somaPesos, 'pct']];
          if (nome === 'Embalagens') { emb = x; detE = { f: 'Parte das embalagens (flowpack, blister, forma, display, caixas) no CPV do mês.', p }; }
          else g[nome] = { v: x, p };
        }
      } else {
        const det = ((res.__det || {})['s:producao'] || {})[m], partes = det ? det.p : [];
        for (const [rot, x] of partes) { const k = grupoDe(rot); (g[k] = g[k] || { v: 0, p: [] }).v += -x; g[k].p.push([rot.replace(/^Bling: /, ''), -x, 'brl']); }
        semGrupo = partes.length ? 0 : -((res['s:producao'] || {})[m] || 0);
        const dE = ((res.__det || {})['s:embalagens'] || {})[m];
        detE = dE ? { f: dE.f, p: dE.p.map(([a, b, c]) => [a, !c || c === 'brl' ? -b : b, c]) } : null;
        emb = -((res['s:embalagens'] || {})[m] || 0);
      }
      const total = Object.values(g).reduce((a, x) => a + x.v, 0) + semGrupo + emb;
      const ini = saldo, usado = Math.min(Math.max(saldo, 0), total); saldo -= usado;
      if (saldo < 0.5 && !acabou && usado > 0) acabou = m;
      return { m, g, emb, detE, total, ini, usado, saldo };
    });
    const rotTot = comp ? 'CPV do mês' : 'CPV pago no mês';
    const cel = (x, calc) => `<td class="bv-num"${calc ? ` data-calc="${esc(JSON.stringify(calc))}"` : ''}>${Math.abs(x) < 0.5 ? '–' : BV.brl0(x)}</td>`;
    const fG = comp ? 'Parte deste item no CPV do mês (competência: o custo do que foi vendido e bonificado no mês).' : 'Parcelas que vencem no mês, de cada produção (programada ou sugerida).';
    const corpo = linhas.map((o) => `<tr><th scope="row">${rotMes(o.m)}</th>
      ${GR.map(([k, nome]) => cel((o.g[k] || {}).v || 0, o.g[k] ? { t: nome, s: rotMes(o.m), v: o.g[k].v, f: fG, p: o.g[k].p } : null)).join('')}
      ${cel(o.emb, o.detE ? { t: 'Embalagens', s: rotMes(o.m), v: o.emb, f: o.detE.f, p: o.detE.p } : null)}
      ${cel(o.total, { t: rotTot, s: rotMes(o.m), v: o.total, f: comp ? 'Unidades vendidas e bonificadas no mês × custo por unidade, com a perda de produção. É o CPV do lucro por competência.' : 'Fábrica + insumos + embalagens que saem do caixa no mês.', p: [...GR.filter(([k]) => o.g[k]).map(([k, nome]) => [nome, o.g[k].v, 'brl']), ['Embalagens', o.emb, 'brl']] })}
      ${cel(o.usado, { t: 'Coberto pelo aporte', s: rotMes(o.m), v: o.usado, f: 'O menor entre o ' + rotTot + ' e o que sobra do aporte.', p: [[rotTot, o.total, 'brl'], ['Saldo do aporte no começo do mês', o.ini, 'brl']] })}
      ${cel(o.total - o.usado, { t: 'Coberto pela operação', s: rotMes(o.m), v: o.total - o.usado, f: rotTot + ' − parte coberta pelo aporte.', p: [[rotTot, o.total, 'brl'], ['− coberto pelo aporte', -o.usado, 'brl']] })}
      ${cel(o.saldo, { t: 'Saldo do aporte', s: rotMes(o.m), v: o.saldo, f: 'Saldo do começo do mês − coberto pelo aporte.', p: [['Saldo no começo do mês', o.ini, 'brl'], ['− coberto pelo aporte', -o.usado, 'brl']] })}</tr>`).join('');
    const tot = (f) => linhas.reduce((a, o) => a + f(o), 0);
    const bt = (modo, rot) => `<button type="button" class="dash-button" data-acao="aporte-modo" data-modo="${modo}" aria-pressed="${aporteModo === modo || (modo === 'competencia' && comp)}">${rot}</button>`;
    return `<div class="bv-card${clsCheio('aporte')}"><div class="bv-row"><span class="bv-eyebrow">Aporte de ${BV.brl0(A.valor)} diluído no CPV ${info('O aporte dos sócios de ' + rotMes(A.desde) + ' fica reservado para tudo o que forma o CPV: industrialização da Favo de Mel, recheios e coberturas, caseinato, outros insumos e embalagens. Por competência, o aporte cobre o custo do que é vendido e bonificado em cada mês. Por caixa, cobre as parcelas que vencem em cada mês (a produção é paga antes da venda). O investidor não aporta tudo de uma vez: a partir de ' + rotMes(A.desde) + ' ele paga, mês a mês, as parcelas de produção e embalagens que vencem (visão por caixa), até completar o valor. Esses pagamentos entram na linha de aportes da tabela.', 'Aporte diluído no CPV')}</span>
        <div class="bv-ctrls">${bt('competencia', 'Por competência')}${bt('caixa', 'Por caixa')}${btCheio('aporte')}</div></div>
      <p class="bv-note">${comp ? 'Competência: CPV do que é vendido e bonificado em cada mês.' : 'Caixa: parcelas de fábrica, insumos e embalagens que vencem em cada mês.'} ${acabou ? `O aporte cobre o CPV de ${rotMes(M[0])} até <b>${rotMes(acabou)}</b>; depois, a operação cobre.` : `Até ${rotMes(M[M.length - 1])} o aporte cobre todo o CPV e sobram <b>${BV.brl0(saldo)}</b>.`} ${comp ? "CPV" : "CPV pago"} no período: ${BV.brl0(tot((o) => o.total))}.</p>
      <div class="bv-tw"><table class="bv-table bv-aporte-tab"><thead><tr><th>Mês</th>${GR.map(([, n]) => `<th class="bv-num">${esc(n)}</th>`).join('')}<th class="bv-num">Embalagens</th><th class="bv-num">${rotTot}</th><th class="bv-num">Coberto pelo aporte</th><th class="bv-num">Coberto pela operação</th><th class="bv-num">Saldo do aporte</th></tr></thead>
      <tbody>${corpo}<tr class="bv-tot"><th scope="row">Total</th>${GR.map(([k]) => cel(tot((o) => (o.g[k] || {}).v || 0))).join('')}${cel(tot((o) => o.emb))}${cel(tot((o) => o.total))}${cel(tot((o) => o.usado))}${cel(tot((o) => o.total - o.usado))}<td class="bv-num">${BV.brl0(saldo)}</td></tr></tbody></table></div></div>`;
  }

  function aplicarInput(inp) {
    const n = num(inp.value);
    if (!isFinite(n)) { inp.classList.add('bv-proj-erro'); return false; }
    inp.classList.remove('bv-proj-erro');
    if (inp.dataset.fat) {
      const m = inp.dataset.m, atual = calcular(d).fat[m] || 0, alvo = Math.max(0, n);
      const E = d.entradas, anunc = d.saidas.find((s) => s.id === 'anuncios');
      if (atual > 0.5) {
        const k = alvo / atual;
        for (const key of ['caixas_m', 'caixas_org', 'org_receita', 'pdv_receita']) if (E[key]) E[key][m] = v(E[key], m) * k;
        if (anunc && anunc.valores) anunc.valores[m] = v(anunc.valores, m) * k;
      } else {
        // mês zerado: põe tudo como venda orgânica no site
        if (E.org_receita) E.org_receita[m] = alvo;
        else (E.caixas_org = E.caixas_org || {})[m] = alvo / ((d.param.preco_ecom || 1) * 12 * (1 - v(E.desconto_ecom, m)));
      }
    } else if (inp.dataset.p) { d.param[inp.dataset.p] = inp.dataset.f === 'pct' ? n / 100 : n; }
    else if (inp.dataset.e) {
      const k = inp.dataset.e, x = ENT[k][1] === 'pct' ? n / 100 : (SINAL[k] || 1) < 0 ? -Math.abs(n) : n;
      (d.entradas[k] = d.entradas[k] || {})[inp.dataset.m] = x;
    } else if (inp.dataset.s) {
      const s = d.saidas.find((o) => o.id === inp.dataset.s); (s.valores = s.valores || {})[inp.dataset.m] = -Math.abs(n);
    }
    sujo = true; return true;
  }

  let el0 = null;
  const redesenhar = () => {
    if (!el0) return;
    const foco = document.activeElement && el0.contains(document.activeElement) ? document.activeElement : null;
    const chave = foco && (foco.dataset.p || (foco.dataset.e || foco.dataset.s || foco.dataset.nome || (foco.dataset.fat ? 'fat' : '')) + '|' + (foco.dataset.m || ''));
    const scroll = el0.querySelector('.bv-proj-tw') ? el0.querySelector('.bv-proj-tw').scrollLeft : 0;
    montar(el0);
    try { grafico(el0.querySelector('.bv-proj-graf')); } catch (e) { console.error('grafico projecao', e); }
    try { graficoCresc(el0.querySelector('.bv-proj-graf2')); } catch (e) { console.error('grafico crescimento', e); }
    const tw = el0.querySelector('.bv-proj-tw'); if (tw) tw.scrollLeft = scroll;
    if (chave) {
      const alvo = [...el0.querySelectorAll('input')].find((i) => (i.dataset.p || (i.dataset.e || i.dataset.s || i.dataset.nome || (i.dataset.fat ? 'fat' : '')) + '|' + (i.dataset.m || '')) === chave);
      if (alvo) alvo.focus();
    }
  };

  async function salvar() {
    salvando = true; msg = ''; redesenhar();
    const { data, error } = await window.bvSupabase.rpc('projecao_salvar', { p_id: base.id, p_dados: d, p_base: base.atualizado_em });
    salvando = false;
    if (error) { msg = 'Não salvou: ' + (window.bvTraduz ? window.bvTraduz(error) : error.message); redesenhar(); return; }
    base = { ...base, dados: clone(d), atualizado_em: data, atualizado_por: window.bvEu && window.bvEu.email };
    lista = lista.map((p) => (p.id === base.id ? base : p));
    sujo = false; editando = false; msg = 'Projeção salva.'; redesenhar();
  }

  function ligar(el) {
    if (el.dataset.ligado) return; el.dataset.ligado = '1';
    el.addEventListener('change', (ev) => {
      const t = ev.target;
      if (t.matches('.bv-proj-in')) { if (aplicarInput(t)) redesenhar(); }
      else if (t.matches('.bv-proj-nome')) { const s = d.saidas.find((o) => o.id === t.dataset.nome); if (s && t.value.trim()) { s.nome = t.value.trim(); sujo = true; redesenhar(); } }
    });
    el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); ev.target.blur(); } });
    el.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b || b.classList.contains('bv-info')) return;
      if (b.dataset.dreVis) { dreVis = b.dataset.dreVis; try { localStorage.setItem('bv_proj_dre_vis', dreVis); } catch (e) { /* sem armazenamento */ } redesenhar(); return; }
      const a = b.dataset.acao;
      if (b.dataset.tg) { const id = b.dataset.tg; if (abertos.has(id)) abertos.delete(id); else abertos.add(id); salvarAbertos(); redesenhar(); return; }
      if (a === 'abrir-tudo') { const tem = (arvore.ultimo || arvore(d)).filter((L) => L.temFilhos).map((L) => L.id); const todos = tem.every((id) => abertos.has(id)); abertos = todos ? new Set() : new Set(tem); salvarAbertos(); redesenhar(); return; }
      if (a === 'editar') { editando = true; msg = ''; redesenhar(); }
      else if (a === 'descartar') { d = preparar(clone(base.dados)); sujo = false; editando = false; msg = ''; redesenhar(); }
      else if (a === 'salvar') salvar();
      else if (a === 'expandir') { const alvo = b.dataset.alvo || 'tab'; cheio = cheio === alvo ? null : alvo; document.body.classList.toggle('bv-proj-travado', !!cheio); redesenhar(); }
      else if (a === 'aporte-modo') { aporteModo = b.dataset.modo; redesenhar(); }
      else if (a === 'mes') {
        const u = d.meses[d.meses.length - 1], dt = new Date(+u.slice(0, 4), +u.slice(5, 7), 1);
        const novo = dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
        d.meses.push(novo);
        for (const k of Object.keys(d.entradas)) d.entradas[k][novo] = v(d.entradas[k], u) * (k === 'aportes' ? 0 : 1);
        for (const s of d.saidas) if (s.valores) s.valores[novo] = v(s.valores, u);
        sujo = true; redesenhar();
      } else if (b.dataset.del) {
        const s = d.saidas.find((o) => o.id === b.dataset.del);
        if (s && confirm(`Apagar a linha "${s.nome}" da projeção? Só vale depois de salvar.`)) { d.saidas = d.saidas.filter((o) => o !== s); sujo = true; redesenhar(); }
      } else if (b.hasAttribute('data-add-saida')) {
        const nome = prompt('Nome da nova linha de saída (ex.: Mandaê frete):');
        if (nome && nome.trim()) {
          d.saidas.push({ id: 'n' + Date.now().toString(36), nome: nome.trim(), valores: Object.fromEntries(d.meses.map((m) => [m, 0])) });
          sujo = true; redesenhar();
        }
      }
    });
    window.addEventListener('beforeunload', (ev) => { if (sujo) { ev.preventDefault(); ev.returnValue = ''; } });
  }

  dash.draw('projecao', (el) => {
    el0 = el;
    const s = dash.data('projecao');
    if (s.status !== 'ok') {
      el.innerHTML = '<h2 class="bv-h2">Projeção</h2><p class="bv-note">' + (s.status === 'loading' ? 'Carregando a projeção…'
        : s.status === 'declined' ? 'A projeção não foi liberada para o seu perfil (só financeiro e admin).' : 'Não foi possível carregar a projeção.') + '</p>';
      return;
    }
    // a mais nova primeiro (a projeção da planilha, "base", fica por último)
    lista = [...s.data].sort((a, b) => (a.id === 'base') - (b.id === 'base') || String(a.id).localeCompare(String(b.id)));
    const linha = lista.find((r) => r.id === (base ? base.id : atualId)) || lista[0];
    if (!linha) { el.innerHTML = '<h2 class="bv-h2">Projeção</h2><p class="bv-note">Nenhuma projeção salva.</p>'; return; }
    ligar(el);
    const sr = dash.data('projecao_real');
    const novoReal = sr.status === 'ok' ? sr.data : null;
    let mudouReal = novoReal !== realVisto;
    if (mudouReal) { realVisto = novoReal; real = novoReal ? Object.fromEntries(novoReal.map((r) => [r.mes, r])) : null; }
    const se = dash.data('estoque'), novoEst = se.status === 'ok' ? se.data : null;
    if (novoEst !== ESTOQUE) { ESTOQUE = novoEst; mudouReal = true; }
    if (lerProducao()) mudouReal = true;
    if (lerFin()) mudouReal = true;
    // não refaz a tela enquanto a pessoa edita, nem quando os mesmos dados chegam de novo
    if (base && (editando || sujo || base.atualizado_em === linha.atualizado_em) && el.querySelector('.bv-proj-tab')) {
      if (mudouReal && !editando) redesenhar();
      return;
    }
    base = linha; d = preparar(clone(linha.dados));
    redesenhar();
  });
  // para conferência no console: calcula uma projeção qualquer (dados no formato da tabela projecao)
  window.bvProjCalc = (dd) => calcular(preparar(clone(dd)));
  // memória de cálculo: clicar num valor abre o painel com a conta que formou o número
  let painelDet = null;
  const fmtDet = (x, f) => (f === 'txt' ? esc(x) : x === null || x === undefined || !isFinite(x) ? '–'
    : f === 'brl' ? 'R$ ' + nf2.format(x) : f === 'pct' ? nf2.format(x * 100) + '%' : f === 'x' ? nf2.format(x) + '×' : f === 'un' ? nf0.format(x) : f === 'dec' ? nf1.format(x) : nf2.format(x));
  function abrirDetalhe(chave, m) {
    if (!d) return;
    const res = calcular(d);
    let nome = chave, f = 'brl', txt = '', partes = [], contas = null, valor = null;
    if (chave.startsWith('e:')) {
      const e = chave.slice(2), def = ENT[e] || [e, 'brl', ''];
      nome = def[0]; f = def[1]; valor = v(d.entradas[e], m) * (SINAL[e] || 1);
      txt = (ehReal(d, m) ? 'Realizado no mês. ' : 'Premissa digitada na projeção. ') + def[2];
      partes = [['Valor', valor, f]];
      if (e === 'aportes' && APORTES && m <= hojeSP().slice(0, 7)) {
        const cs = APORTES.filter((x) => x.mes === m);
        txt = 'Contas a receber do Bling nas categorias Aporte de Capital e Empréstimo de sócios, pela data do recebimento. Até o mês atual o painel usa sempre o que está no Bling.';
        partes = cs.map((x) => [`${BV.data(String(x.data).slice(0, 10))} · ${x.contato || ''} · ${x.historico || ''}${x.categoria === 'Empréstimo de sócios' ? ' (empréstimo)' : ''}`, Number(x.valor), 'brl']);
        if (!partes.length) partes = [['Nenhum aporte no Bling neste mês', 0, 'brl']];
      }
      const dtE = ((res.__det || {})[chave] || {})[m];
      if (dtE) { txt = dtE.f; partes = dtE.p; }
    } else {
      // nome da linha: tabela de caixa; senão, a DRE da projeção (CPV, produto bonificado, tipos de cupom)
      const L = LINHAS(d).find((x) => x.k === chave) || dreLinhas(res).find((x) => x.k === chave) || dreLinhas(res, 'caixa').find((x) => x.k === chave) || {};
      nome = L.nome || chave; f = L.f || 'brl'; valor = (res[chave] || {})[m];
      const dt = ((res.__det || {})[chave] || {})[m];
      if (dt) { txt = dt.f; partes = dt.p; contas = dt.contas || null; } else txt = L.info || '';
    }
    if (!painelDet) {
      painelDet = document.createElement('aside'); painelDet.className = 'bv-proj-det'; painelDet.setAttribute('role', 'dialog'); painelDet.setAttribute('aria-label', 'Memória de cálculo');
      document.body.append(painelDet);
      painelDet.addEventListener('click', (ev) => { if (ev.target.closest('[data-det-fechar]')) fecharDetalhe(); });
    }
    let lista = '';
    if (contas) {
      const sc = dash.data('projecao_saidas_contas');
      if (sc.status === 'ok') {
        const cs = sc.data.filter((c) => c.mes === m && c.linha === contas);
        lista = cs.length ? `<table class="bv-table bv-proj-det-tab"><thead><tr><th>Data</th><th>Conta no Bling</th><th class="bv-num">Valor</th></tr></thead><tbody>${cs.map((c) =>
          `<tr><td>${BV.data(c.data)}</td><td>${esc(c.contato || '')}<span class="bv-est-forn">${esc(c.historico || '')}${c.em_aberto ? ' · em aberto' : ''} · ${esc(c.categoria || 'sem categoria')}</span></td><td class="bv-num">${fmtDet(-Number(c.valor), 'brl')}</td></tr>`).join('')}</tbody></table>`
          : '<p class="bv-note">Nenhuma conta do Bling nesta linha no mês.</p>';
      } else lista = `<p class="bv-note">${sc.status === 'loading' ? 'Carregando as contas do Bling…' : 'As contas do Bling não foram liberadas para o seu perfil.'}</p>`;
    }
    const corpo = partes.length ? `<table class="bv-table bv-proj-det-tab"><tbody>${partes.map(([rot, x, ff]) => `<tr><td>${esc(rot)}</td><td class="bv-num">${fmtDet(x, ff || 'brl')}</td></tr>`).join('')}
      <tr class="bv-tot"><th scope="row">= ${esc(nome)}</th><td class="bv-num">${fmtDet(valor, f === 'pct' || f === 'x' || f === 'un' || f === 'dec' || f === 'dec2' ? f : 'brl')}</td></tr></tbody></table>` : '';
    painelDet.innerHTML = `<div class="bv-proj-det-cab"><div><span class="bv-eyebrow">${rotMes(m)}${ehReal(d, m) ? ' · realizado' : ''}</span><h3 class="bv-h4">${esc(nome)}</h3></div>
      <button type="button" class="bv-proj-det-x" data-det-fechar aria-label="Fechar">×</button></div>
      <p class="bv-proj-det-f">${esc(txt)}</p>${corpo}${lista}
      ${!partes.length && !lista ? `<p class="bv-note">Valor do mês: <b>${fmtDet(valor, f)}</b></p>` : ''}`;
    painelDet.hidden = false;
    painelDet.querySelector('[data-det-fechar]').focus();
  }
  function fecharDetalhe() { if (painelDet) painelDet.hidden = true; document.querySelectorAll('.bv-proj-clic.bv-sel').forEach((x) => x.classList.remove('bv-sel')); }
  document.addEventListener('click', (ev) => {
    const td = ev.target.closest && ev.target.closest('#projecao td[data-det]');
    if (!td || ev.target.closest('.bv-info, input')) return;
    document.querySelectorAll('.bv-proj-clic.bv-sel').forEach((x) => x.classList.remove('bv-sel')); td.classList.add('bv-sel');
    const [k, m] = td.dataset.det.split('|'); abrirDetalhe(k, m);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && painelDet && !painelDet.hidden) { fecharDetalhe(); return; }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches && ev.target.matches('#projecao td[data-det]')) { ev.preventDefault(); ev.target.click(); }
  });
  // balão do ⓘ solto na página: a tabela tem coluna fixa e rolagem própria, que escondiam o balão
  let balao = null;
  const mostrarBalao = (btn) => {
    const pop = btn.querySelector('.bv-info-pop'); if (!pop) return;
    if (!balao) { balao = document.createElement('div'); balao.className = 'bv-proj-balao'; balao.setAttribute('role', 'tooltip'); document.body.append(balao); }
    balao.textContent = pop.textContent; balao.hidden = false;
    const r = btn.getBoundingClientRect(), w = Math.min(320, window.innerWidth - 24);
    balao.style.width = w + 'px';
    balao.style.left = Math.max(12, Math.min(r.left - 6, window.innerWidth - w - 12)) + 'px';
    const h = balao.offsetHeight, embaixo = r.bottom + 6 + h < window.innerHeight;
    balao.style.top = (embaixo ? r.bottom + 6 : Math.max(8, r.top - 6 - h)) + 'px';
  };
  const esconderBalao = () => { if (balao) balao.hidden = true; };
  const doProj = (e) => e && e.closest && e.closest('#projecao .bv-info, #plano-bonif .bv-info, #estoque .bv-info');
  document.addEventListener('mouseover', (ev) => { const b = doProj(ev.target); if (b) mostrarBalao(b); else if (balao && !balao.hidden) esconderBalao(); });
  document.addEventListener('focusin', (ev) => { const b = doProj(ev.target); if (b) mostrarBalao(b); });
  document.addEventListener('focusout', (ev) => { if (doProj(ev.target)) esconderBalao(); });
  document.addEventListener('scroll', esconderBalao, true);
  // troca entre as projeções salvas (antiga da planilha e a nova)
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-proj]'); if (!b || !el0 || !el0.contains(b) || editando) return;
    const alvo = lista.find((p) => p.id === b.dataset.proj); if (!alvo || (base && alvo.id === base.id)) return;
    base = alvo; d = preparar(clone(alvo.dados)); msg = ''; atualId = alvo.id;
    try { localStorage.setItem('bv_projecao', alvo.id); } catch (e) { /* sem armazenamento */ }
    redesenhar();
  });

  /* ---------- Regime tributário: Simples × Lucro Real (2027) ----------
     Usa a projeção nova (os mesmos números da aba Projeção) e refaz os impostos de cada mês em cinco cenários.
     Premissas em TRIB0 (podem ser trocadas em param.trib da projeção). Todo valor abre a conta ao clicar. */
  const TRIB0 = {
    ano: '2027', cbs: 0.105, icms_b2c: 0.18, icms_b2b: 0.12, icms_cred: 0.12, cred_share: 0.9, desconto: 0.105,
    das_cbs: 0.14, hibrido_desde: '2027-07', inss_pl: 0.20, enc_sal: 0.278, contab_extra: 1000, pres_ir: 0.08 * 0.15 + 0.12 * 0.09,
  };
  const TRIB_TXT = [
    ['cbs', 'CBS + IBS na nota', 'pct', 'CBS de 10,4% + IBS de 0,1% em 2027 (Resolução do Senado nº 61/2026). Vai por fora do preço: quem é do regime regular destaca na nota e o cliente do regime regular toma o crédito.'],
    ['desconto', 'Desconto pedido pelas grandes redes ao Simples', 'pct', 'Desconto que redes do Lucro Real pedem a fornecedor do Simples, porque não conseguem o crédito cheio da CBS. Aplicado às grandes redes e ao distribuidor.'],
    ['das_cbs', 'Parte do DAS que vira CBS', 'pct', 'Parte do DAS (Anexo II) que hoje é PIS e Cofins (11,51% + 2,49%). No Simples, é só esse pedaço que o cliente consegue de crédito. No Simples híbrido, sai do DAS e a CBS passa a ser paga por fora.'],
    ['hibrido_desde', 'Simples híbrido a partir de', 'mes', 'A opção de pagar CBS e IBS por fora do DAS é feita em março e vale a partir de julho (a janela de setembro, para o 1º semestre, já fechou).'],
    ['icms_b2c', 'ICMS na venda ao consumidor', 'pct', 'Fora do Simples. 18% dentro de SP (a Bëlvor está em Barueri); para outros estados, 12% + diferencial de alíquota do destino, que dá perto disso.'],
    ['icms_b2b', 'ICMS na venda a PDVs', 'pct', 'Fora do Simples. 12% interestadual: a maior parte dos PDVs está fora de SP. Dentro de SP seria 18%.'],
    ['icms_cred', 'Crédito de ICMS sobre as compras', 'pct', 'Fora do Simples. Crédito sobre a produção (fábrica e insumos), como na planilha do contador.'],
    ['cred_share', 'Compras com crédito cheio de CBS', 'pct', 'Parte das compras de produção que vem de fornecedores fora do Simples (Favo de Mel, Happy Frost, Doremus, Aplinova, Shinoda). Embalagens e frete vêm do Simples e dão pouco crédito.'],
    ['inss_pl', 'INSS patronal sobre pró-labore', 'pct', 'Fora do Simples a empresa paga 20% sobre o pró-labore. No Simples (Anexo II) esse INSS já está no DAS.'],
    ['enc_sal', 'Encargos sobre salários', 'pct', 'Fora do Simples: INSS 20% + RAT e terceiros (cerca de 7,8%). FGTS fica de fora porque existe nos dois regimes.'],
    ['contab_extra', 'Contabilidade a mais por mês', 'brl', 'Estimativa do custo a mais de contabilidade e obrigações fiscais fora do Simples (SPED, apuração de ICMS e CBS). Confirmar com o contador.'],
    ['pres_ir', 'IRPJ + CSLL no Lucro Presumido', 'pct', 'Lucro Presumido: 8% da receita × IRPJ 15% + 12% da receita × CSLL 9% = 2,28% da receita, com ou sem lucro.'],
  ];
  const CEN = [
    ['A', 'Simples, sem desconto', 'var(--bv-org)', 'Como hoje: tudo no DAS. Só vale se as grandes redes aceitarem comprar sem o crédito da CBS.'],
    ['B', 'Simples + desconto às redes', 'var(--bv-pdv)', 'Fica no Simples e dá o desconto pedido às grandes redes e ao distribuidor (o resto dos clientes segue igual).'],
    ['C', 'Simples híbrido (CBS por fora a partir de jul)', 'var(--bv-infl)', 'Até junho, igual ao B. A partir de julho, paga CBS e IBS por fora do DAS: as redes tomam crédito cheio e não precisam de desconto; ICMS, IR e INSS seguem no DAS.'],
    ['D', 'Lucro Real', 'var(--bv-perf)', 'Sai do Simples em janeiro: ICMS e CBS no regime regular (com créditos das compras), IRPJ e CSLL sobre o lucro do ano, INSS patronal sobre a folha. Redes e distribuidor sem desconto.'],
    ['E', 'Lucro Presumido', 'var(--bv-ecom)', 'Igual ao Lucro Real no ICMS, na CBS e no INSS, mas o IRPJ e a CSLL são 2,28% da receita, tenha lucro ou não.'],
  ];
  function cenariosTrib(d, res) {
    const T = { ...TRIB0, ...((d.param || {}).trib || {}) };
    const M = d.meses.filter((m) => m.startsWith(T.ano));
    const g = (k, m) => Number(((res[k] || {})[m]) || 0);
    const k = T.cbs / (1 + T.cbs);
    const L = M.map((m) => {
      const b2c = g('rec_ecom', m) + g('cupom', m);
      const lojas = res.rec_lojas ? g('rec_lojas', m) : g('rec_pdv', m), redes = g('rec_redes', m), dist = g('rec_dist', m);
      const receita = b2c + lojas + redes + dist, b2bReal = redes + dist;
      const das = -g('das', m), aliq = receita > 0 ? das / receita : 0;
      const cpv = Math.abs(g('cpv_comp', m)), lucroS = g('res_comp', m);
      const pl = -g('s:prolabore', m), sal = -g('s:pessoal', m);
      const desc = T.desconto * b2bReal, dasB = das - aliq * desc;
      const icmsDeb = T.icms_b2c * b2c + T.icms_b2b * (lojas + b2bReal), icmsCred = T.icms_cred * cpv, icms = icmsDeb - icmsCred;
      const cbsAbs = k * (b2c + lojas), cbsCred = k * T.cred_share * cpv, cbs = cbsAbs - cbsCred;
      const enc = T.inss_pl * pl + T.enc_sal * sal;
      const baseLucro = lucroS + das - icms - cbs - enc - T.contab_extra;
      const hib = m >= T.hibrido_desde;
      const dasC = hib ? das * (1 - T.das_cbs) : dasB, cbsC = hib ? cbs : 0, descC = hib ? 0 : desc;
      const o = { m, b2c, lojas, redes, dist, receita, b2bReal, das, aliq, cpv, lucroS, pl, sal, desc, dasB, icmsDeb, icmsCred, icms, cbsAbs, cbsCred, cbs, enc, baseLucro, hib, dasC, cbsC, descC };
      o.irPres = T.pres_ir * receita;
      o.custo = { A: das, B: dasB + desc, C: dasC + cbsC + descC };
      o.lucro = { A: lucroS, B: lucroS - (o.custo.B - das), C: lucroS - (o.custo.C - das) };
      return o;
    });
    // IRPJ e CSLL do Lucro Real: apuração anual (prejuízo de um mês compensa o lucro de outro), dividida pelos meses com lucro
    const base = L.reduce((s, o) => s + o.baseLucro, 0), n = L.length;
    const irpj = 0.15 * Math.max(0, base) + 0.10 * Math.max(0, base - 20000 * n), csll = 0.09 * Math.max(0, base);
    const pos = L.reduce((s, o) => s + Math.max(0, o.baseLucro), 0);
    L.forEach((o) => {
      o.irReal = pos > 0 ? (irpj + csll) * Math.max(0, o.baseLucro) / pos : 0;
      o.custo.D = o.icms + o.cbs + o.enc + T.contab_extra + o.irReal; o.lucro.D = o.lucroS + o.das - o.custo.D;
      o.custo.E = o.icms + o.cbs + o.enc + T.contab_extra + o.irPres; o.lucro.E = o.lucroS + o.das - o.custo.E;
    });
    const tot = (f) => L.reduce((s, o) => s + f(o), 0);
    const soma = {}; for (const [c] of CEN) soma[c] = { custo: tot((o) => o.custo[c]), lucro: tot((o) => o.lucro[c]) };
    return { T, L, irpj, csll, base, soma, receita: tot((o) => o.receita), b2bReal: tot((o) => o.b2bReal) };
  }
  // memória de cálculo de cada célula (custo e lucro de cada cenário no mês)
  function memoTrib(R, o, c, tipo) {
    const T = R.T, s = rotMes(o.m), k = T.cbs / (1 + T.cbs);
    const base = [['Lucro por competência no Simples (aba Projeção)', o.lucroS, 'brl'], ['+ DAS do mês (sai do cálculo)', o.das, 'brl']];
    let p, f;
    if (c === 'A') { f = 'DAS do mês, como na aba Projeção: alíquota efetiva × receita.'; p = [['Receita do mês', o.receita, 'brl'], ['× alíquota efetiva do DAS', o.aliq, 'pct'], ['= DAS', o.das, 'brl']]; }
    else if (c === 'B') { f = 'DAS sobre a receita com desconto + o desconto dado às grandes redes e ao distribuidor.'; p = [['Grandes redes + distribuidor', o.b2bReal, 'brl'], ['× desconto pedido', T.desconto, 'pct'], ['= desconto', o.desc, 'brl'], ['DAS sobre a receita menor', o.dasB, 'brl'], ['= imposto + desconto', o.custo.B, 'brl']]; }
    else if (c === 'C') {
      f = o.hib ? 'Simples híbrido: DAS sem a parte de PIS e Cofins + CBS por fora. Redes sem desconto (tomam o crédito cheio).' : 'Antes de ' + rotMes(T.hibrido_desde) + ' o híbrido ainda não vale: igual ao cenário B.';
      p = o.hib ? [['DAS do mês', o.das, 'brl'], ['× (1 − parte do DAS que vira CBS)', 1 - T.das_cbs, 'pct'], ['= DAS sem PIS e Cofins', o.dasC, 'brl'],
        ['CBS embutida nas vendas ao consumidor e às lojas (preço final mantido)', o.cbsAbs, 'brl'], ['− crédito de CBS das compras', -o.cbsCred, 'brl'], ['= CBS a pagar que fica com a Bëlvor', o.cbsC, 'brl'], ['= total', o.custo.C, 'brl']]
        : [['Desconto às redes', o.desc, 'brl'], ['DAS sobre a receita menor', o.dasB, 'brl'], ['= total', o.custo.C, 'brl']];
    } else {
      f = (c === 'D' ? 'Lucro Real' : 'Lucro Presumido') + ': ICMS e CBS do regime regular (com créditos), INSS patronal, contabilidade a mais e ' + (c === 'D' ? 'IRPJ e CSLL sobre o lucro do ano, divididos pelos meses com lucro.' : 'IRPJ e CSLL de 2,28% da receita.');
      p = [['ICMS das vendas ao consumidor', T.icms_b2c * o.b2c, 'brl'], ['+ ICMS das vendas a PDVs', T.icms_b2b * (o.lojas + o.b2bReal), 'brl'], ['− crédito de ICMS das compras', -o.icmsCred, 'brl'],
        ['+ CBS embutida no preço ao consumidor e às lojas', o.cbsAbs, 'brl'], ['− crédito de CBS das compras', -o.cbsCred, 'brl'],
        ['+ INSS patronal sobre pró-labore e salários', o.enc, 'brl'], ['+ contabilidade a mais', T.contab_extra, 'brl'],
        [c === 'D' ? '+ IRPJ e CSLL (parte do mês no ano)' : '+ IRPJ e CSLL presumidos (2,28% da receita)', c === 'D' ? o.irReal : o.irPres, 'brl'], ['= total', o.custo[c], 'brl']];
    }
    if (tipo === 'lucro') return { t: 'Lucro · ' + CEN.find((x) => x[0] === c)[1], s, v: o.lucro[c], fmt: 'brl', f: 'Lucro do mês neste cenário: lucro do Simples + DAS − impostos e custos do cenário.', p: [...base, ['− impostos e custos do cenário', -o.custo[c], 'brl'], ...p.map(([a, b, x]) => ['   ' + a, b, x])] };
    return { t: 'Impostos e custos · ' + CEN.find((x) => x[0] === c)[1], s, v: o.custo[c], fmt: 'brl', f, p };
  }
  function graficoTrib(box, R) {
    if (!box || !window.d3) return;
    const d3 = window.d3, W = Math.max(320, box.clientWidth || 600), H = 240, mg = { t: 16, r: 10, b: 26, l: 58 };
    const ser = CEN.map(([c, nome, cor]) => { let a = 0; return { c, nome, cor, pts: R.L.map((o) => ({ m: o.m, v: (a += o.lucro[c]) })) }; });
    const todos = ser.flatMap((s) => s.pts.map((p) => p.v));
    const x = d3.scalePoint().domain(R.L.map((o) => o.m)).range([mg.l, W - mg.r]).padding(0.3);
    const y = d3.scaleLinear().domain([Math.min(0, d3.min(todos)), Math.max(0, d3.max(todos))]).nice().range([H - mg.b, mg.t]);
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('class', 'bv-proj-svg').attr('role', 'img').attr('aria-label', 'Lucro acumulado do ano em cada cenário tributário');
    svg.append('g').attr('class', 'bv-proj-eixo').attr('transform', `translate(${mg.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - mg.l - mg.r)).tickFormat((t) => BV.brl0(t))).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'bv-proj-eixo').attr('transform', `translate(0,${H - mg.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(rotMes)).call((g) => g.select('.domain').remove());
    const ln = d3.line().x((p) => x(p.m)).y((p) => y(p.v));
    for (const s of ser) {
      svg.append('path').attr('d', ln(s.pts)).attr('fill', 'none').attr('stroke', s.cor).attr('stroke-width', 2.5);
      for (const p of s.pts) svg.append('circle').attr('cx', x(p.m)).attr('cy', y(p.v)).attr('r', 3).attr('fill', s.cor).append('title').text(`${s.nome} · até ${rotMes(p.m)}: ${BV.brl0(p.v)}`);
    }
    box.replaceChildren(svg.node());
  }
  let tribAberto = false, tribVer = null, tribRes = null;
  dash.draw('regime-trib', (el) => {
    const s = dash.data('projecao');
    if (s.status !== 'ok') { el.innerHTML = '<p class="bv-note">' + (s.status === 'loading' ? 'Carregando a projeção…' : 'A análise tributária usa a projeção, que não foi liberada para o seu perfil.') + '</p>'; return; }
    const linha = s.data.find((r) => r.id === 'nova');
    if (!linha) { el.innerHTML = '<p class="bv-note">Sem projeção nova para analisar.</p>'; return; }
    if (tribVer !== String(linha.atualizado_em)) {
      try {
        // os cenários partem do Simples sem híbrido; o mês em que a projeção liga o híbrido vira o início do cenário C
        const raw = typeof linha.dados === 'string' ? JSON.parse(linha.dados) : linha.dados, hibE = (raw.entradas || {}).simples_hibrido || {};
        const hibDesde = Object.keys(hibE).sort().find((m) => Number(hibE[m]) >= 0.5) || null;
        const d0 = clone(raw); if (d0.entradas) delete d0.entradas.simples_hibrido;
        const dd = preparar(d0); if (hibDesde) dd.param = { ...dd.param, trib: { ...((dd.param || {}).trib || {}), hibrido_desde: hibDesde } };
        tribRes = { d: dd, hibDesde, R: cenariosTrib(dd, calcular(dd)) };
      } catch (e) { console.error('regime-trib', e); tribRes = null; }
      tribVer = String(linha.atualizado_em);
    }
    const tit = '<h3 class="bv-h3">Regime tributário 2027: Simples ou Lucro Real? ' + info('Refaz os impostos da projeção nova em cinco cenários: Simples como hoje, Simples dando o desconto da CBS às grandes redes, Simples híbrido (CBS por fora a partir de julho), Lucro Real e Lucro Presumido. Mesmas vendas, custos e despesas da aba Projeção; muda só o que é imposto, desconto e encargo.', 'Regime tributário 2027') + '</h3>';
    if (!el.dataset.ligado) { el.dataset.ligado = '1'; el.addEventListener('click', (ev) => { if (ev.target.closest('[data-trib-bt]')) { tribAberto = !tribAberto; desenharTrib(el); } }); }
    desenharTrib(el);
    function desenharTrib(box) {
      const bt = `<button type="button" class="bv-an-chip" data-trib-bt aria-expanded="${tribAberto}">${tribAberto ? 'Fechar a análise' : 'Ver a análise tributária'}</button>`;
      if (!tribAberto || !tribRes) { box.innerHTML = tit + bt + (tribRes ? '' : '<p class="bv-note">Não foi possível calcular os cenários.</p>'); return; }
      const R = tribRes.R, T = R.T, ini = rotMes(R.L[0].m), fim = rotMes(R.L[R.L.length - 1].m);
      const cel = (calc, neg) => `<td class="bv-num${(neg ?? calc.v < -0.004) ? ' bv-proj-neg' : ''}" data-calc="${esc(JSON.stringify(calc))}">${calc.fmt === 'pct' ? nf1.format(calc.v * 100) + '%' : calc.dec ? 'R$ ' + nf2.format(calc.v) : BV.brl0(calc.v)}</td>`;
      const melhor = CEN.reduce((a, x) => (R.soma[x[0]].lucro > R.soma[a[0]].lucro ? x : a), CEN[0]);
      const kpis = CEN.map(([c, nome, cor, txt]) => {
        const so = R.soma[c], dif = so.lucro - R.soma.A.lucro;
        const calc = { t: 'Lucro ' + ini + ' a ' + fim + ' · ' + nome, s: T.ano, v: so.lucro, fmt: 'brl', f: 'Soma do lucro dos meses neste cenário.', p: R.L.map((o) => [rotMes(o.m), o.lucro[c], 'brl']) };
        return `<div class="bv-kpi"${c === melhor[0] ? ' style="outline:2px solid currentColor"' : ''}><span class="bv-kpi-label"><span class="bv-sw" style="background:${cor}"></span> ${esc(nome)} ${info(txt, nome)}</span>
          <span class="bv-kpi-val" data-calc="${esc(JSON.stringify(calc))}">${BV.brl0(so.lucro)}</span>
          <span class="bv-kpi-sub">impostos e custos: ${BV.brl0(so.custo)}${c === 'A' ? '' : ` · ${dif >= 0 ? '+' : '−'}${BV.brl0(Math.abs(dif))} vs. hoje`}</span></div>`;
      }).join('');
      const cab = '<tr><th scope="col">Mês</th>' + CEN.map(([c, nome]) => `<th scope="col" class="bv-num">${esc(nome)}</th>`).join('') + '</tr>';
      const corpo = (tipo) => R.L.map((o) => `<tr><th scope="row">${rotMes(o.m)}</th>${CEN.map(([c]) => cel(memoTrib(R, o, c, tipo))).join('')}</tr>`).join('')
        + `<tr class="bv-proj-tot"><th scope="row">Total</th>${CEN.map(([c, nome]) => cel({ t: (tipo === 'lucro' ? 'Lucro' : 'Impostos e custos') + ' · ' + nome, s: ini + ' a ' + fim, v: R.soma[c][tipo], fmt: 'brl', f: 'Soma dos meses.', p: R.L.map((o) => [rotMes(o.m), tipo === 'lucro' ? o.lucro[c] : o.custo[c], 'brl']) })).join('')}</tr>`;
      // por unidade: uma unidade vendida a grande rede e uma no e-commerce
      const P = tribRes.d.param || {}, aliqMed = R.receita > 0 ? R.soma.A.custo / R.receita : 0, kc = T.cbs / (1 + T.cbs);
      const pr = Number(P.preco_redes || 8.7), cpvP = Number(P.cpv_pdv || P.custo_unidade || 0), pe = Number(P.preco_ecom || 15), cpvE = Number(P.cpv_ecom || P.custo_unidade || 0);
      const credUn = (cpv) => T.icms_cred * cpv + kc * T.cred_share * cpv;
      const un = [
        ['Grande rede (R$ ' + nf2.format(pr) + ')', [
          ['A', pr - aliqMed * pr - cpvP, [['Preço às redes', pr, 'brl'], ['− DAS (alíquota média do ano)', -aliqMed * pr, 'brl'], ['− CPV do PDV', -cpvP, 'brl']]],
          ['B', pr * (1 - T.desconto) * (1 - aliqMed) - cpvP, [['Preço às redes', pr, 'brl'], ['− desconto da CBS', -pr * T.desconto, 'brl'], ['− DAS sobre o preço com desconto', -pr * (1 - T.desconto) * aliqMed, 'brl'], ['− CPV do PDV', -cpvP, 'brl']]],
          ['D', pr - T.icms_b2b * pr + credUn(cpvP) - cpvP, [['Preço às redes (a CBS vai por fora e a rede toma o crédito)', pr, 'brl'], ['− ICMS da venda', -T.icms_b2b * pr, 'brl'], ['+ créditos de ICMS e CBS do custo', credUn(cpvP), 'brl'], ['− CPV do PDV', -cpvP, 'brl'], ['(IRPJ e CSLL ficam no lucro do ano)', 0, 'brl']]]]],
        ['E-commerce (R$ ' + nf2.format(pe) + ')', [
          ['A', pe - aliqMed * pe - cpvE, [['Preço no site', pe, 'brl'], ['− DAS (alíquota média do ano)', -aliqMed * pe, 'brl'], ['− CPV da caixa de e-commerce', -cpvE, 'brl']]],
          ['B', pe - aliqMed * pe - cpvE, [['Igual ao Simples: o desconto é só para as redes', pe - aliqMed * pe - cpvE, 'brl']]],
          ['D', pe - T.icms_b2c * pe - kc * pe + credUn(cpvE) - cpvE, [['Preço no site (preço final mantido)', pe, 'brl'], ['− ICMS da venda', -T.icms_b2c * pe, 'brl'], ['− CBS embutida no preço', -kc * pe, 'brl'], ['+ créditos de ICMS e CBS do custo', credUn(cpvE), 'brl'], ['− CPV da caixa de e-commerce', -cpvE, 'brl']]]]],
      ];
      const nomeC = (c) => CEN.find((x) => x[0] === c)[1];
      const linhasUn = un.map(([rot, cs]) => `<tr><th scope="row">${esc(rot)}</th>${cs.map(([c, v, p]) => cel({ t: 'Margem por unidade · ' + rot, s: nomeC(c), v, fmt: 'brl', dec: 1, f: 'Preço − impostos − custo do produto, por unidade (antes das despesas fixas).', p })).join('')}</tr>`).join('');
      const margA = un[0][1][0][1], precoMin = (margA + cpvP) / ((1 - T.desconto) * (1 - aliqMed));
      const precoCalc = { t: 'Preço às redes para dar o desconto sem perder margem', s: 'Simples', v: precoMin, fmt: 'brl', f: '(margem de hoje + CPV) ÷ ((1 − desconto) × (1 − alíquota do DAS)).', p: [['Margem por unidade hoje (Simples, sem desconto)', margA, 'brl'], ['+ CPV do PDV', cpvP, 'brl'], ['÷ (1 − desconto)', 1 - T.desconto, 'pct'], ['÷ (1 − alíquota média do DAS)', 1 - aliqMed, 'pct']] };
      const prem = TRIB_TXT.map(([kk, nome, f, txt]) => `<tr><th scope="row">${esc(nome)} ${info(txt, nome)}</th><td class="bv-num">${f === 'pct' ? nf2.format(T[kk] * 100) + '%' : f === 'brl' ? BV.brl0(T[kk]) : rotMes(T[kk])}</td></tr>`).join('');
      const irCalc = { t: 'IRPJ e CSLL do Lucro Real no ano', s: ini + ' a ' + fim, v: R.irpj + R.csll, fmt: 'brl', f: 'Lucro do ano no regime regular (antes de IRPJ e CSLL) × 15% + 10% sobre o que passa de R$ 20 mil por mês + CSLL 9%.', p: [['Lucro antes de IRPJ e CSLL', R.base, 'brl'], ['IRPJ 15% + adicional', R.irpj, 'brl'], ['CSLL 9%', R.csll, 'brl']] };
      box.innerHTML = tit + bt + `
        <p class="bv-note"><b>Decisão de 18/12:</b> ficar no Simples e passar ao Simples híbrido quando as grandes contas exigirem o crédito cheio da CBS. Na projeção, o híbrido está ${tribRes.hibDesde ? `ligado a partir de ${rotMes(tribRes.hibDesde)}` : 'desligado'} (linha Simples híbrido ligado, na seção de impostos). Às redes que pedirem o desconto, a tabela é R\$ 9,72 com 10,5% de desconto.</p>
        <h4 class="bv-h4">Gatilho: grandes contas na receita ${info('Grandes redes + distribuidor ÷ receita do mês. Até uns 30%, o Simples (com a tabela de R$ 9,72 ou o híbrido) ganha do Lucro Real. Acima disso, vale refazer a conta do Lucro Real com o contador.', 'Gatilho')}</h4>
        <div class="bv-tw"><table class="bv-table"><tr><th scope="col">Mês</th>${R.L.map((o) => `<th scope="col" class="bv-num">${rotMes(o.m)}</th>`).join('')}</tr><tr><th scope="row">Redes + distribuidor (% da receita)</th>${R.L.map((o) => cel({ t: 'Grandes contas na receita', s: rotMes(o.m), v: o.receita > 0 ? o.b2bReal / o.receita : 0, fmt: 'pct', f: 'Receita de grandes redes e distribuidor ÷ receita do mês. Limite para reavaliar o Lucro Real: 30%.', p: [['Grandes redes', o.redes, 'brl'], ['+ distribuidor', o.dist, 'brl'], ['÷ receita do mês', o.receita, 'brl']] }, false)).join('')}</tr></table></div>
        <p class="bv-note">Período: ${ini} a ${fim} (o que a projeção cobre). Mesmas vendas, custos e despesas da aba Projeção; muda só imposto, desconto às redes e encargos. Grandes redes + distribuidor no período: ${BV.brl0(R.b2bReal)} de ${BV.brl0(R.receita)} de receita.</p>
        <div class="bv-kpis">${kpis}</div>
        <h4 class="bv-h4">Lucro acumulado no ano ${info('Soma do lucro mês a mês em cada cenário. Passe o mouse nos pontos para ver o valor.', 'Lucro acumulado')}</h4>
        <div class="bv-chart bv-trib-graf"></div>
        <p class="bv-note">${CEN.map(([, nome, cor]) => `<span class="bv-sw" style="background:${cor}"></span> ${esc(nome)}`).join(' · ')}</p>
        <h4 class="bv-h4">Lucro por mês ${info('Lucro por competência de cada mês em cada cenário. Clique no valor para ver a conta.', 'Lucro por mês')}</h4>
        <div class="bv-tw"><table class="bv-table">${cab}${corpo('lucro')}</table></div>
        <h4 class="bv-h4">Impostos, descontos e encargos por mês ${info('Tudo o que muda entre os cenários: DAS, desconto às redes, ICMS e CBS (já com créditos), INSS patronal, contabilidade a mais e IRPJ/CSLL.', 'Impostos por mês')}</h4>
        <div class="bv-tw"><table class="bv-table">${cab}${corpo('custo')}</table></div>
        <p class="bv-note">IRPJ e CSLL do Lucro Real no período: <b data-calc="${esc(JSON.stringify(irCalc))}">${BV.brl0(irCalc.v)}</b>.</p>
        <h4 class="bv-h4">Margem por unidade ${info('Quanto sobra de cada unidade depois do imposto e do custo do produto, antes das despesas fixas. Mostra onde cada regime ganha: nas redes ou no consumidor final.', 'Margem por unidade')}</h4>
        <div class="bv-tw"><table class="bv-table"><tr><th scope="col">Venda</th><th scope="col" class="bv-num">${esc(nomeC('A'))}</th><th scope="col" class="bv-num">${esc(nomeC('B'))}</th><th scope="col" class="bv-num">${esc(nomeC('D'))}</th></tr>${linhasUn}</table></div>
        <p class="bv-note">Para dar o desconto de ${nf1.format(T.desconto * 100)}% às redes no Simples sem perder margem, o preço às redes teria de ir de ${BV.brl2 ? BV.brl2(pr) : 'R$ ' + nf2.format(pr)} para <b data-calc="${esc(JSON.stringify(precoCalc))}">R$ ${nf2.format(precoMin)}</b>.</p>
        <h4 class="bv-h4">Premissas ${info('Valores usados nas contas. Ficam na projeção e podem ser ajustados com o contador.', 'Premissas')}</h4>
        <div class="bv-tw"><table class="bv-table">${prem}</table></div>`;
      try { graficoTrib(box.querySelector('.bv-trib-graf'), R); } catch (e) { console.error('grafico trib', e); }
    }
  });

  /* ---------- Marketing: plano de produtos para bonificação, por área e mês ----------
     Lê só a parte de bonificações da projeção nova (dataset plano_bonif) e compara com o que
     já saiu (bonif_destino_mes). Mesma conta da aba Projeção. */
  dash.loader('plano_bonif', { description: 'Lê o plano de bonificações da projeção nova (metas de influência, retorno por unidade, eventos, amostras e parcerias).', fn: lerProj });
  const AREAS = [
    ['infl', 'Influenciadores · Instagram', 'var(--bv-infl)', 'Meta de MKT influência ÷ venda com cupom por unidade enviada, menos o que vai para o TikTok. Caixas de e-commerce enviadas da Cadência direto ao creator.'],
    ['tiktok', 'Influenciadores · TikTok', 'var(--bv-proj-saida)', 'Canal irmão do Instagram, aberto em ago/27. Parte dos envios a influenciadores que vai para creators do TikTok: margem apertada e muito envio.'],
    ['eventos', 'Eventos e degustação', 'var(--bv-pdv)', 'Degustação em eventos (caixas fechadas de 48) e o que vai a Curitiba, já sem o que volta para venda.'],
    ['amostras', 'Amostras para PDV', 'var(--bv-org)', 'Amostras para prospectar PDVs novos no mês anterior à entrada: 8 unidades por PDV novo (1 de cada sabor em cerca de 2 pontos visitados).'],
    ['outros', 'Parcerias e outros', 'var(--bv-perf)', 'Brindes, parcerias e degustação dos sócios.'],
    ['audiovisual', 'Sessões audiovisuais', 'var(--bv-ecom)', '30 produtos para cada sessão de fotos e vídeo da Polaris (meses com sessão: 2 meses com e 1 sem).'],
  ];
  function planoBonif(d) {
    const P = d.param || {}, E = d.entradas || {}, R = d.real || {}, real = new Set(d.realizados || []);
    return d.meses.map((m) => {
      const ret = E.infl_retorno && E.infl_retorno[m] !== undefined ? v(E.infl_retorno, m) : Number(P.infl_venda_por_un || 0);
      const manual = E.un_infl_plano && E.un_infl_plano[m] != null;
      const infl = real.has(m) && R[m] && R[m].un_infl != null ? Number(R[m].un_infl) : manual ? v(E.un_infl_plano, m) : ret > 0 ? v(E.meta_infl, m) / ret : 0;
      const tiktok = Math.min(infl, Math.max(0, v(E.un_infl_tiktok, m)));
      const o = { m, real: real.has(m), meta: v(E.meta_infl, m), ret, manual, infl: infl - tiktok, tiktok, eventos: v(E.bonif_eventos, m), amostras: v(E.bonif_amostras, m), outros: v(E.bonif_outros, m), audiovisual: v(E.bonif_audiovisual, m),
        anuncios: -v(d.anuncios || {}, m) };
      o.total = o.infl + o.tiktok + o.eventos + o.amostras + o.outros + o.audiovisual;
      const curitiba = o.total - o.infl - o.tiktok;
      o.custo = (o.infl + o.tiktok) * (P.cpv_ecom || 0) + ((o.infl + o.tiktok) / 12) * (P.frete_envio_infl || 0) + curitiba * ((P.cpv_pdv || 0) + (P.frete_curitiba_un || 0));
      return o;
    });
  }
  function graficoBonif(box, linhas, sel) {
    if (!box || !window.d3) return;
    const d3 = window.d3, W = Math.max(320, box.clientWidth || 600), H = 220, mg = { t: 20, r: 8, b: 26, l: 40 };
    const x = d3.scaleBand().domain(linhas.map((o) => o.m)).range([mg.l, W - mg.r]).padding(0.25);
    const y = d3.scaleLinear().domain([0, (d3.max(linhas, (o) => o.total) || 1) * 1.12]).nice().range([H - mg.b, mg.t]);
    const svg = d3.create('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('class', 'bv-proj-svg').attr('role', 'img').attr('aria-label', 'Unidades de bonificação por área e mês');
    svg.append('g').attr('class', 'bv-proj-eixo').attr('transform', `translate(${mg.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(W - mg.l - mg.r)).tickFormat((t) => nf0.format(t))).call((g) => g.select('.domain').remove());
    svg.append('g').attr('class', 'bv-proj-eixo').attr('transform', `translate(0,${H - mg.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(rotMes)).call((g) => g.select('.domain').remove());
    for (const o of linhas) {
      let base0 = 0;
      for (const [k, nome, cor] of AREAS) {
        const val = o[k]; if (!(val > 0)) continue;
        svg.append('rect').attr('x', x(o.m)).attr('width', x.bandwidth()).attr('y', y(base0 + val)).attr('height', y(base0) - y(base0 + val)).attr('fill', cor).attr('opacity', o.m === sel ? 1 : o.real ? 0.85 : 0.45)
          .append('title').text(`${rotMes(o.m)} · ${nome}: ${nf0.format(val)} un`);
        base0 += val;
      }
      svg.append('text').attr('class', 'bv-proj-rot').attr('x', x(o.m) + x.bandwidth() / 2).attr('y', y(o.total) - 5).attr('text-anchor', 'middle').text(nf0.format(o.total));
    }
    box.replaceChildren(svg.node());
  }
  dash.loader('bonif_sabor_mes', { description: 'Lê as bonificações que já saíram por mês, setor e sabor (Curitiba sem o que voltou).', fn: ({ answer }) => {
    let linhas = answer;
    if (!Array.isArray(answer)) {
      const t = typeof answer === 'string' ? answer : (answer && answer.result);
      const m = typeof t === 'string' && t.match(/<untrusted-data-[\w-]*>\s*(\[[\s\S]*\])\s*<\/untrusted-data-/);
      if (!m) throw new Error(typeof t === 'string' ? t.slice(0, 400) : 'Resposta inesperada do Supabase');
      linhas = JSON.parse(m[1]);
    }
    return linhas.map((r) => ({ ...r, unidades: Number(r.unidades) || 0 }));
  } });

  const SABORES = ['Cookie Choco Peanut', 'Cookie Bueníssimo', 'Brownie Salted Caramel', 'Brownie Milk Gianduia'];
  const SAB_CURTO = { 'Cookie Choco Peanut': 'Choco Peanut', 'Cookie Bueníssimo': 'Bueníssimo', 'Brownie Salted Caramel': 'Salted Caramel', 'Brownie Milk Gianduia': 'Milk Gianduia', Outros: 'Outros' };
  const mesHoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
  let mktMes = null, mktDados = null, mktMsg = '', mktEditando = false;
  const SAIDA_MKT = { conteudo: 'Audiovisual (Polaris)', designer: 'Designer', anuncios: 'Verba de ads (Meta)', eventos: 'Eventos e PR (staff, taxas e estrutura)' };
  try { mktMes = localStorage.getItem('bv_mkt_mes'); } catch (e) { /* sem armazenamento */ }
  const podeEditarMkt = () => !!(window.bvSupabase && window.bvEu && (window.bvEu.papeis || []).some((p) => ['admin', 'financeiro', 'influencia', 'performance'].includes(p)));

  // campos editáveis por setor (o de influenciadores vira correção manual de unidades)
  const CAMPO = { infl: 'un_infl_plano', tiktok: 'un_infl_tiktok', eventos: 'bonif_eventos', amostras: 'bonif_amostras', outros: 'bonif_outros', audiovisual: 'bonif_audiovisual' };

  async function salvarCampo(mes, campo, valor) {
    mktMsg = 'Salvando…'; dash.redesenhar && dash.redesenhar();
    const { error } = await window.bvSupabase.rpc('projecao_mkt_salvar', { p_mes: mes, p_campo: campo, p_valor: valor });
    if (error) { mktMsg = 'Não salvou: ' + (window.bvTraduz ? window.bvTraduz(error) : error.message); }
    else {
      const sd = SAIDA_MKT[campo] && (mktDados.saidas || []).find((x) => x.id === campo);
      if (sd) (sd.valores = sd.valores || {})[mes] = -Math.abs(valor);
      else (mktDados.entradas[campo] = mktDados.entradas[campo] || {})[mes] = valor;
      mktMsg = 'Salvo. A aba Projeção mostra a mudança na próxima vez que a página for carregada.';
    }
    const el = document.querySelector('[data-draw="plano-bonif"]'); if (el) desenharMkt(el);
  }

  function desenharMkt(el) {
    const linhas = planoBonif(mktDados).filter((o) => o.m >= '2026-10');
    const hoje = mesHoje();
    if (!mktMes || !linhas.some((o) => o.m === mktMes)) mktMes = linhas.some((o) => o.m === hoje) ? hoje : linhas[0].m;
    const o = linhas.find((x) => x.m === mktMes);
    const passado = o.m < hoje, atual = o.m === hoje;
    const podeMes = podeEditarMkt() && !o.real && !passado, edita = podeMes && mktEditando;
    const res = mktDados.saidas ? calcular(mktDados) : null;
    const adsMes = res && res.mkt_ads ? res.mkt_ads[o.m] || 0 : o.anuncios;

    // realizado do mês
    const sr = dash.data('bonif_destino_mes'), sm = dash.data('marketing_mes'), ss = dash.data('bonif_sabor_mes'), sc = dash.data('canais_mes');
    const feito = { infl: 0, eventos: 0, outros: 0, total: 0, temDado: false };
    if (sr.status === 'ok') for (const r of sr.data.filter((x) => x.mes === o.m)) {
      const k = r.destino === 'influencia' ? 'infl' : r.destino === 'curitiba' ? 'eventos' : 'outros', u = Number(r.un_usadas) || 0;
      feito[k] += u; feito.total += u; feito.temDado = true;
    }
    const inv = sm.status === 'ok' ? sm.data.find((x) => x.mes === o.m) : null;
    const cupom = sc.status === 'ok' ? (sc.data.find((x) => x.mes === o.m) || {}).cupom_receita : null;

    // KPIs: real nos meses que já passaram, plano nos próximos (no mês atual, os dois)
    const kpi = (rot, val, sub, txt) => `<div class="bv-kpi"><span class="bv-kpi-label">${rot} ${info(txt, rot)}</span><span class="bv-kpi-val">${val}</span><span class="bv-kpi-sub">${sub}</span></div>`;
    const planoInv = res && res.mkt_total ? res.mkt_total[o.m] || 0 : o.custo + o.anuncios;
    const realInv = inv ? Number(inv.investimento_total) || 0 : null;
    const kpis = [
      kpi(passado || o.real ? 'Investido em marketing' : atual ? 'Investido até agora' : 'Investimento previsto',
        passado || o.real || atual ? BV.brl0(realInv || 0) : BV.brl0(planoInv),
        passado || o.real ? (planoInv ? `plano: ${BV.brl0(planoInv)}` : '') : atual ? `plano do mês: ${BV.brl0(planoInv)}` : 'verba total de marketing do plano',
        'Meses passados: Meta Ads (gasto real pela API) + bonificações (produto + envio) + outros gastos de marketing do Bling, como no gráfico abaixo. Meses futuros: anúncios da projeção + custo das bonificações do plano (CPV e fretes).'),
      kpi('Meta Ads', passado || o.real || atual ? BV.brl0(inv ? Number(inv.meta_ads) || 0 : 0) : BV.brl0(adsMes), passado || o.real || atual ? `plano: ${BV.brl0(adsMes)}` : 'investimento da projeção',
        'Gasto no Meta Ads: real pela API nos meses que já começaram; nos futuros, o valor da linha Anúncios da projeção.'),
      kpi('Bonificações', passado || o.real || atual ? BV.brl0(inv ? Number(inv.bonificacoes) || 0 : 0) : BV.brl0(o.custo), passado || o.real || atual ? `plano: ${BV.brl0(o.custo)}` : 'CPV + fretes do plano',
        'Custo dos produtos bonificados: real (produto + envio, menos o que voltou de Curitiba) nos meses que já começaram; nos futuros, unidades do plano × CPV + fretes.'),
      kpi('MKT influência (vendas com cupom)', cupom != null && (passado || atual || o.real) ? BV.brl0(Number(cupom) || 0) : BV.brl0(o.meta), cupom != null && (passado || atual || o.real) ? `meta: ${BV.brl0(o.meta)}` : 'meta do mês',
        'Vendas com cupom de influência: creators da Inbazz e cupons pessoais cadastrados (LARABC, MATHEUS15 etc.). Nos meses que já começaram, o realizado; nos futuros, a meta.'),
    ].join('');

    // tabela por setor
    const inp = (campo, val, rot, somar) => `<input class="bv-proj-in" inputmode="decimal" data-mkt-campo="${campo}"${somar ? ` data-somar="${Math.round(somar)}"` : ''} value="${campo === 'infl_retorno' || campo === 'roas' ? nf2.format(val) : nf0.format(Math.round(Math.abs(val))).replace(/\./g, '')}" aria-label="${esc(rot)}">`;
    const setores = AREAS.map(([k, nome, cor, txt]) => {
      const plano = o[k], real = k === 'eventos' ? feito.eventos : k === 'amostras' || k === 'audiovisual' || k === 'tiktok' ? null : feito[k];
      const pct = real != null && plano > 0 && feito.temDado ? real / plano : null;
      const custo = k === 'infl' || k === 'tiktok' ? plano * (mktDados.param.cpv_ecom || 0) + (plano / 12) * (mktDados.param.frete_envio_infl || 0) : plano * ((mktDados.param.cpv_pdv || 0) + (mktDados.param.frete_curitiba_un || 0));
      return `<tr><th scope="row"><span class="bv-sw" style="background:${cor}"></span> ${esc(nome)} ${info(txt, nome)}${k === 'infl' && o.manual ? ' <small>(ajustado à mão)</small>' : ''}</th>
        <td class="bv-num">${edita ? inp(CAMPO[k], plano, nome, k === 'infl' ? o.tiktok : 0) : `<b>${nf0.format(plano)}</b>`}${k === 'infl' || k === 'tiktok' ? ` <small>${nf1.format(plano / 12)} cx</small>` : ''}</td>
        <td class="bv-num">${nf0.format(plano / 4)}</td>
        <td class="bv-num">${real == null ? (k === 'audiovisual' ? '<small>em parcerias</small>' : k === 'tiktok' ? '<small>no Instagram</small>' : '<small>em eventos</small>') : feito.temDado ? nf0.format(real) : '·'}</td>
        <td class="bv-num">${pct == null ? '·' : nf0.format(pct * 100) + '%'}</td>
        <td class="bv-num">${BV.brl0(custo)}</td></tr>`;
    }).join('');

    // setores × sabores: plano (÷ 4) e o que já saiu
    const porSabor = {};
    if (ss.status === 'ok') for (const r of ss.data.filter((x) => x.mes === o.m)) { (porSabor[r.setor] = porSabor[r.setor] || {})[r.sabor] = (porSabor[r.setor][r.sabor] || 0) + r.unidades; }
    const temRealSabor = Object.keys(porSabor).length > 0;
    const tabSabor = (titulo, valor, nota) => {
      const tot = Object.fromEntries(SABORES.map((s) => [s, 0])); let totGeral = 0;
      const corpo = AREAS.map(([k, nome, cor]) => {
        const vals = SABORES.map((s) => valor(k, s)), soma = vals.reduce((a, b) => a + b, 0);
        SABORES.forEach((s, i) => { tot[s] += vals[i]; }); totGeral += soma;
        return `<tr><th scope="row"><span class="bv-sw" style="background:${cor}"></span> ${esc(nome)}</th>${vals.map((x) => `<td class="bv-num">${x ? nf0.format(x) : '–'}</td>`).join('')}<td class="bv-num"><b>${nf0.format(soma)}</b></td></tr>`;
      }).join('');
      return `<h4 class="bv-h4">${titulo}</h4><div class="bv-tw"><table class="bv-table bv-sabor-tab"><thead><tr><th>Setor</th>${SABORES.map((s) => `<th class="bv-num">${esc(SAB_CURTO[s])}</th>`).join('')}<th class="bv-num">Total</th></tr></thead>
        <tbody>${corpo}<tr class="bv-tot"><th scope="row">Total</th>${SABORES.map((s) => `<td class="bv-num">${nf0.format(tot[s])}</td>`).join('')}<td class="bv-num">${nf0.format(totGeral)}</td></tr></tbody></table></div>${nota ? `<p class="bv-note">${nota}</p>` : ''}`;
    };
    const saborPlano = o.real ? '' : tabSabor(`Plano por sabor · ${rotMes(o.m)}`, (k, s) => o[k] / 4, 'O plano divide cada setor igualmente entre os 4 sabores.');
    const saborReal = temRealSabor ? tabSabor(`Já saiu por sabor · ${rotMes(o.m)}${atual ? ' (até hoje)' : ''}`, (k, s) => (porSabor[k] || {})[s] || 0,
      'Pelos itens dos pedidos da loja Marketing e das notas de bonificação. Caixa mista conta 3 de cada sabor. Eventos inclui as amostras para PDV, que também vão para Curitiba, já sem o que voltou para venda.') : '';

    // verba de marketing do mês (mesma conta do bloco Investimento em marketing da Projeção)
    const VERBA = [
      ['mkt_audiovisual', 'Audiovisual (Polaris)', 'conteudo', 'Produção de conteúdo e audiovisual no mês.'],
      ['mkt_designer', 'Designer', 'designer', 'Plano de créditos: 25 créditos por R$ 1.000 até 100 créditos por R$ 3.000 por mês.'],
      ['mkt_ads', 'Verba de ads (Meta)', 'anuncios', 'Investimento no Meta. Com o ROAS do mês, define quanto a loja Shopify vende: verba × ROAS. Mudar a verba muda o faturamento da projeção.'],
      ['mkt_infl', 'Influenciadores · Instagram (produtos + frete)', null, 'Unidades para creators do Instagram (tabela por setor abaixo) × CPV da caixa de e-commerce + envios × frete médio.'],
      ['mkt_tiktok', 'Influenciadores · TikTok (produtos + frete)', null, 'Canal irmão do Instagram, aberto em ago/27: unidades para creators do TikTok × CPV da caixa de e-commerce + envios × frete médio. Margem apertada e muito envio.'],
      ['mkt_amostras', 'Produtos de amostra (eventos, PDV, parcerias, sessões)', null, 'Unidades de eventos, amostras, parcerias e sessões audiovisuais (tabela por setor abaixo) × CPV do PDV + frete a Curitiba.'],
      ['mkt_eventos', 'Eventos e PR (staff, taxas e estrutura)', 'eventos', 'Dinheiro gasto para fazer os eventos acontecerem, sem o produto: staff (mordomo), taxas de participação, estrutura e PR. O produto da degustação está em Produtos de amostra.'],
      ['mkt_trade', 'Trade marketing nos PDVs', null, 'Material de PDV e promotora, sem o produto: kit por PDV novo (wobbler, adesivo, tag de preço) + verba por PDV ativo (reposição e diária de promotora). O produto da degustação está em Produtos de amostra. Cresce com o número de PDVs.'],
      ['mkt_inbazz', 'Inbazz (plataforma de influência)', 'inbazz', 'Assinatura da Inbazz, a plataforma que gerencia os creators e os cupons de influência. Saiu de softwares porque só serve ao marketing de influência.'],
    ];
    const vm = (k, m) => (res && res[k] ? res[k][m] || 0 : 0);
    // memória de cálculo para o pop-up de valores (base.js)
    const dc = (k, m, nome, f) => { const o = res && res.__det && res.__det[k] ? res.__det[k][m] : null; const val = res && res[k] ? res[k][m] : null;
      return o ? ` data-calc="${esc(JSON.stringify({ t: nome, s: rotMes(m) + (ehReal(mktDados, m) ? ' · realizado' : ''), v: val, fmt: f || 'brl', f: o.f, p: o.p, m, contas: o.contas || null }))}"` : ''; };
    // realizado de cada item da verba no mês (meses que já começaram): contas do Bling pela data de pagamento,
    // gasto real do Meta pela API e bonificações que já saíram (produto + envio, menos o que voltou)
    const mostraReal = passado || atual || o.real;
    const scs = dash.data('projecao_saidas_contas'), contasMes = scs.status === 'ok' ? scs.data.filter((x) => x.mes === o.m) : [];
    const doBling = (linha) => { const cs = contasMes.filter((x) => x.linha === linha); return { v: cs.reduce((s, x) => s + (Number(x.valor) || 0), 0),
      p: cs.map((x) => [`${BV.data(String(x.data).slice(0, 10))} · ${x.contato || ''} · ${x.historico || ''}${x.em_aberto ? ' (em aberto)' : ''}`, Number(x.valor) || 0, 'brl']) }; };
    const destinos = sr.status === 'ok' ? sr.data.filter((x) => x.mes === o.m) : [];
    const dest = (d) => destinos.filter((x) => x.destino === d).reduce((s, x) => s + (Number(x.custo_total) || 0), 0);
    const devol = inv ? Number(inv.devolucoes_custo) || 0 : 0;
    const REAL = {
      mkt_audiovisual: { ...doBling('conteudo'), f: 'Contas a pagar do Bling da linha Conteúdo e audiovisual, pela data de pagamento (em aberto, pelo vencimento).' },
      mkt_designer: { ...doBling('designer'), f: 'Contas a pagar do Bling do designer (Gabriel Gaos), pela data de pagamento.' },
      mkt_ads: { v: inv ? Number(inv.meta_ads) || 0 : 0, p: [['Gasto no Meta Ads no mês (API do Meta)', inv ? Number(inv.meta_ads) || 0 : 0, 'brl']], f: 'Gasto real no Meta Ads pela API, o mesmo do cartão Meta Ads acima.' },
      mkt_infl: { v: dest('influencia'), p: destinos.filter((x) => x.destino === 'influencia').map((x) => [`${x.envios} envios · ${nf0.format(Number(x.un_usadas) || 0)} un`, Number(x.custo_total) || 0, 'brl']), f: 'Bonificações para influenciadores que já saíram no mês: produto (CPV) + envio.' },
      mkt_amostras: (() => { const fb = doBling('frete_bonif'), cur = dest('curitiba'), out = dest('outros');
        return { v: cur + out - devol + fb.v, p: [['Envios a Curitiba (eventos, amostras, degustação)', cur, 'brl'], ['Parcerias e outros', out, 'brl'], ['− produto que voltou de Curitiba', -devol, 'brl'], ['+ frete Cadência → Curitiba (Reunidas)', fb.v, 'brl']],
          f: 'Bonificações de eventos, amostras e parcerias que já saíram (produto + envio), menos o que voltou, mais o frete de Curitiba pago no mês.' }; })(),
      mkt_eventos: { ...doBling('eventos'), f: 'Contas a pagar do Bling da categoria Eventos e Representação (staff, taxas, estrutura), pela data de pagamento.' },
      mkt_trade: null,
      mkt_tiktok: null,
      mkt_inbazz: { ...doBling('inbazz'), f: 'Contas a pagar do Bling da Inbazz, pela data de pagamento (em aberto, pelo vencimento).' },
    };
    const realTot = Object.values(REAL).reduce((s, x) => s + (x ? x.v : 0), 0);
    const celReal = (k, nome) => {
      const r = REAL[k], plano = vm(k, o.m);
      if (!r) return '<td class="bv-num">–</td><td class="bv-num">–</td><td class="bv-num">–</td>';
      const calc = { t: nome + ' · realizado', s: rotMes(o.m) + (atual ? ' · até hoje' : ''), v: r.v, f: r.f, p: r.p.length ? r.p : [['Nada lançado no mês', 0, 'brl']] };
      const saldo = plano - r.v;
      return `<td class="bv-num" data-calc="${esc(JSON.stringify(calc))}">${BV.brl0(r.v)}</td>
        <td class="bv-num">${plano > 0.5 ? nf0.format((r.v / plano) * 100) + '%' : '–'}</td>
        <td class="bv-num${saldo < -0.5 ? ' bv-neg' : ''}" data-calc="${esc(JSON.stringify({ t: nome + ' · saldo', s: rotMes(o.m), v: saldo, f: 'Verba do mês − realizado. Negativo: gastou mais que a verba.', p: [['Verba do mês', plano, 'brl'], ['− realizado', -r.v, 'brl']] }))}">${BV.brl0(saldo)}</td>`;
    };
    const roasMes = v(mktDados.entradas.roas || {}, o.m);
    const verbaMes = res ? `
      <h4 class="bv-h4">Verba de marketing · ${rotMes(o.m)}</h4>
      <div class="bv-tw"><table class="bv-table bv-mkt-verba"><thead><tr><th>Item</th><th class="bv-num">Verba do mês</th><th class="bv-num">% da verba</th>${mostraReal ? `<th class="bv-num">Realizado${atual ? " até hoje" : ""} ${info("Meta Ads pela API, bonificações que já saíram (produto + envio) e contas do Bling pagas no mês (audiovisual, designer, eventos, frete de Curitiba). Trade marketing não tem lançamento próprio no Bling.", "Realizado")}</th><th class="bv-num">% usado</th><th class="bv-num">Saldo ${info("Verba do mês − realizado. Negativo: gastou mais que a verba.", "Saldo")}</th>` : ""}</tr></thead><tbody>
        ${VERBA.map(([k, nome, campo, txt]) => `<tr><th scope="row">${esc(nome)} ${info(txt, nome)}${k === 'mkt_ads' ? ` <small>ROAS ${edita ? inp('roas', roasMes, 'ROAS do mês') : nf2.format(roasMes) + '×'} · vende ${BV.brl0(vm('mkt_ads', o.m) * roasMes)} na Shopify</small>` : ''}</th>
          <td class="bv-num"${edita && campo ? "" : dc(k, o.m, nome)}>${edita && campo ? inp(campo, vm(k, o.m), nome) : BV.brl0(vm(k, o.m))}</td><td class="bv-num" data-calc="${esc(JSON.stringify({ t: nome + ' · % da verba', s: rotMes(o.m), v: vm('mkt_total', o.m) ? vm(k, o.m) / vm('mkt_total', o.m) : null, fmt: 'pct', f: 'Valor do item ÷ verba total de marketing do mês.', p: [[nome, vm(k, o.m), 'brl'], ['÷ verba total de marketing', vm('mkt_total', o.m), 'brl']] }))}">${vm('mkt_total', o.m) ? nf0.format((vm(k, o.m) / vm('mkt_total', o.m)) * 100) + '%' : '–'}</td>${mostraReal ? celReal(k, nome) : ''}</tr>`).join('')}
        <tr class="bv-tot"><th scope="row">Verba total de marketing</th><td class="bv-num"${dc("mkt_total", o.m, "Verba total de marketing")}>${BV.brl0(vm('mkt_total', o.m))}</td><td class="bv-num">100%</td>${mostraReal ? `<td class="bv-num">${BV.brl0(realTot)}</td><td class="bv-num">${vm("mkt_total", o.m) > 0.5 ? nf0.format((realTot / vm("mkt_total", o.m)) * 100) + "%" : "–"}</td><td class="bv-num${vm("mkt_total", o.m) - realTot < -0.5 ? " bv-neg" : ""}">${BV.brl0(vm("mkt_total", o.m) - realTot)}</td>` : ""}</tr>
        <tr><th scope="row">% do faturamento ${info('Verba total de marketing ÷ faturamento planejado do mês.', '% do faturamento')}</th><td class="bv-num"${dc('mkt_pct', o.m, '% do faturamento', 'pct')}>${res.mkt_pct && res.mkt_pct[o.m] != null ? nf1.format(res.mkt_pct[o.m] * 100) + '%' : '–'}</td><td class="bv-num">faturamento ${BV.brl0(vm('fat', o.m))}</td></tr>
      </tbody></table></div>
      <h4 class="bv-h4">Verba de marketing mês a mês</h4>
      <div class="bv-tw"><table class="bv-table bv-mkt-ano"><thead><tr><th>Item</th>${linhas.map((x) => `<th class="bv-num${x.m === o.m ? ' bv-mkt-sel' : ''}">${rotMes(x.m)}</th>`).join('')}</tr></thead><tbody>
        ${VERBA.map(([k, nome]) => `<tr><th scope="row">${esc(nome)}</th>${linhas.map((x) => `<td class="bv-num${x.m === o.m ? ' bv-mkt-sel' : ''}"${dc(k, x.m, nome)}>${nf0.format(vm(k, x.m))}</td>`).join('')}</tr>`).join('')}
        <tr class="bv-tot"><th scope="row">Total</th>${linhas.map((x) => `<td class="bv-num${x.m === o.m ? ' bv-mkt-sel' : ''}"${dc('mkt_total', x.m, 'Verba total de marketing')}>${nf0.format(vm('mkt_total', x.m))}</td>`).join('')}</tr>
        <tr><th scope="row">% do faturamento</th>${linhas.map((x) => `<td class="bv-num${x.m === o.m ? ' bv-mkt-sel' : ''}">${res.mkt_pct && res.mkt_pct[x.m] != null ? nf0.format(res.mkt_pct[x.m] * 100) + '%' : '–'}</td>`).join('')}</tr>
      </tbody></table></div>` : '';

    const opcoes = linhas.map((x) => `<option value="${x.m}"${x.m === o.m ? ' selected' : ''}>${rotMes(x.m)}${x.real || x.m < hoje ? ' · realizado' : x.m === hoje ? ' · mês atual' : ' · projeção'}</option>`).join('');
    el.innerHTML = `
      <div class="bv-row"><h3 class="bv-h3">Verba de marketing e bonificações por mês</h3>
        <div class="bv-ctrls"><label class="bv-mkt-mes">Mês <select class="dash-select" data-mkt-mes>${opcoes}</select></label>
        ${podeMes ? `<button type="button" class="dash-button bv-mkt-ajustar" data-mkt-editar aria-pressed="${mktEditando}">${mktEditando ? '✓ Concluir ajustes' : '✎ Ajustar metas'}</button>` : ''}</div></div>
      ${mktMsg ? `<p class="bv-proj-msg" role="status">${esc(mktMsg)}</p>` : ''}
      ${edita ? '<p class="bv-note bv-mkt-dica">Ajustando as metas de ' + rotMes(o.m) + ': mude os campos claros e saia da célula para salvar. Vale também para a aba Projeção.</p>' : ''}
      <div class="bv-kpis">${kpis}</div>
      ${verbaMes}
      <div class="bv-mkt-infl">
        <span>Meta MKT influência: ${edita ? inp('meta_infl', o.meta, 'Meta MKT influência') : `<b>${BV.brl0(o.meta)}</b>`}</span>
        <span>Venda com cupom por unidade enviada: ${edita && !o.manual ? inp('infl_retorno', o.ret, 'Venda por unidade enviada') : `<b>${o.real ? '–' : 'R$ ' + nf2.format(o.ret)}</b>`} ${info('Qualidade das ativações: quanto cada unidade enviada a influenciadores volta em vendas com cupom. Unidades para influenciadores = meta ÷ este valor, a não ser que você digite as unidades direto na tabela.', 'venda por unidade enviada')}</span>
      </div>
      <div class="bv-tw"><table class="bv-table bv-mkt-setor"><thead><tr><th>Setor · ${rotMes(o.m)}</th>
        <th class="bv-num">Plano (un) ${info('Unidades que o plano separa para o setor no mês. Nos meses futuros dá para mudar aqui (no site, com perfil de marketing, financeiro ou admin).', 'Plano')}</th>
        <th class="bv-num">Por sabor ${info('Plano do setor ÷ 4 sabores.', 'Por sabor')}</th>
        <th class="bv-num">Já saiu (un) ${info('Unidades que já saíram no mês para o setor, menos o que voltou de Curitiba.', 'Já saiu')}</th>
        <th class="bv-num">% do plano</th>
        <th class="bv-num">Custo do plano ${info('Influenciadores: CPV da caixa de e-commerce + frete por envio. Demais: CPV do PDV + frete Barueri → Curitiba.', 'Custo do plano')}</th></tr></thead>
        <tbody>${setores}<tr class="bv-tot"><th scope="row">Total</th><td class="bv-num">${nf0.format(o.total)}</td><td class="bv-num">${nf0.format(o.total / 4)}</td><td class="bv-num">${feito.temDado ? nf0.format(feito.total) : '·'}</td><td class="bv-num">${feito.temDado && o.total ? nf0.format((feito.total / o.total) * 100) + '%' : '·'}</td><td class="bv-num">${BV.brl0(o.custo)}</td></tr></tbody></table></div>
      <div class="bv-sabor-grid">${saborPlano}${saborReal}</div>
      <h4 class="bv-h4">Unidades por setor, mês a mês</h4>
      <ul class="bv-legend">${AREAS.map(([, nome, cor]) => `<li><span class="bv-sw" style="background:${cor}"></span>${esc(nome)}</li>`).join('')}</ul>
      <div class="bv-chart bv-plano-graf"></div>
      <p class="bv-note">Mesmos números da aba Projeção (versão nova). ${edita ? 'Os campos claros salvam assim que você sai da célula.' : podeMes ? 'Clique em Ajustar metas para mudar a verba e as unidades deste mês.' : podeEditarMkt() ? 'Meses realizados ou que já passaram não podem ser alterados.' : 'Para alterar, entre no site do painel com perfil de marketing, financeiro ou admin.'}</p>`;
    try { graficoBonif(el.querySelector('.bv-plano-graf'), linhas, o.m); } catch (e) { console.error('grafico plano bonif', e); }
  }

  dash.draw('plano-bonif', (el) => {
    const s = dash.data('plano_bonif');
    if (s.status !== 'ok') {
      el.innerHTML = '<p class="bv-note">' + (s.status === 'loading' ? 'Carregando o plano de bonificações…' : s.status === 'declined' ? 'O plano de bonificações não foi liberado para o seu perfil.' : 'Não foi possível carregar o plano de bonificações.') + '</p>';
      return;
    }
    const linha = s.data[0]; if (!linha) { el.innerHTML = '<p class="bv-note">Ainda não há projeção com plano de bonificações.</p>'; return; }
    if (!mktDados || el.dataset.versao !== String(linha.atualizado_em)) { mktDados = preparar(clone(linha.dados)); el.dataset.versao = String(linha.atualizado_em); }
    if (el.contains(document.activeElement) && document.activeElement.matches('input')) return; // não refaz a tela no meio da digitação
    if (!el.dataset.ligado) {
      el.dataset.ligado = '1';
      el.addEventListener('change', (ev) => {
        const t = ev.target;
        if (t.matches('[data-mkt-mes]')) { mktMes = t.value; mktMsg = ''; try { localStorage.setItem('bv_mkt_mes', mktMes); } catch (e) { /* ok */ } desenharMkt(el); }
        else if (t.matches('[data-mkt-campo]')) {
          const n = num(t.value);
          if (!isFinite(n) || n < 0) { t.classList.add('bv-proj-erro'); return; }
          // Instagram: o campo guarda o total de influenciadores (Instagram + TikTok)
          salvarCampo(mktMes, t.dataset.mktCampo, n + (Number(t.dataset.somar) || 0));
        }
      });
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); ev.target.blur(); } });
      el.addEventListener('click', (ev) => { if (ev.target.closest('[data-mkt-editar]')) { mktEditando = !mktEditando; mktMsg = ''; desenharMkt(el); } });
    }
    desenharMkt(el);
  });

  /* ---------- Estoque de embalagens ----------
     Saldo de hoje (comprado − consumido pela produção e pelos pedidos, ou contagem física),
     consumo projetado pela projeção nova e quando pedir de novo. */
  const BASE_TXT = {
    producao: 'Baixa 1 por unidade produzida: lote 1 e notas de entrada da Favo de Mel (produtos de 45 g).',
    display: 'Baixa pelos displays dos pedidos do Bling (PDV, bonificação e site).',
    master: 'Baixa estimada: displays dos pedidos ÷ 4.',
    caixa_ecom: 'Baixa pelas caixas dos pedidos: caixas de 12, Caixa Mista, 2 caixas = 2, 3 caixas = 3. Unidades avulsas não baixam caixa.',
    brownie: 'Baixa pelos brownies produzidos (Milk Gianduia e Salted Caramel: lote 1 e notas de entrada da Favo de Mel).',
  };
  let estMsg = '';
  const podeEditarEst = () => !!(window.bvSupabase && window.bvEu && (window.bvEu.papeis || []).some((p) => p === 'admin' || p === 'financeiro'));
  const mesesAte = (m) => { const [a, b] = hojeSP().slice(0, 7).split('-').map(Number), [c, e] = m.split('-').map(Number); return (c - a) * 12 + (e - b); };
  function desenharEstoque(el) {
    const s = dash.data('estoque'), sp = dash.data('plano_bonif'), sm = dash.data('estoque_mes');
    if (s.status !== 'ok') { el.innerHTML = '<p class="bv-note">' + (s.status === 'loading' ? 'Carregando o estoque…' : s.status === 'declined' ? 'O estoque não foi liberado para o seu perfil (só financeiro e admin).' : 'Não foi possível carregar o estoque.') + '</p>'; return; }
    ESTOQUE = s.data;
    let plano = null, dN = null;
    if (sp.status === 'ok' && sp.data[0]) {
      dN = preparar(clone(sp.data[0].dados));
      const antec = Math.max(0, Math.round(Number(dN.param.antecedencia_producao) || 0));
      plano = planoEmbalagens(dN, calcular({ ...dN, param: { ...dN.param, antecedencia_producao: 0 } }, { __interno: true }), antec);
    }
    const res = (id) => (plano ? plano.resumo.find((x) => x.id === id) : null);
    const edita = podeEditarEst();
    const hoje = hojeSP();
    let valorEst = 0, proxPedido = null;
    const linhas = s.data.map((it) => {
      const r = res(it.id), saldo = nEst(it.saldo), cu = Number(it.custo_un) || 0;
      valorEst += Math.max(0, saldo || 0) * cu;
      const p1 = r && r.pedidos[0];
      if (p1 && (!proxPedido || p1.mes < proxPedido.mes)) proxPedido = { ...p1, nome: it.nome };
      const cob = r && r.acabaSem ? Math.max(0, mesesAte(r.acabaSem)) : null;
      const alerta = p1 && mesesAte(p1.mes) <= 0 ? 'bv-est-agora' : p1 && mesesAte(p1.mes) <= 2 ? 'bv-est-breve' : '';
      const bl = nEst(it.saldo_bling);
      const cont = edita
        ? `<input class="bv-proj-in bv-est-in" inputmode="decimal" data-est-id="${esc(it.id)}" value="${it.contagem === null || it.contagem === undefined ? '' : nf0.format(Number(it.contagem))}" placeholder="contar" aria-label="Contagem física de ${esc(it.nome)}">`
        : it.contagem !== null && it.contagem !== undefined ? nf0.format(Number(it.contagem)) : '·';
      return `<tr class="${alerta}"><th scope="row"><span class="bv-est-nome">${esc(it.nome)}</span><span class="bv-est-forn">${esc(it.fornecedor || '')}${it.confirmar ? ' · <em>confirmar</em>' : ''}</span></th>
        <td class="bv-num">${nf0.format(Number(it.comprado) || 0)}</td>
        <td class="bv-num">${nf0.format(Number(it.consumido) || 0)}</td>
        <td class="bv-num"><b>${saldo === null ? '·' : nf0.format(saldo)}</b>${it.contagem_em ? `<span class="bv-est-forn">contado em ${BV.data(it.contagem_em)}</span>` : ''}</td>
        <td class="bv-num">${cont}</td>
        <td class="bv-num bv-est-bling">${bl === null ? '—' : nf0.format(bl)}</td>
        <td class="bv-num">${nf0.format(Number(it.consumo_mes) || 0)}</td>
        <td class="bv-num">${r ? nf0.format(r.usoProx) : '·'}</td>
        <td class="bv-num">${r ? (r.acabaSem ? rotMes(r.acabaSem) + (cob !== null ? ` <span class="bv-est-forn">${cob <= 0 ? 'este mês' : cob + (cob === 1 ? ' mês' : ' meses')}</span>` : '') : 'depois de ' + rotMes(dN.meses[dN.meses.length - 1])) : '·'}</td>
        <td class="bv-num">${p1 ? `<b>${rotMes(p1.mes)}</b><span class="bv-est-forn">${nf0.format(p1.qtd)} un · ${BV.brl0(p1.valor)}</span>` : r ? 'sem pedido até ' + rotMes(dN.meses[dN.meses.length - 1]) : '·'}</td>
        <td class="bv-num">${nf0.format(Number(it.lote_compra) || 0)}<span class="bv-est-forn">entrega ${it.prazo_entrega_dias || '?'} dias</span></td>
        <td class="bv-num">${cu ? 'R$ ' + (cu < 1 ? cu.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 4 }) : nf2.format(cu)) : '·'}</td></tr>`;
    }).join('');
    // saldo projetado mês a mês
    let grade = '';
    if (plano && dN) {
      const ms = dN.meses.filter((m) => m >= plano.inicio);
      grade = `<div class="bv-tw"><table class="bv-table bv-est-grade"><thead><tr><th>Item</th>${ms.map((m) => `<th class="bv-num">${rotMes(m)}</th>`).join('')}</tr></thead><tbody>${
        s.data.map((it) => `<tr><th scope="row">${esc(it.nome)}</th>${ms.map((m) => {
          const sal = ((plano.linhas['est:' + it.id] || {})[m]), q = ((plano.linhas['cmp:' + it.id] || {})[m]);
          return `<td class="bv-num${sal < 0 ? ' bv-est-neg' : ''}">${sal === undefined ? '·' : nf0.format(sal)}${q ? `<span class="bv-est-pedir">pedir ${nf0.format(q)}</span>` : ''}</td>`; }).join('')}</tr>`).join('')
      }</tbody></table></div>`;
    }
    // consumo realizado por mês
    let consumo = '';
    if (sm.status === 'ok' && sm.data.length) {
      const ms = [...new Set(sm.data.map((x) => x.mes))].sort();
      const val = (m, id) => { const x = sm.data.find((y) => y.mes === m && y.id === id); return x ? Number(x.consumo) : 0; };
      consumo = `<div class="bv-tw"><table class="bv-table"><thead><tr><th>Item</th>${ms.map((m) => `<th class="bv-num">${rotMes(m)}</th>`).join('')}<th class="bv-num">Total</th></tr></thead><tbody>${
        s.data.map((it) => `<tr><th scope="row">${esc(it.nome)}</th>${ms.map((m) => `<td class="bv-num">${nf0.format(val(m, it.id)) === '0' ? '–' : nf0.format(val(m, it.id))}</td>`).join('')}<td class="bv-num"><b>${nf0.format(ms.reduce((a, m) => a + val(m, it.id), 0))}</b></td></tr>`).join('')
      }</tbody></table></div>`;
    }
    const F = fornDe((dN && dN.param) || {}), cuP = Number(dN && dN.param.custo_unidade) || 5.7, somaF = F.partes.reduce((a, p) => a + p[2], 0);
    const prazos = F.partes.map(([, nome, valor, ref, dias]) => `<tr><th scope="row">${esc(nome)}</th><td class="bv-num">R$ ${nf2.format(valor)}</td><td class="bv-num">${nf0.format((valor / cuP) * 100)}%</td><td>${dias.map((x) => x + ' dias').join(', ').replace(/^0 dias$/, 'à vista')}</td><td>${ref === 'producao' ? 'da produção (NF da fábrica)' : `da compra (${F.dias_insumos_antes} dias antes da produção)`}</td></tr>`).join('')
      + `<tr><th scope="row">Embalagens (flowpack, berço, forminha, caixas, displays)</th><td class="bv-num">R$ ${nf2.format(Math.max(0, cuP - somaF))}</td><td class="bv-num">${nf0.format(Math.max(0, 1 - somaF / cuP) * 100)}%</td><td>prazo de cada item abaixo</td><td>da compra, quando o estoque acaba (tabela acima)</td></tr>`
      + s.data.map((it) => {
        const dias = it.pagamento_dias && it.pagamento_dias.length ? it.pagamento_dias : [0];
        const pes = it.pagamento_pesos && it.pagamento_pesos.length === dias.length ? it.pagamento_pesos : dias.map(() => 1 / dias.length);
        const txt = dias.map((dd, j) => `${nf0.format(pes[j] * 100)}% ${Number(dd) ? 'em ' + dd + ' dias' : 'à vista'}`).join(', ');
        return `<tr class="bv-prazo-item"><td>&nbsp;&nbsp;${esc(it.nome)}<span class="bv-est-forn">${esc(it.fornecedor || '')}</span></td><td class="bv-num">–</td><td class="bv-num">–</td><td>${esc(txt)}</td><td>do pedido, pelas compras no Bling</td></tr>`;
      }).join('');
    const kpi = (rot, val, sub, txt) => `<div class="bv-kpi"><span class="bv-kpi-label">${rot} ${info(txt, rot)}</span><span class="bv-kpi-val">${val}</span><span class="bv-kpi-sub">${sub}</span></div>`;
    const tot = s.data.reduce((a, it) => a + (Number(it.valor_compra) || 0), 0);
    el.innerHTML = `
      <div class="bv-tw"><table class="bv-table bv-est-tab"><thead><tr>
        <th>Item</th>
        <th class="bv-num">Comprado ${info('Quantidade da compra que forma o estoque inicial (tiragem ou lote comprado).', 'Comprado')}</th>
        <th class="bv-num">Consumido ${info('Baixas desde a compra. Flowpack, berço e forminha: 1 por unidade produzida (lote 1 + notas de entrada da Favo de Mel). Display: displays dos pedidos. Caixa master: displays ÷ 4. Caixa de envio: caixas dos pedidos.', 'Consumido')}</th>
        <th class="bv-num">Saldo hoje ${info('Comprado − consumido. Se houver contagem física, contagem − o que saiu depois da data da contagem.', 'Saldo hoje')}</th>
        <th class="bv-num">Contagem física ${info('Quantidade contada no estoque (fábrica, Cadência ou Curitiba). Quando preenchida, passa a valer no lugar do cálculo a partir da data da contagem. Deixe em branco para voltar ao cálculo.', 'Contagem física')}</th>
        <th class="bv-num">No Bling ${info('Saldo do cadastro do produto no Bling, somando os cadastros duplicados. Não serve como estoque: o Bling só mexe quando há nota fiscal, e as remessas à fábrica e as vendas não baixam embalagem. Exemplo: o berço aparece negativo porque a remessa de 40.460 berços à Favo de Mel saiu sem a nota de entrada da Genesis Pack.', 'No Bling')}</th>
        <th class="bv-num">Uso/mês (60 dias) ${info('Consumo dos últimos 60 dias ÷ 2.', 'Uso por mês')}</th>
        <th class="bv-num">Uso no próx. mês ${info('Consumo do mês que vem pela projeção nova: produção do mês seguinte, displays do PDV e de eventos, caixas do site e de influenciadores.', 'Uso no próximo mês')}</th>
        <th class="bv-num">Acaba em ${info('Mês em que o saldo de hoje acaba sem nenhuma compra nova, pelo consumo da projeção nova.', 'Acaba em')}</th>
        <th class="bv-num">Pedir em ${info('Mês do primeiro pedido de recompra: quando o estoque projetado no fim do prazo de entrega não cobre mais 1 mês de consumo. Quantidade = lote de recompra; valor pelo custo da última compra.', 'Pedir em')}</th>
        <th class="bv-num">Lote de recompra ${info('Quantidade de um pedido novo e prazo de entrega do fornecedor. Usados na projeção.', 'Lote de recompra')}</th>
        <th class="bv-num">Custo/un ${info('Valor da compra ÷ quantidade comprada.', 'Custo por unidade')}</th>
      </tr></thead><tbody>${linhas}</tbody></table></div>
      ${estMsg ? `<p class="bv-note" role="status">${esc(estMsg)}</p>` : ''}
      <p class="bv-note">${s.data.map((it) => `<b>${esc(it.nome)}:</b> ${esc(BASE_TXT[it.base] || '')} ${esc(it.observacao || '')}`).join('<br>')}</p>
      ${grade ? `<h4 class="bv-h4">Saldo projetado no fim de cada mês ${info('Saldo de hoje − consumo da projeção nova + recompras que chegam (pedido no mês marcado, chega depois do prazo de entrega). A recompra entra na projeção como saída "Recompra de embalagens", nas parcelas do fornecedor.', 'Saldo projetado')}</h4>${grade}` : '<p class="bv-note">A projeção mês a mês aparece quando a projeção nova carrega.</p>'}
      ${consumo ? `<h4 class="bv-h4">Consumo realizado por mês ${info('Baixas calculadas mês a mês: produção pelas notas de entrada da fábrica, displays e caixas pelos pedidos.', 'Consumo realizado')}</h4>${consumo}` : ''}
      <h4 class="bv-h4">Prazos de pagamento da produção ${info('Como a projeção nova paga a produção: o custo por unidade é dividido por fornecedor e cada parte cai no mês do vencimento. Custo por unidade da aba CPV (média dos lotes 1 e 2).', 'Prazos de pagamento')}</h4>
      <div class="bv-tw"><table class="bv-table"><thead><tr><th>Parte do custo</th><th class="bv-num">R$/un</th><th class="bv-num">% do custo</th><th>Parcelas</th><th>Contadas a partir</th></tr></thead><tbody>${prazos}</tbody></table></div>
      <p class="bv-note">Custo de produção por unidade na projeção: R$ ${nf2.format(cuP)}. A produção é feita 1 mês antes da venda, no meio do mês; os insumos são comprados ${F.dias_insumos_antes} dias antes.</p>`;
  }
  /* ---------- Produto acabado e próxima produção ---------- */
  const SABOR_COD = { 'CCP-UN': 'Cookie Choco Peanut', 'CBU-UN': 'Cookie Bueníssimo', 'BSC-UN': 'Brownie Salted Caramel', 'BMG-UN': 'Brownie Milk Gianduia' };
  const somaDias = (iso, n) => { const t = new Date(iso + 'T12:00:00'); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); };
  const dataBR = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7);
  let filtroLote = '';
  function desenharProducao(el) {
    lerProducao();
    const sp = dash.data('plano_bonif'), sr = dash.data('cpv_receita');
    if (!PRODUTO.estoque || sp.status !== 'ok' || !sp.data[0]) {
      el.innerHTML = '<p class="bv-note">' + ([dash.data('estoque_produto').status, sp.status].includes('loading') ? 'Carregando o estoque de produto…' : 'O estoque de produto não foi liberado para o seu perfil (só financeiro e admin).') + '</p>'; return;
    }
    const dN = preparar(clone(sp.data[0].dados));
    const r = calcular(dN), pl = r.__prod;
    if (!pl) { el.innerHTML = '<p class="bv-note">Sem contagem de estoque de produto para o mês atual.</p>'; return; }
    const hoje = hojeSP(), F = fornDe(dN.param);
    const kpi = (rot, val, sub, txt) => `<div class="bv-kpi"><span class="bv-kpi-label">${rot} ${info(txt, rot)}</span><span class="bv-kpi-val">${val}</span><span class="bv-kpi-sub">${sub}</span></div>`;
    const porSabor = PRODUTO.estoque.map((x) => `${(SABOR_COD[x.codigo] || x.codigo).split(' ').slice(1).join(' ')} ${nf0.format(Number(x.quantidade))}`).join(' · ');
    const lotesDatas = Object.keys(pl.lotes).sort().filter((x) => x >= hoje);
    const prox = lotesDatas[0];
    const acaba = pl.diasCobre !== null ? somaDias(hoje, Math.floor(pl.diasCobre)) : null;
    const falta = prox && acaba && acaba < prox;
    const M = dN.meses.filter((m) => m >= pl.inicio);
    const sugM = M.find((m) => pl.sug[m] && pl.un[m] > 0);
    const linhas = M.map((m, i) => {
      const ini = i ? pl.est[M[i - 1]] : pl.est0, prox1 = M[i + 1] ? pl.demanda[M[i + 1]] : null, fim = pl.est[m];
      return `<tr><th scope="row">${rotMes(m)}</th><td class="bv-num">${nf0.format(ini)}</td>
        <td class="bv-num"><b>${nf0.format(pl.un[m])}</b><span class="bv-est-forn">${pl.sug[m] ? 'sugerida' : 'programada'}${pl.un[m] ? ' · ' + nf0.format(pl.un[m] / 4) + '/sabor' : ''}</span></td>
        <td class="bv-num">${nf0.format(pl.demanda[m])}</td><td class="bv-num${fim < 0 ? ' bv-est-neg' : ''}">${nf0.format(fim)}</td>
        <td class="bv-num" data-calc="${esc(JSON.stringify({ t: 'Estoque de segurança', s: rotMes(m), v: (pl.seg || {})[m] || 0, fmt: 'un', f: 'Reserva que deve sobrar no fim do mês além da saída do mês seguinte: saída do mês seguinte × ' + nf0.format((Number(dN.param.estoque_seguranca) || 0) * 100) + '%.', p: [['Saída do mês seguinte', prox1 || 0, 'un'], ['× fator de segurança', Number(dN.param.estoque_seguranca) || 0, 'pct']] }))}">${(pl.seg || {})[m] ? nf0.format(pl.seg[m]) : '–'}</td>
        <td class="bv-num">${prox1 ? nf1.format(fim / prox1) : '·'}</td></tr>`;
    }).join('');
    // insumos e pagamentos do lote programado
    // lotes: o próximo programado e o primeiro sugerido depois dele; o estoque de insumos passa de um lote para o outro
    const perda = perdaDe(dN.param), fp = 1 + perda, pct = nf0.format(perda * 100) + '%';
    const si = dash.data('estoque_insumos'), estIns = {}, contIns = {};
    if (si.status === 'ok') for (const x of si.data) if (x.insumo) { estIns[x.insumo] = (estIns[x.insumo] || 0) + (Number(x.quantidade) || 0); contIns[x.insumo] = String(x.contado_em).slice(0, 10); }
    const estEmb = {}; for (const it of ESTOQUE || []) estEmb[it.id] = Math.max(0, Number(it.saldo) || 0);
    const lotesPlan = [];
    if (prox) lotesPlan.push({ data: prox, un: pl.lotes[prox], tipo: 'programado' });
    const mSug = M.find((m) => pl.sug[m] && pl.un[m] > 0 && (!prox || m > prox.slice(0, 7)));
    if (mSug) { const q = Math.round(pl.un[mSug] / 4); lotesPlan.push({ data: mSug + '-15', un: { 'CCP-UN': q, 'CBU-UN': q, 'BSC-UN': q, 'BMG-UN': q }, tipo: 'sugerido' }); }
    const prazoTxt = (forn) => {
      const parte = /happy/i.test(forn) ? F.partes.find((p) => p[0] === 'recheio') : /doremus/i.test(forn) ? F.partes.find((p) => p[0] === 'caseinato') : null;
      return parte ? parte[4] : [0];
    };
    const fmtP = (p) => 'R$ ' + (p < 1 ? p.toLocaleString('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 4 }) : nf2.format(p));
    const montarLote = (L) => {
      const un = L.un, tot = Object.values(un).reduce((a, x) => a + x, 0), compra = somaDias(L.data, -F.dias_insumos_antes);
      const brownies = (un['BMG-UN'] || 0) + (un['BSC-UN'] || 0);
      const itens = [];
      if (sr.status === 'ok') {
        for (const x of sr.data) {
          if (x.fornecido_por === 'fabrica') continue; // água, maltitol, óleo etc.: a Favo de Mel compra e cobra nos R$ 2,20
          const g = Object.entries(un).reduce((a, [cod, q]) => a + (Number(x['g_' + cod]) || 0) * q, 0);
          const nec = (g / 1000) * fp; if (nec < 0.0005) continue;
          const tem = estIns[x.insumo] || 0, usa = Math.min(tem, nec), comprar = nec - usa, preco = Number(x.preco_kg) || 0;
          estIns[x.insumo] = tem - usa;
          const dias = prazoTxt(x.fornecedor || '');
          itens.push({ grupo: 'Insumos comprados pela Bëlvor', nome: x.insumo, forn: x.fornecedor || '', fonte: x.fonte || '', unid: 'kg', nec, tem, comprar, preco, precoUn: 'kg',
            custo: nec * preco, pagar: comprar * preco,
            prazo: comprar < 0.0005 ? 'nada a comprar' : dias.map((dd) => (dd ? dd + ' dias' : 'à vista')).join(' / ') + ' · ' + dias.map((dd) => dataBR(somaDias(compra, dd))).join(', ') });
        }
      }
      const fabUn = (F.partes.find((p) => p[0] === 'fabrica') || [0, 0, 2.2])[2];
      itens.push({ grupo: 'Industrialização', nome: 'Industrialização (mão de obra e insumos da fábrica)', forn: 'Favo de Mel', fonte: 'NF da Favo de Mel: R$ 2,20 por unidade produzida', unid: 'un', nec: tot, tem: null, comprar: tot, preco: fabUn, precoUn: 'un',
        custo: tot * fabUn, pagar: tot * fabUn, prazo: '30 / 60 dias · ' + dataBR(somaDias(L.data, 30)) + ', ' + dataBR(somaDias(L.data, 60)) });
      const est = (id) => (ESTOQUE || []).find((x) => x.id === id) || {};
      const emb = (id, nome, nec, grupo, nota) => {
        const it = est(id), cuE = Number(it.custo_un) || 0, tem = grupo.startsWith('Embalagem primária') ? estEmb[id] || 0 : Math.max(0, Number(it.saldo) || 0);
        const usa = Math.min(tem, nec), comprar = nec - usa; if (grupo.startsWith('Embalagem primária')) estEmb[id] = tem - usa;
        const dias = it.pagamento_dias && it.pagamento_dias.length ? it.pagamento_dias : [0];
        itens.push({ grupo, nome, forn: it.fornecedor || '', fonte: (it.comprado ? nf0.format(Number(it.comprado)) + ' un por ' + BV.brl(Number(it.valor_compra) || 0) : '') + (nota ? ' · ' + nota : ''), unid: 'un',
          nec, tem, comprar, preco: cuE, precoUn: 'un', custo: nec * cuE, pagar: comprar * cuE,
          prazo: comprar < 0.5 ? 'do estoque (já pago)' : 'recompra: ' + dias.map((dd, j) => (it.pagamento_pesos && it.pagamento_pesos.length === dias.length ? nf0.format(it.pagamento_pesos[j] * 100) + '% ' : '') + (Number(dd) ? dd + ' dias' : 'à vista')).join(' / ') });
      };
      emb('flowpack', 'Flowpack (bobina impressa)', tot * fp, 'Embalagem primária', '1 por unidade + ' + pct);
      emb('berco', 'Blister (berço)', tot * fp, 'Embalagem primária', '1 por unidade + ' + pct);
      emb('forminha', 'Forma de papel para brownie', brownies * 2 * fp, 'Embalagem primária', 'só brownie, 2 por unidade + ' + pct);
      const mV = M[M.indexOf(L.data.slice(0, 7)) + 1] || L.data.slice(0, 7), g = (k) => Number((r[k] || {})[mV] || 0);
      const totV = g('un_ecom') + g('un_pdv') + g('un_bonif_tot') || 1;
      const shDisp = (g('un_pdv') + (g('un_bonif_tot') - g('un_infl'))) / totV, shCx = (g('un_ecom') + g('un_infl')) / totV;
      const grupoCanal = 'Embalagem de canal (sai na venda, estimada)';
      emb('display', 'Display PDV (12 un)', (tot * shDisp / 12) * fp, grupoCanal, nf0.format(shDisp * 100) + '% das unidades para PDV, eventos e Curitiba em ' + rotMes(mV) + ' · 1 a cada 12 + ' + pct);
      emb('master', 'Caixa master (4 displays)', (tot * shDisp / 48) * fp, grupoCanal, 'PDVs e envios a Curitiba · 1 a cada 48 + ' + pct);
      emb('caixa_ecom', 'Caixa de envio e-commerce', (tot * shCx / 12) * fp, grupoCanal, nf0.format(shCx * 100) + '% para o site e influenciadores · 1 a cada 12 + ' + pct);
      const totCusto = itens.reduce((a, x) => a + x.custo, 0), totPagar = itens.reduce((a, x) => a + x.pagar, 0);
      let grupoAnt = '';
      const fq = (x, q) => (q === null ? '·' : x.unid === 'kg' ? nf2.format(q) + ' kg' : nf0.format(q) + ' un');
      const rows = itens.map((x) => {
        const cab = x.grupo !== grupoAnt ? `<tr class="bv-lote-grupo" data-grupo="${esc(x.grupo)}"><th colspan="9" scope="colgroup">${esc(x.grupo)}</th></tr>` : '';
        grupoAnt = x.grupo;
        return cab + `<tr data-nome="${esc((x.nome + ' ' + x.forn).toLowerCase())}" data-custo="${x.custo}" data-pagar="${x.pagar}" data-grupo="${esc(x.grupo)}">
          <td class="bv-lote-item">${esc(x.nome)}<span class="bv-est-forn">${esc(x.forn)}</span>${x.fonte ? `<span class="bv-lote-fonte">${esc(x.fonte)}</span>` : ''}</td>
          <td class="bv-num">${fq(x, x.nec)}</td><td class="bv-num">${fq(x, x.tem)}</td><td class="bv-num"><b>${x.comprar < (x.unid === 'kg' ? 0.005 : 0.5) ? '–' : fq(x, x.comprar)}</b></td>
          <td class="bv-num">${x.preco ? fmtP(x.preco) + '/' + x.precoUn : '·'}</td><td class="bv-num">${x.custo ? fmtP(x.custo / (tot || 1)) : '·'}</td>
          <td class="bv-num">${x.custo ? BV.brl0(x.custo) : '·'}</td><td class="bv-num">${x.pagar > 0.5 ? BV.brl0(x.pagar) : '–'}</td><td class="bv-lote-prazo">${esc(x.prazo)}</td></tr>`;
      }).join('');
      return `<h4 class="bv-h4">${L.tipo === 'programado' ? 'Lote programado' : 'Próximo lote sugerido'} de ${L.tipo === 'programado' ? dataBR(L.data) : rotMes(L.data.slice(0, 7))}: ${nf0.format(tot)} unidades ${info('Necessidade: gramas por unidade da ficha técnica × unidades de cada sabor + ' + pct + ' de perda. Em estoque: contagem na Favo de Mel' + (Object.keys(contIns).length ? ' de ' + dataBR(Object.values(contIns).sort().pop()) : '') + (L.tipo === 'sugerido' ? ', já sem o que o lote anterior usa' : '') + '. A comprar = necessidade − estoque. Custo por kg pago nas notas; custo por unidade = custo do item no lote ÷ unidades do lote. Insumos que a Favo de Mel compra (água, maltitol, óleo, cacau etc.) estão nos R$ 2,20 da industrialização. Prazo: insumos comprados ' + F.dias_insumos_antes + ' dias antes da produção, com o prazo de cada fornecedor; fábrica em 30 e 60 dias da produção.', 'Lote')}</h4>
        <p class="bv-note">${Object.entries(un).map(([cod, q]) => `${esc(SABOR_COD[cod] || cod)}: ${nf0.format(q)}`).join(' · ')}. Perda: ${pct}. ${L.tipo === 'sugerido' ? 'Data estimada no meio do mês; 1/4 para cada sabor. ' : ''}Compra dos insumos até ${dataBR(compra)}${compra < hoje ? ' (já passou: confira se já foram comprados)' : ''}.</p>
        <div class="bv-tw"><table class="bv-table bv-lote-tab"><thead><tr><th>Item</th><th class="bv-num">Necessidade (com perda)</th><th class="bv-num">Em estoque</th><th class="bv-num">A comprar</th><th class="bv-num">Custo por kg/un</th><th class="bv-num">Custo por unidade</th><th class="bv-num">Custo no CPV</th><th class="bv-num">A pagar</th><th>Prazo de pagamento</th></tr></thead>
          <tbody>${rows}</tbody>
          <tfoot><tr class="bv-tot"><th scope="row" data-lote-rot>Total do lote</th><td></td><td></td><td></td><td></td><td class="bv-num" data-lote-cpv data-tot="${tot}">${fmtP(totCusto / (tot || 1))}</td><td class="bv-num" data-lote-custo>${BV.brl0(totCusto)}</td><td class="bv-num" data-lote-pagar>${BV.brl0(totPagar)}</td><td></td></tr></tfoot></table></div>`;
    };
    let lote = '';
    if (lotesPlan.length) {
      lote = `<div class="bv-lote-bloco${loteCheio ? ' bv-lote-cheia' : ''}"><div class="bv-lote-topo"><label class="bv-lote-filtro">Filtrar item <input type="search" class="bv-proj-in" data-lote-filtro placeholder="ex.: recheio, caseinato, display" value="${esc(filtroLote)}"></label><button type="button" class="dash-button" data-lote-expandir aria-pressed="${loteCheio}">${loteCheio ? '✕ Fechar tela cheia' : '⤢ Expandir tabela'}</button></div>`
        + lotesPlan.map(montarLote).join('')
        + `<p class="bv-note">Custo no CPV: tudo o que forma o custo das unidades, inclusive embalagens já pagas que saem do estoque. A pagar: só o que precisa ser comprado. ${si.status === 'ok' ? 'Estoque de insumos pela última contagem na Favo de Mel.' : 'Sem contagem de insumos: tudo aparece como a comprar.'} O spray desmoldante está zerado na contagem e não entra na ficha técnica: compre à parte.</p></div>`;
    }
    el.innerHTML = `
      <div class="bv-kpis">
        ${kpi('Produto em estoque hoje', nf0.format(pl.est0) + ' un', porSabor + ' · contado em ' + dataBR(pl.dataCont), 'Contagem de produto acabado informada (tabela estoque_produto_contagem). É o ponto de partida do estoque mês a mês.')}
        ${kpi('Estoque de hoje cobre até', acaba ? dataBR(acaba) : '—', pl.porDia ? 'saída de ' + nf0.format(pl.porDia) + ' un/dia (projeção do mês)' : '', 'Estoque de hoje ÷ saída por dia do mês atual pela projeção nova (vendas do site e do PDV + bonificações).')}
        ${kpi('Próxima produção programada', prox ? dataBR(prox) : '—', prox ? nf0.format(Object.values(pl.lotes[prox]).reduce((a, x) => a + x, 0)) + ' un' : 'nenhuma', 'Produções programadas (tabela producao_plano).')}
        ${kpi('Próxima produção sugerida', sugM ? rotMes(sugM) : '—', sugM ? nf0.format(pl.un[sugM]) + ' un · ' + nf0.format(pl.un[sugM] / 4) + ' por sabor' : '', 'Primeiro mês sem produção programada em que é preciso produzir: o estoque do fim do mês tem que cobrir a saída do mês seguinte. A quantidade é arredondada para cima em lotes de 4.800 unidades (1.200 de cada sabor), o mínimo da Favo de Mel.')}
      </div>
      ${falta ? `<p class="bv-est-alerta"><b>Atenção:</b> no ritmo da projeção, o estoque de hoje acaba por volta de ${dataBR(acaba)}, antes da produção de ${dataBR(prox)} chegar. Faltam cerca de ${nf0.format(Math.max(0, pl.porDia * ((new Date(prox) - new Date(acaba)) / 864e5)))} unidades até lá. A projeção de dezembro pode estar acima do ritmo real; confira as vendas do mês na Central.</p>` : ''}
      <h4 class="bv-h4">Produto acabado mês a mês ${info('Estoque início + produção − saída (vendas do site e do PDV + bonificações, pela projeção nova) = estoque fim. Mês com produção programada usa o que foi programado; os outros produzem o que falta para o estoque do fim do mês cobrir o mês seguinte, arredondado para cima em lotes de 4.800 unidades (1.200 de cada sabor), o mínimo da Favo de Mel. Esses mesmos números pagam a produção na Projeção, com os prazos de cada fornecedor.', 'Produto acabado mês a mês')}</h4>
      <div class="bv-tw"><table class="bv-table"><thead><tr><th>Mês</th><th class="bv-num">Estoque início</th><th class="bv-num">Produção</th><th class="bv-num">Saída (vendas + bonif.)</th><th class="bv-num">Estoque fim</th><th class="bv-num">Estoque de segurança ${info('Reserva para não faltar produto se as vendas vierem acima do previsto ou a produção atrasar. A produção sugerida garante que o estoque do fim do mês cubra a saída do mês seguinte mais essa reserva. Reserva = 30% da saída do mês seguinte, cerca de 9 dias de venda. A conta estatística pura (1,65 para 95% de chance de não faltar × 39% de variação das saídas no mês, medida nas semanas de out a dez, × reposição em 1 mês) daria 64%; ficou em 30% porque o arredondamento para lotes de 4.800 já sobra, em média, ~2.400 unidades por produção.', 'Estoque de segurança')}</th><th class="bv-num">Cobre (meses)</th></tr></thead><tbody>${linhas}</tbody></table></div>
      ${lote}`;
  }
  // filtro da tabela do lote: esconde as linhas que não batem e refaz os totais só com o que ficou visível
  const aplicarFiltroLote = (el) => {
    const q = filtroLote.trim().toLowerCase();
    el.querySelectorAll('.bv-lote-tab').forEach((tab) => {
      let custo = 0, pagar = 0; const gruposVis = new Set();
      tab.querySelectorAll('tbody tr[data-nome]').forEach((tr) => {
        const ok = !q || tr.dataset.nome.includes(q); tr.hidden = !ok;
        if (ok) { custo += Number(tr.dataset.custo) || 0; pagar += Number(tr.dataset.pagar) || 0; gruposVis.add(tr.dataset.grupo); }
      });
      tab.querySelectorAll('tbody tr.bv-lote-grupo').forEach((tr) => { tr.hidden = !gruposVis.has(tr.dataset.grupo); });
      const cpv = tab.querySelector('[data-lote-cpv]'), tot = Number(cpv.dataset.tot) || 1;
      tab.querySelector('[data-lote-rot]').textContent = q ? 'Total filtrado' : 'Total do lote';
      tab.querySelector('[data-lote-custo]').textContent = BV.brl0(custo);
      tab.querySelector('[data-lote-pagar]').textContent = BV.brl0(pagar);
      cpv.textContent = 'R$ ' + nf2.format(custo / tot);
    });
  };
  let loteCheio = false;
  dash.draw('producao-plano', (el) => {
    if (el.contains(document.activeElement) && document.activeElement.matches('input')) return;
    if (!el.dataset.ligado) {
      el.dataset.ligado = '1';
      el.addEventListener('input', (ev) => { if (ev.target.matches('[data-lote-filtro]')) { filtroLote = ev.target.value; aplicarFiltroLote(el); } });
      el.addEventListener('click', (ev) => { if (!ev.target.closest('[data-lote-expandir]')) return; loteCheio = !loteCheio; document.body.classList.toggle('bv-proj-travado', loteCheio); desenharProducao(el); aplicarFiltroLote(el); });
      document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && loteCheio) { loteCheio = false; document.body.classList.remove('bv-proj-travado'); desenharProducao(el); aplicarFiltroLote(el); } });
    }
    const se = dash.data('estoque'); if (se.status === 'ok') ESTOQUE = se.data;
    desenharProducao(el); aplicarFiltroLote(el);
  });

  dash.draw('estoque', (el) => {
    if (el.contains(document.activeElement) && document.activeElement.matches('input')) return;
    if (!el.dataset.ligado) {
      el.dataset.ligado = '1';
      el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.matches('input')) { ev.preventDefault(); ev.target.blur(); } });
      el.addEventListener('change', async (ev) => {
        const t = ev.target; if (!t.matches('[data-est-id]')) return;
        const txt = t.value.trim(), n = txt === '' ? null : num(txt);
        if (n !== null && (!isFinite(n) || n < 0)) { t.classList.add('bv-proj-erro'); return; }
        estMsg = 'Salvando…'; desenharEstoque(el);
        const { error } = await window.bvSupabase.rpc('estoque_salvar', { p_id: t.dataset.estId, p_campo: 'contagem', p_valor: n === null ? '' : String(n) });
        if (error) estMsg = 'Não salvou: ' + (window.bvTraduz ? window.bvTraduz(error) : error.message);
        else {
          const it = (ESTOQUE || []).find((x) => x.id === t.dataset.estId);
          if (it) { it.contagem = n; it.contagem_em = n === null ? null : hojeSP(); if (n !== null) it.saldo = n; else it.saldo = Number(it.comprado) - Number(it.consumido); }
          estMsg = 'Contagem salva. O saldo e a projeção já usam o número novo.';
        }
        desenharEstoque(el);
      });
    }
    desenharEstoque(el);
  });

  /* ---------- Central: período personalizado (de / até) ---------- */
  (() => {
    const caixa = document.getElementById('ctl-perf-datas'), ini = document.getElementById('ctl-perf-ini'), fim = document.getElementById('ctl-perf-fim');
    if (!caixa || !ini || !fim) return;
    const hojeIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
    const sincroniza = () => {
      const p = dash.params(), pers = p.perf_periodo === 'personalizado';
      caixa.hidden = !pers;
      ini.max = fim.max = hojeIso();
      if (document.activeElement !== ini) ini.value = p.perf_ini || '';
      if (document.activeElement !== fim) fim.value = p.perf_fim || '';
      if (pers && !(p.perf_ini && p.perf_fim)) dash.setParams({ perf_ini: hojeIso().slice(0, 8) + '01', perf_fim: hojeIso() });
    };
    const muda = () => {
      let a = ini.value, b = fim.value; if (!a || !b) return;
      if (a > b) [a, b] = [b, a];
      dash.setParams({ perf_ini: a, perf_fim: b, perf_periodo: 'personalizado' });
    };
    ini.addEventListener('change', muda); fim.addEventListener('change', muda);
    dash.onData(sincroniza); sincroniza();
  })();

  /* ---------- Central: unidades vendidas por sabor e preço médio ---------- */
  const saboresDe = (desc) => {
    const t = String(desc || '').toLowerCase();
    if (t.includes('peanut')) return [['Cookie Choco Peanut', 1]];
    if (/bu.n.ssimo|buenissimo/.test(t)) return [['Cookie Bueníssimo', 1]];
    if (t.includes('salted')) return [['Brownie Salted Caramel', 1]];
    if (/milk.*gianduia/.test(t)) return [['Brownie Milk Gianduia', 1]];
    if (t.includes('mista') || t.includes('degusta')) return SABORES.map((s) => [s, 0.25]);
    return [['Outros', 1]];
  };
  const CANAIS = [['pdv', 'PDV'], ['site', 'Site'], ['vendas_organicas', 'Venda orgânica']];
  dash.draw('vendas-sabor', (el) => {
    const s = dash.data('itens_dia'), pu = dash.data('pulso');
    if (s.status !== 'ok' || pu.status !== 'ok') { el.innerHTML = '<p class="bv-note">' + (s.status === 'loading' || pu.status === 'loading' ? 'Carregando…' : 'Não foi possível carregar as vendas por sabor.') + '</p>'; return; }
    const per = dash.params().perf_periodo || 'mes', r = pu.data.find((x) => x.periodo === per); if (!r) { el.innerHTML = ''; return; }
    const ini = String(r.inicio).slice(0, 10), fim = String(r.fim).slice(0, 10);
    const agg = {}, porCanal = Object.fromEntries(CANAIS.map(([c]) => [c, { un: 0, rec: 0 }]));
    for (const it of s.data) {
      const dt = String(it.data).slice(0, 10); if (dt < ini || dt > fim) continue;
      const un = Number(it.unidades) || 0, rec = Number(it.vendas) || 0, c = porCanal[it.canal] ? it.canal : 'vendas_organicas';
      porCanal[c].un += un; porCanal[c].rec += rec;
      for (const [sab, fr] of saboresDe(it.descricao)) {
        const a = (agg[sab] = agg[sab] || { un: 0, rec: 0, canal: {} });
        a.un += un * fr; a.rec += rec * fr; a.canal[c] = (a.canal[c] || 0) + un * fr;
      }
    }
    const totUn = Object.values(porCanal).reduce((a, x) => a + x.un, 0), totRec = Object.values(porCanal).reduce((a, x) => a + x.rec, 0);
    const ordem = [...SABORES, ...(agg.Outros ? ['Outros'] : [])];
    const pm = (rec, un) => (un > 0 ? BV.brl(rec / un) : '—');
    const corpo = ordem.map((sab) => { const a = agg[sab] || { un: 0, rec: 0, canal: {} };
      return `<tr><th scope="row">${esc(SAB_CURTO[sab] || sab)}</th><td class="bv-num"><b>${nf0.format(a.un)}</b></td><td class="bv-num">${totUn ? nf0.format((a.un / totUn) * 100) + '%' : '–'}</td>${CANAIS.map(([c]) => `<td class="bv-num">${nf0.format(a.canal[c] || 0)}</td>`).join('')}<td class="bv-num">${BV.brl0(a.rec)}</td><td class="bv-num">${pm(a.rec, a.un)}</td></tr>`; }).join('');
    const kpi = (rot, val, sub, txt) => `<div class="bv-kpi"><span class="bv-kpi-label">${rot} ${info(txt, rot)}</span><span class="bv-kpi-val">${val}</span><span class="bv-kpi-sub">${sub}</span></div>`;
    el.innerHTML = `
      <div class="bv-row"><span class="bv-eyebrow">Unidades vendidas por sabor e preço médio</span><span class="bv-note">${BV.data(r.inicio)} a ${BV.data(r.fim)}</span></div>
      <div class="bv-kpis">
        ${kpi('Unidades vendidas', nf0.format(totUn), 'todas as lojas, sem bonificações', 'Soma das unidades dos pedidos de venda no período: caixa ou display de 12 conta 12, caixa mista conta 3 de cada sabor. Bonificações não entram.')}
        ${kpi('Preço médio por unidade', pm(totRec, totUn), 'todos os canais', 'Receita dos produtos ÷ unidades, juntando PDV, site e venda orgânica. Já com os cupons e descontos do pedido e sem o frete cobrado.')}
        ${CANAIS.map(([c, nome]) => kpi('Preço médio · ' + nome, pm(porCanal[c].rec, porCanal[c].un), nf0.format(porCanal[c].un) + ' unidades', 'Receita dos produtos ÷ unidades, só no canal ' + nome + ' (com cupons e descontos, sem frete).')).join('')}
      </div>
      <div class="bv-tw"><table class="bv-table"><thead><tr><th>Sabor</th><th class="bv-num">Unidades</th><th class="bv-num">% das unidades</th>${CANAIS.map(([, n]) => `<th class="bv-num">${n} (un)</th>`).join('')}<th class="bv-num">Receita dos produtos</th><th class="bv-num">Preço médio/un</th></tr></thead>
        <tbody>${corpo}<tr class="bv-tot"><th scope="row">Total</th><td class="bv-num">${nf0.format(totUn)}</td><td class="bv-num">100%</td>${CANAIS.map(([c]) => `<td class="bv-num">${nf0.format(porCanal[c].un)}</td>`).join('')}<td class="bv-num">${BV.brl0(totRec)}</td><td class="bv-num">${pm(totRec, totUn)}</td></tr></tbody></table></div>
      <p class="bv-note">Pelos itens dos pedidos de venda do Bling no período escolhido no topo da Central. O desconto do pedido (cupom) é rateado entre os itens e o frete cobrado fica de fora: receita dos produtos + frete = faturamento. Caixa mista e kit degustação dividem as unidades e o valor igualmente entre os 4 sabores.</p>`;
  });

  /* ---------- Fichas técnicas operacionais (perfil Produção, financeiro e admin) ---------- */
  dash.loader('fichas_tecnicas', { description: 'Lê as fichas técnicas (insumos e quantidades de cada receita).', fn: ({ answer }) => bvLinhas(answer) });
  dash.loader('fichas_preparo', { description: 'Lê o modo de preparo de cada ficha técnica.', fn: ({ answer }) => bvLinhas(answer) });
  let fichaSel = null;
  try { fichaSel = localStorage.getItem('bv-ficha'); } catch (e) { fichaSel = null; }
  const dtBR = (iso) => (iso ? String(iso).slice(8, 10) + '/' + String(iso).slice(5, 7) + '/' + String(iso).slice(0, 4) : '');
  const desenharFichas = (el) => {
    const s = dash.data('fichas_tecnicas'), sp = dash.data('fichas_preparo');
    if (s.status !== 'ok') {
      el.innerHTML = '<p class="bv-note">' + (s.status === 'loading' ? 'Carregando as fichas técnicas…' : s.status === 'declined' ? 'As fichas técnicas não foram liberadas para o seu perfil. Peça ao admin o perfil Produção.' : 'Não foi possível carregar as fichas técnicas.') + '</p>';
      return;
    }
    // a versão mais nova de cada sabor
    const porCod = {};
    for (const r of s.data) { const v = String(r.vigente_desde).slice(0, 10); if (!porCod[r.codigo] || v > porCod[r.codigo].v) porCod[r.codigo] = { v, linhas: [] }; }
    for (const r of s.data) if (String(r.vigente_desde).slice(0, 10) === porCod[r.codigo].v) porCod[r.codigo].linhas.push(r);
    const ORDEM = ['BMG-UN', 'BSC-UN', 'CBU-UN', 'CCP-UN'].filter((c) => porCod[c]);
    if (!ORDEM.length) { el.innerHTML = '<p class="bv-note">Nenhuma ficha técnica cadastrada.</p>'; return; }
    if (!porCod[fichaSel]) fichaSel = ORDEM[0];
    const F = porCod[fichaSel], L = F.linhas.sort((a, b) => a.ordem - b.ordem), r0 = L[0];
    const rend = Number(r0.rendimento_g), un = Number(r0.unidades), peso = Number(r0.peso_un_g);
    const fmtQ = (q, m) => (Number(q) % 1 ? nf1.format(Number(q)) : nf0.format(Number(q))) + ' ' + (m === 'ml' ? 'ml' : 'g');
    const linhas = L.map((x) => `<tr><td>${esc(x.nome_ficha)}${x.fornecido_por === 'fabrica' ? '<span class="bv-est-forn">Favo de Mel compra</span>' : x.fornecido_por === 'belvor' ? '<span class="bv-est-forn">Bëlvor compra</span>' : ''}</td>
      <td class="bv-num" data-calc="${esc(JSON.stringify({ t: x.nome_ficha, s: SABOR_COD[fichaSel] || fichaSel, v: Number(x.quantidade), fmt: 'dec', f: 'Quantidade do insumo na receita (uma batelada), como na ficha técnica operacional.', p: [['Quantidade na receita', Number(x.quantidade), 'dec'], ['Rendimento da receita (g)', rend, 'dec']] }))}">${fmtQ(x.quantidade, x.medida)}</td>
      <td class="bv-num" data-calc="${esc(JSON.stringify({ t: x.nome_ficha + ' por unidade', s: SABOR_COD[fichaSel] || fichaSel, v: Number(x.quantidade) / un, fmt: 'dec2', f: 'Quantidade na receita ÷ unidades que a receita rende.', p: [['Quantidade na receita', Number(x.quantidade), 'dec'], ['÷ unidades da receita', un, 'dec2']] }))}">${nf2.format(Number(x.quantidade) / un)} ${x.medida === 'ml' ? 'ml' : 'g'}</td>
      <td class="bv-num">${nf1.format((Number(x.quantidade) / rend) * 100)}%</td></tr>`).join('');
    const total = L.reduce((a, x) => a + Number(x.quantidade), 0);
    const passos = sp.status === 'ok' ? sp.data.filter((p) => p.codigo === fichaSel && String(p.vigente_desde).slice(0, 10) === F.v).sort((a, b) => a.passo - b.passo) : [];
    let n = 0;
    const preparo = passos.length ? passos.map((p) => /^[A-ZÁÉÍÓÚÇÃÕÂÊ ]+ETAPA\b/.test(p.texto)
      ? `<li class="bv-ficha-etapa">${esc(p.texto)}</li>` : `<li><span class="bv-ficha-n">${++n}</span> ${esc(p.texto).replace(/\(VALIDAR\)/g, '<mark class="bv-ficha-validar">validar</mark>')}</li>`).join('')
      : `<li class="bv-note">${sp.status === 'loading' ? 'Carregando o modo de preparo…' : 'Sem modo de preparo cadastrado.'}</li>`;
    el.innerHTML = `
      <div class="bv-row"><div class="bv-ctrls bv-ficha-sabores" role="tablist" aria-label="Sabor">${ORDEM.map((c) => `<button type="button" class="dash-button" data-ficha="${c}" aria-pressed="${c === fichaSel}">${esc(SABOR_COD[c] || c)}</button>`).join('')}</div>
        <button type="button" class="dash-button" data-ficha-imprimir>Imprimir ficha</button></div>
      <h3 class="bv-h3">${esc(SABOR_COD[fichaSel] || r0.sku || fichaSel)}</h3>
      <p class="bv-note">Vale a partir do lote de ${dtBR(F.v)} · ficha atualizada em ${dtBR(r0.atualizada_em)} · ${esc(r0.fonte || '')}</p>
      <div class="bv-kpis">
        <div class="bv-kpi"><span class="bv-kpi-label">Rendimento da receita</span><span class="bv-kpi-val" data-calc="${esc(JSON.stringify({ t: 'Rendimento da receita', v: rend, fmt: 'dec', f: 'Soma de todos os insumos da receita, em gramas (a água conta 1 g por ml).', p: [['Soma dos insumos', total, 'dec']] }))}">${nf0.format(rend)} g</span></div>
        <div class="bv-kpi"><span class="bv-kpi-label">Peso por unidade</span><span class="bv-kpi-val">${nf0.format(peso)} g</span></div>
        <div class="bv-kpi"><span class="bv-kpi-label">Unidades por receita</span><span class="bv-kpi-val" data-calc="${esc(JSON.stringify({ t: 'Unidades por receita', v: un, fmt: 'dec2', f: 'Rendimento ÷ peso de cada unidade.', p: [['Rendimento (g)', rend, 'dec'], ['÷ peso por unidade (g)', peso, 'dec']] }))}">${nf2.format(un)}</span></div>
      </div>
      <h4 class="bv-h4">Composição</h4>
      <div class="bv-tw"><table class="bv-table bv-ficha-tab"><thead><tr><th>Insumo</th><th class="bv-num">Na receita</th><th class="bv-num">Por unidade</th><th class="bv-num">% da receita</th></tr></thead>
        <tbody>${linhas}<tr class="bv-tot"><th scope="row">Total</th><td class="bv-num">${nf1.format(total)} g</td><td class="bv-num">${nf2.format(total / un)} g</td><td class="bv-num">100%</td></tr></tbody></table></div>
      <h4 class="bv-h4">Modo de preparo</h4>
      <ol class="bv-ficha-preparo">${preparo}</ol>
      <p class="bv-note">Os passos marcados com "validar" ainda estão em teste na fábrica. Custos dos insumos ficam na aba Estoque e CPV, que só financeiro e admin veem.</p>`;
  };
  dash.draw('fichas', (el) => {
    if (!el.dataset.ligado) {
      el.dataset.ligado = '1';
      el.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-ficha]');
        if (b) { fichaSel = b.dataset.ficha; try { localStorage.setItem('bv-ficha', fichaSel); } catch (e) { /* sem armazenamento */ } desenharFichas(el); return; }
        if (ev.target.closest('[data-ficha-imprimir]')) window.print();
      });
    }
    desenharFichas(el);
  });

  /* ---------- Romaneio: conferência diária das notas fiscais com os romaneios da Cadência ----------
     Os romaneios vêm dos e-mails "Pedidos Expedidos" da VectorWMS (tarefa diária das 18h30, tabela romaneio_pedidos).
     Cada NF de saída do Bling desde 15/12/2026 aparece aqui: expedida (com o romaneio) ou pendente. */
  dash.loader('romaneio', { description: 'Lê a conferência das notas fiscais com os romaneios da Cadência.', fn: ({ answer }) => bvLinhas(answer) });
  let romFiltro = 'pend';
  const PEND = ['Não saiu hoje', 'Atrasado'], PROB = (s) => /^NF /.test(s), SAIU = (s) => /^Expedido/.test(s);
  const hm = (t) => (t ? String(t).slice(8, 10) + '/' + String(t).slice(5, 7) + ' ' + String(t).slice(11, 16) : '–');
  const desenharRomaneio = (el) => {
    const s = dash.data('romaneio');
    if (s.status !== 'ok') {
      el.innerHTML = '<p class="bv-note">' + (s.status === 'loading' ? 'Carregando a conferência do romaneio…' : s.status === 'declined' ? 'O romaneio não foi liberado para o seu perfil.' : 'Não foi possível carregar o romaneio.') + '</p>';
      return;
    }
    const R = s.data, hoje = hojeSP();
    const dia = (t) => String(t || '').slice(0, 10);
    const emitHoje = R.filter((r) => dia(r.emissao) === hoje), saiuHoje = R.filter((r) => SAIU(r.status) && dia(r.enviado) === hoje);
    const naoHoje = R.filter((r) => r.status === 'Não saiu hoje'), atras = R.filter((r) => r.status === 'Atrasado'), prob = R.filter((r) => PROB(r.status));
    const lista = (rs) => rs.map((r) => [`NF ${r.nf}${r.pedido ? ' · pedido #' + r.pedido : ''} · ${r.cliente || ''}`, 1, 'un']);
    const kpi = (rot, val, txt, rs, f) => `<div class="bv-kpi"><span class="bv-kpi-label">${esc(rot)} ${info(txt, rot)}</span><span class="bv-kpi-val" data-calc="${esc(JSON.stringify({ t: rot, s: dtBR(hoje), v: val, fmt: 'un', f: f, p: lista(rs) }))}">${nf0.format(val)}</span></div>`;
    const lido = R.length && R[0].lido_em ? new Date(R[0].lido_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : null;
    const vis = romFiltro === 'pend' ? R.filter((r) => !SAIU(r.status)) : R;
    const linhas = vis.map((r) => {
      const pend = !SAIU(r.status);
      const dias = r.dias == null ? '–' : r.status === 'Expedido' ? 'no dia' : r.dias + (r.dias === 1 ? ' dia' : ' dias');
      return `<tr${pend ? ' class="bv-rom-pend"' : ''}><td>${pend ? '<b>' + esc(r.status) + '</b>' : esc(r.status)}</td><td class="bv-num">${esc(r.nf)}</td><td class="bv-num">${r.pedido ? '#' + esc(r.pedido) : '–'}</td>
        <td class="bv-txt">${esc(r.cliente || '')}${r.situacao_nf && !/Autorizada|Emitida/.test(r.situacao_nf) ? `<span class="bv-est-forn">NF ${esc(r.situacao_nf.toLowerCase())} no Bling</span>` : ''}</td>
        <td>${hm(r.emissao)}</td><td class="bv-txt">${esc((r.transportadora || 'sem transportadora').replace(/ Serviços de Consultoria de Logística S\/A/i, ''))}</td><td>${esc(r.rastreio || '–')}</td>
        <td>${esc(r.romaneios || '–')}</td><td>${hm(r.enviado)}</td>
        <td class="bv-num" data-calc="${esc(JSON.stringify({ t: 'Dias até sair · NF ' + r.nf, v: r.dias, fmt: 'un', f: (pend ? 'Hoje − data de emissão da NF. Ainda não apareceu em nenhum romaneio.' : 'Data do romaneio − data de emissão da NF.') + ' Emissão: ' + hm(r.emissao) + (pend ? '.' : '. Saída: ' + hm(r.enviado) + ' (' + (r.romaneios || '') + ').') }))}">${dias}</td></tr>`;
    }).join('');
    const nPend = R.filter((r) => !SAIU(r.status)).length;
    el.innerHTML = `${nPend ? `<p class="bv-rom-alerta">⚠ ${nPend} ${nPend === 1 ? 'nota ainda não saiu' : 'notas ainda não saíram'}: ${naoHoje.length} de hoje, ${atras.length} para trás e ${prob.length} com problema na NF.</p>` : ''}<div class="bv-kpis">
        ${kpi('Notas emitidas hoje', emitHoje.length, 'Notas fiscais de saída emitidas hoje no Bling. São as que deveriam sair no romaneio de hoje.', emitHoje, 'NFs de saída emitidas hoje no Bling.')}
        ${kpi('Saíram hoje', saiuHoje.length, 'Notas que apareceram nos romaneios de hoje da Cadência (e-mails "Pedidos Expedidos" da VectorWMS), inclusive as emitidas em dias anteriores.', saiuHoje, 'NFs nos romaneios de hoje.')}
        ${kpi('Não saíram hoje', naoHoje.length, 'Emitidas hoje e ainda fora de qualquer romaneio. Se o romaneio do fim da tarde já chegou, a Cadência não despachou.', naoHoje, 'Emitidas hoje, sem romaneio.')}
        ${kpi('Ficaram para trás', atras.length, 'Emitidas em dias anteriores e que ainda não apareceram em nenhum romaneio. Cobrar a Cadência.', atras, 'Emitidas antes de hoje, sem romaneio.')}
        ${kpi('NF com problema', prob.length, 'Notas rejeitadas, canceladas, denegadas ou bloqueadas no Bling: não têm como sair até a nota ser corrigida.', prob, 'NFs com situação de erro no Bling.')}
      </div>
      <div class="bv-row" style="margin-top:16px"><div class="bv-proj-escolha" role="radiogroup" aria-label="Quais notas">
        <button type="button" role="radio" class="bv-proj-opt" data-rom="pend" aria-checked="${romFiltro === 'pend'}">Pendentes (${R.filter((r) => !SAIU(r.status)).length})</button>
        <button type="button" role="radio" class="bv-proj-opt" data-rom="todas" aria-checked="${romFiltro === 'todas'}">Todas (${R.length})</button></div></div>
      ${vis.length ? `<div class="bv-tw"><table class="bv-table bv-rom-tab"><thead><tr><th>Situação</th><th class="bv-num">NF</th><th class="bv-num">Pedido</th><th>Cliente</th><th>Emissão da NF</th><th>Transportadora</th><th>Rastreio</th><th>Romaneio</th><th>Saída</th><th class="bv-num">Dias</th></tr></thead><tbody>${linhas}</tbody></table></div>`
        : '<p class="bv-note">Nenhuma nota pendente: tudo o que foi emitido já saiu em algum romaneio.</p>'}
      <p class="bv-note">Controle desde 15/12/2026. Cada nota fiscal de saída do Bling é procurada nos romaneios da Cadência pelo número da NF. Os romaneios são lidos do Gmail todo dia às 18h30${lido ? ` (última leitura: ${lido})` : ''}; um romaneio que chegar depois entra na leitura do dia seguinte. Notas sem transportadora (retirada, PDV entregue por vocês) também aparecem: se não passam pela Cadência, desconsidere.</p>`;
  };
  // alerta amarelo na aba: quantas notas ainda não saíram (não saiu hoje, atrasadas e NF com problema)
  const marcarAbaRomaneio = () => {
    const s = dash.data('romaneio');
    const n = s.status === 'ok' ? s.data.filter((r) => !SAIU(r.status)).length : 0;
    document.querySelectorAll('.bv-tab[data-tab="romaneio"]').forEach((b) => {
      b.classList.toggle('bv-tab-alerta', n > 0);
      if (n > 0) { b.dataset.alerta = n; b.title = n + (n === 1 ? ' nota pendente' : ' notas pendentes') + ' no romaneio'; }
      else { delete b.dataset.alerta; b.removeAttribute('title'); }
    });
  };
  dash.onData(marcarAbaRomaneio);
  dash.draw('romaneio', (el) => {
    if (!el.dataset.ligado) {
      el.dataset.ligado = '1';
      el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-rom]'); if (b) { romFiltro = b.dataset.rom; desenharRomaneio(el); } });
    }
    desenharRomaneio(el);
  });
})();
