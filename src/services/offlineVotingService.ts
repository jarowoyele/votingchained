import { Vote } from '../types';
import { StorageService } from './storageService';
import { TransactionManager } from './transactionManager';
import { EnhancedBlockchainService } from './enhancedBlockchainService';
import { VoteReceiptService } from './voteReceiptService';

export interface OfflineVote {
  id: string;
  vote: Vote;
  createdAt: Date;
  syncAttempts: number;
  lastSyncAttempt?: Date;
  syncStatus: 'pending' | 'syncing' | 'synced' | 'failed';
  error?: string;
}

export class OfflineVotingService {
  private static readonly OFFLINE_QUEUE_KEY = 'offline_vote_queue';
  private static readonly MAX_SYNC_ATTEMPTS = 5;
  private static readonly SYNC_RETRY_DELAY = 30000;
  private static syncInterval: NodeJS.Timeout | null = null;
  private static isOnline = navigator.onLine;

  static async initialize(): Promise<void> {
    const existingQueue = await StorageService.getItem(this.OFFLINE_QUEUE_KEY);
    if (!existingQueue) {
      await StorageService.setItem(this.OFFLINE_QUEUE_KEY, []);
    }

    this.setupNetworkListeners();
    this.startSyncService();
  }

  private static setupNetworkListeners(): void {
    window.addEventListener('online', () => {
      console.log('Network connection restored');
      this.isOnline = true;
      this.syncPendingVotes();
    });

    window.addEventListener('offline', () => {
      console.log('Network connection lost');
      this.isOnline = false;
    });
  }

  private static startSyncService(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
    }

