import { BlockchainTransaction, BlockchainBlock } from '../types';
import { EnhancedBlockchainService } from './enhancedBlockchainService';
import { StorageService } from './storageService';

export interface BlockchainLog {
  id: string;
  timestamp: Date;
  eventType: 'block_created' | 'transaction_submitted' | 'transaction_confirmed' | 'transaction_failed' | 'consensus_change' | 'validator_change' | 'network_event';
  severity: 'info' | 'warning' | 'error' | 'critical';
  message: string;
  details: any;
  blockIndex?: number;
  transactionId?: string;
  nodeId?: string;
}

export class BlockchainLogService {
  private static readonly LOGS_KEY = 'blockchain_logs';
  private static readonly MAX_LOGS = 10000;
  private static readonly LOG_RETENTION_DAYS = 90;
  private static logSubscribers: ((log: BlockchainLog) => void)[] = [];

  static async initialize(): Promise<void> {
    const existingLogs = await StorageService.getItem(this.LOGS_KEY);
    if (!existingLogs) {
      await StorageService.setItem(this.LOGS_KEY, []);
    }

    await this.startBlockchainMonitoring();
  }

  private static async startBlockchainMonitoring(): Promise<void> {
    setInterval(async () => {
      await this.captureBlockchainEvents();
    }, 5000);
  }

  private static async captureBlockchainEvents(): Promise<void> {
    const blockchain = await EnhancedBlockchainService.getBlockchain();
    const lastProcessedBlock = await this.getLastProcessedBlock();

    for (let i = lastProcessedBlock + 1; i < blockchain.length; i++) {
      const block = blockchain[i];
      await this.logBlockCreation(block);

      if (block.transactions) {
        for (const tx of block.transactions) {
          await this.logTransaction(tx, block.index);
        }
      }
    }

    if (blockchain.length > 0) {
      await this.setLastProcessedBlock(blockchain.length - 1);
    }
  }

  private static async logBlockCreation(block: BlockchainBlock): Promise<void> {
    await this.createLog({
      eventType: 'block_created',
      severity: 'info',
      message: `Block ${block.index} created`,
      details: {
        blockIndex: block.index,
        hash: block.hash,
        previousHash: block.previousHash,
        transactionCount: block.transactions?.length || 0,
        validator: block.validator,
        timestamp: block.timestamp
      },
      blockIndex: block.index
    });
  }

  private static async logTransaction(tx: BlockchainTransaction, blockIndex: number): Promise<void> {
    const eventType = tx.status === 'confirmed' 
      ? 'transaction_confirmed' 
      : tx.status === 'failed' 
        ? 'transaction_failed' 
        : 'transaction_submitted';

    const severity = tx.status === 'failed' ? 'warning' : 'info';

    await this.createLog({
      eventType,
      severity,
      message: `Transaction ${tx.id.substring(0, 8)} ${tx.status}`,
      details: {
        transactionId: tx.id,
        type: tx.type,
        from: tx.from,
        to: tx.to,
        status: tx.status,
        gasUsed: tx.gasUsed,
        data: tx.data
      },
      blockIndex,
      transactionId: tx.id
    });
  }

  static async createLog(logData: Omit<BlockchainLog, 'id' | 'timestamp'>): Promise<BlockchainLog> {
    const log: BlockchainLog = {
      id: crypto.randomUUID(),
      timestamp: new Date(),
      ...logData
    };

    const logs = await this.getAllLogs();
    logs.push(log);

    if (logs.length > this.MAX_LOGS) {
      logs.shift();
    }

    await StorageService.setItem(this.LOGS_KEY, logs);

    this.notifySubscribers(log);

    return log;
  }

  static async getAllLogs(limit?: number): Promise<BlockchainLog[]> {
    const logs = await StorageService.getItem(this.LOGS_KEY) || [];
    
    if (limit) {
      return logs.slice(-limit).reverse();
    }
    
    return logs.reverse();
  }

  static async getLogsByType(eventType: BlockchainLog['eventType'], limit?: number): Promise<BlockchainLog[]> {
    const allLogs = await this.getAllLogs();
    const filtered = allLogs.filter(log => log.eventType === eventType);
    
    if (limit) {
      return filtered.slice(0, limit);
    }
    
    return filtered;
  }

  static async getLogsBySeverity(severity: BlockchainLog['severity'], limit?: number): Promise<BlockchainLog[]> {
    const allLogs = await this.getAllLogs();
    const filtered = allLogs.filter(log => log.severity === severity);
    
    if (limit) {
      return filtered.slice(0, limit);
    }
    
    return filtered;
  }

