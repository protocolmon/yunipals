// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {YunipalMonsters} from "./YunipalMonsters.sol";

interface IPromoIssuer { function cards() external view returns (YunipalMonsters); }

/// @notice Write-once gift provenance. Opening another gift never resets the first record.
contract CardPromoRegistry is Ownable {
    error InvalidPromo();
    YunipalMonsters public immutable cards;
    address public issuer;
    string public metadataBaseURI;
    struct Provenance { uint256 giftId; uint64 openedAt; }
    mapping(uint256 => Provenance) public provenance;
    event IssuerBound(address indexed issuer);
    event PromoGranted(uint256 indexed tokenId, uint256 indexed giftId, uint64 openedAt);

    constructor(address admin, YunipalMonsters cards_, string memory metadataBaseURI_) Ownable(admin) {
        require(address(cards_).code.length != 0 && bytes(metadataBaseURI_).length >= 8, InvalidPromo());
        cards = cards_;
        metadataBaseURI = metadataBaseURI_;
    }

    function bindIssuer(IPromoIssuer value) external onlyOwner {
        require(issuer == address(0) && address(value).code.length != 0 && value.cards() == cards, InvalidPromo());
        issuer = address(value);
        emit IssuerBound(issuer);
    }

    function record(uint256 tokenId, uint256 giftId) external {
        require(msg.sender == issuer && giftId != 0, InvalidPromo());
        cards.ownerOf(tokenId);
        if (provenance[tokenId].giftId != 0) return;
        provenance[tokenId] = Provenance(giftId, uint64(block.timestamp));
        cards.notifyPromoUpdate(tokenId);
        emit PromoGranted(tokenId, giftId, uint64(block.timestamp));
    }

    function metadataURI(uint256 tokenId) external view returns (string memory) {
        return provenance[tokenId].giftId == 0 ? "" : string.concat(metadataBaseURI, Strings.toString(tokenId), ".json");
    }
}
