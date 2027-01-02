import { resolve } from "path";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";

const alias = {
  "@styles": resolve("src/renderer/assets/styles"),
  "@common": resolve("src/common"),
  "@abstractions": resolve("src/common/abstractions"),
  "@messaging": resolve("src/common/messaging"),
  "@state": resolve("src/common/state"),
  "@utils": resolve("src/common/utils"),
  "@renderer": resolve("src/renderer"),
  "@emu": resolve("src/emu"),
  "@appIde": resolve("src/renderer/appIde"),
  "@main": resolve("src/main"),
  "@controls": resolve("src/renderer/controls"),
  "@mvc": resolve("src/renderer/mvc")
};

export default defineConfig({
  main: {
    resolve: { alias },
    plugins: [externalizeDepsPlugin()],
    build: {
      minify: 'esbuild',
      sourcemap: false,
      reportCompressedSize: false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, "../src/main/index.ts"),
          compilerWorker: resolve(__dirname, "../src/main/compiler-integration/compilerWorker.ts"), // Updated to match actual filename
          // --- The unit-test runner (`dev/plans/Z80_UNIT_TESTS_PLAN.md` D6)
          unitTestWorker: resolve(__dirname, "../src/main/unit-tests/unitTestWorker.ts"),
          // --- The `klive` command line, run by Klive's binary in Node mode
          // --- (`dev/plans/COMMAND_LINE_AUTOMATION_PLAN.md` D1, D12)
          distroWorker: resolve(__dirname, "../src/main/next-distro/distroWorker.ts"),
          cli: resolve(__dirname, "../src/cli/index.ts")
        },
        // Created separate entry-specific externals
        external: (id, parentId) => {
          // Only externalize execa for the compiler worker
          if (id === 'execa') {
            return parentId ? parentId.includes('compilerWorker') : false;
          }
          
          // Default electron-vite externalization behavior
          const electron = ['electron', 'electron/main', 'electron/common', 'electron/renderer'];
          if (electron.includes(id)) return true;
          
          // Add any other default externals here
          const patterns = [
            /^node:.*/,  // Node.js built-ins
          ];
          return patterns.some(pattern => pattern.test(id));
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      minify: 'esbuild',
      sourcemap: false,
      reportCompressedSize: false
    }
  },
  renderer: {
    build: {
      target: 'esnext',
      minify: 'esbuild',
      cssMinify: true,
      sourcemap: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        input: resolve("src/renderer/index.html")
      }
    },
    resolve: { alias },
    plugins: [react()]
  }
});
