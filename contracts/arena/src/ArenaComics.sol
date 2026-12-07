// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";

/// @notice One immutable comic per tournament. Reading the artwork is public.
contract ArenaComics is ERC721 {
    address public immutable arena;
    mapping(uint256 => bytes32) public manifestHash;
    mapping(uint256 => string) private _uris;

    error Unauthorized();
    error InvalidAward();

    constructor() ERC721("Yunipals Arena Comics", "YCOMIC") {
        arena = msg.sender;
    }

    function award(address champion, uint256 tournamentId, bytes32 manifest, string calldata uri) external {
        if (msg.sender != arena) revert Unauthorized();
        if (champion == address(0) || tournamentId == 0 || manifest == bytes32(0) || bytes(uri).length == 0) {
            revert InvalidAward();
        }
        // A prize must not invoke an untrusted receiver callback or let a contract
        // champion block everybody's payout. The owner can transfer it normally.
        _mint(champion, tournamentId);
        manifestHash[tournamentId] = manifest;
        _uris[tournamentId] = uri;
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        return _uris[tokenId];
    }
}
