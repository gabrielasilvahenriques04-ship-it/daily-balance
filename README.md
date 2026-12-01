# Daily Balance

Etapas concluídas: 1 (visual + ecrã Hoje), 2 (Alimentação), 3 (Treino), 4 (Hábitos, água e leitura), 5 (Desafios de 30 dias e jardim), 6 (Estatísticas e cópia de segurança).

```
daily-balance/
├── index.html            Página principal (esqueleto + navegação inferior)
├── manifest.webmanifest  "Bilhete de identidade" da app (nome, cores, ícones) → permite instalar
├── sw.js                 Service worker: guarda a app no telemóvel para abrir sem internet
├── css/styles.css        Todo o visual (cores, tipografia, cartões, anéis)
├── js/storage.js         Camada de dados: IndexedDB no telemóvel; preparada para sincronização na cloud
├── js/calc.js            Cálculos: macros proporcionais aos gramas, 4/4/9 kcal, % energia, volume de treino, semanas
├── js/ui.js              Componentes visuais: anéis, barras, painéis, confirmações, datas e números em pt-PT
├── js/food.js            Alimentação: diário por refeição, biblioteca de alimentos, objetivos
├── js/kitchen.js         Receitas, sugestões para o objetivo, despensa e lista de compras
├── js/habits.js          Hábitos: personalizados (dias da semana, com tempo), água, leitura; estado de cada dia
├── js/seed-plans.js      Os planos de treino iniciais (carregados uma vez por dispositivo)
├── js/challenges.js      Desafios de 30 dias e jardim (flores, flores murchas, flor especial)
├── js/stats.js           Estatísticas (semana/mês), calendário, cópia de segurança, restauro e CSV
├── js/whoop.js           Ligação à WHOOP: sono, strain, passos e treinos (sincronização)
├── js/whoop-import.js    Importar a exportação da WHOOP (.zip ou .csv enviados por email): sono, recuperação, strain, treinos
├── js/whoop-config.js    Endereço do servidor da WHOOP na Cloudflare
├── servidor-whoop/       Código do pequeno servidor (Cloudflare Worker) que liga à WHOOP
├── privacidade.html      Política de privacidade (pedida pela WHOOP)
├── js/training.js        Treino: sessões, planos, biblioteca de exercícios com histórico, evolução de cargas e volume
├── js/work.js            Work: agenda de consultas (dia/semana), pacientes com valor, valor ganho e notas a enviar
├── js/todos.js           Tarefas (Pessoal, PhD, Work) com dia/hora; cada tarefa feita dá uma flor no jardim
├── js/app.js             Navegação entre separadores e ecrã "Hoje"
├── icons/                Ícones para iPhone e Android
└── tools/build-preview.py Gera uma versão de pré-visualização num só ficheiro
```

## Cópia de segurança

Os dados ficam guardados só no telemóvel (IndexedDB). Em **Estatísticas → Cópia de segurança**:
- **Guardar cópia** cria um ficheiro `.json` com todos os dados; no iPhone escolhe "Guardar em Ficheiros" → iCloud Drive.
- **Restaurar** lê esse ficheiro e substitui os dados do telemóvel (útil ao trocar de telemóvel).
- **Exportar resumo diário (CSV)** cria uma tabela por dia para Excel/Numbers.

## Importar receitas

Em **Alimentação → Receitas → Importar** escolhe um ficheiro `.json` de receitas (por exemplo, o das receitas de um ebook).
O ficheiro fica só contigo (guarda-o no iCloud); não faz parte da app nem deste repositório.
Importar o mesmo ficheiro outra vez atualiza as receitas, sem as duplicar.

## Importar dados da WHOOP

Em **Hábitos → WHOOP → Importar ficheiro da WHOOP** escolhe o `.zip` que a WHOOP envia por email
(ou os ficheiros `.csv` lá de dentro). Para o pedir: app WHOOP → More → App Settings → Data Export → Create Export.
Os dados ficam só no telemóvel; importar outra vez atualiza os dias, sem duplicar.
