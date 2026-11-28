// evals/ holds one-off tests run by hand (pnpm eval:to-code): never part of pnpm test.
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({ test: { exclude: [...configDefaults.exclude, "evals/**"] } });
