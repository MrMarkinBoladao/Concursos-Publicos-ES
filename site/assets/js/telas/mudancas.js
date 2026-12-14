// Formatacao das alteracoes apuradas no historico do git (alteracoes.json).
import { escapar, icone } from '../ui.js';
import { ROTULOS_STATUS, tituloCargos } from '../modelo.js';
import { dataBR, moeda, ausente, dataCurta } from '../util.js';

function valor(campo, v) {
  if (v === null || v === undefined || (typeof v === 'string' && ausente(v))) return 'não informado';
  if (campo === 'status') return ROTULOS_STATUS[v] || v;
  if (/inicio|fim|objetiva/.test(campo)) return dataBR(v);
  if (campo.startsWith('remuneracao')) return moeda(v);
  if (campo === 'cadastro_reserva') return v ? 'sim' : 'não';
  if (campo === 'links.edital') return 'link atualizado';
  return String(v);
}

export function textoMudanca(m) {
  if (m.campo === 'links.edital') {
    return `<span class="mudanca">${escapar(m.rotulo)}: <ins>${m.de ? 'link atualizado' : 'link incluído'}</ins></span>`;
  }
  return `<span class="mudanca">${escapar(m.rotulo)}: <del>${escapar(valor(m.campo, m.de))}</del> → <ins>${escapar(valor(m.campo, m.para))}</ins></span>`;
}

/** Item da lista de alteracoes, com o registro (se ainda existir). */
export function itemAlteracao(item, ctx, { mostrarOrgao = true } = {}) {
  const reg = ctx.porId.get(item.id);
  const nome = reg ? `${tituloCargos(reg, 1)} · ${reg.orgao_sigla && !ausente(reg.orgao_sigla) ? reg.orgao_sigla : reg.orgao}` : item.id;
  const corpo = item.tipo === 'novo_registro'
    ? '<span class="mudanca">Entrou no painel</span>'
    : item.mudancas.map(textoMudanca).join('<br>');
  const link = reg ? `<a href="#/oportunidade/${encodeURIComponent(item.id)}">${escapar(nome)}</a>` : `<span>${escapar(nome)}</span>`;
  return `<li class="fonte">
    <span class="fonte__nivel ${item.tipo === 'novo_registro' ? 'fonte__nivel--1' : 'fonte__nivel--2'}" aria-hidden="true">${icone(item.tipo === 'novo_registro' ? 'mais' : 'atualizado', 'ic--p')}</span>
    <div class="fonte__corpo">
      ${mostrarOrgao ? `<div>${link}</div>` : ''}
      <div>${corpo}</div>
      <div class="fonte__meta">${escapar(dataCurta(item.data))}${reg?.municipio ? ` · ${escapar(reg.municipio)}` : ''}</div>
    </div>
  </li>`;
}
