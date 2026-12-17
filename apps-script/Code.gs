/**
 * TAREFAS DE CASA · Google Sheets + App Web + Google Agenda + Previsão do tempo
 *
 * Frequência:  D = todo dia · S = por semana · M = por mês · F = dia de folga · T = dia de trabalho
 *              (subtarefa sem frequência = acompanha a tarefa mãe)
 * Flexíveis:   S sem dias fixos, M, Faxina e "clima" → o app encaixa nos dias mais leves
 * Status:      🐟 = cumprimento ≥ meta (80%) · ✝ = abaixo. Feita com atraso (depois do horário individual ou,
 *              sem horário, do limite do turno) conta com desconto (FATOR_ATRASO) em vez de cumprimento cheio.
 * Folgas:      escala "5x2" (sáb e dom) ou "alternada" (dia sim, dia não a partir da "Folga de referência") — aba Config
 * Subtarefas:  Palco = aparece como tarefa própria · Bastidor = só no roteiro da mãe.
 *              Mãe com subtarefas no Palco conclui de forma DERIVADA/automática (resincronizarMae_): só quando
 *              todas as filhas visíveis do dia forem assinaladas (Feita/Não feita/Dispensada); não dá para
 *              marcar a mãe manualmente nesse caso.
 * Tipos:       Faxina casa / Limpeza casa / Pessoal folga → só em dia de folga · Pessoal trabalho → só em dia
 *              de trabalho · Finalização casa / Pessoal → qualquer dia
 */

const ABA = { TAREFAS: 'Tarefas', REGISTROS: 'Registros', AJUSTES: 'Ajustes', HISTORICO: 'Histórico', CONFIG: 'Config' };
const TAG_AGENDA = 'tarefasCasaApp';
const TIPO = { FEITO: 'FEITO', ULTIMA: 'ULTIMA_VEZ', NAO: 'NAO_FEITO', DISP: 'DISPENSADO', ADIADO: 'ADIADO', AVISO: 'AVISO', ESCOLHA: 'ESCOLHA', PARTE: 'PARTE', OK: 'CONF_OK', X: 'CONF_X' };

const CAMPOS = [
  ['id', 'ID'], ['ativa', 'Ativa'], ['mae', 'Tarefa mãe'], ['posicao', 'Posição'], ['ordem', 'Ordem'],
  ['folha', 'Folha'], ['tag1', 'Tag 1'], ['tag2', 'Tag 2'], ['tag3', 'Tag 3'], ['nome', 'Tarefa'],
  ['vezes', 'Vezes'], ['freq', 'Frequência'], ['horarios', 'Horários'], ['tolerancia', 'Tolerância (min)'],
  ['prioridade', 'Prioridade'], ['dias', 'Dias da semana'], ['tempo', 'Tempo (min)'], ['clima', 'Dia pelo clima'],
  ['reforcoDe', 'Reforço de'], ['opcoes', 'Opções'], ['memoria', 'Memória'], ['descricao', 'Descrição'],
  ['materiais', 'Materiais'], ['passos', 'Passo a passo'], ['video', 'Vídeo'],
  ['fotoAntes', 'Foto antes'], ['fotoDepois', 'Foto depois'], ['obs', 'Observação'], ['tipo', 'Tipo'],
  ['intervalo', 'Intervalo sugerido (dias)'],
];
const TIPOS = ['Faxina casa', 'Limpeza casa', 'Finalização casa', 'Pessoal folga', 'Pessoal trabalho', 'Pessoal'];
/** Desconto aplicado ao "cumprido" de uma tarefa feita com atraso (prazo individual ou limite do turno). Ajuste aqui. */
/** Padrão do "Valor da tarefa atrasada (%)" — a regra fica na aba Config (ver lerConfig_ → cfg.fatorAtraso). */
const FATOR_ATRASO = 0.7;
/** Chave interna (não aparece em Configurações) onde fica guardado até que dia já foi fechado automaticamente. */
const CHAVE_ULTIMO_FECHADO = 'Último dia fechado (interno)';
const CHAVE_SOBRA_SAB = 'Último sábado passado pro domingo (interno)';
const CAB = {
  Registros: ['Carimbo', 'Data', 'ID', 'Tarefa', 'Tipo', 'Opção', 'Minutos', 'Motivo', 'Até', 'Quem'],
  Ajustes: ['Carimbo', 'Data', 'ID', 'Tarefa', 'Tipo', 'Valor', 'Origem'],
  Histórico: ['Carimbo', 'ID', 'Tarefa', 'De', 'Para', 'Motivo'],
};
const CONFIG_PADRAO = [
  ['Escala de folga', '5x2', '5x2 = seg a sex trabalho, sáb e dom folga. alternada = dia sim, dia não a partir da folga de referência.'],
  ['Início da rotina atual', '', 'Opcional (AAAA-MM-DD). Dias antes desta data não cobram tarefa (evita cobrar a rotina nova no passado).'],
  ['Folga de referência', '2026-09-15', 'Só vale na escala "alternada": um dia que foi folga. As folgas seguem dia sim, dia não.'],
  ['Cidade', 'Aguaí - SP (Vila Nova)', 'Só para referência.'],
  ['Latitude', '-22.0597', 'Usada na previsão do tempo (Open-Meteo).'],
  ['Longitude', '-46.9797', ''],
  ['Meta de cumprimento (%)', '80', '🐟 a partir deste valor; ✝ abaixo.'],
  ['Tolerância padrão (min)', '20', 'Usada quando a tarefa não tem tolerância.'],
  ['Limite Manhã', '12:00', 'Horário limite para iniciar tarefas da manhã.'],
  ['Limite Tarde', '16:00', 'Horário limite para iniciar tarefas da tarde. Tarefas da manhã podem ser adiadas até aqui.'],
  ['Limite Noite', '21:15', 'Horário limite para iniciar tarefas da noite.'],
  ['Limite Noite especial', '22:00', 'Limite da noite nos dias abaixo.'],
  ['Dias do limite especial', 'Ter; Sex', 'Dias em que vale o limite especial da noite.'],
  ['Faxinas por dia (máx)', '2', 'Quantas tarefas de faxina o app encaixa por dia.'],
  ['Tempo padrão (min)', '10', 'Usado para calcular a carga do dia quando a tarefa não tem tempo.'],
  ['Pasta do Drive (ID)', '1OVGQf72JhFbqzeKX3nNOXd6XPxSU5viA', 'Pasta "Diretório Tarefas de Casa". As fotos enviadas pelo app vão para a subpasta "Fotos".'],
  ['Nome da agenda', 'Tarefas de Casa', 'Agenda do Google Agenda.'],
  ['Dias para sincronizar', '7', ''],
  ['Lembrete (min antes)', '10', '0 = sem lembrete.'],
  ['Horário limite ativo', 'TRUE', 'Se desligado, tarefa feita atrasada não desconta mais nada na pontuação (horário individual e limite do turno deixam de valer pra pontuação).'],
  ['Valor da tarefa atrasada (%)', '70', 'Quanto vale, na pontuação, uma tarefa feita depois do horário (100 = sem desconto). Só vale com "Horário limite ativo" ligado.'],
  ['Sobra do sábado vai pro domingo', 'TRUE', 'Se ligado, tarefa semanal de sábado (frequência FS, ou S só com Sáb) que não terminou no sábado passa sozinha para o domingo do jeito que está (filhas já marcadas vêm junto), sem contar falta. Tarefas diárias não mudam.'],
  ['Mãe só conclui com as filhas', 'TRUE', 'Se ligado, a tarefa mãe só conclui quando cada subtarefa for marcada. Desligado: marcar a mãe marca todas as subtarefas do dia juntas.'],
  ['Marcadas vão para o fim da lista', 'FALSE', 'Se ligado, tarefa marcada (feita, não feita ou dispensada) sai da lista e vai para as seções de baixo. Desligado: a linha só muda de cor e fica no lugar.'],
  ['Marcadas descem no turno com o app parado', 'TRUE', 'Se ligado, depois de 1 minuto sem ninguém mexer no app, as tarefas marcadas descem para o fim do turno delas (Manhã, Tarde, Noite). Enquanto alguém está mexendo, nada sai do lugar.'],
  ['Dispensadas vão para o fim da lista', 'TRUE', 'Se ligado, tarefa dispensada sai da lista do dia e vai para a seção Dispensadas, lá embaixo (vale mesmo com "Marcadas vão para o fim da lista" desligada).'],
  ['Mostrar dispensadas ao funcionário', 'TRUE', 'Se desligado, só o ADM vê a seção Dispensadas; para o funcionário a tarefa dispensada some da tela.'],
  ['Fechar dia automaticamente', 'TRUE', 'Se ligado, ao abrir o app depois da virada do dia, tudo que ficou sem nenhuma marcação no dia anterior vira "não feita" sozinho. Vale pro dia inteiro, não depende de horário (tem mais prioridade que o horário individual).'],
];

/* ============================== TAREFAS INICIAIS (folhas de papel) ============================== */

function seed_() {
  const L = [];
  const add = (id, folha, tags, nome, vezes, freq, x) => L.push(Object.assign({
    id, folha, nome, vezes, freq, tag1: tags[0] || '', tag2: tags[1] || '', tag3: tags[2] || '' }, x || {}));
  const sub = (mae, id, tags, nome, x) => add(id, '', tags, nome, 1, '', Object.assign({ mae, posicao: 'Palco' }, x || {}));

  // NOITE
  add('N01', 'Noite', ['Dormir', 'Saúde', 'Medicamento'], 'Tomar medicamento noite', 1, 'D');
  add('N02', 'Noite', ['Família', 'Contato', 'Yasmin'], 'Ligar para Yasmin', 1, 'D');
  add('N03', 'Noite', ['Deus', 'Igreja'], 'Igreja', 2, 'S');
  add('N04', 'Noite', ['Dormir', 'Roupa'], 'Colocar roupa p/ dormir', 1, 'D');
  add('N05', 'Noite', ['Dormir', 'Cama'], 'Arrumar cama p/ dormir', 1, 'D');
  add('N06', 'Noite', ['Dormir', 'Água'], 'Separar água p/ dormir', 1, 'D');
  add('N07', 'Noite', ['Dormir', 'Trabalho', 'Despertador'], 'Ligar despertador', 1, 'F');
  add('N08', 'Noite', ['Trabalho', 'Uniforme', 'Colete'], 'Guardar colete na mochila', 1, 'D');
  add('N09', 'Noite', ['Dormir', 'Saúde', 'Medicamento'], 'Separar medicamento p/ dormir', 1, 'D');
  add('N10', 'Noite', ['Acordar', 'Trabalho', 'Despertador'], 'Desligar despertador', 1, 'T');
  add('N11', 'Noite', ['Cozinha', 'Finalizar', 'Noite'], 'Finalizar cozinha (fim do dia)', 1, 'D');
  add('N12', 'Noite', ['Trabalho', 'Uniforme', 'Colete'], 'Tirar colete da mochila', 1, 'T');

  // TARDE
  add('T01', 'Tarde', ['Deus', 'Devocional'], 'Devocional', 1, 'D');
  add('T02', 'Tarde', ['Finanças', 'Reserva'], 'Fundo de emergência', 1, 'M');
  add('T03', 'Tarde', ['Saúde', 'Consulta', 'Psiquiatra'], 'Marcar médico psiquiatra', 1, 'M');
  add('T04', 'Tarde', ['Família', 'Mãe', 'Exercício'], 'Exercícios com a mãe', 1, 'F');
  add('T05', 'Tarde', ['Cozinha', 'Almoço'], 'Guardar comida do almoço', 1, 'D');
  add('T06', 'Tarde', ['Família', 'Mãe', 'Saúde'], 'Atualizar ficha médica da mãe', 1, 'M');
  add('T07', 'Tarde', ['Higiene', 'Unhas'], 'Cortar unhas', 1, 'S');
  add('T08', 'Tarde', ['Saúde', 'Consulta', 'Dentista'], 'Marcar consulta dentista', 1, 'M');
  add('T09', 'Tarde', ['Horta', 'Cuidar'], 'Horta', 1, 'F');
  add('T10', 'Tarde', ['Saúde', 'Medicamento', 'Caixa'], 'Encher caixa de medicação', 2, 'M');
  add('T11', 'Tarde', ['Higiene', 'Banho', 'Costas'], 'Escovar as costas', 1, 'S');
  add('T12', 'Tarde', ['Higiene', 'Banho', 'Toalha'], 'Colocar toalha no varal', 1, 'D');
  add('T13', 'Tarde', ['Higiene', 'Banho'], 'Tomar banho bem tomado', 1, 'D');
  add('T14', 'Tarde', ['Cozinha', 'Legumes', 'Estoque'], 'Picar legumes estoque (p/ dia seguinte)', 1, 'F');

  // MANHÃ
  add('M01', 'Manhã', ['Limpar', 'Chão', 'Casa'], 'Varrer casa', 1, 'F');
  add('M02', 'Manhã', ['Limpar', 'Chão', 'Pano'], 'Passar pano na casa', 1, 'S');
  add('M03', 'Manhã', ['Limpar', 'Estoque', 'Produtos'], 'Repor produtos de limpeza', 1, 'S');
  add('M04', 'Manhã', ['Acordar', 'Saúde', 'Medicamento'], 'Tomar medicamento manhã', 1, 'D', { horarios: '09:30' });
  add('M05', 'Manhã', ['Cozinha', 'Geladeira'], 'Limpar geladeira', 1, 'S');
  add('M06', 'Manhã', ['Limpar', 'Prateleira'], 'Limpar prateleira', 1, 'M');
  add('M07', 'Manhã', ['Limpar', 'Tapetes'], 'Lavar tapetes', 1, 'S');
  add('M08', 'Manhã', ['Cozinha', 'Legumes'], 'Picar legumes do dia', 1, 'F', { horarios: '10:00',
    obs: 'Amassar 5 alhos · picar 1 cebola · tomate e pepino picados · couve cortada bem fina' });
  add('M09', 'Manhã', ['Limpar', 'Pó'], 'Tirar pó', 1, 'S');
  ['Em cima da geladeira', 'Estante de livros', 'TV', 'Muro da área', 'Abajur da sala de TV'].forEach((n, i) =>
    sub('M09', 'M09' + String.fromCharCode(97 + i), ['Limpar', 'Pó', n], n, { posicao: 'Bastidor' }));
  add('M10', 'Manhã', ['Cozinha', 'Receita', 'Pão'], 'Fazer pão', 1, 'S');
  add('M11', 'Manhã', ['Limpar', 'Armários'], 'Limpar interior dos armários', 1, 'M');
  add('M12', 'Manhã', ['Acordar', 'Água', 'Garrafas'], 'Encher garrafas de água', 2, 'D', { horarios: '09:00; 15:00' });
  add('M13', 'Manhã', ['Pet', 'Passarinho'], 'Cuidar do passarinho', 1, 'F');
  add('M14', 'Manhã', ['Acordar', 'Roupa'], 'Vestir roupa de casa', 1, 'D', { horarios: '09:30' });
  add('M15', 'Manhã', ['Limpar', 'Chão', 'Geladeira'], 'Varrer embaixo da geladeira', 1, 'M');
  add('M16', 'Manhã', ['Higiene', 'Chinelos'], 'Limpar chinelos', 1, 'D', { horarios: '10:00' });
  add('M17', 'Manhã', ['Roupa', 'Cama', 'Lavar'], 'Roupa de cama p/ lavar', 2, 'M');
  add('M18', 'Manhã', ['Limpar', 'Chão', 'Varanda'], 'Varrer embaixo do sofá da varanda', 1, 'D');
  add('M19', 'Manhã', ['Horta', 'Regar'], 'Regar planta', 1, 'D', { horarios: '09:30', prioridade: 2 });
  add('M20', 'Manhã', ['Limpar', 'Chão', 'Quintal'], 'Varrer quintal', 1, 'D');
  add('M21', 'Manhã', ['Saúde', 'Medicamento', 'Estoque'], 'Repor caixa de medicamentos', 1, 'S', { horarios: '16:00' });
  add('M22', 'Manhã', ['Trabalho', 'Chinelos'], 'Colocar chinelos na caixa', 1, 'T');
  add('M23', 'Manhã', ['Acordar', 'Cama', 'Colcha'], 'Deixar colcha da cama fora do chão', 1, 'D');
  add('M24', 'Manhã', ['Trabalho', 'Sair'], 'Sair p/ trabalhar cedo', 1, 'T', { horarios: '06:20' });
  add('M25', 'Manhã', ['Limpar', 'Chão', 'Manchas'], 'Passar pano nas manchas do chão', 1, 'F');
  add('M26', 'Manhã', ['Limpar', 'Chão', 'Mop'], 'Lavar mop e descartar a água', 1, 'F');
  add('M27', 'Manhã', ['Cozinha', 'Finalizar', 'Manhã'], 'Finalizar cozinha (início do dia)', 1, 'F', { horarios: '10:00' });
  add('M28', 'Manhã', ['Acordar', 'Tablet'], 'Colocar o tablet pra carregar', 1, 'D', { horarios: '09:30' });
  add('M29', 'Manhã', ['Roupa', 'Varal', 'Recolher'], 'Tirar roupa do varal', 2, 'F', { horarios: '10:00; 15:00', prioridade: 2 });
  add('M30', 'Manhã', ['Trabalho', 'Uniforme', 'Colete'], 'Tirar colete da mochila (reforço)', 1, 'F', { reforcoDe: 'N12',
    descricao: 'Só aparece se "Tirar colete da mochila" não foi feita na noite anterior.' });

  // BANHEIROS
  add('B01', 'Manhã', ['Limpar', 'Banheiro', 'Lavar'], 'Lavar banheiro', 1, 'F', { horarios: '12:00',
    opcoes: 'Lessy; Pais; Filhos', memoria: 'Ciclo',
    descricao: 'A cada folga, 1 banheiro é lavado seguindo o ciclo. Os outros 2 são limpos em "Limpar banheiros".' });
  sub('B01', 'B01a', ['Limpar', 'Banheiro', 'Vaso'], 'Lavar vaso Lessy', { vezes: 1, freq: 'S' });
  add('B02', 'Manhã', ['Limpar', 'Banheiro', 'Limpar'], 'Limpar banheiros', 1, 'F', { horarios: '12:00',
    opcoes: 'complemento:B01', descricao: 'Limpar os 2 banheiros que não foram lavados hoje.' });
  sub('B02', 'B02a', ['Limpar', 'Banheiro', 'Espelho'], 'Limpar espelho do banheiro', { horarios: '12:00' });
  sub('B02', 'B02b', ['Limpar', 'Banheiro', 'Buchas'], 'Colocar buchas pra secar');
  sub('B02', 'B02c', ['Limpar', 'Banheiro', 'Estoque'], 'Estoque de papel no banheiro');
  sub('B02', 'B02d', ['Limpar', 'Banheiro', 'Estoque'], 'Estoque de sacola no banheiro');
  sub('B02', 'B02e', ['Limpar', 'Banheiro', 'Saboneteira'], 'Limpar saboneteira/potinhos', { vezes: 1, freq: 'S' });
  sub('B02', 'B02f', ['Limpar', 'Banheiro', 'Rodo'], 'Deixar rodo e vassoura no banheiro');

  // LAVAR ROUPA (dia escolhido pela previsão do tempo)
  add('L01', 'Manhã', ['Roupa', 'Lavar'], 'Lavar roupa', 1, 'S', { clima: true, prioridade: 2,
    descricao: 'O app escolhe a folga mais quente e com menos chuva da semana.' });
  sub('L01', 'L01a', ['Roupa', 'Lavar'], 'Colocar roupa pra lavar');
  sub('L01', 'L01b', ['Roupa', 'Lavar', 'Tanque'], 'Tirar roupa do tanque / enxaguar / pôr na centrífuga', { horarios: '10:30', prioridade: 2 });
  sub('L01', 'L01c', ['Roupa', 'Varal', 'Estender'], 'Colocar roupa no varal', { horarios: '10:45' });
  sub('L01', 'L01d', ['Roupa', 'Varal', 'Pregadores'], 'Estoque de pregadores');
  sub('L01', 'L01e', ['Roupa', 'Varal', 'Recolher'], 'Recolher roupa do varal', { horarios: '17:00' });

  // LAVAR UNIFORME
  add('U01', 'Manhã', ['Trabalho', 'Uniforme', 'Lavar'], 'Lavar uniforme', 1, 'F');
  sub('U01', 'U01a', ['Trabalho', 'Uniforme', 'Lavar'], 'Uniforme p/ lavar (com colete)', { horarios: '10:00' });
  sub('U01', 'U01b', ['Trabalho', 'Uniforme', 'Varal'], 'Estender uniforme na janela', { horarios: '12:00' });
  sub('U01', 'U01c', ['Trabalho', 'Uniforme', 'Varal'], 'Recolher uniforme do varal', { horarios: '17:00' });
  sub('U01', 'U01d', ['Trabalho', 'Uniforme', 'Colete'], 'Tirar colete do varal');

  // FAXINA (encaixadas 1 ou 2 por dia)
  add('X01', 'Faxina', ['Cozinha', 'Geladeira', 'Faxina'], 'Faxina geladeira', 1, 'M', { horarios: '16:00' });
  add('X02', 'Faxina', ['Limpar', 'Pó', 'Janelas'], 'Tirar pó das janelas', 1, 'M', { horarios: '16:00' });
  add('X03', 'Faxina', ['Limpar', 'Chão', 'Robô'], 'Subir coisas p/ passar robô', 1, 'S', { horarios: '14:00' });

  return L.map((t, i) => Object.assign({ ativa: true, ordem: i + 1, tolerancia: 20, posicao: t.mae ? t.posicao : '', tipo: tipoPadrao_(t) }, t));
}

