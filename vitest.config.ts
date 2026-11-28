// evals/ holds one-off tests run by hand (pnpm eval:to-code): never part of pnpm test.
// .claude/ may hold agents' git worktrees (full copies of the repo): their tests are not ours.
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({ test: { exclude: [...configDefaults.exclude, "evals/**", ".claude/**"] } });
