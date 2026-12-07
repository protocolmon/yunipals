// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {Test} from "forge-std/Test.sol";
import {YunipalsComicArena} from "../src/YunipalsComicArena.sol";
import {ArenaComics} from "../src/ArenaComics.sol";
import {MockWrapper, MockNft, MockCurrency} from "./YunipalsArena.t.sol";

contract ComicQuotingWrapper is MockWrapper {
    function estimateRequestPriceNative(uint32, uint32, uint256) external view returns (uint256) {
        return price;
    }
}

contract YunipalsComicArenaTest is Test {
    YunipalsComicArena arena;
    ComicQuotingWrapper wrapper;
    MockNft islands;
    MockNft fighters;
    MockCurrency usdc;
    address host = address(0xA11);
    address treasury = address(0xB22);
    uint256 signerKey = 0xA11CE;
    uint256[4] playerKeys = [uint256(101), 102, 103, 104];
    bytes32 videoRules = keccak256("video rules");

    function setUp() public {
        vm.chainId(8453);
        vm.warp(1_000_000);
        wrapper = new ComicQuotingWrapper();
        islands = new MockNft();
        usdc = new MockCurrency();
        MockNft implementation = new MockNft();
        vm.etch(0x98433dF878e8C898CB907345C3a7756E5F72240f, address(implementation).code);
        fighters = MockNft(0x98433dF878e8C898CB907345C3a7756E5F72240f);
        arena = new YunipalsComicArena(
            YunipalsComicArena.Config({
                admin: address(this),
                lobbyOperator: address(0x0B0B),
                admissionSigner: vm.addr(signerKey),
                referee: address(this),
                treasury: treasury,
                islands: address(islands),
                vrfWrapper: address(wrapper),
                paymentToken: address(usdc),
                rulesHash: videoRules,
                joinWindow: 7 days,
                strategyWindow: 1 days,
                resolutionWindow: 1 days
            })
        );
        for (uint256 i; i < 4; ++i) {
            address player = vm.addr(playerKeys[i]);
            vm.deal(player, 10 ether);
            usdc.mint(player, 100_000_000);
            vm.prank(player);
            usdc.approve(address(arena), type(uint256).max);
            fighters.setOwner(100 + i, player);
        }
        for (uint256 i = 1; i <= 1373; ++i) {
            islands.setOwner(i, host);
        }
    }

    function sign(uint256 key, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function entry(uint256 seat) internal view returns (YunipalsComicArena.Entry memory) {
        return YunipalsComicArena.Entry(vm.addr(playerKeys[seat]), 8453, address(fighters), 100 + seat);
    }

    function open() internal returns (uint256) {
        arena.setEntriesPaused(false);
        return arena.openTournament();
    }

    function join(uint256 id, uint256 seat, uint256 value) internal {
        joinExpect(id, seat, value, "");
    }

    function joinExpect(uint256 id, uint256 seat, uint256 value, bytes memory expected) internal {
        YunipalsComicArena.Entry memory e = entry(seat);
        uint256 expiry = block.timestamp + 300;
        bytes memory permit = sign(signerKey, arena.entryDigest(id, e, expiry));
        if (expected.length != 0) vm.expectRevert(expected);
        vm.prank(e.player);
        arena.join{value: value}(id, e, expiry, permit);
    }

    function resolve(uint256 id) internal {
        wrapper.fulfill(arena.tournament(id).requestId, 42);
        arena.finalizeIsland(id);
        bytes32[4] memory commitments;
        bytes[4] memory signatures;
        for (uint8 i; i < 4; ++i) {
            commitments[i] = keccak256(abi.encode(id, i));
            signatures[i] = sign(playerKeys[i], arena.strategyDigest(id, i, commitments[i]));
        }
        arena.freezeInput(id, keccak256("input"), commitments, signatures);
        arena.settle(id, keccak256("result"), 0, 2, 0);
    }

    function prepare() internal returns (uint256 id) {
        id = open();
        for (uint256 i; i < 4; ++i) {
            join(id, i, i == 0 ? wrapper.price() : 0);
        }
        resolve(id);
    }

    function testAwardAndPayoutsAreAtomicAndUnique() public {
        uint256 id = prepare();
        assertEq(arena.claimable(vm.addr(playerKeys[0])), 0);
        bytes32 manifest = keccak256("four pages");
        arena.publishComic(id, manifest, "ipfs://immutable-comic/metadata.json");
        ArenaComics comics = arena.comics();
        assertEq(comics.ownerOf(id), vm.addr(playerKeys[0]));
        assertEq(comics.manifestHash(id), manifest);
        assertEq(comics.tokenURI(id), "ipfs://immutable-comic/metadata.json");
        assertEq(arena.claimable(vm.addr(playerKeys[0])), 6_000_000);
        assertEq(arena.claimable(host), 1_000_000);
        assertEq(arena.claimable(treasury), 1_000_000);
        assertEq(arena.paymentLiability(), 8_000_000);
        vm.expectRevert(YunipalsComicArena.InvalidState.selector);
        arena.publishComic(id, manifest, "ipfs://replacement");
        vm.prank(vm.addr(playerKeys[0]));
        arena.claim(payable(vm.addr(playerKeys[0])));
        assertEq(arena.paymentLiability(), 2_000_000);
    }

    function testInvalidPublicationDoesNotAwardOrRelease() public {
        uint256 id = prepare();
        vm.expectRevert(YunipalsComicArena.InvalidConfig.selector);
        arena.publishComic(id, keccak256("pages"), "");
        assertEq(arena.publishedComicHash(id), bytes32(0));
        assertEq(arena.claimable(host), 0);
        vm.prank(address(0xBAD));
        vm.expectRevert(YunipalsComicArena.Unauthorized.selector);
        arena.publishComic(id, keccak256("pages"), "ipfs://comic");
        ArenaComics collection = arena.comics();
        vm.expectRevert(ArenaComics.Unauthorized.selector);
        collection.award(address(this), id, keccak256("pages"), "ipfs://comic");
    }

    function testTransferDoesNotRedirectPrizeAndIdsAreSequential() public {
        uint256 id = prepare();
        fighters.setOwner(100, address(0xBAD));
        arena.publishComic(id, keccak256("pages"), "ipfs://comic");
        assertEq(arena.comics().ownerOf(id), vm.addr(playerKeys[0]));
        assertEq(arena.openTournament(), id + 1);
        ArenaComics collection = arena.comics();
        vm.prank(vm.addr(playerKeys[0]));
        collection.transferFrom(vm.addr(playerKeys[0]), address(0xBEEF), id);
        assertEq(arena.comics().ownerOf(id), address(0xBEEF));
        assertEq(arena.claimable(vm.addr(playerKeys[0])), 6_000_000);
    }

    function testUnfilledExpiryRefundsAndDoesNotMint() public {
        uint256 id = open();
        join(id, 0, wrapper.price());
        vm.warp(block.timestamp + 7 days);
        arena.expire(id);
        assertEq(arena.claimable(vm.addr(playerKeys[0])), 2_000_000);
        vm.expectRevert(YunipalsComicArena.InvalidState.selector);
        arena.publishComic(id, keccak256("pages"), "ipfs://comic");
    }
}
