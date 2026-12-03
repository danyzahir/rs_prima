import React from 'react';
import { HeroPromoBanner } from '@/components/ui';

export const LoginHeroBrand: React.FC = () => {
  return (
    <HeroPromoBanner
      headline={
        <>
          Kesehatan Anda
          <br />
          di tangan yang
          <br />
          terbaik
        </>
      }
      badgeDesktopText="1.293+ petugas & pasien aktif"
      badgeMobileText="1.293+ aktif"
      imageSrc="/images/doctor-login.png"
      imageAlt="Dokter RS Prima"
    />
  );
};
