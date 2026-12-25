import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import errorHandler from '../src/middleware/errorHandler';

describe('Route mounting & auth protection', () => {
  it('mounts auth endpoints under /api/v1/auth/* and not at /api/v1/*', async () => {
    const oldPath = await request(app).post('/api/v1/login').send({ email: 'a@b.com', password: 'password123' });
    expect(oldPath.status).toBe(404);

    const newPath = await request(app).post('/api/v1/auth/login').send({ email: 'not-an-email', password: 'short' });
    expect(newPath.status).toBe(400);
    expect(newPath.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 VALIDATION_ERROR for malformed JSON', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it.each([
    ['get', '/api/v1/auth/me'],
    ['get', '/api/v1/profile/me'],
    ['put', '/api/v1/profile/me'],
    ['delete', '/api/v1/profile/me'],
    ['get', '/api/v1/profile/preferences'],
    ['put', '/api/v1/profile/preferences'],
    ['get', '/api/v1/schedules'],
    ['post', '/api/v1/schedules'],
    ['put', '/api/v1/schedules/00000000-0000-0000-0000-000000000001'],
    ['delete', '/api/v1/schedules/00000000-0000-0000-0000-000000000001'],
  ])('returns AUTH_REQUIRED for %s %s without a session', async (method, path) => {
    const res = await request(app)[method](path);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
  });
});

describe('errorHandler mapping', () => {
  function mockRes() {
    const res = { statusCode: 200, body: null };
    res.status = vi.fn((code) => {
      res.statusCode = code;
      return res;
    });
    res.json = vi.fn((payload) => {
      res.body = payload;
      return res;
    });
    return res;
  }

  it('maps Prisma P2002 to 409 CONFLICT', () => {
    const res = mockRes();
    errorHandler({ code: 'P2002' }, { method: 'POST', originalUrl: '/x' }, res, () => {});
    expect(res.statusCode).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('maps Prisma P2025 to 404 RESOURCE_NOT_FOUND', () => {
    const res = mockRes();
    errorHandler({ code: 'P2025' }, { method: 'PUT', originalUrl: '/x' }, res, () => {});
    expect(res.statusCode).toBe(404);
    expect(res.body.error.code).toBe('RESOURCE_NOT_FOUND');
  });

  it('hides internal error details on 500', () => {
    const res = mockRes();
    errorHandler(new Error('SQL secret leaked'), { method: 'GET', originalUrl: '/x' }, res, () => {});
    expect(res.statusCode).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.body.error.message).toBe('Internal server error');
  });
});
