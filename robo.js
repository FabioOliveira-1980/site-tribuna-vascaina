// Robô do PC: a cada 2 minutos (Agendador de Tarefas do Windows, por robo-oculto.vbs) vê se entrou live
// e, de 10 em 10 minutos, confere também vídeo e Shorts. Só envia ao GitHub quando algo mudou.
// Trabalha numa cópia própria (.robo/), para nunca mexer nos arquivos desta pasta nem brigar com o robô do GitHub.
// Uso: node robo.js [tudo]
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const COPIA = path.join(__dirname, '.robo');
const LOG = path.join(__dirname, 'robo.log');
const rodar = (cmd, args, cwd = COPIA) => execFileSync(cmd, args, {
  cwd, encoding: 'utf8', timeout: 90000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' },
});
const git = (...args) => rodar('git', args);

function registrar(msg) {
  try { if (fs.statSync(LOG).size > 200000) fs.renameSync(LOG, LOG + '.antigo'); } catch {}
  fs.appendFileSync(LOG, `${new Date().toLocaleString('pt-BR')}  ${msg}\n`);
}

// Deixa a cópia igual ao que está no GitHub.
function preparar() {
  if (!fs.existsSync(path.join(COPIA, '.git'))) {
    const aqui = (...a) => rodar('git', a, __dirname).trim();
    // Sem converter fim de linha: senão o Windows acusa mudança onde não há.
    rodar('git', ['clone', '--quiet', '-c', 'core.autocrlf=false', aqui('remote', 'get-url', 'origin'), COPIA], __dirname);
    for (const c of ['user.name', 'user.email']) git('config', c, aqui('config', c));
  }
  git('fetch', '--quiet', 'origin');
  git('reset', '--hard', '--quiet', 'origin/main');
}

try {
  try { preparar(); } catch (e) {
    if (/unable to access|could not resolve|timed? ?out|ETIMEDOUT/i.test(`${e.stderr} ${e.message}`)) throw e; // só falta de internet
    // PC desligado no meio de uma gravação corrompe a cópia. Ela é descartável: apaga e baixa de novo.
    registrar('Cópia com defeito, refazendo: ' + String(e.stderr || e.message).trim().split('\n').pop());
    fs.rmSync(COPIA, { recursive: true, force: true, maxRetries: 3 });
    preparar();
  }

  const tudo = process.argv[2] === 'tudo' || new Date().getMinutes() % 10 < 2;
  let falha = null;
  // Se uma aba falhar, as outras ainda valem: envia o que deu certo.
  try { rodar(process.execPath, ['atualizar.js', ...(tudo ? [] : ['live'])]); } catch (e) { falha = e; }

  if (git('status', '--porcelain', '--', 'dados/videos.js').trim()) {
    git('commit', '--quiet', '-m', 'Vídeos atualizados', '--', 'dados/videos.js');
    git('push', '--quiet', 'origin', 'HEAD:main');
    registrar('Enviado: ' + git('diff', '--unified=0', 'HEAD~1', '--', 'dados/videos.js').split('\n').filter((l) => /^\+ .*"(titulo|aoVivo)"/.test(l)).map((l) => l.slice(1).trim()).join(' '));
  }
  if (falha) throw falha;
} catch (e) {
  // Nada se perde: a próxima rodada recomeça do que está no GitHub.
  registrar('ERRO ' + String(e.stderr || e.message).trim().split('\n').filter((l) => !l.startsWith('warning:')).pop() || e.message);
  process.exitCode = 1;
}
