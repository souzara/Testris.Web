import { expect, test } from 'vitest';
import { missingConfig } from './check-deploy-config';

const complete = {
  CLOUDFLARE_API_TOKEN: 'token-de-teste',
  CLOUDFLARE_ACCOUNT_ID: 'conta-de-teste',
  CLOUDFLARE_PROJECT_NAME: 'projeto-de-teste',
};

test('não aponta nada quando tudo está configurado', () => {
  expect(missingConfig(complete)).toEqual([]);
});

test.each(Object.keys(complete))('aponta só %s quando falta, sem exibir valores', (name) => {
  // O GitHub Actions entrega um secret inexistente como texto vazio.
  for (const value of [undefined, '', '  ']) {
    const messages = missingConfig({ ...complete, [name]: value });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(name);
    expect(messages[0]).not.toContain('de-teste');
  }
});

test('aponta todos os itens que faltam', () => {
  expect(missingConfig({})).toHaveLength(3);
});
