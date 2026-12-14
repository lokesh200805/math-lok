import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  DEFAULT_FREE_QUOTA_BYTES,
  TARGET_100GB_BYTES,
  fetchStorageSummary,
  parseStorageSummary,
} from '../lib/storage';
import { formatBytes } from '../lib/activity';
import type { StorageSummary } from '../types/database';

interface StorageContextValue {
  summary: StorageSummary;
  loading: boolean;
  refreshStorage: () => Promise<StorageSummary>;
  validateUploadCapacity: (incomingBytes: number) => Promise<{ allowed: boolean; reason?: string }>;
}

const DEFAULT_SUMMARY = parseStorageSummary({
  provider: 'supabase',
  plan: 'free',
  quota_bytes: DEFAULT_FREE_QUOTA_BYTES,
  target_quota_bytes: TARGET_100GB_BYTES,
  used_bytes: 0,
});

const StorageContext = createContext<StorageContextValue | undefined>(undefined);

export const StorageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [summary, setSummary] = useState<StorageSummary>(DEFAULT_SUMMARY);
  const [loading, setLoading] = useState(false);

  const refreshStorage = useCallback(async () => {
    if (!user) return DEFAULT_SUMMARY;
    setLoading(true);
    try {
      const next = await fetchStorageSummary();
      setSummary(next);
      return next;
    } catch {
      return summary;
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      refreshStorage();
    } else {
      setSummary(DEFAULT_SUMMARY);
    }
  }, [user, refreshStorage]);

  const validateUploadCapacity = useCallback(
    async (incomingBytes: number) => {
      const latest = await refreshStorage();
      if (incomingBytes > latest.maxFileBytes) {
        return {
          allowed: false,
          reason: `File size (${formatBytes(incomingBytes)}) exceeds the ${formatBytes(latest.maxFileBytes)} per-file limit on the ${latest.plan} plan.`,
        };
      }
      if (latest.usedBytes + incomingBytes > latest.quotaBytes) {
        return {
          allowed: false,
          reason: `Not enough cloud storage remaining (${formatBytes(latest.remainingBytes)} free of ${formatBytes(latest.quotaBytes)}). Empty Trash or upgrade to Supabase Pro (100 GB).`,
        };
      }
      return { allowed: true };
    },
    [refreshStorage]
  );

  return (
    <StorageContext.Provider value={{ summary, loading, refreshStorage, validateUploadCapacity }}>
      {children}
    </StorageContext.Provider>
  );
};

export function useStorage() {
  const ctx = useContext(StorageContext);
  if (!ctx) throw new Error('useStorage must be used inside StorageProvider');
  return ctx;
}
