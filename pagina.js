// Preenche os três cartões com dados/videos.js. Cada cartão é um link para o YouTube: nada toca aqui.
// Com a página aberta, confere de minuto em minuto se entrou live ou vídeo novo.
(function () {
  const HORA = 3600e3;
  const TEXTOS = {
    live: ['Última live', 'Assistir no YouTube'],
    video: ['Último vídeo', 'Assistir no YouTube'],
    shorts: ['Último Shorts', 'Assistir no YouTube'],
  };

  function quando(iso) {
    if (!iso) return '';
    const data = new Date(iso);
    const dia = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dias = Math.round((dia(new Date()) - dia(data)) / (24 * HORA));
    if (dias <= 0) return 'Hoje';
    if (dias === 1) return 'Ontem';
    if (dias < 7) return `Há ${dias} dias`;
    return data.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function preencher(nome, v) {
    const cartao = document.getElementById(nome);
    if (!cartao || !v) return; // sem dados, o cartão continua levando para a aba do canal
    const por = (seletor, texto) => { cartao.querySelector(seletor).textContent = texto; };
    // Trava: se a atualização parar no meio de uma live, o aviso some sozinho depois de 8 horas.
    const noAr = Boolean(v.aoVivo && v.data && Date.now() - new Date(v.data) < 8 * HORA);

    cartao.href = v.link;
    cartao.classList.toggle('no-ar', noAr);
    por('.tipo', noAr ? 'Ao vivo agora' : TEXTOS[nome][0]);
    por('.ir', noAr ? 'Entrar na live no YouTube' : TEXTOS[nome][1]);
    por('.data', noAr ? '' : quando(v.data));
    por('h2', v.titulo.replace(/\s*#[\p{L}\p{N}_]+/gu, '').trim() || v.titulo);

    if (nome !== 'shorts') por('.resumo', v.resumo || '');

    const capa = cartao.querySelector('.capa');
    let img = capa.querySelector('img');
    if (!img || img.dataset.capa !== v.capa) {
      if (img) img.remove();
      img = document.createElement('img');
      img.alt = '';
      img.dataset.capa = v.capa;
      // Capa que não abre: tenta a versão padrão do vídeo antes de desistir.
      const reservas = ['hq720', 'hqdefault'].map((n) => `https://i.ytimg.com/vi/${v.id}/${n}.jpg`).filter((u) => u !== v.capa);
      img.onerror = (e) => {
        if (reservas.length) e.target.src = reservas.shift(); else e.target.remove();
      };
      img.src = v.capa;
      capa.prepend(img);
    }
    capa.querySelector('.duracao')?.remove();
    if (!noAr && v.duracao) {
      const d = document.createElement('span');
      d.className = 'duracao';
      d.textContent = v.duracao;
      capa.append(d);
    }
  }

  function mostrar(dados) {
    for (const nome of Object.keys(TEXTOS)) preencher(nome, dados[nome]);
  }

  async function conferir() {
    if (document.hidden) return;
    try {
      const r = await fetch('dados/videos.js', { cache: 'no-store' });
      if (!r.ok) return;
      const texto = await r.text();
      mostrar(JSON.parse(texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1)));
    } catch {} // sem internet: fica o que está na tela
  }

  mostrar(window.VIDEOS || {});
  conferir(); // o arquivo carregado com a página pode ter vindo da memória do navegador
  setInterval(conferir, 60e3);
  document.addEventListener('visibilitychange', conferir);
})();
