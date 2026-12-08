import React from 'react';

export interface AlertBannerProps {
  tone?: 'error' | 'info' | 'success';
  children: React.ReactNode;
}

const TONE_CLASSES: Record<'error' | 'info' | 'success', string> = {
  error: 'text-[#b91c1c]',
  info: 'text-[#0f766e]',
  success: 'text-[#065f46]',
};

export const AlertBanner: React.FC<AlertBannerProps> = ({ tone = 'info', children }) => {
  return (
    <div
      role="status"
      className={`mb-[18px] text-[12.5px] font-medium leading-[1.45] ${TONE_CLASSES[tone]}`}
    >
      {children}
    </div>
  );
};
