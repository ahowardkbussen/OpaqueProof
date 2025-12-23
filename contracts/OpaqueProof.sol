pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract OpaqueProof is ZamaEthereumConfig {
    
    struct AssetProof {
        euint32 encryptedBalance;      
        uint256 blockNumber;           
        address owner;                
        uint256 timestamp;            
        uint32 decryptedBalance;      
        bool isVerified;              
    }
    
    mapping(address => AssetProof) public assetProofs;
    
    event AssetProofCreated(address indexed owner, uint256 blockNumber);
    event DecryptionVerified(address indexed owner, uint32 decryptedBalance);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createAssetProof(
        externalEuint32 encryptedBalance,
        bytes calldata inputProof,
        uint256 blockNumber
    ) external {
        require(assetProofs[msg.sender].owner == address(0), "Asset proof already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedBalance, inputProof)), "Invalid encrypted input");
        
        assetProofs[msg.sender] = AssetProof({
            encryptedBalance: FHE.fromExternal(encryptedBalance, inputProof),
            blockNumber: blockNumber,
            owner: msg.sender,
            timestamp: block.timestamp,
            decryptedBalance: 0,
            isVerified: false
        });
        
        FHE.allowThis(assetProofs[msg.sender].encryptedBalance);
        FHE.makePubliclyDecryptable(assetProofs[msg.sender].encryptedBalance);
        
        emit AssetProofCreated(msg.sender, blockNumber);
    }
    
    function verifyDecryption(
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(assetProofs[msg.sender].owner != address(0), "Asset proof does not exist");
        require(!assetProofs[msg.sender].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(assetProofs[msg.sender].encryptedBalance);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        assetProofs[msg.sender].decryptedBalance = decodedValue;
        assetProofs[msg.sender].isVerified = true;
        
        emit DecryptionVerified(msg.sender, decodedValue);
    }
    
    function getEncryptedBalance(address owner) external view returns (euint32) {
        require(assetProofs[owner].owner != address(0), "Asset proof does not exist");
        return assetProofs[owner].encryptedBalance;
    }
    
    function getAssetProof(address owner) external view returns (
        uint256 blockNumber,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedBalance
    ) {
        require(assetProofs[owner].owner != address(0), "Asset proof does not exist");
        AssetProof storage proof = assetProofs[owner];
        
        return (
            proof.blockNumber,
            proof.timestamp,
            proof.isVerified,
            proof.decryptedBalance
        );
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}