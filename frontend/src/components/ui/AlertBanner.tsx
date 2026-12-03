import React from 'react';

export interface AlertBannerProps {
  tone?: 'error' | 'info' | 'success';
  children: React.ReactNode;
}

const TONE_CLASSES: Record<'error' | 'info' | 'success', string> = {
  error: 'border-[#fca5a5] bg-[#fef2f2] text-[#b91c1c]',
  info: 'border-[#99f6e4] bg-[#f0fdfa] text-[#0f766e]',
  success: 'border-[#6ee7b7] bg-[#ecfdf5] text-[#065f46]',
};

export const AlertBanner: React.FC<AlertBannerProps> = ({ tone = 'info', children }) => {
  return (
    <div
      role="status"
      className={`mb-[18px] rounded-[10px] border px-3.5 py-[11px] text-[12.5px] font-medium leading-[1.45] ${TONE_CLASSES[tone]}`}
    >
      {children}
    </div>
  );
};
