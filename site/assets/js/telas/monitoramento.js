// "Fontes e atualizacao": como e quando os dados foram coletados, o estado de
// cada fonte da coleta automatica e o catalogo de fontes por precedencia.

import {
  icone, escapar, aviso, cabecalhoPagina, linkExterno,
} from '../ui.js';
import { ROTULOS_FONTE, situacao } from '../modelo.js';
import { estadoAtualizacao } from '../dados.js';
import {
  dataBR, dataHoraBR, diasEntre, plural, dataValida,
} from '../util.js';

const ORDEM_TIPOS = ['oficial', 'diario_oficial', 'banca', 'portal_concursos', 'imprensa'];
const ATIVAS = new Set(['previsto', 'autorizado', 'edital_publicado', 'inscricoes_abertas', 'inscricoes_encerradas', 'prova_realizada']);

function blocoData(rotulo, valor, explica, ic) {
  return `<div class="numero"><dt>${icone(ic)}${escapar(rotulo)}</dt><dd>${escapar(valor)}<small>${explica}</small></dd></div>`;
}

function fonteColeta(f, hoje) {
  const ok = f.status === 'ok';
  const atencao = ok && f.suspeita_extracao_vazia;
  const ponto = !ok ? 'erro' : atencao ? 'atencao' : 'ok';
  const ultimaOk = f.ultima_consulta_ok;
  const diasOk = dataValida(ultimaOk) ? diasEntre(ultimaOk, hoje) : null;
  const linhas = [
    `${escapar(ROTULOS_FONTE[f.tipo] || f.tipo)}`,
    ok ? `${plural(f.achados ?? 0, 'item lido', 'itens lidos')} na última consulta` : 'Falhou na última consulta',
    f.consultado_em ? `consultada em ${escapar(dataBR(f.consultado_em))}` : '',
    !ok ? (ultimaOk ? `última consulta bem-sucedida: ${escapar(dataBR(ultimaOk))}${diasOk ? ` (há ${diasOk} ${diasOk === 1 ? 'dia' : 'dias'})` : ''}` : 'sem consulta bem-sucedida registrada') : '',
  ].filter(Boolean);
  return `<div class="fonte-status">
    <span class="ponto ponto--${ponto}" aria-hidden="true"></span>
    <div style="flex:1;min-width:0">
      <div style="font-weight:600">${escapar(f.nome || f.id)}</div>
      <div class="discreto">${linhas.join(' · ')}</div>
      ${!ok && f.erro ? `<div class="discreto" style="margin-top:4px">Erro: ${escapar(String(f.erro).slice(0, 220))}</div>` : ''}
      ${atencao ? '<div class="discreto" style="margin-top:4px">A fonte respondeu, mas sem nenhum item. Pode ser só um dia sem publicações, ou a página mudou de formato.</div>' : ''}
    </div>
    <span class="selo ${!ok ? 'selo--critico' : atencao ? 'selo--alerta' : 'selo--ok'}">${!ok ? 'Indisponível' : atencao ? 'Sem itens' : 'Funcionando'}</span>
  </div>`;
}

