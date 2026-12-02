import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {
  ROLE_ALLOWED_VIEWS,
  ROLE_DEFAULT_VIEW,
  isViewAllowedForRole,
  getDefaultViewForRole,
  getAllowedViewsForRole,
  validateAndSanitizeView,
  type Role,
  type AppView,
} from '../../frontend/src/types.ts';
import { requireRole } from '../src/middleware/authorize.js';
import { ForbiddenError } from '../src/errors/AppError.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { UsersService } from '../src/modules/users/users.service.js';
import { ReportsService } from '../src/modules/reports/reports.service.js';
import authRouter from '../src/modules/auth/auth.routes.js';
import reportsRouter from '../src/modules/reports/reports.routes.js';

const ALL_POSSIBLE_VIEWS: readonly AppView[] = [
  'dashboard',
  'pos',
  'products',
  'inventory',
  'suppliers',
  'assets',
  'sales',
  'cash_management',
  'customers',
  'expenses',
  'reports',
  'employees',
  'settings',
  'audit',
  'profile',
];

describe('RBAC Permission Matrix & Constants Integrity', () => {
  it('should define exact valid roles: admin, store_person, sales', () => {
    const roles = Object.keys(ROLE_ALLOWED_VIEWS).sort();
    assert.deepEqual(roles, ['admin', 'sales', 'store_person']);
  });

  it('should ensure every default view is in the role’s allowed views list (invariance check)', () => {
    const roles: Role[] = ['admin', 'store_person', 'sales'];
    for (const role of roles) {
      const defaultView = ROLE_DEFAULT_VIEW[role];
      const allowedViews = ROLE_ALLOWED_VIEWS[role];
      assert.ok(
        allowedViews.includes(defaultView),
        `Default view ${defaultView} for role ${role} must be in allowed views list`
      );
    }
  });

  it('should verify role subset and Cash Management RBAC boundaries (Admin & Sales only)', () => {
    const salesViews = new Set(ROLE_ALLOWED_VIEWS.sales);
    const storePersonViews = new Set(ROLE_ALLOWED_VIEWS.store_person);
    const adminViews = new Set(ROLE_ALLOWED_VIEWS.admin);

    // Non-cash-management Sales views must be a subset of store_person allowed views
    for (const view of salesViews) {
      if (view === 'cash_management') continue;
      assert.ok(
        storePersonViews.has(view),
        `Sales view ${view} should also be accessible by store_person`
      );
    }

    // Cash Management is strictly restricted to Admin and Sales (forbidden to Store Person)
    assert.ok(adminViews.has('cash_management'));
    assert.ok(salesViews.has('cash_management'));
    assert.ok(!storePersonViews.has('cash_management'));

    // Store Person allowed views must be a strict subset of admin allowed views
    for (const view of storePersonViews) {
      assert.ok(
        adminViews.has(view),
        `Store Person view ${view} should also be accessible by admin`
      );
    }
    assert.ok(storePersonViews.size < adminViews.size);
  });

  it('should ensure Admin has full coverage of all 15 system views', () => {
    assert.equal(ROLE_ALLOWED_VIEWS.admin.length, ALL_POSSIBLE_VIEWS.length);
    for (const view of ALL_POSSIBLE_VIEWS) {
      assert.ok(
        ROLE_ALLOWED_VIEWS.admin.includes(view),
        `Admin must have access to ${view}`
      );
    }
  });

  it('should verify Store Person has exactly 10 views and is barred from owner-only, Cash Management, and Store Reports views', () => {
    assert.equal(ROLE_ALLOWED_VIEWS.store_person.length, 10);
    const restrictedViews: AppView[] = ['employees', 'settings', 'audit', 'cash_management', 'reports'];
    for (const view of restrictedViews) {
      assert.ok(
        !ROLE_ALLOWED_VIEWS.store_person.includes(view),
        `Store Person MUST NOT have access to restricted view: ${view}`
      );
    }
  });

  it('should verify Sales has exactly 5 views and is barred from management/owner views', () => {
    assert.equal(ROLE_ALLOWED_VIEWS.sales.length, 5);
    const salesPermitted: AppView[] = ['pos', 'sales', 'cash_management', 'customers', 'profile'];
    assert.deepEqual([...ROLE_ALLOWED_VIEWS.sales].sort(), salesPermitted.sort());

    const salesRestricted: AppView[] = [
      'dashboard',
      'products',
      'inventory',
      'suppliers',
      'assets',
      'expenses',
      'reports',
      'employees',
      'settings',
      'audit',
    ];
    for (const view of salesRestricted) {
      assert.ok(
        !ROLE_ALLOWED_VIEWS.sales.includes(view),
        `Sales MUST NOT have access to ${view}`
      );
    }
  });
});

