import { BlockchainTransaction, VoteReceipt } from '../types';
import { EnhancedBlockchainService } from './enhancedBlockchainService';
import { VoteReceiptService } from './voteReceiptService';
import { ElectionService } from './electionService';
import { CryptoService } from './cryptoService';

export class VotingHistoryService {
  
  static async getVoterHistory(voterId: string): Promise<{
    totalVotes: number;
    elections: {
      electionId: string;
      electionTitle: string;
      voteDate: Date;
      blockIndex: number;
      transactionId: string;
      hasReceipt: boolean;
      receiptId?: string;
      status: 'confirmed' | 'pending' | 'failed';
    }[];
    firstVoteDate?: Date;
    lastVoteDate?: Date;
  }> {
    const blockchain = await EnhancedBlockchainService.getBlockchain();
    const voteHistory: any[] = [];

    blockchain.forEach(block => {
      block.transactions?.forEach(tx => {
        if (
          tx.type === 'vote' && 
          tx.status === 'confirmed' && 
          (tx.from === voterId || tx.data?.voterId === voterId)
        ) {
          voteHistory.push({
            electionId: tx.data?.electionId,
            voteDate: tx.timestamp,
            blockIndex: tx.blockIndex || block.index,
            transactionId: tx.id,
            status: tx.status
          });
        }
      });
    });

    const enrichedHistory = await Promise.all(
      voteHistory.map(async (vote) => {
        const election = await ElectionService.getElectionById(vote.electionId);
        const receipt = await VoteReceiptService.getReceiptByTransaction(vote.transactionId);

        return {
          ...vote,
          electionTitle: election?.title || 'Unknown Election',
          hasReceipt: !!receipt,
          receiptId: receipt?.id
        };
      })
    );

    enrichedHistory.sort((a, b) => b.voteDate.getTime() - a.voteDate.getTime());

    const firstVote = enrichedHistory[enrichedHistory.length - 1];
    const lastVote = enrichedHistory[0];

    return {
      totalVotes: enrichedHistory.length,
      elections: enrichedHistory,
      firstVoteDate: firstVote?.voteDate,
      lastVoteDate: lastVote?.voteDate
    };
  }

  static async getVoterHistoryByElection(voterId: string, electionId: string): Promise<{
    voted: boolean;
    voteDate?: Date;
    blockIndex?: number;
    transactionId?: string;
    receipt?: VoteReceipt;
    confirmations?: number;
  }> {
    const blockchain = await EnhancedBlockchainService.getBlockchain();
    
    let voteTransaction: BlockchainTransaction | null = null;
    let voteBlock: number | undefined;

    for (const block of blockchain) {
      const tx = block.transactions?.find(tx => 
        tx.type === 'vote' && 
        tx.status === 'confirmed' &&
        tx.data?.electionId === electionId &&
        (tx.from === voterId || tx.data?.voterId === voterId)
      );

      if (tx) {
        voteTransaction = tx;
        voteBlock = block.index;
        break;
      }
    }

    if (!voteTransaction || voteBlock === undefined) {
      return { voted: false };
    }

    const receipt = await VoteReceiptService.getReceiptByTransaction(voteTransaction.id);
    const confirmations = blockchain.length - voteBlock;

    return {
      voted: true,
      voteDate: voteTransaction.timestamp,
      blockIndex: voteBlock,
      transactionId: voteTransaction.id,
      receipt: receipt || undefined,
      confirmations
    };
  }

  static async verifyVoteOnBlockchain(
    voterId: string, 
    electionId: string, 
    receiptCode: string
  ): Promise<{
    verified: boolean;
    voteExists: boolean;
    receiptValid: boolean;
    blockIndex?: number;
    timestamp?: Date;
    message: string;
  }> {
    const history = await this.getVoterHistoryByElection(voterId, electionId);

    if (!history.voted) {
      return {
        verified: false,
        voteExists: false,
        receiptValid: false,
        message: 'No vote found for this election'
      };
    }

    if (!history.receipt) {
      return {
        verified: false,
        voteExists: true,
        receiptValid: false,
        message: 'Vote exists but receipt not found'
      };
    }

    const receiptVerification = await VoteReceiptService.verifyReceipt(history.receipt.id);

    if (receiptVerification.valid && history.receipt.verificationCode === receiptCode) {
      return {
        verified: true,
        voteExists: true,
        receiptValid: true,
        blockIndex: history.blockIndex,
        timestamp: history.voteDate,
        message: 'Vote and receipt verified successfully on blockchain'
      };
    }

    return {
      verified: false,
      voteExists: true,
      receiptValid: false,
      message: 'Receipt verification failed'
    };
  }

