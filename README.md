# Testris.Web

Jogo de blocos para navegador, feito em TypeScript, Vite e Canvas, sem framework. Os testes usam Vitest.

## Como rodar

O projeto usa o **Node 24.24.0**, fixado em [`.nvmrc`](.nvmrc). O mínimo aceito é o 22.18.

| Comando | O que faz |
| --- | --- |
| `npm ci` | Instala as dependências nas versões do `package-lock.json` |
| `npm run dev` | Serve a página para desenvolvimento |
| `npm run build` | Verifica os tipos e gera o site em `dist` |
| `npm run preview` | Serve localmente o site já compilado |
| `npm test` | Roda os testes, sem navegador |

## Estrutura

- `src/rules`: regras do jogo. Não depende do desenho, do Canvas nem da página.
- `src/render`: desenho no Canvas.
- `src/main.ts`: liga as regras e o desenho à página.

## Publicação

Cada envio (push) em uma branch dispara o workflow [`Publicação`](.github/workflows/publish.yml), que testa e compila o projeto, nesta ordem.

- Na `main`, se os testes e o build passarem, o site é publicado no GitHub Pages: <https://souzara.github.io/Testris.Web/>. Se algum falhar, o site continua como estava.
- As outras branches só testam e compilam. Para ver uma delas antes do merge, rode o projeto localmente.
- Tags não disparam o workflow.

**Onde encontrar o link:** no GitHub, abra **Actions**, escolha a execução da `main` e veja o resumo (**Summary**).

Um novo envio cancela a execução anterior da mesma branch. Executar de novo uma execução antiga da `main` publica a versão antiga.

## Configuração manual

Feita uma única vez, pelo responsável, de preferência antes do primeiro envio à `main`. Não há token nem credencial para cadastrar.

1. No repositório, abra **Settings > Pages**.
2. Em **Build and deployment > Source**, escolha **GitHub Actions**.

Sem isso, os testes e o build rodam, mas a publicação falha. Depois de configurar, execute de novo a última execução da `main` em **Actions**.

No plano gratuito do GitHub, o Pages exige que o repositório seja público.
