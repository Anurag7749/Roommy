import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const app = require('../src/app');
const photoStorage = require('../src/lib/photoStorage');

async function makeJpegWithExif(width = 400, height = 400) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 60, g: 120, b: 200 } },
  })
    .withExif({
      IFD0: { Make: 'TestCamera', Model: 'GPS-Phone' },
    })
    .jpeg({ quality: 90 })
    .toBuffer();
}

describe('Stage 4: Live Camera Photo Security & Private Storage', () => {
  let tempDir;

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'roommy-photo-test-'));
    process.env.PRIVATE_STORAGE_DIR = tempDir;
    process.env.PHOTO_SIGNING_SECRET = 'test-photo-signing-secret-1234567890';
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    delete process.env.PRIVATE_STORAGE_DIR;
  });

  it('rejects non-image spoofed content, tiny images, and oversized buffers', async () => {
    await expect(photoStorage.processAndValidatePhoto(Buffer.from('<html>xss</html>'))).rejects.toMatchObject({
      status: 400,
    });

    const tiny = await makeJpegWithExif(80, 80);
    await expect(photoStorage.processAndValidatePhoto(tiny)).rejects.toMatchObject({
      status: 400,
    });

    const tooLarge = Buffer.alloc(photoStorage.MAX_PHOTO_BYTES + 10);
    await expect(photoStorage.processAndValidatePhoto(tooLarge)).rejects.toMatchObject({
      status: 400,
    });
  });

  it('validates real image, re-encodes to WebP, and strips EXIF/GPS metadata', async () => {
    const withExif = await makeJpegWithExif(600, 600);
    const beforeMeta = await sharp(withExif).metadata();
    expect(beforeMeta.exif).toBeTruthy();

    const sanitized = await photoStorage.processAndValidatePhoto(withExif);
    const afterMeta = await sharp(sanitized).metadata();
    expect(afterMeta.format).toBe('webp');
    expect(afterMeta.exif).toBeUndefined();
    expect(afterMeta.icc).toBeUndefined();
    expect(afterMeta.xmp).toBeUndefined();
  });

  it('saves under random opaque key, signs short-lived URLs, rejects tampered/expired signatures, and deletes cleanly', async () => {
    const jpeg = await makeJpegWithExif(400, 400);
    const saved = await photoStorage.savePrivatePhoto(jpeg);
    expect(saved.objectKey).toMatch(/^[a-f0-9]{48}\.webp$/);
    expect(saved.storedValue).toBe(`photo:${saved.objectKey}`);

    const signedUrl = photoStorage.createSignedPhotoUrl(saved.storedValue, 120);
    expect(signedUrl).toContain(`/api/v1/profile/photo/file/${saved.objectKey}`);

    const parsed = new URL(`http://localhost${signedUrl}`);
    const exp = parsed.searchParams.get('exp');
    const sig = parsed.searchParams.get('sig');
    expect(photoStorage.verifyPhotoSignature(saved.objectKey, exp, sig)).toBe(true);
    expect(photoStorage.verifyPhotoSignature(saved.objectKey, exp, '0'.repeat(64))).toBe(false);
    expect(photoStorage.verifyPhotoSignature(saved.objectKey, String(Math.floor(Date.now() / 1000) - 10), sig)).toBe(false);
    expect(photoStorage.verifyPhotoSignature('../secret.txt', exp, sig)).toBe(false);

    const deleted = await photoStorage.deletePrivatePhoto(saved.storedValue);
    expect(deleted).toBe(true);
    expect(fs.existsSync(path.join(tempDir, saved.objectKey))).toBe(false);
  });

  it('requires authentication on all profile photo endpoints (401)', async () => {
    expect((await request(app).post('/api/v1/profile/photo')).status).toBe(401);
    expect((await request(app).delete('/api/v1/profile/photo')).status).toBe(401);
    expect((await request(app).get(`/api/v1/profile/photo/file/${'a'.repeat(48)}.webp`)).status).toBe(401);
  });
});