describe('isViewAllowedForRole', () => {
  describe('Admin Role', () => {
    it('should grant access to every single legitimate view in the application', () => {
      for (const view of ALL_POSSIBLE_VIEWS) {
        assert.equal(
          isViewAllowedForRole('admin', view),
          true,
          `Admin should be granted access to ${view}`
        );
      }
    });

    it('should deny access if view does not exist in the system', () => {
      assert.equal(isViewAllowedForRole('admin', 'unknown_view'), false);
      assert.equal(isViewAllowedForRole('admin', 'super_secret_panel'), false);
      assert.equal(isViewAllowedForRole('admin', 'DROP TABLE users'), false);
    });
  });

  describe('Store Person Role', () => {
    it('should grant access to all 10 operational views', () => {
      const allowed: AppView[] = [
        'dashboard',
        'pos',
        'products',
        'inventory',
        'suppliers',
        'assets',
        'sales',
        'customers',
        'expenses',
        'profile',
      ];
      for (const view of allowed) {
        assert.equal(
          isViewAllowedForRole('store_person', view),
          true,
          `Store Person should have access to ${view}`
        );
      }
    });

    it('should strictly deny unauthorized access to owner-only views, Cash Management, and Store Reports', () => {
      const forbidden: AppView[] = ['employees', 'settings', 'audit', 'cash_management', 'reports'];
      for (const view of forbidden) {
        assert.equal(
          isViewAllowedForRole('store_person', view),
          false,
          `Store Person MUST NOT be allowed access to ${view}`
        );
      }
    });
  });

  describe('Sales Role', () => {
    it('should grant access strictly to POS, sales, cash_management, customers, and profile', () => {
      const allowed: AppView[] = ['pos', 'sales', 'cash_management', 'customers', 'profile'];
      for (const view of allowed) {
        assert.equal(
          isViewAllowedForRole('sales', view),
          true,
          `Sales should have access to ${view}`
        );
      }
    });

    it('should block all unauthorized views and privilege escalation attempts', () => {
      const forbidden: AppView[] = [
        'dashboard',
        'products',
        'inventory',
        'suppliers',
        'expenses',
        'reports',
        'employees',
        'settings',
        'audit',
      ];
      for (const view of forbidden) {
        assert.equal(
          isViewAllowedForRole('sales', view),
          false,
          `Sales MUST NOT have access to ${view}`
        );
      }
    });
  });

  describe('Boundary & Edge Cases', () => {
    it('should return false for null or undefined roles', () => {
      assert.equal(isViewAllowedForRole(null, 'dashboard'), false);
      assert.equal(isViewAllowedForRole(undefined, 'dashboard'), false);
      assert.equal(isViewAllowedForRole(null, 'pos'), false);
      assert.equal(isViewAllowedForRole(undefined, 'pos'), false);
    });

    it('should return false for null or undefined views', () => {
      assert.equal(isViewAllowedForRole('admin', null), false);
      assert.equal(isViewAllowedForRole('admin', undefined), false);
      assert.equal(isViewAllowedForRole('sales', null), false);
      assert.equal(isViewAllowedForRole('sales', undefined), false);
    });

    it('should return false when both role and view are missing or empty', () => {
      assert.equal(isViewAllowedForRole(null, null), false);
      assert.equal(isViewAllowedForRole(undefined, undefined), false);
      assert.equal(isViewAllowedForRole('' as Role, ''), false);
    });

    it('should return false for empty string role or view', () => {
      assert.equal(isViewAllowedForRole('' as Role, 'dashboard'), false);
      assert.equal(isViewAllowedForRole('admin', ''), false);
      assert.equal(isViewAllowedForRole('admin', '   '), false);
    });

    it('should return false for non-string view inputs', () => {
      assert.equal(isViewAllowedForRole('admin', 123 as unknown as string), false);
      assert.equal(isViewAllowedForRole('admin', {} as unknown as string), false);
      assert.equal(isViewAllowedForRole('admin', [] as unknown as string), false);
      assert.equal(isViewAllowedForRole('admin', true as unknown as string), false);
    });

    it('should return false for invalid / fabricated roles', () => {
      assert.equal(isViewAllowedForRole('superadmin' as Role, 'dashboard'), false);
      assert.equal(isViewAllowedForRole('owner' as Role, 'dashboard'), false);
      assert.equal(isViewAllowedForRole('guest' as Role, 'pos'), false);
      assert.equal(isViewAllowedForRole('user' as Role, 'profile'), false);
      assert.equal(isViewAllowedForRole('root' as Role, 'settings'), false);
    });

    it('should be strictly case-sensitive for both role and view', () => {
      assert.equal(isViewAllowedForRole('Admin' as Role, 'dashboard'), false);
      assert.equal(isViewAllowedForRole('ADMIN' as Role, 'dashboard'), false);
      assert.equal(isViewAllowedForRole('Sales' as Role, 'pos'), false);
      assert.equal(isViewAllowedForRole('admin', 'Dashboard'), false);
      assert.equal(isViewAllowedForRole('admin', 'POS'), false);
      assert.equal(isViewAllowedForRole('sales', 'Pos'), false);
      assert.equal(isViewAllowedForRole('sales', 'SALES'), false);
    });

    it('should reject prototype pollution keys', () => {
      assert.equal(isViewAllowedForRole('__proto__' as Role, 'dashboard'), false);
      assert.equal(isViewAllowedForRole('constructor' as Role, 'dashboard'), false);
      assert.equal(isViewAllowedForRole('toString' as Role, 'dashboard'), false);
      assert.equal(isViewAllowedForRole('admin', '__proto__'), false);
      assert.equal(isViewAllowedForRole('admin', 'constructor'), false);
      assert.equal(isViewAllowedForRole('admin', 'valueOf'), false);
    });
  });
});

