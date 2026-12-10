// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IAgentRegistry {
    function isRegistered(address owner, string calldata agentId, address agentWallet) external view returns (bool);
}

/// @notice Holds every signed Mission Capsule (EIP-712 v2) and enforces spending caps,
/// approval thresholds, vendor allowlists, delegation attenuation, cascading revocation,
/// and the owner emergency kill switch on-chain.
contract MissionRegistry {
    uint8 public constant MAX_DEPTH = 3;

    bytes32 public constant CAPSULE_TYPEHASH = keccak256(
        "MissionCapsule(address owner,string agentId,address agentWallet,string name,string category,uint256 budgetCents,uint256 perTxCapCents,uint256 reviewAboveCents,address[] allowedVendors,uint256 expiresAt,bytes32 parentCapsuleHash,bool delegationAllowed,uint256 nonce,bytes32 capsuleHash)"
    );
    bytes32 public immutable DOMAIN_SEPARATOR;

    /// @dev Field order and types must match web/lib/capsule.ts TYPES_V2.MissionCapsule exactly.
    struct Capsule {
        address owner;
        string agentId;
        address agentWallet;
        string name;
        string category;
        uint256 budgetCents;
        uint256 perTxCapCents;
        uint256 reviewAboveCents;
        address[] allowedVendors;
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
        address agentWallet;
        uint128 perTxCapCents;
        uint128 reviewAboveCents;
        bool delegationAllowed;
        bool hasVendorAllowlist;
        bool suspended;
    }

    mapping(bytes32 => Mission) public missions;
    mapping(bytes32 => mapping(address => bool)) public missionVendorAllowed;
    mapping(bytes32 => address[]) private missionVendors;
    mapping(address => mapping(uint256 => bool)) public nonceUsed;
    mapping(address => bool) public ownerPaused;
    address public immutable deployer;
    address public escrow;
    address public agentRegistry;

    event MissionCreated(bytes32 indexed id, address indexed owner, bytes32 indexed parent, bytes32 category, uint256 budgetCents, uint256 expiresAt, address agentWallet);
    event MissionRevoked(bytes32 indexed id, address indexed owner);
    event MissionSuspended(bytes32 indexed id, address indexed owner);
    event MissionResumed(bytes32 indexed id, address indexed owner);
    event KillSwitchActivated(address indexed owner, uint256 revokedCount);
    event KillSwitchResumed(address indexed owner);
    event EscrowSet(address escrow);
    event AgentRegistrySet(address agentRegistry);
    event SpendAuthorized(bytes32 indexed id, address indexed vendor, uint256 amountCents, bool ownerApproved);

    error BadSignature();
    error NonceUsed();
    error AlreadyExists();
    error BadBudget();
    error BadPolicy();
    error BadExpiry();
    error UnknownParent();
    error NotSameOwner();
    error CategoryMismatch();
    error ParentExpiresFirst();
    error TooDeep();
    error DelegationNotAllowed();
    error OverParentBudget(uint256 available, uint256 requested);
    error PolicyWidening(string field);
    error AgentNotRegistered();
    error NotOwner();
    error AlreadyRevoked();
    error AlreadySuspended();
    error NotSuspended();
    error UnknownMission();
    error MissionRevoked_(bytes32 byAncestor);
    error MissionSuspended_(bytes32 byAncestor);
    error OwnerPaused_(address owner);
    error MissionExpired();
    error CategoryNotAllowed(bytes32 allowed, bytes32 attempted);
    error VendorNotAllowed(address vendor);
    error OverPerTxCap(uint256 capCents, uint256 requested);
    error OwnerApprovalRequired(uint256 thresholdCents, uint256 requested);
    error OverBudget(uint256 available, uint256 requested);
    error OnlyEscrow();
    error EscrowAlreadySet();
    error RegistryAlreadySet();

    constructor(address agentRegistry_) {
        deployer = msg.sender;
        agentRegistry = agentRegistry_;
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("ProofPay"),
                keccak256("2"),
                block.chainid,
                address(this)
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

    function setAgentRegistry(address r) external {
        if (msg.sender != deployer) revert NotOwner();
        if (agentRegistry != address(0)) revert RegistryAlreadySet();
        agentRegistry = r;
        emit AgentRegistrySet(r);
    }

    /// @notice Anyone may submit a capsule. What matters is the owner's EIP-712 v2 signature on it.
    function createMission(Capsule calldata c, bytes calldata signature) external returns (bytes32 id) {
        if (_recover(_digest(c), signature) != c.owner || c.owner == address(0)) revert BadSignature();
        if (nonceUsed[c.owner][c.nonce]) revert NonceUsed();
        id = c.capsuleHash;
        if (missions[id].owner != address(0)) revert AlreadyExists();
        if (c.budgetCents == 0 || c.budgetCents > type(uint128).max) revert BadBudget();
        if (c.perTxCapCents > c.budgetCents) revert BadPolicy();
        if (c.perTxCapCents > 0 && c.reviewAboveCents > c.perTxCapCents) revert BadPolicy();
        if (c.reviewAboveCents > c.budgetCents) revert BadPolicy();
        if (c.expiresAt <= block.timestamp || c.expiresAt > type(uint64).max) revert BadExpiry();
        if (ownerPaused[c.owner]) revert OwnerPaused_(c.owner);

        if (agentRegistry != address(0) && c.agentWallet != address(0)) {
            if (!IAgentRegistry(agentRegistry).isRegistered(c.owner, c.agentId, c.agentWallet)) {
                revert AgentNotRegistered();
            }
        }

        bytes32 cat = keccak256(bytes(c.category));
        uint8 depth;
        if (c.parentCapsuleHash != bytes32(0)) {
            Mission storage p = missions[c.parentCapsuleHash];
            if (p.owner == address(0)) revert UnknownParent();
            if (p.owner != c.owner) revert NotSameOwner();
            _requireActive(c.parentCapsuleHash);
            if (!p.delegationAllowed) revert DelegationNotAllowed();
            if (p.category != cat) revert CategoryMismatch();
            if (c.expiresAt > p.expiresAt) revert ParentExpiresFirst();
            depth = p.depth + 1;
            if (depth > MAX_DEPTH) revert TooDeep();
            uint256 free = p.budgetCents - p.spentCents - p.allocatedCents;
            if (c.budgetCents > free) revert OverParentBudget(free, c.budgetCents);

            // Authority attenuation: children can only tighten policy limits.
            if (p.perTxCapCents > 0 && (c.perTxCapCents == 0 || c.perTxCapCents > p.perTxCapCents)) {
                revert PolicyWidening("perTxCap");
            }
            if (p.reviewAboveCents > 0 && (c.reviewAboveCents == 0 || c.reviewAboveCents > p.reviewAboveCents)) {
                revert PolicyWidening("reviewAbove");
            }
            if (p.hasVendorAllowlist) {
                if (c.allowedVendors.length == 0) revert PolicyWidening("vendors");
                for (uint256 i = 0; i < c.allowedVendors.length; i++) {
                    if (!missionVendorAllowed[c.parentCapsuleHash][c.allowedVendors[i]]) {
                        revert PolicyWidening("vendors");
                    }
                }
            }
            p.allocatedCents += uint128(c.budgetCents);
        }

        nonceUsed[c.owner][c.nonce] = true;
        bool hasAllowlist = c.allowedVendors.length > 0;
        for (uint256 i = 0; i < c.allowedVendors.length; i++) {
            address v = c.allowedVendors[i];
            if (!missionVendorAllowed[id][v]) {
                missionVendorAllowed[id][v] = true;
                missionVendors[id].push(v);
            }
        }

        missions[id] = Mission({
            owner: c.owner,
            parent: c.parentCapsuleHash,
            category: cat,
            budgetCents: uint128(c.budgetCents),
            spentCents: 0,
            allocatedCents: 0,
            expiresAt: uint64(c.expiresAt),
            depth: depth,
            revoked: false,
            agentWallet: c.agentWallet,
            perTxCapCents: uint128(c.perTxCapCents),
            reviewAboveCents: uint128(c.reviewAboveCents),
            delegationAllowed: c.delegationAllowed,
            hasVendorAllowlist: hasAllowlist,
            suspended: false
        });
        emit MissionCreated(id, c.owner, c.parentCapsuleHash, cat, c.budgetCents, c.expiresAt, c.agentWallet);
    }

    /// @notice Revoking is one write. Everything below it stops working at once because every check walks up the chain.
    function revoke(bytes32 id) public {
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

    /// @notice Temporarily freezes an individual mission without freeing its parent allocation or permanently revoking it.
    function suspend(bytes32 id) external {
        Mission storage m = missions[id];
        if (m.owner == address(0)) revert UnknownMission();
        if (m.owner != msg.sender) revert NotOwner();
        if (m.revoked) revert AlreadyRevoked();
        if (m.suspended) revert AlreadySuspended();
        m.suspended = true;
        emit MissionSuspended(id, msg.sender);
    }

    /// @notice Resumes a temporarily suspended mission. Revoked missions cannot be resumed.
    function unsuspend(bytes32 id) external {
        Mission storage m = missions[id];
        if (m.owner == address(0)) revert UnknownMission();
        if (m.owner != msg.sender) revert NotOwner();
        if (m.revoked) revert AlreadyRevoked();
        if (!m.suspended) revert NotSuspended();
        m.suspended = false;
        emit MissionResumed(id, msg.sender);
    }

    /// @notice Global emergency kill switch: pauses all spending for msg.sender and revokes listed missions.
    function activateKillSwitch(bytes32[] calldata ids) external {
        ownerPaused[msg.sender] = true;
        uint256 count;
        for (uint256 i = 0; i < ids.length; i++) {
            Mission storage m = missions[ids[i]];
            if (m.owner == msg.sender && !m.revoked) {
                revoke(ids[i]);
                count++;
            }
        }
        emit KillSwitchActivated(msg.sender, count);
    }

    function resumeFromKillSwitch() external {
        ownerPaused[msg.sender] = false;
        emit KillSwitchResumed(msg.sender);
    }

    function ownerOf(bytes32 id) external view returns (address) {
        return missions[id].owner;
    }

    function agentWalletOf(bytes32 id) external view returns (address) {
        return missions[id].agentWallet;
    }

    function getAllowedVendors(bytes32 id) external view returns (address[] memory) {
        return missionVendors[id];
    }

    function available(bytes32 id) public view returns (uint256) {
        Mission storage m = missions[id];
        return m.budgetCents - m.spentCents - m.allocatedCents;
    }

    /// @notice True while this mission and every ancestor is unrevoked, unpaused, and unexpired.
    function isActive(bytes32 id) external view returns (bool) {
        bytes32 cur = id;
        for (uint8 i = 0; i <= MAX_DEPTH + 1; i++) {
            Mission storage m = missions[cur];
            if (m.owner == address(0) || ownerPaused[m.owner] || m.revoked || m.suspended || m.expiresAt <= block.timestamp) return false;
            cur = m.parent;
            if (cur == bytes32(0)) return true;
        }
        return false;
    }

    /// @notice Called by the escrow before it takes money. Reverts with the exact policy error.
    function authorizeSpend(
        bytes32 id,
        address vendor,
        uint256 amountCents,
        bytes32 category,
        bool ownerApproved
    ) external {
        if (msg.sender != escrow) revert OnlyEscrow();
        _requireActive(id);
        Mission storage m = missions[id];
        if (m.category != category) revert CategoryNotAllowed(m.category, category);
        if (m.hasVendorAllowlist && !missionVendorAllowed[id][vendor]) revert VendorNotAllowed(vendor);
        if (m.perTxCapCents > 0 && amountCents > m.perTxCapCents) revert OverPerTxCap(m.perTxCapCents, amountCents);
        if (m.reviewAboveCents > 0 && amountCents > m.reviewAboveCents && !ownerApproved) {
            revert OwnerApprovalRequired(m.reviewAboveCents, amountCents);
        }
        uint256 free = m.budgetCents - m.spentCents - m.allocatedCents;
        if (amountCents == 0 || amountCents > free) revert OverBudget(free, amountCents);
        m.spentCents += uint128(amountCents);
        emit SpendAuthorized(id, vendor, amountCents, ownerApproved);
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
            if (ownerPaused[m.owner]) revert OwnerPaused_(m.owner);
            if (m.revoked) revert MissionRevoked_(cur);
            if (m.suspended) revert MissionSuspended_(cur);
            if (m.expiresAt <= block.timestamp) revert MissionExpired();
            cur = m.parent;
            if (cur == bytes32(0)) return;
        }
        revert TooDeep();
    }

    function _hashVendors(address[] calldata list) internal pure returns (bytes32) {
        bytes32[] memory words = new bytes32[](list.length);
        for (uint256 i = 0; i < list.length; i++) {
            words[i] = bytes32(uint256(uint160(list[i])));
        }
        return keccak256(abi.encodePacked(words));
    }

    function _digest(Capsule calldata c) internal view returns (bytes32) {
        bytes memory part1 = abi.encode(
            CAPSULE_TYPEHASH,
            c.owner,
            keccak256(bytes(c.agentId)),
            c.agentWallet,
            keccak256(bytes(c.name)),
            keccak256(bytes(c.category)),
            c.budgetCents,
            c.perTxCapCents
        );
        bytes memory part2 = abi.encode(
            c.reviewAboveCents,
            _hashVendors(c.allowedVendors),
            c.expiresAt,
            c.parentCapsuleHash,
            c.delegationAllowed,
            c.nonce,
            c.capsuleHash
        );
        bytes32 structHash = keccak256(bytes.concat(part1, part2));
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
