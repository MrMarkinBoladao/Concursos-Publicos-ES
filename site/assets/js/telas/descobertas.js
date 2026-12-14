// "Novas oportunidades detectadas": achados da coleta automatica
// (descobertas/). Nada aqui e promovido a registro conferido: a tela apenas
// separa o que ja esta no painel, o que aguarda conferencia e o que deixou de
// aparecer na fonte.

import {
  icone, escapar, vazio, aviso, cabecalhoPagina, linkExterno,
} from '../ui.js';
import { ROTULOS_FONTE, ROTULOS_STATUS, tituloCargos } from '../modelo.js';
import { carregarExtra } from '../dados.js';
import {
  ausente, dataBR, dataCurta, normalizar, plural, debounce,
} from '../util.js';

const SITUACOES = {
  pendente: {
    rotulo: 'Aguardando conferência', curto: 'Aguardando', selo: 'selo--alerta',
    texto: 'Apareceu numa fonte monitorada e ainda não foi conferido nem incluído no painel.',
  },
  relacionado: {
    rotulo: 'Já está no painel', curto: 'No painel', selo: 'selo--ok',
    texto: 'Corresponde a uma oportunidade já conferida. Os dados do painel valem mais que o achado.',
  },
  ausente: {
    rotulo: 'Deixou de aparecer', curto: 'Sumiu da fonte', selo: 'selo--neutro',
    texto: 'Foi visto antes, mas não aparece mais na fonte. Pode ter saído da listagem ou sido removido.',
  },
};

const CATEGORIAS = {
  oportunidade: { rotulo: 'Oportunidades', texto: 'Concursos e seletivos listados por portais, bancas e páginas oficiais.' },
  ato_diario: { rotulo: 'Atos em diários oficiais', texto: 'Publicações em diários oficiais que citam concurso ou seleção.' },
};

const POR_PAGINA = 30;

function chaveBusca(it) {
  return normalizar([it.titulo, it.orgao, it.orgao_sigla, it.municipio, it.municipio_slug, (it.editais_citados || []).join(' ')].filter(Boolean).join(' '));
}

function itemHtml(it, ctx) {
  const sit = SITUACOES[it.situacao] || SITUACOES.pendente;
  const reg = it.registro_repositorio ? ctx.porId.get(it.registro_repositorio) : null;
  const muni = it.municipio || (it.municipio_slug ? ctx.municipioPorSlug.get(it.municipio_slug)?.nome : null);
  const insc = it.inscricoes || {};
  const meta = [
    muni ? `${icone('local', 'ic--p')}${escapar(muni)}` : '',
    `${icone('camadas', 'ic--p')}${escapar(ROTULOS_FONTE[it.fonte_tipo] || 'Fonte')}`,
    it.data_publicacao_ato ? `${icone('edital', 'ic--p')}Publicado em ${escapar(dataBR(it.data_publicacao_ato))}` : '',
    insc.inicio || insc.fim ? `${icone('calendario', 'ic--p')}Inscrições ${insc.inicio ? `de ${escapar(dataBR(insc.inicio))} ` : ''}${insc.fim ? `até ${escapar(dataBR(insc.fim))}` : ''} <em>(segundo a fonte)</em>` : '',
    it.vagas_informadas != null ? `${icone('vagas', 'ic--p')}${escapar(plural(it.vagas_informadas, 'vaga informada', 'vagas informadas'))}` : '',
    it.status_estimado ? `${icone('info', 'ic--p')}Situação estimada: ${escapar(ROTULOS_STATUS[it.status_estimado] || it.status_estimado)}` : '',
    (it.editais_citados || []).length ? `${icone('edital', 'ic--p')}${escapar(it.editais_citados.slice(0, 3).join(', '))}` : '',
  ].filter(Boolean).map((m) => `<span>${m}</span>`).join('');
  const titulo = ausente(it.titulo) ? (it.orgao || 'Achado sem título') : it.titulo;
  return `<article class="achado">
    <div class="achado__titulo">${escapar(titulo)}${it.orgao && normalizar(it.orgao) !== normalizar(titulo) ? ` <span class="discreto">· ${escapar(it.orgao)}</span>` : ''}</div>
    <div class="achado__meta">${meta}</div>
    <div class="achado__acoes">
      ${linkExterno(it.url, `${icone('externo', 'ic--p')}Ver na fonte`)}
      ${reg ? `<a href="#/oportunidade/${encodeURIComponent(reg.id)}">${icone('direita', 'ic--p')}Abrir no painel: ${escapar(tituloCargos(reg, 1))}</a>` : ''}
    </div>
    <div class="achado__lado">
      <span class="selo ${sit.selo}" title="${escapar(sit.texto)}">${escapar(sit.curto)}</span>
      <span class="discreto" title="Primeira detecção em ${escapar(dataBR(it.primeira_deteccao))}">Visto ${escapar(dataCurta(it.primeira_deteccao))}${it.ultima_deteccao && it.ultima_deteccao !== it.primeira_deteccao ? ` – ${escapar(dataCurta(it.ultima_deteccao))}` : ''}</span>
    </div>
  </article>`;
}

