import bcrypt from 'bcryptjs';
import { authRepository, AuthRepository, ProfileRecord } from './auth.repository.js';
import { generateToken } from '../../middleware/authenticate.js';
import { auditService } from '../audit/audit.service.js';
import { UnauthorizedError, ForbiddenError, NotFoundError, BadRequestError } from '../../errors/AppError.js';
import { env } from '../../config/env.js';
import { logger } from '../../utils/logger.js';
import { Role } from '../../constants/roles.js';

export class AuthService {
  constructor(private readonly repo: AuthRepository = authRepository) {}

  public async login(credential: string, passwordPlain: string, rememberMe = true, ipAddress = '127.0.0.1') {
    const t0 = performance.now();
    const user = this.repo.findByCredential(credential);
    const tLookup = performance.now();

    if (!user) {
      setImmediate(() => {
        auditService.log(undefined, 'LOGIN_FAILED', 'AUTH', null, { credential, reason: 'user_not_found' }, undefined, ipAddress);
      });
      logger.info(`[Auth.login] user_not_found lookupMs=${(tLookup - t0).toFixed(1)}`);
      throw new UnauthorizedError('Invalid email/username or password. Please check your details and try again.');
    }

    if (!user.is_active) {
      throw new ForbiddenError('Your staff account is currently inactive. Please contact your store administrator.');
    }

    // Non-blocking async password comparison
    const isMatch = await bcrypt.compare(passwordPlain, user.password_hash);
    const tBcrypt = performance.now();

    if (!isMatch) {
      setImmediate(() => {
        auditService.log(user.id, 'LOGIN_FAILED', 'AUTH', user.id, { reason: 'bad_password' }, undefined, ipAddress);
      });
      logger.info(`[Auth.login] bad_password lookupMs=${(tLookup - t0).toFixed(1)} bcryptMs=${(tBcrypt - tLookup).toFixed(1)}`);
      throw new UnauthorizedError('Invalid email/username or password. Please check your details and try again.');
    }

    // Persistent login gets 30 days expiry; session login gets standard/1-day expiry
    const tokenLifetime = rememberMe ? 30 * 24 * 3600 : env.JWT_EXPIRES_IN_SECONDS;
    const token = generateToken(user, tokenLifetime);
    const tDone = performance.now();

    // Defer audit log write so login response returns without waiting on an extra DB round-trip
    setImmediate(() => {
      auditService.log(
        user.id,
        'LOGIN_SUCCESS',
        'AUTH',
        user.id,
        {
          ...(user.phone ? { phone: user.phone } : {}),
          username: user.username,
          role: user.role
        },
        undefined,
        ipAddress
      );
    });

    logger.info(
      `[Auth.login] success role=${user.role} lookupMs=${(tLookup - t0).toFixed(1)} bcryptMs=${(tBcrypt - tLookup).toFixed(1)} tokenMs=${(tDone - tBcrypt).toFixed(1)} totalMs=${(tDone - t0).toFixed(1)}`
    );

    return {
      token,
      user: this.sanitizeUser(user)
    };
  }

  public logout(userId: string, role?: string, ipAddress = '127.0.0.1') {
    auditService.log(userId, 'LOGOUT', 'AUTH', userId, { role: role || 'staff' }, undefined, ipAddress);
    return { message: 'Logged out successfully.' };
  }

  public async changePassword(userId: string, currentPlain: string, newPlain: string, actorRole?: Role) {
    if (actorRole && actorRole !== 'admin') {
      throw new ForbiddenError('Only System Administrators are permitted to update staff passwords.');
    }

    const user = this.repo.findById(userId);
    if (!user) {
      throw new NotFoundError('User profile not found.');
    }

    if (user.role !== 'admin') {
      throw new ForbiddenError('Only System Administrators are permitted to update staff passwords.');
    }

    const isMatch = await bcrypt.compare(currentPlain, user.password_hash);
    if (!isMatch) {
      throw new BadRequestError('Current password does not match.');
    }

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPlain, salt);

    this.repo.updatePassword(userId, newHash);
    auditService.log(userId, 'PASSWORD_CHANGE', 'PROFILE', userId);

    return { message: 'Password updated successfully.' };
  }

  public quickSwitchRole(targetRole: 'admin' | 'store_person' | 'sales', bypassKey?: string) {
    // Defense-in-depth: In production, enforce secret key verification or disable
    if (env.NODE_ENV === 'production') {
      if (!bypassKey || bypassKey !== env.DEMO_SECRET_KEY) {
        throw new ForbiddenError('Quick role switching is restricted in production mode.');
      }
    }

    const user = this.repo.findActiveByRole(targetRole);
    if (!user) {
      throw new NotFoundError(`No active ${targetRole} user found in boutique system.`);
    }

    const token = generateToken(user);
    auditService.log(user.id, 'QUICK_SWITCH', 'AUTH', user.id, { role: user.role });

    return {
      token,
      user: this.sanitizeUser(user)
    };
  }

  public sanitizeUser(user: ProfileRecord) {
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      avatar_url: user.avatar_url,
      phone: user.phone
    };
  }
}

export const authService = new AuthService();

