/**
 * Web Entry Point — GENX Cloud POS (Browser / Vercel Deployment)
 *
 * Key differences from apps/desktop/src/main.tsx:
 *  1. Uses BrowserRouter (clean URLs for Vercel) instead of HashRouter.
 *  2. Skips Tauri-only service worker registration (sw.js).
 *  3. Sets up the Tauri browser mock so SQLite repos work in the browser
 *     (backed by localStorage) when Supabase/API is unreachable.
 *  4. No desktop-specific Tauri initialization.
 *
 * The full App component, routes, features, hooks, and stores are
 * imported directly from apps/desktop/src — zero duplication.
 */

import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';

// Shared App + styles from desktop (via @ alias → apps/desktop/src)
import App from '@/App';
import '@/index.css';

// Deployment trigger v0.2.4: Force fresh Vercel web build for BBQ Center (cost/sale pricing, old inventory layout, exact profit reports, print page size selector)
const APP_BUILD_VERSION = '2026.12.22-v0.2.4';

// Version check & outdated localStorage cache cleanup (safe: never touches auth or local SQL data)
if (typeof window !== 'undefined') {
  try {
    const prevVer = localStorage.getItem('genx:app_build_version');
    if (prevVer && prevVer !== APP_BUILD_VERSION) {
      // Clear only derived view caches so old PCs get fresh server data cleanly
      const keysToClear: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('genx:pos_orders_cache:') || k.startsWith('genx:vehicles_cache:'))) {
          keysToClear.push(k);
        }
      }
      keysToClear.forEach((k) => localStorage.removeItem(k));
    }
    localStorage.setItem('genx:app_build_version', APP_BUILD_VERSION);
  } catch {}
}

// Tauri browser mock — lets SQLite repos fall back to localStorage in browser
import { setupTauriBrowserMock } from '@/lib/tauri-mock';

// PWA install prompt support
import { setupPwaInstall } from '@/services/pwaInstall';

// Initialize Tauri browser compatibility shim (no-op when real Tauri is present)
setupTauriBrowserMock();

// Setup PWA install banner listener
setupPwaInstall();

// Register Service Worker for offline PWA capabilities + detect outdated JS bundle
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        console.log('[PWA] ServiceWorker registered with scope:', reg.scope);
        void reg.update().catch(() => {});
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              // Show non-intrusive hard-refresh prompt banner when a newer bundle is ready
              if (document.getElementById('genx-update-banner')) return;
              const banner = document.createElement('div');
              banner.id = 'genx-update-banner';
              banner.style.cssText =
                'position:fixed;bottom:16px;right:16px;z-index:99999;background:#0f172a;color:#fff;padding:10px 14px;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.25);display:flex;align-items:center;gap:10px;font-family:system-ui,sans-serif;font-size:12px;';
              banner.innerHTML =
                '<span>New app version available</span><button type="button" style="background:#0d9488;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-weight:600;cursor:pointer;">Refresh</button>';
              const btn = banner.querySelector('button');
              btn?.addEventListener('click', () => window.location.reload());
              document.body.appendChild(banner);
            }
          });
        });
      })
      .catch((error) => {
        console.warn('[PWA] ServiceWorker registration error:', error);
      });
  });
}

// Initialize database before rendering
// In the browser, this runs via tauri-mock → localStorage.
// When Supabase is configured (VITE_SUPABASE_URL), auth & data use the real API.
import { initializeDatabase } from '@/lib/db';

initializeDatabase()
  .catch((err) => {
    console.warn('[web] Database init warning (browser mode):', err);
  })
  .finally(() => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 1000 * 60, // 1 minute
          retry: 1,
        },
      },
    });

    // NOTE: React.StrictMode is intentionally omitted in web/production build
    // to prevent double-mounting, duplicate effect calls, and duplicated order submits
    // during cold starts on Vercel.
    ReactDOM.createRoot(document.getElementById('root')!).render(
      <QueryClientProvider client={queryClient}>
        {/* BrowserRouter for clean URLs on Vercel (no hash routing) */}
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </QueryClientProvider>
    );
  });
