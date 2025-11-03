// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {ERC20Votes} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Votes.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Nonces} from "@openzeppelin/contracts/utils/Nonces.sol";

/**
 * @title PatentRWA (OZ v5)
 * @notice ERC20 + Permit + Votes（区块高度历史查询）+ CID 元数据
 */
contract PatentRWA is ERC20, ERC20Permit, ERC20Votes, Ownable {
    /// @dev 专利链下凭证（如 IPFS CID）
    string public patentCID;

    event PatentCidUpdated(string oldCid, string newCid);

    /**
     * @param _cid 初始 CID（如 ipfs://...）
     * @param initialSupply 初始铸造量（18 位小数）
     */
    constructor(
        string memory _cid,
        uint256 initialSupply
    )
        ERC20("PatentRWA", "PRWA")
        ERC20Permit("PatentRWA")
        Ownable(msg.sender) // v5 需在构造器里设置 owner
    {
        patentCID = _cid;
        _mint(msg.sender, initialSupply);
    }

    /// 仅 Owner 可更新 CID
    function setPatentCID(string calldata newCid) external onlyOwner {
        emit PatentCidUpdated(patentCID, newCid);
        patentCID = newCid;
    }

    /// 方便把 Votes 当“历史余额”（前提：用户已 self-delegate）
    function pastBalanceLike(
        address account,
        uint256 blockNumber
    ) external view returns (uint256) {
        return getPastVotes(account, blockNumber);
    }

    function pastTotalSupplyLike(
        uint256 blockNumber
    ) external view returns (uint256) {
        return getPastTotalSupply(blockNumber);
    }

    // ---- v5 多继承统一：只需要覆写 _update（不要覆写 _mint/_burn）----
    function _update(
        address from,
        address to,
        uint256 value
    ) internal override(ERC20, ERC20Votes) {
        super._update(from, to, value);
    }

    // ---- 解决 ERC20Permit 与 Votes(Nonces) 的 nonces 冲突 ----
    function nonces(
        address owner
    ) public view override(ERC20Permit, Nonces) returns (uint256) {
        return super.nonces(owner);
    }
}
