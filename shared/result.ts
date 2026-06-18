export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string } };

export const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });

export const err = (code: string, message: string): ApiResult<never> => ({
  ok: false,
  error: { code, message },
});
