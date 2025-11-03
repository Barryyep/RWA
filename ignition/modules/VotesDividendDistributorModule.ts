import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import PatentRWAModule from "./PatentRWA.js";

export default buildModule("DividendVotesModule", (m) => {
    const { token } = m.useModule(PatentRWAModule);

    // 部署分红合约
    const distributor = m.contract("VotesDividendDistributor", [token]);

    return { token, distributor };
});
