/* Conteúdo padrão (o Rorô pode trocar tudo pelo painel dele) */
const RECADOS = [
  'Orgulho de você, que cuida de si todo dia.',
  'Você é incrível até nas pequenas coisas.',
  'Lembra de beber água também, tá? Te adoro.',
  'Hoje é um ótimo dia pra você sorrir.',
  'Fiz esse app pensando em você. Missão cumprida.',
  'Você consegue tudo que colocar na cabeça.',
  'Qualquer coisa, me chama. Tô sempre aqui.',
  'Seu sorriso é meu lugar favorito.',
  'Sorte a minha de ter você.',
  'Se o dia pesar, lembra que alguém tá torcendo muito por você. Eu.',
  'Você fica linda até com sono.',
  'Obrigado por me deixar fazer parte da sua vida.',
  'Descansa quando precisar. Você não precisa dar conta de tudo.',
  'Mal posso esperar pra te ver de novo.',
  'Você deixa tudo mais leve.',
  'Tô com saudade. Sempre tô, na verdade.',
  'Você é a melhor parte do meu dia.',
  'Respira fundo. Vai dar tudo certo, e eu tô aqui.',
  'Você merece todo o carinho do mundo. Começando pelo meu.',
  'Cada dia com você é meu dia favorito.',
  'Você é mais forte do que imagina.',
  'Hoje eu pensei em você umas mil vezes.',
  'Não esquece: você é muito amada.',
  'Seu jeito de ser é a coisa mais bonita que eu conheço.',
  'Bebe água, come direitinho e me manda um beijo.',
  'Quando você ri, o mundo fica melhor.',
  'Tô orgulhoso de quem você é.',
  'Você é minha pessoa favorita.',
  'Vai lá e arrasa. Depois me conta tudo.',
  'Te amo hoje, amanhã e em todos os dias do calendário.'
];
/* Cartinhas "Abra quando…" — edite os textos como quiser, Rorô */
const CARTAS = [
  { id:'saudade', quando:'com saudade', texto:'Oi, meu amor.\nSe você abriu essa, é porque tá com saudade. Eu também tô, pode ter certeza.\nFecha os olhos e imagina meu abraço bem apertado. Logo logo ele vem de verdade.\nEnquanto isso, me chama. Eu adoro quando você me chama.' },
  { id:'triste', quando:'triste', texto:'Ei, linda.\nNem todo dia é bom, e tudo bem. Você não precisa estar bem o tempo todo.\nQuero que você saiba que eu tô do seu lado, em qualquer dia, do jeito que você estiver.\nSe quiser conversar, eu escuto. Se quiser só ficar quietinha, eu fico junto.' },
  { id:'colica', quando:'com cólica', texto:'Ai, amor, sinto muito.\nCompressa morninha na barriga, um chá quentinho, cobertor e uma série boa. Pode ficar de pijama o dia todo.\nSe a dor estiver muito forte, procura sua médica, tá?\nQueria estar aí fazendo carinho. Considera esse bilhete um cafuné.' },
  { id:'estresse', quando:'estressada', texto:'Respira comigo: puxa o ar devagar... solta.\nVocê dá conta de muito mais coisa do que imagina, mas não precisa dar conta de tudo hoje.\nUma coisa de cada vez. E quando terminar, eu quero comemorar com você.' },
  { id:'sono', quando:'sem sono', texto:'Ainda acordada, é?\nLarga o celular um pouquinho (depois de ler isso, claro), respira fundo e pensa em alguma coisa boa que a gente já viveu junto.\nEu tô torcendo pra você ter um sono gostoso e sonhar comigo. Boa noite, meu amor.' },
  { id:'amor', quando:'em dúvida do meu amor', texto:'Muito.\nMais do que cabe nesse app, mais do que eu consigo explicar.\nVocê faz meus dias serem melhores só por existir neles.\nObrigado por ser você.' }
];

/* Pedidos que ela manda pro Rorô com um toque (ele pode trocar no painel) */
const PEDIDOS = [
  '🍫 Quero chocolatinho', '🍦 Quero sorvete', '🤗 Quero um abraço', '📞 Me liga?',
  '💋 Te mandei um beijo', '🥺 Tô com saudade', '🍕 Bora pedir comida?', '🎬 Bora ver um filme?'
];
/* Carinhos rápidos que o Rorô manda pra ela pelo painel */
const CARINHOS = [
  '💚 Pensando em você', '☀️ Bom dia, linda', '🌙 Boa noite, dorme bem', '💧 Bebe água, hein!',
  '💊 Já tomou o AC?', '🍫 Tô levando chocolatinho pra você', '🤗 Queria te dar um abraço agora'
];
