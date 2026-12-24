'use client';

import React from 'react';
import { ThemeProvider } from '../context/ThemeContext';
import App from '../App';

export function Providers({ children }: { children?: React.ReactNode }) {
  return (
    <ThemeProvider>
      <App />
      {children}
    </ThemeProvider>
  );
}
