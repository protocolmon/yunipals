// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {YunipalMonsters} from "./YunipalMonsters.sol";
import {IRandomGrading} from "./PortalRandomAdmission.sol";
import {CardPromoRegistry} from "./CardPromoRegistry.sol";

/// @notice Immutable funded contents. Ownership of the gift controls redemption, not token approvals.
contract GradingGifts is ERC721, EIP712, ReentrancyGuard, Ownable, IERC721Receiver {
    using SafeERC20 for IERC20;
    error InvalidGift();
    error TransferFailed();
    bytes32 public constant OPEN_TYPEHASH = keccak256("OpenGift(uint256 giftId,address owner,address recipient,uint256 nonce,uint64 deadline)");
    YunipalMonsters public immutable cards;
    IERC20 public immutable usdc;
    IRandomGrading public immutable grading;
    CardPromoRegistry public immutable promo;
    address public linkEscrow;
    bool public creationPaused = true;
    uint256 public giftCount;
    uint256 public totalUSDC;
    uint256 public totalETH;
    string private baseURI;
    uint256 private receivingToken;
    address private receivingOwner;

    struct Contents { uint256 tokenId; uint256 usdcAmount; uint256 ethAmount; address creator; bool opened; }
    mapping(uint256 => Contents) public contents;
    mapping(uint256 => uint256) public openNonces;

    event GiftCreated(uint256 indexed giftId, uint256 indexed tokenId, address indexed creator, uint256 usdcAmount, uint256 ethAmount);
    event GiftOpened(uint256 indexed giftId, uint256 indexed tokenId, address indexed recipient);
    event LinkEscrowBound(address indexed escrow);
    event CreationPaused(bool paused);

    constructor(address admin, IRandomGrading grading_, IERC20 usdc_, CardPromoRegistry promo_, string memory uri)
        ERC721("Yunipals Grading Gifts", "YUNIGIFT") EIP712("YunipalsGradingGifts", "1") Ownable(admin)
    {
        require(address(grading_).code.length != 0 && address(usdc_).code.length != 0, InvalidGift());
        grading = grading_;
        cards = grading_.cards();
        require(promo_.cards() == cards && grading_.usdc() == address(usdc_), InvalidGift());
        usdc = usdc_;
        promo = promo_;
        baseURI = uri;
    }

    function bindLinkEscrow(address escrow) external onlyOwner {
        require(linkEscrow == address(0) && escrow.code.length != 0, InvalidGift());
        linkEscrow = escrow;
        emit LinkEscrowBound(escrow);
    }

    function pauseCreation(bool paused) external onlyOwner {
        require(paused || (promo.issuer() == address(this) && cards.promoRegistry() == address(promo)), InvalidGift());
        creationPaused = paused;
        emit CreationPaused(paused);
    }

    function create(uint256 tokenId, uint256 usdcAmount) external payable nonReentrant returns (uint256 id) {
        require(!creationPaused && usdcAmount != 0 && msg.value != 0, InvalidGift());
        require(cards.ownerOf(tokenId) == msg.sender && grading.validCard(tokenId), InvalidGift());
        require(grading.pendingRequest(tokenId) == 0 && cards.cardReservation(tokenId) == address(0), InvalidGift());
        uint256 beforeBalance = usdc.balanceOf(address(this));
        usdc.safeTransferFrom(msg.sender, address(this), usdcAmount);
        require(usdc.balanceOf(address(this)) == beforeBalance + usdcAmount, InvalidGift());
        receivingToken = tokenId;
        receivingOwner = msg.sender;
        cards.safeTransferFrom(msg.sender, address(this), tokenId);
        receivingToken = 0;
        receivingOwner = address(0);
        require(cards.ownerOf(tokenId) == address(this), InvalidGift());
        id = ++giftCount;
        contents[id] = Contents(tokenId, usdcAmount, msg.value, msg.sender, false);
        totalUSDC += usdcAmount;
        totalETH += msg.value;
        _safeMint(msg.sender, id);
        emit GiftCreated(id, tokenId, msg.sender, usdcAmount, msg.value);
    }

    function onERC721Received(address, address from, uint256 tokenId, bytes calldata) external view returns (bytes4) {
        require(msg.sender == address(cards) && tokenId == receivingToken && from == receivingOwner && from != address(0), InvalidGift());
        return IERC721Receiver.onERC721Received.selector;
    }

    function open(uint256 giftId, address payable recipient) external nonReentrant {
        require(ownerOf(giftId) == msg.sender, InvalidGift());
        _open(giftId, recipient);
    }

    function openDigest(uint256 giftId, address owner, address recipient, uint256 nonce, uint64 deadline) public view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(OPEN_TYPEHASH, giftId, owner, recipient, nonce, deadline)));
    }

    function openFor(uint256 giftId, address payable recipient, uint64 deadline, bytes calldata signature) external nonReentrant {
        address owner = ownerOf(giftId);
        require(block.timestamp < deadline && SignatureChecker.isValidSignatureNow(owner,
            openDigest(giftId, owner, recipient, openNonces[giftId], deadline), signature), InvalidGift());
        _open(giftId, recipient);
    }

    function openFromEscrow(uint256 giftId, address payable recipient) external nonReentrant {
        require(msg.sender == linkEscrow && ownerOf(giftId) == msg.sender, InvalidGift());
        _open(giftId, recipient);
    }

    function _open(uint256 giftId, address payable recipient) private {
        require(recipient != address(0) && recipient != address(this) && recipient != linkEscrow, InvalidGift());
        Contents storage item = contents[giftId];
        require(!item.opened, InvalidGift());
        item.opened = true;
        totalUSDC -= item.usdcAmount;
        totalETH -= item.ethAmount;
        _burn(giftId);
        promo.record(item.tokenId, giftId);
        cards.safeTransferFrom(address(this), recipient, item.tokenId);
        uint256 beforeBalance = usdc.balanceOf(recipient);
        usdc.safeTransfer(recipient, item.usdcAmount);
        require(usdc.balanceOf(recipient) == beforeBalance + item.usdcAmount, InvalidGift());
        (bool ok,) = recipient.call{value: item.ethAmount}("");
        require(ok, TransferFailed());
        emit GiftOpened(giftId, item.tokenId, recipient);
    }

    // Even a transfer away and back invalidates previously signed redemption intents.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        ++openNonces[tokenId];
        return super._update(to, tokenId, auth);
    }

    function _baseURI() internal view override returns (string memory) { return baseURI; }
}
