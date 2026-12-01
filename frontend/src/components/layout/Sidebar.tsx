import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useStoreSettings } from '../../context/StoreSettingsContext.tsx';
import {
  LayoutGrid,
  ShoppingCart,
  Shirt,
  Boxes,
  Truck,
  Receipt,
  ReceiptText,
  BarChart3,
  Users,
  UserCheck,
  Settings,
  History,
  Clock,
  Monitor,
  Building2,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Activity,
  Wallet,
  Check,
  X
} from 'lucide-react';

interface SidebarProps {
  currentView: string;
  onNavigate: (view: string) => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  title?: string;
  items: NavItem[];
}

const BRANCH_OPTIONS = [
  'Demo · Main Branch',
  'Hawassa · Main Branch',
  'Addis Ababa · Showroom',
  'Bole · Express Pop-up'
];

export function Sidebar({ currentView, onNavigate, isMobileOpen = false, onCloseMobile }: SidebarProps) {
  const { role, user } = useAuth();
  const { storeSettings } = useStoreSettings();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [selectedBranch, setSelectedBranch] = useState('Demo · Main Branch');
  const [isBranchDropdownOpen, setIsBranchDropdownOpen] = useState(false);

  // Define navigation groups based on RBAC while preserving existing menu items & routes
  const getNavGroups = (): NavGroup[] => {
    if (role === 'sales') {
      return [
        {
          items: [
            { id: 'pos', label: 'Point of Sale (POS)', icon: ShoppingCart }
          ]
        },
        {
          title: 'FINANCE',
          items: [
            { id: 'sales', label: 'My Sales History', icon: Receipt },
            { id: 'cash_management', label: 'Cash Management', icon: Wallet }
          ]
        },
        {
          title: 'MANAGE',
          items: [
            { id: 'customers', label: 'Customers', icon: Users },
            { id: 'profile', label: 'My Profile', icon: UserCheck }
          ]
        }
      ];
    }

    if (role === 'store_person') {
      return [
        {
          items: [
            { id: 'dashboard', label: 'Store Dashboard', icon: LayoutGrid },
            { id: 'pos', label: 'Point of Sale (POS)', icon: ShoppingCart }
          ]
        },
        {
          title: 'INVENTORY',
          items: [
            { id: 'products', label: 'Product Catalog', icon: Shirt },
            { id: 'inventory', label: 'Inventory & Stock', icon: Boxes },
            { id: 'suppliers', label: 'Suppliers & Orders', icon: Truck },
            { id: 'assets', label: 'Asset Registration', icon: Monitor }
          ]
        },
        {
          title: 'FINANCE',
          items: [
            { id: 'sales', label: 'Sales & Returns', icon: Receipt },
            { id: 'cash_management', label: 'Cash Management', icon: Wallet },
            { id: 'expenses', label: 'Store Expenses', icon: ReceiptText },
            { id: 'reports', label: 'Store Reports', icon: BarChart3 }
          ]
        },
        {
          title: 'MANAGE',
          items: [
            { id: 'customers', label: 'Customers', icon: Users }
          ]
        }
      ];
    }

    // Admin - Complete operations
    return [
      {
        items: [
          { id: 'dashboard', label: 'Executive Dashboard', icon: LayoutGrid },
          { id: 'pos', label: 'Point of Sale (POS)', icon: ShoppingCart }
        ]
      },
      {
        title: 'INVENTORY',
        items: [
          { id: 'products', label: 'Product Catalog', icon: Shirt },
          { id: 'inventory', label: 'Inventory & Stock', icon: Boxes },
          { id: 'suppliers', label: 'Suppliers & Orders', icon: Truck },
          { id: 'assets', label: 'Asset Registration', icon: Monitor }
        ]
      },
      {
        title: 'FINANCE',
        items: [
          { id: 'sales', label: 'Sales & Refunds', icon: Receipt },
          { id: 'cash_management', label: 'Cash Management', icon: Wallet },
          { id: 'expenses', label: 'Operational Expenses', icon: ReceiptText },
          { id: 'reports', label: 'Financial & Analytics', icon: BarChart3 }
        ]
      },
      {
        title: 'MANAGE',
        items: [
          { id: 'customers', label: 'Customers', icon: Users },
          { id: 'employees', label: 'Staff & Roles', icon: UserCheck },
          { id: 'settings', label: 'Store Settings', icon: Settings },
          { id: 'audit', label: 'Activity', icon: History }
        ]
      }
    ];
  };

  const navGroups = getNavGroups();

  const handleSelectNav = (viewId: string) => {
    onNavigate(viewId);
    onCloseMobile?.();
  };

  return (
    <>
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`bg-white border-r border-gray-200 h-screen flex flex-col justify-between shrink-0 select-none transition-all duration-200 ease-in-out font-sans fixed inset-y-0 left-0 z-50 lg:static lg:z-30 ${
          isMobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        } ${
          isCollapsed ? 'lg:w-[70px] w-72 max-w-[85vw]' : 'w-72 max-w-[85vw] lg:w-64'
        }`}
      >
      {/* 1. Header Area: Brand Block with icon container and subtitle */}
      <div>
        <div className={`p-4 flex items-center ${isCollapsed ? 'lg:justify-center lg:px-2 gap-3' : 'gap-3'}`}>
          <div className="w-9 h-9 rounded-xl bg-[#E8F3EE] border border-[#CDE5D8] flex items-center justify-center shrink-0 shadow-xs">
            <Activity className="w-5 h-5 text-[#1C4E3D] stroke-[2.2]" />
          </div>
          <div className={`min-w-0 flex-1 font-sans ${isCollapsed ? 'lg:hidden' : ''}`}>
            <span className="block text-sm font-bold text-slate-900 tracking-tight leading-tight truncate font-sans">
              {storeSettings.business_name || 'Hirbit Collection'}
            </span>
            <p className="text-[11px] text-gray-400 font-normal leading-tight mt-0.5 truncate">
              {storeSettings.tagline || 'Boutique ERP'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-gray-400 hover:text-slate-800 hover:bg-gray-100 transition-colors cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="border-b border-gray-200" />
      </div>

      {/* 2. Scrollable Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4 scrollbar-thin">
        {navGroups.map((group, groupIdx) => (
          <div key={groupIdx} className="space-y-1">
            {group.title && !isCollapsed && (
              <div className="text-xs font-semibold tracking-wider text-gray-400 uppercase px-3 pt-3 pb-1">
                {group.title}
              </div>
            )}
            {group.title && isCollapsed && (
              <div className="my-2 border-t border-gray-100 mx-2" />
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = currentView === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelectNav(item.id)}
                    title={isCollapsed ? item.label : undefined}
                    className={`w-full flex items-center transition-all cursor-pointer text-left ${
                      isCollapsed
                        ? 'lg:justify-center lg:p-2 gap-3 px-3 py-2 rounded-lg text-[13px] font-medium'
                        : 'gap-3 px-3 py-2 rounded-lg text-[13px] font-medium'
                    } ${
                      isActive
                        ? 'bg-[#EAF3EE] border border-[#CBE2D6] text-[#1C4E3D] font-semibold'
                        : 'border border-transparent text-slate-600 hover:text-slate-900 hover:bg-gray-100/80'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-[#1C4E3D]' : 'text-slate-500'
                      }`}
                    />
                    <span className={`truncate ${isCollapsed ? 'lg:hidden' : ''}`}>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* 3. Sticky Bottom Footer */}
      <div className="border-t border-gray-200 p-3 bg-white space-y-2 relative">
        {/* Branch / Workspace Selector Dropdown */}
        <div className="relative">
          <button
            onClick={() => setIsBranchDropdownOpen(!isBranchDropdownOpen)}
            className={`w-full flex items-center justify-between rounded-lg border border-transparent hover:border-gray-200 hover:bg-gray-50 transition-colors cursor-pointer text-left ${
              isCollapsed ? 'justify-center p-2' : 'gap-2 px-2.5 py-1.5'
            }`}
            title={isCollapsed ? selectedBranch : undefined}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
              {!isCollapsed && (
                <span className="text-xs font-medium text-slate-700 truncate">
                  {selectedBranch}
                </span>
              )}
            </div>
            {!isCollapsed && (
              <ChevronDown
                className={`w-3.5 h-3.5 text-gray-400 shrink-0 transition-transform ${
                  isBranchDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            )}
          </button>

          {/* Branch Dropdown Menu Popup */}
          {isBranchDropdownOpen && !isCollapsed && (
            <div className="absolute bottom-full left-0 right-0 mb-1.5 bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 animate-in fade-in slide-in-from-bottom-2 duration-150">
              <div className="px-3 py-1 text-[10px] font-semibold tracking-wider text-gray-400 uppercase">
                Active Branch
              </div>
              {BRANCH_OPTIONS.map((branch) => (
                <button
                  key={branch}
                  onClick={() => {
                    setSelectedBranch(branch);
                    setIsBranchDropdownOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors cursor-pointer ${
                    selectedBranch === branch
                      ? 'bg-[#EAF3EE] text-[#1C4E3D] font-medium'
                      : 'text-slate-700 hover:bg-gray-50'
                  }`}
                >
                  <span className="truncate">{branch}</span>
                  {selectedBranch === branch && (
                    <Check className="w-3.5 h-3.5 text-[#1C4E3D]" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* User Details & Sidebar Collapse Toggle */}
        <div className={`flex items-center ${isCollapsed ? 'justify-center' : 'justify-between px-1 pt-0.5'}`}>
          {!isCollapsed && (
            <div className="min-w-0 flex-1 pr-2">
              <div className="text-xs font-semibold text-slate-800 truncate leading-tight">
                {user?.full_name || user?.username || 'Demo Visitor'}
              </div>
              <div className="text-[11px] text-gray-400 truncate leading-tight mt-0.5">
                {user?.phone || '0999999999'}
              </div>
            </div>
          )}

          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="hidden lg:inline-flex p-1 text-gray-400 hover:text-slate-700 hover:bg-gray-100 rounded transition-colors cursor-pointer shrink-0"
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? (
              <ChevronsRight className="w-4 h-4" />
            ) : (
              <ChevronsLeft className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>
    </aside>
    </>
  );
}
