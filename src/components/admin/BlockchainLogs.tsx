import { useState, useEffect } from 'react';
import { Activity, AlertTriangle, Info, XCircle, Download, Search } from 'lucide-react';
import { BlockchainLogService, BlockchainLog } from '../../services/blockchainLogService';

export function BlockchainLogs() {
  const [logs, setLogs] = useState<BlockchainLog[]>([]);
  const [filteredLogs, setFilteredLogs] = useState<BlockchainLog[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<string>('all');
  const [filterSeverity, setFilterSeverity] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);

  useEffect(() => {
    loadLogs();
    loadStats();

    const setupRealtimeUpdates = async () => {
      const unsubscribe = await BlockchainLogService.getRealtimeLogs((log) => {
        console.log('New blockchain log received:', log);
        setLogs(prev => [log, ...prev].slice(0, 100));
        loadStats(); // Update stats when new log arrives
      });

      return unsubscribe;
    };

    let cleanup: (() => void) | null = null;
    setupRealtimeUpdates().then(fn => {
      cleanup = fn;
    });

    return () => {
      if (cleanup) cleanup();
    };
  }, []);

  useEffect(() => {
    applyFilters();
  }, [logs, filterType, filterSeverity, searchQuery]);

  const loadLogs = async () => {
    setLoading(true);
    try {
      const logsData = await BlockchainLogService.getAllLogs(100);
      console.log('Loaded blockchain logs:', logsData.length, 'logs');
      setLogs(logsData);
    } catch (error) {
      console.error('Error loading logs:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const statsData = await BlockchainLogService.getLogStatistics();
      setStats(statsData);
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  };

  const applyFilters = () => {
    let filtered = [...logs];

    if (filterType !== 'all') {
      filtered = filtered.filter(log => log.eventType === filterType);
    }

    if (filterSeverity !== 'all') {
      filtered = filtered.filter(log => log.severity === filterSeverity);
    }

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(log =>
        log.message.toLowerCase().includes(query) ||
        log.eventType.toLowerCase().includes(query) ||
        JSON.stringify(log.details).toLowerCase().includes(query)
      );
    }

    setFilteredLogs(filtered);
  };

  const exportLogs = async () => {
    try {
      const csv = await BlockchainLogService.exportLogs('csv');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `blockchain-logs-${new Date().toISOString()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error exporting logs:', error);
    }
  };

  const getSeverityIcon = (severity: string) => {
    switch (severity) {
      case 'info':
        return <Info className="w-5 h-5 text-blue-600" />;
      case 'warning':
        return <AlertTriangle className="w-5 h-5 text-yellow-600" />;
      case 'error':
      case 'critical':
        return <XCircle className="w-5 h-5 text-red-600" />;
      default:
        return <Activity className="w-5 h-5 text-gray-600" />;
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'info':
        return 'bg-blue-50 border-blue-200 text-blue-900';
      case 'warning':
        return 'bg-yellow-50 border-yellow-200 text-yellow-900';
      case 'error':
        return 'bg-red-50 border-red-200 text-red-900';
      case 'critical':
        return 'bg-red-100 border-red-300 text-red-900';
      default:
        return 'bg-gray-50 border-gray-200 text-gray-900';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900">Blockchain Logs</h2>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="rounded text-green-600"
            />
            Auto Refresh
          </label>
          <button
            onClick={exportLogs}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
          >
            <Download className="w-4 h-4" />
            Export
          </button>
        </div>
      </div>

      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-sm text-gray-600">Total Logs</p>
            <p className="text-2xl font-bold text-gray-900">{stats.totalLogs}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-sm text-gray-600">Recent Errors (24h)</p>
            <p className="text-2xl font-bold text-red-600">{stats.recentErrors}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-sm text-gray-600">Recent Warnings (24h)</p>
            <p className="text-2xl font-bold text-yellow-600">{stats.recentWarnings}</p>
          </div>
          <div className="bg-white rounded-lg shadow p-4">
            <p className="text-sm text-gray-600">Info Logs</p>
            <p className="text-2xl font-bold text-blue-600">{stats.logsBySeverity?.info || 0}</p>
          </div>
        </div>
      )}

      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex flex-col md:flex-row gap-4 mb-6">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search logs..."
              className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-600 focus:border-transparent"
            />
          </div>
          <div className="flex gap-2">
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-600 focus:border-transparent"
            >
              <option value="all">All Types</option>
              <option value="block_created">Block Created</option>
              <option value="transaction_submitted">Transaction Submitted</option>
              <option value="transaction_confirmed">Transaction Confirmed</option>
              <option value="transaction_failed">Transaction Failed</option>
              <option value="consensus_change">Consensus Change</option>
              <option value="validator_change">Validator Change</option>
              <option value="network_event">Network Event</option>
            </select>
            <select
              value={filterSeverity}
              onChange={(e) => setFilterSeverity(e.target.value)}
              className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-600 focus:border-transparent"
            >
              <option value="all">All Severities</option>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="error">Error</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
          </div>
        ) : (
          <div className="space-y-2 max-h-[600px] overflow-y-auto">
            {filteredLogs.length > 0 ? (
              filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className={`border rounded-lg p-4 ${getSeverityColor(log.severity)}`}
                >
                  <div className="flex items-start gap-3">
                    {getSeverityIcon(log.severity)}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <h4 className="font-medium">{log.message}</h4>
                        <span className="text-xs text-gray-600">
                          {new Date(log.timestamp).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-sm text-gray-600 mb-2 flex-wrap">
                        <span className="capitalize font-medium">{log.eventType.replace(/_/g, ' ')}</span>
                        {log.blockIndex !== undefined && (
                          <span className="bg-gray-200 px-2 py-0.5 rounded">Block: {log.blockIndex}</span>
                        )}
                        {log.transactionId && (
                          <span className="bg-blue-100 px-2 py-0.5 rounded">TX: {log.transactionId.substring(0, 8)}...</span>
                        )}
                        {log.details?.type && (
                          <span className="bg-purple-100 px-2 py-0.5 rounded capitalize">
                            {log.details.type.replace(/_/g, ' ')}
                          </span>
                        )}
                        {log.details?.userId && (
                          <span className="bg-green-100 px-2 py-0.5 rounded">
                            User: {log.details.userId.substring(0, 8)}...
                          </span>
                        )}
                        {log.details?.voterId && (
                          <span className="bg-indigo-100 px-2 py-0.5 rounded">
                            Voter: {log.details.voterId.substring(0, 8)}...
                          </span>
                        )}
                        {log.details?.electionId && (
                          <span className="bg-yellow-100 px-2 py-0.5 rounded">
                            Election: {log.details.electionId.substring(0, 8)}...
                          </span>
                        )}
                        {log.details?.status && (
                          <span className={`px-2 py-0.5 rounded font-medium ${
                            log.details.status === 'confirmed' ? 'bg-green-200 text-green-800' :
                            log.details.status === 'pending' ? 'bg-yellow-200 text-yellow-800' :
                            log.details.status === 'failed' ? 'bg-red-200 text-red-800' :
                            'bg-gray-200'
                          }`}>
                            {log.details.status}
                          </span>
                        )}
                      </div>
                      {log.details && Object.keys(log.details).length > 0 && (
                        <details className="text-xs">
                          <summary className="cursor-pointer text-gray-600 hover:text-gray-900">
                            View Details
                          </summary>
                          <pre className="mt-2 p-2 bg-white rounded border overflow-x-auto">
                            {JSON.stringify(log.details, null, 2)}
                          </pre>
                        </details>
                      )}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-12 text-gray-600">
                No logs found matching your filters
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
