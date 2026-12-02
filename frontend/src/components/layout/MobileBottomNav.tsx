import React from 'react';
import { useAuth } from '../../context/AuthContext.tsx';
import {
  LayoutGrid,
  ShoppingCart,
  Boxes,
  BarChart3,
  Receipt,
  Users,
  UserCheck
} from 'lucide-react';

interface MobileBottomNavProps {
  currentView: string;
  onNavigate: (view: string) => void;
}

interface BottomNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function MobileBottomNav({ currentView, onNavigate }: MobileBottomNavProps) {
  const { role } = useAuth();

  const getItems = (): BottomNavItem[] => {
    if (role === 'sales') {
      return [
        { id: 'pos', label: 'Point of Sale', icon: ShoppingCart },
        { id: 'sales', label: 'Sales', icon: Receipt },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'profile', label: 'Profile', icon: UserCheck }
      ];
    }

    if (role === 'store_person') {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
        { id: 'pos', label: 'Point of Sale', icon: ShoppingCart },
        { id: 'inventory', label: 'Inventory', icon: Boxes },
        { id: 'sales', label: 'Sales', icon: Receipt }
      ];
    }

    return [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
      { id: 'pos', label: 'Point of Sale', icon: ShoppingCart },
      { id: 'inventory', label: 'Inventory', icon: Boxes },
      { id: 'sales', label: 'Sales', icon: Receipt },
      { id: 'reports', label: 'Reports', icon: BarChart3 }
    ];
  };

  const items = getItems();
  const gridColsClass = items.length === 4 ? 'grid-cols-4' : 'grid-cols-5';

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E0D8] px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-2px_10px_rgba(0,0,0,0.03)]"
    >
      <div className={`grid ${gridColsClass} gap-0.5 max-w-full`}>
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-1 py-1 px-0.5 transition-colors cursor-pointer min-w-0 ${
                isActive
                  ? 'text-[#1C4E3D] font-semibold'
                  : 'text-slate-500 hover:text-slate-900 font-medium'
              }`}
            >
              <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-[#1C4E3D]' : 'text-slate-500'}`} />
              <span className="text-[10px] leading-tight truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
