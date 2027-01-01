import { createHash } from 'node:crypto';

const PRODUCTION_BRANCH = 'main';
// O Cloudflare Pages corta o endereço da prévia em 28 caracteres.
const MAX_LENGTH = 28;
const HASH_LENGTH = 8;

/**
 * Nome da prévia de uma branch. O sufixo vem do nome original, para que branches
 * que ficariam iguais depois da limpeza (`a/b` e `a-b`, `X` e `x`) não dividam o link.
 */
export function previewName(branch: string): string {
  const hash = createHash('sha256').update(branch).digest('hex').slice(0, HASH_LENGTH);
  const slug = branch
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-/, '')
    .slice(0, MAX_LENGTH - HASH_LENGTH - 1)
    .replace(/-$/, '');
  return `${slug || 'previa'}-${hash}`;
}

/**
 * Nome usado na publicação: só a `main` exata vai para o site principal. A comparação
 * fica aqui porque a do GitHub Actions ignora maiúsculas e trataria `Main` como `main`.
 */
export function deployName(branch: string): string {
  return branch === PRODUCTION_BRANCH ? PRODUCTION_BRANCH : previewName(branch);
}

if (import.meta.main) {
  const branch = process.argv[2];
  if (branch) {
    console.log(deployName(branch));
  } else {
    console.error('Informe o nome da branch: node scripts/preview-name.ts <branch>');
    process.exitCode = 1;
  }
}