/** Classificação inicial: faxina e limpeza só nas folgas; finalização todo dia; pessoal segue a frequência (F/T) ou fica neutra. */
function tipoPadrao_(t) {
  if (t.id === 'N11') return 'Finalização casa';
  if (t.folha === 'Faxina') return 'Faxina casa';
  if (['Limpar', 'Cozinha', 'Roupa', 'Horta', 'Pet'].indexOf(t.tag1) >= 0) return 'Limpeza casa';
  if (String(t.freq || '').toUpperCase() === 'F') return 'Pessoal folga';
  if (String(t.freq || '').toUpperCase() === 'T') return 'Pessoal trabalho';
  return 'Pessoal';
}

/** Faxina casa, Limpeza casa e Pessoal folga não entram em dia de trabalho. */
function soFolga_(t) {
  return !!t && (t.tipo === 'Limpeza casa' || t.tipo === 'Faxina casa' || t.tipo === 'Pessoal folga');
}

/** Pessoal trabalho só entra em dia de trabalho (Finalização casa e Pessoal neutro valem todo dia). */
function soTrabalho_(t) {
  return !!t && t.tipo === 'Pessoal trabalho';
}

/* ============================== MENU E CONFIGURAÇÃO ============================== */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('✅ Tarefas')
    .addItem('Configurar planilha', 'configurarPlanilha')
    .addItem('Definir senha do ADM', 'definirSenhaAdm')
    .addSeparator()
    .addItem('Sincronizar Google Agenda agora', 'menuSincronizarAgenda')
    .addItem('Ativar sincronização diária (5h)', 'ativarSincronizacaoDiaria')
    .addItem('Desativar sincronização diária', 'desativarSincronizacaoDiaria')
    .addToUi();
}

function configurarPlanilha() {
  const ss = SpreadsheetApp.getActive();
  const cabecalho = (sh, cab) => sh.getRange(1, 1, 1, cab.length).setValues([cab])
    .setFontWeight('bold').setBackground('#e8f0fe');

  let sh = ss.getSheetByName(ABA.TAREFAS) || ss.insertSheet(ABA.TAREFAS);
  if (sh.getLastRow() === 0) {
    cabecalho(sh, CAMPOS.map(c => c[1]));
    const linhas = seed_().map(o => CAMPOS.map(c => o[c[0]] !== undefined ? o[c[0]] : ''));
    sh.getRange(2, 1, linhas.length, CAMPOS.length).setNumberFormat('@').setValues(linhas);
  }
  const cabAtual = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  CAMPOS.filter(c => cabAtual.indexOf(c[1]) < 0).forEach(c => {
    cabAtual.push(c[1]);
    sh.getRange(1, cabAtual.length).setValue(c[1]).setFontWeight('bold').setBackground('#e8f0fe');
  });
  const col = k => cabAtual.indexOf(CAMPOS.find(c => c[0] === k)[1]) + 1;
  const n = Math.max(sh.getMaxRows() - 1, 1);
  const dados = Math.max(sh.getLastRow() - 1, 1); // caixinhas só nas linhas com tarefa
  ['ativa', 'clima'].forEach(k => {
    const r = sh.getRange(2, col(k), dados);
    const v = r.getValues().map(x => [String(x[0]).toUpperCase() === 'TRUE']);
    r.setNumberFormat('General').insertCheckboxes().setValues(v);
  });
  // Prioridade: era caixinha (sim/não); agora é nível 0 a 3 (⭐ a ⭐⭐⭐). Migra o que já estava marcado para nível 2.
  (() => {
    const r = sh.getRange(2, col('prioridade'), dados);
    const v = r.getValues().map(x => {
      const s = String(x[0]).trim().toUpperCase();
      if (s === 'TRUE') return [2];
      if (s === 'FALSE' || s === '') return [0];
      const n = Math.round(Number(x[0]));
      return [isNaN(n) ? 0 : Math.max(0, Math.min(3, n))];
    });
    r.clearDataValidations().setNumberFormat('General').setValues(v);
  })();
  sh.getRange(2, col('prioridade'), n).setDataValidation(SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(0).build());
  lista_(sh.getRange(2, col('folha'), n), ['Manhã', 'Tarde', 'Noite', 'Faxina', '']);
  lista_(sh.getRange(2, col('freq'), n), ['D', 'S', 'M', 'F', 'T', 'X', 'FS', '']);
  lista_(sh.getRange(2, col('posicao'), n), ['Palco', 'Bastidor', '']);
  lista_(sh.getRange(2, col('tolerancia'), n), ['10', '20', '40']);
  lista_(sh.getRange(2, col('memoria'), n), ['1 dia', '1 semana', '1 mês', 'Ciclo', 'Escolher no dia', '']);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(1);
  lista_(sh.getRange(2, col('tipo'), n), TIPOS);
  // migra nomes antigos de Tipo já gravados na planilha e preenche o Tipo das tarefas que ainda não têm
  const MIGRACAO_TIPO = { 'Casa limpeza': 'Limpeza casa', 'Casa manutenção': 'Finalização casa' };
  const vals = sh.getRange(2, 1, dados, cabAtual.length).getValues();
  vals.forEach((r, i) => {
    if (!String(r[col('id') - 1]).trim()) return;
    const tipoCel = String(r[col('tipo') - 1]).trim();
    const t = { id: String(r[col('id') - 1]), folha: String(r[col('folha') - 1]), tag1: String(r[col('tag1') - 1]), freq: String(r[col('freq') - 1]) };
    if (!tipoCel) { sh.getRange(i + 2, col('tipo')).setValue(tipoPadrao_(t)); return; }
    if (MIGRACAO_TIPO[tipoCel]) { sh.getRange(i + 2, col('tipo')).setValue(MIGRACAO_TIPO[tipoCel]); return; }
    if (tipoCel === 'Pessoal') {
      const freqCel = String(t.freq).toUpperCase();
      if (freqCel === 'F') sh.getRange(i + 2, col('tipo')).setValue('Pessoal folga');
      else if (freqCel === 'T') sh.getRange(i + 2, col('tipo')).setValue('Pessoal trabalho');
      // D/S/M ou vazio: fica 'Pessoal' (neutro), sem restrição de dia
    }
  });
  // conserta "#NAME?": o texto "=complemento:..." tinha virado fórmula
  const rOp = sh.getRange(2, col('opcoes'), dados);
  const formulas = rOp.getFormulas();
  formulas.forEach((f, i) => {
    if (/^=complemento:/i.test(f[0])) sh.getRange(i + 2, col('opcoes')).setNumberFormat('@').setValue(f[0].slice(1));
  });

  Object.keys(CAB).forEach(nome => {
    const s = ss.getSheetByName(nome) || ss.insertSheet(nome);
    if (s.getLastRow() === 0) { cabecalho(s, CAB[nome]); s.setFrozenRows(1); }
    s.getRange('B:B').setNumberFormat('@');
    if (nome === 'Registros') s.getRange('I:I').setNumberFormat('@');
    if (nome === 'Ajustes') s.getRange('F:F').setNumberFormat('@');
  });

  sh = ss.getSheetByName(ABA.CONFIG) || ss.insertSheet(ABA.CONFIG);
  if (sh.getLastRow() === 0) {
    sh.getRange('B:B').setNumberFormat('@');
    cabecalho(sh, ['Configuração', 'Valor', 'Explicação']);
    sh.getRange(2, 1, CONFIG_PADRAO.length, 3).setValues(CONFIG_PADRAO);
    sh.autoResizeColumns(1, 3);
  } else {
    const tem = sh.getDataRange().getValues().map(r => String(r[0]).trim());
    CONFIG_PADRAO.filter(r => tem.indexOf(r[0]) < 0).forEach(r => {
      const l = sh.getLastRow() + 1;
      sh.getRange(l, 2).setNumberFormat('@');
      sh.getRange(l, 1, 1, 3).setValues([r]);
    });
    // conserta limites que a planilha já tinha convertido em hora
    sh.getDataRange().getValues().forEach((r, i) => {
      if (r[1] instanceof Date) sh.getRange(i + 1, 2).setNumberFormat('@').setValue(String(valorCfg_(r[1])));
    });
  }
  const padrao = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (padrao && padrao.getLastRow() === 0) ss.deleteSheet(padrao);
}

function lista_(range, valores) {
  range.setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(valores, true).build());
}

function definirSenhaAdm() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Senha do ADM', 'Digite a nova senha (mínimo 4 caracteres):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const s = r.getResponseText().trim();
  if (s.length < 4) return ui.alert('A senha precisa ter pelo menos 4 caracteres.');
  PropertiesService.getScriptProperties().setProperty('senhaAdm', hash_(s));
  ui.alert('Senha do ADM definida!');
}

/* ============================== WEB APP ============================== */

/** Endereço do app (site). O link antigo do Apps Script só leva pra lá, para nenhum aparelho ficar na tela velha. */
const SITE_URL = 'https://oracaobomdiajesus-art.github.io/tarefas-de-casa/';

function doGet() {
  const html = '<!DOCTYPE html><html><head><base target="_top"><meta name="viewport" content="width=device-width, initial-scale=1"></head>' +
    '<body style="font:18px system-ui,sans-serif;text-align:center;padding:40px 16px;background:#f3f4f7">' +
    '<p style="font-size:40px;margin:0">🏠</p><h2>O app Tarefas de Casa mudou de endereço</h2>' +
    '<p>Toque no botão para abrir o app novo e salve esse link na tela inicial.</p>' +
    '<p><a href="' + SITE_URL + '" target="_top" style="display:inline-block;background:#16a34a;color:#fff;padding:14px 22px;border-radius:12px;text-decoration:none;font-weight:700">Abrir o app</a></p>' +
    '<p style="font-size:14px;color:#6b7280">' + SITE_URL + '</p>' +
    '<script>try { window.top.location.href = ' + JSON.stringify(SITE_URL) + '; } catch (e) {}</script></body></html>';
  return HtmlService.createHtmlOutput(html).setTitle('Tarefas de Casa')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function login(senha) {
  const salva = PropertiesService.getScriptProperties().getProperty('senhaAdm');
  if (!salva) throw new Error('Senha do ADM ainda não foi definida (menu ✅ Tarefas > Definir senha do ADM).');
  if (hash_(String(senha)) !== salva) throw new Error('Senha incorreta.');
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('adm_' + token, '1', 21600);
  // Login do ADM vale 30 dias no aparelho (antes caía sozinho depois de 6 horas e as estrelas paravam de responder).
  PropertiesService.getScriptProperties().setProperty('adm_' + token, String(Date.now() + 30 * 864e5));
  return token;
}

function ehAdm_(token) {
  if (!token) return false;
  if (CacheService.getScriptCache().get('adm_' + token) === '1') return true;
  const props = PropertiesService.getScriptProperties();
  const ate = Number(props.getProperty('adm_' + token)) || 0;
  if (ate > Date.now()) { CacheService.getScriptCache().put('adm_' + token, '1', 21600); return true; }
  if (ate) props.deleteProperty('adm_' + token);
  return false;
}

function exigirAdm_(token) {
  if (!ehAdm_(token)) throw new Error('Área do ADM: entre com a senha novamente.');
}

/** Tela Hoje. */
function getDados(dia, token) {
  let c = ctx_();
  if (planejar_(c)) c = ctx_();
  if (passarSobraSabado_(c)) c = ctx_();
  if (fecharDiasAnteriores_(c)) c = ctx_();
  dia = dia || c.hoje;
  const sem = { ini: inicioSemana_(dia) };
  sem.fim = addDias_(sem.ini, 6);
  sem.numero = numeroSemanaNoMes_(sem.ini);

  const itens = [];
  c.tarefas.forEach(t => {
    if (!visivel_(c, t)) return;
    const e = esperado_(c, t, dia);
    const r = reg_(c, t.id, dia);
    if (!e && !r.feito.length && !r.nao.length) return;
    itens.push(itemDia_(c, t, dia, e, r));
  });

  const semanaPct = pctPeriodo_(c, sem.ini, sem.fim > c.hoje ? c.hoje : sem.fim);
  const clima = previsao_(c.cfg);
  return {
    dia, hoje: c.hoje, agora: c.agora, folga: ehFolga_(dia, c.cfg.folgaRef),
    semana: sem, adm: ehAdm_(token), meta: c.cfg.meta, limites: limitesDoDia_(c.cfg, dia),
    proxFolga: (() => { let d = addDias_(dia, 1); while (!ehFolga_(d, c.cfg.folgaRef)) d = addDias_(d, 1); return d; })(),
    clima: clima[dia] || null,
    lavar: infoClimaTarefa_(c, dia, clima),
    semanaPct,
    itens,
    adiadas: adiadasHoje_(c, dia),
    faxinas: c.tarefas.filter(t => t.ativa && t.folha === 'Faxina').map(t => Object.assign({ id: t.id, nome: t.nome }, ultimaVezInfo_(c, t))),
    faxinasElegiveis: faxinasElegiveis_(c, dia).map(t => t.id),
    regras: { maeBloqueada: c.cfg.maeBloqueada, usarLimite: c.cfg.usarLimite, marcadasParaBaixo: c.cfg.marcadasParaBaixo,
      dispFim: c.cfg.dispFim, dispVer: c.cfg.dispVer, descerParado: c.cfg.descerParado },
    trancado: c.cfg.diasTrancados.indexOf(dia) >= 0,
  };
}

/**
 * Tarefas que saíram do dia HOJE porque foram adiadas pra OUTRO DIA (não confundir com adiar só de
 * horário no mesmo dia — essa continua na lista normal, com o novo horário). Como o ajuste "MENOS" zera
 * o esperado_ de hoje, essas tarefas somem da lista de "itens" — sem essa lista elas ficariam invisíveis
 * no painel de hoje, mesmo a pessoa querendo ver/desfazer. Mostra a última ocorrência de ADIADO do dia
 * (identificada pelo "ate" ter só a data, sem hora). O "pra onde foi" é sempre um dia que ainda não
 * chegou (adiar só manda pra amanhã ou pra próxima folga, nunca pra trás), então não tem como já ter
 * sido feita lá — por isso não checa/mostra isso.
 */
function adiadasHoje_(c, dia) {
  const porId = {};
  c.regs.filter(r => r.tipo === TIPO.ADIADO && r.data === dia && r.ate && r.ate.length === 10 && r.ate !== dia)
    .forEach(r => { porId[r.id] = r; }); // o último sobrescreve (regs vem em ordem cronológica)
  return Object.keys(porId).map(id => {
    const t = c.byId[id];
    if (!t) return null;
    return { id, nome: t.nome, paraDia: porId[id].ate };
  }).filter(Boolean);
}

/** Item 5: faxinas que podem entrar no lugar de outra nesse mesmo dia — ainda não encaixadas hoje e ainda
 *  não feitas no período (mês/semana) da própria frequência. */
function faxinasElegiveis_(c, dia) {
  return c.tarefas.filter(t => t.ativa && t.folha === 'Faxina').filter(t => {
    if (esperado_(c, t, dia) > 0) return false; // já encaixada hoje
    if (surDemanda_(t)) return true; // sob demanda: sempre disponível, sem meta de período
    const [pIni, pFim] = periodo_(t, dia);
    let feitos = 0;
    for (let d = pIni; d <= pFim; d = addDias_(d, 1)) feitos += reg_(c, t.id, d).feito.length;
    return feitos < t.vezes;
  });
}

function itemDia_(c, t, dia, e, r) {
  const mae = t.mae ? c.byId[t.mae] : null;
  // último adiamento para outro horário do mesmo dia (vale até a tarefa ser feita)
  const ultAdiado = r.adiado.filter(a => a.ate.length > 10 && a.ate.slice(0, 10) === dia).pop();
  const ultFeito = r.feito.length ? r.feito[r.feito.length - 1].carimbo : 0;
  const tem = tempo_(c, t);
  return {
    id: t.id, nome: t.nome, mae: t.mae, maeNome: mae ? mae.nome : '', ordem: t.ordem,
    folha: t.folha || (mae ? mae.folha : ''), tags: [t.tag1, t.tag2, t.tag3].filter(Boolean),
    prioridade: t.prioridade, horarios: horariosDia_(c, t, dia), tolerancia: t.tolerancia || c.cfg.tolerancia,
    tempo: tem.valor, tempoAuto: tem.auto,
    esperado: e, feitos: r.feito.length, disp: r.disp.length, nao: r.nao.length,
    feitosLista: r.feito.map(f => ({ hora: f.hora, minutos: f.minutos, opcao: f.opcao })),
    motivos: r.nao.concat(r.disp).map(x => x.tipo === TIPO.DISP ? 'Dispensada: ' + x.motivo : 'Não feita: ' + x.motivo),
    adiadoAte: ultAdiado && ultAdiado.carimbo > ultFeito ? ultAdiado.ate.slice(11) : '',
    ultimaVez: ultimaVezInfo_(c, t),
    tipo: t.tipo, soFolga: soFolga_(t), flex: flex_(t), fimPeriodo: flex_(t) && !surDemanda_(t) ? periodo_(t, dia)[1] : '', faxina: t.folha === 'Faxina', reforco: !!t.reforcoDe, posicao: t.posicao,
    podeAdiar: podeAdiarFlex_(c, t, dia),
    partes: partesDia_(c, t, dia), partesFeitas: partesFeitas_(c, t.id, dia), feitoPorPartes: r.feito.some(f => f.quem === 'PARTES'),
    porEscolha: condEscolha_(t), nSubs: c.subs[t.id].length, filhasPorEscolha: c.subs[t.id].some(s => !!condEscolha_(s)), temSubsPalco: c.subs[t.id].some(s => s.posicao === 'Palco'), materiais: materiais_(c, t),
    obs: t.obs,
    temFotos: !!(t.fotoAntes || t.fotoDepois), temVideo: !!t.video, temPassos: !!t.passos, temDescricao: !!t.descricao,
    subs: c.subs[t.id].map(s => ({ id: s.id, nome: s.nome, tempo: tempo_(c, s).valor, posicao: s.posicao })),
    opcoes: t.opcoes && !ehComplemento_(t) ? opcoesInfo_(c, t, dia) : null,
    complemento: complemento_(c, t, dia),
    complementoDe: ehComplemento_(t) ? t.opcoes.split(':')[1].trim() : '',
    semana: statusSemana_(c, t, dia),
  };
}

/** Ficha completa (consulta normal). */
function getFicha(id) {
  const c = ctx_();
  const t = c.byId[id];
  if (!t) throw new Error('Tarefa não encontrada.');
  const reais = c.regs.filter(r => r.id === id && r.tipo === TIPO.FEITO && r.minutos > 0).map(r => r.minutos);
  const tem = tempo_(c, t);
  const mae = t.mae ? c.byId[t.mae] : null;
  return {
    id, nome: t.nome, tags: [t.tag1, t.tag2, t.tag3].filter(Boolean), maeNome: mae ? mae.nome : '', maeId: t.mae,
    posicao: t.posicao, freqTxt: freqTxt_(t), horarios: t.horarios, tolerancia: t.tolerancia,
    tempo: tem.valor, tempoAuto: tem.auto,
    mediaReal: reais.length ? Math.round(reais.reduce((a, b) => a + b, 0) / reais.length) : null, nReal: reais.length,
    descricao: t.descricao, obs: t.obs, materiais: materiais_(c, t), passos: splitLista_(t.passos),
    video: t.video, fotoAntes: t.fotoAntes, fotoDepois: t.fotoDepois,
    opcoes: t.opcoes, memoria: t.memoria, ultimaVez: ultimaVezInfo_(c, t),
    subs: c.subs[id].map(s => ({ id: s.id, nome: s.nome, tempo: tempo_(c, s).valor, posicao: s.posicao })),
  };
}

/* ---------- ações do funcionário ---------- */

/**
 * Item 3: não bloqueia mais por horário limite (qualquer usuário pode concluir mesmo atrasado).
 * O atraso em si é detectado a posteriori (comparando o horário do registro com o prazo que vale para a
 * tarefa, ver limitePrazoPontuacao_) e usado só para descontar a pontuação (ver calcPeriodo_ / FATOR_ATRASO);
 * não há mais erro/bloqueio aqui.
 */
function concluir(id, dia, opcao, minutos, token) {
  return mudar_(() => {
    const c0 = ctx_();
    const t0 = c0.byId[id];
    if (marcarPelaMae_(c0, id, dia, TIPO.FEITO)) return;
    registrar_(id, dia, TIPO.FEITO, { opcao, minutos, quem: ehAdm_(token) ? 'ADM' : 'Funcionário', t: t0 });
    sincronizarMae_(t0, dia);
  }, dia, token);
}

function desfazer(id, dia, token) {
  return mudar_(() => {
    const c0 = ctx_();
    const t0 = c0.byId[id];
    if (desfazerPelaMae_(c0, id, dia)) return;
    apagarUltimo_(ABA.REGISTROS, r => String(r[2]) === id && dataStr_(r[1]) === dia && r[4] === TIPO.FEITO);
    sincronizarMae_(t0, dia);
  }, dia, token);
}

/** Desfaz o último "não feita" ou "dispensada" da tarefa no dia. */
function desfazerNao(id, dia, token) {
  return mudar_(() => {
    const c0 = ctx_();
    const t0 = c0.byId[id];
    if (desfazerPelaMae_(c0, id, dia)) return;
    apagarUltimo_(ABA.REGISTROS, r => String(r[2]) === id && dataStr_(r[1]) === dia && (r[4] === TIPO.NAO || r[4] === TIPO.DISP));
    sincronizarMae_(t0, dia);
  }, dia, token);
}

/**
 * Desfaz um adiamento de DIA (ex.: "próxima folga"/"amanhã") — devolve a tarefa pro dia de origem e
 * tira do dia pra onde tinha ido. Diferente do desfazer de horário (que nem precisa disso, a tarefa
 * continua na lista normal). Só funciona se ainda NÃO foi feita no dia pra onde tinha ido; se já foi,
 * desfazer aqui deixaria as coisas inconsistentes — nesse caso o jeito é o ADM entrar na tarefa.
 */
function desfazerAdiar(id, dia, token) {
  return mudar_(() => {
    const c = ctx_();
    const t = c.byId[id];
    if (!t) throw new Error('Tarefa não encontrada.');
    const r = c.regs.filter(x => x.id === id && x.tipo === TIPO.ADIADO && x.data === dia && x.ate && x.ate.length === 10).pop();
    if (!r) throw new Error('Não encontrei esse adiamento pra desfazer.');
    const alvo = r.ate;
    if (reg_(c, id, alvo).feito.length) throw new Error('Essa tarefa já foi feita no dia pra onde tinha ido — para desfazer, edite a tarefa direto.');
    const quem = ehAdm_(token) ? 'ADM' : 'Funcionário';
    ajustar_(id, alvo, 'MENOS', 1, quem);
    ajustar_(id, dia, 'MAIS', 1, quem);
    apagarUltimo_(ABA.REGISTROS, x => String(x[2]) === id && dataStr_(x[1]) === dia && x[4] === TIPO.ADIADO && String(x[8]) === alvo);
  }, dia, token);
}

function naoFiz(id, dia, motivo, token) {
  return mudar_(() => {
    const c0 = ctx_();
    const t0 = c0.byId[id];
    if (marcarPelaMae_(c0, id, dia, TIPO.NAO)) return;
    registrar_(id, dia, TIPO.NAO, { motivo, t: t0 });
    sincronizarMae_(t0, dia);
  }, dia, token);
}

function dispensar(id, dia, motivo, token) {
  return mudar_(() => {
    const c0 = ctx_();
    const t0 = c0.byId[id];
    if (marcarPelaMae_(c0, id, dia, TIPO.DISP)) return;
    registrar_(id, dia, TIPO.DISP, { motivo, t: t0 });
    sincronizarMae_(t0, dia);
  }, dia, token);
}

/**
 * Item 2: confirma várias tarefas de uma vez, com UM único lock e UMA única leitura de getDados ao final
 * (em vez de uma chamada de rede por tarefa). Tarefas com subtarefas no Palco são ignoradas aqui (a mãe
 * só conclui de forma derivada — ver sincronizarMae_/resincronizarMae_ e bloquearSeTemSubsPalco_).
 */
function concluirVarias(ids, dia, token) {
  exigirDiaAberto_(dia);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const c = ctx_();
    const quem = ehAdm_(token) ? 'ADM' : 'Funcionário';
    const maesTocadas = {};
    (ids || []).forEach(id => {
      const t = c.byId[id];
      if (!t) return;
      if (c.subs[id] && c.subs[id].some(s => s.posicao === 'Palco')) return; // mãe: ignora, conclusão é derivada
      registrar_(id, dia, TIPO.FEITO, { quem });
      if (t.mae) maesTocadas[t.mae] = true;
    });
    Object.keys(maesTocadas).forEach(maeId => resincronizarMae_(maeId, dia));
  } finally { lock.releaseLock(); }
  return getDados(dia, token);
}

