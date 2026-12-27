const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const { badRequest } = require('./errors');

const MAX_PHOTO_BYTES = Number(process.env.MAX_PHOTO_BYTES || 5 * 1024 * 1024); // 5 MB
const MIN_PHOTO_DIM = 200;
const MAX_PHOTO_DIM = 4096;
const OUTPUT_MAX_DIM = 1024;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const PHOTO_KEY_PREFIX = 'photo:';
const OBJECT_KEY_REGEX = /^[a-f0-9]{48}\.webp$/;
const PHOTO_URL_TTL_SECONDS = Number(process.env.PHOTO_URL_TTL_SECONDS || 300);

// Ephemeral fallback CSPRNG secret for local dev if PHOTO_SIGNING_SECRET is omitted.
const FALLBACK_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret() {
  return (process.env.PHOTO_SIGNING_SECRET || '').trim() || FALLBACK_SIGNING_SECRET;
}

function getStorageDir() {
  const configured = (process.env.PRIVATE_STORAGE_DIR || '').trim();
  if (configured) return path.resolve(configured);
  return path.resolve(__dirname, '..', '..', '.private-storage', 'photos');
}

function ensureStorageDir() {
  const dir = getStorageDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function isPrivatePhotoKey(avatarUrl) {
  return typeof avatarUrl === 'string' && avatarUrl.startsWith(PHOTO_KEY_PREFIX);
}

function extractObjectKey(avatarUrl) {
  if (!isPrivatePhotoKey(avatarUrl)) return null;
  const key = avatarUrl.slice(PHOTO_KEY_PREFIX.length).trim();
  return OBJECT_KEY_REGEX.test(key) ? key : null;
}

function isValidObjectKey(key) {
  return typeof key === 'string' && OBJECT_KEY_REGEX.test(key);
}

function resolveSafeFilePath(objectKey) {
  if (!isValidObjectKey(objectKey)) {
    throw badRequest('Invalid photo key');
  }
  const baseDir = ensureStorageDir();
  const resolved = path.resolve(baseDir, objectKey);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw badRequest('Invalid photo path');
  }
  return resolved;
}

/**
 * Validates actual image content (magic bytes + decoded format), enforces byte
 * and dimension limits, strips ALL EXIF/GPS/XMP metadata, and re-encodes to WebP.
 */
async function processAndValidatePhoto(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw badRequest('Please provide a valid image file.');
  }
  if (buffer.length > MAX_PHOTO_BYTES) {
    throw badRequest(`Photo must be smaller than ${Math.round(MAX_PHOTO_BYTES / (1024 * 1024))} MB.`);
  }

  let metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: MAX_PHOTO_DIM * MAX_PHOTO_DIM }).metadata();
  } catch {
    throw badRequest('Uploaded file is not a valid image.');
  }

  if (!metadata || !ALLOWED_FORMATS.has(metadata.format)) {
    throw badRequest('Unsupported image format. Please use JPEG, PNG, or WebP.');
  }

  const width = Number(metadata.width || 0);
  const height = Number(metadata.height || 0);
  if (width < MIN_PHOTO_DIM || height < MIN_PHOTO_DIM) {
    throw badRequest(`Photo resolution is too small (minimum ${MIN_PHOTO_DIM}x${MIN_PHOTO_DIM} px).`);
  }
  if (width > MAX_PHOTO_DIM || height > MAX_PHOTO_DIM) {
    throw badRequest(`Photo resolution is too large (maximum ${MAX_PHOTO_DIM}x${MAX_PHOTO_DIM} px).`);
  }

  // Re-encoding WITHOUT .withMetadata() strips all EXIF, GPS, IPTC, and XMP data.
  const sanitizedBuffer = await sharp(buffer)
    .rotate() // honors EXIF orientation before stripping metadata
    .resize({ width: OUTPUT_MAX_DIM, height: OUTPUT_MAX_DIM, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer();

  return sanitizedBuffer;
}

async function savePrivatePhoto(buffer) {
  const sanitized = await processAndValidatePhoto(buffer);
  const objectKey = `${crypto.randomBytes(24).toString('hex')}.webp`;
  const filePath = resolveSafeFilePath(objectKey);
  await fs.promises.writeFile(filePath, sanitized, { mode: 0o600 });
  return {
    objectKey,
    storedValue: `${PHOTO_KEY_PREFIX}${objectKey}`,
    sizeBytes: sanitized.length,
  };
}

async function readPrivatePhoto(objectKey) {
  const filePath = resolveSafeFilePath(objectKey);
  return fs.promises.readFile(filePath);
}

async function deletePrivatePhoto(avatarUrl) {
  const objectKey = extractObjectKey(avatarUrl);
  if (!objectKey) return false;
  try {
    const filePath = resolveSafeFilePath(objectKey);
    await fs.promises.unlink(filePath);
    return true;
  } catch (err) {
    if (err && err.code === 'ENOENT') return false;
    return false;
  }
}

function signPhotoAccess(objectKey, expSec) {
  return crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${objectKey}:${expSec}`)
    .digest('hex');
}

function createSignedPhotoUrl(avatarUrl, ttlSeconds = PHOTO_URL_TTL_SECONDS) {
  if (!avatarUrl || typeof avatarUrl !== 'string') return null;
  if (avatarUrl.startsWith('https://')) return avatarUrl;
  const objectKey = extractObjectKey(avatarUrl);
  if (!objectKey) return null;
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = signPhotoAccess(objectKey, exp);
  return `/api/v1/profile/photo/file/${objectKey}?exp=${exp}&sig=${sig}`;
}

function verifyPhotoSignature(objectKey, expParam, sigParam) {
  if (!isValidObjectKey(objectKey)) return false;
  const exp = Number(expParam);
  if (!Number.isInteger(exp) || exp <= Math.floor(Date.now() / 1000)) return false;
  if (typeof sigParam !== 'string' || !/^[a-f0-9]{64}$/.test(sigParam)) return false;
  const expected = signPhotoAccess(objectKey, exp);
  try {
    return crypto.timingSafeEqual(Buffer.from(sigParam, 'utf8'), Buffer.from(expected, 'utf8'));
  } catch {
    return false;
  }
}

function resolvePublicAvatarUrl(profile) {
  if (!profile || !profile.showAvatar || !profile.avatarUrl) return null;
  return createSignedPhotoUrl(profile.avatarUrl);
}

function resolveOwnerAvatarUrl(profile) {
  if (!profile || !profile.avatarUrl) return null;
  return createSignedPhotoUrl(profile.avatarUrl);
}

module.exports = {
  MAX_PHOTO_BYTES,
  MIN_PHOTO_DIM,
  MAX_PHOTO_DIM,
  PHOTO_KEY_PREFIX,
  PHOTO_URL_TTL_SECONDS,
  isPrivatePhotoKey,
  extractObjectKey,
  isValidObjectKey,
  processAndValidatePhoto,
  savePrivatePhoto,
  readPrivatePhoto,
  deletePrivatePhoto,
  createSignedPhotoUrl,
  verifyPhotoSignature,
  resolvePublicAvatarUrl,
  resolveOwnerAvatarUrl,
};
