// Listas com busca, filtros combinados e ordenacao. Todos os filtros ficam
// no endereco (#/rota?filtro=valor), entao uma busca pode ser salva,
// compartilhada ou aberta de novo.

import {
  icone, escapar, cartaoOportunidade, vazio, toast, anunciar, cabecalhoPagina, aviso,
} from '../ui.js';
import {
  filtrar, lerFiltros, escreverFiltros, FILTROS_VAZIOS, contarFiltrosAtivos, facetas, ORDENACOES, ROTULOS_STATUS,
  ROTULOS_NIVEL, ROTULOS_ESFERA, ROTULOS_REGIME, ORDEM_STATUS, estaAberto, ehEncerrado, ehRecente, diasParaEncerrar,
  temProvaFutura, JANELA_ENCERRANDO,
} from '../modelo.js';
import { store } from '../sessao.js';
import {
  debounce, plural, moedaCurta, dataBR, normalizar,
} from '../util.js';

const ESCOPOS = {
  ativos: { rotulo: 'Em andamento', filtro: (r, hoje) => !ehEncerrado(r, hoje) },
  abertas: { rotulo: 'Inscrições abertas', filtro: (r, hoje) => estaAberto(r, hoje) },
  encerrando: {
    rotulo: `Encerram em ${JANELA_ENCERRANDO} dias`,
    filtro: (r, hoje) => {
      if (!estaAberto(r, hoje)) return false;
      const d = diasParaEncerrar(r, hoje);
      return d !== null && d >= 0 && d <= JANELA_ENCERRANDO;
    },
  },
  provas: { rotulo: 'Com prova marcada', filtro: (r, hoje) => temProvaFutura(r, hoje) },
  encerrados: { rotulo: 'Encerrados', filtro: (r, hoje) => ehEncerrado(r, hoje) },
  todos: { rotulo: 'Todos', filtro: () => true },
};

const PRESETS = {
  concursos: {
    titulo: 'Concursos públicos',
    descricao: 'Seleções para cargos efetivos e empregos públicos no Espírito Santo, de órgãos municipais, estaduais e federais.',
    base: (r) => r.tipo === 'concurso_publico',
    escopos: ['ativos', 'abertas', 'encerrando', 'encerrados', 'todos'],
    escopoPadrao: 'ativos',
    ocultar: ['tipo'],
  },
  'processos-seletivos': {
    titulo: 'Processos seletivos',
    descricao: 'Seleções simplificadas para contratação temporária, designação temporária ou cadastro de reserva.',
    base: (r) => r.tipo === 'processo_seletivo_simplificado',
    escopos: ['ativos', 'abertas', 'encerrando', 'encerrados', 'todos'],
    escopoPadrao: 'ativos',
    ocultar: ['tipo'],
  },
  previstos: {
    titulo: 'Previstos e autorizados',
    descricao: '<b>Autorizado</b>: há autorização formal publicada e o edital ainda não saiu. <b>Previsto</b>: anunciado ou em estudo, sem autorização. Datas e vagas aqui são estimativas até o edital.',
    base: (r) => r.status === 'previsto' || r.status === 'autorizado',
    situacoes: ['autorizado', 'previsto'],
    ordPadrao: 'atualizacao',
  },
  buscar: {
    titulo: 'Busca avançada',
    descricao: 'Combine busca por texto com filtros de situação, local, escolaridade, área, remuneração, vagas e datas.',
    base: () => true,
    escopos: ['todos', 'ativos', 'abertas', 'encerrando', 'provas', 'encerrados'],
    escopoPadrao: 'todos',
  },
  novidades: {
    titulo: 'Novidades',
    descricao: 'Editais publicados ou oportunidades que entraram no painel nos últimos 30 dias.',
    base: (r, hoje) => ehRecente(r, hoje),
    ordPadrao: 'recentes',
  },
  historico: {
    titulo: 'Histórico',
    descricao: 'Concursos e seleções com inscrições encerradas, provas realizadas, homologados ou cancelados. A linha do tempo de cada um mostra as mudanças registradas.',
    base: (r, hoje) => ehEncerrado(r, hoje),
    situacoes: ['inscricoes_encerradas', 'prova_realizada', 'homologado', 'cancelado'],
    ordPadrao: 'atualizacao',
  },
};

