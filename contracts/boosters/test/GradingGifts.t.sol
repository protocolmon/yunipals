// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {PortalsTest} from "./Portals.t.sol";
import {PortalGrading} from "../src/PortalGrading.sol";
import {PortalGradingValidator} from "../src/PortalGradingValidator.sol";
import {PortalRandomAdmission, IRandomGrading} from "../src/PortalRandomAdmission.sol";
import {CardPromoRegistry, IPromoIssuer} from "../src/CardPromoRegistry.sol";
import {GradingGifts} from "../src/GradingGifts.sol";
import {GiftLinkEscrow} from "../src/GiftLinkEscrow.sol";

contract GradingGiftsTest is PortalsTest {
    GradingGifts gifts;
    CardPromoRegistry promo;
    GiftLinkEscrow links;
    PortalRandomAdmission random;
    uint256 constant SECRET = 0x123456;
    function setUp() public override {
        super.setUp();
        promo = new CardPromoRegistry(address(this), cards, "https://example.com/v1/portals/cards/");
        gifts = new GradingGifts(address(this), IRandomGrading(address(grading)), usdc, promo, "https://example.com/gifts/");
        links = new GiftLinkEscrow(gifts);
        promo.bindIssuer(IPromoIssuer(address(gifts)));
        cards.bindPromoRegistry(address(promo));
        gifts.bindLinkEscrow(address(links));
        gifts.pauseCreation(false);
        random = new PortalRandomAdmission(IRandomGrading(address(grading)), 1);
        grading.configureRandomAdmission(random);
    }
    function gift() internal returns (uint256 id) {
        vm.startPrank(ALICE);
        usdc.approve(address(gifts), 5_000_000);
        cards.approve(address(gifts), card);
        id = gifts.create{value: 0.01 ether}(card, 5_000_000);
        vm.stopPrank();
    }
    function linked() internal returns (uint256 id) {
        id = gift();
        vm.startPrank(ALICE);
        gifts.approve(address(links), id);
        links.deposit(id, vm.addr(SECRET));
        vm.stopPrank();
    }
    function signature(uint256 id, uint64 version, address recipient, bool open, uint64 deadline) internal returns(bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SECRET, links.claimDigest(id, version, recipient, open, deadline));
        return abi.encodePacked(r,s,v);
    }
    function testGiftPublicCreationTransferAndAtomicOpen() public {
        uint256 id = gift();
        assertEq(cards.ownerOf(card), address(gifts));
        assertEq(gifts.totalETH(), 0.01 ether);
        vm.prank(ALICE); gifts.transferFrom(ALICE, BOB, id);
        vm.prank(BOB); gifts.open(id, payable(BOB));
        assertEq(cards.ownerOf(card), BOB);
        assertEq(usdc.balanceOf(BOB), 5_000_000);
        assertEq(BOB.balance, 0.01 ether);
        assertEq(gifts.totalETH(), 0);
        assertEq(gifts.totalUSDC(), 0);
        (uint256 source,) = promo.provenance(card);
        assertEq(source, id);
        assertEq(cards.tokenURI(card), "https://example.com/v1/portals/cards/1.json");
        vm.prank(BOB); cards.transferFrom(BOB, ALICE, card);
        assertEq(cards.tokenURI(card), "https://example.com/v1/portals/cards/1.json");
    }
    function testGiftTransferFailureRollsBackEverything() public {
        uint256 id = gift();
        usdc.setBlockedSender(address(gifts));
        vm.expectRevert("USDC transfer blocked"); vm.prank(ALICE); gifts.open(id, payable(BOB));
        assertEq(gifts.ownerOf(id), ALICE);
        assertEq(cards.ownerOf(card), address(gifts));
        (uint256 source,) = promo.provenance(card); assertEq(source, 0);
        assertEq(gifts.totalUSDC(), 5_000_000);
    }
    function testGiftBearerClaimBindsRecipientAndAction() public {
        uint256 id = linked(); uint64 deadline = uint64(block.timestamp + 300);
        bytes memory sig = signature(id, 1, BOB, true, deadline);
        vm.expectRevert(); links.claim(id, 1, payable(ALICE), true, deadline, sig);
        vm.expectRevert(); links.claim(id, 1, payable(BOB), false, deadline, sig);
        links.claim(id, 1, payable(BOB), true, deadline, sig);
        assertEq(cards.ownerOf(card), BOB);
        vm.expectRevert(); links.claim(id, 1, payable(BOB), true, deadline, sig);
    }
    function testGiftRelinkAndWithdrawalInvalidateOldSecrets() public {
        uint256 id = linked(); uint64 deadline = uint64(block.timestamp + 300);
        bytes memory sig = signature(id, 1, BOB, false, deadline);
        vm.prank(ALICE); links.replace(id, vm.addr(SECRET+1));
        vm.expectRevert(); links.claim(id, 1, payable(BOB), false, deadline, sig);
        vm.prank(ALICE); links.withdraw(id);
        assertEq(gifts.ownerOf(id), ALICE);
        vm.startPrank(ALICE); gifts.approve(address(links), id); links.deposit(id, vm.addr(SECRET)); vm.stopPrank();
        vm.expectRevert(); links.claim(id, 1, payable(BOB), false, deadline, sig);
    }
    function testGiftYearExpiryDoesNotStrandContents() public {
        uint256 id = linked(); vm.warp(block.timestamp + 365 days);
        uint64 deadline = uint64(block.timestamp + 300);
        bytes memory sig = signature(id, 1, BOB, false, deadline);
        vm.expectRevert(); links.claim(id, 1, payable(BOB), false, deadline, sig);
        vm.prank(ALICE); links.withdraw(id);
        vm.prank(ALICE); gifts.open(id, payable(ALICE));
        assertEq(cards.ownerOf(card), ALICE);
    }
    function testRandomAdmissionWithoutActiveWindowAndNoMatchReward() public {
        card = engine.child(cards, card, ALICE, 0, 1);
        vm.prank(ALICE); uint256 draw = random.request{value: 0.0001 ether}(card, 0.0001 ether);
        wrapper.fulfill(draw, 1);
        (,uint256 portalId,,,bool usable) = random.assignment(ALICE, card); assertTrue(usable);
        assertFalse(grading.matches(portalId, card));
        PortalGrading.Admission memory a = _admission(); a.roundId = 0; a.portalId = portalId;
        vm.warp(block.timestamp + 12 minutes);
        PortalGradingValidator.Receipt memory r = _receipt(a);
        vm.prank(ALICE); uint256 id = grading.admit(a, r);
        assertFalse(grading.portalMatch(id)); assertEq(grading.randomSelection(id), draw);
        (,,,,usable) = random.assignment(ALICE, card); assertFalse(usable);
    }
    function testRandomAssignmentCannotReviveAfterTransferBack() public {
        vm.prank(ALICE); uint256 draw = random.request{value: 0.0001 ether}(card, 0.0001 ether);
        wrapper.fulfill(draw, 1);
        vm.prank(ALICE); cards.transferFrom(ALICE, BOB, card);
        vm.prank(BOB); cards.transferFrom(BOB, ALICE, card);
        (,,,,bool usable) = random.assignment(ALICE, card); assertFalse(usable);
    }
    function testGiftOpenIntentInvalidatedByTransferBack() public {
        uint256 id = gift();
        uint64 deadline = uint64(block.timestamp + 300);
        uint256 key = 0x777;
        address holder = vm.addr(key);
        vm.prank(ALICE); gifts.transferFrom(ALICE, holder, id);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, gifts.openDigest(id, holder, BOB, gifts.openNonces(id), deadline));
        vm.prank(holder); gifts.transferFrom(holder, BOB, id);
        vm.prank(BOB); gifts.transferFrom(BOB, holder, id);
        vm.expectRevert(); gifts.openFor(id, payable(BOB), deadline, abi.encodePacked(r,s,v));
    }
    function testGiftShortUSDCDepositCannotMintGift() public {
        usdc.setShortRecipient(address(gifts));
        vm.expectRevert(); this.makeGift();
        assertEq(cards.ownerOf(card), ALICE);
        assertEq(gifts.totalETH(), 0);
    }
    function makeGift() external { gift(); }
    function testMatchingAdmissionRecordsRewardWithoutChangingBinding() public {
        PortalGrading.Admission memory a = _admission();
        PortalGradingValidator.Receipt memory r = _receipt(a);
        vm.prank(ALICE); uint256 id = grading.admit(a,r);
        assertTrue(grading.portalMatch(id)); assertEq(grading.randomSelection(id),0);
    }
}
