// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {GradingGifts} from "./GradingGifts.sol";

/// @notice A one-year bearer link authorizes a recipient-bound claim, never exposes its secret onchain.
contract GiftLinkEscrow is EIP712, ReentrancyGuard, IERC721Receiver {
    error InvalidLink();
    uint64 public constant LIFETIME = 365 days;
    bytes32 public constant CLAIM_TYPEHASH = keccak256("ClaimGift(uint256 giftId,uint256 version,address recipient,bool open,uint64 deadline)");
    GradingGifts public immutable gifts;
    struct Link { address depositor; address signer; uint64 expiresAt; uint256 version; bool available; }
    mapping(uint256 => Link) public links;
    uint256 private receivingGift;

    event LinkCreated(uint256 indexed giftId, uint256 indexed version, address indexed depositor, address signer, uint64 expiresAt);
    event LinkClaimed(uint256 indexed giftId, uint256 indexed version, address indexed recipient, bool opened);
    event LinkWithdrawn(uint256 indexed giftId, uint256 indexed version, address indexed depositor);

    constructor(GradingGifts gifts_) EIP712("YunipalsGiftLinks", "1") {
        require(address(gifts_).code.length != 0, InvalidLink());
        gifts = gifts_;
    }

    function deposit(uint256 giftId, address signer) external nonReentrant {
        require(signer != address(0) && gifts.ownerOf(giftId) == msg.sender && !links[giftId].available, InvalidLink());
        receivingGift = giftId;
        gifts.safeTransferFrom(msg.sender, address(this), giftId);
        receivingGift = 0;
        _link(giftId, msg.sender, signer);
    }

    function replace(uint256 giftId, address signer) external nonReentrant {
        Link memory item = links[giftId];
        require(item.available && item.depositor == msg.sender && signer != address(0) && signer != item.signer, InvalidLink());
        _link(giftId, msg.sender, signer);
    }

    function _link(uint256 giftId, address depositor, address signer) private {
        uint256 version = links[giftId].version + 1;
        uint64 expiresAt = uint64(block.timestamp + LIFETIME);
        links[giftId] = Link(depositor, signer, expiresAt, version, true);
        emit LinkCreated(giftId, version, depositor, signer, expiresAt);
    }

    function withdraw(uint256 giftId) external nonReentrant {
        Link storage item = links[giftId];
        require(item.available && item.depositor == msg.sender, InvalidLink());
        item.available = false;
        uint256 version = item.version++;
        gifts.safeTransferFrom(address(this), msg.sender, giftId);
        emit LinkWithdrawn(giftId, version, msg.sender);
    }

    function claimDigest(uint256 giftId, uint256 version, address recipient, bool open, uint64 deadline) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH, giftId, version, recipient, open, deadline)));
    }

    function claim(uint256 giftId, uint256 version, address payable recipient, bool open, uint64 deadline, bytes calldata signature)
        external nonReentrant
    {
        Link storage item = links[giftId];
        require(item.available && item.version == version && recipient != address(0) && recipient != address(this), InvalidLink());
        require(block.timestamp < item.expiresAt && block.timestamp < deadline && deadline <= block.timestamp + 10 minutes, InvalidLink());
        require(ECDSA.recover(claimDigest(giftId, version, recipient, open, deadline), signature) == item.signer, InvalidLink());
        item.available = false;
        ++item.version;
        if (open) gifts.openFromEscrow(giftId, recipient);
        else gifts.safeTransferFrom(address(this), recipient, giftId);
        emit LinkClaimed(giftId, version, recipient, open);
    }

    function onERC721Received(address, address, uint256 giftId, bytes calldata) external view returns (bytes4) {
        require(msg.sender == address(gifts) && receivingGift == giftId && giftId != 0, InvalidLink());
        return IERC721Receiver.onERC721Received.selector;
    }
}
