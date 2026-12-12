// Which eye network the app runs, in words: shown in Collect and How it works
// (a screenshot says which model was on the phone) and written into every
// recording.
import { Gaze, type EyeNetworkInfo } from 'react-native-gaze';

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** Once per app run: the first call may load the network. */
let cached: EyeNetworkInfo | null | undefined;
export function eyeNetwork(): EyeNetworkInfo | null {
  if (cached === undefined) cached = Gaze.eyeNetwork();
  return cached;
}

/** "Eye network ft-v8 · 69 sessions · shipped Dec 12 · 3f2a9c01d4e7". */
export function eyeNetworkLabel(info = eyeNetwork()): string | null {
  if (!info) return null;
  const parts = [`Eye network ${info.name}`];
  if (info.sessions != null) parts.push(`${info.sessions} sessions`);
  const m = info.shipped?.match(/^\d{4}-(\d{2})-(\d{2})/);
  if (m) parts.push(`shipped ${MONTHS[Number(m[1]) - 1]} ${Number(m[2])}`);
  if (info.net) parts.push(info.net);
  if (info.source === 'documents') parts.push('research copy');
  return parts.join(' · ');
}
