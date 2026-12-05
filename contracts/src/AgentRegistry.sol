// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Lightweight on-chain agent identity registry.
/// Binds an owner-authorized agentId to an agent-controlled signing wallet.
/// Both the owner and the agent wallet must sign the registration so neither can spoof the other.
contract AgentRegistry {
    bytes32 public constant REGISTER_TYPEHASH = keccak256(
        "RegisterAgent(address owner,string agentId,address agentWallet,uint256 nonce,uint256 deadline)"
    );
    bytes32 public immutable DOMAIN_SEPARATOR;

    struct AgentIdentity {
        address owner;
        address agentWallet;
        bool active;
        uint64 registeredAt;
    }

    mapping(bytes32 => AgentIdentity) public agents;
    mapping(address => mapping(uint256 => bool)) public nonceUsed;
    mapping(address => mapping(address => bytes32)) public ownerWalletKey;

    event AgentRegistered(bytes32 indexed key, address indexed owner, string agentId, address indexed agentWallet);
    event AgentRevoked(bytes32 indexed key, address indexed owner, address indexed agentWallet);

    error BadOwnerSignature();
    error BadAgentSignature();
    error BadWallet();
    error Expired();
    error NonceUsed();
    error AlreadyRegistered();
    error NotOwner();
    error AlreadyRevoked();
    error UnknownAgent();

    constructor() {
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("ProofPayAgentRegistry"),
                keccak256("2"),
                block.chainid,
                address(this)
            )
        );
    }

    function keyOf(address owner, string memory agentId) public pure returns (bytes32) {
        return keccak256(abi.encode(owner, keccak256(bytes(agentId))));
    }

    function registerAgent(
        address owner,
        string calldata agentId,
        address agentWallet,
        uint256 nonce,
        uint256 deadline,
        bytes calldata ownerSig,
        bytes calldata agentSig
    ) external returns (bytes32 key) {
        if (owner == address(0) || agentWallet == address(0) || agentWallet == owner) revert BadWallet();
        if (deadline < block.timestamp) revert Expired();
        if (nonceUsed[owner][nonce]) revert NonceUsed();

        bytes32 digest = _digest(owner, agentId, agentWallet, nonce, deadline);
        if (msg.sender != owner && _recover(digest, ownerSig) != owner) revert BadOwnerSignature();
        if (_recover(digest, agentSig) != agentWallet) revert BadAgentSignature();

        key = keyOf(owner, agentId);
        if (agents[key].owner != address(0) && agents[key].active) revert AlreadyRegistered();

        nonceUsed[owner][nonce] = true;
        agents[key] = AgentIdentity(owner, agentWallet, true, uint64(block.timestamp));
        ownerWalletKey[owner][agentWallet] = key;
        emit AgentRegistered(key, owner, agentId, agentWallet);
    }

    function revokeAgent(string calldata agentId) external {
        bytes32 key = keyOf(msg.sender, agentId);
        AgentIdentity storage a = agents[key];
        if (a.owner == address(0)) revert UnknownAgent();
        if (a.owner != msg.sender) revert NotOwner();
        if (!a.active) revert AlreadyRevoked();
        a.active = false;
        emit AgentRevoked(key, msg.sender, a.agentWallet);
    }

    function isRegistered(address owner, string calldata agentId, address agentWallet) external view returns (bool) {
        AgentIdentity storage a = agents[keyOf(owner, agentId)];
        return a.active && a.owner == owner && a.agentWallet == agentWallet;
    }

    function isWalletActive(address owner, address agentWallet) external view returns (bool) {
        bytes32 key = ownerWalletKey[owner][agentWallet];
        if (key == bytes32(0)) return false;
        AgentIdentity storage a = agents[key];
        return a.active && a.owner == owner && a.agentWallet == agentWallet;
    }

    function _digest(address owner, string calldata agentId, address agentWallet, uint256 nonce, uint256 deadline)
        internal
        view
        returns (bytes32)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                REGISTER_TYPEHASH,
                owner,
                keccak256(bytes(agentId)),
                agentWallet,
                nonce,
                deadline
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash));
    }

    function _recover(bytes32 digest, bytes calldata sig) internal pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        if (v < 27) v += 27;
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return address(0);
        if (v != 27 && v != 28) return address(0);
        return ecrecover(digest, v, r, s);
    }
}
