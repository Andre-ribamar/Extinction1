import tsParser from '@typescript-eslint/parser';

const correctness = {
    'no-cond-assign': 'error',
    'no-debugger': 'error',
    'no-dupe-keys': 'error',
    'no-duplicate-case': 'error',
    'no-fallthrough': 'error',
    'no-sparse-arrays': 'error',
    'no-unreachable': 'error',
    'no-unsafe-finally': 'error',
    'valid-typeof': 'error',
};

export default [
    { ignores: ['dist/**', 'demo-data/**', 'data/**', 'server/api-bundle.mjs', '.vercel/**', '.npm*/**'] },
    { files: ['**/*.{js,mjs}'], rules: correctness },
    {
        files: ['**/*.{ts,tsx}'],
        languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
        rules: correctness,
    },
];
