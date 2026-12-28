import 'dotenv/config';

const env = process.env;

export const config = {
  databaseUrl: env.DATABASE_URL ?? 'postgres://yarnflow:yarnflow@localhost:5432/yarnflow',
  jwtSecret: jwtSecret(),
  jwtExpiresIn: env.JWT_EXPIRES_IN ?? '12h',
  port: Number(env.PORT ?? 4000),
  host: env.HOST ?? '0.0.0.0',
  corsOrigin: (env.CORS_ORIGIN ?? 'http://localhost:5173').split(',').map((s) => s.trim()),
  isTest: env.NODE_ENV === 'test',
  /** behind the deploy's Caddy (TRUST_PROXY=1): X-Forwarded-For is believed only from a proxy on the private network */
  trustProxy: env.TRUST_PROXY === '1' ? 'loopback,linklocal,uniquelocal' : false,
  /** where uploaded documents are kept (the deploy keeps it on its own disk volume) */
  uploadDir: env.UPLOAD_DIR ?? (env.NODE_ENV === 'test' ? '/tmp/yarnflow-test-uploads' : './uploads')
};

/**
 * The key that signs every sign-in. In production a missing, default or short key would let anyone make a valid
 * sign-in, so the server refuses to start without a proper one (deploy/setup.sh makes a random 48-character key).
 */
function jwtSecret() {
  const s = env.JWT_SECRET;
  if (env.NODE_ENV === 'production' && (!s || s.length < 32 || s === 'dev-only-secret-change-me')) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters (see deploy/setup.sh)');
  }
  return s ?? 'dev-only-secret-change-me';
}
