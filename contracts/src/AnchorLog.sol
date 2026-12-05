// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice The Black Box's public notice board. It stores one fingerprint per order and emits an event each time.
/// Same three facts the web app already writes into a plain transaction today (lib/anchor.ts), only now they are queryable.
contract AnchorLog {
    struct Latest {
        bytes32 head;
        uint32 count;
        uint64 at;
        address by;
    }
    mapping(bytes32 => Latest) public latest;

    event Anchored(bytes32 indexed orderKey, bytes32 head, uint32 count, address indexed by);

    error CountMustGrow(uint32 have, uint32 given);

    function anchor(bytes32 orderKey, bytes32 head, uint32 count) external {
        Latest storage l = latest[orderKey];
        // The record only grows. Re-anchoring a shorter history would be a rewrite.
        if (count <= l.count) revert CountMustGrow(l.count, count);
        l.head = head;
        l.count = count;
        l.at = uint64(block.timestamp);
        l.by = msg.sender;
        emit Anchored(orderKey, head, count, msg.sender);
    }
}