  static async getVotingStatistics(voterId: string): Promise<{
    totalElectionsVoted: number;
    participationRate: number;
    averageVotingTime?: number;
    electionTypes: Record<string, number>;
    votingTrend: { month: string; count: number }[];
  }> {
    const history = await this.getVoterHistory(voterId);
    
    const electionTypes: Record<string, number> = {};
    const monthlyVotes: Record<string, number> = {};

    const elections = await Promise.all(
      history.elections.map(async (vote) => {
        const election = await ElectionService.getElectionById(vote.electionId);
        return { ...vote, electionType: election?.type };
      })
    );

    elections.forEach(vote => {
      if (vote.electionType) {
        electionTypes[vote.electionType] = (electionTypes[vote.electionType] || 0) + 1;
      }

      const monthKey = new Date(vote.voteDate).toISOString().substring(0, 7);
      monthlyVotes[monthKey] = (monthlyVotes[monthKey] || 0) + 1;
    });

    const allElections = await ElectionService.getAllElections();
    const eligibleElections = allElections.length;
    const participationRate = eligibleElections > 0 
      ? (history.totalVotes / eligibleElections) * 100 
      : 0;

    const votingTrend = Object.entries(monthlyVotes)
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => a.month.localeCompare(b.month));

    return {
      totalElectionsVoted: history.totalVotes,
      participationRate,
      electionTypes,
      votingTrend
    };
  }

  static async getSecureVoteProof(voterId: string, electionId: string): Promise<{
    proof: string;
    merkleProof: string[];
    blockHash: string;
    timestamp: Date;
  } | null> {
    const history = await this.getVoterHistoryByElection(voterId, electionId);

    if (!history.voted || history.blockIndex === undefined) {
      return null;
    }

    const blockchain = await EnhancedBlockchainService.getBlockchain();
    const block = blockchain[history.blockIndex];

    if (!block) {
      return null;
    }

    const voteData = {
      voterId,
      electionId,
      blockIndex: history.blockIndex,
      timestamp: history.voteDate
    };

    const proof = await CryptoService.generateHash(JSON.stringify(voteData));

    return {
      proof,
      merkleProof: history.receipt?.merkleProof || [],
      blockHash: block.hash,
      timestamp: block.timestamp
    };
  }

  static async exportVotingHistory(voterId: string, format: 'json' | 'summary'): Promise<string> {
    const history = await this.getVoterHistory(voterId);
    const statistics = await this.getVotingStatistics(voterId);

    if (format === 'json') {
      return JSON.stringify({
        voterId,
        history,
        statistics,
        exportDate: new Date()
      }, null, 2);
    }

    let summary = `Voting History Summary\n`;
    summary += `=====================\n\n`;
    summary += `Voter ID: ${voterId}\n`;
    summary += `Total Elections Voted: ${history.totalVotes}\n`;
    summary += `Participation Rate: ${statistics.participationRate.toFixed(2)}%\n`;
    summary += `First Vote: ${history.firstVoteDate?.toLocaleDateString() || 'N/A'}\n`;
    summary += `Last Vote: ${history.lastVoteDate?.toLocaleDateString() || 'N/A'}\n\n`;
    summary += `Election Details:\n`;
    summary += `------------------\n`;

    history.elections.forEach((election, index) => {
      summary += `${index + 1}. ${election.electionTitle}\n`;
      summary += `   Date: ${new Date(election.voteDate).toLocaleString()}\n`;
      summary += `   Block: ${election.blockIndex}\n`;
      summary += `   Status: ${election.status}\n`;
      summary += `   Receipt: ${election.hasReceipt ? 'Available' : 'Not Available'}\n\n`;
    });

    return summary;
  }

  static async hasVotedInElection(voterId: string, electionId: string): Promise<boolean> {
    const history = await this.getVoterHistoryByElection(voterId, electionId);
    return history.voted;
  }

  static async getVotingActivity(voterId: string, days: number = 30): Promise<{
    recentVotes: number;
    activity: { date: string; electionTitle: string }[];
  }> {
    const history = await this.getVoterHistory(voterId);
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const recentVotes = history.elections.filter(
      vote => new Date(vote.voteDate) >= cutoffDate
    );

    const activity = recentVotes.map(vote => ({
      date: new Date(vote.voteDate).toLocaleDateString(),
      electionTitle: vote.electionTitle
    }));

    return {
      recentVotes: recentVotes.length,
      activity
    };
  }
}
