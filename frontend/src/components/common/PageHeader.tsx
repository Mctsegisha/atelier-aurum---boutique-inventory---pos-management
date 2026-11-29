import React from 'react';

export interface SubNavTab {
  id: string;
  label: string;
  count?: number;
}

interface PageHeaderProps {
  title: string;
  subtitle: string;
  eyebrow?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  tabs?: SubNavTab[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
}

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  badge,
  actions,
  tabs,
  activeTab,
  onTabChange
}: PageHeaderProps) {
  return (
    <div className="space-y-4 pb-5 border-b border-[#E5E0D8] font-sans">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          {eyebrow && (
            <span className="block text-[11px] uppercase tracking-widest text-[#B89B65] font-semibold mb-0.5">
              {eyebrow}
            </span>
          )}
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold text-[#1A1A1A] tracking-tight leading-tight">
              {title}
            </h1>
            {badge}
          </div>
          <p className="text-xs text-[#716D66] mt-1 leading-relaxed">
            {subtitle}
          </p>
        </div>

        {actions && (
          <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
            {actions}
          </div>
        )}
      </div>

      {tabs && tabs.length > 0 && onTabChange && (
        <div className="inline-flex items-center p-1 bg-[#EFECE6] rounded-lg border border-[#E5E0D8] overflow-x-auto max-w-full">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-white text-[#1A1A1A] shadow-xs font-semibold'
                    : 'text-[#59554F] hover:text-[#1A1A1A]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.2 rounded-full ${
                      isActive ? 'bg-[#EAF3EE] text-[#1C4E3D]' : 'bg-[#E5E0D8]/70 text-[#716D66]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
