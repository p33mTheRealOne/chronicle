// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// Timestamp anchor for Chronicle batches. Emits an event only (no storage), so each
/// anchor costs a few thousand gas. Deploy on a cheap L2 (Base, Optimism, Polygon).
/// Anyone may call it; a reader trusts an anchor only if `relay` matches the batch's relay key owner
/// they care about, and re-derives `root` from the batch themselves.
contract Anchor {
    event Anchored(address indexed sender, bytes32 indexed root, string batchCid, uint256 timestamp);

    function anchor(bytes32 root, string calldata batchCid) external {
        emit Anchored(msg.sender, root, batchCid, block.timestamp);
    }
}
