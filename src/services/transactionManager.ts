import { BlockchainTransaction } from '../types';
import { StorageService } from './storageService';
import { CryptoService } from './cryptoService';

export class TransactionManager {
  private static readonly TRANSACTION_POOL_KEY = 'transaction_pool';
  private static readonly MAX_POOL_SIZE = 1000;
  private static readonly BATCH_SIZE = 10;

  static async initialize(): Promise<void> {
    const pool = await StorageService.getItem(this.TRANSACTION_POOL_KEY);
    if (!pool) {
      await StorageService.setItem(this.TRANSACTION_POOL_KEY, []);
    }
  }

  static async createTransaction(
    type: BlockchainTransaction['type'],
    from: string,
    data: any,
    to?: string
  ): Promise<BlockchainTransaction> {
    const transaction: BlockchainTransaction = {
      id: crypto.randomUUID(),
      type,
      from,
      to,
      data,
      timestamp: new Date(),
      signature: '',
      status: 'pending',
      gasLimit: this.calculateGasLimit(type),
      gasUsed: 0
    };

    transaction.signature = await this.signTransaction(transaction);

    return transaction;
  }

  static async submitTransaction(transaction: BlockchainTransaction): Promise<void> {
    const validationResult = await this.validateTransaction(transaction);
    
    if (!validationResult.valid) {
      const { BlockchainLogService } = await import('./blockchainLogService');
      await BlockchainLogService.createLog({
        eventType: 'transaction_failed',
        severity: 'error',
        message: `Transaction ${transaction.id.substring(0, 8)} validation failed: ${validationResult.reason}`,
        details: {
          transactionId: transaction.id,
          type: transaction.type,
          from: transaction.from,
          to: transaction.to,
          userId: transaction.from,
          voterId: transaction.data?.voterId,
          electionId: transaction.data?.electionId,
          reason: validationResult.reason
        },
        transactionId: transaction.id
      });
      throw new Error(`Transaction validation failed: ${validationResult.reason}`);
    }

    const pool = await this.getTransactionPool();
    
    if (pool.length >= this.MAX_POOL_SIZE) {
      throw new Error('Transaction pool is full');
    }

    pool.push(transaction);
    await StorageService.setItem(this.TRANSACTION_POOL_KEY, pool);

    // Log transaction submission to blockchain logs
    const { BlockchainLogService } = await import('./blockchainLogService');
    const log = await BlockchainLogService.createLog({
      eventType: 'transaction_submitted',
      severity: 'info',
      message: `${this.getTransactionTypeLabel(transaction.type)} transaction submitted`,
      details: {
        transactionId: transaction.id,
        type: transaction.type,
        from: transaction.from,
        to: transaction.to,
        userId: transaction.from,
        voterId: transaction.data?.voterId,
        electionId: transaction.data?.electionId,
        candidateId: transaction.data?.candidateId,
        timestamp: transaction.timestamp,
        gasLimit: transaction.gasLimit,
        status: transaction.status
      },
      transactionId: transaction.id
    });
    console.log('Transaction submitted log created:', log.id, log.message);
  }

  static async validateTransaction(transaction: BlockchainTransaction): Promise<{ valid: boolean; reason?: string }> {
    if (!transaction.id || !transaction.signature) {
      return { valid: false, reason: 'Missing transaction ID or signature' };
    }

    if (!transaction.from) {
      return { valid: false, reason: 'Missing sender address' };
    }

    if (!transaction.data) {
      return { valid: false, reason: 'Missing transaction data' };
    }

    const validTypes: BlockchainTransaction['type'][] = ['vote', 'election_create', 'election_update', 'voter_register', 'smart_contract'];
    if (!validTypes.includes(transaction.type)) {
      return { valid: false, reason: 'Invalid transaction type' };
    }

    return { valid: true };
  }

