import React from 'react';
import { BrandMark } from './BrandMark';

export interface HeroPromoBannerProps {
  headline: React.ReactNode;
  badgeDesktopText: string;
  badgeMobileText?: string;
  avatarSrcs?: string[];
  imageSrc: string;
  imageAlt: string;
}

const DEFAULT_AVATARS = [
  '/images/avatar-1.jpg',
  '/images/avatar-2.jpg',
  '/images/avatar-3.jpg',
];

export const HeroPromoBanner: React.FC<HeroPromoBannerProps> = ({
  headline,
  badgeDesktopText,
  badgeMobileText,
  avatarSrcs = DEFAULT_AVATARS,
  imageSrc,
  imageAlt,
}) => {
  return (
    <aside
      className="relative flex min-h-[240px] flex-col justify-between overflow-hidden rounded-b-[20px] bg-[linear-gradient(142deg,#064e3b_0%,#0d7a6f_55%,#2dd4bf_100%)] text-white min-[640px]:min-h-[280px] min-[960px]:m-4 min-[960px]:min-h-0 min-[960px]:rounded-[20px]"
      aria-label="Branding RS Prima"
    >
      <div
        className="pointer-events-none absolute -right-[90px] -top-[70px] h-[280px] w-[280px] rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.22)_0%,transparent_72%)]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute bottom-[-70px] left-1/2 h-[480px] w-[480px] -translate-x-1/2 rounded-full bg-[#5eead4] opacity-[0.16]"
        aria-hidden="true"
      />

      <div className="relative z-2 flex flex-col items-start px-5 pt-6 min-[640px]:px-9 min-[640px]:pt-8 min-[960px]:px-8 min-[960px]:pt-8 min-[960px]:[padding-inline:clamp(28px,3.2vw,44px)] min-[960px]:[padding-top:clamp(28px,3.6vh,42px)]">
        <BrandMark tone="light" size="md" showAccentDot />
        <h2 className="mt-4 max-w-[260px] text-[24px] font-bold leading-[1.16] tracking-[-0.025em] text-white min-[640px]:mt-5 min-[640px]:max-w-[300px] min-[640px]:text-[28px] min-[960px]:max-w-none min-[960px]:[margin-top:clamp(18px,3vh,34px)] min-[960px]:[font-size:clamp(26px,2.5vw,38px)]">
          {headline}
        </h2>
        <div
          className="mt-3.5 h-[3px] w-11 rounded-full bg-[#5eead4] min-[960px]:mt-4 min-[960px]:w-[52px]"
          aria-hidden="true"
        />

        <div className="mt-[18px] inline-flex items-center gap-2 rounded-full border border-white/80 bg-white px-3 py-1.5 shadow-sm min-[960px]:gap-2.5 min-[960px]:px-3.5 min-[960px]:[margin-top:clamp(16px,2.4vh,26px)]">
          <div className="flex items-center" aria-hidden="true">
            {avatarSrcs.slice(0, 3).map((src, idx) => (
              <img
                key={src}
                src={src}
                alt=""
                className={`h-[22px] w-[22px] rounded-full border-2 border-white object-cover min-[960px]:h-6 min-[960px]:w-6 ${
                  idx > 0 ? '-ml-[7px]' : ''
                }`}
              />
            ))}
            <span className="-ml-[7px] inline-flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-white bg-[#0d7a6f] text-[11px] font-bold text-white min-[960px]:h-6 min-[960px]:w-6">
              +
            </span>
          </div>
          <span className="hidden whitespace-nowrap text-xs font-semibold text-slate-900 min-[640px]:inline">
            {badgeDesktopText}
          </span>
          <span className="inline whitespace-nowrap text-[11.5px] font-semibold text-slate-900 min-[640px]:hidden">
            {badgeMobileText || badgeDesktopText}
          </span>
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-0 right-1 z-10 h-[84%] w-[46%] min-[640px]:right-2.5 min-[640px]:h-[88%] min-[640px]:w-[42%] min-[960px]:relative min-[960px]:right-auto min-[960px]:mt-auto min-[960px]:flex min-[960px]:h-auto min-[960px]:w-full min-[960px]:flex-1 min-[960px]:items-end min-[960px]:justify-center min-[960px]:overflow-hidden">
        <img
          src={imageSrc}
          alt={imageAlt}
          className="block h-full w-full object-contain object-bottom min-[960px]:h-[clamp(380px,56vh,620px)] min-[960px]:max-h-none min-[960px]:w-full min-[960px]:origin-bottom min-[960px]:scale-110"
        />
      </div>
    </aside>
  );
};
