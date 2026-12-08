// Live chat through Tidio (free plan; the support team answers in the Tidio phone app or dashboard).
// Switched on by one public environment variable, NEXT_PUBLIC_TIDIO_PUBLIC_KEY: the part of Tidio's embed code
// //code.tidio.co/PUBLIC_KEY.js (Tidio → Settings → Installation). It is public (it appears in every page), not a secret.

export type TidioConfig = { publicKey: string };
/**
 * What the support team sees for a signed-in member: name and email only. No member id (`distinct_id`) is sent:
 * Tidio refused to start at all for at least one member's id (2026-12-09), so the chat never opened for them.
 * Tidio keeps a member's chats together by email.
 */
export type ChatVisitor = { name: string; email?: string };

const PUBLIC_KEY = /^[a-z0-9]{20,64}$/;
const FROM_EMBED = /code\.tidio\.co\/([a-z0-9]{20,64})\.js/;

/** The Tidio key when it is set and well-formed (the whole embed code is accepted too); otherwise null (chat off). */
export function tidioConfig(value: string | undefined): TidioConfig | null {
  const v = value?.trim() ?? '';
  const key = PUBLIC_KEY.test(v) ? v : FROM_EMBED.exec(v)?.[1];
  return key ? { publicKey: key } : null;
}

/** Reads the key from the environment (inlined at build time). */
export function tidioConfigFromEnv(): TidioConfig | null {
  return tidioConfig(process.env.NEXT_PUBLIC_TIDIO_PUBLIC_KEY);
}

export function tidioScriptUrl({ publicKey }: TidioConfig): string {
  return `https://code.tidio.co/${publicKey}.js`;
}

/** Pages where the chat bubble would get in the way (the full-screen meeting slides). */
export function chatHiddenOn(pathname: string): boolean {
  return pathname === '/present' || pathname.startsWith('/present/');
}

/** Name and email shown to the support team for a signed-in member (see ChatVisitor). */
export function chatVisitor(
  userId: string | null,
  profile: { first_name: string | null; last_name: string | null } | null,
  email: string | null,
): ChatVisitor | undefined {
  if (!userId || !profile) return undefined;
  const name = [profile.first_name, profile.last_name]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(' ');
  if (!name) return undefined;
  return email ? { name, email } : { name };
}

/**
 * Tidio keeps its state in localStorage under `tidio_state_<key>` (and `tidio_state_<key>_…`). A browser that once
 * sent a member id still has that id in there, and Tidio goes on refusing to start with it even after the site stops
 * sending it. True when the saved state carries a member id and should be cleared before the widget loads.
 */
export function tidioStateHasMemberId(saved: string | null): boolean {
  if (!saved) return false;
  try {
    const state = JSON.parse(saved) as { visitor?: { distinct_id?: unknown } | null; tidioIdentifyData?: { distinct_id?: unknown } | null };
    return Boolean(state?.visitor?.distinct_id || state?.tidioIdentifyData?.distinct_id);
  } catch {
    return false;
  }
}

/** Removes Tidio's saved state for this key when it carries a member id (see tidioStateHasMemberId). */
export function clearStaleTidioState(storage: Storage, publicKey: string): boolean {
  const prefix = `tidio_state_${publicKey}`;
  if (!tidioStateHasMemberId(storage.getItem(prefix))) return false;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && (k === prefix || k.startsWith(`${prefix}_`))) keys.push(k);
  }
  keys.forEach((k) => storage.removeItem(k));
  return true;
}
