import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
	// Build output, the preview harness and the node build scripts are not plugin code.
	// `preview/` is a browser harness for eyeballing the renderer, not plugin code
	// (it imports a generated demo-data.json, so it is not part of the tsconfig).
	globalIgnores(['node_modules', 'main.js', 'preview', 'esbuild.config.mjs']),
	...obsidianmd.configs.recommended,
	{
		languageOptions: {
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.*'],
				},
			},
		},
	},
	{
		// The tests drive a hand-written fake DOM and pass `node:test` promises
		// around, so the type-aware rules that make sense for plugin code only
		// get in the way there.
		files: ['test/**/*.ts'],
		rules: {
			'@typescript-eslint/no-floating-promises': 'off',
			'@typescript-eslint/no-unnecessary-type-assertion': 'off',
			'@typescript-eslint/no-base-to-string': 'off',
			'@typescript-eslint/no-this-alias': 'off',
		},
	},
]);