    this.syncInterval = setInterval(async () => {
      if (this.isOnline) {
        await this.syncPendingVotes();
      }
    }, this.SYNC_RETRY_DELAY);
  }

  static async castOfflineVote(vote: Vote): Promise<OfflineVote> {
    const offlineVote: OfflineVote = {
      id: crypto.randomUUID(),
      vote: {
        ...vote,
        isOffline: true,
        syncStatus: 'pending'
      },
      createdAt: new Date(),
      syncAttempts: 0,
      syncStatus: 'pending'
    };

    const queue = await this.getOfflineQueue();
    queue.push(offlineVote);
    await StorageService.setItem(this.OFFLINE_QUEUE_KEY, queue);

    if (this.isOnline) {
      setTimeout(() => this.syncPendingVotes(), 1000);
    }

    return offlineVote;
  }

  static async syncPendingVotes(): Promise<{
    synced: number;
    failed: number;
    pending: number;
  }> {
    if (!this.isOnline) {
      return { synced: 0, failed: 0, pending: await this.getPendingCount() };
    }

    const queue = await this.getOfflineQueue();
    const pendingVotes = queue.filter(v => v.syncStatus === 'pending' || v.syncStatus === 'failed');

    let syncedCount = 0;
    let failedCount = 0;

    for (const offlineVote of pendingVotes) {
      if (offlineVote.syncAttempts >= this.MAX_SYNC_ATTEMPTS) {
        offlineVote.syncStatus = 'failed';
        offlineVote.error = 'Max sync attempts exceeded';
        failedCount++;
        continue;
      }

      try {
        offlineVote.syncStatus = 'syncing';
        offlineVote.syncAttempts++;
        offlineVote.lastSyncAttempt = new Date();

        const transaction = await TransactionManager.createTransaction(
          'vote',
          offlineVote.vote.voterId,
          {
            voteId: offlineVote.vote.id,
            electionId: offlineVote.vote.electionId,
            candidateId: offlineVote.vote.candidateId,
            timestamp: offlineVote.vote.timestamp,
            offlineVote: true
          }
        );

        await TransactionManager.submitTransaction(transaction);
        await EnhancedBlockchainService.processTransactionBatch();

        const receipt = await VoteReceiptService.generateReceipt(
          offlineVote.vote,
          transaction,
          offlineVote.vote.voterId
        );

        offlineVote.syncStatus = 'synced';
        offlineVote.vote.syncStatus = 'synced';
        offlineVote.vote.blockchainHash = transaction.signature;
        offlineVote.vote.receiptCode = receipt.verificationCode;
        
        syncedCount++;
      } catch (error) {
        offlineVote.syncStatus = 'failed';
        offlineVote.error = error instanceof Error ? error.message : 'Unknown error';
        failedCount++;
      }
    }

    await StorageService.setItem(this.OFFLINE_QUEUE_KEY, queue);

    await this.cleanupSyncedVotes();

    const pendingCount = await this.getPendingCount();

    return {
      synced: syncedCount,
      failed: failedCount,
      pending: pendingCount
    };
  }

  private static async cleanupSyncedVotes(): Promise<void> {
    const queue = await this.getOfflineQueue();
    const retentionDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const filteredQueue = queue.filter(vote => {
      if (vote.syncStatus === 'synced' && new Date(vote.createdAt) < retentionDate) {
        return false;
      }
      return true;
    });

    await StorageService.setItem(this.OFFLINE_QUEUE_KEY, filteredQueue);
  }

  static async getOfflineQueue(): Promise<OfflineVote[]> {
    const queue = await StorageService.getItem(this.OFFLINE_QUEUE_KEY);
    return queue || [];
  }

  static async getPendingVotes(): Promise<OfflineVote[]> {
    const queue = await this.getOfflineQueue();
    return queue.filter(v => v.syncStatus === 'pending');
  }

  static async getSyncedVotes(): Promise<OfflineVote[]> {
    const queue = await this.getOfflineQueue();
    return queue.filter(v => v.syncStatus === 'synced');
  }

  static async getFailedVotes(): Promise<OfflineVote[]> {
    const queue = await this.getOfflineQueue();
    return queue.filter(v => v.syncStatus === 'failed');
  }

  static async getPendingCount(): Promise<number> {
    const pending = await this.getPendingVotes();
    return pending.length;
  }

  static async getOfflineVoteById(id: string): Promise<OfflineVote | null> {
    const queue = await this.getOfflineQueue();
    return queue.find(v => v.id === id) || null;
  }

  static async retryFailedVote(id: string): Promise<boolean> {
    const queue = await this.getOfflineQueue();
    const vote = queue.find(v => v.id === id);

    if (!vote || vote.syncStatus !== 'failed') {
      return false;
    }

    vote.syncStatus = 'pending';
    vote.syncAttempts = 0;
    vote.error = undefined;

    await StorageService.setItem(this.OFFLINE_QUEUE_KEY, queue);

    if (this.isOnline) {
      await this.syncPendingVotes();
    }

    return true;
  }

  static async retryAllFailedVotes(): Promise<number> {
    const queue = await this.getOfflineQueue();
    let retriedCount = 0;

    queue.forEach(vote => {
      if (vote.syncStatus === 'failed') {
        vote.syncStatus = 'pending';
        vote.syncAttempts = 0;
        vote.error = undefined;
        retriedCount++;
      }
    });

    await StorageService.setItem(this.OFFLINE_QUEUE_KEY, queue);

    if (this.isOnline && retriedCount > 0) {
      await this.syncPendingVotes();
    }

    return retriedCount;
  }

  static async deleteOfflineVote(id: string): Promise<boolean> {
    const queue = await this.getOfflineQueue();
    const initialLength = queue.length;
    const filteredQueue = queue.filter(v => v.id !== id);

    if (filteredQueue.length < initialLength) {
      await StorageService.setItem(this.OFFLINE_QUEUE_KEY, filteredQueue);
      return true;
    }

    return false;
  }

  static async clearSyncedVotes(): Promise<number> {
    const queue = await this.getOfflineQueue();
    const syncedVotes = queue.filter(v => v.syncStatus === 'synced');
    const remainingQueue = queue.filter(v => v.syncStatus !== 'synced');

    await StorageService.setItem(this.OFFLINE_QUEUE_KEY, remainingQueue);

    return syncedVotes.length;
  }

  static async getQueueStatistics(): Promise<{
    total: number;
    pending: number;
    syncing: number;
    synced: number;
    failed: number;
    oldestPending?: Date;
    averageSyncTime?: number;
  }> {
    const queue = await this.getOfflineQueue();

    const pending = queue.filter(v => v.syncStatus === 'pending');
    const syncing = queue.filter(v => v.syncStatus === 'syncing');
    const synced = queue.filter(v => v.syncStatus === 'synced');
    const failed = queue.filter(v => v.syncStatus === 'failed');

    const oldestPending = pending.length > 0
      ? pending.reduce((oldest, vote) => 
          new Date(vote.createdAt) < new Date(oldest.createdAt) ? vote : oldest
        ).createdAt
      : undefined;

    const syncedWithTime = synced.filter(v => v.lastSyncAttempt);
    const averageSyncTime = syncedWithTime.length > 0
      ? syncedWithTime.reduce((sum, vote) => {
          const syncTime = new Date(vote.lastSyncAttempt!).getTime() - new Date(vote.createdAt).getTime();
          return sum + syncTime;
        }, 0) / syncedWithTime.length
      : undefined;

    return {
      total: queue.length,
      pending: pending.length,
      syncing: syncing.length,
      synced: synced.length,
      failed: failed.length,
      oldestPending,
      averageSyncTime
    };
  }

  static isNetworkOnline(): boolean {
    return this.isOnline;
  }

  static async exportOfflineQueue(format: 'json' | 'summary'): Promise<string> {
    const queue = await this.getOfflineQueue();
    const stats = await this.getQueueStatistics();

    if (format === 'json') {
      return JSON.stringify({
        queue,
        statistics: stats,
        exportDate: new Date()
      }, null, 2);
    }

    let summary = `Offline Vote Queue Summary\n`;
    summary += `==========================\n\n`;
    summary += `Total Votes: ${stats.total}\n`;
    summary += `Pending: ${stats.pending}\n`;
    summary += `Synced: ${stats.synced}\n`;
    summary += `Failed: ${stats.failed}\n`;
    summary += `Network Status: ${this.isOnline ? 'Online' : 'Offline'}\n\n`;

    if (stats.oldestPending) {
      summary += `Oldest Pending Vote: ${new Date(stats.oldestPending).toLocaleString()}\n`;
    }

    if (stats.averageSyncTime) {
      summary += `Average Sync Time: ${Math.round(stats.averageSyncTime / 1000)}s\n`;
    }

    summary += `\nQueue Details:\n`;
    summary += `--------------\n`;

    queue.forEach((vote, index) => {
      summary += `${index + 1}. Vote ID: ${vote.vote.id.substring(0, 8)}\n`;
      summary += `   Status: ${vote.syncStatus}\n`;
      summary += `   Created: ${new Date(vote.createdAt).toLocaleString()}\n`;
      summary += `   Attempts: ${vote.syncAttempts}\n`;
      if (vote.error) {
        summary += `   Error: ${vote.error}\n`;
      }
      summary += `\n`;
    });

    return summary;
  }

  static stopSyncService(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
  }
}
