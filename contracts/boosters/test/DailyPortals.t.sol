// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;
import {PortalsTest} from "./Portals.t.sol";
import {PortalRegistry} from "../src/PortalRegistry.sol";

contract DailyPortalsTest is PortalsTest {
    function _enableDaily() internal {
        vm.warp((block.timestamp / 1 days + 1) * 1 days + 123);
        registry.initializeDailySchedule();
    }

    function _daily(uint256 day, uint256 seed) internal returns (uint256 id) {
        id = registry.prepareDailyPortal{value: 0.0001 ether}(day, 0.0001 ether);
        wrapper.fulfill(id, seed);
    }

    function testDailyUpgradePreservesAcceptedGradingAndOwnerFees() public {
        uint256 job = _admit();
        uint256 fundedPortal = grading.getRequest(job).portalId;
        bytes32 binding = grading.requestBinding(job);
        _enableDaily();
        assertEq(grading.pendingRequest(card), job);
        assertEq(grading.requestBinding(job), binding);
        assertEq(grading.portalBalances(fundedPortal), 245_000);
        grading.complete(job, _result(job, false));
        assertEq(grading.historyCount(card), 1);
        _claim(fundedPortal, ALICE);
        assertEq(grading.totalPortalLiability(), 0);
    }

    function testDailyUtcBoundaryAndNoEarlyAdmission() public {
        _enableDaily();
        uint256 today = block.timestamp / 1 days;
        _daily(today, 0);
        (PortalRegistry.Round memory current, bool accepting) = registry.activePortal();
        assertTrue(accepting);
        assertEq(current.startsAt, today * 1 days);
        assertEq(current.endsAt, (today + 1) * 1 days);
        _daily(today + 1, 1);
        PortalRegistry.Round memory tomorrow = registry.upcomingRounds()[0];
        (, accepting) = registry.admissionRound(tomorrow.id);
        assertFalse(accepting);
        assertNotEq(current.portalId, tomorrow.portalId);
        vm.warp(tomorrow.startsAt);
        (current, accepting) = registry.activePortal();
        assertTrue(accepting);
        assertEq(current.id, tomorrow.id);
        (, accepting) = registry.admissionRound(current.id - 1);
        assertFalse(accepting);
        assertEq(registry.upcomingRounds().length, 0);
    }

    function testDailyDuplicateAndFarFutureRejected() public {
        _enableDaily();
        uint256 today = block.timestamp / 1 days;
        _daily(today, 0);
        vm.expectRevert("day already requested");
        registry.prepareDailyPortal{value: 0.0001 ether}(today, 0.0001 ether);
        vm.expectRevert("invalid day");
        registry.prepareDailyPortal{value: 0.0001 ether}(today + 2, 0.0001 ether);
        vm.expectRevert("invalid day");
        registry.prepareDailyPortal{value: 0.0001 ether}(today - 1, 0.0001 ether);
        _daily(today + 1, 1);
        assertEq(registry.refillCount(), 0);
        vm.expectRevert("day already requested");
        registry.requestRotation{value: 0.0001 ether}(0.0001 ether);
    }

    function testDailyDelayedCallbackDoesNotExtendOrRerollDay() public {
        _enableDaily();
        uint256 today = block.timestamp / 1 days;
        uint256 id = registry.prepareDailyPortal{value: 0.0001 ether}(today, 0.0001 ether);
        uint64 roundId = registry.dailyRoundIds(today);
        vm.warp((today + 1) * 1 days + 100);
        wrapper.fulfill(id, 12);
        (PortalRegistry.Round memory selected, bool accepting) = registry.admissionRound(roundId);
        assertFalse(accepting);
        assertEq(selected.endsAt, (today + 1) * 1 days);
        assertEq(registry.pendingRotation(), 0);
        _daily(today + 1, 0);
        (, accepting) = registry.activePortal();
        assertTrue(accepting);
    }

    function testDailyUnfulfilledAndBurnedPortalStayClosed() public {
        _enableDaily();
        uint256 today = block.timestamp / 1 days;
        uint256 id = registry.prepareDailyPortal{value: 0.0001 ether}(today, 0.0001 ether);
        (, bool accepting) = registry.activePortal();
        assertFalse(accepting);
        vm.expectRevert("rotation pending");
        registry.prepareDailyPortal{value: 0.0001 ether}(today + 1, 0.0001 ether);
        wrapper.fulfill(id, 0);
        (PortalRegistry.Round memory current,) = registry.activePortal();
        _claim(current.portalId, ALICE);
        (, accepting) = registry.activePortal();
        assertFalse(accepting);
        vm.expectRevert("day already requested");
        registry.prepareDailyPortal{value: 0.0001 ether}(today, 0.0001 ether);
    }

    function testDailyUpgradeRequiresDrainedQueueAndAdmin() public {
        vm.expectRevert("legacy windows remain");
        registry.initializeDailySchedule();
        vm.prank(ALICE);
        vm.expectRevert();
        registry.initializeDailySchedule();
        _enableDaily();
        assertTrue(registry.dailyScheduleEnabled());
        vm.expectRevert();
        registry.initializeDailySchedule();
    }

    function testDailyUpgradeRejectsPendingLegacyDraw() public {
        registry.requestRotation{value: 0.0001 ether}(0.0001 ether);
        vm.warp(block.timestamp + 1 days);
        vm.expectRevert("rotation pending");
        registry.initializeDailySchedule();
    }

    function testDailyRequestRotationPreparesOnlyTodayThenTomorrow() public {
        _enableDaily();
        uint256 id = registry.requestRotation{value: 0.0001 ether}(0.0001 ether);
        wrapper.fulfill(id, 0);
        assertEq(registry.refillCount(), 1);
        id = registry.requestRotation{value: 0.0001 ether}(0.0001 ether);
        wrapper.fulfill(id, 1);
        assertEq(registry.upcomingRounds().length, 1);
        assertEq(registry.refillCount(), 0);
    }
}
