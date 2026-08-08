import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const fixtureDir = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(fixtureDir, "..", "..");
const bip158Root = resolve(packageRoot, "..", "bip158");
const intendedFiles = [
  "README.md",
  "dist/index.d.ts",
  "dist/index.js",
  "dist/index.js.map",
  "dist/react-native.d.ts",
  "dist/react-native.js",
  "dist/react-native.js.map",
  "package.json",
].sort();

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

const tempRoot = await mkdtemp(join(tmpdir(), "bip157-package-smoke-"));
try {
  const packDir = join(tempRoot, "pack");
  await mkdir(packDir);

  const packJson = run(
    "npm",
    [
      "pack",
      "--json",
      "--ignore-scripts",
      "--pack-destination",
      packDir,
    ],
    { cwd: packageRoot },
  );
  const [packResult] = JSON.parse(packJson);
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
    "npm",
    [
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--package-lock=false",
      `file:${bip158Root}`,
    ],
    {
      cwd: consumerDir,
      env: { npm_config_ignore_scripts: "true" },
    },
  );
  run(
    "npm",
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
      env: { npm_config_ignore_scripts: "true" },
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
  console.log("npm install: isolated tarball consumer installed with bip158 file dep");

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
