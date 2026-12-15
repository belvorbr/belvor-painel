/* Abas macro (Central, Metas, Financeiro, Setores, Marketing, Usuários) e sub-abas do Financeiro */
(() => {
  // abas com sub-abas: Financeiro (DRE, fluxo de caixa) e Estoque e CPV (estoque, CPV e ficha técnica)
  const SUBABAS = { financeiro: ['dre', 'caixa'], estoque_cpv: ['estoque', 'cpv'] };
  const ultima = { financeiro: 'dre', estoque_cpv: 'estoque' };
  const grupoDe = (nome) => Object.keys(SUBABAS).find((g) => SUBABAS[g].includes(nome));
  const pode = (el) => !el || !el.classList.contains('bv-sem-acesso');
  window.bvAbrir = (nome) => {
    if (SUBABAS[nome]) nome = ultima[nome];
    const sec = document.querySelector(`[data-sec="${nome}"]`);
    const tab = document.querySelector(`.bv-tab[data-tab="${grupoDe(nome) || nome}"]`);
    if (!sec || (tab && !pode(tab)) || (nome !== 'analise' && !tab)) {
      const primeira = [...document.querySelectorAll('.bv-tab')].find(pode);
      nome = primeira ? primeira.dataset.tab : 'metas';
      if (SUBABAS[nome]) nome = ultima[nome];
    }
    const macro = grupoDe(nome) || nome;
    if (SUBABAS[macro]) ultima[macro] = nome;
    document.querySelectorAll('[data-sec]').forEach((s) => { s.hidden = s.dataset.sec !== nome; });
    document.querySelectorAll('.bv-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === macro)));
    const sub = document.getElementById('bv-subtabs');
    sub.hidden = !SUBABAS[macro];
    sub.setAttribute('aria-label', macro === 'estoque_cpv' ? 'Estoque e CPV' : 'Financeiro');
    sub.querySelectorAll('.bv-subtab').forEach((b) => { b.hidden = b.dataset.grupo !== macro; b.setAttribute('aria-selected', String(b.dataset.sub === nome)); });
    dash.setLink(nome);
    dash.redesenhar();
  };
  document.querySelectorAll('.bv-tab').forEach((b) => b.addEventListener('click', () => window.bvAbrir(b.dataset.tab)));
  document.querySelectorAll('.bv-subtab').forEach((b) => b.addEventListener('click', () => window.bvAbrir(b.dataset.sub)));

  /* ---------- Usuários (só admin) ---------- */
  const sb = window.bvSupabase;
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined && txt !== null) e.textContent = txt; return e; };
  /* O que cada conjunto de dados mostra, em português. As permissões vêm do banco (painel_acessos_listar),
     então a lista sempre bate com o que a pessoa consegue ler de verdade. */
  const DADOS = {
    projecao: ['Financeiro', 'Projeção (premissas e saídas editáveis)'],
    estoque: ['Estoque', 'Estoque de embalagens (saldo, consumo, recompra)'],
    estoque_mes: ['Estoque', 'Consumo de embalagens por mês'],
    estoque_produto: ['Estoque', 'Estoque de produto acabado (contagem)'],
    producao_plano: ['Estoque', 'Produções programadas'],
    estoque_insumos: ['Estoque', 'Estoque de insumos na Favo de Mel (contagem)'],
    projecao_saidas_contas: ['Financeiro', 'Contas pagas por linha da projeção'],
    plano_bonif: ['Marketing', 'Plano de produtos para bonificação por área'],
    bonif_sabor_mes: ['Marketing', 'Bonificações que já saíram por setor e sabor'],
    vendas_dia: ['Vendas', 'Vendas por dia (site e PDV)'],
    canais_dia: ['Vendas', 'Vendas por canal (performance, influência, cupons, orgânico)'],
    canais_mes: ['Vendas', 'Metas do mês por canal e realizado'],
    pedidos_mes: ['Vendas', 'Pedidos e ticket médio por mês'],
    itens_dia: ['Vendas', 'Unidades vendidas por produto'],
    vendas_uf: ['Vendas', 'Mapa de vendas por estado'],
    pedidos_canal: ['Vendas', 'Pedidos um a um, com nome do cliente, cupom e comissão'],
    pdv_clientes: ['PDV', 'Clientes de PDV com CNPJ/CPF, receita e dias sem comprar'],
    meta_campanhas_dia: ['Performance', 'Campanhas do Meta: gasto, compras e ROAS por dia'],
    meta_plataforma: ['Performance', 'Meta por plataforma e posição (Facebook, Instagram)'],
    inbazz_creators: ['Influência', 'Creators cadastrados na Inbazz'],
    inbazz_mes: ['Influência', 'Vendas com cupom da Inbazz por mês'],
    ranking_creators: ['Influência', 'Ranking de creators por vendas'],
    envios_creator: ['Influência', 'Envios para cada creator e quanto custaram'],
    infl_posts: ['Influência', 'Posts e alcance dos creators no Instagram'],
    marketing_mes: ['Marketing', 'Investimento em marketing por mês'],
    metas_marketing: ['Marketing', 'Metas e limites de marketing do mês'],
    bonificacoes: ['Marketing', 'Bonificações: notas, destinatários e custo'],
    ig_perfil_dia: ['Marketing', 'Instagram da Bëlvor: seguidores e alcance'],
    ig_posts: ['Marketing', 'Instagram da Bëlvor: posts'],
    dre: ['Financeiro', 'DRE por competência (lucro e prejuízo)'],
    dre_detalhe: ['Financeiro', 'Detalhe de cada linha da DRE (pedidos, contas, notas)'],
    dre_caixa: ['Financeiro', 'DRE pela visão de caixa'],
    dre_categorias: ['Financeiro', 'Categorias do Bling em cada linha da DRE'],
    caixa: ['Financeiro', 'Contas a pagar e a receber (fornecedores, valores, vencimentos)'],
    frete_entrega: ['Financeiro', 'Custo de frete por mês'],
    parametros: ['Financeiro', 'Parâmetros de cálculo (impostos, taxas, custos)'],
    cpv_canal: ['Custos de produto', 'CPV por canal'],
    cpv_comp: ['Custos de produto', 'Composição do custo por produto'],
    cpv_conc: ['Custos de produto', 'Conciliação de insumos comprados e usados'],
    cpv_formato: ['Custos de produto', 'Custo unitário por formato'],
    cpv_lotes: ['Custos de produto', 'Custo por lote de produção'],
    cpv_receita: ['Custos de produto', 'Receitas (ficha técnica) dos produtos'],
    cpv_sku: ['Custos de produto', 'Custo por SKU'],
    lotes_prod: ['Custos de produto', 'Lotes de produção e valor de industrialização'],
    fichas_tecnicas: ['Produção', 'Fichas técnicas: insumos e quantidades de cada receita'],
    fichas_preparo: ['Produção', 'Fichas técnicas: modo de preparo'],
    romaneio: ['Logística', 'Romaneio: notas fiscais conferidas com os romaneios da Cadência'],
    sync: ['Sistema', 'Horário da última atualização dos dados'],
  };
  window.BV_DADOS = DADOS;
  const GRUPOS = ['Vendas', 'PDV', 'Performance', 'Influência', 'Marketing', 'Financeiro', 'Custos de produto', 'Estoque', 'Produção', 'Logística', 'Sistema'];
  const abasDoPerfil = () => [...document.querySelectorAll('.bv-tab[data-papeis]')].map((b) => ({
    id: b.dataset.tab,
    nome: b.dataset.tab === 'financeiro' ? 'Financeiro (DRE e Fluxo de caixa)' : b.dataset.tab === 'usuarios' ? 'Usuários (criar e mudar acessos)' : b.textContent.trim(),
    papeis: b.dataset.papeis.split(',').map((p) => p.trim()),
  }));
  const liberado = (papeis, permitidos) => papeis.some((p) => permitidos.includes(p));
  // monta a lista "o que será liberado" para um conjunto de perfis
  const resumoAcesso = (papeis, acessos, extras = [], mapa = {}) => {
    const abaOk = (a) => liberado(papeis, a.papeis) || extras.includes(a.id);
    const dsExtra = new Set(extras.flatMap((x) => mapa[x] || []));
    const box = el('div', 'bv-acesso');
    if (!papeis.length && !extras.length) { box.append(el('p', 'bv-note', 'Nenhum perfil nem aba marcados: a pessoa entra e vê "sem acesso".')); return box; }
    const abas = abasDoPerfil().filter(abaOk);
    const fechadas = abasDoPerfil().filter((a) => !abaOk(a));
    const ca = el('div', 'bv-acesso-col'); ca.append(el('span', 'bv-eyebrow', 'Abas que aparecem'));
    const ula = el('ul'); for (const a of abas) ula.append(el('li', 'bv-sim', a.nome)); ca.append(ula);
    if (fechadas.length) { const ulf = el('ul'); for (const a of fechadas) ulf.append(el('li', 'bv-nao', a.nome)); ca.append(el('span', 'bv-eyebrow', 'Abas escondidas'), ulf); }
    const cd = el('div', 'bv-acesso-col'); cd.append(el('span', 'bv-eyebrow', 'Dados que consegue ver'));
    const porGrupo = {}; const negados = [];
    for (const d of acessos) {
      const [g, nome] = DADOS[d.nome] || ['Outros', d.nome];
      if (liberado(papeis, d.papeis || []) || dsExtra.has(d.nome)) (porGrupo[g] = porGrupo[g] || []).push(nome); else negados.push(g);
    }
    for (const g of [...GRUPOS, 'Outros']) {
      if (!porGrupo[g]) continue;
      const det = el('details'); det.open = true; det.append(el('summary', null, `${g} · ${porGrupo[g].length}`));
      const ul = el('ul'); for (const n of porGrupo[g]) ul.append(el('li', 'bv-sim', n)); det.append(ul); cd.append(det);
    }
    const semNada = GRUPOS.filter((g) => !porGrupo[g] && negados.includes(g));
    if (semNada.length) cd.append(el('p', 'bv-note', 'Não vê nada de: ' + semNada.join(', ') + '.'));
    box.append(ca, cd);
    return box;
  };
  // quadro perfil × o que libera
  const matriz = (PAPEIS, acessos) => {
    const card = el('div', 'bv-card'); card.append(el('h3', 'bv-h3', 'O que cada perfil libera'));
    card.append(el('p', 'bv-note', 'Quem tem mais de um perfil vê a soma deles. Uma aba aparece, mas fica vazia nos blocos cujos dados o perfil não libera.'));
    const tw = el('div', 'bv-tw'); const t = el('table', 'bv-table bv-matriz'); const th = el('thead'); const hr = el('tr');
    hr.append(el('th', 'bv-txt', 'Aba ou dado'));
    for (const v of Object.values(PAPEIS)) hr.append(el('th', null, v));
    th.append(hr); t.append(th); const tb = el('tbody');
    const linha = (rot, permitidos) => { const tr = el('tr'); tr.append(el('td', 'bv-txt', rot)); for (const k of Object.keys(PAPEIS)) tr.append(el('td', permitidos.includes(k) ? 'bv-sim' : 'bv-nao', permitidos.includes(k) ? '✓' : '—')); tb.append(tr); };
    const grupo = (rot) => { const tr = el('tr', 'bv-tr-grupo'); const td = el('td', 'bv-txt', rot); td.colSpan = Object.keys(PAPEIS).length + 1; tr.append(td); tb.append(tr); };
    grupo('Abas');
    for (const a of abasDoPerfil()) linha(a.nome, a.papeis);
    for (const g of [...GRUPOS, 'Outros']) {
      const ds = acessos.filter((d) => (DADOS[d.nome] || ['Outros'])[0] === g); if (!ds.length) continue;
      grupo('Dados · ' + g);
      for (const d of ds) linha((DADOS[d.nome] || [g, d.nome])[1], d.papeis || []);
    }
    t.append(tb); tw.append(t); card.append(tw); return card;
  };

  /* Acesso por aba: o admin marca as abas que cada pessoa vê. Liberar uma aba libera os dados que ela mostra.
     Os perfis antigos ficam guardados só para quem já edita (metas, projeção, estoque); a tela não mostra mais perfis. */
  window.bvUsuarios = async () => {
    const c = document.getElementById('usuarios-conteudo'); if (!c) return;
    const [{ data: lista, error }, { data: acessosRaw }, { data: mapaRaw }] = await Promise.all([sb.rpc('painel_usuarios_listar'), sb.rpc('painel_acessos_listar'), sb.rpc('painel_abas_datasets')]);
    const acessos = acessosRaw || [], mapa = mapaRaw || {};
    c.replaceChildren();
    if (error) { c.append(el('p', 'bv-note', window.bvTraduz(error))); return; }
    const ABAS = abasDoPerfil().filter((a) => a.id !== 'usuarios');
    const rotulo = (a) => a.nome.split(' (')[0];
    // abas que a pessoa vê hoje: pelos perfis guardados + liberadas uma a uma
    const abasDe = (r) => (r.papeis || []).includes('admin') ? ABAS.map((a) => a.id) : ABAS.filter((a) => liberado(r.papeis || [], a.papeis) || (r.abas || []).includes(a.id)).map((a) => a.id);
    let atual = null; // pessoa em edição (para manter os perfis antigos que ainda batem com as abas marcadas)

    const form = el('form', 'bv-card');
    form.append(el('h3', 'bv-h3', 'Adicionar ou alterar acesso'));
    const email = el('input', 'bv-input'); email.type = 'email'; email.required = true; email.placeholder = 'email@exemplo.com';
    const nome = el('input', 'bv-input'); nome.placeholder = 'Nome';
    const l1 = el('label', 'bv-campo', 'E-mail'); l1.append(email); const l2 = el('label', 'bv-campo', 'Nome'); l2.append(nome);
    const checks = el('div', 'bv-checks'); const cba = {};
    for (const a of ABAS) { const l = el('label'); const i = el('input'); i.type = 'checkbox'; cba[a.id] = i; l.append(i, document.createTextNode(' ' + rotulo(a))); checks.append(l); }
    const adm = el('input'); adm.type = 'checkbox'; const ladm = el('label'); ladm.append(adm, document.createTextNode(' Administrador: vê todas as abas e cria usuários'));
    const ativo = el('input'); ativo.type = 'checkbox'; ativo.checked = true; const la = el('label'); la.append(ativo, document.createTextNode(' Acesso ativo'));
    const bt = el('button', 'bv-botao', 'Salvar'); bt.type = 'submit'; const m = el('p', 'bv-note');
    const previa = el('div');
    const marcadas = () => Object.keys(cba).filter((k) => cba[k].checked);
    const atualiza = () => {
      for (const k in cba) { cba[k].disabled = adm.checked; if (adm.checked) cba[k].checked = true; }
      previa.replaceChildren();
      if (!ativo.checked) { previa.append(el('p', 'bv-note', 'Acesso desativado: a pessoa não entra no painel.')); return; }
      const abas = adm.checked ? ABAS.map((a) => a.id) : marcadas();
      if (!abas.length) { previa.append(el('p', 'bv-note', 'Nenhuma aba marcada: a pessoa entra e vê "sem acesso".')); return; }
      const ds = new Set(abas.flatMap((x) => mapa[x] || []));
      const porGrupo = {};
      for (const d of acessos) if (adm.checked || ds.has(d.nome)) { const [g, n] = DADOS[d.nome] || ['Outros', d.nome]; (porGrupo[g] = porGrupo[g] || []).push(n); }
      const box = el('div', 'bv-acesso'); const cd = el('div', 'bv-acesso-col'); cd.append(el('span', 'bv-eyebrow', 'Dados que a pessoa vai ver'));
      for (const g of [...GRUPOS, 'Outros']) { if (!porGrupo[g]) continue; const det = el('details'); det.append(el('summary', null, `${g} · ${porGrupo[g].length}`)); const ul = el('ul'); for (const n of porGrupo[g]) ul.append(el('li', 'bv-sim', n)); det.append(ul); cd.append(det); }
      box.append(cd); previa.append(box);
    };
    for (const k in cba) cba[k].addEventListener('change', atualiza);
    adm.addEventListener('change', atualiza); ativo.addEventListener('change', atualiza);
    atualiza();
    const limpar = () => { atual = null; email.value = ''; nome.value = ''; adm.checked = false; ativo.checked = true; for (const k in cba) cba[k].checked = false; atualiza(); };
    form.append(l1, l2, el('span', 'bv-eyebrow', 'Abas que a pessoa vê'), el('p', 'bv-note', 'Marque as abas. Liberar uma aba libera também os dados que ela mostra.'), checks, ladm, la, previa, bt, m,
      el('p', 'bv-note', 'Depois de salvar, a pessoa abre o painel, clica em "Primeiro acesso: criar minha senha" com este e-mail e confirma pelo e-mail que recebe.'));
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const abas = marcadas();
      // perfis antigos: ficam só os que não abrem nenhuma aba desmarcada (eles guardam a permissão de editar)
      const antigos = (atual && atual.email === email.value.trim().toLowerCase() ? atual.papeis || [] : []).filter((p) => p !== 'admin');
      const mantidos = antigos.filter((p) => abasDoPerfil().filter((a) => a.id !== 'usuarios' && a.papeis.includes(p)).every((a) => abas.includes(a.id)));
      const papeis = adm.checked ? ['admin'] : mantidos;
      const { error: e } = await sb.rpc('painel_usuario_salvar', { p_email: email.value.trim(), p_nome: nome.value.trim() || null, p_papeis: papeis, p_ativo: ativo.checked, p_abas: adm.checked ? [] : abas });
      if (e) m.textContent = window.bvTraduz(e); else { limpar(); window.bvUsuarios(); }
    });

    const card = el('div', 'bv-card'); card.append(el('h3', 'bv-h3', 'Quem tem acesso'));
    const tw = el('div', 'bv-tw'); const t = el('table', 'bv-table'); const th = el('thead'); const hr = el('tr');
    for (const h of ['E-mail', 'Nome', 'Abas que vê', 'Ativo', '']) hr.append(el('th', 'bv-txt', h));
    th.append(hr); t.append(th); const tb = el('tbody');
    for (const r of lista || []) {
      const tr = el('tr'); const ed = el('button', 'bv-link', 'editar'); ed.type = 'button';
      ed.addEventListener('click', () => {
        atual = r; email.value = r.email; nome.value = r.nome || ''; ativo.checked = r.ativo; adm.checked = (r.papeis || []).includes('admin');
        const vis = abasDe(r); for (const k in cba) cba[k].checked = vis.includes(k);
        atualiza(); email.focus(); form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      const td = el('td', 'bv-txt'); td.append(ed);
      const vis = abasDe(r);
      tr.append(el('td', 'bv-txt', r.email), el('td', 'bv-txt', r.nome || '—'),
        el('td', 'bv-txt', !r.ativo ? 'nenhuma' : (r.papeis || []).includes('admin') ? 'Todas (administrador)' : ABAS.filter((a) => vis.includes(a.id)).map(rotulo).join(', ') || '—'),
        el('td', 'bv-txt', r.ativo ? 'sim' : 'não'), td);
      tb.append(tr);
    }
    t.append(tb); tw.append(t); card.append(tw);
    c.append(form, card);
  };

  window.bvIniciar();
})();
