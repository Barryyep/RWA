import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("PatentRWAModule", (m) => {
    // 部署参数（可换成 m.getParameter 让命令行/配置注入）
    const cid = m.getParameter("cid", "ipfs://your-patent-cid");
    const initialShares = m.getParameter("initialShares", 1_000_000n * 10n ** 18n);

    const token = m.contract("PatentRWA", [cid, initialShares]);

    // （可选）部署后立刻执行一次变更，演示 post-deploy 调用
    // m.call(token, "updateCID", ["ipfs://new-cid"]);

    return { token };
});