/**
 * Seleção múltipla com AÇÃO POR ITEM: cada tarefa escolhida leva sua própria ação (feita / não feita /
 * dispensada / adiar) — não é mais "selecionar N e aplicar uma ação pra todas". "itens" é uma lista de
 * { id, acao }, montada no frontend conforme a pessoa vai tocando em cada item; um único lock cuida do
 * lote inteiro. "Adiar" segue a mesma regra do botão individual (⏰): só tarefa flexível, só se ainda
 * tiver dia disponível no período. Tarefas com subtarefas no Palco são ignoradas (a mãe só
 * conclui/registra de forma derivada). Devolve "contagem" (quantas de cada ação realmente foram
 * aplicadas) para o frontend montar um resumo tipo "2 adiadas e 1 feita".
 */
function aplicarVarias(itens, dia, token) {
  exigirDiaAberto_(dia);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  const contagem = { feita: 0, nao: 0, dispensada: 0, adiar: 0 };
  const ignorados = [];
  try {
    const c = ctx_();
    const quem = ehAdm_(token) ? 'ADM' : 'Funcionário';
    const maesTocadas = {};
    (itens || []).forEach(item => {
      const id = item && item.id, acao = item && item.acao;
      const t = c.byId[id];
      if (!t) { ignorados.push(id); return; }
      if (c.subs[id] && c.subs[id].some(s => s.posicao === 'Palco')) { // mãe: com a regra ligada a conclusão é derivada
        const tipoMae = { feita: TIPO.FEITO, nao: TIPO.NAO, dispensada: TIPO.DISP }[acao];
        if (c.cfg.maeBloqueada || !tipoMae) { ignorados.push(id); return; }
        marcarPelaMae_(c, id, dia, tipoMae);
        contagem[acao]++;
        return;
      }
      if (acao === 'feita') {
        registrar_(id, dia, TIPO.FEITO, { quem });
        contagem.feita++;
      } else if (acao === 'nao') {
        registrar_(id, dia, TIPO.NAO, { motivo: '' });
        contagem.nao++;
      } else if (acao === 'dispensada') {
        registrar_(id, dia, TIPO.DISP, { motivo: '' });
        contagem.dispensada++;
      } else if (acao === 'adiar') {
        // Só tarefas flexíveis adiam (vão pro próximo dia livre do período), e só se ainda tiver dia
        // disponível. As demais são ignoradas aqui (ver "ignorados", devolvido pro frontend avisar certo).
        if (!podeAdiarFlex_(c, t, dia)) { ignorados.push(id); return; }
        try {
          const alvo = proximoDiaLivre_(c, t, dia);
          if (!alvo) { ignorados.push(id); return; }
          podeIrPara_(c, t, dia, alvo);
          ajustar_(id, dia, 'MENOS', 1, quem);
          ajustar_(id, alvo, 'MAIS', 1, quem);
          registrar_(id, dia, TIPO.ADIADO, { motivo: '', ate: alvo });
          contagem.adiar++;
        } catch (e) { ignorados.push(id); }
      } else {
        ignorados.push(id);
        return;
      }
      if (t.mae) maesTocadas[t.mae] = true;
    });
    Object.keys(maesTocadas).forEach(maeId => resincronizarMae_(maeId, dia));
  } finally { lock.releaseLock(); }
  return { dados: getDados(dia, token), contagem, ignorados };
}

/** Item 1: impede marcar/concluir manualmente uma tarefa mãe que tem subtarefas no Palco — ela conclui sozinha,
 *  de forma derivada, quando todas as subtarefas forem assinaladas (ver sincronizarMae_). */
function bloquearSeTemSubsPalco_(c, id) {
  if (c.subs[id] && c.subs[id].some(s => s.posicao === 'Palco')) {
    throw new Error('Esta tarefa tem subtarefas: marque cada subtarefa. A tarefa mãe conclui automaticamente quando todas forem assinaladas.');
  }
}

/**
 * Regra "Mãe só conclui com as filhas". Se a tarefa tem subtarefas no Palco:
 *  - regra ligada: bloqueia (marque cada subtarefa);
 *  - regra desligada: marca de uma vez todas as subtarefas do dia que ainda estão em aberto, com a mesma
 *    marcação (feita / não feita / dispensada) e quem='MAE' (assim o desfazer da mãe sabe quais desfazer).
 *    A mãe conclui sozinha em seguida (resincronizarMae_).
 * Retorna true quando tratou a tarefa como mãe (quem chamou não registra mais nada).
 */
function marcarPelaMae_(c, id, dia, tipo) {
  const subs = (c.subs[id] || []).filter(s => s.posicao === 'Palco');
  if (!subs.length) return false;
  // Com a regra ligada a mãe não conclui direto, mas pode ser DISPENSADA: aí as filhas em aberto vão junto.
  if (c.cfg.maeBloqueada && tipo !== TIPO.DISP) bloquearSeTemSubsPalco_(c, id);
  subs.forEach(s => {
    const e = esperado_(c, s, dia);
    if (!e) return;
    const r = reg_(c, s.id, dia);
    for (let k = r.feito.length + r.nao.length + r.disp.length; k < e; k++) registrar_(s.id, dia, tipo, { quem: 'MAE', t: s });
  });
  resincronizarMae_(id, dia);
  return true;
}

/** Desfaz o que marcarPelaMae_ fez: apaga as marcações das subtarefas feitas pela mãe nesse dia e reavalia a mãe. */
function desfazerPelaMae_(c, id, dia) {
  const subs = (c.subs[id] || []).filter(s => s.posicao === 'Palco');
  if (!subs.length) return false;
  const ids = subs.map(s => s.id);
  // Regra ligada: só desfaz pela mãe se ela tiver sido dispensada (filhas marcadas com Quem = MAE nesse dia).
  if (c.cfg.maeBloqueada && !c.regs.some(r => ids.indexOf(r.id) >= 0 && r.data === dia && r.quem === 'MAE')) return false;
  apagarTodos_(ABA.REGISTROS, r => ids.indexOf(String(r[2])) >= 0 && dataStr_(r[1]) === dia && String(r[9]) === 'MAE');
  resincronizarMae_(id, dia);
  return true;
}

/** Depois de marcar/desmarcar uma subtarefa, reavalia se a mãe dela deve ser considerada concluída. */
function sincronizarMae_(t, dia) {
  if (t && t.mae) resincronizarMae_(t.mae, dia);
}

/**
 * Item 1: a tarefa mãe só é considerada "feita" quando TODAS as suas subtarefas visíveis (Palco) esperadas
 * no dia tiverem algum registro (FEITO, NÃO FEITA ou DISPENSADA — dispensada conta como "resolvida", no
 * mesmo espírito do efetivo_ que já tira dispensadas do esperado). Quando isso acontece, grava um FEITO
 * da mãe com quem='AUTO' (boa pontuação para a mãe, mesmo que alguma filha tenha sido "não feita" — a
 * pontuação ruim fica isolada na filha). Se deixar de estar completa (ex.: desfizeram uma filha), remove
 * esse FEITO automático.
 */
function resincronizarMae_(maeId, dia) {
  const c = ctx_();
  const mae = c.byId[maeId];
  if (!mae) return;
  const subsPalco = (c.subs[mae.id] || []).filter(s => s.posicao === 'Palco');
  if (!subsPalco.length) return;
  const completa = subsPalco.every(s => {
    const e = esperado_(c, s, dia);
    if (!e) return true;
    const r = reg_(c, s.id, dia);
    return (r.feito.length + r.nao.length + r.disp.length) >= e;
  });
  const rMae = reg_(c, mae.id, dia);
  const jaAuto = rMae.feito.some(f => f.quem === 'AUTO');
  if (completa && !rMae.feito.length) {
    registrar_(mae.id, dia, TIPO.FEITO, { quem: 'AUTO' });
  } else if (!completa && jaAuto) {
    apagarUltimo_(ABA.REGISTROS, r => String(r[2]) === mae.id && dataStr_(r[1]) === dia && r[4] === TIPO.FEITO && String(r[9]) === 'AUTO');
  }
}

function avisar(id, dia, motivo, token) {
  return mudar_(() => registrar_(id, dia, TIPO.AVISO, { motivo }), dia, token);
}

/** Adiar: '15','30','60','120' (minutos), 'turno', 'amanha', 'folga'. */
function adiar(id, dia, opcao, motivo, token) {
  return mudar_(() => {
    const c = ctx_();
    const t = c.byId[id];
    const limite = limiteAdiar_(c, t, dia);
    const agora = new Date();
    let ate;
    if (/^\d+$/.test(opcao)) {
      ate = fmt_(new Date(agora.getTime() + Number(opcao) * 60000), 'yyyy-MM-dd HH:mm');
    } else if (opcao === 'turno') {
      // Corrigido: antes usava sempre o limite da Manhã; agora usa o limite do próprio turno da tarefa
      // (o mesmo "limite.hora" calculado acima), empurrando para o último momento possível ainda hoje.
      ate = dia + ' ' + limite.hora;
    }
    if (ate && (ate.slice(0, 10) !== dia || ate.slice(11) > limite.hora)) {
      throw new Error('Não é possível adiar: passa do limite de ' + limite.hora + ' (' + limite.texto + '). Use "Amanhã" ou "Próxima folga".');
    }
    if (opcao === 'amanha' || opcao === 'folga') {
      if (opcao === 'folga' && esperado_(c, t, dia) <= 0) {
        throw new Error('Esta tarefa já não está mais esperada hoje (talvez já tenha sido adiada antes).');
      }
      let alvo = addDias_(dia, 1);
      if (opcao === 'folga') {
        alvo = proximoDiaLivre_(c, t, dia);
        if (!alvo) throw new Error('Não há mais dia disponível no período (semana/mês) para adiar esta tarefa.');
      }
      podeIrPara_(c, t, dia, alvo);
      ajustar_(id, dia, 'MENOS', 1, 'Funcionário');
      ajustar_(id, alvo, 'MAIS', 1, 'Funcionário');
      ate = alvo;
    }
    registrar_(id, dia, TIPO.ADIADO, { motivo, ate });
  }, dia, token);
}

/** Até que horas a tarefa pode ser adiada no mesmo dia: manhã e tarde até o limite da tarde; noite até o limite da noite. */
/** Limites do dia: na terça e sexta (configurável) a noite vai até o limite especial. */
function limitesDoDia_(cfg, dia) {
  const l = Object.assign({}, cfg.limites);
  if (dia && diasDaSemana_(cfg.diasEspecial).indexOf(diaSemana_(dia)) >= 0) l['Noite'] = cfg.noiteEspecial;
  return l;
}

function limiteAdiar_(c, t, dia) {
  const mae = t && t.mae ? c.byId[t.mae] : null;
  const folha = (t && t.folha) || (mae && mae.folha) || 'Tarde';
  if (folha === 'Noite') return { hora: limitesDoDia_(c.cfg, dia)['Noite'], texto: 'tarefas da noite' };
  return { hora: c.cfg.limites['Tarde'], texto: folha === 'Manhã' ? 'tarefas da manhã podem ir só até a tarde' : 'tarefas da tarde' };
}

/**
 * Item 4: prazo que vale para fins de PONTUAÇÃO (atraso), diferente de limiteAdiar_ (que é sobre até quando
 * dá pra adiar no mesmo dia, e por isso hoje sempre aponta pra Tarde quando a tarefa é da Manhã). Aqui, sem
 * horário individual, o prazo é o limite do PRÓPRIO turno da tarefa (Manhã→Manhã, Tarde→Tarde, Noite→Noite,
 * com o limite especial de terça/sexta já considerado via limitesDoDia_).
 */