  static async getLogsByTimeRange(startDate: Date, endDate: Date): Promise<BlockchainLog[]> {
    const allLogs = await this.getAllLogs();
    return allLogs.filter(log => {
      const logDate = new Date(log.timestamp);
      return logDate >= startDate && logDate <= endDate;
    });
  }

  static async getLogsByBlock(blockIndex: number): Promise<BlockchainLog[]> {
    const allLogs = await this.getAllLogs();
    return allLogs.filter(log => log.blockIndex === blockIndex);
  }

  static async getLogsByTransaction(transactionId: string): Promise<BlockchainLog[]> {
    const allLogs = await this.getAllLogs();
    return allLogs.filter(log => log.transactionId === transactionId);
  }

  static async getRealtimeLogs(callback: (log: BlockchainLog) => void): Promise<() => void> {
    this.logSubscribers.push(callback);

    return () => {
      this.logSubscribers = this.logSubscribers.filter(cb => cb !== callback);
    };
  }

  private static notifySubscribers(log: BlockchainLog): void {
    this.logSubscribers.forEach(callback => {
      try {
        callback(log);
      } catch (error) {
        console.error('Error notifying log subscriber:', error);
      }
    });
  }

  static async getLogStatistics(): Promise<{
    totalLogs: number;
    logsByType: Record<string, number>;
    logsBySeverity: Record<string, number>;
    recentErrors: number;
    recentWarnings: number;
  }> {
    const allLogs = await this.getAllLogs();
    const last24Hours = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const logsByType: Record<string, number> = {};
    const logsBySeverity: Record<string, number> = {};
    let recentErrors = 0;
    let recentWarnings = 0;

    allLogs.forEach(log => {
      logsByType[log.eventType] = (logsByType[log.eventType] || 0) + 1;
      logsBySeverity[log.severity] = (logsBySeverity[log.severity] || 0) + 1;

      const logDate = new Date(log.timestamp);
      if (logDate >= last24Hours) {
        if (log.severity === 'error' || log.severity === 'critical') {
          recentErrors++;
        } else if (log.severity === 'warning') {
          recentWarnings++;
        }
      }
    });

    return {
      totalLogs: allLogs.length,
      logsByType,
      logsBySeverity,
      recentErrors,
      recentWarnings
    };
  }

  static async searchLogs(query: string): Promise<BlockchainLog[]> {
    const allLogs = await this.getAllLogs();
    const lowerQuery = query.toLowerCase();

    return allLogs.filter(log => 
      log.message.toLowerCase().includes(lowerQuery) ||
      log.eventType.toLowerCase().includes(lowerQuery) ||
      JSON.stringify(log.details).toLowerCase().includes(lowerQuery)
    );
  }

  static async exportLogs(format: 'json' | 'csv', startDate?: Date, endDate?: Date): Promise<string> {
    let logs = await this.getAllLogs();

    if (startDate && endDate) {
      logs = await this.getLogsByTimeRange(startDate, endDate);
    }

    if (format === 'json') {
      return JSON.stringify(logs, null, 2);
    }

    let csv = 'ID,Timestamp,Event Type,Severity,Message,Block Index,Transaction ID\n';
    logs.forEach(log => {
      csv += `${log.id},${log.timestamp},${log.eventType},${log.severity},"${log.message}",${log.blockIndex || ''},${log.transactionId || ''}\n`;
    });

    return csv;
  }

  static async clearOldLogs(): Promise<number> {
    const allLogs = await this.getAllLogs();
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.LOG_RETENTION_DAYS);

    const filteredLogs = allLogs.filter(log => new Date(log.timestamp) >= cutoffDate);
    const removedCount = allLogs.length - filteredLogs.length;

    await StorageService.setItem(this.LOGS_KEY, filteredLogs.reverse());

    return removedCount;
  }

  private static async getLastProcessedBlock(): Promise<number> {
    const lastProcessed = await StorageService.getItem('last_processed_block');
    return lastProcessed || -1;
  }

  private static async setLastProcessedBlock(blockIndex: number): Promise<void> {
    await StorageService.setItem('last_processed_block', blockIndex);
  }

  static async logConsensusChange(details: any): Promise<void> {
    await this.createLog({
      eventType: 'consensus_change',
      severity: 'info',
      message: 'Consensus mechanism changed',
      details
    });
  }

  static async logValidatorChange(details: any): Promise<void> {
    await this.createLog({
      eventType: 'validator_change',
      severity: 'info',
      message: 'Validator set updated',
      details
    });
  }

  static async logNetworkEvent(message: string, severity: BlockchainLog['severity'], details: any): Promise<void> {
    await this.createLog({
      eventType: 'network_event',
      severity,
      message,
      details
    });
  }
}
