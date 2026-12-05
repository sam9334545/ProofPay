// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Holds every signed Mission Capsule and decides, with plain arithmetic, how much an agent may still spend.
/// The owner's EIP-712 signature is the same one the web app already collects (domain: name ProofPay, version 1, chainId only),
/// so a capsule signed in the browser can be submitted here unchanged.
contract MissionRegistry {
    uint8 public constant MAX_DEPTH = 3;

    bytes32 public constant CAPSULE_TYPEHASH = keccak256(
        "MissionCapsule(address owner,string agentId,string name,string category,uint256 budgetCents,uint256 expiresAt,bytes32 parentCapsuleHash,bool delegationAllowed,uint256 nonce,bytes32 capsuleHash)"
    );
    bytes32 public immutable DOMAIN_SEPARATOR;

    /// @dev Field order and types must match web/lib/capsule.ts TYPES.MissionCapsule exactly.
    struct Capsule {
        address owner;
        string agentId;
        string name;
        string category;
        uint256 budgetCents;
        uint256 expiresAt;
        bytes32 parentCapsuleHash;
        bool delegationAllowed;
        uint256 nonce;
        bytes32 capsuleHash;
    }

    struct Mission {
        address owner;
        bytes32 parent;
        bytes32 category; // keccak256(bytes(category))
        uint128 budgetCents;
        uint128 spentCents; // locked in escrow or paid
        uint128 allocatedCents; // promised to live helpers
        uint64 expiresAt;
        uint8 depth;
        bool revoked;
    }

    mapping(bytes32 => Mission) public missions;
    mapping(address => mapping(uint256 => bool)) public nonceUsed;
    address public immutable deployer;
    address public escrow;

    event MissionCreated(bytes32 indexed id, address indexed owner, bytes32 indexed parent, bytes32 category, uint256 budgetCents, uint256 expiresAt);
    event MissionRevoked(bytes32 indexed id, address indexed owner);
    event EscrowSet(address escrow);

    error BadSignature();
    error NonceUsed();
    error AlreadyExists();
    error BadBudget();
    error BadExpiry();
    error UnknownParent();
    error NotSameOwner();
    error CategoryMismatch();
    error ParentExpiresFirst();
    error TooDeep();
    error DelegationNotAllowed();
    error OverParentBudget(uint256 available, uint256 requested);
    error NotOwner();
    error AlreadyRevoked();
    error UnknownMission();
    error MissionRevoked_(bytes32 byAncestor);
    error MissionExpired();
    error CategoryNotAllowed(bytes32 allowed, bytes32 attempted);
    error OverBudget(uint256 available, uint256 requested);
    error OnlyEscrow();
    error EscrowAlreadySet();

    constructor() {
        deployer = msg.sender;
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId)"),
                keccak256("ProofPay"),
                keccak256("1"),
                block.chainid
            )
        );
    }

    /// @notice One-time wiring: only this contract may reserve or give back spend.
    function setEscrow(address e) external {
        if (msg.sender != deployer) revert NotOwner();
        if (escrow != address(0)) revert EscrowAlreadySet();
        escrow = e;
        emit EscrowSet(e);
    }

    /// @notice Anyone may submit a capsule. What matters is the owner's signature on it.
    function createMission(Capsule calldata c, bytes calldata signature) external returns (bytes32 id) {
        if (_recover(_digest(c), signature) != c.owner || c.owner == address(0)) revert BadSignature();
        if (nonceUsed[c.owner][c.nonce]) revert NonceUsed();
        id = c.capsuleHash;
        if (missions[id].owner != address(0)) revert AlreadyExists();
        if (c.budgetCents == 0 || c.budgetCents > type(uint128).max) revert BadBudget();
        if (c.expiresAt <= block.timestamp || c.expiresAt > type(uint64).max) revert BadExpiry();

        bytes32 cat = keccak256(bytes(c.category));
        uint8 depth;
        if (c.parentCapsuleHash != bytes32(0)) {
            Mission storage p = missions[c.parentCapsuleHash];
            if (p.owner == address(0)) revert UnknownParent();
            if (p.owner != c.owner) revert NotSameOwner();
            _requireActive(c.parentCapsuleHash);
            if (p.category != cat) revert CategoryMismatch();
            if (c.expiresAt > p.expiresAt) revert ParentExpiresFirst();
            depth = p.depth + 1;
            if (depth > MAX_DEPTH) revert TooDeep();
            uint256 free = p.budgetCents - p.spentCents - p.allocatedCents;
            if (c.budgetCents > free) revert OverParentBudget(free, c.budgetCents);
            p.allocatedCents += uint128(c.budgetCents);
        }

        nonceUsed[c.owner][c.nonce] = true;
        missions[id] = Mission(c.owner, c.parentCapsuleHash, cat, uint128(c.budgetCents), 0, 0, uint64(c.expiresAt), depth, false);
        emit MissionCreated(id, c.owner, c.parentCapsuleHash, cat, c.budgetCents, c.expiresAt);
    }

    /// @notice Revoking is one write. Everything below it stops working at once because every check walks up the chain.
    function revoke(bytes32 id) external {
        Mission storage m = missions[id];
        if (m.owner == address(0)) revert UnknownMission();
        if (m.owner != msg.sender) revert NotOwner();
        if (m.revoked) revert AlreadyRevoked();
        m.revoked = true;
        if (m.parent != bytes32(0)) {
            Mission storage p = missions[m.parent];
            if (p.allocatedCents >= m.budgetCents) p.allocatedCents -= m.budgetCents;
        }
        emit MissionRevoked(id, msg.sender);
    }

    function ownerOf(bytes32 id) external view returns (address) {
        return missions[id].owner;
    }

    function available(bytes32 id) public view returns (uint256) {
        Mission storage m = missions[id];
        return m.budgetCents - m.spentCents - m.allocatedCents;
    }

    /// @notice True while this mission and every ancestor is unrevoked and unexpired.
    function isActive(bytes32 id) external view returns (bool) {
        bytes32 cur = id;
        for (uint8 i = 0; i <= MAX_DEPTH + 1; i++) {
            Mission storage m = missions[cur];
            if (m.owner == address(0) || m.revoked || m.expiresAt <= block.timestamp) return false;
            cur = m.parent;
            if (cur == bytes32(0)) return true;
        }
        return false;
    }

    /// @notice Called by the escrow before it takes money. Reverts with the reason, which is the demo's money shot.
    function authorizeSpend(bytes32 id, uint256 amountCents, bytes32 category) external {
        if (msg.sender != escrow) revert OnlyEscrow();
        _requireActive(id);
        Mission storage m = missions[id];
        if (m.category != category) revert CategoryNotAllowed(m.category, category);
        uint256 free = m.budgetCents - m.spentCents - m.allocatedCents;
        if (amountCents == 0 || amountCents > free) revert OverBudget(free, amountCents);
        m.spentCents += uint128(amountCents);
    }

    function refundSpend(bytes32 id, uint256 amountCents) external {
        if (msg.sender != escrow) revert OnlyEscrow();
        Mission storage m = missions[id];
        if (m.spentCents >= amountCents) m.spentCents -= uint128(amountCents);
    }

    function _requireActive(bytes32 id) internal view {
        bytes32 cur = id;
        for (uint8 i = 0; i <= MAX_DEPTH + 1; i++) {
            Mission storage m = missions[cur];
            if (m.owner == address(0)) revert UnknownMission();
            if (m.revoked) revert MissionRevoked_(cur);
            if (m.expiresAt <= block.timestamp) revert MissionExpired();
            cur = m.parent;
            if (cur == bytes32(0)) return;
        }
        revert TooDeep();
    }

    function _digest(Capsule calldata c) internal view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                CAPSULE_TYPEHASH,
                c.owner,
                keccak256(bytes(c.agentId)),
                keccak256(bytes(c.name)),
                keccak256(bytes(c.category)),
                c.budgetCents,
                c.expiresAt,
                c.parentCapsuleHash,
                c.delegationAllowed,
                c.nonce,
                c.capsuleHash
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
        // Reject malleable signatures (EIP-2).
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return address(0);
        if (v != 27 && v != 28) return address(0);
        return ecrecover(digest, v, r, s);
    }
}
