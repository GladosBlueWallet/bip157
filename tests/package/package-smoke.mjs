import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { accessSync, constants, readFileSync, realpathSync } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fixtureDir = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(fixtureDir, "..", "..");

async function listFiles(directory, prefix = "") {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));

  const files = [];
  for (const entry of entries) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listFiles(join(directory, entry.name), relativePath)));
    } else {
      files.push(relativePath);
    }
  }
  return files;
}

async function intendedPackFiles() {
  const srcFiles = (await listFiles(join(packageRoot, "src"))).map(
    (path) => `src/${path}`,
  );
  return [
    "README.md",
    "dist/index.js",
    "dist/index.js.map",
    "dist/react-native.js",
    "dist/react-native.js.map",
    "package.json",
    ...srcFiles,
  ].sort();
}

/** Prefer a real npm CLI — `bun run` may put a bun→npm shim first on PATH. */
function resolveNpm() {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, "npm");
    try {
      accessSync(candidate, constants.X_OK);
      const real = realpathSync(candidate);
      if (real.endsWith("/bun") || real.endsWith("\\bun.exe")) continue;
      const head = readFileSync(candidate, "utf8").slice(0, 64);
      if (head.includes("bun")) continue;
      return candidate;
    } catch {
      // not a usable npm text script on this PATH entry
    }
  }
  return "npm";
}

/** `npm pack --json` can be preceded by lifecycle/tool noise (incl. ANSI `[`). */
function parseNpmPackJson(stdout) {
  const match = stdout.match(/\[[\u0009\u0020\r\n]*\{[\s\S]*\}\s*\]\s*$/);
  if (!match) {
    throw new Error(
      `npm pack --json did not emit a JSON array:\n${stdout.slice(-800)}`,
    );
  }
  return JSON.parse(match[0]);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? packageRoot,
    encoding: "utf8",
    env: { ...process.env, ...options.env },
    stdio: ["ignore", "pipe", "pipe"],
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.stderr.write(result.stdout);
    process.stderr.write(result.stderr);
    throw new Error(
      `${command} ${args.join(" ")} exited with status ${result.status}`,
    );
  }

  return result.stdout.trim();
}

const tempRoot = await mkdtemp(join(tmpdir(), "bip157-package-smoke-"));
try {
  const intendedFiles = await intendedPackFiles();
  const packDir = join(tempRoot, "pack");
  await mkdir(packDir);

  const npm = resolveNpm();
  const packJson = run(
    npm,
    [
      "pack",
      "--json",
      "--ignore-scripts",
      "--pack-destination",
      packDir,
    ],
    {
      cwd: packageRoot,
      env: {
        npm_config_ignore_scripts: "true",
        NO_COLOR: "1",
      },
    },
  );
  const [packResult] = parseNpmPackJson(packJson);
  assert.ok(packResult, "npm pack returned no package result");

  const packedFiles = packResult.files.map(({ path }) => path).sort();
  assert.deepEqual(packedFiles, intendedFiles);

  const tarballPath = resolve(packDir, packResult.filename);
  assert.equal((await lstat(tarballPath)).isFile(), true);
  console.log(`npm pack: ${packedFiles.join(", ")}`);

  const consumerDir = join(tempRoot, "consumer");
  await mkdir(consumerDir);
  await writeFile(
    join(consumerDir, "package.json"),
    `${JSON.stringify(
      {
        name: "bip157-package-smoke-consumer",
        private: true,
        type: "module",
      },
      null,
      2,
    )}\n`,
  );

  run(
    npm,
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--package-lock=false",
      "--no-save",
      tarballPath,
    ],
    {
      cwd: consumerDir,
      env: { npm_config_ignore_scripts: "true", NO_COLOR: "1" },
    },
  );

  const installedPackageRoot = join(consumerDir, "node_modules", "bip157");
  const installedPackageStat = await lstat(installedPackageRoot);
  assert.equal(installedPackageStat.isDirectory(), true);
  assert.equal(installedPackageStat.isSymbolicLink(), false);
  assert.notEqual(
    await realpath(installedPackageRoot),
    await realpath(packageRoot),
  );
  assert.deepEqual((await listFiles(installedPackageRoot)).sort(), intendedFiles);
  console.log("npm install: isolated tarball consumer installed");

  const runtimeSmoke = join(consumerDir, "runtime-smoke.mjs");
  await copyFile(join(fixtureDir, "runtime-smoke.mjs"), runtimeSmoke);
  console.log(run(process.execPath, [runtimeSmoke], { cwd: consumerDir }));
  console.log(run("bun", [runtimeSmoke], { cwd: consumerDir }));

  console.log(
    run(process.execPath, [join(fixtureDir, "react-native-smoke.mjs")], {
      cwd: packageRoot,
    }),
  );
} finally {
  await rm(tempRoot, { force: true, recursive: true });
}
