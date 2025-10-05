import { ElectionResult } from '../types';
import { EnhancedBlockchainService } from './enhancedBlockchainService';
import { StorageService } from './storageService';
import { ElectionService } from './electionService';

export class ElectionResultsService {
  private static readonly RESULTS_CACHE_KEY = 'election_results_cache';
  private static readonly CACHE_DURATION = 30000;

  static async getRealtimeResults(electionId: string): Promise<ElectionResult> {
    const cached = await this.getCachedResults(electionId);
    
    if (cached && this.isCacheValid(cached.lastUpdated)) {
      return cached;
    }

    const blockchain = await EnhancedBlockchainService.getBlockchain();
    const election = await ElectionService.getElectionById(electionId);
    const candidates = await ElectionService.getCandidatesByElection(electionId);

    if (!election || !candidates) {
      throw new Error('Election or candidates not found');
    }

    const voteBlocks = blockchain.filter(block => 
      block.transactions && 
      block.transactions.some(tx => 
        tx.type === 'vote' && 
        tx.status === 'confirmed' && 
        tx.data?.electionId === electionId
      )
    );

    const voteCounts: Record<string, number> = {};
    let totalVotes = 0;

    voteBlocks.forEach(block => {
      block.transactions?.forEach(tx => {
        if (tx.type === 'vote' && tx.status === 'confirmed' && tx.data?.electionId === electionId) {
          const candidateId = tx.data.candidateId;
          voteCounts[candidateId] = (voteCounts[candidateId] || 0) + 1;
          totalVotes++;
        }
      });
    });

    const candidateResults = candidates.map((candidate: any) => ({
      candidateId: candidate.id,
      candidateName: candidate.name,
      party: candidate.party,
      voteCount: voteCounts[candidate.id] || 0,
      percentage: totalVotes > 0 ? ((voteCounts[candidate.id] || 0) / totalVotes) * 100 : 0
    }));

    candidateResults.sort((a: any, b: any) => b.voteCount - a.voteCount);

    const turnoutRate = await this.calculateTurnoutRate(electionId, totalVotes);

    const results: ElectionResult = {
      electionId,
      candidateResults,
      totalVotes,
      turnoutRate,
      lastUpdated: new Date()
    };

    await this.cacheResults(results);

    return results;
  }

  private static async calculateTurnoutRate(electionId: string, totalVotes: number): Promise<number> {
    const election = await ElectionService.getElectionById(electionId);
    
    if (!election) {
      return 0;
    }

    const VoterDatabaseService = (await import('./voterDatabaseService')).VoterDatabaseService;
    const eligibleVoters = await VoterDatabaseService.getEligibleVoters(electionId);
    
    if (eligibleVoters.length === 0) {
      return 0;
    }

    return (totalVotes / eligibleVoters.length) * 100;
  }

  private static async getCachedResults(electionId: string): Promise<ElectionResult | null> {
    const cache = await StorageService.getItem(this.RESULTS_CACHE_KEY) || {};
    return cache[electionId] || null;
  }

  private static async cacheResults(results: ElectionResult): Promise<void> {
    const cache = await StorageService.getItem(this.RESULTS_CACHE_KEY) || {};
    cache[results.electionId] = results;
    await StorageService.setItem(this.RESULTS_CACHE_KEY, cache);
  }

  private static isCacheValid(lastUpdated: Date): boolean {
    const now = new Date().getTime();
    const cacheTime = new Date(lastUpdated).getTime();
    return (now - cacheTime) < this.CACHE_DURATION;
  }

  static async subscribeToResults(
    electionId: string,
    onUpdate: (results: ElectionResult) => void,
    pollInterval: number = 10000
  ): Promise<() => void> {
    const intervalId = setInterval(async () => {
      try {
        const results = await this.getRealtimeResults(electionId);
        onUpdate(results);
      } catch (error) {
        console.error('Error fetching election results:', error);
      }
    }, pollInterval);

    const initialResults = await this.getRealtimeResults(electionId);
    onUpdate(initialResults);

    return () => clearInterval(intervalId);
  }

