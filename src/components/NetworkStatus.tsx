import { useState, useEffect } from 'react';
import { Wifi, WifiOff, Cloud, CloudOff, AlertCircle } from 'lucide-react';
import { OfflineVotingService } from '../services/offlineVotingService';

export function NetworkStatus() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingVotes, setPendingVotes] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const [queueStats, setQueueStats] = useState<any>(null);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      loadQueueStats();
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    loadQueueStats();
    const interval = setInterval(loadQueueStats, 10000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, []);

  const loadQueueStats = async () => {
    try {
      const stats = await OfflineVotingService.getQueueStatistics();
      setQueueStats(stats);
      setPendingVotes(stats.pending);
    } catch (error) {
      console.error('Error loading queue stats:', error);
    }
  };

  const syncNow = async () => {
    try {
      const result = await OfflineVotingService.syncPendingVotes();
      await loadQueueStats();
      if (result.synced > 0) {
        alert(`Successfully synced ${result.synced} vote(s)`);
      }
    } catch (error) {
      console.error('Error syncing votes:', error);
    }
  };

  return (
    <div className="fixed top-4 right-4 z-50">
      <div className="relative">
        <button
          onClick={() => setShowDetails(!showDetails)}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg shadow-lg transition-colors ${
            isOnline
              ? 'bg-green-600 text-white hover:bg-green-700'
              : 'bg-red-600 text-white hover:bg-red-700'
          }`}
        >
          {isOnline ? (
            <>
              <Wifi className="w-5 h-5" />
              <span className="font-medium">Online</span>
            </>
          ) : (
            <>
              <WifiOff className="w-5 h-5" />
              <span className="font-medium">Offline</span>
            </>
          )}
          {pendingVotes > 0 && (
            <span className="ml-2 bg-white text-red-600 rounded-full px-2 py-0.5 text-xs font-bold">
              {pendingVotes}
            </span>
          )}
        </button>

        {showDetails && (
          <div className="absolute top-full right-0 mt-2 w-80 bg-white rounded-lg shadow-xl border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
              <h3 className="font-semibold text-gray-900">Network Status</h3>
            </div>

            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {isOnline ? (
                    <Cloud className="w-5 h-5 text-green-600" />
                  ) : (
                    <CloudOff className="w-5 h-5 text-red-600" />
                  )}
                  <span className="text-sm font-medium">
                    {isOnline ? 'Connected' : 'Disconnected'}
                  </span>
                </div>
                <div className={`w-3 h-3 rounded-full ${isOnline ? 'bg-green-500' : 'bg-red-500'} animate-pulse`}></div>
              </div>

              {queueStats && (
                <>
                  <div className="border-t border-gray-200 pt-4">
                    <h4 className="text-sm font-medium text-gray-700 mb-2">Offline Queue</h4>
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="bg-gray-50 rounded p-2">
                        <p className="text-gray-600">Pending</p>
                        <p className="text-lg font-bold text-yellow-600">{queueStats.pending}</p>
                      </div>
                      <div className="bg-gray-50 rounded p-2">
                        <p className="text-gray-600">Synced</p>
                        <p className="text-lg font-bold text-green-600">{queueStats.synced}</p>
                      </div>
                      <div className="bg-gray-50 rounded p-2">
                        <p className="text-gray-600">Failed</p>
                        <p className="text-lg font-bold text-red-600">{queueStats.failed}</p>
                      </div>
                      <div className="bg-gray-50 rounded p-2">
                        <p className="text-gray-600">Total</p>
                        <p className="text-lg font-bold text-gray-900">{queueStats.total}</p>
                      </div>
                    </div>
                  </div>

                  {queueStats.pending > 0 && isOnline && (
                    <div className="border-t border-gray-200 pt-4">
                      <button
                        onClick={syncNow}
                        className="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center justify-center gap-2"
                      >
                        <Cloud className="w-4 h-4" />
                        Sync Now ({queueStats.pending} pending)
                      </button>
                    </div>
                  )}

                  {queueStats.failed > 0 && (
                    <div className="border-t border-gray-200 pt-4">
                      <div className="flex items-start gap-2 text-sm text-red-600">
                        <AlertCircle className="w-4 h-4 mt-0.5" />
                        <p>
                          {queueStats.failed} vote(s) failed to sync. Please check your connection.
                        </p>
                      </div>
                    </div>
                  )}

                  {!isOnline && (
                    <div className="border-t border-gray-200 pt-4">
                      <div className="flex items-start gap-2 text-sm text-yellow-600 bg-yellow-50 p-3 rounded">
                        <AlertCircle className="w-4 h-4 mt-0.5" />
                        <p>
                          You are offline. Votes will be queued and synced when connection is restored.
                        </p>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