const POR_PAGINA = 24;

const ROTULO_ESPECIAL_MUN = { estadual: 'Âmbito estadual (todo o ES)', diversos: 'Vários municípios' };

function opcaoMarcador(nome, valor, rotulo, marcado, n) {
  return `<label class="marcador"><input type="checkbox" name="${nome}" value="${escapar(valor)}" ${marcado ? 'checked' : ''}><span>${escapar(rotulo)}</span>${n !== undefined ? `<small>${n}</small>` : ''}</label>`;
}

function opcaoBotao(nome, valor, rotulo, marcado, n) {
  return `<label class="opcao"><input type="checkbox" name="${nome}" value="${escapar(valor)}" ${marcado ? 'checked' : ''}><span>${escapar(rotulo)}${n !== undefined ? ` <small>${n}</small>` : ''}</span></label>`;
}

export async function renderizar(alvo, ctx, rota) {
  const preset = PRESETS[rota.nome] || PRESETS.buscar;
  const hoje = ctx.hoje;
  const ocultar = preset.ocultar || [];
  let f = lerFiltros(rota.params);
  let escopo = preset.escopos ? (preset.escopos.includes(rota.params.get('escopo')) ? rota.params.get('escopo') : preset.escopoPadrao) : null;
  let limite = POR_PAGINA;

  const base = ctx.registros.filter((r) => preset.base(r, hoje));

  const rotaAtual = () => {
    const partes = escreverFiltros(f);
    const p = new URLSearchParams(partes);
    if (escopo && escopo !== preset.escopoPadrao) p.set('escopo', escopo);
    const qs = p.toString();
    return `#/${rota.nome}${qs ? `?${qs}` : ''}`;
  };

  const universo = () => (escopo ? base.filter((r) => ESCOPOS[escopo].filtro(r, hoje)) : base);

  const ordAtual = () => f.ord || (normalizar(f.q) ? 'relevancia' : (preset.ordPadrao || 'padrao'));

  // ------------------------------------------------------------ estrutura
  alvo.innerHTML = `
    ${cabecalhoPagina({
    titulo: preset.titulo,
    descricao: preset.descricao,
    acoes: `<button type="button" class="botao botao--p" id="salvar-busca">${icone('marcador', 'ic--p')}Salvar esta busca</button>`,
  })}
    ${preset.escopos ? `<div class="abas" role="tablist" aria-label="Recorte" id="escopos">${preset.escopos.map((e) => `<button type="button" role="tab" class="aba" data-escopo="${e}" aria-selected="${e === escopo}">${escapar(ESCOPOS[e].rotulo)} <small>${base.filter((r) => ESCOPOS[e].filtro(r, hoje)).length}</small></button>`).join('')}</div>` : ''}
    <div class="lista-layout mt">
      <form class="filtros" id="filtros" aria-label="Filtros" novalidate>
        <div class="filtros__cabeca"><h2>Filtros</h2><button type="button" class="botao botao--fantasma botao--p" data-limpar>Limpar</button></div>
        <div id="filtros-corpo"></div>
        <div class="filtros__rodape"><button type="button" class="botao" data-limpar>Limpar</button><button type="button" class="botao botao--primario" data-fechar-filtros id="ver-resultados">Ver resultados</button></div>
      </form>
      <div class="veu" id="veu-filtros" data-fechar-filtros hidden></div>
      <section class="resultados" aria-label="Resultados">
        <div class="busca-global" style="max-width:none;margin-bottom:12px">
          <label class="sr" for="q-lista">Buscar nesta lista</label>
          <span class="busca-global__icone" aria-hidden="true">${icone('busca')}</span>
          <input id="q-lista" class="entrada" type="search" value="${escapar(f.q)}" placeholder="Cargo, órgão, município, banca, área, “nível médio”, “R$ 5.000”…" enterkeyhint="search" style="padding-left:42px;height:44px">
        </div>
        <div class="resultados__barra">
          <button type="button" class="botao botao--p botao-filtros" id="abrir-filtros" aria-controls="filtros">${icone('filtro', 'ic--p')}Filtros <span id="n-filtros"></span></button>
          <p class="resultados__contagem" id="contagem" aria-live="polite"></p>
          <div class="resultados__ordem">
            <label for="ordem">Ordenar por</label>
            <select id="ordem" class="entrada"></select>
          </div>
        </div>
        <div class="chips resultados__chips" id="chips"></div>
        <div id="lista-resultados"></div>
        <div class="mais-resultados" id="mais"></div>
      </section>
    </div>`;

  const form = alvo.querySelector('#filtros');
  const corpo = alvo.querySelector('#filtros-corpo');
  const veu = alvo.querySelector('#veu-filtros');

  // -------------------------------------------------------------- filtros
  function montarFiltros() {
    const u = universo();
    const fac = facetas(u, hoje);
    const nAtivos = (k) => (Array.isArray(f[k]) ? f[k].length : (f[k] !== null && f[k] !== '' ? 1 : 0));
    const contador = (k) => (nAtivos(k) ? `<span class="contador">${nAtivos(k)}</span>` : '');
    const situacoes = preset.situacoes || ORDEM_STATUS;
    const municipios = [
      ...['estadual', 'diversos'].map((s) => ({ slug: s, nome: ROTULO_ESPECIAL_MUN[s] })),
      ...ctx.municipios.map((m) => ({ slug: m.slug, nome: m.nome })),
    ];
    const ordemMun = [...municipios].sort((a, b) => (fac.mun.get(b.slug) || 0) - (fac.mun.get(a.slug) || 0) || 0);
    const bancas = [...fac.banca.entries()].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
    const areas = [...fac.area.entries()].sort((a, b) => b[1] - a[1]);
    const aberto = (k) => (nAtivos(k) ? 'open' : '');

    corpo.innerHTML = `
      <fieldset class="filtro">
        <legend>Situação</legend>
        <div class="opcoes">${situacoes.filter((s) => fac.situacao.get(s) || f.situacao.includes(s)).map((s) => opcaoBotao('situacao', s, ROTULOS_STATUS[s], f.situacao.includes(s), fac.situacao.get(s) || 0)).join('') || '<span class="discreto">Nenhuma</span>'}</div>
      </fieldset>
      ${ocultar.includes('tipo') ? '' : `<fieldset class="filtro"><legend>Tipo</legend><div class="opcoes">
        ${opcaoBotao('tipo', 'concurso', 'Concurso público', f.tipo.includes('concurso'), u.filter((r) => r.tipo === 'concurso_publico').length)}
        ${opcaoBotao('tipo', 'seletivo', 'Processo seletivo', f.tipo.includes('seletivo'), u.filter((r) => r.tipo !== 'concurso_publico').length)}
      </div></fieldset>`}
      <details class="filtro" ${aberto('mun') || 'open'}>
        <summary>Município ${contador('mun')}</summary>
        <input type="search" class="entrada filtro__busca" placeholder="Filtrar ${ctx.municipios.length} municípios" data-filtrar-lista="mun" aria-label="Filtrar municípios">
        <div class="filtro__lista" data-lista="mun">${ordemMun.map((m) => opcaoMarcador('mun', m.slug, m.nome, f.mun.includes(m.slug), fac.mun.get(m.slug) || 0)).join('')}</div>
      </details>
      <details class="filtro" ${aberto('nivel') || 'open'}>
        <summary>Escolaridade ${contador('nivel')}</summary>
        ${['fundamental', 'medio', 'tecnico', 'superior', 'pos', 'nao_informado'].map((n) => opcaoMarcador('nivel', n, ROTULOS_NIVEL[n], f.nivel.includes(n), fac.nivel.get(n) || 0)).join('')}
        <p class="discreto" style="margin:6px 0 0">Quando o edital não informa, o registro aparece só em “Não informado no edital”.</p>
      </details>
      <details class="filtro" ${aberto('area')}>
        <summary>Área ${contador('area')}</summary>
        <div class="filtro__lista">${areas.map(([a, n]) => opcaoMarcador('area', a, a, f.area.includes(a), n)).join('') || '<span class="discreto">Sem áreas informadas</span>'}</div>
      </details>
      <details class="filtro" ${aberto('cargo')}>
        <summary>Cargo ${contador('cargo')}</summary>
        <input class="entrada" type="text" name="cargo" value="${escapar(f.cargo)}" placeholder="Ex.: professor, enfermeiro" aria-label="Nome do cargo">
      </details>
      <details class="filtro" ${aberto('sal_min') || aberto('sal_max')}>
        <summary>Remuneração</summary>
        <div class="filtro__par">
          <label class="campo"><span>Mínima (R$)</span><input class="entrada" type="number" inputmode="numeric" min="0" step="100" name="sal_min" value="${f.sal_min ?? ''}" placeholder="0"></label>
          <label class="campo"><span>Máxima (R$)</span><input class="entrada" type="number" inputmode="numeric" min="0" step="100" name="sal_max" value="${f.sal_max ?? ''}" placeholder="sem limite"></label>
        </div>
        <p class="discreto" style="margin:6px 0 0">Registros sem remuneração informada ficam de fora quando há valor no filtro.</p>
      </details>
      <details class="filtro" ${aberto('vagas_min') || aberto('cr')}>
        <summary>Vagas</summary>
        <label class="campo"><span>Vagas imediatas, no mínimo</span><input class="entrada" type="number" inputmode="numeric" min="0" name="vagas_min" value="${f.vagas_min ?? ''}" placeholder="qualquer"></label>
        <label class="campo mt"><span>Cadastro de reserva</span><select class="entrada" name="cr">
          <option value="" ${!f.cr ? 'selected' : ''}>Indiferente</option>
          <option value="sim" ${f.cr === 'sim' ? 'selected' : ''}>Com cadastro de reserva</option>
          <option value="nao" ${f.cr === 'nao' ? 'selected' : ''}>Sem cadastro de reserva</option>
        </select></label>
      </details>
      <details class="filtro" ${aberto('esfera')}>
        <summary>Esfera ${contador('esfera')}</summary>
        ${Object.keys(ROTULOS_ESFERA).filter((e) => fac.esfera.get(e) || f.esfera.includes(e)).map((e) => opcaoMarcador('esfera', e, ROTULOS_ESFERA[e], f.esfera.includes(e), fac.esfera.get(e) || 0)).join('')}
      </details>
      <details class="filtro" ${aberto('regime')}>
        <summary>Regime ${contador('regime')}</summary>
        ${Object.keys(ROTULOS_REGIME).filter((e) => fac.regime.get(e) || f.regime.includes(e)).map((e) => opcaoMarcador('regime', e, ROTULOS_REGIME[e], f.regime.includes(e), fac.regime.get(e) || 0)).join('')}
      </details>
      <details class="filtro" ${aberto('banca')}>
        <summary>Banca ${contador('banca')}</summary>
        <input type="search" class="entrada filtro__busca" placeholder="Filtrar bancas" data-filtrar-lista="banca" aria-label="Filtrar bancas">
        <div class="filtro__lista" data-lista="banca">${bancas.map(([b, n]) => opcaoMarcador('banca', b, b === 'nao_informado' ? 'Não informada' : b, f.banca.includes(b), n)).join('')}</div>
      </details>
      <details class="filtro" ${aberto('insc_de') || aberto('insc_ate')}>
        <summary>Fim das inscrições</summary>
        <div class="filtro__par">
          <label class="campo"><span>De</span><input class="entrada" type="date" name="insc_de" value="${escapar(f.insc_de)}"></label>
          <label class="campo"><span>Até</span><input class="entrada" type="date" name="insc_ate" value="${escapar(f.insc_ate)}"></label>
        </div>
      </details>
      <details class="filtro" ${aberto('prova_de') || aberto('prova_ate')}>
        <summary>Data da prova</summary>
        <div class="filtro__par">
          <label class="campo"><span>De</span><input class="entrada" type="date" name="prova_de" value="${escapar(f.prova_de)}"></label>
          <label class="campo"><span>Até</span><input class="entrada" type="date" name="prova_ate" value="${escapar(f.prova_ate)}"></label>
        </div>
      </details>`;
  }

  function lerFormulario() {
    const dados = new FormData(form);
    const novo = { ...FILTROS_VAZIOS, q: f.q, ord: f.ord };
    for (const k of ['tipo', 'situacao', 'mun', 'nivel', 'esfera', 'area', 'banca', 'regime']) novo[k] = dados.getAll(k).map(String);
    for (const k of ['sal_min', 'sal_max', 'vagas_min']) {
      const v = dados.get(k);
      novo[k] = v !== null && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null;
    }
    for (const k of ['cargo', 'cr', 'insc_de', 'insc_ate', 'prova_de', 'prova_ate']) novo[k] = String(dados.get(k) || '').trim();
    // Campos ocultos (ex.: tipo nas paginas de concursos) mantem o valor da URL.
    for (const k of ocultar) novo[k] = f[k];
    return novo;
  }

  // ------------------------------------------------------------- chips
  function chipsAtivos() {
    const chips = [];
    const add = (k, v, rotulo) => chips.push({ k, v, rotulo });
    f.situacao.forEach((v) => add('situacao', v, ROTULOS_STATUS[v] || v));
    if (!ocultar.includes('tipo')) f.tipo.forEach((v) => add('tipo', v, v === 'concurso' ? 'Concurso público' : 'Processo seletivo'));
    f.mun.forEach((v) => add('mun', v, ROTULO_ESPECIAL_MUN[v] || ctx.municipioPorSlug.get(v)?.nome || v));
    f.nivel.forEach((v) => add('nivel', v, ROTULOS_NIVEL[v] || v));
    f.area.forEach((v) => add('area', v, v));
    f.esfera.forEach((v) => add('esfera', v, ROTULOS_ESFERA[v] || v));
    f.regime.forEach((v) => add('regime', v, ROTULOS_REGIME[v] || v));
    f.banca.forEach((v) => add('banca', v, v === 'nao_informado' ? 'Banca não informada' : v));
    if (f.cargo) add('cargo', null, `Cargo: ${f.cargo}`);
    if (f.sal_min !== null) add('sal_min', null, `A partir de ${moedaCurta(f.sal_min)}`);
    if (f.sal_max !== null) add('sal_max', null, `Até ${moedaCurta(f.sal_max)}`);
    if (f.vagas_min !== null) add('vagas_min', null, `${plural(f.vagas_min, 'vaga')} ou mais`);
    if (f.cr) add('cr', null, f.cr === 'sim' ? 'Com cadastro de reserva' : 'Sem cadastro de reserva');
    if (f.insc_de) add('insc_de', null, `Inscrições até depois de ${dataBR(f.insc_de)}`);
    if (f.insc_ate) add('insc_ate', null, `Inscrições terminam até ${dataBR(f.insc_ate)}`);
    if (f.prova_de) add('prova_de', null, `Prova a partir de ${dataBR(f.prova_de)}`);
    if (f.prova_ate) add('prova_ate', null, `Prova até ${dataBR(f.prova_ate)}`);
    return chips;
  }

  // ---------------------------------------------------------- resultados
  function atualizar({ refazerFiltros = false, anunciarTotal = true } = {}) {
    if (refazerFiltros) montarFiltros();
    const { itens, consulta } = filtrar(universo(), { ...f, ord: ordAtual() }, hoje, ctx.indices);
    const total = itens.length;
    const nFiltros = contarFiltrosAtivos(f, ocultar);

    // ordenacao
    const sel = alvo.querySelector('#ordem');
    const ord = ordAtual();
    sel.innerHTML = Object.entries(ORDENACOES)
      .filter(([k]) => k !== 'relevancia' || normalizar(f.q))
      .map(([k, v]) => `<option value="${k}" ${k === ord ? 'selected' : ''}>${escapar(v)}</option>`).join('');

    // contagem e interpretacao da busca
    const extras = [];
    if (consulta.salarioMin !== null && f.sal_min === null) extras.push(`remuneração a partir de ${moedaCurta(consulta.salarioMin)}`);
    if (consulta.niveis.length) extras.push(consulta.niveis.map((n) => ROTULOS_NIVEL[n].toLowerCase()).join(' ou '));
    alvo.querySelector('#contagem').innerHTML = `<b>${total.toLocaleString('pt-BR')}</b> ${total === 1 ? 'oportunidade' : 'oportunidades'}${f.q ? ` para “${escapar(f.q)}”` : ''}${extras.length ? ` <span class="discreto">(entendi: ${escapar(extras.join('; '))})</span>` : ''}`;
    alvo.querySelector('#n-filtros').textContent = nFiltros ? `(${nFiltros})` : '';
    alvo.querySelector('#ver-resultados').textContent = `Ver ${plural(total, 'resultado')}`;

    // chips
    const chips = chipsAtivos();
    alvo.querySelector('#chips').innerHTML = chips.length ? `${chips.map((c, i) => `<span class="chip">${escapar(c.rotulo)}<button type="button" data-chip="${i}" aria-label="Remover filtro ${escapar(c.rotulo)}">${icone('fechar')}</button></span>`).join('')}<button type="button" class="botao botao--fantasma botao--p" data-limpar>Limpar filtros</button>` : '';
    alvo.querySelector('#chips').hidden = !chips.length;
    alvo.querySelector('#chips')._chips = chips;

    // lista
    const lista = alvo.querySelector('#lista-resultados');
    if (!total) {
      const sugestao = nFiltros || f.q
        ? `<button type="button" class="botao" data-limpar>${icone('fechar', 'ic--p')}Limpar filtros e busca</button>`
        : '';
      const outroEscopo = escopo && escopo !== 'todos' && preset.escopos?.includes('todos')
        ? ` <button type="button" class="botao" data-escopo="todos">Ver também encerrados</button>` : '';
      lista.innerHTML = `<div class="cartao">${vazio({ icone: 'busca', titulo: 'Nenhuma oportunidade encontrada', texto: 'Tente outros termos, menos filtros ou outro recorte. A busca ignora acentos e maiúsculas e entende plural.', acao: `<div class="alinha" style="justify-content:center">${sugestao}${outroEscopo}</div>` })}</div>`;
    } else {
      lista.innerHTML = `<div class="grade-cartoes">${itens.slice(0, limite).map((x) => cartaoOportunidade(x.reg, ctx, { destaque: consulta.destaque, cargos: x.cargos })).join('')}</div>`;
    }
    const mais = alvo.querySelector('#mais');
    mais.innerHTML = total > limite ? `<button type="button" class="botao" id="mostrar-mais">Mostrar mais ${Math.min(POR_PAGINA, total - limite)} de ${total - limite} restantes</button>` : '';
    if (anunciarTotal) anunciar(`${plural(total, 'oportunidade encontrada', 'oportunidades encontradas')}`);
    history.replaceState(null, '', rotaAtual());
  }

  // -------------------------------------------------------------- eventos
  const aoMudar = debounce(() => {
    f = lerFormulario();
    limite = POR_PAGINA;
    atualizar({ refazerFiltros: false });
  }, 180);

  form.addEventListener('change', (e) => {
    if (e.target.matches('[data-filtrar-lista]')) return;
    aoMudar();
  });
  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-filtrar-lista]')) {
      const termo = normalizar(t.value);
      form.querySelectorAll(`[data-lista="${t.dataset.filtrarLista}"] .marcador`).forEach((l) => {
        l.hidden = termo && !normalizar(l.textContent).includes(termo);
      });
      return;
    }
    if (t.type === 'text' || t.type === 'number') aoMudar();
  });
  form.addEventListener('submit', (e) => e.preventDefault());

  const campoQ = alvo.querySelector('#q-lista');
  campoQ.addEventListener('input', debounce(() => {
    f.q = campoQ.value.trim();
    limite = POR_PAGINA;
    atualizar();
  }, 160));
  campoQ.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); campoQ.blur(); } });

  alvo.querySelector('#ordem').addEventListener('change', (e) => {
    f.ord = e.target.value === (normalizar(f.q) ? 'relevancia' : (preset.ordPadrao || 'padrao')) ? '' : e.target.value;
    atualizar({ anunciarTotal: false });
  });

  function abrirFiltros(abrir) {
    form.classList.toggle('aberto', abrir);
    veu.hidden = !abrir;
    document.body.style.overflow = abrir ? 'hidden' : '';
    if (abrir) form.querySelector('input, select, button')?.focus();
    else alvo.querySelector('#abrir-filtros').focus();
  }

  alvo.addEventListener('click', (e) => {
    const t = e.target;
    const escopoBtn = t.closest('[data-escopo]');
    if (escopoBtn) {
      escopo = escopoBtn.dataset.escopo;
      alvo.querySelectorAll('#escopos [data-escopo]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.escopo === escopo)));
      limite = POR_PAGINA;
      atualizar({ refazerFiltros: true });
      return;
    }
    if (t.closest('[data-limpar]')) {
      const manter = Object.fromEntries(ocultar.map((k) => [k, f[k]]));
      f = { ...FILTROS_VAZIOS, ...manter, ord: f.ord };
      campoQ.value = '';
      limite = POR_PAGINA;
      atualizar({ refazerFiltros: true });
      toast('Filtros limpos', { icone: 'filtro' });
      return;
    }
    const chip = t.closest('[data-chip]');
    if (chip) {
      const c = alvo.querySelector('#chips')._chips[Number(chip.dataset.chip)];
      if (c) {
        if (Array.isArray(f[c.k])) f[c.k] = f[c.k].filter((v) => v !== c.v);
        else f[c.k] = FILTROS_VAZIOS[c.k];
        atualizar({ refazerFiltros: true });
        alvo.querySelector('#chips button')?.focus();
      }
      return;
    }
    if (t.closest('#mostrar-mais')) {
      limite += POR_PAGINA;
      atualizar({ anunciarTotal: false });
      return;
    }
    if (t.closest('#abrir-filtros')) { abrirFiltros(true); return; }
    if (t.closest('[data-fechar-filtros]')) { abrirFiltros(false); return; }
    if (t.closest('#salvar-busca')) {
      const sugestao = [preset.titulo, f.q && `“${f.q}”`, ...chipsAtivos().slice(0, 3).map((c) => c.rotulo)].filter(Boolean).join(' · ');
      store.salvarBusca(sugestao.slice(0, 120), rotaAtual(), hoje);
      toast('Busca salva na sua área pessoal', { icone: 'marcador', acao: { href: '#/favoritos', rotulo: 'Ver' } });
    }
  });

  const aoTeclar = (e) => { if (e.key === 'Escape' && form.classList.contains('aberto')) abrirFiltros(false); };
  document.addEventListener('keydown', aoTeclar);

  montarFiltros();
  atualizar({ anunciarTotal: false });

  const desatualizado = preset === PRESETS.previstos
    ? aviso('atencao', '<p>Concursos previstos e autorizados ainda não têm edital: vagas, cargos e datas podem mudar ou não se confirmar.</p>')
    : '';
  if (desatualizado) alvo.querySelector('.resultados').insertAdjacentHTML('afterbegin', `<div style="margin-bottom:12px">${desatualizado}</div>`);

  return {
    titulo: preset.titulo,
    limpar: () => {
      document.removeEventListener('keydown', aoTeclar);
      document.body.style.overflow = '';
    },
  };
}
