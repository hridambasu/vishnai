import { createRequire } from 'node:module';

import hardhatToolboxMochaEthers from '@nomicfoundation/hardhat-toolbox-mocha-ethers';
import { defineConfig } from 'hardhat/config';

const require = createRequire(import.meta.url);

/**
 * The compiler is pinned through the `solc` npm package, so builds are
 * reproducible and need no compiler download. Set SOLC_PATH to use a native
 * solc binary of the same version instead (faster).
 */
const SOLC_VERSION = '0.8.28';
const solcPath = process.env.SOLC_PATH || require.resolve('solc/soljson.js');

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers],
  solidity: {
    version: SOLC_VERSION,
    path: solcPath,
    settings: {
      evmVersion: 'cancun',
      optimizer: { enabled: true, runs: 200 }
    }
  },
  paths: {
    sources: './src',
    tests: { mocha: './test' }
  },
  networks: {
    localhost: {
      type: 'http',
      url: 'http://127.0.0.1:8545'
    }
  }
});
