/** Maps Neon Auth / Better Auth error codes to Mongolian UI text. Logic branches on `code`, never on `message`. */
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Имэйл эсвэл нууц үг буруу байна.",
  USER_ALREADY_EXISTS: "Энэ имэйлээр бүртгэл аль хэдийн үүссэн байна.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Энэ имэйлээр бүртгэл аль хэдийн үүссэн байна.",
  PASSWORD_TOO_SHORT: "Нууц үг хамгийн багадаа 8 тэмдэгт байх ёстой.",
  PASSWORD_TOO_LONG: "Нууц үг хэт урт байна.",
  INVALID_EMAIL: "Имэйл хаяг буруу байна.",
  INVALID_OTP: "Баталгаажуулах код буруу байна.",
  OTP_EXPIRED: "Кодны хугацаа дууссан. Шинэ код авна уу.",
  TOO_MANY_ATTEMPTS: "Хэт олон оролдлого хийлээ. Түр хүлээгээд дахин оролдоно уу.",
  EMAIL_NOT_VERIFIED: "Имэйл хаягаа баталгаажуулна уу.",
};

export const GENERIC_AUTH_ERROR = "Алдаа гарлаа. Дахин оролдоно уу.";

type MaybeAuthError = { code?: unknown; status?: unknown; error?: { code?: unknown } | null } | null | undefined;

export function authErrorMessage(err: unknown): string {
  const e = err as MaybeAuthError;
  const code =
    (typeof e?.error?.code === "string" && e.error.code) || (typeof e?.code === "string" && e.code) || "";
  if (code && MESSAGES[code]) return MESSAGES[code];
  if (e?.status === 429) return MESSAGES.TOO_MANY_ATTEMPTS;
  return GENERIC_AUTH_ERROR;
}

/** Better Auth clients may return `{ error }` or throw; normalise to a thrown error. */
export function unwrap<T extends { error?: unknown }>(result: T): T {
  if (result && result.error) throw result.error;
  return result;
}
