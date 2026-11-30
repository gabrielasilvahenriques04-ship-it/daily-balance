# Daily Balance — Etapa 1 (protótipo visual + dashboard)

```
daily-balance/
├── index.html            Página principal (esqueleto + navegação inferior)
├── manifest.webmanifest  "Bilhete de identidade" da app (nome, cores, ícones) → permite instalar
├── sw.js                 Service worker: guarda a app no telemóvel para abrir sem internet
├── css/styles.css        Todo o visual (cores, tipografia, cartões, anéis)
├── js/storage.js         Camada de dados (única porta de acesso aos dados; preparada para cloud)
├── js/calc.js            Cálculos: macros proporcionais aos gramas, 4/4/9 kcal, % energia, volume de treino
├── js/demo-data.js       Dados de exemplo (só para o protótipo; serão removidos)
├── js/ui.js              Componentes visuais: anéis, barras, datas e números em pt-PT
├── js/app.js             Navegação entre separadores e ecrã "Hoje"
├── icons/                Ícones para iPhone e Android
└── tools/build-preview.py Gera uma versão de pré-visualização num só ficheiro
```
