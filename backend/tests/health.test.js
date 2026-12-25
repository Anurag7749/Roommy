import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app';

describe('GET /api/v1/health & middleware', () => {
  it('returns ok status with X-Request-Id header', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('preserves a safe incoming X-Request-Id header', async () => {
    const res = await request(app).get('/api/v1/health').set('x-request-id', 'trace-123_abc');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('trace-123_abc');
  });

  it('enables CORS credentials for the configured origin', async () => {
    const res = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});
