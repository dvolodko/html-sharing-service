function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env variable ${name}`);
  return value;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

export function loadConfig() {
  const isProd = process.env.NODE_ENV === 'production';
  const contentOrigin =
    process.env.CONTENT_ORIGIN || process.env.RENDER_EXTERNAL_URL || 'http://localhost:4000';
  return {
    isProd,
    port: Number(process.env.PORT ?? 4000),
    mongoUri: required('MONGODB_URI'),
    jwtSecret: required('JWT_SECRET'),
    contentTokenSecret: required('CONTENT_TOKEN_SECRET'),
    passwordEncryptionKey: process.env.PASSWORD_ENCRYPTION_KEY || required('CONTENT_TOKEN_SECRET'),
    appOrigin: trimSlash(process.env.APP_ORIGIN || 'http://localhost:5173'),
    contentOrigin: trimSlash(contentOrigin),
    maxUploadBytes: Math.round(Number(process.env.MAX_UPLOAD_MB ?? 4) * 1024 * 1024),
  };
}

export type Config = ReturnType<typeof loadConfig>;

let current: Config | null = null;

export function config(): Config {
  if (!current) current = loadConfig();
  return current;
}

/** Used by tests to re-read env. */
export function resetConfig() {
  current = null;
}
