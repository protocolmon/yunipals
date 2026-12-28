// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IExactOutputV3} from "./BoosterEthPayment.sol";
import {PortalGrading} from "./PortalGrading.sol";
import {PortalGradingValidator} from "./PortalGradingValidator.sol";

interface IPortalWETH is IERC20 {
    function deposit() external payable;
}

/// @notice Buy the full USDC fee and submit the caller's spell atomically.
/// @dev Only grant PAYMENT_ADAPTER_ROLE to verified, immutable adapters.
contract PortalEthPayment is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant VERSION = 1;
    PortalGrading public immutable grading;
    IERC20 public immutable usdc;
    address public immutable weth;
    address public immutable router;

    event SpellPaidWithEth(
        uint256 indexed requestId, address indexed submitter, uint256 usdcAmount, uint256 ethSpent
    );
    event RefundedAsWETH(address indexed account, uint256 amount);

    constructor(PortalGrading grading_, address weth_, address router_) {
        require(weth_.code.length != 0 && router_.code.length != 0, "invalid swap contracts");
        grading = grading_;
        usdc = grading_.usdc();
        require(address(usdc).code.length != 0 && address(usdc) != weth_, "invalid payment token");
        weth = weth_;
        router = router_;
    }

    receive() external payable {
        require(msg.sender == router, "router refunds only");
    }

    function castSpell(
        PortalGrading.Admission calldata admission,
        PortalGradingValidator.Receipt calldata receipt,
        address expectedCompetition,
        bytes32 expectedRules,
        uint24 poolFee,
        uint256 deadline
    ) external payable nonReentrant returns (uint256 id) {
        require(block.timestamp <= deadline && msg.value > 0, "expired or empty payment");
        require(poolFee == 100 || poolFee == 500, "unsupported pool");
        require(address(grading.competition()) == expectedCompetition, "competition changed");
        if (expectedCompetition != address(0)) {
            require(grading.competition().admissionHash() == expectedRules, "challenge changed");
        }
        uint256 amount = admission.maximumFee;
        require(amount > 0, "zero fee");
        uint256 ethBefore = address(this).balance - msg.value;
        uint256 tokensBefore = usdc.balanceOf(address(this));
        uint256 spent = IExactOutputV3(router).exactOutputSingle{value: msg.value}(
            IExactOutputV3.ExactOutputSingleParams(
                weth, address(usdc), poolFee, address(this), amount, msg.value, 0
            )
        );
        IExactOutputV3(router).refundETH();
        require(spent <= msg.value && usdc.balanceOf(address(this)) == tokensBefore + amount, "bad swap");
        usdc.forceApprove(address(grading), amount);
        id = grading.admitFor(admission, msg.sender, receipt);
        usdc.forceApprove(address(grading), 0);
        require(usdc.balanceOf(address(this)) == tokensBefore, "fee mismatch");

        uint256 refund = address(this).balance - ethBefore;
        require(refund >= msg.value - spent, "missing refund");
        if (refund != 0) {
            (bool ok,) = payable(msg.sender).call{value: refund, gas: 30_000}("");
            if (!ok) {
                IPortalWETH(weth).deposit{value: refund}();
                IERC20(weth).safeTransfer(msg.sender, refund);
                emit RefundedAsWETH(msg.sender, refund);
            }
        }
        emit SpellPaidWithEth(id, msg.sender, amount, spent);
    }
}
