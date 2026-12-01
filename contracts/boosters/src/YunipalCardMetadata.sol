// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {YunipalMonsters, IEvolvedCardMetadata} from "./YunipalMonsters.sol";
import {PackRegistry} from "./PackRegistry.sol";

/// @notice Stateless metadata routing, deployed with the card implementation.
contract YunipalCardMetadata {
    function tokenURI(YunipalMonsters cards, uint256 tokenId) external view returns (string memory) {
        address[3] memory providers = [cards.promoRegistry(), cards.gradingRegistry(), cards.evolutionController()];
        for (uint256 i; i < providers.length; ++i) {
            if (providers[i] == address(0)) continue;
            string memory uri = IEvolvedCardMetadata(providers[i]).metadataURI(tokenId);
            if (bytes(uri).length != 0) return uri;
        }
        require(cards.fusion(tokenId).level == 0, "fusion metadata unavailable");
        string memory base = cards.tokenMetadataBaseURI();
        if (bytes(base).length != 0) return string.concat(base, Strings.toString(tokenId), ".json");
        (uint256 packId,, uint32 variantId,,) = cards.provenance(tokenId);
        PackRegistry.Pack memory pack = cards.registry().getPack(packId);
        return string.concat(pack.rules.metadataBaseURI, Strings.toString(variantId), ".json");
    }
}
