// Descobre a última live, o último vídeo e o último Shorts do canal e grava em dados/videos.js.
// Lê as abas públicas do canal no YouTube (Ao vivo, Vídeos, Shorts). Não precisa de chave.
// Se uma aba falhar, fica o que já estava gravado, e o comando termina com erro para o aviso aparecer.
// Uso: node atualizar.js        (os três)
//      node atualizar.js live   (só a live)
const fs = require('fs');
const path = require('path');

const CANAL = 'UCL-olDYHTSKrMsYFc8HobCQ'; // @tribunavascaina
const ARQUIVO = path.join(__dirname, 'dados', 'videos.js');
const PREFIXO = 'window.VIDEOS = ';

async function baixar(url) {
  const r = await fetch(url, {
    headers: {
      'accept-language': 'pt-BR',
      cookie: 'SOCS=CAI', // pula a tela de cookies do YouTube
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36',
    },
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function lerAba(aba) {
  // De vez em quando (1 em 12) o YouTube entrega a página em outro formato: tentar de novo resolve.
  let m = null;
  for (let vez = 0; vez < 4 && !m; vez++) {
    const html = await baixar(`https://www.youtube.com/channel/${CANAL}/${aba}?hl=pt-BR&gl=BR`);
    m = html.match(/ytInitialData = (\{.*?\});<\/script>/s);
  }
  if (!m) throw new Error('página sem a lista de vídeos');
  const abas = JSON.parse(m[1]).contents.twoColumnBrowseResultsRenderer.tabs;
  const aberta = abas.find((t) => t.tabRenderer?.selected)?.tabRenderer;
  // Sem conteúdo naquela aba, o YouTube abre outra: não misturar.
  if (!aberta?.endpoint?.commandMetadata?.webCommandMetadata?.url?.endsWith('/' + aba)) throw new Error('o YouTube abriu outra aba');
  return (aberta.content?.richGridRenderer?.contents || []).map((x) => x.richItemRenderer?.content).filter(Boolean);
}

// O YouTube alterna entre capas em teste (..._custom_1, _custom_2) e muda o fim do endereço: não é novidade.
const mesmaCapa = (a, b) => [a, b].map((u) => u.split('?')[0].replace(/_custom_\d+/, '')).every((u, i, l) => u === l[0]);
const maior = (fontes) => [...fontes].sort((a, b) => b.width * b.height - a.width * a.height)[0].url;

function lerItem(conteudo) {
  const v = conteudo.lockupViewModel;
  if (!v) return null;
  const meta = v.metadata.lockupMetadataViewModel;
  const selos = (v.contentImage.thumbnailViewModel.overlays || [])
    .flatMap((o) => o.thumbnailBottomOverlayViewModel?.badges || [])
    .map((b) => b.thumbnailBadgeViewModel).filter(Boolean);
  return {
    id: v.contentId,
    titulo: meta.title.content,
    capa: maior(v.contentImage.thumbnailViewModel.image.sources),
    duracao: selos.map((s) => s.text).find((t) => /^\d+(:\d\d)+$/.test(t)) || null,
    aoVivo: selos.some((s) => /_LIVE$/.test(s.badgeStyle || '') || /^ao vivo$/i.test(s.text || '')),
    soMembros: /membros/i.test(JSON.stringify(meta.metadata?.contentMetadataViewModel?.metadataRows || [])),
  };
}

// Live no ar vem primeiro; senão, a última que terminou. Live só agendada não tem duração e fica de fora.
function escolher(conteudos) {
  const itens = conteudos.map(lerItem).filter((i) => i && !i.soMembros);
  const item = itens.find((i) => i.aoVivo) || itens.find((i) => i.duracao);
  if (!item) throw new Error('nenhum vídeo encontrado');
  const { soMembros, ...resto } = item;
  return { ...resto, link: `https://www.youtube.com/watch?v=${item.id}` };
}

function escolherShorts(conteudos) {
  const s = conteudos.map((c) => c.shortsLockupViewModel).find(Boolean);
  if (!s) throw new Error('nenhum Shorts encontrado');
  const id = s.onTap.innertubeCommand.reelWatchEndpoint.videoId;
  return {
    id,
    titulo: s.overlayMetadata.primaryText.content,
    capa: maior(s.thumbnailViewModel.thumbnailViewModel.image.sources),
    link: `https://www.youtube.com/shorts/${id}`,
  };
}

// A lista só diz "há 3 dias"; a data exata está na página do vídeo. Sem ela, o site só não mostra a data.
async function buscarData(id, aoVivo) {
  try {
    const html = await baixar(`https://www.youtube.com/watch?v=${id}&hl=pt-BR`);
    // Numa live, "publishDate" pode ser o dia em que ela foi agendada: só vale a hora em que começou.
    const d = html.match(/"startTimestamp":"([^"]+)"/) || (!aoVivo && html.match(/"publishDate":"([^"]+)"/));
    if (d) return new Date(d[1]).toISOString();
  } catch {}
  return aoVivo ? new Date().toISOString() : null;
}

function lerGravado() {
  try { return JSON.parse(fs.readFileSync(ARQUIVO, 'utf8').slice(PREFIXO.length).replace(/;\s*$/, '')); } catch { return {}; }
}

(async () => {
  const antes = lerGravado();
  const depois = { ...antes };
  const so = process.argv[2];
  for (const [nome, aba, pegar] of [['live', 'streams', escolher], ['video', 'videos', escolher], ['shorts', 'shorts', escolherShorts]]) {
    if (so && so !== nome) continue;
    try {
      const novo = pegar(await lerAba(aba));
      const velho = antes[nome];
      novo.data = (velho?.id === novo.id && velho.data) || await buscarData(novo.id, novo.aoVivo);
      if (velho?.id === novo.id && mesmaCapa(velho.capa, novo.capa)) novo.capa = velho.capa;
      depois[nome] = novo;
      console.log(`${nome}: ${novo.titulo}`);
    } catch (e) {
      console.error(`ERRO ${nome}: ${e.message} (fica o anterior)`);
      process.exitCode = 1;
    }
  }
  const texto = PREFIXO + JSON.stringify(depois, null, 2) + ';\n';
  fs.writeFileSync(ARQUIVO + '.tmp', texto);
  fs.renameSync(ARQUIVO + '.tmp', ARQUIVO);
})();
