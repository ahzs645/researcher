import { readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { pathsToModuleNameMapper } from 'ts-jest';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const tsConfigPath = resolve(__dirname, './tsconfig.json');
const tsConfig = JSON.parse(readFileSync(tsConfigPath, 'utf8'));

// oxlint-disable-next-line no-undef
process.env.TZ = 'GMT';
// oxlint-disable-next-line no-undef
process.env.LC_ALL = 'en_US.UTF-8';
// What the block editor needs to read and write Markdown ships as ES modules
// only. With these transformed a test can use the real editor.
const markdownEditorPackages = [
  '@blocknote/core/node_modules',
  '@handlewithcare/[^/]+',
  '(?:hast|mdast|micromark|rehype|remark|unist|vfile)(?:-[^/]+)?',
  'bail|ccount|comma-separated-tokens|decode-named-character-reference|devlop',
  'escape-string-regexp|hastscript|html-void-elements|longest-streak',
  'markdown-table|property-information|prosemirror-highlight',
  'space-separated-tokens|stringify-entities|character-entities[^/]*',
  'trim-lines|trim-trailing-lines|trough|unified|uuid|web-namespaces|zwitch',
].join('|');

const jestConfig = {
  // For more information please have a look to official docs https://jestjs.io/docs/configuration/#prettierpath-string
  // Prettier v3 will should be supported in jest v30 https://github.com/jestjs/jest/releases/tag/v30.0.0-alpha.1
  prettierPath: null,
  displayName: 'twenty-front',
  preset: '../../jest.preset.js',
  setupFilesAfterEnv: ['./setupTests.ts'],
  testEnvironment: 'jsdom',
  testEnvironmentOptions: {},

  transformIgnorePatterns: [
    `/node_modules/(?!(twenty-ui|apollo-upload-client|extract-files|is-plain-obj|@ahzs645/graph-kit|document-kit|${markdownEditorPackages})/.*)`,
    `../../node_modules/(?!(twenty-ui|apollo-upload-client|extract-files|is-plain-obj|@ahzs645/graph-kit|document-kit|${markdownEditorPackages})/.*)`,
    '../../twenty-ui/',
  ],
  transform: {
    '^.+\\.(ts|js|tsx|jsx|mjs)$': [
      '@swc/jest',
      {
        jsc: {
          parser: {
            syntax: 'typescript',
            tsx: true,
          },
          transform: {
            react: {
              runtime: 'automatic',
            },
          },
          experimental: {
            plugins: [['@lingui/swc-plugin', {}]],
          },
        },
      },
    ],
    '^.+\\.(csl|xml)$': '<rootDir>/rawTextTransform.cjs',
  },
  moduleNameMapper: {
    '^(.+\\.(?:csl|xml))\\?raw$': '$1',
    // GraphKit is published as ES modules only, which Jest does not resolve
    // through the package's `import` export.
    '^@ahzs645/graph-kit/(.*)$':
      '<rootDir>/../../node_modules/@ahzs645/graph-kit/dist/$1.js',
    '^document-kit/(.*)$': '<rootDir>/../../node_modules/document-kit/$1.js',
    '\\.(jpg|jpeg|png|gif|webp|svg|svg\\?react)$':
      '<rootDir>/__mocks__/imageMockFront.js',
    '\\.ttf\\?url$': '<rootDir>/__mocks__/imageMockFront.js',
    '\\.css$': '<rootDir>/__mocks__/styleMock.js',
    ...pathsToModuleNameMapper(tsConfig.compilerOptions.paths, {
      prefix: '<rootDir>/',
    }),
  },
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'csl', 'xml'],
  extensionsToTreatAsEsm: ['.ts', '.tsx'],
  coverageThreshold: {
    global: {
      statements: 47.3,
      lines: 45.9,
      functions: 39.5,
    },
  },
  collectCoverageFrom: ['<rootDir>/src/**/*.ts'],
  coveragePathIgnorePatterns: [
    'states/.+State.ts$',
    'states/selectors/*',
    'contexts/.+Context.ts',
    'testing/*',
    'tests/*',
    'config/*',
    'graphql/queries/*',
    'graphql/mutations/*',
    'graphql/subscriptions/*',
    'graphql/fragments/*',
    'types/*',
    'constants/*',
    'generated-metadata/*',
    'generated/*',
    '__stories__/*',
    'display/icon/index.ts',
  ],
  coverageDirectory: './coverage',
  maxWorkers: 3,
  workerIdleMemoryLimit: '512MB',
  errorOnDeprecated: true,
};

export default jestConfig;
