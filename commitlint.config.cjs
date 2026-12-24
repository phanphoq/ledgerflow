module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      [
        'repo',
        'infra',
        'db',
        'shared',
        'auth',
        'workspaces',
        'accounts',
        'ledger',
        'reconciliation',
        'budgets',
        'analytics',
        'exports',
        'audit',
        'web',
        'ci',
        'docs',
      ],
    ],
  },
};
