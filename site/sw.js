// Service worker do painel: rede primeiro, cache como reserva para abrir sem
// conexao. Nao guarda nada pessoal (a area pessoal fica no localStorage).
// __VERSAO__ e trocado pelo gerador a cada publicacao.
const VERSAO = '__VERSAO__';
const CACHE = `concursos-es-${VERSAO}`;
const ESSENCIAIS = [
  './',
  './index.html',
  `./assets/css/app.css?v=${VERSAO}`,
  `./assets/js/app.js?v=${VERSAO}`,
  './assets/icone.svg',
  './manifest.webmanifest',
  './dados/concursos.json',
  './dados/processos-seletivos.json',
  './dados/atualizacao.json',
  './dados/municipios.json',
  './dados/resumo.json',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ESSENCIAIS))
      .catch(() => { /* sem cache inicial: segue so com a rede */ })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith('concursos-es-') && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (evento) => {
  const req = evento.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  evento.respondWith(
    fetch(req)
      .then((resposta) => {
        if (resposta.ok && resposta.type === 'basic') {
          const copia = resposta.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copia)).catch(() => {});
        }
        return resposta;
      })
      .catch(async () => {
        const guardada = await caches.match(req);
        if (guardada) return guardada;
        if (req.mode === 'navigate') {
          const inicio = await caches.match('./index.html');
          if (inicio) return inicio;
        }
        return new Response('Sem conexão', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const destino = new URL(evento.notification.data?.url || './', self.registration.scope).href;
  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) {
        if (j.url.startsWith(self.registration.scope)) {
          j.focus();
          return j.navigate(destino).catch(() => null);
        }
      }
      return self.clients.openWindow(destino);
    }),
  );
});
