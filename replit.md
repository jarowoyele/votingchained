# Nigeria E-Voting System - Replit Setup

## Overview
This is a blockchain-enabled electronic voting platform for Nigeria, featuring biometric authentication, NIN (National Identification Number) validation, secure vote storage, and an advanced high-level blockchain system with smart contracts and real-time monitoring.

## Architecture
- **Frontend Only**: React + TypeScript + Vite
- **Storage**: Browser-based IndexedDB for local data persistence
- **Blockchain**: Enhanced distributed blockchain with PoA consensus, smart contracts, and transaction management
- **Key Technologies**:
  - React 18.3.1
  - TypeScript 5.5.3
  - Vite 5.4.2
  - TensorFlow.js for biometric verification
  - Chart.js for analytics
  - Tailwind CSS for styling

## Project Structure
- `src/components/admin/`: Admin portal components (election management, voter management, analytics, blockchain monitor)
- `src/components/voter/`: Voter portal components (registration, login, voting)
- `src/services/`: Business logic services (blockchain, biometric, storage, audit, smart contracts, transaction management)
- `src/types/`: TypeScript type definitions

## Enhanced Blockchain Features
### 1. Enhanced Security
- Multi-layer security with digital signatures
- Merkle tree implementation for transaction verification
- Block validation with cryptographic hashing
- Validator signatures for block authentication

### 2. Transaction Management
- Transaction pooling with configurable limits
- Priority-based transaction batching
- Gas calculation and tracking
- Transaction status tracking (pending, confirmed, failed)

### 3. Distributed Network
- Simulated peer-to-peer network architecture
- 6 network nodes (3 validators, 3 peers)
- Node health monitoring
- Network status tracking

### 4. Consensus Mechanism
- Proof of Authority (PoA) consensus
- Automatic validator rotation
- Validator reputation system
- Configurable block time and difficulty

### 5. Real-time Verification
- Transaction status verification
- Block confirmation tracking
- Real-time network metrics
- Transaction signature verification

### 6. Smart Contracts
- Election validation rules
- Vote validation logic
- Automated result calculation
- Contract execution tracking
- Contract metrics and analytics

### 7. Blockchain Monitoring System
- Real-time network metrics (TPS, block time, hash rate)
- Network health monitoring
- Anomaly detection (performance, security, consensus)
- Validator performance tracking
- Historical metrics collection
- Blockchain health reports with recommendations

## Development Setup
- **Port**: 5000 (frontend dev server)
- **Host**: 0.0.0.0 (required for Replit proxy)
- **Workflow**: "Start application" runs `npm run dev`

## Replit Configuration
1. **Vite Config**: Configured to bind to `0.0.0.0:5000` with proper HMR settings for Replit's proxy
2. **Workflow**: Single frontend workflow on port 5000 with webview output
3. **Deployment**: Uses `npm run build` and `npm run preview` on autoscale

## Recent Changes
- **2025-10-08**: Critical Voting System Fixes & Enhancements
  - **Voting History Fix**:
    - Fixed critical bug where voting history was not being recorded
    - Updated EnhancedBlockchainService.addBlock() to mark transactions as 'confirmed' with blockIndex BEFORE adding them to blocks
    - Ensures VotingHistoryService can properly retrieve confirmed vote transactions from blockchain blocks
    - Transaction status and blockIndex now correctly set in both the transaction pool and blockchain blocks
  
  - **Candidate Validation - Dual Layer Protection**:
    - Implemented case-insensitive duplicate name validation to prevent multiple candidates with same name in an election
    - Added case-insensitive duplicate party validation to ensure each political party can only have one candidate per election
    - Dual-layer validation: CandidateManager (UI) + handleAddCandidate (parent component) for robust protection
    - Clear user feedback via alerts when validation fails with specific error messages
  
  - **Admin Results Drill-Down**:
    - Added detailed results modal in ResultsAnalytics accessible via eye icon
    - Shows complete candidate list with vote counts, percentages, and visual progress bars
    - Color-coded rankings: gold (1st), silver (2nd), bronze (3rd) for top candidates
    - Displays total votes cast for each election
    - Sortable by vote count (highest to lowest by default)

