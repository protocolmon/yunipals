// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script, console2} from "forge-std/Script.sol";
import {YunipalsComicArena} from "../src/YunipalsComicArena.sol";

/// @notice Fresh deployment only. Entries remain paused until indexer and workers are ready.
contract DeployComicArena is Script {
    function run() external returns (YunipalsComicArena arena) {
        require(block.chainid == 8453, "Base required");
        address deployer = vm.envAddress("ARENA_DEPLOYER");
        YunipalsComicArena.Config memory config = YunipalsComicArena.Config({
            admin: vm.envAddress("ARENA_ADMIN"),
            lobbyOperator: vm.envAddress("ARENA_LOBBY_OPERATOR"),
            admissionSigner: vm.envAddress("ARENA_ADMISSION_SIGNER"),
            referee: vm.envAddress("ARENA_REFEREE"),
            treasury: vm.envAddress("ARENA_TREASURY"),
            islands: vm.envAddress("ARENA_ISLANDS"),
            vrfWrapper: vm.envAddress("ARENA_VRF_WRAPPER"),
            paymentToken: vm.envAddress("ARENA_PAYMENT_TOKEN"),
            rulesHash: vm.envBytes32("ARENA_RULES_SHA256"),
            joinWindow: 7 days,
            strategyWindow: 1 days,
            resolutionWindow: 1 days
        });
        require(config.paymentToken == 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913, "Base USDC required");
        require(config.islands.code.length > 0 && config.vrfWrapper.code.length > 0, "Missing dependencies");
        vm.startBroadcast(deployer);
        arena = new YunipalsComicArena(config);
        vm.stopBroadcast();
        require(arena.entriesPaused(), "Must start paused");
        console2.log("Comic arena", address(arena));
        console2.log("Comic collection", address(arena.comics()));
    }
}
