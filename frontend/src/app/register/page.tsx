import React from 'react';
import { LoginHeroBrand } from '@/features/auth/components/LoginHeroBrand';
import { RegisterFormPanel } from '@/features/auth/components/RegisterFormPanel';

export default function RegisterPage() {
  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white min-[960px]:h-screen min-[960px]:grid-cols-[44fr_56fr] min-[960px]:overflow-hidden">
      <LoginHeroBrand />
      <RegisterFormPanel />
    </div>
  );
}
