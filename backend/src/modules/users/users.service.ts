import bcrypt from 'bcryptjs';
import { UsersRepository, usersRepository } from './users.repository.js';
import { generateId } from '../../utils/idGenerator.js';
import { auditService } from '../audit/audit.service.js';
import { NotFoundError, ConflictError, BadRequestError, ForbiddenError } from '../../errors/AppError.js';
import { AuthUser } from '../../middleware/authenticate.js';

export class UsersService {
  constructor(private readonly repo: UsersRepository = usersRepository) {}

  public getUsers() {
    return this.repo.getAll();
  }

  public async createUser(adminUser: AuthUser, body: any) {
    const { username, email, password, full_name, role, phone, avatar_url } = body;

    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(password, salt);
    const id = generateId('u');

    try {
      const created = this.repo.create({
        id,
        username,
        email,
        passwordHash: hash,
        fullName: full_name,
        role,
        phone,
        avatarUrl: avatar_url
      });

      auditService.log(adminUser.id, 'CREATE_USER', 'USER', id, { username, role });
      return created;
    } catch (err: any) {
      const msg = (err.message || '').toLowerCase();
      if (msg.includes('unique') || msg.includes('duplicate')) {
        throw new ConflictError('Username or email is already in use by another staff account.');
      }
      throw err;
    }
  }

  public async updateUser(id: string, adminUser: AuthUser, body: any) {
    if (adminUser.role !== 'admin') {
      throw new ForbiddenError('Only System Administrators are permitted to update staff accounts or passwords.');
    }

    const existing = this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Staff member not found.');
    }

    const isDemotingOrDeactivatingAdmin =
      existing.role === 'admin' &&
      Number(existing.is_active ?? 1) === 1 &&
      ((body.role && body.role !== 'admin') || body.is_active === 0);

    if (isDemotingOrDeactivatingAdmin && this.repo.countActiveAdmins() <= 1) {
      throw new BadRequestError('Cannot demote or deactivate the last active System Administrator account.');
    }

    let passwordHash: string | undefined;
    if (body.new_password) {
      const salt = await bcrypt.genSalt(10);
      passwordHash = await bcrypt.hash(body.new_password, salt);
    }

    try {
      const updated = this.repo.update(id, {
        ...body,
        passwordHash
      });

      auditService.log(adminUser.id, 'UPDATE_USER', 'USER', id, {
        username: body.username,
        role: body.role,
        is_active: body.is_active
      });
      return updated;
    } catch (err: any) {
      const msg = (err.message || '').toLowerCase();
      if (msg.includes('unique') || msg.includes('duplicate')) {
        throw new ConflictError('Username or email is already in use by another staff account.');
      }
      throw err;
    }
  }

  public async resetPassword(id: string, adminUser: AuthUser, newPassword: string) {
    if (adminUser.role !== 'admin') {
      throw new ForbiddenError('Only System Administrators are permitted to reset staff passwords.');
    }

    const existing = this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Staff member not found.');
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    this.repo.executeTransaction(() => {
      this.repo.resetPassword(id, passwordHash);
      auditService.log(adminUser.id, 'RESET_USER_PASSWORD', 'USER', id, {
        target_username: existing.username,
        role: existing.role
      });
    });

    return {
      success: true,
      message: `Password reset for ${existing.full_name}. Any active sessions have been invalidated.`
    };
  }

  public deleteUser(id: string, adminUser: AuthUser) {
    const existing = this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('Staff member not found.');
    }

    if (existing.id === adminUser.id) {
      throw new BadRequestError('You cannot delete your own active administrator account.');
    }

    if (existing.role === 'admin' && Number(existing.is_active ?? 1) === 1 && this.repo.countActiveAdmins() <= 1) {
      throw new BadRequestError('Cannot delete the last active System Administrator account.');
    }

    const hasRefs = this.repo.hasHistoricalReferences(id);

    if (hasRefs) {
      this.repo.executeTransaction(() => {
        this.repo.toggleActive(id, 0);
        auditService.log(adminUser.id, 'ARCHIVE_USER', 'USER', id, {
          username: existing.username,
          reason: 'historical_references_preserved'
        });
      });

      return {
        archived: true,
        deleted: false,
        message: `${existing.full_name} has historical sales, PO, or audit records and was deactivated/archived to preserve data integrity.`
      };
    }

    this.repo.executeTransaction(() => {
      this.repo.hardDelete(id);
      auditService.log(adminUser.id, 'DELETE_USER', 'USER', id, {
        username: existing.username
      });
    });

    return {
      archived: false,
      deleted: true,
      message: `${existing.full_name}'s staff account has been permanently deleted.`
    };
  }

  public toggleUserActive(id: string, adminUser: AuthUser) {
    const existing = this.repo.findById(id);
    if (!existing) {
      throw new NotFoundError('User not found.');
    }

    if (existing.id === adminUser.id) {
      throw new BadRequestError('You cannot deactivate your own administrative account.');
    }

    const newStatus = existing.is_active ? 0 : 1;
    if (newStatus === 0 && existing.role === 'admin' && this.repo.countActiveAdmins() <= 1) {
      throw new BadRequestError('Cannot deactivate the last active System Administrator account.');
    }

    this.repo.toggleActive(id, newStatus);
    auditService.log(adminUser.id, 'TOGGLE_USER_ACTIVE', 'USER', id, { is_active: newStatus });

    return {
      is_active: newStatus,
      message: `User ${newStatus ? 'activated' : 'deactivated'} successfully.`
    };
  }
}

export const usersService = new UsersService();