export async function renderizar(alvo, ctx, rota) {
  alvo.innerHTML = `${cabecalhoPagina({ titulo: 'Novas detecções', descricao: 'Carregando os achados da coleta automática…' })}<div class="cartao"><div class="esqueleto" style="height:220px"></div></div>`;
  const dados = await carregarExtra('descobertas.json');
  const itens = dados.itens || [];
  itens.forEach((it) => { it._busca = chaveBusca(it); });

  const p = rota.params;
  const estado = {
    categoria: CATEGORIAS[p.get('categoria')] ? p.get('categoria') : 'oportunidade',
    situacao: SITUACOES[p.get('situacao')] ? p.get('situacao') : 'pendente',
    municipio: p.get('municipio') || '',
    q: p.get('q') || '',
    limite: POR_PAGINA,
  };

  const municipios = [...new Set(itens.map((it) => it.municipio_slug).filter(Boolean))]
    .map((slug) => ({ slug, nome: ctx.municipioPorSlug.get(slug)?.nome || slug }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  const contagem = dados.contagem || {};
  const ausentesOcultos = Math.max(0, (contagem.ato_diario?.ausente || 0) - itens.filter((it) => it.categoria === 'ato_diario' && it.situacao === 'ausente').length);

  alvo.innerHTML = `${cabecalhoPagina({
    titulo: 'Novas detecções',
    descricao: `O que a coleta automática encontrou nos últimos ${dados.janela_dias || 90} dias. Atualizado em ${escapar(dataBR(String(dados.gerado_em || '').slice(0, 10)))}.`,
  })}
    ${aviso('atencao', `<p><b>Achados não são dados conferidos.</b> ${escapar(dados.aviso || '')} Um achado só vira oportunidade do painel depois de conferido no edital ou na fonte oficial.</p>`)}
    <div class="abas mt" role="tablist" aria-label="Tipo de achado">
      ${Object.entries(CATEGORIAS).map(([k, c]) => {
        const total = Object.values(contagem[k] || {}).reduce((a, b) => a + b, 0);
        return `<button type="button" role="tab" class="aba" data-categoria="${k}" aria-selected="${estado.categoria === k}">${escapar(c.rotulo)} <small>${total}</small></button>`;
      }).join('')}
    </div>
    <p class="discreto" id="desc-categoria"></p>
    <div class="cartao mt">
      <div class="filtros-linha" style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">
        <div class="chips" role="group" aria-label="Situação" id="chips-situacao"></div>
        <label class="sr" for="d-municipio">Município</label>
        <select class="entrada" id="d-municipio" style="max-width:220px">
          <option value="">Todos os municípios</option>
          ${municipios.map((m) => `<option value="${escapar(m.slug)}" ${estado.municipio === m.slug ? 'selected' : ''}>${escapar(m.nome)}</option>`).join('')}
        </select>
        <label class="sr" for="d-q">Filtrar achados</label>
        <input class="entrada" id="d-q" type="search" placeholder="Filtrar por órgão, cidade ou edital" value="${escapar(estado.q)}" style="flex:1;min-width:200px">
      </div>
      <p class="discreto mt" id="d-explica"></p>
    </div>
    <div class="cartao mt" style="padding:0" id="d-lista" aria-live="polite"></div>
    <div class="mais-resultados" id="d-mais"></div>
    <p class="discreto mt">Atos de diário oficial que deixaram de aparecer${ausentesOcultos ? ` (${ausentesOcultos})` : ''} não são listados aqui, porque os diários só mostram as publicações mais recentes. A trilha completa está na pasta <code>descobertas/</code> do repositório.</p>`;

  const lista = alvo.querySelector('#d-lista');
  const mais = alvo.querySelector('#d-mais');

  function sincronizarUrl() {
    const q = new URLSearchParams();
    if (estado.categoria !== 'oportunidade') q.set('categoria', estado.categoria);
    if (estado.situacao !== 'pendente') q.set('situacao', estado.situacao);
    if (estado.municipio) q.set('municipio', estado.municipio);
    if (estado.q) q.set('q', estado.q);
    const s = q.toString();
    history.replaceState(null, '', `#/descobertas${s ? `?${s}` : ''}`);
  }

  function desenhar() {
    alvo.querySelectorAll('[data-categoria]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.categoria === estado.categoria)));
    alvo.querySelector('#desc-categoria').textContent = CATEGORIAS[estado.categoria].texto;
    const daCategoria = itens.filter((it) => it.categoria === estado.categoria);
    alvo.querySelector('#chips-situacao').innerHTML = Object.entries(SITUACOES).map(([k, s]) => {
      const n = contagem[estado.categoria]?.[k] ?? daCategoria.filter((it) => it.situacao === k).length;
      return `<button type="button" class="chip" data-situacao="${k}" aria-pressed="${estado.situacao === k}">${escapar(s.rotulo)} <b>${n}</b></button>`;
    }).join('');
    alvo.querySelector('#d-explica').textContent = SITUACOES[estado.situacao].texto;

    const termo = normalizar(estado.q);
    const filtrados = daCategoria
      .filter((it) => it.situacao === estado.situacao)
      .filter((it) => !estado.municipio || it.municipio_slug === estado.municipio)
      .filter((it) => !termo || termo.split(/\s+/).every((t) => it._busca.includes(t)))
      .sort((a, b) => String(b.ultima_deteccao || '').localeCompare(String(a.ultima_deteccao || '')) || String(b.primeira_deteccao || '').localeCompare(String(a.primeira_deteccao || '')));

    if (!filtrados.length) {
      const semNada = estado.situacao === 'pendente' && !termo && !estado.municipio;
      lista.innerHTML = vazio({
        icone: semNada ? 'checkCirculo' : 'radar',
        titulo: semNada ? 'Nada aguardando conferência' : 'Nenhum achado com esses filtros',
        texto: semNada ? 'Tudo o que a coleta encontrou nessa categoria já está no painel ou deixou de aparecer.' : 'Tente outra situação, outro município ou limpe o filtro de texto.',
      });
      mais.innerHTML = '';
      return;
    }
    lista.innerHTML = filtrados.slice(0, estado.limite).map((it) => itemHtml(it, ctx)).join('');
    const resto = filtrados.length - estado.limite;
    mais.innerHTML = resto > 0 ? `<button type="button" class="botao" data-mais>Mostrar mais ${Math.min(POR_PAGINA, resto)} de ${resto} restantes</button>` : '';
  }

  desenhar();

  alvo.addEventListener('click', (e) => {
    const cat = e.target.closest('[data-categoria]');
    if (cat) { estado.categoria = cat.dataset.categoria; estado.limite = POR_PAGINA; desenhar(); sincronizarUrl(); return; }
    const sit = e.target.closest('[data-situacao]');
    if (sit) { estado.situacao = sit.dataset.situacao; estado.limite = POR_PAGINA; desenhar(); sincronizarUrl(); return; }
    if (e.target.closest('[data-mais]')) { estado.limite += POR_PAGINA; desenhar(); }
  });
  alvo.querySelector('#d-municipio').addEventListener('change', (e) => { estado.municipio = e.target.value; estado.limite = POR_PAGINA; desenhar(); sincronizarUrl(); });
  alvo.querySelector('#d-q').addEventListener('input', debounce((e) => { estado.q = e.target.value.trim(); estado.limite = POR_PAGINA; desenhar(); sincronizarUrl(); }, 180));

  return { titulo: 'Novas detecções' };
}

