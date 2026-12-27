import { describe, it, expect } from 'vitest';
import {
  registerSchema,
  loginSchema,
  recoverySchema,
  confirmRecoverySchema,
  validate,
} from '../src/modules/auth/auth.validation';

describe('auth validation schemas', () => {
  it('accepts a valid registration payload and normalizes email', () => {
    const result = registerSchema.safeParse({
      email: '  User@Example.com ',
      password: 'supersecret123',
      phone: '+919876543210',
      acceptTerms: true,
      acceptPrivacy: true,
      confirmAge18: true,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('user@example.com');
    }
  });

  it('rejects registration missing mandatory terms, privacy, or 18+ confirmation', () => {
    const base = { email: 'user@example.com', password: 'supersecret123', acceptTerms: true, acceptPrivacy: true, confirmAge18: true };
    expect(registerSchema.safeParse({ ...base, acceptTerms: false }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, acceptPrivacy: false }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, confirmAge18: false }).success).toBe(false);
    expect(registerSchema.safeParse({ email: base.email, password: base.password }).success).toBe(false);
  });

  it('rejects unexpected fields on registration payload', () => {
    const result = registerSchema.safeParse({
      email: 'user@example.com',
      password: 'supersecret123',
      role: 'ADMIN',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a registration payload with a weak password', () => {
    const result = registerSchema.safeParse({ email: 'user@example.com', password: 'short' });
    expect(result.success).toBe(false);
  });

  it('accepts a valid login payload', () => {
    const result = loginSchema.safeParse({ email: 'user@example.com', password: 'supersecret123' });
    expect(result.success).toBe(true);
  });

  it('accepts a valid recovery payload', () => {
    const result = recoverySchema.safeParse({ email: 'user@example.com' });
    expect(result.success).toBe(true);
  });

  it('validates recovery confirmation token and new password', () => {
    const bad = confirmRecoverySchema.safeParse({ token: 'short', newPassword: 'supersecret123' });
    expect(bad.success).toBe(false);

    const good = confirmRecoverySchema.safeParse({
      token: 'a'.repeat(64),
      newPassword: 'newsupersecret123',
    });
    expect(good.success).toBe(true);
  });

  it('validate middleware rejects invalid bodies with VALIDATION_ERROR', () => {
    const middleware = validate(loginSchema);
    const req = { body: { email: 'not-an-email', password: 'supersecret123' } };
    const next = (err) => {
      expect(err.status).toBe(400);
      expect(err.code).toBe('VALIDATION_ERROR');
    };
    middleware(req, {}, next);
  });
});
