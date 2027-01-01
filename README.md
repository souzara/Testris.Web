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
- `scripts`: scripts usados na publicação.

## Publicação

Cada envio (push) em uma branch dispara o workflow [`Publicação`](.github/workflows/publish.yml), que testa, compila e envia o site pronto ao Cloudflare Pages, nesta ordem. Se os testes ou o build falharem, nada é publicado. Tags não publicam.

- A `main` atualiza o site principal.
- As outras branches publicam só a própria prévia, sem alterar o site principal.

**Onde encontrar o link:** no GitHub, abra **Actions**, escolha a execução da branch e veja o resumo (**Summary**). O link da prévia é fixo: a cada novo envio, mostra a versão mais recente.

O link usa um nome de até 28 caracteres, com um sufixo calculado a partir do nome original da branch, para que nomes parecidos não dividam o mesmo endereço. Para ver o nome de uma branch:

```sh
node scripts/preview-name.ts minha/branch
```

Bom saber:

- As prévias ficam abertas a quem tiver o link e não são apagadas junto com a branch.
- Um novo envio cancela a execução anterior da mesma branch. O GitHub ignora maiúsculas nesse controle: se duas branches que só diferem por maiúsculas receberem envios ao mesmo tempo, uma execução cancela a outra. Os links continuam separados; basta executar de novo a que foi cancelada.
- Executar de novo uma execução antiga publica a versão antiga.

## Configuração manual

Feita uma única vez, pelo responsável. Sem ela, os testes e o build rodam, e a publicação falha dizendo o que falta. Nunca grave credenciais no repositório.

### 1. Criar o projeto no Cloudflare

Crie o projeto em Direct Upload, com a `main` como branch de produção. **Não conecte o repositório ao Cloudflare**: ele publicaria sem passar pelos testes.

```sh
npx wrangler@4.177.0 login
npx wrangler@4.177.0 pages project create NOME-DO-PROJETO --production-branch main
```

O Wrangler exige o Node 22.19 ou mais recente; a versão do `.nvmrc` atende.

### 2. Criar o token

1. No painel do Cloudflare, abra **My Profile > API Tokens > Create Token > Create Custom Token**.
2. Em **Permissions**, adicione só **Account > Cloudflare Pages > Edit**.
3. Em **Account Resources**, selecione só a conta do projeto.
4. Crie o token e copie o valor, que aparece uma única vez.

Anote também o **Account ID**, exibido em **Workers & Pages** no painel.

### 3. Cadastrar no GitHub

No repositório, abra **Settings > Secrets and variables > Actions**:

| Nome | Aba | Valor |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | Secrets | Token criado no passo 2 |
| `CLOUDFLARE_ACCOUNT_ID` | Secrets | Account ID do Cloudflare |
| `CLOUDFLARE_PROJECT_NAME` | Variables | Nome do projeto criado no passo 1 |

Depois, faça um envio em qualquer branch ou execute de novo a última execução em **Actions**.

Para conferir localmente se as três variáveis de ambiente estão definidas, sem exibir os valores:

```sh
node scripts/check-deploy-config.ts
```