describe('getDefaultViewForRole', () => {
  it('should return "dashboard" for admin', () => {
    assert.equal(getDefaultViewForRole('admin'), 'dashboard');
  });

  it('should return "dashboard" for store_person', () => {
    assert.equal(getDefaultViewForRole('store_person'), 'dashboard');
  });

  it('should return "pos" for sales', () => {
    assert.equal(getDefaultViewForRole('sales'), 'pos');
  });

  describe('Boundary & Edge Cases', () => {
    it('should safely fall back to "pos" when role is null or undefined', () => {
      assert.equal(getDefaultViewForRole(null), 'pos');
      assert.equal(getDefaultViewForRole(undefined), 'pos');
    });

    it('should safely fall back to "pos" for empty string or invalid roles', () => {
      assert.equal(getDefaultViewForRole('' as Role), 'pos');
      assert.equal(getDefaultViewForRole('guest' as Role), 'pos');
      assert.equal(getDefaultViewForRole('superadmin' as Role), 'pos');
      assert.equal(getDefaultViewForRole('ADMIN' as Role), 'pos');
      assert.equal(getDefaultViewForRole('__proto__' as Role), 'pos');
    });
  });
});

describe('getAllowedViewsForRole', () => {
  it('should return 15 views for admin', () => {
    const views = getAllowedViewsForRole('admin');
    assert.equal(views.length, 15);
    assert.ok(views.includes('dashboard'));
    assert.ok(views.includes('cash_management'));
    assert.ok(views.includes('settings'));
    assert.ok(views.includes('employees'));
  });

  it('should return 10 views for store_person without admin-only, Cash Management, or Store Reports views', () => {
    const views = getAllowedViewsForRole('store_person');
    assert.equal(views.length, 10);
    assert.ok(views.includes('dashboard'));
    assert.ok(!views.includes('cash_management'));
    assert.ok(!views.includes('reports'));
    assert.ok(views.includes('products'));
    assert.ok(!views.includes('settings'));
    assert.ok(!views.includes('employees'));
    assert.ok(!views.includes('audit'));
  });

  it('should return 5 views for sales', () => {
    const views = getAllowedViewsForRole('sales');
    assert.equal(views.length, 5);
    assert.deepEqual([...views].sort(), ['cash_management', 'customers', 'pos', 'profile', 'sales']);
  });

  describe('Boundary & Edge Cases', () => {
    it('should return an empty array for null or undefined roles', () => {
      assert.deepEqual(getAllowedViewsForRole(null), []);
      assert.deepEqual(getAllowedViewsForRole(undefined), []);
    });

    it('should return an empty array for invalid or unmapped roles', () => {
      assert.deepEqual(getAllowedViewsForRole('' as Role), []);
      assert.deepEqual(getAllowedViewsForRole('guest' as Role), []);
      assert.deepEqual(getAllowedViewsForRole('root' as Role), []);
      assert.deepEqual(getAllowedViewsForRole('__proto__' as Role), []);
    });
  });
});