export async function renderizar(alvo, ctx) {
  const at = ctx.atualizacao;
  const hoje = ctx.hoje;
  const est = estadoAtualizacao(at, hoje);
  const fontes = at.fontes_coleta || [];
  const cob = at.cobertura_municipios || {};
  const cat = at.catalogo || { fontes: [], por_tipo: {} };
  const git = at.git || {};

  let resumoEstado;
  if (est.estado === 'atrasada') {
    resumoEstado = aviso('perigo', `<p><b>Os dados podem estar desatualizados.</b> A última coleta automática foi em ${escapar(dataBR(at.ultima_coleta))}${est.dias ? `, há ${est.dias} dias` : ''}. A coleta roda todo dia; se ela parar, os registros continuam aqui, mas confira prazos direto no edital.</p>`);
  } else if (est.estado === 'falhas') {
    resumoEstado = aviso('atencao', `<p><b>${plural(est.falhas.length, 'fonte não respondeu', 'fontes não responderam')} na última coleta.</b> Os registros já conferidos continuam publicados; só não houve leitura nova ${est.falhas.length === 1 ? 'dessa fonte' : 'dessas fontes'} hoje.</p>`);
  } else {
    resumoEstado = aviso('ok', `<p><b>Coleta em dia.</b> A última coleta automática rodou em ${escapar(dataBR(at.ultima_coleta))} e todas as ${fontes.length} fontes da coleta responderam.</p>`);
  }

  // Idade da verificacao dos registros ativos.
  const ativos = ctx.registros.filter((r) => ATIVAS.has(situacao(r, hoje)));
  const faixas = { ate7: 0, ate30: 0, mais: 0 };
  ativos.forEach((r) => {
    const d = diasEntre(r.ultima_verificacao, hoje);
    if (d === null || d > 30) faixas.mais += 1; else if (d > 7) faixas.ate30 += 1; else faixas.ate7 += 1;
  });

  const total = cob.total || 78;
  const curados = cob.com_registro_curado || 0;
  const semSinal = cob.sem_sinal_algum || 0;
  const soAchado = Math.max(0, total - curados - semSinal);
  const pct = (n) => `${((n / total) * 100).toFixed(1)}%`;

  const porTipo = ORDEM_TIPOS.map((tipo, i) => {
    const lista = (cat.fontes || []).filter((f) => f.tipo === tipo);
    if (!lista.length) return '';
    return `<details class="cargo">
      <summary><span style="display:flex;gap:10px;align-items:center"><span class="fonte__nivel fonte__nivel--${Math.min(i + 1, 3)}" aria-hidden="true">${i + 1}</span><b>${escapar(ROTULOS_FONTE[tipo])}</b><span class="discreto">${plural(lista.length, 'fonte')}</span></span>${icone('abaixo', 'ic--p')}</summary>
      <ul class="fontes" style="padding:0 14px 14px">${lista.map((f) => `<li class="fonte"><div class="fonte__corpo">${linkExterno(f.url, escapar(f.nome))}<div class="fonte__meta">${escapar(f.esfera ? `Esfera ${f.esfera}` : '')}</div></div></li>`).join('')}</ul>
    </details>`;
  }).join('');

  alvo.innerHTML = `${cabecalhoPagina({
    titulo: 'Fontes e atualização',
    descricao: 'De onde vêm os dados, quando foram lidos pela última vez e o que está funcionando agora.',
  })}
    ${resumoEstado}
    <section class="secao mt">
      <dl class="numeros">
        ${blocoData('Última coleta automática', dataBR(at.ultima_coleta), 'Quando o robô leu as fontes pela última vez.', 'radar')}
        ${blocoData('Edital conferido mais recente', dataBR(at.verificacao_mais_recente), 'A data mais recente em que um registro foi conferido na fonte.', 'checkCirculo')}
        ${blocoData('Dados alterados em', git.dados_alterados_em ? dataHoraBR(git.dados_alterados_em) : 'Não informado', 'Última mudança de conteúdo nos registros do repositório.', 'atualizado')}
        ${blocoData('Site gerado em', dataHoraBR(at.gerado_em), 'Quando estas páginas foram montadas. Não é a data de conferência de nenhum edital.', 'relogio')}
      </dl>
      <p class="discreto mt">Cada oportunidade mostra a própria data de verificação. Uma coleta recente não garante que todos os editais foram reconferidos no mesmo dia.</p>
    </section>

    <section class="secao mt-g">
      <div class="secao__topo"><h2>${icone('radar')}Fontes da coleta automática</h2><p>${at.fontes_coleta_ok ?? 0} de ${fontes.length} funcionando</p></div>
      <div class="cartao" style="padding:0">${fontes.length ? fontes.map((f) => fonteColeta(f, hoje)).join('') : '<p style="padding:16px">Nenhuma coleta registrada ainda.</p>'}</div>
      <p class="discreto mt">Se uma fonte falhar, nada é apagado: as oportunidades já conferidas seguem no painel e a fonte é lida de novo na próxima coleta.</p>
    </section>

    <section class="secao mt-g">
      <div class="secao__topo"><h2>${icone('checkCirculo')}Idade da conferência</h2><p>${plural(ativos.length, 'oportunidade em andamento', 'oportunidades em andamento')}</p></div>
      <div class="cartao">
        <div class="barra-cobertura" role="img" aria-label="${faixas.ate7} conferidas há até 7 dias, ${faixas.ate30} entre 8 e 30 dias, ${faixas.mais} há mais de 30 dias">
          <i style="width:${ativos.length ? (faixas.ate7 / ativos.length) * 100 : 0}%;background:var(--ok)"></i>
          <i style="width:${ativos.length ? (faixas.ate30 / ativos.length) * 100 : 0}%;background:var(--atencao)"></i>
          <i style="width:${ativos.length ? (faixas.mais / ativos.length) * 100 : 0}%;background:var(--perigo)"></i>
        </div>
        <div class="chips discreto"><span><span class="ponto ponto--ok" style="display:inline-block;margin:0 6px 0 4px"></span>Até 7 dias: <b>${faixas.ate7}</b></span><span><span class="ponto ponto--atencao" style="display:inline-block;margin:0 6px 0 12px"></span>8 a 30 dias: <b>${faixas.ate30}</b></span><span><span class="ponto ponto--erro" style="display:inline-block;margin:0 6px 0 12px"></span>Mais de 30 dias: <b>${faixas.mais}</b></span></div>
      </div>
    </section>

    <section class="secao mt-g">
      <div class="secao__topo"><h2>${icone('local')}Cobertura dos ${total} municípios</h2></div>
      <div class="cartao">
        <div class="barra-cobertura" role="img" aria-label="${curados} com oportunidade conferida, ${soAchado} só com achados da coleta, ${semSinal} sem nenhum sinal">
          <i style="width:${pct(curados)};background:var(--primaria)"></i>
          <i style="width:${pct(soAchado)};background:var(--info)"></i>
        </div>
        <div class="chips discreto">
          <span><span class="ponto" style="display:inline-block;margin:0 6px 0 4px;background:var(--primaria)"></span>Com oportunidade conferida: <b>${curados}</b></span>
          <span><span class="ponto" style="display:inline-block;margin:0 6px 0 12px;background:var(--info)"></span>Só com achados da coleta: <b>${soAchado}</b></span>
          <span><span class="ponto" style="display:inline-block;margin:0 6px 0 12px"></span>Sem nenhum sinal: <b>${semSinal}</b></span>
        </div>
        <p class="discreto mt">“Sem nenhum sinal” quer dizer que nada foi encontrado nas fontes monitoradas nos últimos 90 dias, não que o município não tenha seleção aberta.</p>
      </div>
    </section>

    <section class="secao mt-g">
      <div class="secao__topo"><h2>${icone('camadas')}Catálogo de fontes</h2><p>${plural(cat.total || (cat.fontes || []).length, 'fonte consultada na conferência', 'fontes consultadas na conferência')}</p></div>
      <p class="discreto">Quando duas fontes divergem, vale a de número menor: 1 página oficial do órgão, 2 diário oficial, 3 banca, 4 portais de concursos, 5 imprensa.</p>
      <div>${porTipo}</div>
    </section>

    <section class="secao mt-g">
      <div class="secao__topo"><h2>${icone('github')}Código e dados abertos</h2></div>
      <div class="cartao">
        <p>Todos os registros, o histórico de mudanças e o robô de coleta ficam no repositório público. ${git.commit ? `Versão publicada: <code>${escapar(String(git.commit).slice(0, 7))}</code>.` : ''}</p>
        <p>${linkExterno(at.repositorio, `${icone('github', 'ic--p')}Abrir o repositório`, 'botao botao--p')}</p>
      </div>
    </section>`;

  return { titulo: 'Fontes e atualização' };
}
