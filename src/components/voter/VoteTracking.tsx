import { useState, useEffect } from 'react';
import { CheckCircle, Clock, AlertCircle, Download, Search, Eye, Receipt } from 'lucide-react';
import { TransactionManager } from '../../services/transactionManager';
import { VoteReceiptService } from '../../services/voteReceiptService';
import { VotingHistoryService } from '../../services/votingHistoryService';
import QRCode from 'react-qr-code';

interface VoteTrackingProps {
  voterId: string;
}

export function VoteTracking({ voterId }: VoteTrackingProps) {
  const [activeTab, setActiveTab] = useState<'status' | 'receipt' | 'history'>('status');
  const [transactionId, setTransactionId] = useState('');
  const [transactionStatus, setTransactionStatus] = useState<any>(null);
  const [receipt, setReceipt] = useState<any>(null);
  const [votingHistory, setVotingHistory] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (activeTab === 'history') {
      loadVotingHistory();
    }
    if (activeTab === 'receipt') {
      loadMostRecentReceipt();
    }
  }, [activeTab, voterId]);

  const loadMostRecentReceipt = async () => {
    setLoading(true);
    try {
      const receipts = await VoteReceiptService.getReceiptsByVoter(voterId);
      if (receipts.length > 0) {
        // Sort by timestamp and get most recent
        const sortedReceipts = receipts.sort((a, b) => 
          new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
        setReceipt(sortedReceipts[0]);
      }
    } catch (error) {
      console.error('Error loading receipt:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadVotingHistory = async () => {
    setLoading(true);
    try {
      const history = await VotingHistoryService.getVoterHistory(voterId);
      const stats = await VotingHistoryService.getVotingStatistics(voterId);
      setVotingHistory({ ...history, stats });
    } catch (error) {
      console.error('Error loading voting history:', error);
    } finally {
      setLoading(false);
    }
  };

  const checkTransactionStatus = async () => {
    if (!transactionId.trim()) return;

    setLoading(true);
    try {
      const status = await TransactionManager.getTransactionStatus(transactionId);
      setTransactionStatus(status);

      if (status.transaction) {
        const receiptData = await VoteReceiptService.getReceiptByTransaction(transactionId);
        setReceipt(receiptData);
      }
    } catch (error) {
      console.error('Error checking transaction status:', error);
    } finally {
      setLoading(false);
    }
  };

  const downloadReceipt = () => {
    if (!receipt) return;

    const receiptText = `
VOTE RECEIPT
============
Receipt ID: ${receipt.id}
Verification Code: ${receipt.verificationCode}
Transaction ID: ${receipt.transactionId}
Block Index: ${receipt.blockIndex || 'Pending'}
Timestamp: ${new Date(receipt.timestamp).toLocaleString()}
Status: ${receipt.isVerified ? 'Verified' : 'Pending'}

This receipt serves as proof of your vote being recorded on the blockchain.
    `;

    const blob = new Blob([receiptText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vote-receipt-${receipt.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'confirmed':
        return <CheckCircle className="w-6 h-6 text-green-600" />;
      case 'pending':
        return <Clock className="w-6 h-6 text-yellow-600" />;
      case 'failed':
        return <AlertCircle className="w-6 h-6 text-red-600" />;
      default:
        return <AlertCircle className="w-6 h-6 text-gray-600" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'confirmed':
        return 'bg-green-50 border-green-200';
      case 'pending':
        return 'bg-yellow-50 border-yellow-200';
      case 'failed':
        return 'bg-red-50 border-red-200';
      default:
        return 'bg-gray-50 border-gray-200';
    }
  };

  return (
    <div className="max-w-6xl mx-auto p-6">
      <h2 className="text-2xl font-bold text-gray-900 mb-6">Vote Tracking</h2>

      <div className="mb-6 border-b border-gray-200">
        <nav className="-mb-px flex space-x-8">
          <button
            onClick={() => setActiveTab('status')}
            className={`pb-4 px-1 border-b-2 font-medium text-sm ${
              activeTab === 'status'
                ? 'border-green-600 text-green-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Transaction Status
          </button>
          <button
            onClick={() => setActiveTab('receipt')}
            className={`pb-4 px-1 border-b-2 font-medium text-sm ${
              activeTab === 'receipt'
                ? 'border-green-600 text-green-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Vote Receipt
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`pb-4 px-1 border-b-2 font-medium text-sm ${
              activeTab === 'history'
                ? 'border-green-600 text-green-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Voting History
          </button>
        </nav>
      </div>

      {activeTab === 'status' && (
        <div className="space-y-6">
          <div className="bg-white rounded-lg shadow p-6">
            <h3 className="text-lg font-semibold mb-4">Check Transaction Status</h3>
            <div className="flex gap-4">
              <input
                type="text"
                value={transactionId}
                onChange={(e) => setTransactionId(e.target.value)}
                placeholder="Enter Transaction ID"
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-600 focus:border-transparent"
              />
              <button
                onClick={checkTransactionStatus}
                disabled={loading || !transactionId.trim()}
                className="px-6 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                <Search className="w-5 h-5" />
                Check Status
              </button>
            </div>
          </div>

          {transactionStatus && (
            <div className={`rounded-lg border-2 p-6 ${getStatusColor(transactionStatus.status)}`}>
              <div className="flex items-start gap-4">
                {getStatusIcon(transactionStatus.status)}
                <div className="flex-1">
                  <h4 className="text-lg font-semibold mb-2 capitalize">{transactionStatus.status}</h4>
                  <p className="text-gray-700 mb-4">{transactionStatus.message}</p>
                  
                  {transactionStatus.transaction && (
                    <div className="grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <span className="font-medium">Transaction ID:</span>
                        <p className="text-gray-600 break-all">{transactionStatus.transaction.id}</p>
                      </div>
                      {transactionStatus.blockIndex !== undefined && (
                        <div>
                          <span className="font-medium">Block Index:</span>
                          <p className="text-gray-600">{transactionStatus.blockIndex}</p>
                        </div>
                      )}
                      {transactionStatus.confirmations !== undefined && (
                        <div>
                          <span className="font-medium">Confirmations:</span>
                          <p className="text-gray-600">{transactionStatus.confirmations}</p>
                        </div>
                      )}
                      {transactionStatus.estimatedConfirmationTime && (
                        <div>
                          <span className="font-medium">Est. Confirmation:</span>
                          <p className="text-gray-600">{Math.round(transactionStatus.estimatedConfirmationTime / 1000)}s</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'receipt' && (
        <div className="space-y-6">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
            </div>
          ) : receipt ? (
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex justify-between items-start mb-6">
                <h3 className="text-lg font-semibold">Vote Receipt</h3>
                <button
                  onClick={downloadReceipt}
                  className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
                >
                  <Download className="w-4 h-4" />
                  Download
                </button>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium text-gray-600">Receipt ID</label>
                    <p className="text-gray-900 break-all">{receipt.id}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-600">Verification Code</label>
                    <p className="text-2xl font-mono font-bold text-green-600">{receipt.verificationCode}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-600">Transaction ID</label>
                    <p className="text-gray-900 break-all">{receipt.transactionId}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-600">Block Index</label>
                    <p className="text-gray-900">{receipt.blockIndex || 'Pending'}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-600">Timestamp</label>
                    <p className="text-gray-900">{new Date(receipt.timestamp).toLocaleString()}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-600">Status</label>
                    <p className={`inline-flex items-center gap-1 ${receipt.isVerified ? 'text-green-600' : 'text-yellow-600'}`}>
                      {receipt.isVerified ? <CheckCircle className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                      {receipt.isVerified ? 'Verified' : 'Pending'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center bg-gray-50 rounded-lg p-6">
                  <QRCode value={receipt.qrCodeData} size={200} />
                  <p className="text-sm text-gray-600 mt-4 text-center">Scan to verify receipt</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-12 bg-white rounded-lg shadow">
              <Receipt className="h-12 w-12 mx-auto mb-4 text-gray-300" />
              <p className="text-gray-600">No vote receipts found</p>
              <p className="text-sm text-gray-500 mt-2">Cast a vote to generate a receipt</p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-6">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-green-600"></div>
            </div>
          ) : votingHistory ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-white rounded-lg shadow p-4">
                  <p className="text-sm text-gray-600">Total Votes</p>
                  <p className="text-2xl font-bold text-gray-900">{votingHistory.totalVotes}</p>
                </div>
                <div className="bg-white rounded-lg shadow p-4">
                  <p className="text-sm text-gray-600">Participation Rate</p>
                  <p className="text-2xl font-bold text-green-600">
                    {votingHistory.stats?.participationRate?.toFixed(1)}%
                  </p>
                </div>
                <div className="bg-white rounded-lg shadow p-4">
                  <p className="text-sm text-gray-600">First Vote</p>
                  <p className="text-sm font-medium text-gray-900">
                    {votingHistory.firstVoteDate ? new Date(votingHistory.firstVoteDate).toLocaleDateString() : 'N/A'}
                  </p>
                </div>
                <div className="bg-white rounded-lg shadow p-4">
                  <p className="text-sm text-gray-600">Last Vote</p>
                  <p className="text-sm font-medium text-gray-900">
                    {votingHistory.lastVoteDate ? new Date(votingHistory.lastVoteDate).toLocaleDateString() : 'N/A'}
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-lg shadow overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-200">
                  <h3 className="text-lg font-semibold">Election History</h3>
                </div>
                <div className="divide-y divide-gray-200">
                  {votingHistory.elections.map((election: any, index: number) => (
                    <div key={index} className="px-6 py-4 hover:bg-gray-50">
                      <div className="flex items-center justify-between">
                        <div className="flex-1">
                          <h4 className="font-medium text-gray-900">{election.electionTitle}</h4>
                          <p className="text-sm text-gray-600">
                            Voted on {new Date(election.voteDate).toLocaleString()}
                          </p>
                          <p className="text-xs text-gray-500 mt-1">
                            Block: {election.blockIndex} | Transaction: {election.transactionId.substring(0, 16)}...
                          </p>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className={`flex items-center gap-1 ${
                            election.status === 'confirmed' ? 'text-green-600' : 'text-yellow-600'
                          }`}>
                            {election.status === 'confirmed' ? (
                              <CheckCircle className="w-5 h-5" />
                            ) : (
                              <Clock className="w-5 h-5" />
                            )}
                            <span className="text-sm capitalize">{election.status}</span>
                          </div>
                          {election.hasReceipt && (
                            <button
                              onClick={async () => {
                                const receiptData = await VoteReceiptService.getReceipt(election.receiptId);
                                setReceipt(receiptData);
                                setActiveTab('receipt');
                              }}
                              className="p-2 text-green-600 hover:bg-green-50 rounded-lg"
                            >
                              <Eye className="w-5 h-5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-12 bg-white rounded-lg shadow">
              <p className="text-gray-600">No voting history found</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