  static async getResultsByCandidate(electionId: string, candidateId: string): Promise<{
    candidateId: string;
    candidateName: string;
    party: string;
    voteCount: number;
    percentage: number;
    rank: number;
    votesByRegion?: Record<string, number>;
  } | null> {
    const results = await this.getRealtimeResults(electionId);
    const candidateResult = results.candidateResults.find(c => c.candidateId === candidateId);

    if (!candidateResult) {
      return null;
    }

    const rank = results.candidateResults.findIndex(c => c.candidateId === candidateId) + 1;
    const votesByRegion = await this.getVotesByRegion(electionId, candidateId);

    return {
      ...candidateResult,
      rank,
      votesByRegion
    };
  }

  private static async getVotesByRegion(electionId: string, candidateId: string): Promise<Record<string, number>> {
    const blockchain = await EnhancedBlockchainService.getBlockchain();
    const regionVotes: Record<string, number> = {};

    blockchain.forEach(block => {
      block.transactions?.forEach(tx => {
        if (
          tx.type === 'vote' && 
          tx.status === 'confirmed' && 
          tx.data?.electionId === electionId &&
          tx.data?.candidateId === candidateId &&
          tx.data?.region
        ) {
          const region = tx.data.region;
          regionVotes[region] = (regionVotes[region] || 0) + 1;
        }
      });
    });

    return regionVotes;
  }

  static async getLeadingCandidate(electionId: string): Promise<{
    candidateId: string;
    candidateName: string;
    party: string;
    voteCount: number;
    percentage: number;
    leadMargin: number;
  } | null> {
    const results = await this.getRealtimeResults(electionId);

    if (results.candidateResults.length === 0) {
      return null;
    }

    const leader = results.candidateResults[0];
    const runnerUp = results.candidateResults[1];

    const leadMargin = runnerUp 
      ? leader.voteCount - runnerUp.voteCount 
      : leader.voteCount;

    return {
      ...leader,
      leadMargin
    };
  }

  static async getResultsHistory(electionId: string): Promise<{
    timestamp: Date;
    totalVotes: number;
    leadingCandidate: string;
  }[]> {
    const blockchain = await EnhancedBlockchainService.getBlockchain();
    const history: any[] = [];
    const voteCounts: Record<string, number> = {};
    let totalVotes = 0;

    blockchain.forEach(block => {
      let blockHasVotes = false;
      
      block.transactions?.forEach(tx => {
        if (tx.type === 'vote' && tx.status === 'confirmed' && tx.data?.electionId === electionId) {
          const candidateId = tx.data.candidateId;
          voteCounts[candidateId] = (voteCounts[candidateId] || 0) + 1;
          totalVotes++;
          blockHasVotes = true;
        }
      });

      if (blockHasVotes) {
        const leadingCandidate = Object.entries(voteCounts)
          .sort((a, b) => b[1] - a[1])[0]?.[0] || 'none';

        history.push({
          timestamp: block.timestamp,
          totalVotes,
          leadingCandidate
        });
      }
    });

    return history;
  }

  static async getVoteDistribution(electionId: string): Promise<{
    byCandidate: Record<string, number>;
    byRegion: Record<string, number>;
    byTime: { hour: number; count: number }[];
  }> {
    const blockchain = await EnhancedBlockchainService.getBlockchain();
    const byCandidate: Record<string, number> = {};
    const byRegion: Record<string, number> = {};
    const byTime: Record<number, number> = {};

    blockchain.forEach(block => {
      block.transactions?.forEach(tx => {
        if (tx.type === 'vote' && tx.status === 'confirmed' && tx.data?.electionId === electionId) {
          byCandidate[tx.data.candidateId] = (byCandidate[tx.data.candidateId] || 0) + 1;
          
          if (tx.data.region) {
            byRegion[tx.data.region] = (byRegion[tx.data.region] || 0) + 1;
          }

          const hour = new Date(tx.timestamp).getHours();
          byTime[hour] = (byTime[hour] || 0) + 1;
        }
      });
    });

    const timeArray = Object.entries(byTime).map(([hour, count]) => ({
      hour: parseInt(hour),
      count
    })).sort((a, b) => a.hour - b.hour);

    return {
      byCandidate,
      byRegion,
      byTime: timeArray
    };
  }

  static async clearCache(electionId?: string): Promise<void> {
    if (electionId) {
      const cache = await StorageService.getItem(this.RESULTS_CACHE_KEY) || {};
      delete cache[electionId];
      await StorageService.setItem(this.RESULTS_CACHE_KEY, cache);
    } else {
      await StorageService.setItem(this.RESULTS_CACHE_KEY, {});
    }
  }
}
