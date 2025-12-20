import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface AssetProofData {
  id: string;
  name: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  encryptedValueHandle?: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [proofs, setProofs] = useState<AssetProofData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingProof, setCreatingProof] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newProofData, setNewProofData] = useState({ name: "", value: "", description: "" });
  const [selectedProof, setSelectedProof] = useState<AssetProofData | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [userHistory, setUserHistory] = useState<string[]>([]);
  const [systemAnnouncements, setSystemAnnouncements] = useState<string[]>([
    "System initialized with FHE v2.1.4",
    "Opaque Proof protocol activated",
    "Homomorphic encryption enabled"
  ]);
  const [stats, setStats] = useState({ total: 0, verified: 0, avgValue: 0, recent: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setProofs([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const proofsList: AssetProofData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          proofsList.push({
            id: businessId,
            name: businessData.name,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setProofs(proofsList);
      updateStats(proofsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setProofs([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (data: AssetProofData[]) => {
    const total = data.length;
    const verified = data.filter(p => p.isVerified).length;
    const avgValue = data.length > 0 ? data.reduce((sum, p) => sum + p.publicValue1, 0) / data.length : 0;
    const recent = data.filter(p => Date.now()/1000 - p.timestamp < 60 * 60 * 24 * 7).length;
    setStats({ total, verified, avgValue, recent });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please wait for FHEVM initialization" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createProof = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingProof(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating proof with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      const value = parseInt(newProofData.value) || 0;
      const businessId = `proof-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, value);
      const tx = await contract.createBusinessData(
        businessId,
        newProofData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        newProofData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction confirmation..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Proof created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setUserHistory(prev => [...prev, `Created proof: ${newProofData.name}`]);
      setShowCreateModal(false);
      setNewProofData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingProof(false); 
    }
  };

  const handleDecryptClick = async (proof: AssetProofData) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return;
      if (proof.isVerified) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return;
      const encryptedValueHandle = await contractRead.getEncryptedValue(proof.id);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(proof.id, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption on-chain..." });
      await loadData();
      setUserHistory(prev => [...prev, `Decrypted proof: ${proof.name}`]);
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const handleTestConnection = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setTransactionStatus({ visible: true, status: "error", message: "Contract not found" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
        return;
      }
      const result = await contract.isAvailable();
      if (result) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Contract call failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const renderStats = () => {
    return (
      <div className="stats-grid">
        <div className="stat-card neon-card">
          <div className="stat-icon">📊</div>
          <div className="stat-value">{stats.total}</div>
          <div className="stat-label">Total Proofs</div>
        </div>
        <div className="stat-card neon-card">
          <div className="stat-icon">✅</div>
          <div className="stat-value">{stats.verified}</div>
          <div className="stat-label">Verified</div>
        </div>
        <div className="stat-card neon-card">
          <div className="stat-icon">🔢</div>
          <div className="stat-value">{stats.avgValue.toFixed(1)}</div>
          <div className="stat-label">Avg Value</div>
        </div>
        <div className="stat-card neon-card">
          <div className="stat-icon">🆕</div>
          <div className="stat-value">{stats.recent}</div>
          <div className="stat-label">This Week</div>
        </div>
      </div>
    );
  };

  const renderChart = () => {
    const verifiedData = proofs.filter(p => p.isVerified).length;
    const unverifiedData = proofs.length - verifiedData;
    return (
      <div className="chart-container neon-card">
        <h3>Verification Status</h3>
        <div className="chart">
          <div className="chart-bar verified" style={{ height: `${(verifiedData / Math.max(proofs.length, 1)) * 100}%` }}>
            <span className="bar-label">Verified: {verifiedData}</span>
          </div>
          <div className="chart-bar unverified" style={{ height: `${(unverifiedData / Math.max(proofs.length, 1)) * 100}%` }}>
            <span className="bar-label">Unverified: {unverifiedData}</span>
          </div>
        </div>
      </div>
    );
  };

  const renderFHEProcess = () => {
    return (
      <div className="fhe-process">
        <div className="process-step">
          <div className="step-number">1</div>
          <div className="step-content">
            <h4>Encrypt Integer</h4>
            <p>User encrypts integer with FHE</p>
          </div>
        </div>
        <div className="process-arrow">➡</div>
        <div className="process-step">
          <div className="step-number">2</div>
          <div className="step-content">
            <h4>Store on-chain</h4>
            <p>Encrypted data stored in contract</p>
          </div>
        </div>
        <div className="process-arrow">➡</div>
        <div className="process-step">
          <div className="step-number">3</div>
          <div className="step-content">
            <h4>Offline Decrypt</h4>
            <p>Client decrypts with proof</p>
          </div>
        </div>
        <div className="process-arrow">➡</div>
        <div className="process-step">
          <div className="step-number">4</div>
          <div className="step-content">
            <h4>Verify on-chain</h4>
            <p>Submit proof to FHE.checkSignatures</p>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="spinner"></div>
      <p>Loading Opaque Proof System...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="radial-background"></div>
      <header className="app-header">
        <div className="logo">
          <h1>OPAQUE PROOF</h1>
          <p className="tagline">FHE Asset Location Proof</p>
        </div>
        <div className="header-actions">
          <button onClick={handleTestConnection} className="test-btn">Test Contract</button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Proof
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>

      <div className="main-content">
        <div className="center-content">
          <div className="hero-section">
            <h2>OPAQUE ASSET LOCATION PROOF</h2>
            <p>Prove asset ownership without revealing total balance</p>
            {renderFHEProcess()}
          </div>

          {!isConnected && (
            <div className="connection-prompt">
              <div className="prompt-content">
                <div className="prompt-icon">🔐</div>
                <h3>Connect Wallet to Start</h3>
                <p>Initialize FHE SDK for encryption/decryption</p>
              </div>
            </div>
          )}

          <div className="stats-section">
            <h3>Proof Statistics</h3>
            {renderStats()}
          </div>

          <div className="data-section">
            <div className="section-header">
              <h3>Asset Proofs</h3>
              <div className="header-actions">
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            <div className="proofs-list">
              {proofs.length === 0 ? (
                <div className="no-data">
                  <p>No proofs found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                  >
                    {!isConnected ? "Connect Wallet to Create" : "Create First Proof"}
                  </button>
                </div>
              ) : proofs.map((proof) => (
                <div 
                  className={`proof-item ${selectedProof?.id === proof.id ? "selected" : ""} ${proof.isVerified ? "verified" : ""}`} 
                  key={proof.id}
                  onClick={() => setSelectedProof(proof)}
                >
                  <div className="proof-header">
                    <div className="proof-title">{proof.name}</div>
                    <div className="proof-status">
                      {proof.isVerified ? "✅ Verified" : "🔒 Encrypted"}
                    </div>
                  </div>
                  <div className="proof-details">
                    <div className="detail">Value: {proof.isVerified ? proof.decryptedValue : "🔒"}</div>
                    <div className="detail">Public: {proof.publicValue1}</div>
                    <div className="detail">Created: {new Date(proof.timestamp * 1000).toLocaleDateString()}</div>
                  </div>
                  <div className="proof-actions">
                    {!proof.isVerified && isConnected && (
                      <button 
                        className="decrypt-btn"
                        onClick={(e) => { e.stopPropagation(); handleDecryptClick(proof); }}
                        disabled={isDecrypting || fheIsDecrypting}
                      >
                        {isDecrypting ? "Decrypting..." : "Verify Proof"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="side-panels">
            <div className="panel">
              <h3>User History</h3>
              <div className="history-list">
                {userHistory.length === 0 ? (
                  <p className="empty">No recent activity</p>
                ) : userHistory.slice(-5).map((item, idx) => (
                  <div key={idx} className="history-item">
                    {item}
                  </div>
                ))}
              </div>
            </div>
            <div className="panel">
              <h3>System Announcements</h3>
              <div className="announcement-list">
                {systemAnnouncements.map((announcement, idx) => (
                  <div key={idx} className="announcement-item">
                    {announcement}
                  </div>
                ))}
              </div>
            </div>
            {renderChart()}
          </div>
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Create New Proof</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">×</button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label>Proof Name</label>
                <input 
                  type="text" 
                  value={newProofData.name} 
                  onChange={(e) => setNewProofData({...newProofData, name: e.target.value})} 
                  placeholder="Enter proof name"
                />
              </div>
              <div className="form-group">
                <label>Value (Integer only)</label>
                <input 
                  type="number" 
                  value={newProofData.value} 
                  onChange={(e) => setNewProofData({...newProofData, value: e.target.value})} 
                  placeholder="Enter integer value"
                />
                <div className="note">FHE Encrypted Integer</div>
              </div>
              <div className="form-group">
                <label>Description</label>
                <input 
                  type="text" 
                  value={newProofData.description} 
                  onChange={(e) => setNewProofData({...newProofData, description: e.target.value})} 
                  placeholder="Enter description"
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createProof} 
                disabled={creatingProof || isEncrypting || !newProofData.name || !newProofData.value} 
                className="submit-btn"
              >
                {creatingProof || isEncrypting ? "Encrypting..." : "Create Proof"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedProof && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Proof Details</h2>
              <button onClick={() => setSelectedProof(null)} className="close-modal">×</button>
            </div>
            <div className="modal-body">
              <div className="info-grid">
                <div className="info-item">
                  <span>Name:</span>
                  <strong>{selectedProof.name}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedProof.creator.substring(0, 6)}...{selectedProof.creator.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Created:</span>
                  <strong>{new Date(selectedProof.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="info-item">
                  <span>Status:</span>
                  <strong className={selectedProof.isVerified ? "verified" : "encrypted"}>
                    {selectedProof.isVerified ? "Verified" : "Encrypted"}
                  </strong>
                </div>
              </div>
              <div className="value-display">
                <div className="value-label">Encrypted Value</div>
                <div className="value-content">
                  {selectedProof.isVerified ? 
                    `${selectedProof.decryptedValue} (Decrypted)` : 
                    "🔒 FHE Encrypted"
                  }
                </div>
              </div>
              <div className="description">
                {selectedProof.description}
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setSelectedProof(null)} className="close-btn">Close</button>
              {!selectedProof.isVerified && isConnected && (
                <button 
                  className="verify-btn"
                  onClick={() => handleDecryptClick(selectedProof)}
                  disabled={isDecrypting || fheIsDecrypting}
                >
                  {isDecrypting ? "Verifying..." : "Verify on-chain"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;