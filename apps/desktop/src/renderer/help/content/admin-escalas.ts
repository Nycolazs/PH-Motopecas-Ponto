import type { HelpArticle } from '../help-types.js';

export const ADMIN_SCHEDULE_ARTICLES: HelpArticle[] = [
  {
    slug: 'escalas-e-folgas',
    title: 'Escalas e folgas (5x2)',
    summary:
      'Monte a escala da equipe toda de uma vez ou de cada pessoa, troque folgas e veja quem trabalha em cada dia. Inclui a mudança para 2 folgas por semana em dezembro de 2026.',
    category: 'ponto',
    audience: ['admin'],
    keywords: [
      'escala',
      '5x2',
      '6x1',
      'folga',
      'folgas',
      'trocar folga',
      'troca',
      'domingo',
      'sábado',
      'rodízio',
      'jornada',
      'EC 141',
      '40 horas',
      '42 horas',
      'plantão',
      'escala da equipe',
      'todos de uma vez',
      'distribuir folgas',
      'imprimir escala',
      'mural',
    ],
    screen: { label: 'Abrir Escalas e Folgas', path: '/admin/escalas' },
    sections: [
      {
        id: 'o-que-muda',
        title: 'O que muda com a escala 5x2',
        paragraphs: [
          'A partir de 15/12/2026 cada colaborador passa a ter 2 folgas por semana e no máximo 42 horas semanais. Sem acordo coletivo com o sindicato, cada dia continua limitado a 8 horas, então na prática são 40 horas. Em dezembro de 2027 o limite passa a ser 40 horas para todos.',
          'O salário não pode ser reduzido. Uma das folgas deve ser, de preferência, no domingo, e as duas não precisam ser seguidas.',
        ],
        warning:
          'O sistema ajuda a montar a escala dentro das regras, mas não substitui a orientação do contador ou do sindicato.',
      },
      {
        id: 'grade',
        title: 'Entender a grade da equipe',
        bullets: [
          'Cada linha é um colaborador e cada coluna um dia da semana.',
          'Verde mostra o horário de trabalho; cinza é folga; roxo é feriado; azul é férias.',
          'A coluna Semana soma as horas planejadas e mostra quantas folgas a pessoa tem. O ícone vermelho indica que algo está fora das regras.',
          'A última linha mostra quantas pessoas trabalham em cada dia. Fica vermelha quando está abaixo do mínimo definido em Regras da empresa.',
          'Quem ainda não tem escala própria segue o horário da loja (Jornadas & Regras).',
        ],
      },
      {
        id: 'equipe',
        title: 'Montar a escala da equipe toda de uma vez',
        paragraphs: [
          'Para a mudança da lei, o caminho mais rápido é o botão Montar escala da equipe, no topo da tela (ou no aviso amarelo da escala 5x2). Ele monta a escala de todos com a mesma data de início e distribui o segundo dia de folga para a loja não ficar vazia em nenhum dia.',
        ],
        steps: [
          {
            title: 'Confira a data de início',
            text: 'Já vem preenchida com a segunda-feira 14/12/2026, para a semana da mudança também ter 2 folgas.',
          },
          {
            title: 'Confira o horário',
            text: 'O horário de segunda a sexta e o de sábado vêm do horário da loja (Jornadas & Regras). Se a loja não abre no sábado, desmarque A loja abre no sábado: todos folgam sábado e domingo.',
          },
          {
            title: 'Escolha como ficam as folgas',
            text: 'Domingo + 1 dia fixo (cada pessoa folga sempre no mesmo dia), Domingo + 1 dia em rodízio (o segundo dia muda a cada semana, num ciclo de 2 semanas) ou Sábado e domingo para todos.',
          },
          {
            title: 'Ajuste quem precisar',
            text: 'O sistema sugere o 2º dia de folga de cada pessoa, espalhando a equipe pelos dias da semana. Troque o dia de quem pediu outro; Distribuir automaticamente refaz a sugestão. Desmarque quem não deve entrar agora (por exemplo, quem já tem escala própria: essas pessoas já vêm desmarcadas para nada ser trocado sem querer).',
          },
          {
            title: 'Confira e publique',
            text: 'A conferência mostra as horas por semana de cada um, quantas pessoas trabalham em cada dia e qualquer problema com as regras. Clique em Publicar escala: todos recebem a escala ao mesmo tempo, ou ninguém, se algo der errado.',
          },
        ],
        tip: 'As horas da semana dependem de quais dias a pessoa trabalha: se o sábado for mais curto, quem folga num dia de semana e trabalha no sábado fica com menos horas do que quem folga no sábado. A coluna Horas/semana mostra o total de cada um. O salário não muda.',
      },
      {
        id: 'montar',
        title: 'Montar a escala de uma pessoa',
        steps: [
          {
            title: 'Clique em Montar escala',
            text: 'O link fica embaixo do nome de cada colaborador na grade (Alterar escala, se a pessoa já tiver uma). Use para casos individuais, como um horário diferente.',
          },
          {
            title: 'Escolha a data de início',
            text: 'A escala vale do dia escolhido em diante. O ponto que já foi registrado não muda. Para a mudança da lei, use a segunda-feira 14/12/2026 (o sistema já sugere): assim a semana da mudança também tem 2 folgas.',
          },
          {
            title: 'Escolha um modelo',
            text: 'Sábado e domingo de folga; domingo mais um dia fixo; ou rodízio de 2 semanas, em que a segunda folga muda de uma semana para a outra.',
          },
          {
            title: 'Ajuste os horários',
            text: 'Informe entrada, saída e almoço e clique em Usar em todos os dias de trabalho. Se algum dia for diferente, altere só ele na tabela.',
          },
          {
            title: 'Confira e salve',
            text: 'A conferência mostra as horas de cada semana e explica qualquer problema (mais de 40 horas, só 1 folga, almoço curto…). Corrija e clique em Salvar escala.',
          },
        ],
        tip: 'Escalonar o almoço (11h30 e 12h30, por exemplo) evita que a loja fique vazia no horário de almoço.',
      },
      {
        id: 'trocar-folga',
        title: 'Trocar uma folga ou mudar só um dia',
        paragraphs: [
          'Clique no dia na grade. Numa folga, escolha Trocar esta folga de dia e diga qual dia vira a nova folga. Num dia de trabalho, você pode dar folga só naquele dia, trocar com uma folga ou mudar o horário apenas naquela data.',
          'O motivo é obrigatório e fica registrado na trilha de auditoria. Os dias trocados aparecem marcados com "troca" ou "ajuste". Para voltar atrás, clique no dia e use Desfazer.',
        ],
      },
      {
        id: 'imprimir',
        title: 'Imprimir a escala para a equipe',
        paragraphs: [
          'Clique em Imprimir escala, ao lado da semana. Sai uma folha por semana (a semana mostrada e a seguinte), com o horário, o almoço e as folgas de cada pessoa, pronta para o mural da loja. Na janela de impressão você também pode escolher Salvar como PDF e mandar no grupo da equipe.',
          'A folha mostra a escala do momento em que foi impressa: depois de uma troca de folga, imprima de novo.',
        ],
      },
      {
        id: 'regras',
        title: 'Regras da empresa',
        bullets: [
          'Acordo coletivo: responda Sim apenas se houver acordo ou convenção que permita 8h24 por dia. Na dúvida, use Não sei: o sistema considera 40 horas, o limite mais seguro.',
          'Domingo: quem trabalha aos domingos deve folgar um domingo a cada 3 semanas (regra do comércio) ou a cada 2 semanas (mais conservador).',
          'Mínimo de pessoas: quantas pessoas precisam trabalhar em cada dia que a loja abre.',
        ],
      },
      {
        id: 'ponto',
        title: 'Como a escala aparece no ponto',
        bullets: [
          'Nas folgas da escala o dia não conta como falta e aparece como Folga no histórico e no espelho.',
          'As horas esperadas de cada dia passam a ser as da escala da pessoa, e o alerta de atraso usa o horário de entrada dela.',
          'Feriados, férias, abonos e atestados continuam valendo por cima da escala.',
        ],
      },
    ],
    related: ['jornadas-e-calendario', 'painel-operacional', 'relatorios-e-espelho'],
  },
];
