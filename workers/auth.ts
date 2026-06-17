import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "./types";

export class AuthError extends Error {
  constructor(msg = "unauthorized") {
    super(msg);
    this.name = "AuthError";
  }
}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function jwks(teamDomain: string) {
  let set = jwksCache.get(teamDomain);
  if (!set) {
    set = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
    jwksCache.set(teamDomain, set);
  }
  return set;
}

/** Returns the authenticated email or throws AuthError. */
export async function resolveEmail(req: Request, env: Env): Promise<string> {
  if (env.ALLOW_LOCAL_DEV_AUTH === "true") {
    const dev = req.headers.get("X-Dev-Email");
    if (dev) return dev;
  }
  const token = req.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) throw new AuthError();
  try {
    const { payload } = await jwtVerify(token, jwks(env.ACCESS_TEAM_DOMAIN), {
      audience: env.ACCESS_AUD,
    });
    const email = payload.email as string | undefined;
    if (!email) throw new AuthError();
    return email;
  } catch {
    throw new AuthError();
  }
}
