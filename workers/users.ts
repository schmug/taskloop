import type { Env } from "./types";
import { newId } from "../shared/ids";
import { nowSec } from "../shared/time";

export interface User {
  id: string;
  email: string;
}

export async function resolveUser(env: Env, email: string): Promise<User> {
  const existing = await env.DB.prepare("SELECT id, email FROM users WHERE email = ?")
    .bind(email)
    .first<User>();
  if (existing) return existing;

  const id = newId();
  await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, email, email.split("@")[0], nowSec())
    .run();
  return { id, email };
}