  private static async signTransaction(transaction: BlockchainTransaction): Promise<string> {
    const transactionData = JSON.stringify({
      id: transaction.id,
      type: transaction.type,
      from: transaction.from,
      to: transaction.to,
      data: transaction.data,
      timestamp: transaction.timestamp
    });

    return await CryptoService.generateHash(transactionData);
  }

  static async getTransactionPool(): Promise<BlockchainTransaction[]> {
    const pool = await StorageService.getItem(this.TRANSACTION_POOL_KEY);
    return pool || [];
  }

  static async getPendingTransactions(limit?: number): Promise<BlockchainTransaction[]> {
    const pool = await this.getTransactionPool();
    const pending = pool.filter(tx => tx.status === 'pending');
    
    if (limit) {
      return pending.slice(0, limit);
    }
    
    return pending;
  }

  static async getTransactionsByType(type: BlockchainTransaction['type']): Promise<BlockchainTransaction[]> {
    const pool = await this.getTransactionPool();
    return pool.filter(tx => tx.type === type);
  }

  static async getTransactionById(id: string): Promise<BlockchainTransaction | null> {
    const pool = await this.getTransactionPool();
    return pool.find(tx => tx.id === id) || null;
  }

  static async getBatchForProcessing(): Promise<BlockchainTransaction[]> {
    const pending = await this.getPendingTransactions();
    
    pending.sort((a, b) => {
      const priorityOrder = { vote: 1, smart_contract: 2, election_update: 3, election_create: 4, voter_register: 5 };
      const aPriority = priorityOrder[a.type] || 999;
      const bPriority = priorityOrder[b.type] || 999;
      
      if (aPriority !== bPriority) {
        return aPriority - bPriority;
      }
      
      return a.timestamp.getTime() - b.timestamp.getTime();
    });

    return pending.slice(0, this.BATCH_SIZE);
  }

  static async markTransactionConfirmed(transactionId: string, blockIndex: number, gasUsed: number): Promise<void> {
    const pool = await this.getTransactionPool();
    const transaction = pool.find(tx => tx.id === transactionId);
    
    if (transaction) {
      transaction.status = 'confirmed';
      transaction.blockIndex = blockIndex;
      transaction.gasUsed = gasUsed;
      await StorageService.setItem(this.TRANSACTION_POOL_KEY, pool);

      // Log transaction confirmation to blockchain logs
      const { BlockchainLogService } = await import('./blockchainLogService');
      const log = await BlockchainLogService.createLog({
        eventType: 'transaction_confirmed',
        severity: 'info',
        message: `${this.getTransactionTypeLabel(transaction.type)} transaction confirmed in block ${blockIndex}`,
        details: {
          transactionId: transaction.id,
          type: transaction.type,
          from: transaction.from,
          to: transaction.to,
          userId: transaction.from,
          voterId: transaction.data?.voterId,
          electionId: transaction.data?.electionId,
          candidateId: transaction.data?.candidateId,
          blockIndex,
          gasUsed,
          status: 'confirmed'
        },
        blockIndex,
        transactionId: transaction.id
      });
      console.log('Transaction confirmed log created:', log.id, log.message);
    }
  }

  static async markTransactionFailed(transactionId: string, reason?: string): Promise<void> {
    const pool = await this.getTransactionPool();
    const transaction = pool.find(tx => tx.id === transactionId);
    
    if (transaction) {
      transaction.status = 'failed';
      await StorageService.setItem(this.TRANSACTION_POOL_KEY, pool);

      const { BlockchainLogService } = await import('./blockchainLogService');
      await BlockchainLogService.createLog({
        eventType: 'transaction_failed',
        severity: 'error',
        message: `${this.getTransactionTypeLabel(transaction.type)} transaction failed${reason ? ': ' + reason : ''}`,
        details: {
          transactionId: transaction.id,
          type: transaction.type,
          from: transaction.from,
          to: transaction.to,
          userId: transaction.from,
          voterId: transaction.data?.voterId,
          electionId: transaction.data?.electionId,
          reason,
          status: 'failed'
        },
        transactionId: transaction.id
      });
    }
  }