describe('validateAndSanitizeView (Defense-in-depth Sanitizer)', () => {
  describe('Valid Access Requests', () => {
    it('should preserve authorized views for admin', () => {
      assert.equal(validateAndSanitizeView('admin', 'dashboard'), 'dashboard');
      assert.equal(validateAndSanitizeView('admin', 'settings'), 'settings');
      assert.equal(validateAndSanitizeView('admin', 'employees'), 'employees');
      assert.equal(validateAndSanitizeView('admin', 'audit'), 'audit');
      assert.equal(validateAndSanitizeView('admin', 'pos'), 'pos');
    });

    it('should preserve authorized views for store_person', () => {
      assert.equal(validateAndSanitizeView('store_person', 'dashboard'), 'dashboard');
      assert.equal(validateAndSanitizeView('store_person', 'products'), 'products');
      assert.equal(validateAndSanitizeView('store_person', 'expenses'), 'expenses');
      assert.equal(validateAndSanitizeView('store_person', 'pos'), 'pos');
    });

    it('should preserve authorized views for sales', () => {
      assert.equal(validateAndSanitizeView('sales', 'pos'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'sales'), 'sales');
      assert.equal(validateAndSanitizeView('sales', 'customers'), 'customers');
      assert.equal(validateAndSanitizeView('sales', 'profile'), 'profile');
    });
  });

  describe('Privilege Escalation and Unauthorized Route Attempts', () => {
    it('should redirect sales attempting to access owner or store_person views to "pos"', () => {
      assert.equal(validateAndSanitizeView('sales', 'dashboard'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'employees'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'settings'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'audit'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'inventory'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'reports'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'expenses'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'suppliers'), 'pos');
      assert.equal(validateAndSanitizeView('sales', 'products'), 'pos');
    });

    it('should redirect store_person attempting to access restricted views to "dashboard"', () => {
      assert.equal(validateAndSanitizeView('store_person', 'employees'), 'dashboard');
      assert.equal(validateAndSanitizeView('store_person', 'settings'), 'dashboard');
      assert.equal(validateAndSanitizeView('store_person', 'audit'), 'dashboard');
      assert.equal(validateAndSanitizeView('store_person', 'cash_management'), 'dashboard');
      assert.equal(validateAndSanitizeView('store_person', 'reports'), 'dashboard');
    });
  });

  describe('Boundary & Edge Cases', () => {
    it('should redirect to "pos" when role is null or undefined', () => {
      assert.equal(validateAndSanitizeView(null, 'dashboard'), 'pos');
      assert.equal(validateAndSanitizeView(undefined, 'settings'), 'pos');
      assert.equal(validateAndSanitizeView(null, null), 'pos');
    });

    it('should redirect to role default view when requestedView is null or undefined', () => {
      assert.equal(validateAndSanitizeView('admin', null), 'dashboard');
      assert.equal(validateAndSanitizeView('admin', undefined), 'dashboard');
      assert.equal(validateAndSanitizeView('store_person', null), 'dashboard');
      assert.equal(validateAndSanitizeView('sales', null), 'pos');
      assert.equal(validateAndSanitizeView('sales', undefined), 'pos');
    });

    it('should redirect to role default view when requestedView is empty or invalid string', () => {
      assert.equal(validateAndSanitizeView('admin', ''), 'dashboard');
      assert.equal(validateAndSanitizeView('admin', '   '), 'dashboard');
      assert.equal(validateAndSanitizeView('admin', 'invalid_random_view'), 'dashboard');
      assert.equal(validateAndSanitizeView('store_person', 'hacked_view'), 'dashboard');
      assert.equal(validateAndSanitizeView('sales', 'evil_route'), 'pos');
    });

    it('should safely handle prototype pollution attempt in requestedView', () => {
      assert.equal(validateAndSanitizeView('admin', '__proto__'), 'dashboard');
      assert.equal(validateAndSanitizeView('store_person', 'constructor'), 'dashboard');
      assert.equal(validateAndSanitizeView('sales', 'toString'), 'pos');
    });

    it('should safely handle invalid or unknown role by redirecting to "pos"', () => {
      assert.equal(validateAndSanitizeView('intruder' as Role, 'dashboard'), 'pos');
      assert.equal(validateAndSanitizeView('' as Role, 'dashboard'), 'pos');
    });
  });
});

