import { describe, expect, test } from 'vitest';
import { deployName, previewName } from './preview-name';

describe('previewName', () => {
  test.each([
    'feature/740-criar-o-projeto-e-publica-lo-automaticamente',
    'a/b',
    'Correção/Ação_Nº1',
    '--a--',
    '日本語',
    `${'a'.repeat(18)}/b`,
  ])('gera um nome válido para %s', (branch) => {
    const name = previewName(branch);
    expect(name.length).toBeLessThanOrEqual(28);
    expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  test('é sempre igual para a mesma branch', () => {
    // Valor fixo: se mudar, os links já divulgados mudam junto.
    expect(previewName('a/b')).toBe('a-b-c14cddc0');
    expect(previewName('a/b')).toBe(previewName('a/b'));
  });

  test.each([
    ['a/b', 'a-b'],
    ['feature/Login', 'feature/login'],
    [`feature/${'x'.repeat(60)}-1`, `feature/${'x'.repeat(60)}-2`],
  ])('não repete o nome entre %s e %s', (first, second) => {
    expect(previewName(first)).not.toBe(previewName(second));
  });
});

describe('deployName', () => {
  test('só a main exata vai para o site principal', () => {
    expect(deployName('main')).toBe('main');
    expect(deployName('Main')).toBe(previewName('Main'));
    expect(deployName('Main')).not.toBe('main');
    expect(deployName('feature/main')).toBe(previewName('feature/main'));
  });
});
