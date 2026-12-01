// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {YunipalMonsters, IEvolvedCardMetadata} from "./YunipalMonsters.sol";
import {PortalRegistry} from "./PortalRegistry.sol";
import {PortalGates} from "./PortalGates.sol";
import {PackRegistry} from "./PackRegistry.sol";

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

interface IPortalIntakeRoles {
    function hasRole(bytes32 role, address account) external view returns (bool);
}

interface IGradingArtwork {
    function cards() external view returns (YunipalMonsters);
    function packTypeId() external view returns (uint256);
    function historyCount(uint256 tokenId) external view returns (uint256);
    function historyAt(uint256 tokenId, uint256 index) external view returns (uint256);
    function artVersion(uint256 tokenId) external view returns (uint64);
    function getResult(uint256 id) external view returns (PortalGradingValidator.Result memory);
    function baseArt(uint32 variant) external view returns (PortalGradingValidator.Asset memory);
}

/// @notice Stateless intake/result validation deployed with each grading implementation. No funds or upgrade authority.
contract PortalGradingValidator {
    function metadataURI(string calldata base, uint64 version, uint256 tokenId) external pure returns (string memory) {
        return version == 0 ? "" : string.concat(base, Strings.toString(tokenId), ".json");
    }

    function validCard(YunipalMonsters cards, uint256 packTypeId, uint256 tokenId) external view returns (bool) {
        try cards.ownerOf(tokenId) returns (address) {} catch { return false; }
        (uint256[4] memory sources, uint8 count) = cards.sourceCards(tokenId);
        if (count == 0) return false;
        for (uint8 i; i < count; ++i) {
            (uint256 packId,,,,) = cards.provenance(sources[i]);
            (,, bool known) = cards.cardFacts(sources[i]);
            if (!known || !cards.registry().compatiblePack(packId, packTypeId)) return false;
        }
        return true;
    }

    function inputArtwork(address grading, uint256 tokenId) external view returns (bytes memory) {
        IGradingArtwork source = IGradingArtwork(grading);
        YunipalMonsters cards = source.cards();
        Asset memory asset;
        uint64 version;
        uint256 count = source.historyCount(tokenId);
        if (count != 0) {
            version = source.artVersion(tokenId);
            asset = source.getResult(source.historyAt(tokenId, count - 1)).artwork;
        } else {
            address evolution = cards.evolutionController();
            if (evolution != address(0)) {
                (asset.uri, asset.hash, version) = IEvolvedCardMetadata(evolution).artwork(tokenId);
                if (asset.hash != bytes32(0)) return abi.encode(asset, version);
            }
            (uint256 packId,, uint32 variant,,) = cards.provenance(tokenId);
            require(cards.registry().compatiblePack(packId, source.packTypeId()), "unsupported card");
            asset = source.baseArt(variant);
        }
        require(asset.hash != bytes32(0), "input artwork unavailable");
        return abi.encode(asset, version);
    }
    function matchingSource(YunipalMonsters cards, PortalRegistry registry, uint256 packTypeId,
        uint256 portalId, uint256 tokenId) public view returns (uint256 witness) {
        if (!registry.collection().exists(portalId)) return 0;
        try cards.ownerOf(tokenId) returns (address) {} catch { return 0; }
        (uint256[4] memory sources, uint8 count) = cards.sourceCards(tokenId);
        PortalGates.Gates memory gate = registry.collection().gates(portalId);
        for (uint8 i; i < count; ++i) {
            (uint256 packId,,, PackRegistry.Traits memory traits, bool original) = cards.provenance(sources[i]);
            (uint32 sequence,, bool known) = cards.cardFacts(sources[i]);
            if (!known || !cards.registry().compatiblePack(packId, packTypeId)) continue;
            if (traits.color != uint32(gate.colorGate) + 1 || traits.monsterType != uint32(gate.typeGate) + 1) continue;
            if (gate.glitterGate && traits.glitter != 1) continue;
            if (gate.diamondGate && traits.horn != 2) continue;
            if (!(gate.originalOnly ? original : PortalGates.sequenceMatches(gate, sequence))) continue;
            if (witness == 0 || sources[i] < witness) witness = sources[i];
        }
    }

    function validateWindow(YunipalMonsters cards, PortalRegistry registry, uint256 packTypeId,
        uint256 tokenId, uint256 portalId, uint64 roundId) external view {
        (PortalRegistry.Round memory current, bool accepting) = registry.admissionRound(roundId);
        require(accepting && current.portalId == portalId && current.id == roundId, "portal window closed or changed");
        require(matchingSource(cards, registry, packTypeId, portalId, tokenId) != 0, "card does not match gates");
    }

    struct Receipt {
        uint64 expiresAt;
        bytes signature;
    }

    // ABI-only mirror of PortalGrading.Result. Never used as proxy storage.
    struct Asset { string uri; bytes32 hash; }
    struct Result {
        bytes32 requestBinding; Asset artwork; uint8[4] scores; uint8 baseCreativity;
        bool copied; bytes32 evidenceHash; bytes32 reportHash; bytes32 modelsHash;
        string reportURI; string spellURI; uint64 completedAt;
    }

    function validateResult(bytes calldata encoded, uint8 copyCap) external pure {
        Result memory result = abi.decode(encoded, (Result));
        require(result.reportHash != bytes32(0), "missing report hash");
        validateURI(result.reportURI);
        validateURI(result.spellURI);
        validateAsset(result.artwork.uri, result.artwork.hash);
        for (uint256 i; i < 4; ++i) require(result.scores[i] >= 1 && result.scores[i] <= 100, "invalid score");
        require(result.baseCreativity >= 1 && result.baseCreativity <= 100, "invalid base creativity");
        uint8 creativity = result.baseCreativity;
        if (result.copied) {
            require(result.evidenceHash != bytes32(0), "missing copying evidence");
            if (creativity > copyCap) creativity = copyCap;
        }
        require(result.scores[0] == creativity, "originality cap mismatch");
    }

    function validateAsset(string memory uri, bytes32 hash) public pure {
        require(hash != bytes32(0), "missing asset hash");
        validateURI(uri);
    }

    function validateURI(string memory value) public pure {
        bytes memory uri = bytes(value);
        require(uri.length >= 8 && uri.length <= 1024, "invalid URI length");
        bool https = uri.length > 8 && bytes8(uri) == bytes8("https://");
        bool ipfs = bytes7(uri) == bytes7("ipfs://");
        require(https || ipfs, "URI scheme");
        for (uint256 i; i < uri.length; ++i) {
            require(uint8(uri[i]) > 32 && uint8(uri[i]) < 127 && uri[i] != '\"' && uri[i] != "\\", "URI character");
        }
    }

    error InvalidIntakeReceipt();
    bytes32 private constant INTAKE_ROLE = keccak256("INTAKE_ROLE");
    bytes32 private constant DOMAIN_TYPE =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant RECEIPT_TYPE = keccak256(
        "StoredSpell(address submitter,bytes32 admissionHash,address competition,bytes32 competitionQuote,uint64 expiresAt)"
    );

    function digest(
        address grading, address submitter, bytes32 admissionHash,
        address competition, bytes32 competitionQuote, uint64 expiresAt
    ) public view returns (bytes32) {
        bytes32 domain = keccak256(abi.encode(
            DOMAIN_TYPE, keccak256("YunipalsPortalIntake"), keccak256("1"), block.chainid, grading
        ));
        return keccak256(abi.encodePacked("\x19\x01", domain, keccak256(abi.encode(
            RECEIPT_TYPE, submitter, admissionHash, competition, competitionQuote, expiresAt
        ))));
    }

    function verify(
        address submitter, bytes32 admissionHash, address competition,
        bytes32 competitionQuote, Receipt calldata receipt
    ) external view {
        if (receipt.expiresAt < block.timestamp || receipt.expiresAt > block.timestamp + 300)
            revert InvalidIntakeReceipt();
        address signer = ECDSA.recover(
            digest(msg.sender, submitter, admissionHash, competition, competitionQuote, receipt.expiresAt),
            receipt.signature
        );
        if (!IPortalIntakeRoles(msg.sender).hasRole(INTAKE_ROLE, signer)) revert InvalidIntakeReceipt();
    }
}