describe('Full-Stack Backend Role Guards: Password Update, Gross Profit, and Store Reports', () => {
  it('should reject password changes by sales and store_person with ForbiddenError (403) and allow admin', async () => {
    const hash = await bcrypt.hash('oldpass123', 4);
    let updatedHash: string | null = null;
    const mockAuthRepo = {
      findById: (id: string) => {
        if (id === 'u_sales') return { id: 'u_sales', username: 'sales1', email: 's@test.com', password_hash: hash, full_name: 'Sales User', role: 'sales', is_active: 1 };
        if (id === 'u_store') return { id: 'u_store', username: 'store1', email: 'm@test.com', password_hash: hash, full_name: 'Store User', role: 'store_person', is_active: 1 };
        if (id === 'u_admin') return { id: 'u_admin', username: 'admin1', email: 'a@test.com', password_hash: hash, full_name: 'Admin User', role: 'admin', is_active: 1 };
        return undefined;
      },
      updatePassword: (_id: string, newHash: string) => {
        updatedHash = newHash;
      }
    } as any;

    const authSvc = new AuthService(mockAuthRepo);

    await assert.rejects(
      () => authSvc.changePassword('u_sales', 'oldpass123', 'newpass123', 'sales'),
      (err: any) => err instanceof ForbiddenError && err.statusCode === 403
    );

    await assert.rejects(
      () => authSvc.changePassword('u_store', 'oldpass123', 'newpass123', 'store_person'),
      (err: any) => err instanceof ForbiddenError && err.statusCode === 403
    );

    const adminRes = await authSvc.changePassword('u_admin', 'oldpass123', 'newpass123', 'admin');
    assert.equal(adminRes.message, 'Password updated successfully.');
    assert.ok(updatedHash);

    // UsersService.resetPassword & updateUser also enforce admin role
    const mockUsersRepo = {
      findById: () => ({ id: 'u_sales', username: 'sales1', full_name: 'Sales User', role: 'sales', is_active: 1 }),
      resetPassword: () => {},
      executeTransaction: (fn: () => void) => fn()
    } as any;
    const usersSvc = new UsersService(mockUsersRepo);

    await assert.rejects(
      () => usersSvc.resetPassword('u_sales', { id: 'u_sales', role: 'sales' } as any, 'newpass123'),
      (err: any) => err instanceof ForbiddenError && err.statusCode === 403
    );
  });

  it('should enforce requireRole([admin]) middleware on /api/auth/change-password route', () => {
    const changePasswordLayer = (authRouter as any).stack.find(
      (layer: any) => layer.route?.path === '/change-password' && layer.route?.methods?.post
    );
    assert.ok(changePasswordLayer, 'POST /change-password route must be registered');

    const runRoleGuard = (role: Role) => {
      let forwardedErr: any = null;
      requireRole(['admin'])(
        { user: { id: 'u1', role } } as any,
        {} as any,
        (err?: any) => {
          forwardedErr = err || null;
        }
      );
      return forwardedErr;
    };

    assert.equal((runRoleGuard('sales') as ForbiddenError).statusCode, 403);
    assert.equal((runRoleGuard('store_person') as ForbiddenError).statusCode, 403);
    assert.equal(runRoleGuard('admin'), null);
    assert.ok(changePasswordLayer.route.stack.length >= 4, 'Route must include auth + role + validation + handler');
  });

  it('should stop fetching or exposing gross_profit/COGS/net_profit to store_person on dashboard while keeping store KPIs', () => {
    let cogsCalledCount = 0;
    const mockReportsRepo = {
      buildDateClause: () => ({ sql: '1=1', params: [] }),
      getGeneralStats: () => ({
        totalStock: 75,
        totalVariants: 20,
        totalProducts: 12,
        lowStockCount: 3,
        inventoryRetailValue: 202760,
        inventoryCostValue: 95635
      }),
      getSalesSummary: () => ({
        total_revenue: 34500,
        gross_sales: 30000,
        total_discounts: 0,
        total_tax: 4500,
        total_refunds: 0,
        total_transactions: 12
      }),
      getCogsSummary: () => {
        cogsCalledCount += 1;
        return { total_cogs: 18000 };
      },
      getExpensesSummary: () => ({ total_expenses: 2850 }),
      getCategoryBreakdown: () => [],
      getTopSellingGarments: () => [],
      getPaymentBreakdown: () => [],
      getStaffSalesBreakdown: () => [],
      getSalesOverTime: () => [],
      getRecentSales: () => [],
      getTotalItemsPrice: () => ({ total_items_price: 30000, total_items_sold: 15 }),
      getProductTurnoverData: () => ({
        period_days: 1,
        period_badge: '1D',
        fast_moving_count: 2,
        slow_moving_count: 1,
        fast_moving_stock: [{ product_id: 'p1', product_name: 'Silk Dress', category: 'Dresses', units_sold: 5, stock_quantity: 4, total_revenue: 10000 }],
        slow_moving_stock: [{ product_id: 'p2', product_name: 'Linen Blazer', category: 'Suiting', units_sold: 0, stock_quantity: 6, total_revenue: 0 }]
      }),
      getRegisteredItemsSummary: () => ({ today: 1, this_week: 3, this_month: 5 })
    } as any;

    const svc = new ReportsService(mockReportsRepo);

    const storeDashboard = svc.getDashboardData({ id: 'u_store', role: 'store_person' } as any, 'day');
    assert.equal(cogsCalledCount, 0, 'COGS/gross profit query must NOT be executed for store_person');
    assert.equal('gross_profit' in storeDashboard.stats, false, 'gross_profit must not be exposed to store_person');
    assert.equal('gross_margin_percent' in storeDashboard.stats, false, 'gross_margin_percent must not be exposed to store_person');
    assert.equal('cogs' in storeDashboard.stats, false, 'cogs must not be exposed to store_person');
    assert.equal('net_profit' in storeDashboard.stats, false, 'net_profit must not be exposed to store_person');
    assert.equal(storeDashboard.stats.total_revenue, 34500);
    assert.equal(storeDashboard.stats.low_stock_count, 3);
    assert.equal(storeDashboard.stats.fast_moving_count, 2);
    assert.equal(storeDashboard.stats.slow_moving_count, 1);

    const adminDashboard = svc.getDashboardData({ id: 'u_admin', role: 'admin' } as any, 'day');
    assert.equal(cogsCalledCount, 1, 'COGS/gross profit query runs for admin');
    assert.equal((adminDashboard.stats as any).gross_profit, 12000);
    assert.equal((adminDashboard.stats as any).gross_margin_percent, 40);
  });

  it('should block store_person and sales from Store Reports endpoints with 403 Forbidden', () => {
    const svc = new ReportsService({} as any);
    const storeUser = { id: 'u_store', role: 'store_person' } as any;
    const salesUser = { id: 'u_sales', role: 'sales' } as any;

    assert.throws(() => svc.getSalesReport('30d', 'day', undefined, undefined, storeUser), ForbiddenError);
    assert.throws(() => svc.getPnlReport('30d', undefined, undefined, storeUser), ForbiddenError);
    assert.throws(() => svc.getStockValueReport(storeUser), ForbiddenError);
    assert.throws(() => svc.getChannelsReport('30d', undefined, undefined, storeUser), ForbiddenError);
    assert.throws(() => svc.getOwedToUsReport(storeUser), ForbiddenError);
    assert.throws(() => svc.getWastageReport(30, '30d', undefined, undefined, storeUser), ForbiddenError);
    assert.throws(
      () => svc.settleCustomerCredit(storeUser, { customer_id: 'c1', amount: 100, payment_method: 'cash' }),
      ForbiddenError
    );
    assert.throws(() => svc.getSalesReport('30d', 'day', undefined, undefined, salesUser), ForbiddenError);

    const adminReportPaths = ['/sales', '/pnl', '/stock-value', '/channels', '/owed-to-us', '/settle-credit', '/wastage'];
    for (const p of adminReportPaths) {
      const layer = (reportsRouter as any).stack.find((l: any) => l.route?.path === p);
      assert.ok(layer, `Report route ${p} must exist`);
      assert.ok(layer.route.stack.length >= 3, `Report route ${p} must enforce auth + requireRole(['admin']) + handler`);
    }
  });
});
