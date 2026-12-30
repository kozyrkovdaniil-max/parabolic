/**
 * The app's database: expo-sqlite built with SQLCipher (app.json plugin), keyed with 32 random bytes held in
 * the Keychain / Android Keystore via expo-secure-store. The key never leaves secure storage except to open the file.
 * If the build has no SQLCipher, this refuses to open rather than write health data in the clear.
 */
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import type { SqlDriver } from '@parabolic/database';
import type { Openable } from '@/state/persistence';
import { timedAsync } from '@/state/marks';

const FILE = 'parabolic.db';
const KEY_NAME = 'parabolic.db.key';
/** The file in use, when it is not `FILE` (see `openEncryptedDatabase`). */
const FILE_NAME = 'parabolic.db.file';

export class NotEncryptedError extends Error {
  constructor() { super('This build has no SQLCipher, so nothing is saved.'); this.name = 'NotEncryptedError'; }
}

const SECURE = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

/** The key, and whether it was made just now (there was none). A read error throws; it never makes a new key. */
async function databaseKey(): Promise<{ key: string; created: boolean }> {
  const stored = await SecureStore.getItemAsync(KEY_NAME);
  if (stored) return { key: stored, created: false };
  const key = Array.from(getRandomBytes(32), b => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, key, SECURE);
  return { key, created: true };
}

function driver(db: SQLiteDatabase): Openable {
  const self: Openable = {
    close: () => db.closeAsync(),
    exec: sql => db.execAsync(sql),
    run: async (sql, params = []) => { await db.runAsync(sql, params); },
    all: <T,>(sql: string, params: (string | number | null)[] = []) => db.getAllAsync<T>(sql, params),
    // Not the exclusive variant: that opens a second connection, which would not carry the key. Writes are already
    // serialised by the persistence queue, so nothing else runs inside the transaction.
    transaction: work => timedAsync('db.transaction', () => db.withTransactionAsync(() => work(self))),
  };
  return self;
}

/**
 * Opens the database. A new key that cannot read the existing file means the file came from somewhere the key did not
 * (a restored phone: Keystore keys are never restored). That file can never be read again, so a fresh file is started
 * under a new name and remembered; the old one is left untouched rather than deleted on a guess.
 */
export async function openEncryptedDatabase(): Promise<Openable> {
  const { key, created } = await databaseKey();
  const file = (await SecureStore.getItemAsync(FILE_NAME)) ?? FILE;
  try {
    return await timedAsync('db.open', () => open(file, key));
  } catch (e) {
    if (!created || e instanceof NotEncryptedError) throw e;
    const fresh = `parabolic-${Date.now()}.db`;
    const db = await open(fresh, key);
    await SecureStore.setItemAsync(FILE_NAME, fresh, SECURE);
    return db;
  }
}

async function open(file: string, key: string): Promise<Openable> {
  const db = await openDatabaseAsync(file);
  try {
    // The key must be the first statement on the connection. It is hex from our own generator, never input.
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    const cipher = await db.getAllAsync<{ cipher_version?: string }>('PRAGMA cipher_version');
    if (!cipher[0]?.cipher_version) throw new NotEncryptedError();
    // Fails here, not later, when the key does not match the file.
    await db.getAllAsync('SELECT count(*) FROM sqlite_master');
    return driver(db);
  } catch (e) {
    await db.closeAsync().catch(() => undefined);
    throw e;
  }
}

/** Assistants were removed in PAR-180. A phone that had one connected still holds its address and key: delete them. */
export async function forgetAssistantKey(): Promise<void> {
  await SecureStore.deleteItemAsync('parabolic.assistant').catch(() => undefined); // tried again at the next launch
}
