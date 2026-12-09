'use client';

import { useEffect } from 'react';
import { ensureSeeded } from '../lib/seed';

export function AppInit() {
  useEffect(() => {
    // 1. Seed database with starter exercises & sync animations if needed
    ensureSeeded().catch(err => console.error('Database seed error:', err));

    // 2. Register Service Worker for offline capability and auto-refresh on SW updates
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let refreshing = false;

      const handleControllerChange = () => {
        if (!hadController || refreshing) return;
        refreshing = true;
        window.location.reload();
      };

      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);

      navigator.serviceWorker
        .register('/sw.js')
        .then(reg => {
          console.log('SW registered:', reg.scope);
          reg.update().catch(() => {});
        })
        .catch(err => console.error('SW registration failed:', err));

      // 3. Request durable storage persistence
      if (navigator.storage?.persist) {
        navigator.storage.persist().then(granted => {
          if (granted) {
            console.log('IndexedDB persistent storage granted');
          }
        });
      }

      return () => {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      };
    }

    // Request durable storage persistence in non-production environments as well
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().then(granted => {
        if (granted) {
          console.log('IndexedDB persistent storage granted');
        }
      });
    }
  }, []);

  return null;
}
