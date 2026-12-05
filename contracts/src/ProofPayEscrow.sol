// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MissionRegistry} from "./MissionRegistry.sol";
import {AgentRegistry} from "./AgentRegistry.sol";
import {ReputationRegistry} from "./ReputationRegistry.sol";

interface IERC20 {
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

/// @notice Holds DemoUSD while a vendor works, and pays out only when the owner is satisfied.
/// Supports both direct owner funding and agent-signed PurchaseIntents countersigned by a Guardian attestation.
/// Every purchase calls MissionRegistry.authorizeSpend; if over budget, over cap, disallowed vendor, wrong category,
/// paused, revoked, or expired, the transaction reverts and no money moves.
contract ProofPayEscrow {
    /// DemoUSD has 6 decimals; the app counts in cents.
    uint256 public constant UNITS_PER_CENT = 10_000;
    uint256 public constant REVIEW_WINDOW = 3 days;
    uint256 public constant DISPUTE_RESPONSE_WINDOW = 2 days;

    bytes32 public constant INTENT_TYPEHASH = keccak256(
        "PurchaseIntent(bytes32 missionId,address agentWallet,address vendor,uint256 amountCents,bytes32 category,bytes32 taskHash,uint256 nonce,uint256 deadline)"
    );
    bytes32 public constant ATTESTATION_TYPEHASH = keccak256(
        "GuardianAttestation(bytes32 intentHash,bytes32 missionId,uint8 decision,uint256 validUntil,uint256 guardianNonce)"
    );
    bytes32 public immutable DOMAIN_SEPARATOR;

    enum State { None, Funded, Submitted, Released, Refunded, Disputed, SplitSettled }

    struct Dispute {
        uint8 stage; // 0 = None, 1 = Raised, 2 = CounterResponded, 3 = Settled
        address raisedBy;
        uint64 openedAt;
        uint64 respondedAt;
        bytes32 buyerEvidenceHash;
        bytes32 sellerEvidenceHash;
        uint16 buyerProposedBps;
        uint16 sellerProposedBps;
        uint16 ruleVendorBps;
        uint16 vendorBps;
        bytes32 rationaleHash;
    }

    struct PurchaseIntent {
        bytes32 missionId;
        address agentWallet;
        address vendor;
        uint256 amountCents;
        bytes32 category;
        bytes32 taskHash;
        uint256 nonce;
        uint256 deadline;
    }

    struct GuardianAttestation {
        bytes32 intentHash;
        bytes32 missionId;
        uint8 decision; // 0 = BLOCK, 1 = APPROVE, 2 = REVIEW
        uint256 validUntil;
        uint256 guardianNonce;
    }

    struct Order {
        bytes32 mission;
        address owner;
        address vendor;
        uint128 amountCents;
        uint64 deadline;
        uint64 submittedAt;
        uint8 revisions;
        State state;
        bytes32 category;
        bytes32 taskHash;
        bytes32 deliverableHash;
    }

    IERC20 public immutable token;
    MissionRegistry public immutable registry;
    AgentRegistry public immutable agentRegistry;
    ReputationRegistry public reputation;
    address public immutable deployer;
    address public guardianSigner;

    uint256 public nextId = 1;
    mapping(uint256 => Order) public orders;
    mapping(uint256 => Dispute) public disputes;
    mapping(address => mapping(uint256 => bool)) public intentNonceUsed;
    mapping(uint256 => bool) public guardianNonceUsed;
    uint256 private locked = 1;

    event EscrowCreated(uint256 indexed id, bytes32 indexed mission, address indexed vendor, uint256 amountCents, bytes32 taskHash, uint64 deadline);
    event IntentEscrowCreated(uint256 indexed id, bytes32 indexed mission, address indexed agentWallet, bytes32 intentHash, uint256 guardianNonce);
    event GuardianSignerSet(address indexed signer);
    event ReputationRegistrySet(address indexed registry);
    event Submitted(uint256 indexed id, bytes32 deliverableHash);
    event Released(uint256 indexed id, uint256 amountCents);
    event Rejected(uint256 indexed id, bytes32 reasonHash, bool refunded);
    event Refunded(uint256 indexed id, uint256 amountCents);
    event DisputeRaised(uint256 indexed id, address indexed raisedBy, uint16 proposedVendorBps, uint16 ruleVendorBps, bytes32 evidenceHash);
    event DisputeResponse(uint256 indexed id, address indexed responder, uint16 proposedVendorBps, bytes32 evidenceHash);
    event DisputeResolved(uint256 indexed id, uint16 vendorBps, uint256 vendorCents, uint256 ownerRefundCents, bool mutual, bytes32 rationaleHash);

    error NotDeployer();
    error NotMissionOwner();
    error NotVendor();
    error NotOrderOwner();
    error NotParticipant();
    error BadSplitBps();
    error WrongState(State now_);
    error BadDeadline();
    error TooEarly(uint256 availableAt);
    error TransferFailed();
    error Reentrant();
    error BadVendor();
    error IntentExpired();
    error IntentNonceUsed();
    error BadAgentWallet();
    error AgentNotRegistered();
    error BadAgentSignature();
    error AttestationMismatch();
    error AttestationExpired();
    error GuardianNonceUsed();
    error GuardianBlocked();
    error OwnerConfirmationRequired();
    error BadGuardianSignature();

    modifier nonReentrant() {
        if (locked != 1) revert Reentrant();
        locked = 2;
        _;
        locked = 1;
    }

    constructor(IERC20 token_, MissionRegistry registry_, AgentRegistry agentRegistry_, address guardianSigner_) {
        deployer = msg.sender;
        token = token_;
        registry = registry_;
        agentRegistry = agentRegistry_;
        guardianSigner = guardianSigner_;
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("ProofPayEscrow"),
                keccak256("2"),
                block.chainid,
                address(this)
            )
        );
    }

    function setGuardianSigner(address signer) external {
        if (msg.sender != deployer) revert NotDeployer();
        guardianSigner = signer;
        emit GuardianSignerSet(signer);
    }

    function setReputationRegistry(ReputationRegistry rep_) external {
        if (msg.sender != deployer) revert NotDeployer();
        reputation = rep_;
        emit ReputationRegistrySet(address(rep_));
    }

    /// @notice The owner directly locks money for one purchase made under one mission.
    function createEscrow(bytes32 missionId, address vendor, uint256 amountCents, bytes32 category, bytes32 taskHash, uint64 deadline)
        external
        nonReentrant
        returns (uint256 id)
    {
        if (registry.ownerOf(missionId) != msg.sender) revert NotMissionOwner();
        if (vendor == address(0) || vendor == msg.sender) revert BadVendor();
        if (deadline <= block.timestamp) revert BadDeadline();
        registry.authorizeSpend(missionId, vendor, amountCents, category, true);
        if (!token.transferFrom(msg.sender, address(this), amountCents * UNITS_PER_CENT)) revert TransferFailed();
        id = nextId++;
        orders[id] = Order(missionId, msg.sender, vendor, uint128(amountCents), deadline, 0, 0, State.Funded, category, taskHash, bytes32(0));
        emit EscrowCreated(id, missionId, vendor, amountCents, taskHash, deadline);
    }

    /// @notice Executes an agent-signed PurchaseIntent with a Guardian EIP-712 attestation.
    /// Reverts if the agent is unregistered, signature invalid, Guardian did not approve, or MissionRegistry limits fail.
    function createEscrowWithIntent(
        PurchaseIntent calldata intent,
        bytes calldata agentSig,
        GuardianAttestation calldata att,
        bytes calldata guardianSig,
        uint64 deadline
    ) external nonReentrant returns (uint256 id) {
        address owner = registry.ownerOf(intent.missionId);
        if (owner == address(0)) revert NotMissionOwner();
        if (intent.vendor == address(0) || intent.vendor == owner) revert BadVendor();
        if (deadline <= block.timestamp) revert BadDeadline();
        if (intent.deadline < block.timestamp) revert IntentExpired();
        if (intentNonceUsed[intent.agentWallet][intent.nonce]) revert IntentNonceUsed();

        address expectedAgent = registry.agentWalletOf(intent.missionId);
        if (intent.agentWallet == address(0) || intent.agentWallet != expectedAgent) revert BadAgentWallet();
        if (address(agentRegistry) != address(0) && !agentRegistry.isWalletActive(owner, intent.agentWallet)) {
            revert AgentNotRegistered();
        }

        bytes32 intentStruct = _intentStructHash(intent);
        bytes32 intentDigest = keccak256(abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, intentStruct));
        if (_recover(intentDigest, agentSig) != intent.agentWallet) revert BadAgentSignature();

        if (att.intentHash != intentStruct || att.missionId != intent.missionId) revert AttestationMismatch();
        if (att.validUntil < block.timestamp) revert AttestationExpired();
        if (guardianNonceUsed[att.guardianNonce]) revert GuardianNonceUsed();
        if (att.decision == 0) revert GuardianBlocked();
        if (att.decision == 2 && msg.sender != owner) revert OwnerConfirmationRequired();

        if (guardianSigner != address(0)) {
            bytes32 attDigest = _attestationDigest(att);
            if (_recover(attDigest, guardianSig) != guardianSigner) revert BadGuardianSignature();
        }

        intentNonceUsed[intent.agentWallet][intent.nonce] = true;
        guardianNonceUsed[att.guardianNonce] = true;

        bool ownerApproved = msg.sender == owner;
        registry.authorizeSpend(intent.missionId, intent.vendor, intent.amountCents, intent.category, ownerApproved);
        if (!token.transferFrom(owner, address(this), intent.amountCents * UNITS_PER_CENT)) revert TransferFailed();

        id = nextId++;
        orders[id] = Order(intent.missionId, owner, intent.vendor, uint128(intent.amountCents), deadline, 0, 0, State.Funded, intent.category, intent.taskHash, bytes32(0));
        emit EscrowCreated(id, intent.missionId, intent.vendor, intent.amountCents, intent.taskHash, deadline);
        emit IntentEscrowCreated(id, intent.missionId, intent.agentWallet, intentStruct, att.guardianNonce);
    }

    function submit(uint256 id, bytes32 deliverableHash) external {
        Order storage o = orders[id];
        if (msg.sender != o.vendor) revert NotVendor();
        if (o.state != State.Funded) revert WrongState(o.state);
        o.state = State.Submitted;
        o.submittedAt = uint64(block.timestamp);
        o.deliverableHash = deliverableHash;
        emit Submitted(id, deliverableHash);
    }

    function release(uint256 id) external nonReentrant {
        Order storage o = orders[id];
        if (msg.sender != o.owner) revert NotOrderOwner();
        _pay(id, o);
    }

    /// @notice If the owner goes quiet after delivery, the vendor can collect after the review window.
    function claimAfterReview(uint256 id) external nonReentrant {
        Order storage o = orders[id];
        if (msg.sender != o.vendor) revert NotVendor();
        if (o.state != State.Submitted) revert WrongState(o.state);
        if (block.timestamp < o.submittedAt + REVIEW_WINDOW) revert TooEarly(o.submittedAt + REVIEW_WINDOW);
        _pay(id, o);
    }

    /// @notice First rejection sends the work back once. A second rejection refunds the owner.
    function reject(uint256 id, bytes32 reasonHash) external nonReentrant {
        Order storage o = orders[id];
        if (msg.sender != o.owner) revert NotOrderOwner();
        if (o.state != State.Submitted) revert WrongState(o.state);
        if (o.revisions < 1) {
            o.revisions += 1;
            o.state = State.Funded;
            emit Rejected(id, reasonHash, false);
        } else {
            _refund(id, o);
            emit Rejected(id, reasonHash, true);
        }
    }

    /// @notice Anyone may return the money once the deadline passed without a delivery.
    function refundExpired(uint256 id) external nonReentrant {
        Order storage o = orders[id];
        if (o.state != State.Funded) revert WrongState(o.state);
        if (block.timestamp <= o.deadline) revert TooEarly(o.deadline);
        _refund(id, o);
    }

    /// @notice Freeze funds into Negotiation Court dispute resolution (`Disputed`).
    function raiseDispute(uint256 id, uint16 proposedVendorBps, bytes32 evidenceHash) external nonReentrant {
        Order storage o = orders[id];
        if (msg.sender != o.owner && msg.sender != o.vendor) revert NotParticipant();
        if (o.state != State.Funded && o.state != State.Submitted) revert WrongState(o.state);
        if (proposedVendorBps > 10_000) revert BadSplitBps();

        uint16 ruleBps = o.state == State.Funded
            ? 0
            : (o.submittedAt > o.deadline ? uint16(8000) : uint16(10_000));

        o.state = State.Disputed;
        disputes[id] = Dispute({
            stage: 1,
            raisedBy: msg.sender,
            openedAt: uint64(block.timestamp),
            respondedAt: 0,
            buyerEvidenceHash: evidenceHash,
            sellerEvidenceHash: bytes32(0),
            buyerProposedBps: msg.sender == o.owner ? proposedVendorBps : 10_000,
            sellerProposedBps: msg.sender == o.vendor ? proposedVendorBps : 0,
            ruleVendorBps: ruleBps,
            vendorBps: 0,
            rationaleHash: bytes32(0)
        });
        emit DisputeRaised(id, msg.sender, proposedVendorBps, ruleBps, evidenceHash);
    }

    /// @notice Counterparty posts response & proposed split during DISPUTE_RESPONSE_WINDOW.
    function respondToDispute(uint256 id, uint16 proposedVendorBps, bytes32 counterEvidenceHash) external {
        Order storage o = orders[id];
        if (o.state != State.Disputed) revert WrongState(o.state);
        if (proposedVendorBps > 10_000) revert BadSplitBps();
        Dispute storage d = disputes[id];
        if (d.stage != 1) revert WrongState(o.state);
        address expectedResponder = d.raisedBy == o.owner ? o.vendor : o.owner;
        if (msg.sender != expectedResponder) revert NotParticipant();

        d.stage = 2;
        d.respondedAt = uint64(block.timestamp);
        d.sellerEvidenceHash = counterEvidenceHash;
        if (msg.sender == o.vendor) d.sellerProposedBps = proposedVendorBps;
        else d.buyerProposedBps = proposedVendorBps;
        emit DisputeResponse(id, msg.sender, proposedVendorBps, counterEvidenceHash);
    }

    /// @notice Resolves a Disputed escrow fairly: mutual agreement if identical splits were proposed by both parties,
    /// or deterministic rule-evaluated split once the counterparty has responded or DISPUTE_RESPONSE_WINDOW expires.
    function resolveDispute(uint256 id, bytes32 rationaleHash) external nonReentrant {
        Order storage o = orders[id];
        if (o.state != State.Disputed) revert WrongState(o.state);
        if (msg.sender != o.owner && msg.sender != o.vendor) revert NotParticipant();
        Dispute storage d = disputes[id];
        if (d.stage < 2 && block.timestamp < d.openedAt + DISPUTE_RESPONSE_WINDOW) {
            revert TooEarly(d.openedAt + DISPUTE_RESPONSE_WINDOW);
        }

        bool isMutual = d.stage == 2 && d.buyerProposedBps == d.sellerProposedBps;
        uint16 vendorBps = isMutual ? d.buyerProposedBps : d.ruleVendorBps;

        uint256 vendorCents = (uint256(o.amountCents) * vendorBps) / 10_000;
        uint256 ownerRefundCents = uint256(o.amountCents) - vendorCents;

        o.state = State.SplitSettled;
        d.stage = 3;
        d.vendorBps = vendorBps;
        d.rationaleHash = rationaleHash;

        if (ownerRefundCents > 0) {
            registry.refundSpend(o.mission, ownerRefundCents);
            if (!token.transfer(o.owner, ownerRefundCents * UNITS_PER_CENT)) revert TransferFailed();
        }
        if (vendorCents > 0) {
            if (!token.transfer(o.vendor, vendorCents * UNITS_PER_CENT)) revert TransferFailed();
        }
        _recordReputation(id, o.vendor, o.category, vendorCents, vendorBps >= 5000);
        emit DisputeResolved(id, vendorBps, vendorCents, ownerRefundCents, isMutual, rationaleHash);
    }

    function _pay(uint256 id, Order storage o) private {
        if (o.state != State.Submitted) revert WrongState(o.state);
        o.state = State.Released;
        if (!token.transfer(o.vendor, uint256(o.amountCents) * UNITS_PER_CENT)) revert TransferFailed();
        _recordReputation(id, o.vendor, o.category, o.amountCents, true);
        emit Released(id, o.amountCents);
    }

    function _refund(uint256 id, Order storage o) private {
        o.state = State.Refunded;
        registry.refundSpend(o.mission, o.amountCents);
        if (!token.transfer(o.owner, uint256(o.amountCents) * UNITS_PER_CENT)) revert TransferFailed();
        _recordReputation(id, o.vendor, o.category, 0, false);
        emit Refunded(id, o.amountCents);
    }

    function _recordReputation(uint256 id, address subject, bytes32 category, uint256 settledCents, bool positive) private {
        if (address(reputation) == address(0) || subject == address(0)) return;
        bytes32 ev = keccak256(abi.encodePacked(address(this), id));
        if (!reputation.evidenceRecorded(ev)) {
            reputation.recordFeedback(subject, category, settledCents, positive, ev);
        }
    }

    function _intentStructHash(PurchaseIntent calldata intent) internal pure returns (bytes32) {
        return keccak256(
            abi.encode(
                INTENT_TYPEHASH,
                intent.missionId,
                intent.agentWallet,
                intent.vendor,
                intent.amountCents,
                intent.category,
                intent.taskHash,
                intent.nonce,
                intent.deadline
            )
        );
    }

    function _attestationDigest(GuardianAttestation calldata att) internal view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                ATTESTATION_TYPEHASH,
                att.intentHash,
                att.missionId,
                att.decision,
                att.validUntil,
                att.guardianNonce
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
