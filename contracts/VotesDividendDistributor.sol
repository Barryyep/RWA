// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IPastVotesToken {
    function getPastVotes(
        address account,
        uint256 blockNumber
    ) external view returns (uint256);
    function getPastTotalSupply(
        uint256 blockNumber
    ) external view returns (uint256);
}

contract VotesDividendDistributor is ReentrancyGuard {
    struct Distribution {
        address asset; // 0=ETH, else ERC20
        uint256 amount;
        uint256 refBlock; // 参考的区块高度
        uint256 claimed;
        bool active;
    }

    IPastVotesToken public immutable rwa;
    address public owner;
    uint256 public nextId;

    mapping(uint256 => mapping(address => uint256)) public claimedOf;
    mapping(uint256 => Distribution) public dists;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    event Created(
        uint256 indexed id,
        address asset,
        uint256 amount,
        uint256 refBlock
    );
    event Claimed(uint256 indexed id, address indexed account, uint256 amount);
    event Closed(uint256 indexed id);
    event Swept(uint256 indexed id, address to, uint256 amount);

    constructor(address _rwa) {
        owner = msg.sender;
        rwa = IPastVotesToken(_rwa);
    }

    function depositETH()
        external
        payable
        onlyOwner
        nonReentrant
        returns (uint256 id)
    {
        require(msg.value > 0, "no ETH");
        id = _create(address(0), msg.value);
    }

    function depositERC20(
        address token,
        uint256 amount
    ) external onlyOwner nonReentrant returns (uint256 id) {
        require(token != address(0), "token=0");
        require(amount > 0, "no amount");
        require(
            IERC20(token).transferFrom(msg.sender, address(this), amount),
            "transferFrom fail"
        );
        id = _create(token, amount);
    }

    function _create(
        address asset,
        uint256 amount
    ) internal returns (uint256 id) {
        uint256 refBlock = block.number - 1; // 用上一个区块，避免同区块状态不确定
        id = nextId++;
        dists[id] = Distribution({
            asset: asset,
            amount: amount,
            refBlock: refBlock,
            claimed: 0,
            active: true
        });
        emit Created(id, asset, amount, refBlock);
    }

    function claim(uint256 id) external nonReentrant {
        Distribution storage d = dists[id];
        require(d.active, "inactive");

        uint256 ts = rwa.getPastTotalSupply(d.refBlock);
        require(ts > 0, "zero supply");
        uint256 votes = rwa.getPastVotes(msg.sender, d.refBlock);
        require(votes > 0, "no votes");

        uint256 entitled = (d.amount * votes) / ts;
        uint256 already = claimedOf[id][msg.sender];
        require(entitled > already, "nothing");

        uint256 payout = entitled - already;
        claimedOf[id][msg.sender] = entitled;
        d.claimed += payout;

        if (d.asset == address(0)) {
            (bool ok, ) = msg.sender.call{value: payout}("");
            require(ok, "eth send fail");
        } else {
            require(
                IERC20(d.asset).transfer(msg.sender, payout),
                "erc20 send fail"
            );
        }
        emit Claimed(id, msg.sender, payout);
    }

    function close(uint256 id) external onlyOwner {
        dists[id].active = false;
        emit Closed(id);
    }

    function sweep(uint256 id, address to) external onlyOwner nonReentrant {
        require(!dists[id].active, "active");
        uint256 remaining = dists[id].amount - dists[id].claimed;
        if (remaining > 0) {
            if (dists[id].asset == address(0)) {
                (bool ok, ) = to.call{value: remaining}("");
                require(ok, "eth sweep fail");
            } else {
                require(
                    IERC20(dists[id].asset).transfer(to, remaining),
                    "erc20 sweep fail"
                );
            }
            dists[id].claimed = dists[id].amount;
        }
    }
}
