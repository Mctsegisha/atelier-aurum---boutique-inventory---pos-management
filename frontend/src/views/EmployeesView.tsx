import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { PageHeader } from '../components/common/PageHeader.tsx';
import { api } from '../api.ts';
import { User, Role } from '../types.ts';
import { SkeletonTableRows } from '../components/common/SkeletonLoader.tsx';
import {
  Plus,
  ToggleLeft,
  ToggleRight,
  X,
  AlertCircle,
  Edit2,
  Trash2,
  KeyRound,
  Eye,
  EyeOff
} from 'lucide-react';

export function EmployeesView() {
  const { user: currentUser, role: currentRole } = useAuth();
  const { addToast } = useToast();
  const isAdmin = currentRole === 'admin';

  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Add User Modal
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [username, setUsername] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [fullName, setFullName] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [role, setRole] = useState<Role>('sales');
  const [phone, setPhone] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Edit User Modal
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editFullName, setEditFullName] = useState<string>('');
  const [editUsername, setEditUsername] = useState<string>('');
  const [editEmail, setEditEmail] = useState<string>('');
  const [editPhone, setEditPhone] = useState<string>('');
  const [editRole, setEditRole] = useState<Role>('sales');
  const [editActive, setEditActive] = useState<boolean>(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  // Reset Password Modal (Admin Only)
  const [resetTargetUser, setResetTargetUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showResetPassword, setShowResetPassword] = useState<boolean>(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState<boolean>(false);

  // Delete Confirmation Modal
  const [deleteTargetUser, setDeleteTargetUser] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await api.getUsers();
      setUsers(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('[EmployeesView loadUsers]', err);
      setLoadError(err.message || 'Failed to load staff accounts');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !email.trim() || !fullName.trim() || !password) {
      setErrorMsg('All fields marked with an asterisk are required.');
      return;
    }
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      await api.createUser({
        username: username.trim(),
        email: email.trim(),
        full_name: fullName.trim(),
        password,
        role,
        phone: phone.trim() || undefined
      });
      setShowAddModal(false);
      resetForm();
      addToast({ type: 'success', title: 'Staff Account Created', message: `${fullName.trim()} has been added.` });
      await loadUsers();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to create user');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditModal = (u: User) => {
    setEditingUser(u);
    setEditFullName(u.full_name || '');
    setEditUsername(u.username || '');
    setEditEmail(u.email || '');
    setEditPhone(u.phone || '');
    setEditRole(u.role);
    setEditActive(Number(u.is_active ?? 1) === 1);
    setEditError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editFullName.trim() || !editUsername.trim() || !editEmail.trim()) {
      setEditError('Full name, username, and email are required.');
      return;
    }

    setIsSavingEdit(true);
    setEditError(null);
    try {
      await api.updateUser(editingUser.id, {
        full_name: editFullName.trim(),
        username: editUsername.trim(),
        email: editEmail.trim(),
        phone: editPhone.trim() || null,
        role: editRole,
        is_active: editActive ? 1 : 0
      });
      setEditingUser(null);
      addToast({ type: 'success', title: 'Staff Profile Updated', message: `${editFullName.trim()} updated successfully.` });
      await loadUsers();
    } catch (err: any) {
      setEditError(err.message || 'Failed to update staff account');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const openResetPasswordModal = (u: User) => {
    if (!isAdmin) return;
    setResetTargetUser(u);
    setNewPassword('');
    setConfirmPassword('');
    setShowResetPassword(false);
    setResetError(null);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser || !isAdmin) return;

    if (newPassword.length < 6) {
      setResetError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetError('Passwords do not match.');
      return;
    }

    setIsResettingPassword(true);
    setResetError(null);
    try {
      const res = await api.resetUserPassword(resetTargetUser.id, newPassword);
      setResetTargetUser(null);
      addToast({
        type: 'success',
        title: 'Password Reset',
        message: res.message || `Password updated for ${resetTargetUser.full_name}.`
      });
    } catch (err: any) {
      setResetError(err.message || 'Failed to reset password');
    } finally {
      setIsResettingPassword(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetUser) return;
    setIsDeleting(true);
    try {
      const res = await api.deleteUser(deleteTargetUser.id);
      setDeleteTargetUser(null);
      addToast({
        type: res.archived ? 'warning' : 'success',
        title: res.archived ? 'Staff Account Archived' : 'Staff Account Deleted',
        message: res.message
      });
      await loadUsers();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Delete Failed',
        message: err.message || 'Could not remove staff account.'
      });
      setDeleteTargetUser(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleToggleActive = async (user: User) => {
    if (user.id === currentUser?.id) {
      addToast({ type: 'warning', title: 'Action Blocked', message: 'You cannot deactivate your own account.' });
      return;
    }

    try {
      const res = await api.toggleUserActive(user.id);
      addToast({ type: 'success', title: 'Status Updated', message: res.message || 'Staff access updated.' });
      await loadUsers();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Update Failed', message: err.message || 'Failed to update user status' });
    }
  };

  const resetForm = () => {
    setUsername('');
    setEmail('');
    setFullName('');
    setPassword('');
    setRole('sales');
    setPhone('');
  };

  const getRoleBadgeClass = (r: Role) => {
    if (r === 'admin') return 'bg-[#EAF3EE] text-[#1C4E3D] border-[#CBE2D6]';
    if (r === 'store_person') return 'bg-amber-50 text-amber-800 border-amber-200';
    return 'bg-[#EFECE6] text-[#59554F] border-[#E5E0D8]';
  };

  const getRoleLabel = (r: Role) => {
    if (r === 'admin') return 'System Administrator';
    if (r === 'store_person') return 'Store Manager';
    return 'Sales Associate';
  };

  return (
    <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 font-sans">
      <PageHeader
        eyebrow="Store Governance & RBAC"
        title="Staff Accounts & Role Assignment"
        subtitle="Manage employee profiles, assign role tiers (Admin, Store Manager, Sales Associate), reset passwords, and control active access."
        actions={
          <button
            onClick={() => {
              resetForm();
              setErrorMsg(null);
              setShowAddModal(true);
            }}
            className="w-full sm:w-auto justify-center px-4 py-2 bg-[#1C4E3D] hover:bg-[#143B2E] text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Employee</span>
          </button>
        }
      />

      {loadError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center justify-between gap-3">
          <span>{loadError}</span>
          <button type="button" onClick={loadUsers} className="underline font-semibold cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Users Table */}
      <div className="bg-white border border-[#E5E0D8] rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs divide-y divide-[#E5E0D8]">
            <thead className="bg-[#FAF9F7] text-[#716D66] uppercase tracking-wider text-[10px]">
              <tr>
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-4">Role Tier</th>
                <th className="py-3 px-4">Username &amp; Email</th>
                <th className="py-3 px-4">Phone</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Access Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EDE8]">
              {isLoading ? (
                <SkeletonTableRows cols={6} rows={4} />
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#716D66]">
                    No staff accounts found.
                  </td>
                </tr>
              ) : (
                users.map(u => {
                  const isActive = Number(u.is_active ?? 1) === 1;
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id} className="hover:bg-[#FAF9F7] transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full overflow-hidden bg-[#EFECE6] border border-[#E5E0D8] shrink-0">
                            {u.avatar_url ? (
                              <img src={u.avatar_url} alt={u.full_name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center font-medium text-[#1A1A1A]">
                                {u.full_name.charAt(0)}
                              </div>
                            )}
                          </div>
                          <div>
                            <p className="font-medium text-[#1A1A1A]">
                              {u.full_name}{' '}
                              {isSelf && <span className="text-[10px] text-[#B89B65] font-semibold">(You)</span>}
                            </p>
                            <span className="text-[10px] text-[#716D66] font-mono tabular-nums">
                              Joined {u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${getRoleBadgeClass(u.role)}`}>
                          {getRoleLabel(u.role)}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <p className="font-mono text-[#1A1A1A] font-medium">@{u.username}</p>
                        <span className="text-[11px] text-[#716D66]">{u.email}</span>
                      </td>

                      <td className="py-3.5 px-4 text-[#59554F] font-mono tabular-nums">
                        {u.phone || '—'}
                      </td>

                      <td className="py-3.5 px-4">
                        {isActive ? (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Active
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-red-50 text-red-700 border border-red-200">
                            Inactive
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="px-2 py-1 text-xs font-medium text-[#1A1A1A] hover:bg-[#EFECE6] rounded inline-flex items-center gap-1 cursor-pointer"
                            title="Edit staff member"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openResetPasswordModal(u)}
                              className="px-2 py-1 text-xs font-medium text-[#1C4E3D] hover:bg-[#EAF3EE] rounded inline-flex items-center gap-1 cursor-pointer"
                              title="Reset Password (Admin Only)"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              <span>Reset Password</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            disabled={isSelf}
                            className={`p-1.5 rounded transition-colors ${
                              isSelf
                                ? 'opacity-30 cursor-not-allowed'
                                : 'hover:bg-[#EFECE6] cursor-pointer text-[#59554F]'
                            }`}
                            title={isActive ? 'Deactivate Account' : 'Activate Account'}
                          >
                            {isActive ? (
                              <ToggleRight className="w-5 h-5 text-emerald-600" />
                            ) : (
                              <ToggleLeft className="w-5 h-5 text-gray-400" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeleteTargetUser(u)}
                            disabled={isSelf}
                            className={`p-1.5 rounded transition-colors ${
                              isSelf
                                ? 'opacity-30 cursor-not-allowed text-gray-400'
                                : 'text-red-600 hover:bg-red-50 cursor-pointer'
                            }`}
                            title="Delete staff account"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: ADD EMPLOYEE */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5E0D8] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <h3 className="font-sans text-lg font-semibold text-[#1A1A1A]">Provision Staff Credentials</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-[#716D66] hover:text-[#1A1A1A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Full Legal Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  placeholder="e.g. Elena Rostova"
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    placeholder="e.g. elena_pos"
                    className="w-full p-2.5 border border-[#E5E0D8] rounded font-mono focus:outline-none focus:border-[#1C4E3D]"
                  />
                </div>
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Role Tier *</label>
                  <select
                    value={role}
                    onChange={e => setRole(e.target.value as Role)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded bg-white focus:outline-none focus:border-[#1C4E3D]"
                  >
                    <option value="sales">Sales Associate</option>
                    <option value="store_person">Store Manager</option>
                    <option value="admin">System Administrator</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Corporate Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="elena@hirbitcollection.com"
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Phone Number</label>
                <input
                  type="text"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="+251 91..."
                  className="w-full p-2.5 border border-[#E5E0D8] rounded font-mono focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Initial Password *</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E0D8]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 border border-[#E5E0D8] rounded text-[#59554F] hover:bg-[#F9F8F6] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-[#1C4E3D] text-white hover:bg-[#143B2E] rounded font-medium cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Creating...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT STAFF MEMBER */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5E0D8] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <div>
                <h3 className="font-sans text-lg font-semibold text-[#1A1A1A]">Edit Staff Account</h3>
                <p className="text-[11px] text-[#716D66] font-mono">@{editingUser.username}</p>
              </div>
              <button type="button" onClick={() => setEditingUser(null)} className="text-[#716D66] hover:text-[#1A1A1A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {editError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">Full Legal Name *</label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={e => setEditFullName(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Username *</label>
                  <input
                    type="text"
                    required
                    value={editUsername}
                    onChange={e => setEditUsername(e.target.value)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded font-mono focus:outline-none focus:border-[#1C4E3D]"
                  />
                </div>
                <div>
                  <label className="block text-[#59554F] font-medium mb-1">Role Tier *</label>
                  <select
                    value={editRole}
                    onChange={e => setEditRole(e.target.value as Role)}
                    className="w-full p-2.5 border border-[#E5E0D8] rounded bg-white focus:outline-none focus:border-[#1C4E3D]"
                  >
                    <option value="sales">Sales Associate</option>
                    <option value="store_person">Store Manager</option>
                    <option value="admin">System Administrator</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={e => setEditEmail(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Phone Number</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={e => setEditPhone(e.target.value)}
                  className="w-full p-2.5 border border-[#E5E0D8] rounded font-mono focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <label className="flex items-center justify-between p-3 bg-[#FAF9F7] border border-[#E5E0D8] rounded-lg cursor-pointer">
                <div>
                  <span className="font-semibold text-[#1A1A1A] block">Account Active</span>
                  <span className="text-[11px] text-[#716D66]">Allow this staff member to sign in</span>
                </div>
                <input
                  type="checkbox"
                  checked={editActive}
                  disabled={editingUser.id === currentUser?.id}
                  onChange={e => setEditActive(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1C4E3D] focus:ring-0 cursor-pointer"
                />
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E0D8]">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 border border-[#E5E0D8] rounded text-[#59554F] hover:bg-[#F9F8F6] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-4 py-2 bg-[#1C4E3D] text-white hover:bg-[#143B2E] rounded font-medium cursor-pointer disabled:opacity-50"
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RESET PASSWORD (ADMIN ONLY) */}
      {resetTargetUser && isAdmin && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#E5E0D8] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E0D8] pb-3">
              <div>
                <h3 className="font-sans text-lg font-semibold text-[#1A1A1A]">Reset Staff Password</h3>
                <p className="text-[11px] text-[#716D66]">
                  {resetTargetUser.full_name} (<span className="font-mono">@{resetTargetUser.username}</span>) · {getRoleLabel(resetTargetUser.role)}
                </p>
              </div>
              <button type="button" onClick={() => setResetTargetUser(null)} className="text-[#716D66] hover:text-[#1A1A1A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {resetError && (
              <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{resetError}</span>
              </div>
            )}

            <form onSubmit={handleResetPassword} className="space-y-3 text-xs">
              <div>
                <label className="block text-[#59554F] font-medium mb-1">New Password *</label>
                <div className="relative">
                  <input
                    type={showResetPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full p-2.5 pr-9 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword(s => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#716D66] hover:text-[#1A1A1A] cursor-pointer"
                    aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                  >
                    {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[#59554F] font-medium mb-1">Confirm New Password *</label>
                <input
                  type={showResetPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full p-2.5 border border-[#E5E0D8] rounded focus:outline-none focus:border-[#1C4E3D]"
                />
              </div>

              <p className="text-[11px] text-[#716D66] bg-[#FAF9F7] border border-[#E5E0D8] rounded p-2.5">
                Resetting this password will invalidate existing active sessions for {resetTargetUser.full_name} and keep their current role ({getRoleLabel(resetTargetUser.role)}) intact.
              </p>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E5E0D8]">
                <button
                  type="button"
                  onClick={() => setResetTargetUser(null)}
                  className="px-4 py-2 border border-[#E5E0D8] rounded text-[#59554F] hover:bg-[#F9F8F6] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isResettingPassword}
                  className="px-4 py-2 bg-[#1C4E3D] text-white hover:bg-[#143B2E] rounded font-medium cursor-pointer disabled:opacity-50"
                >
                  {isResettingPassword ? 'Updating Password...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: DELETE CONFIRMATION */}
      {deleteTargetUser && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-red-200 max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-sans text-lg font-semibold text-[#1A1A1A]">Delete Staff Account</h3>
                <p className="text-[#716D66] mt-0.5">
                  {deleteTargetUser.full_name} (<span className="font-mono">@{deleteTargetUser.username}</span>)
                </p>
              </div>
              <button type="button" onClick={() => setDeleteTargetUser(null)} className="text-[#716D66] hover:text-[#1A1A1A] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[#59554F] leading-relaxed bg-amber-50 border border-amber-200 rounded-lg p-3">
              If this staff member has historical sales, purchase orders, or audit trail records, their account will be safely deactivated and archived to preserve audit integrity. Accounts with no historical records will be permanently removed.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="px-4 py-2 border border-[#E5E0D8] rounded text-[#59554F] hover:bg-[#F9F8F6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded font-medium cursor-pointer disabled:opacity-50"
              >
                {isDeleting ? 'Processing...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
