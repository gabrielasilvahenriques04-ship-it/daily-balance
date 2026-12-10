# Decisões tomadas com a utilizadora

## Alimentação
- Objetivo de kcal = derivado dos objetivos de macros (P×4 + H×4 + G×9).
- Valor principal de energia = kcal do rótulo; kcal calculadas pelos macros como valor secundário.
  Alimentos sem kcal no rótulo usam as kcal calculadas, com indicação.

## Hábitos
- Indicador geral: proteína, água, treino e leitura.
- Dia sem treino não conta como falha (o treino só entra na contagem quando há treino registado).
- O separador Hábitos inclui Hidratação e Leitura.
- Objetivo de leitura definido em cada livro (páginas ou minutos).
- (Pedido novo) Hábitos personalizados: acrescentar e remover hábitos.
- Um hábito pode ser só "fiz / não fiz" ou ter um tempo (ex.: 10 minutos de meditação).
- Hábitos personalizados contam para o indicador geral do ecrã Hoje.
- Cada hábito personalizado tem os dias da semana escolhidos pela utilizadora.
- Objetivo inicial de água: 2000 ml (alterável).
- Leitura cumprida num dia = objetivo atingido em pelo menos um livro.
- Eliminar um hábito retira-o a partir desse dia; os dias anteriores e os registos mantêm-se.
- Eliminar um livro retira-o da lista; as leituras ficam no histórico.

## Treino
- (Pedido novo) Exercícios criados e editados pela utilizadora.
- Planos de treino (fornecidos pela utilizadora): Pierna A, Torso A (Espalda + brazo), Pierna B, Torso A (Hombro + pecho + brazo), Pierna C.
  Cada plano tem exercícios, séries e repetições-alvo; uma sessão pode começar a partir de um plano.
- Tipos de atividade: Musculação, Pilates, Hot pilates, Yoga, Natação, Box, Hyrox, Cycling.
  Musculação regista exercícios e séries; as restantes registam a duração. Todas contam como treino.
- "Femoral tumbado" e "Femoral tumbado en máquina" juntos num só exercício ("Femoral tumbado en máquina").
- Os dois planos "Torso A" mantêm o nome (decisão em aberto da utilizadora).
- Exercícios de um plano não feitos numa sessão ficam de fora dessa sessão.

## Desafios de 30 dias (pedido novo)
- Regra restrita: todos os objetivos do desafio têm de ser cumpridos todos os dias.
- Se um objetivo falhar num dia, o desafio recomeça do dia 1.
- Em cada desafio, a utilizadora escolhe que hábitos e objetivos contam.
- Cada semana concluída cria uma flor num jardim.
- Quando o desafio falha, aparece uma flor murcha no jardim.
- O jardim acumula as flores de todos os desafios.
- Concluir os 30 dias dá uma flor especial (confirmado).
- Pode haver vários desafios ao mesmo tempo.
- Treino num desafio: obrigatório só nos dias da semana escolhidos para esse desafio.
- Cada dia é avaliado depois de terminar; falha → flor murcha e recomeço do dia 1 no dia seguinte.
- Flores nos dias 7, 14, 21 e 28; flor especial no dia 30.

## Calendário mensal (separador Hábitos)
- Cor de cada dia pelo número de objetivos cumpridos (proteína, água, treino, leitura, hábitos personalizados):
  0–1 vermelho · 2–3 laranja · 4 amarelo · 5 ou mais verde.
- Dias antes do primeiro registo na app ficam a cinzento.

## Estatísticas e cópia de segurança
- Calendário colorido nas Estatísticas e no separador Hábitos.
- Cópia de segurança em ficheiro, guardada no iCloud (partilhar → Guardar em Ficheiros).
- Médias de alimentação e água calculadas só nos dias com registo.

## Paleta (dez. 2026)
- Lemon Icing #FFF8D5 (fundo), Beet Red #68002C (principal), Sea Pink #E098AC (apoio),
  Rum Raisin #441910 (texto), Crystal Blue #A6C9DD (água).
- As cores do calendário (vermelho/laranja/amarelo/verde) mantêm-se, porque têm significado.

## Passos (dez. 2026)
- Objetivo diário de passos (inicial 10 000, alterável); registo manual do total do dia
  (uma PWA não consegue ler a app Saúde nem o Google Fit).
- Conta no indicador geral, no calendário e nos desafios a partir do dia em que foi acrescentado.