  static async removePendingTransaction(transactionId: string): Promise<void> {
    const pool = await this.getTransactionPool();
    const updatedPool = pool.filter(tx => tx.id !== transactionId);
    await StorageService.setItem(this.TRANSACTION_POOL_KEY, updatedPool);
  }

  static async clearConfirmedTransactions(olderThan?: Date): Promise<number> {
    const pool = await this.getTransactionPool();
    const cutoffTime = olderThan || new Date(Date.now() - 24 * 60 * 60 * 1000); // Default: 24 hours ago
    
    const filteredPool = pool.filter(tx => {
      if (tx.status !== 'confirmed') return true;
      return tx.timestamp > cutoffTime;
    });

    const removedCount = pool.length - filteredPool.length;
    await StorageService.setItem(this.TRANSACTION_POOL_KEY, filteredPool);
    
    return removedCount;
  }

  private static calculateGasLimit(type: BlockchainTransaction['type']): number {
    const gasLimits = {
      vote: 100,
      election_create: 500,
      election_update: 300,
      voter_register: 200,
      smart_contract: 1000
    };

    return gasLimits[type] || 100;
  }

  static async getTransactionStats(): Promise<{
    totalTransactions: number;
    pendingTransactions: number;
    confirmedTransactions: number;
    failedTransactions: number;
    transactionsByType: Record<string, number>;
    averageGasUsed: number;
  }> {
    const pool = await this.getTransactionPool();
    
    const transactionsByType: Record<string, number> = {};
    let totalGasUsed = 0;
    let confirmedCount = 0;

    pool.forEach(tx => {
      transactionsByType[tx.type] = (transactionsByType[tx.type] || 0) + 1;
      if (tx.status === 'confirmed' && tx.gasUsed) {
        totalGasUsed += tx.gasUsed;
        confirmedCount++;
      }
    });

    return {
      totalTransactions: pool.length,
      pendingTransactions: pool.filter(tx => tx.status === 'pending').length,
      confirmedTransactions: pool.filter(tx => tx.status === 'confirmed').length,
      failedTransactions: pool.filter(tx => tx.status === 'failed').length,
      transactionsByType,
      averageGasUsed: confirmedCount > 0 ? totalGasUsed / confirmedCount : 0
    };
  }

  static async verifyTransactionSignature(transaction: BlockchainTransaction): Promise<boolean> {
    const expectedSignature = await this.signTransaction(transaction);
    return transaction.signature === expectedSignature;
  }

  static async getTransactionStatus(transactionId: string): Promise<{
    transaction: BlockchainTransaction | null;
    status: 'pending' | 'confirmed' | 'failed' | 'not_found';
    blockIndex?: number;
    confirmations?: number;
    estimatedConfirmationTime?: number;
    message: string;
  }> {
    const pool = await this.getTransactionPool();
    const transaction = pool.find(tx => tx.id === transactionId);

    if (!transaction) {
      return {
        transaction: null,
        status: 'not_found',
        message: 'Transaction not found'
      };
    }

    if (transaction.status === 'confirmed') {
      const confirmations = transaction.blockIndex !== undefined 
        ? await this.getConfirmationCount(transaction.blockIndex)
        : 0;

      return {
        transaction,
        status: 'confirmed',
        blockIndex: transaction.blockIndex,
        confirmations,
        message: `Transaction confirmed in block ${transaction.blockIndex} with ${confirmations} confirmations`
      };
    }

    if (transaction.status === 'failed') {
      return {
        transaction,
        status: 'failed',
        message: 'Transaction failed during processing'
      };
    }

    const estimatedTime = await this.estimateConfirmationTime(transaction);

    return {
      transaction,
      status: 'pending',
      estimatedConfirmationTime: estimatedTime,
      message: `Transaction pending, estimated confirmation in ${Math.round(estimatedTime / 1000)}s`
    };
  }

