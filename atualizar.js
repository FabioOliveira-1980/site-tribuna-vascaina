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

// Só o fim do endereço (?sqp=...) mudou: é a mesma capa, não é novidade.
const mesmaCapa = (a, b) => a.split('?')[0] === b.split('?')[0];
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
    // Endereço fixo, sempre com a capa atual. O da lista pode ser de uma capa em teste, que o YouTube apaga depois.
    capa: `https://i.ytimg.com/vi/${v.contentId}/hq720.jpg`,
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

// Resumo que o Fabio escreve no começo da descrição do YouTube, de preferência com 📌.
// Sem 📌, valem as primeiras linhas, menos quando são o texto pronto do canal (começa com ⚫⚪ ou 💢).
function lerResumo(descricao) {
  const blocos = descricao.replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  let partes = blocos.filter((b) => b.startsWith('📌'));
  if (!partes.length && blocos[0] && !/^(⚫|⚪|💢)/u.test(blocos[0])) partes = [blocos[0]];
  const texto = partes.join('\n')
    .replace(/https?:\/\/\S+|📌|\*/gu, '')
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  return texto.length > 500 ? texto.slice(0, 500).replace(/\s+\S*$/, '') + '…' : texto;
}

// Descrição sem resumo: usa os assuntos do título, que ele separa com "|".
function resumoDoTitulo(titulo) {
  const assuntos = titulo.split('|').map((a) => a.replace(/#\S+/g, '').replace(/\s+/g, ' ').trim())
    .filter((a) => a && !/^tribuna vasca[ií]na/i.test(a));
  return assuntos.length > 1 ? 'Na pauta: ' + assuntos.map((a) => a.replace(/[.!,;]+$/, '')).join(', ') + '.' : '';
}

// Data escrita na página: "Transmissão iniciada há 4 minutos", "Transmitido ao vivo em 29 de dez. de 2026", "1 de jan. de 2027".
function lerData(texto) {
  const ha = texto.match(/há (\d+) (segundo|minuto|hora)/);
  if (ha) return new Date(Date.now() - ha[1] * { segundo: 1e3, minuto: 60e3, hora: 3600e3 }[ha[2]]).toISOString();
  const dia = texto.match(/(\d{1,2}) de ([a-z]{3})[a-zç]*\.? de (\d{4})/i);
  const mes = dia ? ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'].indexOf(dia[2].toLowerCase()) : -1;
  return mes < 0 ? null : new Date(Date.UTC(dia[3], mes, dia[1], 15)).toISOString(); // meio-dia de Brasília: não muda de dia
}

// Data e resumo estão na página do vídeo (a lista só diz "há 3 dias").
// O YouTube às vezes não entrega os dados do player ("startTimestamp", "shortDescription"); a parte visível da página vem sempre.
async function lerPagina(item) {
  const html = await baixar(`https://www.youtube.com/watch?v=${item.id}&hl=pt-BR`);
  const texto = (re) => { const m = html.match(re); return m ? JSON.parse(m[1]) : null; };
  const inicio = texto(/"startTimestamp":("[^"]+")/);
  const visivel = texto(/"dateText":\{"simpleText":("(?:[^"\\]|\\.)*")/);
  const descricao = texto(/"shortDescription":("(?:[^"\\]|\\.)*")/) ?? texto(/"attributedDescription":\{"content":("(?:[^"\\]|\\.)*")/);
  return {
    data: inicio ? new Date(inicio).toISOString() : visivel && lerData(visivel),
    resumo: descricao === null ? null : lerResumo(descricao) || resumoDoTitulo(item.titulo),
  };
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
      const mesmo = velho?.id === novo.id ? velho : null;
      // Relê a página quando o vídeo é novo e na conferência completa, para pegar descrição corrigida.
      let lido = {};
      if (!mesmo?.data || (nome !== 'shorts' && (!so || mesmo.resumo == null))) lido = await lerPagina(novo).catch(() => ({}));
      novo.data = mesmo?.data || lido.data || (novo.aoVivo ? new Date().toISOString() : null);
      if (nome !== 'shorts') novo.resumo = lido.resumo || mesmo?.resumo || resumoDoTitulo(novo.titulo);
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