## Receitas, despensa e lista de compras (dez. 2026)
- Despensa = alimentos da biblioteca marcados "tenho em casa".
- Lista de compras: itens livres ou da biblioteca; ao marcar como comprado, o alimento passa para a despensa.
- Sugestões: combinações da despensa com gramas calculadas para o que falta do dia
  (dividido pelas refeições ainda sem registo). Não escrevem modos de preparação (exigiria IA + servidor).
- "Quero fazer" numa receita/sugestão passa os ingredientes em falta para a lista de compras.
- Receitas de ebooks pagos importam-se a partir de um ficheiro .json privado (Receitas → Importar);
  o conteúdo nunca vai para o repositório, que é público.
- Receitas importadas têm macros fixos por dose (os do livro), ingredientes em texto e preparação.
  Registar no diário usa doses; "Pôr na lista de compras" junta os ingredientes como itens livres
  (sem títulos, opcionais nem temperos "a gosto").

## WHOOP (dez. 2026)
- Ligação automática através de um pequeno servidor na Cloudflare (servidor-whoop/worker.js), que não guarda dados.
- Lê: sono (horas dormidas, sem sestas), strain diário ("nível de atividade"), passos (se a WHOOP os enviar) e treinos.
- Objetivos: sono 7 h e strain 10 (alteráveis); contam no indicador, calendário e desafios a partir do dia em que se liga.
- Treinos: juntam-se à sessão registada nesse dia (acrescentam duração e strain); sem sessão nesse dia, é criada uma.
- O acesso à WHOOP não entra na cópia de segurança.
- (Pedido novo) Sem servidor, os dados entram pelo ficheiro de exportação da WHOOP (email): botão "Importar ficheiro da WHOOP".
  Lê sono (sem sestas, no dia em que acorda), recuperação (%), strain, VFC e FC em repouso; treinos opcionais (juntam-se à sessão do dia).
  Os objetivos de sono e strain contam a partir do primeiro dia importado. Reimportar não duplica.

## Work: agenda de consultas (dez. 2026)
- Separador "Work" com vista diária e semanal; cada consulta tem data, hora, pessoa e valor.
- Tocar numa consulta marca-a como realizada: fica rosa bebé e mostra o valor ganho.
- Por baixo de cada nome, três tarefas: confirmar horário, pago e "Nota de consulta a enviar".
- Vista "Pendentes": horários por confirmar (próximas 2 semanas), por pagar (consultas confirmadas ou realizadas, com o total em dívida) e todas as notas por enviar (consultas realizadas ou já passadas, sem limite de datas).
- Resumo do dia/semana: ganho, previsto, realizadas e notas por enviar.
- Notas por enviar sem consulta na agenda: em Pendentes → "+ Acrescentar nomes" (um nome por linha ou tocar nos pacientes); não contam na agenda nem nos totais.
- Consulta remarcada já paga: opção "Já pagou" em vez do valor (não conta como ganho nem como dívida; repetições seguintes têm o valor normal).
- Ao escrever o nome numa consulta, aparecem os pacientes que começam assim e o valor preenche-se sozinho (pode alterar-se). Pessoa nova com valor entra na lista.
- Lista de pacientes com o valor por consulta (colar lista ou acrescentar um a um); nomes repetidos mostram o valor.
- Os dados de pacientes e consultas ficam só no telemóvel (e na cópia de segurança); nunca no repositório, que é público.

## Tarefas (pedido novo, dez. 2026)
- Espaço de tarefas (to-do) com lembretes em três categorias: Pessoal, PhD e Work.
- Cada tarefa pode ter dia, hora e nota; as atrasadas aparecem primeiro e a vermelho.
- Cada tarefa concluída faz nascer uma flor da cor da categoria (Pessoal rosa, PhD azul, Work vermelho beterraba).
- As flores das tarefas entram no mesmo jardim dos desafios.
- Desmarcar ou eliminar uma tarefa feita retira a flor.
- As tarefas de hoje e atrasadas aparecem no ecrã Hoje; o ecrã completo abre a partir daí (sem novo separador em baixo).
- Contas (Work): saldo do mês = ganhos (consultas realizadas, por paciente, + outros ganhos à mão) − despesas (cada gasto, com tipo opcional). Coleção "finance", só no telemóvel.

## Alimentos iniciais e tipo de alimento (dez. 2026)
- 51 alimentos da folha de cálculo da utilizadora entram na Biblioteca uma vez em cada dispositivo
  (sem duplicar nomes já existentes). Valores por 100 g/100 ml, aproximados; kcal = rótulo.
