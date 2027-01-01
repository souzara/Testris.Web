const REQUIRED = [
  { name: 'CLOUDFLARE_API_TOKEN', kind: 'secret' },
  { name: 'CLOUDFLARE_ACCOUNT_ID', kind: 'secret' },
  { name: 'CLOUDFLARE_PROJECT_NAME', kind: 'variável' },
] as const;

/** Mensagens sobre o que falta para publicar. Nunca incluem o valor de uma credencial. */
export function missingConfig(env: Record<string, string | undefined>): string[] {
  return REQUIRED.filter(({ name }) => !env[name]?.trim()).map(
    ({ name, kind }) => `Falta configurar ${name} (${kind} do GitHub Actions).`,
  );
}

if (import.meta.main) {
  const missing = missingConfig(process.env);
  if (missing.length > 0) {
    console.error(`${missing.join('\n')}\nVeja "Configuração manual" no README.`);
    process.exitCode = 1;
  } else {
    console.log('Configuração da publicação completa.');
  }
}