function limitePrazoPontuacao_(c, t, dia) {
  const mae = t && t.mae ? c.byId[t.mae] : null;
  const folha = (t && t.folha) || (mae && mae.folha) || '';
  const lims = limitesDoDia_(c.cfg, dia);
  return lims[folha] || c.cfg.limites['Tarde'];
}

/**
 * Só tarefas sem dia fixo (semanal, mensal, faxina, clima) mudam de dia, e sem sair do período:
 * semanal até domingo da semana; mensal até o último dia do mês.
 */
/**
 * Só oferece o ⏰ Adiar quando realmente existe um dia ainda disponível pra mandar a tarefa (dentro do
 * período dela — semana ou mês — e satisfazendo folga/trabalho, se for o caso). Tarefa fixa do dia nunca
 * tem essa opção (ver botoesRapidos/flex no frontend); entre as flexíveis, se a próxima folga já cair
 * fora do período (ex.: fim de semana/mês), o botão some também, em vez de aparecer e dar erro ao tocar.
 */
function podeAdiarFlex_(c, t, dia) {
  if (!flex_(t)) return false;
  if (esperado_(c, t, dia) <= 0) return false; // nada esperado hoje pra essa tarefa: não há o que adiar
  return !!proximoDiaLivre_(c, t, dia);
}

/**
 * Acha o próximo dia (a partir de "dia"+1, dentro do período da tarefa — semana ou mês) que ainda NÃO tem
 * uma ocorrência já encaixada para essa mesma tarefa (esperado_ <= 0), respeitando folga/trabalho quando
 * for o caso (soFolga_/soTrabalho_ só aceitam folga/trabalho; as demais preferem folga, como antes).
 * Sem isso, cliques repetidos em "Adiar" ficavam sempre mirando "a próxima folga" sem checar se ela já
 * estava ocupada pela mesma tarefa, empilhando ajustes duplicados (a subtarefa não sumia do painel e a
 * contagem do período ficava errada). Retorna null se não sobrar nenhum dia livre no período.
 */
function proximoDiaLivre_(c, t, dia) {
  const fim = periodo_(t, dia)[1];
  const soFolgaDias = soTrabalho_(t) ? false : true; // soFolga_(t) ou flexível neutro: mira dia de folga
  for (let d = addDias_(dia, 1); d <= fim; d = addDias_(d, 1)) {
    const folga = ehFolga_(d, c.cfg.folgaRef);
    if (soFolgaDias && !folga) continue;
    if (soTrabalho_(t) && folga) continue;
    if (esperado_(c, t, d) > 0) continue; // dia já ocupado por essa tarefa
    return d;
  }
  return null;
}

function podeIrPara_(c, t, de, para) {
  if (!t || !flex_(t)) {
    const tipo = t && t.mae && !t.freq ? 'acompanha a tarefa mãe' : 'é de ' + (t && t.freq === 'F' ? 'dia de folga' : t && t.freq === 'T' ? 'dia de trabalho' : t && t.freq === 'FS' ? 'sábado (a sobra passa sozinha para o domingo)' : 'todo dia');
    throw new Error('Esta tarefa ' + tipo + ' e precisa ser feita no próprio dia. Dá para adiar só para mais tarde hoje.');
  }
  if (!surDemanda_(t) && soFolga_(t) && !ehFolga_(para, c.cfg.folgaRef)) throw new Error('Tarefa de limpeza da casa: só pode ir para um dia de folga.');
  if (soTrabalho_(t) && ehFolga_(para, c.cfg.folgaRef)) throw new Error('Tarefa pessoal de trabalho: só pode ir para um dia de trabalho.');
  const fim = periodo_(t, de)[1];
  if (!surDemanda_(t) && para > fim) throw new Error('Não cabe: ' + (t.freq === 'M' ? 'tarefa do mês vai só até ' : 'tarefa da semana vai só até ') +
    fim.slice(8, 10) + '/' + fim.slice(5, 7) + '.');
  // Trava central: nunca deixa a tarefa com DUAS ocorrências vivas no mesmo período por causa da mudança
  // (ex.: lavar roupa ficar marcada num dia pelo funcionário E noutro dia pelo ADM na mesma semana).
  // Toda função que move dia (mudarDia, adiar, aplicarVarias) passa por aqui.
  if (para !== de && esperado_(c, t, para) > 0) {
    throw new Error('Essa tarefa já está agendada para ' + para.slice(8, 10) + '/' + para.slice(5, 7) + ' — escolha outro dia.');
  }
}

/** Mudar uma tarefa encaixada (faxina/flexível) para outro dia. */
function mudarDia(id, de, para, token) {
  return mudar_(() => {
    const c = ctx_();
    if (!para) throw new Error('Escolha a nova data.');
    if (para < c.hoje) throw new Error('Não dá para mudar para um dia que já passou.');
    podeIrPara_(c, c.byId[id], de, para);
    ajustar_(id, de, 'MENOS', 1, ehAdm_(token) ? 'ADM' : 'Funcionário');
    ajustar_(id, para, 'MAIS', 1, ehAdm_(token) ? 'ADM' : 'Funcionário');
  }, de, token);
}

/**
 * Confirma que uma tarefa flexível (ex.: lavar roupa) foi feita num dia diferente do que o app tinha
 * escolhido (ou até sem o app ter escolhido um dia ainda): registra "feita" no dia informado e,
 * se havia um encaixe agendado noutro dia ainda não cumprido, remove-o. O app replaneja a próxima
 * ocorrência normalmente a partir daí (ver planejar_), sem precisar passar pela tela de "mudar dia".
 */
/**
 * Tarefa com "Intervalo sugerido (dias)" (ex.: Fazer a barba = 7, Cortar o cabelo = 30): mostra a última vez
 * que foi feita e a próxima data sugerida. A última vez é o último ✔ feito, ou a data anotada à mão
 * (registro ULTIMA_VEZ) quando ela foi anotada depois desse ✔ (serve também para corrigir a data).
 */
function ultimaVezInfo_(c, t) {
  if (!t.intervalo) return null;
  let feito = null, anotada = null;
  c.regs.forEach(r => {
    if (r.id !== t.id || r.data > c.hoje) return;
    if (r.tipo === TIPO.FEITO && (!feito || r.data > feito.data || (r.data === feito.data && r.carimbo > feito.carimbo))) feito = r;
    if (r.tipo === TIPO.ULTIMA && (!anotada || r.carimbo > anotada.carimbo)) anotada = r;
  });
  const u = anotada && (!feito || anotada.carimbo > feito.carimbo) ? anotada : feito;
  return { intervalo: t.intervalo, ultima: u ? u.data : '', proxima: u ? addDias_(u.data, t.intervalo) : '' };
}

/** Anota à mão o dia em que a tarefa foi feita pela última vez (não conta como feita no dia, só guarda a data). */
function anotarUltimaVez(id, data, diaTela, token) {
  const c = ctx_();
  const t = c.byId[id];
  if (!t) throw new Error('Tarefa não encontrada.');
  data = dataStr_(data);
  if (!data || data > c.hoje) throw new Error('Escolha um dia até hoje.');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { registrar_(id, data, TIPO.ULTIMA, { quem: ehAdm_(token) ? 'ADM' : 'Funcionário', t }); } finally { lock.releaseLock(); }
  if (RESP_LEVE_) return null;
  return getDados(diaTela || c.hoje, token);
}

function confirmarFeitaOutroDia(id, diaFeito, diaAgendado, token) {
  return mudar_(() => {
    const c = ctx_();
    const t = c.byId[id];
    if (!t) throw new Error('Tarefa não encontrada.');
    if (!diaFeito) throw new Error('Escolha o dia em que foi feita.');
    if (diaFeito > c.hoje) throw new Error('Não dá para confirmar um dia que ainda não chegou.');
    const quem = ehAdm_(token) ? 'ADM' : 'Funcionário';
    if (diaAgendado && diaAgendado !== diaFeito) {
      const ajAg = c.ajIdx[id + '|' + diaAgendado];
      if (ajAg && ajAg.mais > ajAg.menos) ajustar_(id, diaAgendado, 'MENOS', 1, quem);
    }
    if (esperado_(c, t, diaFeito) <= 0) ajustar_(id, diaFeito, 'MAIS', 1, quem);
    registrar_(id, diaFeito, TIPO.FEITO, { quem });
  }, diaFeito, token);
}

/**
 * Define exatamente quais faxinas ficam encaixadas NO DIA (substitui a antiga "trocarFaxina", que só
 * trocava uma por outra): "ids" é a lista completa de faxinas escolhidas pra esse dia — pode ser 1, 2 ou
 * mais, sem o limite de "Faxinas por dia (máx)" (esse limite é só pro app encaixar sozinho; aqui é escolha
 * manual da pessoa). Compara com o que já está encaixado hoje e só ajusta a diferença (tira quem foi
 * desmarcado, põe quem foi marcado) — quem foi tirado não é "cancelado pra sempre": como ainda falta
 * cumprir a meta da semana/mês dela, o planejar_ encaixa ela de novo noutro dia sozinho.
 */
function definirFaxinasDoDia(ids, dia, token) {
  return mudar_(() => {
    const c = ctx_();
    const quem = ehAdm_(token) ? 'ADM' : 'Funcionário';
    const faxinas = c.tarefas.filter(t => t.folha === 'Faxina');
    const atuais = faxinas.filter(t => esperado_(c, t, dia) > 0).map(t => t.id);
    const desejados = ids || [];
    atuais.filter(id => desejados.indexOf(id) < 0).forEach(id => ajustar_(id, dia, 'MENOS', 1, quem));
    desejados.filter(id => atuais.indexOf(id) < 0).forEach(id => ajustar_(id, dia, 'MAIS', 1, quem));
  }, dia, token);
}

/** Dia trancado pelo ADM: ninguém marca nem muda nada nesse dia até o ADM destrancar. */
function exigirDiaAberto_(dia) {
  if (lerConfig_().diasTrancados.indexOf(dataStr_(dia)) >= 0) throw new Error('🔒 Este dia está trancado pelo ADM. Só o ADM pode destrancar.');
}

/** ADM: tranca (on = true) ou destranca o dia. Guarda a lista em Config → "Dias trancados". */
function trancarDia(dia, on, token) {
  exigirAdm_(token);
  dia = dataStr_(dia);
  const sh = aba_(ABA.CONFIG);
  const vals = sh.getDataRange().getValues();
  let linha = vals.findIndex(r => String(r[0]).trim() === 'Dias trancados') + 1;
  const atual = linha > 0 ? splitLista_(String(vals[linha - 1][1] || '')).map(dataStr_) : [];
  const nova = atual.filter(x => x !== dia).concat(on ? [dia] : []).sort();
  if (linha < 1) { linha = sh.getLastRow() + 1; sh.getRange(linha, 1, 1, 3).setValues([['Dias trancados', '', 'Dias em que ninguém pode marcar nem mudar nada (o ADM tranca e destranca na tela Hoje).']]); }
  sh.getRange(linha, 2).setNumberFormat('@').setValue(nova.join('; '));
  return getDados(dia, token);
}

function mudar_(fn, dia, token) {
  exigirDiaAberto_(dia);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { fn(); } finally { lock.releaseLock(); }
  if (RESP_LEVE_) return null; // o site já atualizou a tela sozinho; não precisa devolver o dia inteiro
  return getDados(dia, token);
}

/* ---------- ADM ---------- */

function ajustarHorario(id, dia, horarios, token) {
  exigirAdm_(token);
  ajustar_(id, dia, 'HORARIO', splitLista_(horarios).map(normHora_).join('; '), 'ADM');
  return getAgenda('dia', dia, token);
}

function agendar(id, dia, delta, token) {
  exigirAdm_(token);
  ajustar_(id, dia, delta > 0 ? 'MAIS' : 'MENOS', 1, 'ADM');
  return true;
}

/**
 * Painel ADM "Dispensadas": agrupa por tarefa quantas vezes ela foi dispensada nos últimos
 * DIAS_JANELA_DISPENSADAS dias. O objetivo não é fazer o ADM resolver toda dispensa isolada (ela é um
 * escape normal pra imprevisto — doente, tarefa não se aplica hoje etc. — e não precisa de ação nenhuma);
 * é destacar um PADRÃO: a mesma tarefa dispensada repetidas vezes é sinal de que algo nela está errado
 * (configuração, dia, ou ela nem devia existir mais). Quem tiver mais dispensas aparece primeiro.
 */
const DIAS_JANELA_DISPENSADAS = 30;
function getDispensadas(token) {
  exigirAdm_(token);
  const c = ctx_();
  const desde = addDias_(c.hoje, -DIAS_JANELA_DISPENSADAS);
  const porId = {};
  c.regs.filter(r => r.tipo === TIPO.DISP && r.data >= desde).forEach(r => {
    const t = c.byId[r.id];
    const g = porId[r.id] = porId[r.id] || { id: r.id, nome: t ? t.nome : r.id, ativa: t ? t.ativa : null, contagem: 0, ultimaData: '', ultimoMotivo: '' };
    g.contagem++;
    if (r.data >= g.ultimaData) { g.ultimaData = r.data; g.ultimoMotivo = r.motivo; }
  });
  return Object.values(porId).sort((a, b) => b.contagem - a.contagem || b.ultimaData.localeCompare(a.ultimaData));
}

function getConferencia(dia, token) {
  exigirAdm_(token);
  const c = ctx_();
  const lista = [];
  c.tarefas.forEach(t => {
    if (!visivel_(c, t) || t.mae) return;
    const r = reg_(c, t.id, dia);
    if (!r.feito.length) return;
    const conf = id => { const x = reg_(c, id, dia); return x.ok.length ? true : x.x.length ? false : null; };
    lista.push({
      id: t.id, nome: t.nome, feitos: r.feito.map(f => f.hora + (f.minutos ? ' · ' + f.minutos + ' min' : '') + (f.opcao ? ' · ' + f.opcao : '')),
      conf: conf(t.id),
      subs: c.subs[t.id].map(s => ({ id: s.id, nome: s.nome, posicao: s.posicao, conf: conf(s.id),
        avisos: reg_(c, s.id, dia).aviso.map(a => a.motivo || 'não feito') })),
      avisos: r.aviso.map(a => a.motivo),
    });
  });
  return { dia, lista };
}

/** marcas: [{id, ok: true|false|null}] */
function conferir(dia, marcas, token) {
  exigirAdm_(token);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ids = marcas.map(m => m.id);
    apagarTodos_(ABA.REGISTROS, r => ids.indexOf(String(r[2])) >= 0 && dataStr_(r[1]) === dia && (r[4] === TIPO.OK || r[4] === TIPO.X));
    marcas.filter(m => m.ok === true || m.ok === false).forEach(m => registrar_(m.id, dia, m.ok ? TIPO.OK : TIPO.X, { quem: 'ADM' }));
  } finally { lock.releaseLock(); }
  return getConferencia(dia, token);
}

function moverPalco(id, para, motivo, token) {
  exigirAdm_(token);
  const c = ctx_();
  const t = c.byId[id];
  if (!t || !t.mae) throw new Error('Só subtarefas podem subir ou descer.');
  escreverCampo_(id, 'posicao', para);
  aba_(ABA.HISTORICO).appendRow([new Date(), id, t.nome, t.posicao || '', para, motivo || '']);
  return true;
}

/** Muda só a "sequência" (ordem) de uma subtarefa direto na lista da Programação, sem abrir o editor. */
function mudarOrdem(id, ordem, token) {
  exigirAdm_(token);
  const n = Math.round(Number(ordem));
  if (isNaN(n)) throw new Error('Sequência inválida.');
  escreverCampo_(id, 'ordem', n);
  return getProgramacao(token);
}

function getProgramacao(token) {
  exigirAdm_(token);
  const c = ctx_();
  const hist = aba_(ABA.HISTORICO).getDataRange().getValues().slice(1).reverse().slice(0, 30)
    .map(r => ({ data: fmt_(r[0], 'dd/MM'), nome: r[2], de: r[3], para: r[4], motivo: r[5] }));
  return {
    tarefas: c.tarefas.map(t => {
      const o = {};
      CAMPOS.forEach(k => { o[k[0]] = t[k[0]]; });
      o.horarios = t.horarios.join('; ');
      o.tempoCalc = tempo_(c, t).valor;
      return o;
    }),
    historico: hist,
  };
}

/** Biblioteca: liga/desliga uma tarefa (traz uma tarefa da biblioteca para a rotina ou a arquiva). */
function definirAtiva(id, ativa, token) {
  exigirAdm_(token);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try { escreverCampo_(id, 'ativa', ativa === true || ativa === 'true'); } finally { lock.releaseLock(); }
  return getProgramacao(token);
}
/**
 * ADM: faz a tarefa virar subtarefa (Palco) de outra, arrastando na tela Hoje. maeId vazio = solta da mãe.
 * Ao soltar, a tarefa que só acompanhava a mãe (sem frequência própria) herda a frequência e o turno dela,
 * para não sumir da rotina.
 */
/** ADM: muda as estrelas (prioridade, sem limite) direto da tela Hoje, sem abrir a edição. */
function definirPrioridade(id, n, token) {
  exigirAdm_(token);
  escreverCampo_(String(id), 'prioridade', Math.max(0, Math.round(Number(n)) || 0));
  return { ok: true };
}

/** ADM: arrastar para mudar o lugar. Recebe [{id, ordem, prioridade|null}] e grava de uma vez. */
function reordenar(lista, token) {
  exigirAdm_(token);
  const sh = aba_(ABA.TAREFAS);
  const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  const col = k => cab.indexOf(CAMPOS.find(c => c[0] === k)[1]) + 1;
  const cOrd = col('ordem'), cPri = col('prioridade');
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0]));
  (lista || []).forEach(x => {
    const linha = ids.indexOf(String(x.id)) + 2;
    if (linha < 2) return;
    sh.getRange(linha, cOrd).setValue(Math.round(Number(x.ordem)) || 0);
    if (x.prioridade !== null && x.prioridade !== undefined) sh.getRange(linha, cPri).setValue(Math.max(0, Math.round(Number(x.prioridade)) || 0));
  });
  return { ok: true };
}