- A folha não tinha gordura: estimada pelas kcal ((kcal − 4P − 4H) ÷ 9, mínimo 0).
- Cada alimento pode ter um tipo (Proteínas, Leguminosas, Hidratos, Legumes, Fruta, Laticínios, Gorduras, Outros).
  Nas sugestões, o tipo decide o papel do alimento; fruta, laticínios e "outros" não entram nas combinações.

## Novo visual do ecrã Hoje e das Contas (dez. 2026)
- Inspirado em planners (imagens da utilizadora), sem copiar marcas, textos ou fotos.
- Hoje: saudação com relógio e frase do dia, "Progresso de hoje" (anel + legenda), consultas em linha do tempo,
  tarefas, cartões pequenos (água com copos, passos, proteína, leitura, sono WHOOP, treino),
  "Hábitos da semana" (grelha dos últimos 7 dias) e alimentação no fim.
- Contas: quatro totais (ganhos, despesas, saldo, por receber), despesas por tipo (gráfico circular),
  últimos 6 meses (ganhos vs despesas, média e comparação com o mês anterior), ganhos por paciente e movimentos do mês.
- Mesma paleta; cartões mais claros com sombra leve e títulos em letra serifada (Fraunces). Escolha nossa, a confirmar.
- Tipos de despesa (escolhidos pela utilizadora): Comida, Casa, Telemóvel, Subscrições, Gym, Roupa, Voos, Hotéis, Cursos,
  Jantares, Multa ClassPass, Unhas, Compras girlie, Dia a dia, Transportes, Uber Eats.
- Tipos de ganho: Salário, Prendas, Reembolsos (à mão) e "Pagamentos de pacientes individuais" (automático, das consultas realizadas).
- Registos antigos com outros tipos mantêm o seu tipo.
- "Quotas OPP" acrescentado aos tipos de despesa.
- Os pagamentos de pacientes são brutos. Contas mostra bruto, Segurança Social, IRS e líquido estimado;
  o "Saldo líquido" usa o líquido. Valores iniciais: SS 21,4% sobre 70% do rendimento; retenção de IRS 23%
  (art. 151.º CIRS, desde 2025). São estimativas, alteráveis em "Alterar percentagens" (guardado em settings/finance).
- A Segurança Social é paga de 3 em 3 meses: cada mês mostra o valor "a pôr de parte" e a soma do trimestre
  (jan–mar, abr–jun, jul–set, out–dez). O pagamento não se regista como despesa (já está descontado).

## Plano de Hoje e de Amanhã (dez. 2026)
- Dois cartões no ecrã Hoje, como nos planners: linha do tempo do dia com hora, visto e foto.
- Cada item tem tipo (Refeição, Treino, Trabalho, Estudo, Cuidar de mim, Outro), hora, hora de fim opcional e foto opcional.
- A foto é tirada ou escolhida no telemóvel, reduzida (máx. 720 px) e guardada só no telemóvel (coleção "agenda"; entra na cópia de segurança).
- As consultas desse dia aparecem na linha do tempo (só para ver; alteram-se no Work). O cartão separado de consultas saiu.
- Numa refeição pode escolher-se uma receita do ebook (procurar pelo nome): o nome e a foto vêm da receita importada.
  A foto não é copiada (o item guarda só o id da receita) e nunca vai para o repositório. Foto própria continua opcional.

## Poupança, orçamento e dicas (dez. 2026)
- Poupança: meta mensal (alterável) e registos "Pôr na poupança" (tipo "saving"); mostra o mês e o total poupado.
- "Quanto posso gastar": ganhos líquidos (média dos 3 meses anteriores com ganhos; senão o mês atual) − custos fixos (média) − meta de poupança.
  Gastos variáveis = despesas fora dos custos fixos. Mostra o que ainda pode gastar e quanto por dia até ao fim do mês.
- Custos fixos por defeito: Casa, Telemóvel, Subscrições, Gym, Quotas OPP, Transportes (alteráveis em "Ajustar").
- "Sobra do mês" = ganhos líquidos estimados − despesas − poupança.
- Dicas calculadas com os gastos dela (categorias acima da média, maior gasto variável, Uber Eats, subscrições, compras), até 4.
- Poupança que já tinha: valor inicial (settings/finance.savingsStart), somado ao total poupado.

