import React, { useEffect, useState } from "react";
import { Activity, Cpu, DollarSign, CheckCircle2, AlertTriangle, RefreshCw, Zap } from "lucide-react";

interface BetaStats {
  active_sync_jobs: number;
  avg_sync_duration_ms: number;
  avg_proposal_generation_time_ms: number;
  approval_rate: number;
  undo_rate: number;
  total_tokens_used: number;
  estimated_ai_cost: number;
  health_status: string;
  latency_ms: number;
}

export default function BetaDashboard() {
  const [stats, setStats] = useState<BetaStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch("http://127.0.0.1:8000/api/v2/admin/beta-stats", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        if (res.status === 403) {
          throw new Error("Admin access required.");
        }
        throw new Error("Failed to fetch beta operations stats.");
      }
      const data = await res.json();
      setStats(data);
    } catch (err: any) {
      setError(err.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 10000);
    return () => clearInterval(interval);
  }, []);

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-gray-500">
        <RefreshCw className="w-6 h-6 animate-spin mr-2" />
        Loading Beta Health...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-red-800 flex items-center gap-3">
          <AlertTriangle className="w-6 h-6 text-red-600 flex-shrink-0" />
          <div>
            <h3 className="font-semibold text-lg">Access Error</h3>
            <p className="text-sm mt-1">{error}</p>
          </div>
        </div>
      </div>
    );
  }

  const isHealthy = stats?.health_status === "Healthy";

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">Beta Operations Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">Real-time health, sync, and AI economics monitoring</p>
        </div>
        <button
          onClick={fetchStats}
          className="flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
        >
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Hero Question Card */}
      <div className={`p-6 rounded-2xl border ${isHealthy ? 'bg-emerald-50/50 border-emerald-200' : 'bg-amber-50/50 border-amber-200'}`}>
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-xl ${isHealthy ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'}`}>
            {isHealthy ? <CheckCircle2 className="w-8 h-8" /> : <AlertTriangle className="w-8 h-8" />}
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider font-semibold text-gray-500">System Health Question</div>
            <h2 className="text-2xl font-semibold text-gray-900 mt-0.5">
              Is Rerir healthy today?{" "}
              <span className={`font-bold ${isHealthy ? 'text-emerald-600' : 'text-amber-600'}`}>
                {isHealthy ? "Yes, systems operating normally." : "Degraded - High load detected."}
              </span>
            </h2>
          </div>
        </div>
      </div>

      {/* Grid Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Metric 1 */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-gray-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Active Sync Jobs</span>
            <Activity className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{stats?.active_sync_jobs}</div>
          <div className="text-xs text-gray-400 mt-1">Avg Duration: {(stats?.avg_sync_duration_ms || 0) / 1000}s</div>
        </div>

        {/* Metric 2 */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-gray-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Proposal Approval Rate</span>
            <Zap className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{stats?.approval_rate.toFixed(1)}%</div>
          <div className="text-xs text-gray-400 mt-1">Undo Rate: {stats?.undo_rate.toFixed(1)}%</div>
        </div>

        {/* Metric 3 */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-gray-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Total Tokens</span>
            <Cpu className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-2">{(stats?.total_tokens_used || 0).toLocaleString()}</div>
          <div className="text-xs text-gray-400 mt-1">Avg Gen Time: {(stats?.avg_proposal_generation_time_ms || 0) / 1000}s</div>
        </div>

        {/* Metric 4 */}
        <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm">
          <div className="flex items-center justify-between text-gray-500">
            <span className="text-xs font-semibold uppercase tracking-wider">Estimated AI Cost</span>
            <DollarSign className="w-4 h-4 text-green-600" />
          </div>
          <div className="text-2xl font-bold text-gray-900 mt-2">${(stats?.estimated_ai_cost || 0).toFixed(4)}</div>
          <div className="text-xs text-gray-400 mt-1">Gemini 2.5 Flash API</div>
        </div>
      </div>
    </div>
  );
}