function definirMae(id, maeId, dia, token) {
  exigirAdm_(token);
  maeId = String(maeId || '');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const tarefas = lerTarefas_();
    const t = tarefas.find(x => x.id === id);
    if (!t) throw new Error('Tarefa não encontrada.');
    if (maeId) {
      const m = tarefas.find(x => x.id === maeId);
      if (!m) throw new Error('Tarefa mãe não encontrada.');
      if (maeId === id) throw new Error('A tarefa não pode ser filha dela mesma.');
      if (m.mae) throw new Error('"' + m.nome + '" já é subtarefa; escolha a tarefa mãe dela.');
      if (tarefas.some(x => x.mae === id && x.ativa)) throw new Error('"' + t.nome + '" tem subtarefas; não pode virar filha.');
      escreverCampo_(id, 'mae', maeId);
      escreverCampo_(id, 'posicao', 'Palco');
    } else if (t.mae) {
      const m = tarefas.find(x => x.id === t.mae);
      if (m && !t.freq) {
        escreverCampo_(id, 'freq', m.freq);
        if (!t.folha) escreverCampo_(id, 'folha', m.folha);
        if (m.dias) escreverCampo_(id, 'dias', m.dias);
      }
      escreverCampo_(id, 'mae', '');
      escreverCampo_(id, 'posicao', '');
    }
  } finally { lock.releaseLock(); }
  return getDados(dia, token);
}
function salvarTarefa(o, token) {
  exigirAdm_(token);
  if (!o.nome) throw new Error('Dê um nome para a tarefa.');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = aba_(ABA.TAREFAS);
    const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const ids = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : [];
    let linha = o.id ? ids.indexOf(o.id) + 2 : 0;
    if (!linha || linha < 2) {
      let n = ids.length + 1;
      while (ids.indexOf('P' + String(n).padStart(3, '0')) >= 0) n++;
      o.id = o.id || 'P' + String(n).padStart(3, '0');
      o.ordem = o.ordem || ids.length + 1;
      linha = sh.getLastRow() + 1;
    }
    const valores = cab.map((h, i) => {
      const campo = CAMPOS.find(c => c[1] === h);
      if (!campo) return sh.getRange(linha, i + 1).getValue();
      const v = o[campo[0]];
      if (['ativa', 'clima'].indexOf(campo[0]) >= 0) return v === true;
      if (campo[0] === 'prioridade') { const n = Math.round(Number(v)); return String(isNaN(n) ? 0 : Math.max(0, n)); }
      return v === undefined || v === null ? '' : String(v);
    });
    sh.getRange(linha, 1, 1, valores.length).setValues([valores]);
    ['ativa', 'clima'].forEach(k => {
      const col = cab.indexOf(CAMPOS.find(c => c[0] === k)[1]) + 1;
      if (col) sh.getRange(linha, col).insertCheckboxes().setValue(o[k] === true);
    });
  } finally { lock.releaseLock(); }
  return getProgramacao(token);
}

/**
 * Exclui definitivamente uma tarefa (e suas subtarefas, se for mãe) da planilha de Tarefas.
 * Os registros e ajustes históricos NÃO são apagados (ficam só "órfãos", sem efeito nas telas atuais).
 * Só ADM pode excluir.
 */
function excluirTarefa(id, token) {
  exigirAdm_(token);
  if (!id) throw new Error('ID não informado.');
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = aba_(ABA.TAREFAS);
    const n = sh.getLastRow() - 1;
    if (n <= 0) return getProgramacao(token);
    const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const colMae = cab.indexOf(CAMPOS.find(c => c[0] === 'mae')[1]);
    const dados = sh.getRange(2, 1, n, sh.getLastColumn()).getValues();
    const linhas = [];
    dados.forEach((r, i) => {
      if (String(r[0]) === id || String(r[colMae]) === id) linhas.push(i + 2);
    });
    if (!linhas.length) throw new Error('Tarefa não encontrada.');
    linhas.sort((a, b) => b - a).forEach(l => sh.deleteRow(l));
  } finally { lock.releaseLock(); }
  return getProgramacao(token);
}

/** ADM envia uma foto (já reduzida no celular) para a pasta do Drive e recebe o link. */
function enviarFoto(tarefaId, tipo, base64, mime, token) {
  exigirAdm_(token);
  const cfg = lerConfig_();
  if (!cfg.pastaDrive) throw new Error('Informe o ID da pasta do Drive na aba Config ("Pasta do Drive (ID)").');
  const raiz = DriveApp.getFolderById(cfg.pastaDrive);
  const it = raiz.getFoldersByName('Fotos');
  const pasta = it.hasNext() ? it.next() : raiz.createFolder('Fotos');
  const t = lerTarefas_().find(x => x.id === tarefaId);
  const nome = (t ? t.nome : tarefaId) + ' - ' + (tipo === 'fotoDepois' ? 'depois' : 'antes') + ' - ' + fmt_(new Date(), 'yyyy-MM-dd HHmm') + '.jpg';
  const arq = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(base64), mime || 'image/jpeg', nome));
  arq.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/file/d/' + arq.getId() + '/view';
}

/* ---------- Configurações editáveis pelo ADM (aba Config) ---------- */
const CONFIG_EDITAVEL = ['Limite Manhã', 'Limite Tarde', 'Limite Noite', 'Limite Noite especial', 'Dias do limite especial', 'Meta de cumprimento (%)',
  'Tolerância padrão (min)', 'Faxinas por dia (máx)', 'Escala de folga', 'Início da rotina atual', 'Folga de referência', 'Horário limite ativo', 'Fechar dia automaticamente',
  'Valor da tarefa atrasada (%)', 'Sobra do sábado vai pro domingo', 'Mãe só conclui com as filhas', 'Marcadas vão para o fim da lista',
  'Dispensadas vão para o fim da lista', 'Mostrar dispensadas ao funcionário', 'Marcadas descem no turno com o app parado'];
const CONFIG_LIGA_DESLIGA = ['Horário limite ativo', 'Fechar dia automaticamente', 'Sobra do sábado vai pro domingo', 'Mãe só conclui com as filhas', 'Marcadas vão para o fim da lista',
  'Dispensadas vão para o fim da lista', 'Mostrar dispensadas ao funcionário', 'Marcadas descem no turno com o app parado'];

function getConfigAdm(token) {
  exigirAdm_(token);
  const m = {};
  aba_(ABA.CONFIG).getDataRange().getValues().forEach(r => { m[String(r[0]).trim()] = String(valorCfg_(r[1])); });
  const padrao = {};
  CONFIG_PADRAO.forEach(r => { padrao[r[0]] = r[1]; });
  return CONFIG_EDITAVEL.map(k => ({ chave: k, valor: m[k] !== undefined && m[k] !== '' ? m[k] : (padrao[k] || '') }));
}

function salvarConfig(valores, token) {
  exigirAdm_(token);
  const sh = aba_(ABA.CONFIG);
  const chaves = sh.getDataRange().getValues().map(r => String(r[0]).trim());
  Object.keys(valores).forEach(k => {
    if (CONFIG_EDITAVEL.indexOf(k) < 0) return;
    let v = String(valores[k] || '').trim();
    if (k.indexOf('Limite') === 0) {
      if (!/^\d{1,2}:\d{2}$/.test(v)) throw new Error(k + ': use o formato 16:00.');
      v = normHora_(v);
    } else if (k === 'Folga de referência') {
      v = dataStr_(v);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Folga de referência: data inválida.');
    } else if (k === 'Escala de folga') {
      v = v.toLowerCase();
      if (v !== '5x2' && v !== 'alternada') throw new Error('Escala de folga: escolha 5x2 ou alternada.');
    } else if (k === 'Início da rotina atual') {
      if (v) { v = dataStr_(v); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('Início da rotina atual: data inválida.'); }
    } else if (k === 'Dias do limite especial') {
      const dias = splitLista_(v);
      if (dias.length !== diasDaSemana_(v).length) throw new Error('Dias do limite especial: use Seg, Ter, Qua, Qui, Sex, Sáb, Dom separados por ;');
    } else if (CONFIG_LIGA_DESLIGA.indexOf(k) >= 0) {
      v = (v === 'TRUE' || v === 'true' || v === 'on' || v === '1') ? 'TRUE' : 'FALSE';
    } else if (isNaN(Number(v)) || v === '') {
      throw new Error(k + ': digite um número.');
    } else if (/\(%\)$/.test(k) && (Number(v) < 0 || Number(v) > 100)) {
      throw new Error(k + ': use um número de 0 a 100.');
    }
    const padraoLinha = CONFIG_PADRAO.find(r => r[0] === k);
    const linha = chaves.indexOf(k) + 1;
    if (linha > 0) sh.getRange(linha, 2).setNumberFormat('@').setValue(v);
    else { const l = sh.getLastRow() + 1; sh.getRange(l, 2).setNumberFormat('@'); sh.getRange(l, 1, 1, 3).setValues([[k, v, padraoLinha ? padraoLinha[2] : '']]); chaves.push(k); }
  });
  return getConfigAdm(token);
}

/* ============================== LISTA DE COMPRAS (aba "Compras") ============================== */

const ABA_COMPRAS = 'Compras';
const CAB_COMPRAS = ['Item', 'Preço aproximado (R$)', 'Orçamento feito', 'Onde comprar', 'Link', 'Comprado', 'Observação'];

function abaCompras_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(ABA_COMPRAS);
  if (!sh) {
    sh = ss.insertSheet(ABA_COMPRAS);
    sh.getRange(1, 1, 1, CAB_COMPRAS.length).setValues([CAB_COMPRAS]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Lista de compras: cada item com o número da linha (usado para salvar/excluir). */
function getCompras() {
  const sh = abaCompras_();
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, CAB_COMPRAS.length).getValues()
    .map((r, i) => ({
      linha: i + 2, item: String(r[0] || '').trim(), preco: r[1] === '' ? '' : Number(r[1]) || 0,
      orcamento: r[2] === true || String(r[2]).toUpperCase() === 'TRUE', onde: String(r[3] || ''), link: String(r[4] || ''),
      comprado: r[5] === true || String(r[5]).toUpperCase() === 'TRUE', obs: String(r[6] || ''),
    }))
    .filter(x => x.item);
}

/** Cria (sem linha) ou altera um item. Confere o nome antigo para não gravar na linha errada se a lista mudou. */
function salvarCompra(o) {
  o = o || {};
  const item = String(o.item || '').trim();
  if (!item) throw new Error('Digite o nome do item.');
  const preco = String(o.preco === undefined ? '' : o.preco).replace(',', '.').trim();
  if (preco !== '' && isNaN(Number(preco))) throw new Error('Preço: digite só o número, ex.: 49,90');
  const linhaVals = [item, preco === '' ? '' : Number(preco), !!o.orcamento, String(o.onde || '').trim(), String(o.link || '').trim(), !!o.comprado, String(o.obs || '').trim()];
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = abaCompras_();
    let linha = Number(o.linha) || 0;
    if (linha >= 2) {
      const atual = String(sh.getRange(linha, 1).getValue()).trim();
      if (atual !== String(o.itemOriginal || item).trim()) {
        const lista = getCompras().find(x => x.item === String(o.itemOriginal || item).trim());
        linha = lista ? lista.linha : 0;
      }
    }
    if (linha < 2) linha = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(linha, 1, 1, CAB_COMPRAS.length).setValues([linhaVals]);
    sh.getRange(linha, 3).insertCheckboxes();
    sh.getRange(linha, 6).insertCheckboxes();
  } finally { lock.releaseLock(); }
  return RESP_LEVE_ ? null : getCompras();
}

function excluirCompra(linha, item) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sh = abaCompras_();
    const x = getCompras().find(c => c.linha === Number(linha) && c.item === String(item).trim()) || getCompras().find(c => c.item === String(item).trim());
    if (x) sh.deleteRow(x.linha);
  } finally { lock.releaseLock(); }
  return getCompras();
}

/* ============================== AGENDA ============================== */

function getAgenda(tipo, dia, token) {
  const c = ctx_();
  dia = dia || c.hoje;
  const clima = previsao_(c.cfg);
  const res = { tipo, dia, hoje: c.hoje, adm: ehAdm_(token) };

  if (tipo === 'dia') {
    res.folga = ehFolga_(dia, c.cfg.folgaRef);
    res.clima = clima[dia] || null;
    res.itens = c.tarefas.filter(t => visivel_(c, t) && esperado_(c, t, dia) > 0).map(t => ({
      id: t.id, nome: t.nome, horarios: horariosDia_(c, t, dia), esperado: esperado_(c, t, dia),
      feitos: reg_(c, t.id, dia).feito.length, tempo: tempo_(c, t).valor, prioridade: t.prioridade,
      flex: flex_(t), faxina: t.folha === 'Faxina', maeNome: t.mae ? c.byId[t.mae].nome : '',
    }));
  } else if (tipo === 'semana') {
    const ini = inicioSemana_(dia);
    res.dias = [0, 1, 2, 3, 4, 5, 6].map(i => {
      const d = addDias_(ini, i);
      return { d, folga: ehFolga_(d, c.cfg.folgaRef), clima: clima[d] || null };
    });
    res.linhas = [];
    c.tarefas.forEach(t => {
      if (!visivel_(c, t)) return;
      const cel = res.dias.map(x => {
        const e = esperado_(c, t, x.d);
        const r = reg_(c, t.id, x.d);
        return { e, f: r.feito.length, n: r.nao.length, h: e ? (horariosDia_(c, t, x.d)[0] || '') : '' };
      });
      if (!cel.some(x => x.e || x.f)) return;
      res.linhas.push({ id: t.id, nome: t.nome, sub: !!t.mae, cel,
        ok: cel.reduce((s, x) => s + x.f, 0), meta: cel.reduce((s, x) => s + x.e, 0) });
    });
    res.semana = { ini, fim: addDias_(ini, 6), numero: numeroSemanaNoMes_(ini) };
  } else {
    const ini = dia.slice(0, 8) + '01';
    const fim = fimMes_(dia);
    res.mes = dia.slice(0, 7);
    res.dias = [];
    const clm = c.tarefas.filter(t => t.clima);
    for (let d = ini; d <= fim; d = addDias_(d, 1)) {
      let e = 0, cu = 0, fax = 0;
      c.tarefas.forEach(t => {
        if (!visivel_(c, t)) return;
        const x = efetivo_(c, t, d, reg_(c, t.id, d));
        if (!x) return;
        e += x;
        cu += Math.min(x, reg_(c, t.id, d).feito.length);
        if (t.folha === 'Faxina') fax++;
      });
      res.dias.push({ d, folga: ehFolga_(d, c.cfg.folgaRef), n: e,
        pct: d <= c.hoje && e ? Math.round(100 * cu / e) : null, faxinas: fax,
        lavar: clm.some(t => esperado_(c, t, d) > 0), clima: clima[d] ? clima[d].icone : '' });
    }
    res.meta = c.cfg.meta;
  }
  return res;
}

/* ============================== DESEMPENHO ============================== */

function getDesempenho(periodo, dia, token) {
  exigirAdm_(token);
  return calcDesempenho_(ctx_(), periodo, dia);
}

/** Versão do funcionário: só números positivos e o que precisa de capricho (sem motivos nem gestão). */
function getDesempenhoFunc(periodo, dia) {
  const r = calcDesempenho_(ctx_(), periodo, dia);
  return {
    periodo: r.periodo, a: r.a, b: r.b, rotulo: r.rotulo, meta: r.meta,
    pct: r.pct, pctAnterior: r.pctAnterior, pontualidade: r.pontualidade, sequencia: r.sequencia,
    feitas: r.feitas, dias: r.dias,
    melhores: r.melhores.slice(0, 3).map(t => ({ nome: t.nome, pct: t.pct })),
    caprichar: r.atencao.slice(0, 3).map(t => ({ nome: t.nome, pct: t.pct })),
  };
}

function calcDesempenho_(c, periodo, dia) {
  dia = dia || c.hoje;
  let a, b, pa, pb, rotulo;
  if (periodo === 'dia') { a = b = dia; pa = pb = addDias_(dia, -1); rotulo = 'ontem'; }
  else if (periodo === 'mes') {
    a = dia.slice(0, 8) + '01'; b = fimMes_(dia);
    pb = addDias_(a, -1); pa = pb.slice(0, 8) + '01'; rotulo = 'mês anterior';
  } else { a = inicioSemana_(dia); b = addDias_(a, 6); pa = addDias_(a, -7); pb = addDias_(a, -1); rotulo = 'semana anterior'; }

  const at = calcPeriodo_(c, a, b);
  const an = calcPeriodo_(c, pa, pb);
  const meta = c.cfg.meta;
  const pct = x => x.esperado ? Math.round(100 * x.cumprido / x.esperado) : null;

  const motivos = {}, adiados = {}, reais = {};
  c.regs.forEach(r => {
    if (r.data < a || r.data > b) return;
    if ((r.tipo === TIPO.NAO || r.tipo === TIPO.ADIADO) && r.motivo) {
      (motivos[r.id] = motivos[r.id] || {})[r.motivo] = ((motivos[r.id] || {})[r.motivo] || 0) + 1;
    }
    if (r.tipo === TIPO.ADIADO) adiados[r.id] = (adiados[r.id] || 0) + 1;
    if (r.tipo === TIPO.FEITO && r.minutos > 0) (reais[r.id] = reais[r.id] || []).push(r.minutos);
  });
  const motivoTop = id => { const m = motivos[id]; if (!m) return ''; return Object.keys(m).sort((x, y) => m[y] - m[x])[0]; };

  const tarefas = Object.keys(at.porTarefa).map(id => {
    const x = at.porTarefa[id];
    return { id, nome: c.byId[id].nome, e: x.e, f: x.f, pct: Math.round(100 * x.f / x.e), motivo: motivoTop(id), adiada: adiados[id] || 0 };
  });
  let somaReal = 0, somaEst = 0;
  Object.keys(reais).forEach(id => {
    const est = tempo_(c, c.byId[id] || {}).valor;
    if (!est) return;
    reais[id].forEach(m => { somaReal += m; somaEst += est; });
  });

  return {
    periodo, a, b, rotulo, meta,
    pct: pct(at), pctAnterior: pct(an),
    pontualidade: at.comHora ? Math.round(100 * at.pontual / at.comHora) : null,
    tempoDif: somaEst ? Math.round(100 * (somaReal - somaEst) / somaEst) : null,
    sequencia: sequencia_(c),
    tags: Object.keys(at.porTag).map(k => ({ tag: k, pct: Math.round(100 * at.porTag[k].f / at.porTag[k].e), e: at.porTag[k].e }))
      .sort((x, y) => x.pct - y.pct),
    atencao: tarefas.filter(t => t.pct < meta).sort((x, y) => x.pct - y.pct).slice(0, 8),
    melhores: tarefas.filter(t => t.pct >= meta).sort((x, y) => y.pct - x.pct || y.e - x.e).slice(0, 5),
    adiadas: tarefas.filter(t => t.adiada).sort((x, y) => y.adiada - x.adiada).slice(0, 5),
    dias: Object.keys(at.dias).map(d => ({ d, pct: at.dias[d].e ? Math.round(100 * at.dias[d].c / at.dias[d].e) : null })),
    sugestoes: sugestoes_(c),
    feitas: at.cumprido,
  };
}

function calcPeriodo_(c, a, b) {
  const fim = b > c.hoje ? c.hoje : b;
  const res = { esperado: 0, cumprido: 0, comHora: 0, pontual: 0, porTarefa: {}, porTag: {}, dias: {} };
  for (let d = a; d <= fim; d = addDias_(d, 1)) {
    let de = 0, dc = 0;
    c.tarefas.forEach(t => {
      if (!visivel_(c, t)) return;
      const r = reg_(c, t.id, d);
      const e = efetivo_(c, t, d, r);
      if (!e) return;
      const hs = horariosDia_(c, t, d);
      const tol = t.tolerancia || c.cfg.tolerancia;
      // Item 4: prazo individual (horário da tarefa) tem prioridade; sem horário, usa o limite do turno
      // (limitePrazoPontuacao_). Feita com atraso em relação ao prazo que vale para ela conta com desconto
      // (FATOR_ATRASO) em vez de cumprimento cheio — a pontuação ruim fica isolada naquela ocorrência.
      let f = 0;
      r.feito.slice(0, e).forEach((x, i) => {
        let fator = 1;
        if (c.cfg.usarLimite && x.dataCarimbo === d) {
          if (hs[i]) {
            res.comHora++;
            if (minutos_(x.hora) <= minutos_(hs[i]) + tol) res.pontual++; else fator = c.cfg.fatorAtraso;
          } else {
            const prazo = limitePrazoPontuacao_(c, t, d);
            if (minutos_(x.hora) > minutos_(prazo) + tol) fator = c.cfg.fatorAtraso;
          }
        }
        f += fator;
      });
      const pt = res.porTarefa[t.id] = res.porTarefa[t.id] || { e: 0, f: 0 };
      pt.e += e; pt.f += f;
      [t.tag1, t.tag2].filter(Boolean).forEach(tag => {
        const pg = res.porTag[tag] = res.porTag[tag] || { e: 0, f: 0 };
        pg.e += e; pg.f += f;
      });
      de += e; dc += f;
    });
    res.dias[d] = { e: de, c: dc };
    res.esperado += de; res.cumprido += dc;
  }
  return res;
}

