import { startLocalDb } from "./local-db";

void startLocalDb(Number(process.argv[2])).then(({ url }) => console.log(`Local database: ${url}`));