## Cantinho dos livros (dez. 2026)
- Ecrã #livros (sem separador; cartão "Leitura" no Hoje e ligação na Leitura dos Hábitos).
- Escreve-se o nome do livro: procura na Google Books e na Open Library ao mesmo tempo (sem chave). Só o texto da pesquisa sai do telemóvel.
- A capa é reduzida e guardada no telemóvel quando o servidor o permite; senão fica o endereço. Pode-se tirar foto à capa.
- Livros com estado: A ler, Quero ler, Já li. Total de páginas vem da pesquisa (alterável).
- Páginas lidas = startPage + soma dos registos de leitura desse livro (os mesmos registos do objetivo diário). Faltam = total − lidas.
- Registar: "Li hoje X páginas" ou "Estou na página X". Ao chegar ao fim, o livro vai para a Estante.
- Coleção "books" ganhou totalPages, startPage, cover, status e finishedOn (sem mudar a versão da base de dados). SW db-v1.15.0.
- Calendário do iPhone (dez. 2026): botões "Adicionar ao Calendário" (consulta, tarefa, item do plano) e "Pôr a semana/o dia no Calendário". A app cria um ficheiro .ics no telemóvel (nada vai para servidores); o iPhone pergunta se quer adicionar. Consultas com 50 min; tarefas 30 min. Não há sincronização automática (exigiria servidor).

## Cor do fundo (dez. 2026)
- Opção no fim do ecrã Hoje: Fundo Creme (por defeito) ou Branco. Guardada só neste telemóvel (localStorage "db-fundo").
- (Pedido novo) O fundo Branco passa a ser o padrão; Creme continua disponível.

## Cores do plano Hoje/Amanhã (dez. 2026)
- Azul: consultas de psicologia. Amarelo: refeições. Rosa: cuidar de mim e voos/viagens. Bordô: hábitos (e treino, palpite nosso).
- Estudo, trabalho e outro ficam neutros. Novos tipos: "Hábito" e "Voo / viagem". A grelha "Hábitos da semana" passa a bordô.

## Work › Pacientes: previsão do mês
- O botão "Pacientes" no topo do Work abre uma vista mês a mês com todos os pacientes, o valor da consulta, quantas consultas têm (feitas e marcadas) e quanto se espera receber de cada um.
- Conta todas as consultas do mês na agenda; "Já pagou" conta como consulta mas não volta a somar dinheiro. Pessoas com consultas que não estão na lista também aparecem.
- "Fica para ti" usa os mesmos descontos (Segurança Social e IRS) definidos em Contas. "Editar lista" abre a lista de pacientes de antes.

## Work › Pacientes como a folha de Excel
- Cada paciente tem a parte da colega (%) quando a consulta é partilhada; o valor por consulta continua a ser a parte dela, por isso Contas não muda.
- Número de consultas do mês vem da agenda e pode ser mudado com − e +; "Pago" e "Marcado" (A marcar na C., Enviar Mp, Marcado) ficam por mês em settings "wplan-AAAA-MM".
- Totais por grupo (partilhadas / só dela): Total, Já pago, A pagar, em bruto e sem IRS e Segurança Social (valores de Contas). Resumo Dinheiro − Gastos (despesas de Contas) = Total.
- "Colar do Excel" lê a tabela do mês (colunas por tabs) e junta nomes curtos ao paciente com o valor mais parecido.

## Fatura-recibo (ajuda, não emite)
- A app não emite faturas (só o Portal das Finanças ou software certificado). Junta nome, NIF, valor, data e descrição com "Copiar" e abre o Portal.
- Só para os pacientes dela (sem parte da colega): a colega paga-lhe as partilhadas em conjunto.
- NIF guardado na ficha do paciente, só no telemóvel, validado pelo dígito de controlo. Consultas pagas sem fatura aparecem em Pendentes; "Já passei" marca invoiced.

## Clínica paga no fim do mês
- Pacientes com parte da colega (as consultas a 38,50 €) são pagos pela clínica todos juntos no fim do mês, com retenção na fonte do IRS. Um só "Recebido" por mês (plano wplan, campo clinicPaid) que marca também essas consultas como pagas.
- Caixa "A receber no fim do mês" com a data (último dia do mês), a parte dela, a retenção, o valor que recebe e quanto guardar para a Segurança Social.
- Essas consultas saem de Pendentes → Por pagar; aparece só uma linha com o valor da clínica. "Pago" e fatura-recibo por consulta ficam só para os pacientes dela.

## Pacientes da equipa
- "Equipa" = pacientes com parte da clínica (split > 0). Na primeira abertura, quem tem 38,50 € sem partilha passa a ser da equipa (70/30), uma só vez (settings "team-v1").
- "Quem é da equipa?" em Pacientes permite marcar/desmarcar à mão. Os outros são "autónomos".

## "Já pagou" conta no ganho
- Mudança a pedido dela: "Já pagou" mantém o valor da consulta e conta como paga no Ganho do dia/semana (antes ficava a 0 para não contar duas vezes numa remarcação).
- As antigas com valor 0 recebem uma vez o valor do paciente (settings "prepaid-v1").