/** O que conta no cumprimento: dispensadas saem; hoje só conta o que já foi feito ou marcado "não feita";
 *  dias antes de começar a usar o app não contam. */
function efetivo_(c, t, d, r) {
  if (d < c.inicioUso) return 0;
  const e = Math.max(0, esperado_(c, t, d) - r.disp.length);
  return d === c.hoje ? Math.min(e, r.feito.length + r.nao.length) : e;
}

function pctPeriodo_(c, a, b) {
  const x = calcPeriodo_(c, a, b);
  return x.esperado ? Math.round(100 * x.cumprido / x.esperado) : null;
}

function pctTarefa_(c, t, a, b) {
  let e = 0, f = 0;
  const fim = b > c.hoje ? c.hoje : b;
  for (let d = a; d <= fim; d = addDias_(d, 1)) {
    const r = reg_(c, t.id, d);
    const x = efetivo_(c, t, d, r);
    e += x; f += Math.min(x, r.feito.length);
  }
  return e ? Math.round(100 * f / e) : null;
}

function statusSemana_(c, t, dia) {
  const ini = inicioSemana_(dia);
  const fim = addDias_(ini, 6);
  let e = 0, f = 0;
  for (let d = ini; d <= fim; d = addDias_(d, 1)) {
    e += esperado_(c, t, d);
    f += reg_(c, t.id, d).feito.length;
  }
  const pct = pctTarefa_(c, t, ini, dia < c.hoje ? dia : c.hoje);
  return { ok: f, meta: e, pct, status: pct === null ? '' : pct >= c.cfg.meta ? '🐟' : '✝️' };
}

/** Dias seguidos (até ontem, ou hoje se já bateu a meta) com cumprimento ≥ meta. */
function sequencia_(c) {
  let n = 0;
  const hojePct = pctPeriodo_(c, c.hoje, c.hoje);
  let d = hojePct !== null && hojePct >= c.cfg.meta ? c.hoje : addDias_(c.hoje, -1);
  for (let i = 0; i < 60; i++, d = addDias_(d, -1)) {
    const p = pctPeriodo_(c, d, d);
    if (p === null) continue;
    if (p < c.cfg.meta) break;
    n++;
  }
  return n;
}

/** Sugestões do sistema: descer para o bastidor, subir para o palco, ajustar tempo. */
function sugestoes_(c) {
  const meta = c.cfg.meta;
  const h = c.hoje;
  const s1 = [addDias_(h, -13), addDias_(h, -7)], s2 = [addDias_(h, -6), h];
  const confs = (id, a) => {
    let ok = 0, x = 0, av = [];
    c.regs.forEach(r => {
      if (r.id !== id || r.data < a) return;
      if (r.tipo === TIPO.OK) ok++;
      if (r.tipo === TIPO.X) x++;
      if (r.tipo === TIPO.AVISO) av.push(r.motivo);
    });
    return { ok, x, av };
  };
  const out = [];
  c.tarefas.forEach(t => {
    if (!t.ativa || !t.mae) return;
    const cf = confs(t.id, addDias_(h, -13));
    if (t.posicao === 'Palco') {
      const p1 = pctTarefa_(c, t, s1[0], s1[1]), p2 = pctTarefa_(c, t, s2[0], s2[1]);
      const xr = cf.ok + cf.x ? cf.x / (cf.ok + cf.x) : 0;
      if (p1 !== null && p2 !== null && p1 >= meta && p2 >= meta && xr <= 0.2) {
        out.push({ tipo: 'descer', id: t.id, nome: t.nome, texto: '🐟 ' + p1 + '% e ' + p2 + '% nas últimas 2 semanas' });
      }
    } else {
      const total = cf.ok + cf.x;
      if ((total >= 2 && cf.x / total > 0.2) || cf.av.length >= 2) {
        const partes = [];
        if (total) partes.push('✕ na conferência em ' + cf.x + ' de ' + total);
        if (cf.av.length) partes.push(cf.av.length + ' aviso(s) do funcionário');
        out.push({ tipo: 'subir', id: t.id, nome: t.nome, texto: partes.join(' · ') });
      }
    }
  });
  const trinta = addDias_(h, -30);
  c.tarefas.forEach(t => {
    if (!t.ativa) return;
    const est = tempo_(c, t).valor;
    const reais = c.regs.filter(r => r.id === t.id && r.tipo === TIPO.FEITO && r.minutos > 0 && r.data >= trinta).map(r => r.minutos);
    if (!est || reais.length < 3) return;
    const media = Math.round(reais.reduce((a, b) => a + b, 0) / reais.length);
    if (Math.abs(media - est) / est > 0.25) {
      out.push({ tipo: 'tempo', id: t.id, nome: t.nome, texto: 'estimado ' + est + ' min, média real ' + media + ' min' });
    }
  });
  return out;
}

/* ============================== REGRAS DE AGENDAMENTO ============================== */

/** Subtarefa no bastidor não aparece como tarefa própria. */
function visivel_(c, t) {
  if (!t || !t.ativa) return false;
  if (!t.mae) return true;
  const mae = c.byId[t.mae];
  return t.posicao === 'Palco' && !!mae && mae.ativa;
}

/** Frequência "X" = sob demanda: sem previsão, o app NUNCA encaixa sozinho; só entra no dia que a pessoa escolher. */
function surDemanda_(t) {
  return !!t && String(t.freq || '').toUpperCase() === 'X';
}

/** Tarefa encaixada pelo app (sem dia fixo). */
function flex_(t) {
  if (t.mae && !t.freq) return false;
  if (t.freq === 'S' && t.dias) return false; // dia fixo da semana (inclusive faxina, ex.: Lavar cozinha no domingo)
  return t.folha === 'Faxina' || t.freq === 'M' || t.clima || t.freq === 'S';
}

function agendadaBase_(t, dia, ref) {
  if (soFolga_(t) && !ehFolga_(dia, ref)) return false;
  if (soTrabalho_(t) && ehFolga_(dia, ref)) return false;
  switch (t.freq) {
    case 'F': return ehFolga_(dia, ref);
    case 'T': return !ehFolga_(dia, ref);
    case 'S': return diasDaSemana_(t.dias).indexOf(diaSemana_(dia)) >= 0;
    case 'D': return true;
    case 'FS': return diaSemana_(dia) === 6; // fim de semana: entra no sábado; o que sobrar passa pro domingo (ver fecharDiasAnteriores_)
    default: return false;
  }
}

/** Quantas vezes a tarefa deve ser feita no dia (padrão + ajustes do ADM/app/funcionário). */
function esperado_(c, t, dia) {
  const k = t.id + '|' + dia;
  if (k in c.memo) return c.memo[k];
  c.memo[k] = 0;
  if (c.cfg.inicioRotina && dia < c.cfg.inicioRotina) return 0; // antes do início da rotina atual
  let e = 0;
  if (visivel_(c, t)) {
    if (t.mae && !t.freq) {
      e = esperado_(c, c.byId[t.mae], dia) > 0 ? Math.max(1, horariosDia_(c, t, dia).length) : 0;
      const cond = condEscolha_(t); // subtarefa "se escolher: X": só entra no dia em que X foi escolhido na mãe
      if (e && cond && !escolhaDoDia_(c, t.mae, dia).some(o => o.toLowerCase() === cond.toLowerCase())) e = 0;
    } else if (!flex_(t) && agendadaBase_(t, dia, c.cfg.folgaRef)) {
      e = Math.max(horariosDia_(c, t, dia).length, t.vezes);
    }
    if (t.reforcoDe && e > 0) {
      const p = c.byId[t.reforcoDe];
      const ontem = addDias_(dia, -1);
      const r = p ? reg_(c, p.id, ontem) : null;
      if (!p || esperado_(c, p, ontem) <= r.feito.length + r.disp.length) e = 0;
    }
    const aj = c.ajIdx[k];
    if (aj) e = Math.max(0, e + aj.mais - aj.menos);
  }
  return (c.memo[k] = e);
}

/**
 * Padronizado: nunca dois horários no mesmo dia. Manda o horário GERAL (sem prefixo). Só quando existe
 * um horário específico pra aquele tipo de dia (F = folga, T = trabalho) é que ele assume o lugar do
 * geral nesse dia — não se soma a ele. Sem específico pra esse tipo de dia, vale o geral normalmente.
 */
function horariosDia_(c, t, dia) {
  const aj = c.ajIdx[t.id + '|' + dia];
  if (aj && aj.horario !== null) return splitLista_(aj.horario);
  const tag = ehFolga_(dia, c.cfg.folgaRef) ? 'F' : 'T';
  const especifico = t.horarios.filter(h => h.slice(0, 2) === tag + ' ').map(h => h.slice(2));
  if (especifico.length) return especifico;
  return t.horarios.filter(h => !/^[FT] /.test(h));
}

function periodo_(t, dia) {
  if (surDemanda_(t)) return [dia, addDias_(dia, 365)]; // sob demanda: qualquer dia dos próximos 12 meses
  if (t.freq === 'M') return [dia.slice(0, 8) + '01', fimMes_(dia)];
  const ini = inicioSemana_(dia);
  return [ini, addDias_(ini, 6)];
}

/**
 * Encaixa tarefas flexíveis (Faxina, mensais, semanais sem dia fixo, lavar roupa pelo clima)
 * nos dias mais leves do período. Retorna true se gravou algo.
 */
