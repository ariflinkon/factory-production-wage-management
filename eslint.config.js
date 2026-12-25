import tseslint from "typescript-eslint";
export default tseslint.config(
  { ignores: ["apps/demo/dist/**", "apps/demo/site/**", "**/.next-demo/**", "**/node_modules/**", "**/dist/**", "**/out/**", "**/.next/**", "**/.next-*/**", "apps/mobile/www/**", "**/generated/**", "apps/mobile/android/**", "apps/mobile/ios/**", "**/next-env.d.ts"] },
  ...tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-explicit-any": "off", "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }], "@typescript-eslint/no-unused-expressions": "off" } },
);
