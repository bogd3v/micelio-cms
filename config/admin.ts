import type { Core } from '@strapi/strapi'

// An unset optional secret leaves its key out, as Strapi's types require.
const transferToken = (salt: string | undefined) => (salt === undefined ? {} : { salt })
const secrets = (encryptionKey: string | undefined) =>
  encryptionKey === undefined ? {} : { encryptionKey }

// Secrets are required: Strapi refuses to start without them (npm run generate:keys). An unset
// variable gives `''`, which Strapi refuses the same way as the missing value.
const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Admin => ({
  auth: {
    secret: env('ADMIN_JWT_SECRET', ''),
    // Explicit, though it is the default. `secure` stays on Strapi's rule (production
    // over https); the refresh cookie's name is fixed upstream, so it cannot take a
    // `__Host-` prefix (docs/security/asvs.md, V3.3.3).
    cookie: { sameSite: 'lax' },
  },
  apiToken: {
    salt: env('API_TOKEN_SALT', ''),
  },
  transfer: {
    token: transferToken(env('TRANSFER_TOKEN_SALT')),
  },
  secrets: secrets(env('ENCRYPTION_KEY')),
  flags: {
    // Opt-in: the survey posts the admin's answer to Strapi's servers. Telemetry is off
    // through `strapi.telemetryDisabled` in package.json (docs/operate/configure.md).
    nps: env.bool('FLAG_NPS', false),
    promoteEE: env.bool('FLAG_PROMOTE_EE', true),
  },
})

export default config
