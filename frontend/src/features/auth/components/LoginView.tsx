import React from 'react';
import { LoginHeroBrand } from './LoginHeroBrand';
import { LoginFormPanel } from './LoginFormPanel';

export const LoginView: React.FC = () => {
  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white min-[960px]:h-screen min-[960px]:grid-cols-[44fr_56fr] min-[960px]:overflow-hidden">
      <LoginHeroBrand />
      <LoginFormPanel />
    </div>
  );
};