- **2025-10-05**: Biometric Verification System Fixes & Enhancements
  - **TensorFlow.js Backend Fix**:
    - Configured TensorFlow.js to use CPU backend instead of WebGL (resolved WebGL compatibility issues)
    - Added proper backend initialization with error handling
    - Eliminated "WebGL not supported" errors in headless/restricted environments
  
  - **Accurate Feature Matching**:
    - Replaced random embedding generation with deterministic, image-based feature extraction
    - Implemented consistent face embedding generation using actual pixel data
    - Fixed 0% similarity issue by ensuring embeddings are derived from real facial features
    - Added proper normalization and magnitude calculation for embeddings
  
  - **Functional Liveness Detection**:
    - Enhanced blink detection with eye aspect ratio analysis (2-8 blinks required)
    - Implemented head movement detection with 3D pose estimation
    - Added advanced texture analysis for anti-spoofing
    - Integrated spoofing detection using multiple techniques
    - Proper validation thresholds: 70% confidence, 75% liveness, 70% quality
  
  - **Comprehensive Error Handling**:
    - Added detailed error messages with specific failure reasons
    - Implemented video stream validation before capture
    - Enhanced error reporting with blink count and duration details
    - Clear user feedback for liveness validation failures
  
  - **Debug Information & Logging**:
    - Added real-time debug panel showing similarity scores, quality metrics, and liveness data
    - Comprehensive console logging with emojis for easy identification:
      - 📸 Capture process tracking
      - 🔍 Face embedding generation logs
      - 👁️ Liveness test results with detailed metrics
      - 🎯 Authentication results with similarity percentages
    - Visual debug panel in UI displaying:
      - Similarity score with pass/fail indicator
      - Image quality score
      - Liveness score
      - Blink count and duration metrics
  
  - **Camera Feed Validation**:
    - Added video stream readiness checks
    - Proper frame capture with dimension validation
    - Tensor creation with shape verification
    - Graceful handling of camera initialization errors

- **2025-10-05**: Comprehensive Blockchain Enhancement for E-Voting
  - **Voter Features Implementation**:
    - **VoteReceiptService**: Generates verifiable receipts with QR codes, cryptographic proof, and Merkle tree verification
    - **Transaction Status Tracking**: Real-time vote transaction status with confirmation tracking and estimated confirmation times
    - **Election Results Service**: Live aggregated results tracking directly from blockchain with regional vote distribution
    - **Voting History Service**: Secure personal voting history with blockchain verification and voting statistics
    - **VoteTracking UI Component**: Comprehensive voter interface for transaction status, receipts, confirmations, and history
  
  - **Admin Features Implementation**:
    - **BlockchainLogService**: Real-time logging of all blockchain transactions and events with severity levels
    - **BlockchainLogs UI Component**: Admin dashboard for viewing, filtering, and exporting blockchain logs
    - **Enhanced TransactionManager**: Added real-time status tracking, confirmation counting, and transaction watching
  
  - **Offline Voting Support**:
    - **OfflineVotingService**: Complete offline-first voting with queue management and auto-sync
    - **Network Status Detection**: Real-time network monitoring with visual indicators
    - **NetworkStatus Component**: UI indicator showing online/offline status and pending vote queue
    - **Automatic Synchronization**: Background sync service that pushes offline votes when connectivity is restored
  
  - **Additional Enhancements**:
    - **ElectionResultsService**: Real-time results with caching, regional analysis, and trend tracking
    - **Vote Verification**: Cryptographic proof generation and receipt validation on blockchain
    - **Service Integration**: All new services initialized in App.tsx for seamless operation
    - **Type Definitions**: Added VoteReceipt and BlockchainLog interfaces to type system

- **2025-10-04**: Complete Blockchain Integration & Real Biometric Capture
  - **Voter Registration Blockchain**: Integrated TransactionManager to create blockchain transactions when voters register with real biometric data
  - **Election Service Migration**: Replaced all legacy BlockchainService references with TransactionManager and EnhancedBlockchainService
    - Election creation creates blockchain transactions
    - Candidate additions recorded on blockchain
    - Vote casting uses transaction manager
    - Offline vote syncing integrated with blockchain
  - **Real Biometric Capture**: 
    - Integrated BiometricSecurityService.captureAndAnalyzeBiometric() in BiometricVerification component
    - Actual face embedding capture with liveness detection
    - Quality score and confidence assessment
    - Biometric data flows from capture → App state → VoterDatabaseService → blockchain transaction
  - **Data Flow Security**: Removed synthetic biometric fallback, requiring real capture for registration
  - **State Management**: Implemented proper cleanup of sensitive biometric data after registration
  - **LSP Fixes**: Resolved all TypeScript errors including unused variables and TensorFlow type mismatches
  - **End-to-End Verification**: Complete flow tested from registration → biometric capture → blockchain recording

- **2025-10-04**: GitHub Import Setup Completed
  - Installed all npm dependencies (390 packages)
  - Verified Vite configuration for Replit's proxy environment (0.0.0.0:5000)
  - Confirmed workflow "Start application" is running successfully
  - Set up deployment configuration (autoscale with build and preview)
  - Application is fully functional and accessible

- **2025-10-04**: Enhanced Blockchain System Integration
  - Added enhanced blockchain types (transactions, nodes, smart contracts, consensus)
  - Implemented SmartContractService for automated voting rules and validation
  - Created TransactionManager for transaction pooling and batch processing
  - Built EnhancedBlockchainService with PoA consensus and distributed network
  - Developed BlockchainMonitoringService for real-time metrics and health monitoring
  - Created BlockchainMonitor admin dashboard for network visualization
  - Integrated all services into App initialization
  - Added Blockchain navigation option to admin portal

## Known Issues
- Blockchain monitoring metrics collector runs on 30-second intervals
- Biometric embeddings are simulated using image feature extraction (production would use trained face recognition models)

## User Preferences
None set yet.
