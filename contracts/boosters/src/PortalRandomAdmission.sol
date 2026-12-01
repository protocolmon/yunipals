// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PortalRegistry} from "./PortalRegistry.sol";
import {YunipalMonsters} from "./YunipalMonsters.sol";

interface IRandomGrading {
    function usdc() external view returns (address);
    function cards() external view returns (YunipalMonsters);
    function registry() external view returns (PortalRegistry);
    function pendingRequest(uint256 tokenId) external view returns (uint256);
    function hasCompletedGrade(uint256 tokenId) external view returns (bool);
    function validCard(uint256 tokenId) external view returns (bool);
}

/// @notice Card-bound, single-use VRF draws. No grading fees or gift assets are held here.
contract PortalRandomAdmission is ReentrancyGuard {
    error InvalidSelection();
    error TransferFailed();
    uint64 public constant LIFETIME = 1 days;
    IRandomGrading public immutable grading;
    PortalRegistry public immutable registry;
    YunipalMonsters public immutable cards;
    uint256 public immutable kindId;

    struct Selection {
        address owner;
        uint64 expiresAt;
        bool consumed;
        uint256 tokenId;
        uint256 ownershipNonce;
    }
    mapping(uint256 => Selection) public selections;
    mapping(address => mapping(uint256 => uint256)) public latest;
    mapping(address => uint256) public refunds;
    uint256 public totalRefunds;

    event AssignmentRequested(uint256 indexed selectionId, uint256 indexed tokenId, address indexed owner, uint64 expiresAt);
    event AssignmentConsumed(uint256 indexed selectionId, uint256 indexed tokenId, uint256 indexed portalId, address owner);
    event RefundWithdrawn(address indexed owner, address indexed recipient, uint256 amount);

    constructor(IRandomGrading grading_, uint256 kindId_) {
        require(address(grading_).code.length != 0 && kindId_ != 0, InvalidSelection());
        grading = grading_;
        registry = grading_.registry();
        cards = grading_.cards();
        registry.collection().getKind(kindId_);
        kindId = kindId_;
    }

    // The registry refunds excess native VRF funding with a bounded gas call.
    receive() external payable { require(msg.sender == address(registry), InvalidSelection()); }

    function request(uint256 tokenId, uint256 maximum) external payable nonReentrant returns (uint256 id) {
        require(cards.ownerOf(tokenId) == msg.sender && grading.validCard(tokenId), InvalidSelection());
        require(grading.pendingRequest(tokenId) == 0 && !grading.hasCompletedGrade(tokenId), InvalidSelection());
        require(cards.cardReservation(tokenId) == address(0), InvalidSelection());
        uint256 previous = latest[msg.sender][tokenId];
        if (previous != 0 && selections[previous].expiresAt > block.timestamp && !selections[previous].consumed) {
            (bool ready,) = registry.selectionResult(previous);
            require(ready, InvalidSelection());
        }
        uint256 beforeBalance = address(this).balance - msg.value;
        id = registry.requestSelection{value: msg.value}(kindId, maximum);
        require(selections[id].owner == address(0), InvalidSelection());
        uint64 expiresAt = uint64(block.timestamp + LIFETIME);
        selections[id] = Selection(msg.sender, expiresAt, false, tokenId, cards.ownershipNonce(tokenId));
        latest[msg.sender][tokenId] = id;
        uint256 excess = address(this).balance - beforeBalance;
        refunds[msg.sender] += excess;
        totalRefunds += excess;
        emit AssignmentRequested(id, tokenId, msg.sender, expiresAt);
    }

    function assignment(address owner, uint256 tokenId)
        public view returns (uint256 id, uint256 portalId, uint64 expiresAt, bool ready, bool usable)
    {
        id = latest[owner][tokenId];
        Selection memory item = selections[id];
        expiresAt = item.expiresAt;
        if (id == 0) return (id, 0, expiresAt, false, false);
        (ready, portalId) = registry.selectionResult(id);
        usable = item.ownershipNonce == cards.ownershipNonce(tokenId) && ready && !item.consumed && block.timestamp < expiresAt && registry.collection().exists(portalId);
        try cards.ownerOf(tokenId) returns (address current) { usable = usable && current == owner; }
        catch { usable = false; }
    }

    function consume(address owner, uint256 tokenId, uint256 portalId) external returns (uint256 id) {
        require(msg.sender == address(grading), InvalidSelection());
        uint256 selected;
        bool usable;
        (id, selected,,, usable) = assignment(owner, tokenId);
        require(usable && selected == portalId, InvalidSelection());
        selections[id].consumed = true;
        emit AssignmentConsumed(id, tokenId, portalId, owner);
    }

    function withdrawRefund(address payable recipient) external nonReentrant {
        uint256 amount = refunds[msg.sender];
        require(amount != 0 && recipient != address(0), InvalidSelection());
        refunds[msg.sender] = 0;
        totalRefunds -= amount;
        (bool ok,) = recipient.call{value: amount}("");
        require(ok, TransferFailed());
        emit RefundWithdrawn(msg.sender, recipient, amount);
    }
}
