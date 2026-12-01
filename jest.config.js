// Jest's CommonJS runtime cannot require() ESM-only packages on Node 22 (Node itself can, since
// 22.12). @nestjs/platform-fastify -> @fastify/middie depends on the ESM-only path-to-regexp@9,
// so that package alone is transpiled to CommonJS for tests.
const ESM_ONLY_PACKAGES = ['path-to-regexp'];
const esmPackages = ESM_ONLY_PACKAGES.join('|');

/** @type {import('jest').Config} */
const shared = {
  testEnvironment: 'node',
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.json' }],
    [`/node_modules/(${esmPackages})/.+\\.js$`]: [
      'ts-jest',
      { tsconfig: { allowJs: true, module: 'commonjs', isolatedModules: true, target: 'ES2023' } },
    ],
  },
  transformIgnorePatterns: [`^(?!.*/node_modules/(${esmPackages})/).*/node_modules/`],
  moduleFileExtensions: ['ts', 'js', 'json'],
  moduleNameMapper: {
    '^@ledger-agent/([^/]+)/testing$': '<rootDir>/libs/$1/src/testing',
    '^@ledger-agent/([^/]+)$': '<rootDir>/libs/$1/src',
  },
};

/** @type {import('jest').Config} */
module.exports = {
  projects: [
    {
      ...shared,
      displayName: 'unit',
      testMatch: ['<rootDir>/{apps,libs}/*/src/**/*.spec.ts'],
      testPathIgnorePatterns: ['/node_modules/', '\\.int\\.spec\\.ts$'],
    },
    {
      ...shared,
      displayName: 'integration',
      testMatch: ['<rootDir>/{apps,libs}/*/src/**/*.int.spec.ts'],
    },
  ],
};
