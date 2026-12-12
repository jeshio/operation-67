import { normalizeRoomCode, validMatchId } from './room-code';

type LastRoom = { matchId: string; code: string };

const roomKey = (guestKey: string) => `${guestKey}-last-room`;

export function readLastRoom(storage: Storage | null, guestKey: string): LastRoom | undefined {
  try {
    if (!storage?.getItem(guestKey)) return;
    const saved = JSON.parse(storage.getItem(roomKey(guestKey)) ?? 'null');
    const code = normalizeRoomCode(saved?.code);
    if (code && validMatchId(saved.matchId)) return { matchId: saved.matchId, code };
  } catch { /* Storage is optional. */ }
}

export function rememberRoom(storage: Storage | null, guestKey: string, { matchId, code }: LastRoom) {
  try { storage?.setItem(roomKey(guestKey), JSON.stringify({ matchId, code })); } catch { /* Storage is optional. */ }
}

export function forgetRoom(storage: Storage | null, guestKey: string, matchId: string) {
  try {
    if (readLastRoom(storage, guestKey)?.matchId === matchId) storage?.removeItem(roomKey(guestKey));
  } catch { /* Storage is optional. */ }
}