function planejar_(c) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return false;
  try {
    const hoje = c.hoje;
    const inicio = Number(c.agora.slice(0, 2)) < 16 ? hoje : addDias_(hoje, 1);
    const travaClima = addDias_(hoje, 1); // na véspera o dia do clima fica travado
    const clima = previsao_(c.cfg);
    const carga = {};
    const cargaDe = d => {
      if (carga[d] === undefined) carga[d] = c.tarefas.reduce((s, t) => s + esperado_(c, t, d) * (tempo_(c, t).valor || c.cfg.tempoPadrao), 0);
      return carga[d];
    };
    const faxinasNoDia = d => c.tarefas.filter(t => t.folha === 'Faxina' && esperado_(c, t, d) > 0).length;
    const pontos = d => clima[d] ? clima[d].tmax - 0.25 * clima[d].chuva : -999;
    const novos = [], apagar = [];

    // Tarefas que NÃO são mais flex (ex.: era semanal livre e o ADM colocou dia fixo nela): qualquer
    // ajuste "MAIS" de origem "app" que ficou de quando ela AINDA era flex fica órfão pra sempre, porque
    // o laço de baixo só visita quem é flex AGORA — nunca mais ia limpar isso. Resultado: a tarefa continua
    // "esperada" num dia que não é mais o dia certo dela, e o total da semana/mês fica inflado (ex.:
    // "Igreja" virou terça/sexta fixo, mas um ajuste de quando ainda era livre continua contando sábado).
    // Preserva o ajuste se o dia já foi marcado feito ou dispensado (aí é histórico real, não sobra).
    c.tarefas.filter(t => visivel_(c, t) && !flex_(t)).forEach(t => {
      c.ajustes.filter(a => a.id === t.id && a.tipo === 'MAIS' && a.origem === 'app' &&
        apagar.indexOf(a.linha) < 0 && !reg_(c, t.id, a.data).feito.length && !reg_(c, t.id, a.data).disp.length)
        .forEach(a => {
          apagar.push(a.linha);
          addAj_(c, t.id, a.data, 'MAIS', -1);
        });
    });

    c.tarefas.filter(t => visivel_(c, t) && flex_(t)).forEach(t => {
      const [pIni, pFim] = periodo_(t, hoje);

      // Tarefa só-de-folga encaixada pelo app em dia de trabalho: tira (ainda não feita) para reencaixar numa folga
      if (soFolga_(t) && !surDemanda_(t)) {
        c.ajustes.filter(a => a.id === t.id && a.tipo === 'MAIS' && a.origem === 'app' && a.data >= hoje && !ehFolga_(a.data, c.cfg.folgaRef) &&
          apagar.indexOf(a.linha) < 0 && !reg_(c, t.id, a.data).feito.length).forEach(a => {
          apagar.push(a.linha);
          addAj_(c, t.id, a.data, 'MAIS', -1);
        });
      }

      // Órfãs: ajuste "MAIS" já passado (antes de HOJE, não só antes do período) que nunca foi cumprido nem
      // dispensado. Sem isso, a tarefa fica "presa" numa data passada pra sempre (ex.: lavar roupa dia 29 com
      // hoje já dia 02) — E, pior, enquanto essa ocorrência velha ainda está "pendurada" sem contar nem pra
      // "feitos" nem pra "aberto" (porque é antes de hoje), o `falta` abaixo pensa que ainda falta encaixar
      // e agenda OUTRA ocorrência da mesma tarefa na mesma semana/mês — daí a tarefa aparecer contada 2x no
      // período mesmo sem ninguém ter tocado em "adiar". Por isso o corte agora é "antes de hoje" (que inclui
      // tanto período anterior quanto um dia já passado dentro do período atual), não só "antes do período".
      c.ajustes.filter(a => a.id === t.id && a.tipo === 'MAIS' && a.origem === 'app' && a.data < hoje &&
        apagar.indexOf(a.linha) < 0 && !reg_(c, t.id, a.data).feito.length && !reg_(c, t.id, a.data).disp.length)
        .forEach(a => {
          apagar.push(a.linha);
          addAj_(c, t.id, a.data, 'MAIS', -1);
        });

      // Sob demanda: o app nunca encaixa sozinho. Remove encaixes automáticos antigos (origem "app") ainda não
      // feitos; as escolhas manuais (ADM/Funcionário) ficam. Depois disso, não agenda nada.
      // Faxina (sem dia fixo) também: desde 2026-12-06 quem escolhe as faxinas do dia é o ADM (🔄), não o app.
      if (surDemanda_(t) || t.folha === 'Faxina') {
        c.ajustes.filter(a => a.id === t.id && a.tipo === 'MAIS' && a.origem === 'app' && a.data >= hoje &&
          apagar.indexOf(a.linha) < 0 && !reg_(c, t.id, a.data).feito.length && !reg_(c, t.id, a.data).disp.length)
          .forEach(a => { apagar.push(a.linha); addAj_(c, t.id, a.data, 'MAIS', -1); });
        return;
      }

      // Clima: reavalia o dia escolhido pelo app enquanto não estiver travado
      if (t.clima) {
        c.ajustes.filter(a => a.id === t.id && a.tipo === 'MAIS' && a.origem === 'app' && a.data > travaClima && a.data <= pFim)
          .forEach(a => {
            let melhor = a.data;
            for (let d = addDias_(travaClima, 1); d <= pFim; d = addDias_(d, 1)) {
              if (ehFolga_(d, c.cfg.folgaRef) && pontos(d) > pontos(melhor) + 1) melhor = d;
            }
            if (melhor !== a.data) {
              apagar.push(a.linha);
              addAj_(c, t.id, a.data, 'MAIS', -1);
              novos.push([new Date(), melhor, t.id, t.nome, 'MAIS', '1', 'app']);
              addAj_(c, t.id, melhor, 'MAIS', 1);
            }
          });
      }

      let feitos = 0, aberto = 0;
      for (let d = pIni; d <= pFim; d = addDias_(d, 1)) {
        const r = reg_(c, t.id, d);
        feitos += r.feito.length;
        if (d < hoje) continue;
        const e = Math.max(0, esperado_(c, t, d) - r.disp.length);
        aberto += d === hoje ? Math.max(0, e - r.feito.length) : e;
      }
      let falta = t.vezes - feitos - aberto;

      while (falta > 0) {
        const cands = [];
        for (let d = inicio > pIni ? inicio : pIni; d <= pFim; d = addDias_(d, 1)) {
          const aj = c.ajIdx[t.id + '|' + d];
          if (esperado_(c, t, d) > 0 || (aj && aj.menos > 0)) continue;
          if (t.folha === 'Faxina' && faxinasNoDia(d) >= c.cfg.faxinasDia) continue;
          if (soFolga_(t) && !ehFolga_(d, c.cfg.folgaRef)) continue;
          cands.push(d);
        }
        if (!cands.length) break;
        let escolhido;
        if (t.clima) {
          const folgas = cands.filter(d => ehFolga_(d, c.cfg.folgaRef));
          const lista = folgas.length ? folgas : cands;
          escolhido = lista.reduce((x, y) => pontos(y) > pontos(x) ? y : x);
        } else {
          escolhido = cands.reduce((x, y) => cargaDe(y) + ruido_(t.id + y) < cargaDe(x) + ruido_(t.id + x) ? y : x);
        }
        novos.push([new Date(), escolhido, t.id, t.nome, 'MAIS', '1', 'app']);
        addAj_(c, t.id, escolhido, 'MAIS', 1);
        carga[escolhido] = cargaDe(escolhido) + (tempo_(c, t).valor || c.cfg.tempoPadrao);
        falta--;
      }
    });

    if (!novos.length && !apagar.length) return false;
    const sh = aba_(ABA.AJUSTES);
    apagar.sort((a, b) => b - a).forEach(l => sh.deleteRow(l));
    if (novos.length) sh.getRange(sh.getLastRow() + 1, 1, novos.length, novos[0].length).setValues(novos);
    return true;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Regra nova: ao virar o dia, tudo que ficou sem NENHUMA marcação (nem feita, nem não feita, nem
 * dispensada) no dia anterior vira "não feita" sozinho (registro explícito, com quem='AUTO'). Essa
 * regra vale pro dia inteiro — não depende de horário nenhum — por isso tem mais autoridade que
 * qualquer horário individual: mesmo que o horário da tarefa ainda não tivesse "vencido", se o dia
 * virou sem marcação, fecha como não feita. Pode ser desligada em Configurações. Roda de forma
 * preguiçosa (ao abrir o app), fechando todos os dias entre o último fechado e ontem; na primeira vez
 * que é ligada, não reabre o histórico — começa a valer só a partir de hoje em diante.
 */
function fecharDiasAnteriores_(c) {
  if (!c.cfg.fecharDiaAuto) return false;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return false;
  try {
    const sh = aba_(ABA.CONFIG);
    const vals = sh.getDataRange().getValues();
    let linha = -1, ultimo = '';
    vals.forEach((r, i) => { if (String(r[0]).trim() === CHAVE_ULTIMO_FECHADO) { linha = i + 1; ultimo = String(r[1]); } });
    const ontem = addDias_(c.hoje, -1);
    const desde = ultimo && /^\d{4}-\d{2}-\d{2}$/.test(ultimo) ? addDias_(ultimo, 1) : c.hoje;
    const gravarMarca = v => { if (linha > 0) sh.getRange(linha, 2).setValue(v); else sh.appendRow([CHAVE_ULTIMO_FECHADO, v, 'Controle interno — não editar. Usado pela regra "fechar o dia automaticamente".']); };
    if (desde >= c.hoje) { gravarMarca(ontem); return false; }
    let mudou = false;
    const maesTocadas = {};
    for (let d = desde; d < c.hoje; d = addDias_(d, 1)) {
      c.tarefas.forEach(t => {
        if (!visivel_(c, t) || !esperado_(c, t, d)) return;
        const r = reg_(c, t.id, d);
        if (r.feito.length + r.nao.length + r.disp.length > 0) return;
        // Tarefa obrigatória de fim de semana: o que não foi feito no sábado passa sozinho para o domingo
        // (sem contar falta no sábado). Se também não for feita no domingo, aí sim vira "não feita".
        if (c.cfg.sobraSabado && String(t.freq).toUpperCase() === 'FS' && !t.mae && diaSemana_(d) === 6) {
          const dom = addDias_(d, 1);
          ajustar_(t.id, d, 'MENOS', 1, 'AUTO');
          ajustar_(t.id, dom, 'MAIS', 1, 'AUTO');
          addAj_(c, t.id, d, 'MENOS', 1);
          addAj_(c, t.id, dom, 'MAIS', 1);
          registrar_(t.id, d, TIPO.ADIADO, { ate: dom, quem: 'AUTO', t });
          mudou = true;
          return;
        }
        registrar_(t.id, d, TIPO.NAO, { quem: 'AUTO', t });
        if (t.mae) (maesTocadas[t.mae] = maesTocadas[t.mae] || new Set()).add(d);
        mudou = true;
      });
    }
    gravarMarca(ontem);
    Object.keys(maesTocadas).forEach(maeId => maesTocadas[maeId].forEach(d => resincronizarMae_(maeId, d)));
    return mudou;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Sobra do sábado → domingo (regra "Sobra do sábado vai pro domingo", independente de "Fechar dia
 * automaticamente"). No domingo, ao abrir o app, toda tarefa semanal de sábado (frequência FS, ou S só
 * com "Sáb") que não terminou ontem passa para hoje DO JEITO QUE ESTÁ: a mãe muda de dia e as filhas que
 * já tinham sido marcadas no sábado (e a escolha do dia) vêm junto, marcadas. Tarefas diárias não mudam.
 * Roda uma vez por fim de semana (marca na Config).
 */
function passarSobraSabado_(c) {
  if (!c.cfg.sobraSabado || diaSemana_(c.hoje) !== 0) return false;
  const sab = addDias_(c.hoje, -1), dom = c.hoje;
  if (c.cfg.inicioRotina && sab < c.cfg.inicioRotina) return false;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return false;
  try {
    const shc = aba_(ABA.CONFIG);
    const vals = shc.getDataRange().getValues();
    let linha = -1, ultimo = '';
    vals.forEach((r, i) => { if (String(r[0]).trim() === CHAVE_SOBRA_SAB) { linha = i + 1; ultimo = valorCfg_(r[1]); } });
    if (String(ultimo) === sab) return false;
    const marcar = () => { if (linha > 0) shc.getRange(linha, 2).setValue("'" + sab); else shc.appendRow([CHAVE_SOBRA_SAB, "'" + sab, 'Controle interno — não editar. Usado pela regra "Sobra do sábado vai pro domingo".']); };
    const semanalSab = t => { const f = String(t.freq).toUpperCase(); const ds = diasDaSemana_(t.dias); return f === 'FS' || (f === 'S' && ds.length === 1 && ds[0] === 6); };
    const passar = c.tarefas.filter(t => {
      if (t.mae || !visivel_(c, t) || !semanalSab(t)) return false;
      const e = esperado_(c, t, sab);
      if (!e) return false;
      const r = reg_(c, t.id, sab);
      return r.feito.length + r.nao.length + r.disp.length < e;
    });
    if (!passar.length) { marcar(); return false; }
    // Família inteira: a mãe + as filhas que acompanham a mãe (sem frequência própria).
    const ids = [];
    passar.forEach(t => { ids.push(t.id); c.tarefas.forEach(f => { if (f.mae === t.id && !f.freq) ids.push(f.id); }); });
    // Marcações de sábado da família (filhas feitas, escolha do dia...) passam para domingo.
    const sh = aba_(ABA.REGISTROS);
    const n = sh.getLastRow();
    if (n >= 2) {
      const v = sh.getRange(2, 1, n - 1, 9).getValues();
      v.forEach((r, i) => {
        if (ids.indexOf(String(r[2])) >= 0 && dataStr_(r[1]) === sab && String(r[4]) !== TIPO.ADIADO) sh.getRange(i + 2, 2).setValue(dom);
      });
    }
    passar.forEach(t => {
      ajustar_(t.id, sab, 'MENOS', 1, 'AUTO');
      ajustar_(t.id, dom, 'MAIS', 1, 'AUTO');
      registrar_(t.id, sab, TIPO.ADIADO, { ate: dom, quem: 'AUTO', t });
    });
    marcar();
    return true;
  } finally {
    lock.releaseLock();
  }
}

function addAj_(c, id, dia, tipo, n) {
  const k = id + '|' + dia;
  const a = c.ajIdx[k] = c.ajIdx[k] || { mais: 0, menos: 0, horario: null };
  if (tipo === 'MAIS') a.mais += n; else a.menos += n;
  c.memo = {};
}

/** Ruído pequeno e estável para espalhar tarefas entre dias com carga parecida. */
function ruido_(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
  return h / 100;
}

/**
 * Aviso do dia de lavar roupa (ou outra tarefa com "Dia pelo clima"). Quando a lavagem dessa semana já
 * foi feita (ou ainda nem foi escolhida), também manda uma PRÉVIA de qual vai ser a próxima — é só uma
 * estimativa pra deixar a pessoa avisada (mesma lógica do planejar_: prioriza folga com melhor clima),
 * o app só confirma de verdade quando chegar a vez de planejar aquela semana de fato.
 */
function infoClimaTarefa_(c, dia, clima) {
  const t = c.tarefas.find(x => x.ativa && x.clima);
  if (!t) return null;
  const ini = inicioSemana_(dia);
  for (let d = ini; d <= addDias_(ini, 6); d = addDias_(d, 1)) {
    if (esperado_(c, t, d) > 0) {
      const feito = reg_(c, t.id, d).feito.length > 0;
      const info = { id: t.id, nome: t.nome, dia: d, clima: clima[d] || null, travado: d <= addDias_(c.hoje, 1), feito };
      if (feito) info.proxima = preverProximaLavagem_(c, addDias_(ini, 7), clima);
      return info;
    }
  }
  return { id: t.id, nome: t.nome, dia: '', clima: null, proxima: preverProximaLavagem_(c, ini, clima) };
}

/** Prévia (não grava nada) de qual dia o app provavelmente vai escolher na próxima semana livre pra lavar
 * roupa, pra avisar a pessoa com antecedência — sem travar nada, o planejar_ ainda decide de verdade. */
function preverProximaLavagem_(c, inicioSemanaBusca, clima) {
  const pontos = d => clima[d] ? clima[d].tmax - 0.25 * clima[d].chuva : -999;
  const fim = addDias_(inicioSemanaBusca, 6);
  const folgas = [];
  for (let d = inicioSemanaBusca; d <= fim; d = addDias_(d, 1)) {
    if (ehFolga_(d, c.cfg.folgaRef)) folgas.push(d);
  }
  const cands = folgas.length ? folgas : [inicioSemanaBusca];
  return cands.reduce((x, y) => pontos(y) > pontos(x) ? y : x);
}

/* ============================== PREVISÃO DO TEMPO (Open-Meteo, grátis) ============================== */

function previsao_(cfg) {
  const cache = CacheService.getScriptCache();
  const salvo = cache.get('clima');
  if (salvo) return JSON.parse(salvo);
  const out = {};
  try {
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + cfg.lat + '&longitude=' + cfg.lon +
      '&daily=temperature_2m_max,precipitation_probability_max,weather_code&timezone=America%2FSao_Paulo&forecast_days=16';
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) {
      const d = JSON.parse(r.getContentText()).daily;
      d.time.forEach((dia, i) => {
        out[dia] = { tmax: Math.round(d.temperature_2m_max[i]), chuva: d.precipitation_probability_max[i] || 0,
          icone: iconeTempo_(d.weather_code[i]) };
      });
    }
  } catch (e) { /* sem previsão: o app escolhe a primeira folga */ }
  cache.put('clima', JSON.stringify(out), 3 * 3600);
  return out;
}

function iconeTempo_(w) {
  if (w <= 1) return '☀️';
  if (w === 2) return '⛅';
  if (w === 3) return '☁️';
  if (w === 45 || w === 48) return '🌫️';
  if (w >= 95) return '⛈️';
  if (w >= 80) return '🌦️';
  return '🌧️';
}

/* ============================== DETALHES DAS TAREFAS ============================== */

/** Tempo estimado: o da tarefa ou a soma das subtarefas do bastidor. */
function tempo_(c, t) {
  if (t.tempo) return { valor: t.tempo, auto: false };
  const subs = (c.subs[t.id] || []).filter(s => s.posicao !== 'Palco');
  const soma = subs.reduce((s, x) => s + (x.tempo || 0), 0);
  return soma ? { valor: soma, auto: true } : { valor: 0, auto: false };
}

/** Materiais da tarefa + de todas as subtarefas, sem repetir. */
function materiais_(c, t) {
  const vistos = {}, out = [];
  [t].concat(c.subs[t.id] || []).forEach(x => splitLista_(x.materiais).forEach(m => {
    const k = m.toLowerCase();
    if (!vistos[k]) { vistos[k] = 1; out.push(m); }
  }));
  return out;
}

/** Menu suspenso com memória: 1 dia / 1 semana / 1 mês / Ciclo. */
function opcoesInfo_(c, t, dia) {
  if (condEscolha_(t)) return null;
  const mem = String(t.memoria || 'Ciclo').toLowerCase();
  if (mem.indexOf('escolher') === 0) return opcoesEscolhaDia_(c, t, dia);
  const lista = splitLista_(t.opcoes);
  if (!lista.length) return null;
  const regs = c.regs.filter(r => r.id === t.id && r.tipo === TIPO.FEITO && r.opcao && r.data <= dia)
    .sort((a, b) => a.carimbo - b.carimbo);
  let feitas = {};
  if (mem.indexOf('ciclo') === 0) {
    regs.forEach(r => {
      if (lista.indexOf(r.opcao) < 0) return;
      feitas[r.opcao] = r.data;
      if (r.data < dia && lista.every(o => feitas[o])) feitas = {};
    });
  } else {
    const ini = mem.indexOf('dia') >= 0 ? dia : mem.indexOf('semana') >= 0 ? inicioSemana_(dia) : dia.slice(0, 8) + '01';
    regs.filter(r => r.data >= ini).forEach(r => { feitas[r.opcao] = r.data; });
  }
  const hojeFeito = regs.filter(r => r.data === dia).map(r => r.opcao).pop() || '';
  const pendente = lista.find(o => !feitas[o]) || lista[0];
  return { lista: lista.map(o => ({ nome: o, feitaEm: feitas[o] || '' })), sugestao: hojeFeito || pendente, hoje: hojeFeito };
}

/**
 * Memória "Escolher no dia" (ex.: Picar legumes): a lista é a das Opções mais tudo que já foi usado antes
 * (registros FEITO/ESCOLHA dessa tarefa). A escolha do dia fica gravada como ESCOLHA na aba Registros,
 * então aparece igual no celular e no tablet. Sem escolha no dia, nada vem marcado.
 */
function opcoesEscolhaDia_(c, t, dia) {
  const lista = splitLista_(t.opcoes);
  const vistos = {};
  lista.forEach(o => { vistos[o.toLowerCase()] = 1; });
  const regs = c.regs.filter(r => r.id === t.id && (r.tipo === TIPO.FEITO || r.tipo === TIPO.ESCOLHA) && r.opcao)
    .sort((a, b) => a.carimbo - b.carimbo);
  regs.forEach(r => partesOpcao_(r.opcao).forEach(o => { const k = o.toLowerCase(); if (!vistos[k]) { vistos[k] = 1; lista.push(o); } }));
  const doDia = regs.filter(r => r.data === dia);
  const escolhida = (doDia.filter(r => r.tipo === TIPO.ESCOLHA).pop() || doDia.pop() || {}).opcao || escolhaPadrao_(c, t.id, dia);
  return { modo: 'escolha', lista: lista.map(o => ({ nome: o, feitaEm: '' })), sugestao: escolhida, escolhida, hoje: escolhida };
}

/** Subtarefa ligada a uma escolha da mãe: coluna Opções = "se escolher: Lessy". Devolve "Lessy" ou ''. */
function condEscolha_(t) { const m = /^\s*se escolher\s*:\s*(.+)$/i.exec(String((t && t.opcoes) || '')); return m ? m[1].trim() : ''; }
/** O que foi escolhido na tarefa no dia (lista de partes; vazia se ainda não escolheu). */
function escolhaDoDia_(c, id, dia) {
  const k = 'esc|' + id + '|' + dia;
  if (k in c.memo) return c.memo[k];
  const doDia = c.regs.filter(r => r.id === id && r.data === dia && r.tipo === TIPO.ESCOLHA && r.opcao);
  return (c.memo[k] = doDia.length ? partesOpcao_(doDia[doDia.length - 1].opcao) : partesOpcao_(escolhaPadrao_(c, id, dia)));
}
/** Escolha que já vem marcada no dia de trabalho (Config "Escolha padrão em dia de trabalho"), ex.: Higienizar banheiro = Pessoal. */
function escolhaPadrao_(c, id, dia) {
  const pad = c.cfg.escolhaPadraoTrab || {};
  return pad[id] && !ehFolga_(dia, c.cfg.folgaRef) ? pad[id].replace(/\s*,\s*/g, ' + ') : '';
}

/**
 * Banheiro por banheiro (ou qualquer escolha do dia da mãe): a filha comum de uma mãe com "Escolher no dia"
 * mostra uma bolinha para cada opção escolhida hoje (ex.: Lessy, Pais). Cada toque grava PARTE (Opção = o
 * banheiro). Com todas marcadas, a filha fica feita sozinha; e a caixinha "se escolher: X" do topo fica
 * feita quando todas as filhas tiverem X marcado.
 */
function partesDia_(c, t, dia) {
  if (!t.mae || condEscolha_(t)) return [];
  const mae = c.byId[t.mae];
  if (!mae || !/escolher no dia/i.test(String(mae.memoria || ''))) return [];
  return escolhaDoDia_(c, mae.id, dia);
}
function partesFeitas_(c, id, dia) {
  const vistos = {};
  c.regs.filter(r => r.id === id && r.data === dia && r.tipo === TIPO.PARTE && r.opcao).forEach(r => { vistos[r.opcao] = 1; });
  return Object.keys(vistos);
}
function marcarParte(id, dia, opcao, marcado, token) {
  return mudar_(() => {
    let c = ctx_();
    const t = c.byId[id];
    if (!t) throw new Error('Tarefa não encontrada: ' + id);
    const todas = partesDia_(c, t, dia);
    const alvo = opcao === '*' ? todas : [String(opcao)];
    const ja = partesFeitas_(c, id, dia);
    alvo.forEach(o => {
      if (marcado && ja.indexOf(o) < 0) registrar_(id, dia, TIPO.PARTE, { opcao: o, quem: ehAdm_(token) ? 'ADM' : 'Funcionário', t });
      if (!marcado) apagarTodos_(ABA.REGISTROS, r => String(r[2]) === id && dataStr_(r[1]) === dia && r[4] === TIPO.PARTE && String(r[5]) === o);
    });
    c = ctx_();
    const feitaPor = (x, quem) => reg_(c, x.id, dia).feito.some(f => f.quem === quem);
    const acertar = (x, completa) => {
      const r = reg_(c, x.id, dia);
      if (completa && !r.feito.length && !r.nao.length && !r.disp.length) registrar_(x.id, dia, TIPO.FEITO, { quem: 'PARTES', t: x });
      else if (!completa && feitaPor(x, 'PARTES')) apagarTodos_(ABA.REGISTROS, q => String(q[2]) === x.id && dataStr_(q[1]) === dia && q[4] === TIPO.FEITO && String(q[9]) === 'PARTES');
    };
    const tem = (x, o) => partesFeitas_(c, x.id, dia).indexOf(o) >= 0;
    acertar(t, todas.length > 0 && todas.every(o => tem(t, o)));
    // Caixinhas do topo (filha "se escolher: X"): feita quando todas as filhas com bolinhas têm X.
    const irmas = (c.subs[t.mae] || []).filter(x => esperado_(c, x, dia) > 0);
    const comuns = irmas.filter(x => partesDia_(c, x, dia).length);
    irmas.filter(x => condEscolha_(x)).forEach(x => {
      const o = todas.find(p => p.toLowerCase() === condEscolha_(x).toLowerCase());
      if (o) acertar(x, comuns.length > 0 && comuns.every(f => tem(f, o)));
    });
    resincronizarMae_(t.mae, dia);
  }, dia, token);
}

/** Várias opções escolhidas no mesmo dia ficam juntas num texto só, separadas por " + ". */
function partesOpcao_(txt) { return String(txt || '').split(' + ').map(s => s.trim()).filter(Boolean); }

/** Grava a(s) opção(ões) escolhida(s) para o dia (ex.: o que picar hoje). Opção nova entra também na lista da tarefa. */
function escolherOpcaoDia(id, dia, texto, token) {
  texto = String(texto || '').replace(/;/g, ',').trim();
  return mudar_(() => {
    const t = lerTarefas_().find(x => x.id === id);
    if (!t) throw new Error('Tarefa não encontrada: ' + id);
    registrar_(id, dia, TIPO.ESCOLHA, { opcao: texto, quem: ehAdm_(token) ? 'ADM' : 'Funcionário', t });
    const atuais = splitLista_(t.opcoes);
    const novas = partesOpcao_(texto).filter(p => !atuais.some(o => o.toLowerCase() === p.toLowerCase()));
    if (!novas.length) return;
    const sh = aba_(ABA.TAREFAS);
    const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const col = cab.indexOf('Opções') + 1;
    const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0]));
    const linha = ids.indexOf(id) + 2;
    if (col > 0 && linha > 1) sh.getRange(linha, col).setNumberFormat('@').setValue(atuais.concat(novas).join('; '));
  }, dia, token);
}

/** "complemento:B01" (sem "=", para a planilha não achar que é fórmula) */
function ehComplemento_(t) { return /^=?complemento:/i.test(t.opcoes || ''); }

/** "complemento:B01" → as opções que NÃO foram escolhidas hoje na outra tarefa. */
function complemento_(c, t, dia) {
  if (!ehComplemento_(t)) return '';
  const base = c.byId[t.opcoes.split(':')[1].trim()];
  if (!base) return '';
  const info = opcoesInfo_(c, base, dia);
  if (!info) return '';
  return info.lista.map(o => o.nome).filter(n => n !== info.sugestao).join(' + ');
}

function freqTxt_(t) {
  if (t.mae && !t.freq) return 'junto com a tarefa mãe';
  if (surDemanda_(t)) return 'sob demanda (escolha o dia quando precisar)';
  if (String(t.freq).toUpperCase() === 'FS') return 'fim de semana (sábado; o que sobrar passa para o domingo)';
  const nomes = { D: 'dia', S: 'semana', M: 'mês', F: 'folga', T: 'dia de trabalho' };
  return t.vezes + 'x por ' + (nomes[t.freq] || t.freq) + (t.dias ? ' (' + t.dias + ')' : '');
}

/* ============================== GOOGLE AGENDA ============================== */

function menuSincronizarAgenda() {
  const n = sincronizarAgenda();
  SpreadsheetApp.getUi().alert('Google Agenda atualizada: ' + n + ' eventos.\nSó entram as tarefas com horário e as folgas.');
}

