import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

// Polyfill structuredClone for older Android System WebView builds
if (typeof globalThis.structuredClone !== 'function') {
  (globalThis as unknown as { structuredClone: <T>(val: T) => T }).structuredClone = <T,>(
    val: T
  ): T => {
    if (val === undefined || val === null) return val;
    return JSON.parse(JSON.stringify(val)) as T;
  };
}

// Polyfill crypto.randomUUID for older WebView builds
if (typeof crypto !== 'undefined' && typeof crypto.randomUUID !== 'function') {
  (crypto as unknown as { randomUUID: () => string }).randomUUID = () =>
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
}

// Bridge window.print() to Android native PrintManager when running inside MR1-PDF-Studio.apk
if (typeof window !== 'undefined') {
  const nativeBridge = (
    window as unknown as {
      MR1AndroidBridge?: { printCurrentPage?: (jobName: string) => void };
    }
  ).MR1AndroidBridge;
  if (nativeBridge && typeof nativeBridge.printCurrentPage === 'function') {
    window.print = () => {
      nativeBridge.printCurrentPage?.(document.title || 'MR1-PDF-Studio');
    };
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
