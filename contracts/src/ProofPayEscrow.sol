// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {MissionRegistry} from "./MissionRegistry.sol";

interface IERC20 {
    function transfer(address to, uint256 value) external returns (bool);
    function transferFrom(address from, address to, uint256 value) external returns (bool);
}

/// @notice Holds DemoUSD while a vendor works, and pays out only when the owner is satisfied.
/// Every purchase first asks the MissionRegistry; if the agent is over budget, revoked, expired or out of category,
/// the whole transaction reverts and no money moves.
contract ProofPayEscrow {
    /// DemoUSD has 6 decimals; the app counts in cents.
    uint256 public constant UNITS_PER_CENT = 10_000;
    uint256 public constant REVIEW_WINDOW = 3 days;

    enum State { None, Funded, Submitted, Released, Refunded }

    struct Order {
        bytes32 mission;
        address owner;
        address vendor;
        uint128 amountCents;
        uint64 deadline;
        uint64 submittedAt;
        uint8 revisions;
        State state;
        bytes32 taskHash;
        bytes32 deliverableHash;
    }

    IERC20 public immutable token;
    MissionRegistry public immutable registry;
    uint256 public nextId = 1;
    mapping(uint256 => Order) public orders;
    uint256 private locked = 1;

    event EscrowCreated(uint256 indexed id, bytes32 indexed mission, address indexed vendor, uint256 amountCents, bytes32 taskHash, uint64 deadline);
    event Submitted(uint256 indexed id, bytes32 deliverableHash);
    event Released(uint256 indexed id, uint256 amountCents);
    event Rejected(uint256 indexed id, bytes32 reasonHash, bool refunded);
    event Refunded(uint256 indexed id, uint256 amountCents);

    error NotMissionOwner();
    error NotVendor();
    error NotOrderOwner();
    error WrongState(State now_);
    error BadDeadline();
    error TooEarly(uint256 availableAt);
    error TransferFailed();
    error Reentrant();
    error BadVendor();

    modifier nonReentrant() {
        if (locked != 1) revert Reentrant();
        locked = 2;
        _;
        locked = 1;
    }

    constructor(IERC20 token_, MissionRegistry registry_) {
        token = token_;
        registry = registry_;
    }

    /// @notice The owner locks money for one purchase made under one mission.
    /// @dev Round 1 simplification: the owner's wallet sends this. Letting the agent's own key do it (agent-signed intents) is the next step.
    function createEscrow(bytes32 missionId, address vendor, uint256 amountCents, bytes32 category, bytes32 taskHash, uint64 deadline)
        external
        nonReentrant
        returns (uint256 id)
    {
        if (registry.ownerOf(missionId) != msg.sender) revert NotMissionOwner();
        if (vendor == address(0) || vendor == msg.sender) revert BadVendor();
        if (deadline <= block.timestamp) revert BadDeadline();
        // Reverts here are the point: OverBudget, MissionRevoked_, MissionExpired, CategoryNotAllowed.
        registry.authorizeSpend(missionId, amountCents, category);
        if (!token.transferFrom(msg.sender, address(this), amountCents * UNITS_PER_CENT)) revert TransferFailed();
        id = nextId++;
        orders[id] = Order(missionId, msg.sender, vendor, uint128(amountCents), deadline, 0, 0, State.Funded, taskHash, bytes32(0));
        emit EscrowCreated(id, missionId, vendor, amountCents, taskHash, deadline);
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

    function _pay(uint256 id, Order storage o) private {
        if (o.state != State.Submitted) revert WrongState(o.state);
        o.state = State.Released;
        if (!token.transfer(o.vendor, uint256(o.amountCents) * UNITS_PER_CENT)) revert TransferFailed();
        emit Released(id, o.amountCents);
    }

    function _refund(uint256 id, Order storage o) private {
        o.state = State.Refunded;
        registry.refundSpend(o.mission, o.amountCents);
        if (!token.transfer(o.owner, uint256(o.amountCents) * UNITS_PER_CENT)) revert TransferFailed();
        emit Refunded(id, o.amountCents);
    }
}
