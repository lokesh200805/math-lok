import React, { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import type { ActivityLog } from '../types/database';

export const TimelinePage: React.FC = () => {
  const { user } = useAuth();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('activity_logs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data }) => {
        setLogs((data ?? []) as ActivityLog[]);
        setLoading(false);
      });
  }, [user]);

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <History className="h-6 w-6 text-[#D6B46A]" />
          Universal Timeline
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Chronological audit trail of content creations, modifications, uploads, exports, and verified backups
        </p>
      </div>

      {loading ? (
        <div className="h-32 math-card rounded-2xl animate-pulse" />
      ) : logs.length === 0 ? (
        <div className="math-card rounded-2xl p-10 text-center text-sm text-slate-400">
          Your knowledge timeline will fill as you create, edit, upload, and export items.
        </div>
      ) : (
        <div className="math-card rounded-3xl p-5 sm:p-6">
          <div className="space-y-4 border-l-2 border-[#35D5F2]/25 pl-5 ml-2">
            {logs.map((item) => (
              <div key={item.id} className="relative">
                <span className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full bg-[#35D5F2] ring-4 ring-[#071426]" />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div className="text-sm font-medium">
                    <span className="capitalize text-[#D6B46A] font-semibold">{item.action}</span>{' '}
                    <span>{item.entity_title}</span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    {new Date(item.created_at).toLocaleString()}
                  </span>
                </div>
                <div className="text-xs text-slate-400 capitalize mt-0.5">
                  {item.entity_type.replace('_', ' ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