  private static async getConfirmationCount(blockIndex: number): Promise<number> {
    const EnhancedBlockchainService = (await import('./enhancedBlockchainService')).EnhancedBlockchainService;
    const blockchain = await EnhancedBlockchainService.getBlockchain();
    return blockchain.length - blockIndex;
  }

  private static async estimateConfirmationTime(transaction: BlockchainTransaction): Promise<number> {
    const pool = await this.getTransactionPool();
    const pendingBefore = pool.filter(tx => 
      tx.status === 'pending' && 
      tx.timestamp < transaction.timestamp
    ).length;

    const avgBlockTime = 3000;
    const transactionsPerBlock = this.BATCH_SIZE;
    const blocksUntilConfirmation = Math.ceil(pendingBefore / transactionsPerBlock) + 1;

    return blocksUntilConfirmation * avgBlockTime;
  }

  static async getTransactionsByVoter(voterId: string): Promise<BlockchainTransaction[]> {
    const pool = await this.getTransactionPool();
    return pool.filter(tx => 
      tx.from === voterId || 
      (tx.data && tx.data.voterId === voterId)
    );
  }

  static async getVoteTransactionsByVoter(voterId: string): Promise<BlockchainTransaction[]> {
    const pool = await this.getTransactionPool();
    return pool.filter(tx => 
      tx.type === 'vote' && 
      (tx.from === voterId || tx.data?.voterId === voterId)
    );
  }

  static async watchTransaction(
    transactionId: string,
    onUpdate: (status: any) => void,
    pollInterval: number = 2000
  ): Promise<() => void> {
    const intervalId = setInterval(async () => {
      const status = await this.getTransactionStatus(transactionId);
      onUpdate(status);

      if (status.status === 'confirmed' || status.status === 'failed' || status.status === 'not_found') {
        clearInterval(intervalId);
      }
    }, pollInterval);

    return () => clearInterval(intervalId);
  }

  static async getRecentTransactions(limit: number = 10): Promise<BlockchainTransaction[]> {
    const pool = await this.getTransactionPool();
    return pool
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(0, limit);
  }

  static async getTransactionsByElection(electionId: string): Promise<BlockchainTransaction[]> {
    const pool = await this.getTransactionPool();
    return pool.filter(tx => 
      tx.data && 
      (tx.data.electionId === electionId || tx.data.election?.id === electionId)
    );
  }

  static async getTransactionTimeline(transactionId: string): Promise<{
    created: Date;
    pending: Date;
    confirmed?: Date;
    failed?: Date;
    blockIndex?: number;
    totalTime?: number;
  } | null> {
    const transaction = await this.getTransactionById(transactionId);
    
    if (!transaction) {
      return null;
    }

    const timeline: any = {
      created: transaction.timestamp,
      pending: transaction.timestamp,
      blockIndex: transaction.blockIndex
    };

    if (transaction.status === 'confirmed' && transaction.blockIndex !== undefined) {
      const EnhancedBlockchainService = (await import('./enhancedBlockchainService')).EnhancedBlockchainService;
      const blockchain = await EnhancedBlockchainService.getBlockchain();
      const block = blockchain[transaction.blockIndex];
      
      if (block) {
        timeline.confirmed = block.timestamp;
        timeline.totalTime = new Date(block.timestamp).getTime() - transaction.timestamp.getTime();
      }
    }

    if (transaction.status === 'failed') {
      timeline.failed = new Date();
    }

    return timeline;
  }

  private static getTransactionTypeLabel(type: BlockchainTransaction['type']): string {
    const labels: Record<BlockchainTransaction['type'], string> = {
      vote: 'Vote cast',
      election_create: 'Election creation',
      election_update: 'Election update',
      voter_register: 'Voter registration',
      smart_contract: 'Smart contract'
    };
    return labels[type] || type;
  }
}