## "Já pagou" volta a não contar
- Ela explicou: quem já pagou e remarcou não deve contar outra vez. "Já pagou" fica a 0 e fora do ganho; desfaz o PR #30 (settings "prepaid-v2" repõe 0).
- Presente / Remarcado substituem "Confirmar horário" em cada consulta (Presente = realizada). Remarcadas não contam no dia/semana, em Pacientes nem nas notas; o bloco "Confirmar horário" saiu de Pendentes.
- (Pedido novo) No plano, "Estudo" passa a chamar-se "PhD" e "Outro" passa a "To do" (mesmas cores e dados).

## 2026-12-01 — Tarefas dentro dos dias e semana inteira no Hoje
- As tarefas com data aparecem na caixa do dia (as atrasadas e por fazer ficam no Hoje). Dá para riscar e editar ali mesmo.
- O cartão separado de Tarefas saiu do Hoje; as tarefas sem dia ficam no separador Tarefas, com um atalho no fim da caixa Hoje.
- O Hoje mostra 7 caixas seguidas: hoje primeiro, depois amanhã e o resto dos dias até completar a semana (segunda a domingo).

## Contas: equipa separada e despesas fixas
- Pacientes individuais pagam sempre 40 € ou mais e só esses levam fatura-recibo. Consultas abaixo de 40 € ou de pacientes da equipa vão para "Equipa" (retenção na fonte, sem SS/IRS do quadro individual).
- Despesas fixas (débito direto) em settings "fixed": nome, valor, dia, tipo, mês de início. Contam como despesas em cada mês, no dia do débito, sem serem guardadas como movimentos.

## 2026-12-01 — Programar os treinos da semana
- No separador Treino (Sessões) há o cartão "Treinos da semana" com "+ Programar treinos": escolhe-se o treino (atividade ou plano), os dias (próximos 7), a hora e, se quiser, repetir nas próximas 4, 8 ou 12 semanas.
- Cada treino programado fica no plano do dia (tipo Treino), por isso aparece sozinho nas caixas do ecrã Hoje, a bordô, e pode ser editado ou apagado como os outros itens.

## Estilo Pérola: a minha vida num sítio só (dez. 2026)
- Novo visual inspirado num planner de secretária (fotos dela): fundo cinza-pérola, cartões claros, letra Outfit, separadores em pílula no topo (deixa de haver barra em baixo).
- Funciona no iPhone, iPad e computador: no ecrã largo o Hoje, Calendário, Compras, Self-care e Caderno usam colunas.
- Separadores: Hoje, Work, Calendário, Compras, Self-care, Fitness (antigo Treino), Caderno, Dinheiro (antigas Contas do Work), Alimentação, Hábitos, Diário, Livros, Tarefas, Estatísticas.
- Hoje: semana de segunda a domingo com anel de hábitos por dia; cartões Work / Fitness / Self-care com % ; horário do dia; trackers; A seguir (7 dias); Lembretes (ficam até serem marcados); Hábitos; próximos dias.
- Self-care: rotinas Pele manhã, Pele noite e Cabelo e corpo (passos e dias alteráveis), vistos por dia (coleção selfcare).
- Caderno: páginas com títulos, negrito, listas e marcador (coleção notes). Lembretes: coleção reminders. IndexedDB v14.
- Estilo escolhido no fim do Hoje: Pérola (por defeito), Branco ou Creme (localStorage db-tema).

## Sincronização entre aparelhos (dez. 2026)
- Ela escolheu sincronização automática de tudo (incluindo consultas e pacientes) entre iPhone, iPad e computador.
- Conta Supabase dela, servidor na UE; login com email e palavra-passe; Row Level Security (servidor-sync/supabase.sql); registos novos de contas desligados.
- Os dados continuam em cada aparelho (funciona sem internet). Conflitos: fica a alteração mais recente. O acesso à WHOOP não sincroniza.
- Ecrã #sincronizar (nuvem no topo). No primeiro aparelho envia tudo; nos outros, "Usar os dados da conta".

## Calendário do iPhone e Google (dez. 2026)
- Nos dois sentidos. A app → calendário: link secreto (assinatura .ics) servido pela função "calendario" do Supabase; consultas só com iniciais (escolha dela), também no botão "Pôr no Calendário".
- Calendário → app: ela cola o endereço secreto iCal do Google ou a ligação pública do iCloud; a função vai buscá-lo (só com login) e a app mostra os eventos no Hoje e no Calendário, só para ver.
