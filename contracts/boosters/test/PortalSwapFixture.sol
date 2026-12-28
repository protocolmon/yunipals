// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IExactOutputV3} from "../src/BoosterEthPayment.sol";

interface IMintTestUSDC {
    function mint(address recipient, uint256 amount) external;
}

/// @dev Local-only stand-in for the Base router, quoter and gas oracle.
contract PortalSwapFixture is IExactOutputV3 {
    struct Quote {
        address tokenIn;
        address tokenOut;
        uint256 amount;
        uint24 fee;
        uint160 sqrtPriceLimitX96;
    }
    uint256 private refund;
    bool public shortSwap;
    bool public skipRefund;

    function setFailure(bool short_, bool skip_) external {
        shortSwap = short_;
        skipRefund = skip_;
    }

    function quoteExactOutputSingle(Quote calldata q)
        external
        pure
        returns (uint256, uint160, uint32, uint256)
    {
        return (q.fee == 500 ? 0.0004 ether : 0.0005 ether, 0, 0, 100000);
    }

    function getL1Fee(bytes memory) external pure returns (uint256) {
        return 100000;
    }

    function exactOutputSingle(ExactOutputSingleParams calldata p) external payable returns (uint256 spent) {
        spent = p.fee == 500 ? 0.0004 ether : 0.0005 ether;
        require(msg.value == p.amountInMaximum && spent <= msg.value, "over budget");
        require(p.recipient == msg.sender && p.sqrtPriceLimitX96 == 0);
        IMintTestUSDC(p.tokenOut).mint(p.recipient, shortSwap ? p.amountOut - 1 : p.amountOut);
        refund = msg.value - spent;
    }

    function refundETH() external payable {
        if (skipRefund) return;
        uint256 amount = refund;
        refund = 0;
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        require(ok);
    }
}

contract PortalTestWETH is ERC20("Wrapped Ether", "WETH") {
    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }
}
