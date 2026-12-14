import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarICS, escaparICS, dobrar } from '../assets/js/ics.js';
import { eventosCalendario } from '../assets/js/modelo.js';
import { registro } from './apoio.mjs';

const reg = registro({
  eventos: [
    { data: '2026-03-20', tipo: 'inscricao_fim', titulo: 'Fim das inscrições', confirmada: true },
    { data: '2026-05-10', tipo: 'etapa', titulo: 'Prova de títulos em 10/05/2026', confirmada: false },
  ],
});

test('arquivo .ics válido, com data não confirmada marcada', () => {
  const eventos = eventosCalendario([reg]);
  assert.equal(eventos.length, 2);
  const ics = gerarICS(eventos, { urlBase: 'https://exemplo.github.io/repo/', agora: new Date('2026-03-10T12:00:00Z') });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(ics, /DTSTART;VALUE=DATE:20260320/);
  assert.match(ics, /DTEND;VALUE=DATE:20260321/);
  assert.match(ics, /STATUS:TENTATIVE/);
  assert.match(ics, /SUMMARY:\[NÃO CONFIRMADA\]/);
  assert.match(ics, /BEGIN:VALARM/); // lembrete no fim das inscrições
  assert.match(ics, /#\/oportunidade\/pm-teste-2026/);
  for (const linha of ics.split('\r\n')) assert.ok(new TextEncoder().encode(linha).length <= 75, linha);
});

test('escape e dobra de linha', () => {
  const barra = String.fromCharCode(92);
  assert.equal(escaparICS('a;b'), `a${barra};b`);
  assert.equal(escaparICS('a,b'), `a${barra},b`);
  assert.equal(escaparICS(`a${barra}b`), `a${barra}${barra}b`);
  assert.equal(escaparICS('a' + String.fromCharCode(10) + 'b'), `a${barra}nb`);
  const longa = `SUMMARY:${'ação '.repeat(40)}`;
  const dobrada = dobrar(longa);
  assert.ok(dobrada.split('\r\n').slice(1).every((l) => l.startsWith(' ')));
  assert.equal(dobrada.replace(/\r\n /g, ''), longa);
});
