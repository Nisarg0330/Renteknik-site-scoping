// Hermes has no Web Crypto. ulid (@renteknik/domain ids) needs crypto.getRandomValues at load time,
// so this must be the first import in index.ts.
import { getRandomValues } from 'expo-crypto';

const g = globalThis as { crypto?: Partial<Crypto> };
g.crypto ??= {};
g.crypto.getRandomValues ??= getRandomValues as Crypto['getRandomValues'];
