// Preenche os três cartões com dados/videos.js. Cada cartão é um link para o YouTube: nada toca aqui.
(function () {
  const HORA = 3600e3;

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
    cartao.href = v.link;
    cartao.querySelector('h2').textContent = v.titulo.replace(/\s*#[\p{L}\p{N}_]+/gu, '').trim() || v.titulo;
    cartao.querySelector('.data').textContent = quando(v.data);

    const capa = cartao.querySelector('.capa');
    const img = document.createElement('img');
    img.alt = '';
    img.onerror = () => img.remove();
    img.src = v.capa;
    capa.prepend(img);

    // Trava: se a atualização parar no meio de uma live, o aviso some sozinho depois de 8 horas.
    const noAr = v.aoVivo && v.data && Date.now() - new Date(v.data) < 8 * HORA;
    if (noAr) {
      cartao.classList.add('no-ar');
      cartao.querySelector('.tipo').textContent = 'Ao vivo agora';
      cartao.querySelector('.data').textContent = '';
      cartao.querySelector('.ir').textContent = 'Entrar na live no YouTube';
    } else if (v.duracao) {
      const d = document.createElement('span');
      d.className = 'duracao';
      d.textContent = v.duracao;
      capa.append(d);
    }
  }

  const dados = window.VIDEOS || {};
  for (const nome of ['live', 'video', 'shorts']) preencher(nome, dados[nome]);
})();
