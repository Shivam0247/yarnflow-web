/**
 * Where the phone is, for a visit being logged (Sales app): asked only then, never in the background. A visit is
 * saved without it when the user says no, location is off, or no fix comes within a few seconds.
 */
import * as Location from 'expo-location';

export type Here = { lat: number; lng: number };

export async function here(timeoutMs = 8000): Promise<Here | null> {
  try {
    const p = await Location.requestForegroundPermissionsAsync();
    if (p.status !== 'granted') return null;
    // a fix from the last few minutes is good enough (and instant); else one now, within the time allowed
    const last = await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000, requiredAccuracy: 200 }).catch(() => null);
    const pos = last ?? await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((r) => setTimeout(() => r(null), timeoutMs))
    ]);
    return pos ? { lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lng: Math.round(pos.coords.longitude * 1e6) / 1e6 } : null;
  } catch {
    return null;
  }
}