function sincronizarAgendaAdm(token) {
  exigirAdm_(token);
  return sincronizarAgenda();
}

function sincronizarAgenda() {
  const c = ctx_();
  const cfg = c.cfg;
  const cal = CalendarApp.getCalendarsByName(cfg.nomeAgenda)[0] ||
    CalendarApp.createCalendar(cfg.nomeAgenda, { color: CalendarApp.Color.GREEN });
  const inicio = dataHora_(c.hoje, '00:00');
  const fim = dataHora_(addDias_(c.hoje, cfg.diasSync), '00:00');
  cal.getEvents(inicio, fim).forEach(ev => { if (ev.getTag(TAG_AGENDA)) ev.deleteEvent(); });
  let n = 0;
  for (let i = 0; i < cfg.diasSync; i++) {
    const dia = addDias_(c.hoje, i);
    if (ehFolga_(dia, cfg.folgaRef)) { cal.createAllDayEvent('🏖️ Folga', dataHora_(dia, '00:00')).setTag(TAG_AGENDA, 'folga'); n++; }
    c.tarefas.forEach(t => {
      if (!visivel_(c, t) || !esperado_(c, t, dia)) return;
      horariosDia_(c, t, dia).forEach(h => {
        const ini = dataHora_(dia, normHora_(h));
        const dur = Math.max(tempo_(c, t).valor, 5);
        const ev = cal.createEvent((t.prioridade ? '⭐ ' : '✅ ') + t.nome, ini, new Date(ini.getTime() + dur * 60000),
          { description: [t.tag1, t.tag2, t.tag3].filter(Boolean).join(' · ') + (t.descricao ? '\n\n' + t.descricao : '') });
        ev.setTag(TAG_AGENDA, t.id);
        ev.removeAllReminders();
        if (cfg.lembrete > 0) ev.addPopupReminder(cfg.lembrete);
        n++;
      });
    });
  }
  return n;
}

function ativarSincronizacaoDiaria() {
  desativarSincronizacaoDiaria();
  ScriptApp.newTrigger('sincronizarAgenda').timeBased().everyDays(1).atHour(5).create();
  SpreadsheetApp.getUi().alert('Pronto! A agenda será atualizada todo dia por volta das 5h.');
}

function desativarSincronizacaoDiaria() {
  ScriptApp.getProjectTriggers().filter(tr => tr.getHandlerFunction() === 'sincronizarAgenda')
    .forEach(tr => ScriptApp.deleteTrigger(tr));
}

/* ============================== LEITURA E GRAVAÇÃO ============================== */

function ctx_() {
  garantirEstrutura_();
  const cfg = lerConfig_();
  const tarefas = lerTarefas_();
  const byId = {}, subs = {};
  tarefas.forEach(t => { byId[t.id] = t; subs[t.id] = []; });
  tarefas.forEach(t => { if (t.mae && subs[t.mae] && t.ativa) subs[t.mae].push(t); });
  Object.keys(subs).forEach(k => subs[k].sort((a, b) => a.ordem - b.ordem));

  const regs = lerRegistros_();
  const regIdx = {};
  regs.forEach(r => {
    const k = r.id + '|' + r.data;
    const x = regIdx[k] = regIdx[k] || { feito: [], nao: [], disp: [], adiado: [], aviso: [], ok: [], x: [] };
    const lista = { FEITO: x.feito, NAO_FEITO: x.nao, DISPENSADO: x.disp, ADIADO: x.adiado, AVISO: x.aviso, CONF_OK: x.ok, CONF_X: x.x }[r.tipo];
    if (lista) lista.push(r);
  });

  const ajustes = lerAjustes_();
  const ajIdx = {};
  ajustes.forEach(a => {
    const k = a.id + '|' + a.data;
    const x = ajIdx[k] = ajIdx[k] || { mais: 0, menos: 0, horario: null };
    if (a.tipo === 'MAIS') x.mais += Number(a.valor) || 1;
    else if (a.tipo === 'MENOS') x.menos += Number(a.valor) || 1;
    else if (a.tipo === 'HORARIO') x.horario = a.valor;
  });

  const tz = Session.getScriptTimeZone();
  const agora = new Date();
  const hoje = Utilities.formatDate(agora, tz, 'yyyy-MM-dd');
  const inicioUso = regs.reduce((m, r) => r.tipo === TIPO.FEITO && r.data < m ? r.data : m, hoje);
  return { cfg, tarefas, byId, subs, regs, regIdx, ajustes, ajIdx, memo: {}, inicioUso,
    hoje: Utilities.formatDate(agora, tz, 'yyyy-MM-dd'), agora: Utilities.formatDate(agora, tz, 'HH:mm') };
}

function reg_(c, id, dia) {
  return c.regIdx[id + '|' + dia] || { feito: [], nao: [], disp: [], adiado: [], aviso: [], ok: [], x: [] };
}

function garantirEstrutura_() {
  const ss = SpreadsheetApp.getActive();
  if ([ABA.TAREFAS, ABA.REGISTROS, ABA.AJUSTES, ABA.HISTORICO, ABA.CONFIG].some(n => !ss.getSheetByName(n))) configurarPlanilha();
}

function aba_(nome) {
  const sh = SpreadsheetApp.getActive().getSheetByName(nome);
  if (!sh) throw new Error('Aba "' + nome + '" não encontrada. Rode ✅ Tarefas > Configurar planilha.');
  return sh;
}

function lerTarefas_() {
  const v = aba_(ABA.TAREFAS).getDataRange().getValues();
  const cab = v.shift().map(String);
  const idx = CAMPOS.map(c => cab.indexOf(c[1]));
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  return v.filter(r => String(r[idx[0]]).trim() && String(r[idx[9]]).trim()).map(r => {
    const t = {};
    CAMPOS.forEach((c, i) => {
      let x = idx[i] >= 0 ? r[idx[i]] : '';
      if (x instanceof Date) x = Utilities.formatDate(x, tz, 'HH:mm');
      t[c[0]] = typeof x === 'string' ? x.trim() : x;
    });
    const bool = x => x === true || String(x).toUpperCase() === 'TRUE';
    t.id = String(t.id);
    t.mae = String(t.mae || '');
    t.ativa = bool(t.ativa);
    // Prioridade agora é um nível 0-3 (⭐ a ⭐⭐⭐), não mais sim/não; TRUE antigo (de antes da migração) vira nível 2.
    t.prioridade = bool(t.prioridade) ? 2 : Math.max(0, Math.round(Number(t.prioridade)) || 0);
    t.clima = bool(t.clima);
    t.vezes = Number(t.vezes) || 1;
    t.freq = String(t.freq || '').toUpperCase();
    t.horarios = splitLista_(t.horarios).map(normHorarioItem_);
    t.tolerancia = Number(t.tolerancia) || 0;
    t.tempo = Number(t.tempo) || 0;
    t.intervalo = Math.max(0, Math.round(Number(t.intervalo)) || 0);
    t.ordem = Number(t.ordem) || 999;
    t.posicao = t.mae ? (String(t.posicao) === 'Palco' ? 'Palco' : 'Bastidor') : '';
    ['folha', 'tag1', 'tag2', 'tag3', 'nome', 'dias', 'reforcoDe', 'opcoes', 'memoria', 'descricao',
      'materiais', 'passos', 'video', 'fotoAntes', 'fotoDepois', 'obs', 'tipo'].forEach(k => { t[k] = String(t[k] || ''); });
    if (TIPOS.indexOf(t.tipo) < 0) t.tipo = tipoPadrao_(t);
    return t;
  });
}

function lerRegistros_() {
  const sh = aba_(ABA.REGISTROS);
  const n = sh.getLastRow();
  if (n < 2) return [];
  const tz = Session.getScriptTimeZone();
  return sh.getRange(2, 1, n - 1, CAB.Registros.length).getValues().map(r => {
    const c = r[0] instanceof Date ? r[0] : new Date(0);
    return {
      carimbo: c.getTime(), hora: Utilities.formatDate(c, tz, 'HH:mm'), dataCarimbo: Utilities.formatDate(c, tz, 'yyyy-MM-dd'),
      data: dataStr_(r[1]), id: String(r[2]), tipo: String(r[4]), opcao: String(r[5] || ''),
      minutos: Number(r[6]) || 0, motivo: String(r[7] || ''), ate: String(r[8] || ''), quem: String(r[9] || ''),
    };
  });
}

function lerAjustes_() {
  const sh = aba_(ABA.AJUSTES);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, CAB.Ajustes.length).getValues().map((r, i) => ({
    linha: i + 2, data: dataStr_(r[1]), id: String(r[2]), tipo: String(r[4]), valor: String(r[5]), origem: String(r[6]),
  }));
}

/** Célula da Config que a planilha converteu em data/hora volta a ser texto ("16:00" ou "2026-09-15"). */
function valorCfg_(v) {
  if (!(v instanceof Date)) return v;
  return v.getFullYear() < 1901 ? Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'HH:mm') : dataStr_(v);
}

/** Escala de folga em vigor ('5x2' ou 'alternada'); preenchida por lerConfig_ e usada por ehFolga_. */
let ESCALA_ = 'alternada';
/** true quando o site pede resposta leve (só confirma que salvou, sem recalcular o dia inteiro). */
let RESP_LEVE_ = false;

function lerConfig_() {
  const m = {};
  aba_(ABA.CONFIG).getDataRange().getValues().forEach(r => { m[String(r[0]).trim()] = valorCfg_(r[1]); });
  ESCALA_ = String(m['Escala de folga'] || 'alternada').trim().toLowerCase() === '5x2' ? '5x2' : 'alternada';
  const num = (k, p) => { const x = Number(String(m[k]).replace(',', '.')); return isNaN(x) || m[k] === '' || m[k] === undefined ? p : x; };
  return {
    folgaRef: dataStr_(m['Folga de referência'] || '2026-09-15'),
    escala: ESCALA_, inicioRotina: m['Início da rotina atual'] ? dataStr_(m['Início da rotina atual']) : '',
    lat: num('Latitude', -22.0597), lon: num('Longitude', -46.9797),
    meta: num('Meta de cumprimento (%)', 80), tolerancia: num('Tolerância padrão (min)', 20),
    faxinasDia: num('Faxinas por dia (máx)', 2),
    limites: { 'Manhã': normHora_(m['Limite Manhã'] || '12:00'), 'Tarde': normHora_(m['Limite Tarde'] || '16:00'),
      'Noite': normHora_(m['Limite Noite'] || '21:15') },
    noiteEspecial: normHora_(m['Limite Noite especial'] || '22:00'),
    diasEspecial: String(m['Dias do limite especial'] === undefined ? 'Ter; Sex' : m['Dias do limite especial']), tempoPadrao: num('Tempo padrão (min)', 10),
    nomeAgenda: String(m['Nome da agenda'] || 'Tarefas de Casa'),
    pastaDrive: String(m['Pasta do Drive (ID)'] || '').trim(),
    diasSync: num('Dias para sincronizar', 7), lembrete: num('Lembrete (min antes)', 10),
    usarLimite: String(m['Horário limite ativo'] === undefined ? 'TRUE' : m['Horário limite ativo']).toUpperCase() !== 'FALSE',
    fecharDiaAuto: String(m['Fechar dia automaticamente'] === undefined ? 'TRUE' : m['Fechar dia automaticamente']).toUpperCase() !== 'FALSE',
    fatorAtraso: Math.max(0, Math.min(100, num('Valor da tarefa atrasada (%)', FATOR_ATRASO * 100))) / 100,
    sobraSabado: String(m['Sobra do sábado vai pro domingo'] === undefined ? 'TRUE' : m['Sobra do sábado vai pro domingo']).toUpperCase() !== 'FALSE',
    marcadasParaBaixo: String(m['Marcadas vão para o fim da lista'] || 'FALSE').toUpperCase() === 'TRUE',
    descerParado: String(m['Marcadas descem no turno com o app parado'] || 'TRUE').toUpperCase() !== 'FALSE',
    dispFim: String(m['Dispensadas vão para o fim da lista'] || 'TRUE').toUpperCase() !== 'FALSE',
    dispVer: String(m['Mostrar dispensadas ao funcionário'] || 'TRUE').toUpperCase() !== 'FALSE',
    diasTrancados: splitLista_(String(m['Dias trancados'] || '')).map(dataStr_),
    // "Escolha padrão em dia de trabalho": ex. "R047=Pessoal" (várias separadas por ;). Vale até alguém escolher no dia.
    escolhaPadraoTrab: (() => { const o = {}; splitLista_(String(m['Escolha padrão em dia de trabalho'] || '')).forEach(x => { const i = x.indexOf('='); if (i > 0) o[x.slice(0, i).trim()] = x.slice(i + 1).trim(); }); return o; })(),
    maeBloqueada: String(m['Mãe só conclui com as filhas'] === undefined ? 'TRUE' : m['Mãe só conclui com as filhas']).toUpperCase() !== 'FALSE',
  };
}

function registrar_(id, dia, tipo, o) {
  o = o || {};
  const t = o.t || lerTarefas_().find(x => x.id === id); // o.t evita reler a aba inteira a cada registro
  if (!t) throw new Error('Tarefa não encontrada: ' + id);
  aba_(ABA.REGISTROS).appendRow([new Date(), dia, id, t.nome, tipo, o.opcao || '', o.minutos || '',
    o.motivo || '', o.ate || '', o.quem || 'Funcionário']);
}

function ajustar_(id, dia, tipo, valor, origem) {
  const t = lerTarefas_().find(x => x.id === id);
  aba_(ABA.AJUSTES).appendRow([new Date(), dia, id, t ? t.nome : '', tipo, String(valor), origem]);
}

function escreverCampo_(id, campo, valor) {
  const sh = aba_(ABA.TAREFAS);
  const cab = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  const col = cab.indexOf(CAMPOS.find(c => c[0] === campo)[1]) + 1;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0]));
  const linha = ids.indexOf(id) + 2;
  if (linha >= 2 && col > 0) sh.getRange(linha, col).setValue(valor);
}

function apagarUltimo_(nome, teste) {
  const sh = aba_(nome);
  const n = sh.getLastRow();
  if (n < 2) return;
  const v = sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues();
  for (let i = v.length - 1; i >= 0; i--) if (teste(v[i])) { sh.deleteRow(i + 2); return; }
}

function apagarTodos_(nome, teste) {
  const sh = aba_(nome);
  const n = sh.getLastRow();
  if (n < 2) return;
  const v = sh.getRange(2, 1, n - 1, sh.getLastColumn()).getValues();
  for (let i = v.length - 1; i >= 0; i--) if (teste(v[i])) sh.deleteRow(i + 2);
}

/* ============================== DATAS E TEXTO ============================== */

function fmt_(d, p) { return Utilities.formatDate(d, Session.getScriptTimeZone(), p); }

function dataStr_(v) {
  if (v instanceof Date) return fmt_(v, 'yyyy-MM-dd');
  const s = String(v).trim();
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return br ? br[3] + '-' + br[2].padStart(2, '0') + '-' + br[1].padStart(2, '0') : s;
}

function utc_(s) { const p = s.split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); }
function addDias_(s, n) { return new Date(utc_(s) + n * 864e5).toISOString().slice(0, 10); }
function diasEntre_(a, b) { return Math.round((utc_(b) - utc_(a)) / 864e5); }
function diaSemana_(s) { return new Date(utc_(s)).getUTCDay(); }
function inicioSemana_(s) { return addDias_(s, -((diaSemana_(s) + 6) % 7)); }
function fimMes_(s) { const p = s.split('-').map(Number); return new Date(Date.UTC(p[0], p[1], 0)).toISOString().slice(0, 10); }
function ehFolga_(dia, ref) {
  if (ESCALA_ === '5x2') { const w = diaSemana_(dia); return w === 0 || w === 6; } // sáb e dom
  return ((diasEntre_(ref, dia) % 2) + 2) % 2 === 0;
}
function dataHora_(dia, hora) { return Utilities.parseDate(dia + ' ' + hora, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm'); }
function minutos_(h) { const p = String(h).split(':').map(Number); return p[0] * 60 + (p[1] || 0); }
function normHora_(h) { if (h instanceof Date) h = valorCfg_(h); const p = String(h).replace('h', ':').split(':'); return String(Number(p[0]) || 0).padStart(2, '0') + ':' + String(Number(p[1]) || 0).padStart(2, '0'); }
/**
 * Um item de "Horários" pode vir prefixado com "F " (só folga) ou "T " (só trabalho), ex.: "F 09:00".
 * Sem prefixo, vale todo dia (comportamento antigo, sem mudança). Ver horariosDia_.
 */
function normHorarioItem_(h) {
  if (h instanceof Date) return normHora_(h);
  const s = String(h || '').trim();
  const m = s.match(/^(folga|trabalho|f|t)\s+(.+)$/i);
  if (m) return (/^f/i.test(m[1]) ? 'F' : 'T') + ' ' + normHora_(m[2]);
  return normHora_(s);
}

function numeroSemanaNoMes_(segunda) {
  const d = Number(segunda.slice(8, 10));
  const primeiroEhSegunda = diaSemana_(segunda.slice(0, 8) + '01') === 1;
  return Math.floor((d - 1) / 7) + 1 + (primeiroEhSegunda ? 0 : 1);
}

function diasDaSemana_(txt) {
  const nomes = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  return splitLista_(txt).map(d => nomes.indexOf(d.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 3)))
    .filter(i => i >= 0);
}

function splitLista_(txt) { return String(txt || '').split(/[;\n]/).map(s => s.trim()).filter(Boolean); }

function hash_(s) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
}

/* ============================== API PARA O SITE (GitHub Pages / Cloudflare) ==============================
 * Cole este bloco no FIM do Code.gs. Não mexe em nada do que já existe: o doGet continua mostrando o app
 * antigo normalmente; este doPost só é chamado pelo site novo.
 * O site manda { fn: 'nomeDaFuncao', args: [...] } e recebe { ok: true, dados } ou { ok: false, erro }.
 * Só as funções listadas abaixo podem ser chamadas (as internas, com "_" no fim, ficam de fora).
 */
const API_SITE = {
  login, getDados, getFicha,
  concluir, desfazer, desfazerNao, desfazerAdiar, naoFiz, dispensar,
  concluirVarias, aplicarVarias, avisar, adiar, mudarDia, confirmarFeitaOutroDia, definirFaxinasDoDia, anotarUltimaVez,
  definirAtiva, ajustarHorario, agendar, getDispensadas, getConferencia, conferir, moverPalco, mudarOrdem,
  getProgramacao, salvarTarefa, excluirTarefa, enviarFoto, getConfigAdm, salvarConfig,
  getAgenda, getDesempenho, getDesempenhoFunc, sincronizarAgendaAdm,
  getCompras, salvarCompra, excluirCompra, escolherOpcaoDia, definirMae, definirPrioridade, reordenar, trancarDia, marcarParte,
};

function doPost(e) {
  let saida;
  try {
    const req = JSON.parse(e.postData.contents);
    RESP_LEVE_ = !!req.leve;
    const fn = API_SITE[req.fn];
    if (typeof fn !== 'function') throw new Error('Função não permitida: ' + req.fn);
    const dados = fn.apply(null, req.args || []);
    saida = { ok: true, dados: dados === undefined ? null : dados };
  } catch (err) {
    saida = { ok: false, erro: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(saida)).setMimeType(ContentService.MimeType.JSON);
}
