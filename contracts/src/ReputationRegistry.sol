// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Lightweight contextual per-category reputation registry (ERC-8004 concept inspired;
/// stores aggregate settled volume and verified vs. disputed outcomes keyed by subject + category).
contract ReputationRegistry {
    struct Stats {
        uint64 completed;
        uint64 positive;
        uint64 disputes;
        uint128 settledCents;
    }

    mapping(address => mapping(bytes32 => Stats)) public statsOf;
    mapping(bytes32 => bool) public evidenceRecorded;

    event FeedbackRecorded(
        address indexed subject,
        bytes32 indexed category,
        uint256 settledCents,
        bool positive,
        bytes32 evidenceHash,
        address indexed reporter
    );

    error BadSubject();
    error DuplicateEvidence();

    function recordFeedback(
        address subject,
        bytes32 category,
        uint256 settledCents,
        bool positive,
        bytes32 evidenceHash
    ) external {
        if (subject == address(0)) revert BadSubject();
        if (evidenceHash == bytes32(0) || evidenceRecorded[evidenceHash]) revert DuplicateEvidence();
        evidenceRecorded[evidenceHash] = true;

        Stats storage s = statsOf[subject][category];
        s.completed += 1;
        if (positive) s.positive += 1;
        else s.disputes += 1;
        s.settledCents += uint128(settledCents);

        emit FeedbackRecorded(subject, category, settledCents, positive, evidenceHash, msg.sender);
    }

    function getStats(address subject, bytes32 category) external view returns (Stats memory) {
        return statsOf[subject][category];
    }
}
