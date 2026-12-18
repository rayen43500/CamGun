const env = process.env

export const isProd = env.NODE_ENV === 'production'

if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET manquant ou trop court (32 caractères min). Lancez `npm run setup`.')
}

export const config = {
  port: Number(env.PORT ?? 4000),
  mongoUri: env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/gamecam',
  jwtSecret: env.JWT_SECRET,
  turnUrls: (env.TURN_URLS ?? '').split(',').map((u) => u.trim()).filter(Boolean),
  turnSecret: env.TURN_SECRET ?? '',
  minAge: 13,
  adultAge: 18,
}
