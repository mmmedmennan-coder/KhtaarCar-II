const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..');

/**
 * Monorepo-aware Metro config: `shared/` lives outside `mobile/`, and
 * dependencies are hoisted to the workspace root by npm workspaces, so Metro
 * has to be told about both locations explicitly.
 */
module.exports = mergeConfig(getDefaultConfig(projectRoot), {
  watchFolders: [path.resolve(workspaceRoot, 'shared'), path.resolve(workspaceRoot, 'node_modules')],
  resolver: {
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
      path.resolve(workspaceRoot, 'node_modules'),
    ],
  },
});
