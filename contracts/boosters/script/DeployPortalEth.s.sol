// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Script} from "forge-std/Script.sol";
import {PortalGrading} from "../src/PortalGrading.sol";
import {PortalEthPayment} from "../src/PortalEthPayment.sol";

/// @notice Deploy only. The proxy upgrade and adapter grant are separate admin operations.
contract DeployPortalEth is Script {
    function deployImplementation() external returns (PortalGrading implementation) {
        vm.startBroadcast();
        implementation = new PortalGrading();
        vm.stopBroadcast();
    }

    function deployAdapter() external returns (PortalEthPayment adapter) {
        require(block.chainid == 8453, "Base only");
        PortalGrading grading = PortalGrading(vm.envAddress("PORTALS_GRADING_ADDRESS"));
        require(address(grading.usdc()) == vm.envAddress("PORTALS_USDC_ADDRESS"), "unexpected USDC");
        require(grading.PAYMENT_ADAPTER_ROLE() == keccak256("PAYMENT_ADAPTER_ROLE"), "upgrade required");
        vm.startBroadcast();
        adapter = new PortalEthPayment(
            grading, 0x4200000000000000000000000000000000000006, 0x2626664c2603336E57B271c5C0b26F421741e481
        );
        vm.stopBroadcast();
    }
}
