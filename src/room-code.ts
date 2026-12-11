export const ROOM_CODE_LENGTH = 4;

export function normalizeRoomCode(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const code = value.trim();
  if (code.length === ROOM_CODE_LENGTH && /^[0-9]+$/.test(code)) return code;
}

export function validMatchId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9_-]{1,64}$/i.test(value);
}
