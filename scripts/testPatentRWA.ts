// scripts/dividend_demo_votes_local.ts
// 流程（ERC20Votes + VotesDividendDistributor）：
// 1) 三个账户自委托（delegate to self）→ 出块
// 2) 按 owner 当前余额的 60/40 动态分配给 user1/user2（若 owner=0 则跳过）→ 每次转账后出块
// 3) depositETH() 发起 1 ETH 分红（合约记录 refBlock = 当前块 - 1）
// 4) 打印 refBlock / pastVotes / pastTotalSupply 确认
// 5) user1 / user2 依次 claim → 完成

import { network } from "hardhat";
import { parseUnits } from "viem";
import fs from "node:fs";

// 读取 Ignition 地址（优先 addresses.json，没有则回退 deployed_addresses.json）
function getAddress(label: string) {
    const candidates = [
        "./ignition/deployments/chain-31337/addresses.json",
        "./ignition/deployments/chain-31337/deployed_addresses.json",
    ];
    for (const p of candidates) {
        if (fs.existsSync(p)) {
            const j = JSON.parse(fs.readFileSync(p, "utf8"));
            if (label in j) return j[label];
        }
    }
    throw new Error(`Address for ${label} not found in ${candidates.join(" or ")}`);
}

const TOKEN_LABEL = "PatentRWAModule#PatentRWA";
const DIST_LABEL = "DividendVotesModule#VotesDividendDistributor";

async function main() {
    const { viem } = await network.connect({ network: "localhost", chainType: "l1" });

    const tokenAddr = getAddress(TOKEN_LABEL);
    const distAddr = getAddress(DIST_LABEL);

    const token = await viem.getContractAt("PatentRWA", tokenAddr);
    const distributor = await viem.getContractAt("VotesDividendDistributor", distAddr);

    const publicClient = await viem.getPublicClient();
    const wallets = await viem.getWalletClients();
    const [owner, user1, user2] = wallets;

    console.log("Token  :", tokenAddr);
    console.log("Dist   :", distAddr);
    console.log("Owner  :", owner.account.address);
    console.log("User1  :", user1.account.address);
    console.log("User2  :", user2.account.address);

    // Helper: 强制出一块（用 0 wei 自转账）
    const mineOneBlock = async () => {
        const [sender] = await viem.getWalletClients();
        await sender.sendTransaction({ to: sender.account.address, value: 0n });
    };

    // 0) 自委托（Votes 路线必须有委托，pastVotes 才有值）
    console.log("Self-delegate for owner/user1/user2 ...");
    await token.write.delegate([owner.account.address], { account: owner.account });
    await token.write.delegate([user1.account.address], { account: user1.account });
    await token.write.delegate([user2.account.address], { account: user2.account });
    await mineOneBlock(); // 确保委托写入形成独立区块

    // 1) 动态按 owner 当前余额做 60/40 分配（若 owner=0 则跳过）
    const ownerBal = await token.read.balanceOf([owner.account.address]);
    console.log("Owner PRWA balance:", ownerBal.toString());

    if (ownerBal > 0n) {
        const amt1 = (ownerBal * 60n) / 100n;
        const amt2 = ownerBal - amt1;

        console.log("Transfer to User1:", amt1.toString());
        await token.write.transfer([user1.account.address, amt1], { account: owner.account });
        await mineOneBlock();

        console.log("Transfer to User2:", amt2.toString());
        await token.write.transfer([user2.account.address, amt2], { account: owner.account });
        await mineOneBlock();
    } else {
        console.log("Owner=0，本次不转账，沿用现有余额");
        await mineOneBlock();
    }

    const bal1 = await token.read.balanceOf([user1.account.address]);
    const bal2 = await token.read.balanceOf([user2.account.address]);
    console.log("User1 PRWA:", bal1.toString());
    console.log("User2 PRWA:", bal2.toString());

    // 2) 发起 1 ETH 分红（记录 refBlock = 当前块 - 1）
    console.log("Deposit 1 ETH as dividend...");
    const txHash = await distributor.write.depositETH({
        account: owner.account,
        value: parseUnits("1", 18), // 1 ETH
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    console.log("Deposit tx:", receipt.transactionHash);

    // 读取分红记录，拿到 refBlock（VotesDistributor 的 struct: {asset, amount, refBlock, claimed, active}）
    const nextId = await distributor.read.nextId();
    const distId = nextId - 1n; // 第一次为 0；若不确定，可先读 nextId() 再减 1
    const d = await distributor.read.dists([distId]);
    const refBlock = d[2] as bigint;
    console.log("refBlock =", refBlock.toString());

    // 3) 打印 pastVotes / pastTotalSupply 验证
    const p1 = await token.read.getPastVotes([user1.account.address, refBlock]);
    const p2 = await token.read.getPastVotes([user2.account.address, refBlock]);
    const pts = await token.read.getPastTotalSupply([refBlock]);
    console.log("pastVotes(user1) =", p1.toString());
    console.log("pastVotes(user2) =", p2.toString());
    console.log("pastTotalSupply  =", pts.toString());

    // 如果 pastVotes 都是 0，请确认：委托是否已做、是否在委托后和 depositETH 之间“出块”，以及是否使用了正确的合约地址

    // 4) 用户领取
    console.log("User1 claim...");
    await distributor.write.claim([distId], { account: user1.account });

    console.log("User2 claim...");
    await distributor.write.claim([distId], { account: user2.account });

    console.log("✅ Dividend flow (Votes) finished");
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
