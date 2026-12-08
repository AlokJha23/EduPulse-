// Zero-API Browser-Native Web Crypto AES-256-GCM Vault Engine for .academiq Backup & Device-Transfer Files

export interface VaultStatsPreview {
  schools: number;
  teachers: number;
  students: number;
  classes: number;
  tests: number;
  marks: number;
  attendance: number;
  materials: number;
}

export interface AcademiqVaultFile {
  magic: 'ACADEMIQ_VAULT_V1';
  version: 1;
  created_at: string;
  platform: 'Academiq';
  stats_preview: VaultStatsPreview;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  checksum: string;
}

export interface VaultSnapshotPayload {
  schema_version: 1;
  exported_at: string;
  source: 'server' | 'offline' | 'merged';
  db: Record<string, any>;
  local_extras?: Record<string, string>;
}

const PBKDF2_ITERATIONS = 120_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltCopy.buffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export function computeVaultStatsPreview(db: Record<string, any>): VaultStatsPreview {
  const teachers = Array.isArray(db?.teachers) ? db.teachers : [];
  const schoolIds = new Set(teachers.map((t: any) => t.academy_id || t.id).filter(Boolean));
  return {
    schools: schoolIds.size,
    teachers: teachers.length,
    students: Array.isArray(db?.students) ? db.students.length : 0,
    classes: Array.isArray(db?.classes) ? db.classes.length : 0,
    tests: Array.isArray(db?.tests) ? db.tests.length : 0,
    marks: Array.isArray(db?.marks) ? db.marks.length : 0,
    attendance: Array.isArray(db?.attendance) ? db.attendance.length : 0,
    materials: Array.isArray(db?.materials) ? db.materials.length : 0,
  };
}

export async function encryptAcademiqVault(
  payload: VaultSnapshotPayload,
  passphrase: string
): Promise<AcademiqVaultFile> {
  if (!passphrase || passphrase.trim().length < 4) {
    throw new Error('Vault passphrase must be at least 4 characters long.');
  }
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this browser context.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(passphrase, salt);

  const plaintextJson = JSON.stringify(payload);
  const plaintextBytes = new TextEncoder().encode(plaintextJson);
  const checksum = await sha256Hex(plaintextBytes);

  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    plaintextBytes
  );

  return {
    magic: 'ACADEMIQ_VAULT_V1',
    version: 1,
    created_at: payload.exported_at || new Date().toISOString(),
    platform: 'Academiq',
    stats_preview: computeVaultStatsPreview(payload.db),
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuf)),
    checksum,
  };
}

export function parseAcademiqVaultEnvelope(rawText: string): AcademiqVaultFile {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Selected file is not a valid .academiq vault archive.');
  }

  if (
    !parsed ||
    parsed.magic !== 'ACADEMIQ_VAULT_V1' ||
    typeof parsed.salt !== 'string' ||
    typeof parsed.iv !== 'string' ||
    typeof parsed.ciphertext !== 'string'
  ) {
    throw new Error('Unsupported or corrupted .academiq vault header.');
  }
  return parsed as AcademiqVaultFile;
}

export async function decryptAcademiqVault(
  vault: AcademiqVaultFile,
  passphrase: string
): Promise<VaultSnapshotPayload> {
  if (!passphrase) {
    throw new Error('Please enter the vault passphrase to unlock this file.');
  }
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this browser context.');
  }

  const salt = base64ToBytes(vault.salt);
  const iv = base64ToBytes(vault.iv);
  const cipherBytes = base64ToBytes(vault.ciphertext);
  const aesKey = await deriveAesKey(passphrase, salt);

  let decryptedBuf: ArrayBuffer;
  try {
    const cipherCopy = new Uint8Array(cipherBytes.byteLength);
    cipherCopy.set(cipherBytes);
    const ivCopy = new Uint8Array(iv.byteLength);
    ivCopy.set(iv);
    decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivCopy },
      aesKey,
      cipherCopy.buffer
    );
  } catch {
    throw new Error('Incorrect passphrase or tampered .academiq vault file.');
  }

  const decryptedBytes = new Uint8Array(decryptedBuf);
  if (vault.checksum) {
    const actualChecksum = await sha256Hex(decryptedBytes);
    if (actualChecksum !== vault.checksum) {
      throw new Error('Vault integrity checksum verification failed.');
    }
  }

  const jsonStr = new TextDecoder().decode(decryptedBytes);
  const payload = JSON.parse(jsonStr) as VaultSnapshotPayload;
  if (!payload || typeof payload.db !== 'object' || payload.db === null) {
    throw new Error('Decrypted vault payload is missing database collections.');
  }
  return payload;
}
